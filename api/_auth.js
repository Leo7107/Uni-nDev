/* Sesión de las cuentas de la tienda (clientes y administradores) y bitácora del panel.
   Un mismo inicio de sesión sirve para todos; el rol (cliente o admin) se guarda en la tabla perfiles.
   ADMIN_EMAILS sigue funcionando: esas cuentas quedan como admin la primera vez que entran. */
const db = require('./_db');

const ADMINS = (process.env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

function tokenDe(req) { return String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim(); }
function ipDe(req) { return String(req.headers['x-forwarded-for'] || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim().slice(0, 60); }

/* Crea el perfil la primera vez y mantiene el rol de admin de ADMIN_EMAILS. */
async function asegurarPerfil(user) {
  const correo = String(user.email || '').toLowerCase();
  const [p] = await db.leer('/perfiles?select=*&id=eq.' + encodeURIComponent(user.id));
  const debeSerAdmin = ADMINS.includes(correo);
  if (!p) {
    const nombre = String((user.user_metadata && user.user_metadata.nombre) || '').slice(0, 80);
    const r = await db.insertar('/perfiles', { id: user.id, correo, nombre, rol: debeSerAdmin ? 'admin' : 'cliente' });
    return r[0];
  }
  if (debeSerAdmin && p.rol !== 'admin') { const r = await db.actualizar('/perfiles?id=eq.' + encodeURIComponent(user.id), { rol: 'admin' }); return r[0]; }
  return p;
}

/* { user, perfil, token } si el token es válido; si no, null. */
async function sesionDe(req) {
  const token = tokenDe(req);
  if (!token) return null;
  let user;
  try { user = await db.usuarioDelToken(token); } catch (e) { return null; }
  if (!user || !user.id) return null;
  try { return { user, perfil: await asegurarPerfil(user), token }; }
  catch (e) {
    /* Si todavía no se corrió 07-cuentas.sql, las cuentas de ADMIN_EMAILS siguen entrando al panel. */
    const correo = String(user.email || '').toLowerCase();
    return { user, perfil: { id: user.id, correo, nombre: '', rol: ADMINS.includes(correo) ? 'admin' : 'cliente' }, token, sinPerfiles: true };
  }
}

async function bitacora(usuario, accion, detalle, req) {
  try { await db.insertar('/bitacora', { usuario: String(usuario || '').slice(0, 120), accion: String(accion).slice(0, 80), detalle: String(detalle || '').slice(0, 500), ip: req ? ipDe(req) : '' }); }
  catch (e) { /* la bitácora nunca debe impedir la acción */ }
}

module.exports = { ADMINS, tokenDe, ipDe, asegurarPerfil, sesionDe, bitacora };
