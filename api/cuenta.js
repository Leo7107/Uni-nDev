/* /api/cuenta?a=<acción> · cuentas de la tienda: registro, inicio de sesión, recuperación de contraseña,
   datos personales, direcciones, método de pago preferido, lista de deseos y "Mis pedidos".
   Un mismo inicio de sesión sirve para clientes y administradores (rol en la tabla perfiles). */
const nodemailer = require('nodemailer');
const { ENV, leerJSON, enviar, limitar } = require('./_util');
const db = require('./_db');
const A = require('./_auth');
const F = require('../lib/factura.js');

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MUNICIPIOS = ['San Salvador Centro', 'San Salvador Norte', 'San Salvador Sur', 'San Salvador Este', 'San Salvador Oeste'];
const TIPOS_PAGO = ['tarjeta', 'paypal', 'efectivo', 'transferencia'];
const MARCAS = ['Visa', 'Mastercard', 'American Express', 'Otra'];

class Aviso extends Error { constructor(m, s) { super(m); this.status = s || 400; } }
const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
function claveSegura(c) {
  if (c.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(c) || !/\d/.test(c)) return 'La contraseña debe tener letras y números.';
  if (c.length > 72) return 'La contraseña es demasiado larga (máximo 72 caracteres).';
  return '';
}
function sitio(req) {
  if (ENV.SITE_URL) return ENV.SITE_URL.replace(/\/$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return 'http://' + (req.headers.host || 'localhost:3000');
}
function sesionPublica(s, perfil) {
  return { token: s.access_token, refresh: s.refresh_token, expira: Date.now() + (s.expires_in || 3600) * 1000, correo: perfil.correo, nombre: perfil.nombre, rol: perfil.rol };
}
async function necesitaSesion(req) {
  const s = await A.sesionDe(req);
  if (!s) throw new Aviso('Tu sesión venció. Vuelve a iniciar sesión.', 401);
  if (s.sinPerfiles) throw new Aviso('Las cuentas todavía no están activas: falta correr supabase/07-cuentas.sql.', 503);
  return s;
}
/* La compra es del cliente si quedó ligada a su cuenta o si la hizo con el mismo correo. */
async function facturaPropia(s, id) {
  const r = await require('./_facturas').facturaDesdeDB(id);
  if (!r) throw new Aviso('Esa factura no existe.', 404);
  const suya = r.x.usuario_id === s.user.id || String(r.x.cliente_correo || '').toLowerCase() === s.perfil.correo;
  if (!suya) throw new Aviso('Esa factura no es de tu cuenta.', 403);
  return r;
}
async function correoRecuperacion(req, para, enlace) {
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#16181d">
  <p style="font-size:20px;font-weight:bold;margin:0 0 4px"><span>Unión</span><span style="color:#1f4fd8">Dev</span></p>
  <h1 style="font-size:21px;margin:18px 0 8px">Cambia tu contraseña</h1>
  <p style="color:#4a4f5c">Recibimos una solicitud para cambiar la contraseña de tu cuenta. El enlace vence en 1 hora.</p>
  <p style="margin:22px 0"><a href="${enlace}" style="background:#1f4fd8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">Elegir una contraseña nueva</a></p>
  <p style="font-size:13px;color:#6b7080">Si no fuiste tú, ignora este correo: tu contraseña no cambia.</p></div>`;
  const texto = 'Cambia tu contraseña de UniónDev.\n\nAbre este enlace (vence en 1 hora):\n' + enlace + '\n\nSi no fuiste tú, ignora este correo.';
  if (ENV.CORREO_MODO === 'prueba') { console.log('[correo de prueba] recuperación para', para, enlace); if (ENV.CORREO_GUARDAR) require('fs').writeFileSync(ENV.CORREO_GUARDAR, enlace); return; }
  if (!ENV.GMAIL_USER || !ENV.GMAIL_APP_PASSWORD) throw new Error('El correo no está configurado en el servidor.');
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: ENV.GMAIL_USER, pass: ENV.GMAIL_APP_PASSWORD } });
  await t.sendMail({ from: `"UniónDev" <${ENV.GMAIL_USER}>`, to: para, replyTo: ENV.GMAIL_USER, subject: 'Cambia tu contraseña de UniónDev', text: texto, html });
}

/* Inicio de sesión con bloqueo de 15 minutos tras 5 intentos fallidos seguidos. */
async function entrar(req, correo, clave) {
  let espera = 0;
  try { espera = await db.rpc('login_bloqueado', { p_correo: correo }); } catch (e) { espera = 0; }
  if (espera > 0) throw new Aviso('Por seguridad, esta cuenta está bloqueada por ' + Math.ceil(espera / 60) + ' minuto' + (Math.ceil(espera / 60) === 1 ? '' : 's') + ' después de varios intentos fallidos. Inténtalo más tarde o recupera tu contraseña.', 423);
  let s;
  try { s = await db.iniciarSesion(correo, clave); }
  catch (e) {
    if (e.status && e.status >= 500) throw new Aviso('No pudimos conectar con el servicio de cuentas. Inténtalo en unos minutos.', 503);
    let quedan = 5; try { quedan = await db.rpc('login_resultado', { p_correo: correo, p_ok: false }); } catch (x) { /* sin 07-cuentas.sql */ }
    if (A.ADMINS.includes(correo)) await A.bitacora(correo, 'Inicio de sesión fallido', quedan === 0 ? 'Cuenta bloqueada 15 minutos' : '', req);
    if (quedan === 0) throw new Aviso('Correo o contraseña incorrectos. Por seguridad, la cuenta quedó bloqueada 15 minutos.', 423);
    throw new Aviso('Correo o contraseña incorrectos.' + (quedan <= 2 ? (quedan === 1 ? ' Te queda 1 intento' : ' Te quedan ' + quedan + ' intentos') + ' antes de un bloqueo de 15 minutos.' : ''), 401);
  }
  try { await db.rpc('login_resultado', { p_correo: correo, p_ok: true }); } catch (x) { /* sin 07-cuentas.sql */ }
  const user = s.user || await db.usuarioDelToken(s.access_token);
  let perfil;
  try { perfil = await A.asegurarPerfil(user); } catch (e) { perfil = { correo, nombre: '', rol: A.ADMINS.includes(correo) ? 'admin' : 'cliente' }; }
  if (perfil.rol === 'admin') await A.bitacora(correo, 'Inicio de sesión', '', req);
  return sesionPublica(s, perfil);
}

const ACCIONES = {
  /* ---------- acceso ---------- */
  async registro(req, b) {
    if (!limitar(req, 5, 15 * 60 * 1000, 'registro')) throw new Aviso('Demasiados registros seguidos desde esta conexión. Espera unos minutos.', 429);
    const nombre = txt(b.nombre, 80), correo = txt(b.correo, 120).toLowerCase(), clave = String(b.clave || '');
    if (nombre.length < 3) throw new Aviso('Escribe tu nombre completo.');
    if (!CORREO.test(correo)) throw new Aviso('Revisa tu correo: debe tener la forma nombre@dominio.com.');
    const mal = claveSegura(clave); if (mal) throw new Aviso(mal);
    try { await db.crearUsuario(correo, clave, { nombre }); }
    catch (e) {
      if (e.status === 422 || /already|registered|exists/i.test(e.message)) throw new Aviso('Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.', 409);
      if (/password/i.test(e.message)) throw new Aviso('Esa contraseña no es válida. Usa al menos 8 caracteres con letras y números.');
      throw e;
    }
    const s = await entrar(req, correo, clave);
    try { await db.actualizar('/perfiles?correo=eq.' + encodeURIComponent(correo), { nombre }); s.nombre = nombre; } catch (e) { /* sin 07-cuentas.sql */ }
    return s;
  },
  async entrar(req, b) {
    if (!limitar(req, 20, 10 * 60 * 1000, 'login')) throw new Aviso('Demasiados intentos desde esta conexión. Espera unos minutos.', 429);
    const correo = txt(b.correo, 120).toLowerCase(), clave = String(b.clave || '');
    if (!CORREO.test(correo) || !clave) throw new Aviso('Escribe tu correo y tu contraseña.');
    return entrar(req, correo, clave);
  },
  async renovar(req, b) {
    const refresh = String(b.refresh || '');
    if (!refresh) throw new Aviso('Tu sesión venció. Vuelve a iniciar sesión.', 401);
    let s;
    try { s = await db.refrescarSesion(refresh); } catch (e) { throw new Aviso('Tu sesión venció. Vuelve a iniciar sesión.', 401); }
    const user = s.user || await db.usuarioDelToken(s.access_token);
    let perfil; try { perfil = await A.asegurarPerfil(user); } catch (e) { perfil = { correo: user.email, nombre: '', rol: A.ADMINS.includes(String(user.email).toLowerCase()) ? 'admin' : 'cliente' }; }
    return sesionPublica(s, perfil);
  },
  async salir(req) { const t = A.tokenDe(req); if (t) await db.cerrarSesion(t); return { ok: true }; },
  async recuperar(req, b) {
    if (!limitar(req, 4, 15 * 60 * 1000, 'recuperar')) throw new Aviso('Ya pediste varios enlaces. Espera unos minutos y revisa tu correo (también spam).', 429);
    const correo = txt(b.correo, 120).toLowerCase();
    if (!CORREO.test(correo)) throw new Aviso('Revisa tu correo.');
    /* Siempre se responde lo mismo, exista o no la cuenta, para no revelar qué correos están registrados. */
    try { const enlace = await db.enlaceRecuperacion(correo, sitio(req) + '/cuenta'); if (enlace) await correoRecuperacion(req, correo, enlace); }
    catch (e) { console.error('recuperar', e.message); }
    return { ok: true };
  },
  async nueva_clave(req, b) {
    const t = A.tokenDe(req), clave = String(b.clave || '');
    if (!t) throw new Aviso('El enlace venció. Pide uno nuevo.', 401);
    const mal = claveSegura(clave); if (mal) throw new Aviso(mal);
    try { await db.cambiarClave(t, clave); } catch (e) { throw new Aviso('El enlace venció o ya se usó. Pide uno nuevo.', 401); }
    /* Con la contraseña nueva se quita cualquier bloqueo por intentos fallidos. */
    try { const u = await db.usuarioDelToken(t); await db.rpc('login_resultado', { p_correo: String(u.email).toLowerCase(), p_ok: true }); } catch (e) { /* sin 07-cuentas.sql */ }
    return { ok: true };
  },

  /* ---------- mi cuenta ---------- */
  async yo(req) {
    const s = await necesitaSesion(req);
    const [dirs, des] = await Promise.all([
      db.leer('/direcciones?select=*&usuario=eq.' + s.user.id + '&order=predeterminada.desc,id.asc'),
      db.leer('/deseos?select=cod,creado&usuario=eq.' + s.user.id + '&order=creado.desc')
    ]);
    const p = s.perfil;
    return { correo: p.correo, nombre: p.nombre, telefono: p.telefono, dui: p.dui, rol: p.rol, pago: p.pago_preferido || {}, direcciones: dirs, deseos: des.map(d => d.cod) };
  },
  async perfil(req, b) {
    const s = await necesitaSesion(req);
    const nombre = txt(b.nombre, 80), telefono = txt(b.telefono, 15), dui = txt(b.dui, 10);
    if (nombre.length < 3) throw new Aviso('Escribe tu nombre completo.');
    if (telefono && telefono.replace(/\D/g, '').length !== 8) throw new Aviso('El teléfono debe tener 8 dígitos.');
    if (dui && !/^\d{8}-\d$/.test(dui)) throw new Aviso('El DUI debe tener la forma 01234567-8.');
    await db.actualizar('/perfiles?id=eq.' + s.user.id, { nombre, telefono, dui, actualizado: new Date().toISOString() });
    return { ok: true };
  },
  async direccion(req, b) {
    const s = await necesitaSesion(req);
    const datos = { alias: txt(b.alias, 30) || 'Casa', municipio: txt(b.municipio, 40), direccion: txt(b.direccion, 160), referencia: txt(b.referencia, 200), predeterminada: !!b.predeterminada };
    if (!MUNICIPIOS.includes(datos.municipio)) throw new Aviso('Elige un municipio de San Salvador.');
    if (datos.direccion.length < 8) throw new Aviso('Escribe la dirección completa: colonia, calle y número de casa.');
    const id = parseInt(b.id, 10);
    const todas = await db.leer('/direcciones?select=id&usuario=eq.' + s.user.id);
    if (!(id > 0) && todas.length >= 5) throw new Aviso('Puedes guardar hasta 5 direcciones. Borra una para agregar otra.');
    if (!todas.length) datos.predeterminada = true;
    if (datos.predeterminada) await db.actualizar('/direcciones?usuario=eq.' + s.user.id, { predeterminada: false });
    const r = id > 0 ? await db.actualizar('/direcciones?id=eq.' + id + '&usuario=eq.' + s.user.id, datos) : await db.insertar('/direcciones', Object.assign(datos, { usuario: s.user.id }));
    if (!r || !r.length) throw new Aviso('No se encontró esa dirección.', 404);
    return r[0];
  },
  async direccion_borrar(req, b) {
    const s = await necesitaSesion(req), id = parseInt(b.id, 10);
    await db.borrar('/direcciones?id=eq.' + id + '&usuario=eq.' + s.user.id);
    return { ok: true };
  },
  async pago(req, b) {
    const s = await necesitaSesion(req);
    const tipo = TIPOS_PAGO.includes(b.tipo) ? b.tipo : null;
    if (!tipo) throw new Aviso('Elige tu forma de pago preferida.');
    const pago = { tipo };
    if (tipo === 'tarjeta') {
      const ult4 = String(b.ult4 || '');
      if (!/^\d{4}$/.test(ult4)) throw new Aviso('Escribe solo los últimos 4 dígitos de la tarjeta. Nunca guardamos el número completo.');
      pago.marca = MARCAS.includes(b.marca) ? b.marca : 'Otra'; pago.ult4 = ult4;
    }
    await db.actualizar('/perfiles?id=eq.' + s.user.id, { pago_preferido: pago, actualizado: new Date().toISOString() });
    return pago;
  },
  async deseo(req, b) {
    const s = await necesitaSesion(req), cod = txt(b.cod, 10).toUpperCase();
    if (!/^[A-Z]{3}-\d{3}$/.test(cod)) throw new Aviso('Producto inválido.');
    if (b.quiero) { try { await db.insertar('/deseos', { usuario: s.user.id, cod }); } catch (e) { if (!/duplicate|23505|409/i.test(e.message + (e.status || ''))) throw e; } }
    else await db.borrar('/deseos?usuario=eq.' + s.user.id + '&cod=eq.' + cod);
    return { ok: true };
  },
  async cambiar_clave(req, b) {
    const s = await necesitaSesion(req), actual = String(b.actual || ''), nueva = String(b.nueva || '');
    const mal = claveSegura(nueva); if (mal) throw new Aviso(mal);
    try { await db.iniciarSesion(s.perfil.correo, actual); } catch (e) { throw new Aviso('Tu contraseña actual no es correcta.'); }
    await db.cambiarClave(s.token, nueva);
    return { ok: true };
  },

  /* ---------- mis pedidos ---------- */
  async pedidos(req) {
    const s = await necesitaSesion(req);
    const traer = campos => Promise.all([
      db.leer('/facturas?select=' + campos + '&usuario_id=eq.' + s.user.id),
      db.leer('/facturas?select=' + campos + '&cliente_correo=ilike.' + encodeURIComponent(s.perfil.correo))
    ]);
    const base = 'id,correlativo,control,fecha,pago,entrega,ventas_gravadas,estado,correo_enviado';
    /* Sin supabase/08-estado-pedido.sql no existen las columnas de envío. */
    const [a, c] = await traer(base + ',envio,envio_historial').catch(e => { if (/envio/.test(e.message)) return traer(base); throw e; });
    const vistos = new Set(), lista = [];
    a.concat(c).forEach(f => { if (!vistos.has(f.id)) { vistos.add(f.id); lista.push(f); } });
    lista.sort((x, y) => String(y.fecha).localeCompare(String(x.fecha)));
    const ids = lista.map(f => f.id);
    const det = ids.length ? await db.leer('/factura_detalle?select=factura_id,descripcion,cantidad,cod&factura_id=in.(' + ids.join(',') + ')') : [];
    return lista.map(f => Object.assign(f, { productos: det.filter(d => d.factura_id === f.id && d.cod !== 'SERV-ENV').map(d => d.cantidad + ' × ' + d.descripcion) }));
  },
  async factura(req, b, q) {
    const s = await necesitaSesion(req), id = parseInt(q.id || b.id, 10);
    return (await facturaPropia(s, id)).f;
  },
  async reenviar(req, b) {
    if (!limitar(req, 5, 15 * 60 * 1000, 'reenviar')) throw new Aviso('Ya reenviaste varias facturas. Espera unos minutos.', 429);
    const s = await necesitaSesion(req), r = await facturaPropia(s, parseInt(b.id, 10));
    if (r.x.estado === 'anulada') throw new Aviso('Esta factura está anulada.');
    const pedido = require('./pedido');
    try { await pedido.enviarCorreo(r.f); } catch (e) { throw new Aviso(pedido.errorGmail(e), 502); }
    return { enviadoA: r.x.cliente_correo };
  }
};
const SOLO_GET = new Set(['yo', 'pedidos', 'factura']);

module.exports = async (req, res) => {
  const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const fn = Object.prototype.hasOwnProperty.call(ACCIONES, q.a) ? ACCIONES[q.a] : null;
  if (!fn) return enviar(res, 404, { error: 'Acción desconocida.' });
  if (SOLO_GET.has(q.a) !== (req.method === 'GET')) return enviar(res, 405, { error: 'Método no permitido.' });
  if (!db.configurada()) return enviar(res, 503, { error: 'Las cuentas necesitan la base de datos configurada.' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    const b = req.method === 'POST' ? await leerJSON(req, 20000) : {};
    enviar(res, 200, { datos: await fn(req, b, q) });
  } catch (e) {
    if (e instanceof Aviso) return enviar(res, e.status, { error: e.message });
    console.error('cuenta', q.a, e.message);
    enviar(res, 500, { error: /does not exist|relation|perfiles|Could not find/i.test(e.message) ? 'Las cuentas todavía no están activas: falta correr supabase/07-cuentas.sql.' : 'No se pudo completar. Inténtalo de nuevo.' });
  }
};
