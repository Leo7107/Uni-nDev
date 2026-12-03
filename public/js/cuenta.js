/* Cuentas de la tienda: iniciar sesión, crear cuenta, recuperar contraseña, "Mi cuenta" (datos, direcciones,
   pedidos, lista de deseos, método de pago preferido y contraseña) y datos guardados al pagar.
   La misma sesión sirve para el panel de administración si la cuenta tiene rol admin. */
(function () {
  'use strict';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var money = function (n) { return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var T = function () { return window.UDTienda || {}; };
  var CLAVE = 'ud-sesion';
  var ICONO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.6 4.1-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/></svg>';

  /* ---------- sesión ---------- */
  var ses = null, yo = null, cargando = null, pendienteDeseo = null, guardarDir = false, prellenado = false;
  try { ses = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { ses = null; }
  function guardarSes(s) { ses = s; try { if (s) localStorage.setItem(CLAVE, JSON.stringify(s)); else localStorage.removeItem(CLAVE); } catch (e) {} }
  function renovar() {
    if (!ses || !ses.refresh) return Promise.reject(new Error('sesion'));
    return llamar('renovar', null, { refresh: ses.refresh }, true).then(function (s) { guardarSes(s); return s; }, function (e) { guardarSes(null); yo = null; pintarBoton(); throw e; });
  }
  function tokenVigente() {
    if (!ses) return Promise.resolve(null);
    if (ses.expira > Date.now() + 60000) return Promise.resolve(ses.token);
    return renovar().then(function (s) { return s.token; }, function () { return null; });
  }
  function llamar(accion, params, cuerpo, sinToken, token) {
    var qs = Object.keys(params || {}).map(function (k) { return '&' + k + '=' + encodeURIComponent(params[k]); }).join('');
    var h = { 'Content-Type': 'application/json' };
    var t = token || (!sinToken && ses ? ses.token : '');
    if (t) h.Authorization = 'Bearer ' + t;
    return fetch('/api/cuenta?a=' + accion + qs, { method: cuerpo ? 'POST' : 'GET', headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || 'No se pudo completar (' + r.status + ').'); e.status = r.status; throw e; } return d.datos; }); });
  }
  /* Llamada con sesión: renueva el token si venció y reintenta una vez. */
  function api(accion, params, cuerpo) {
    return tokenVigente().then(function (t) {
      if (!t) { var e = new Error('Inicia sesión para continuar.'); e.status = 401; throw e; }
      return llamar(accion, params, cuerpo).catch(function (e) {
        if (e.status !== 401 || !ses) throw e;
        return renovar().then(function () { return llamar(accion, params, cuerpo); });
      });
    });
  }
  function cargarYo() {
    if (!ses) { yo = null; return Promise.resolve(null); }
    cargando = api('yo').then(function (d) { yo = d; pintarBoton(); marcarDeseos(); return d; }, function (e) { if (e.status === 401) { guardarSes(null); yo = null; pintarBoton(); } return null; });
    return cargando;
  }
  function aviso(t) { var el = $('#toast'); if (!el) return; el.innerHTML = '<span>' + esc(t) + '</span>'; el.hidden = false; clearTimeout(aviso.t); aviso.t = setTimeout(function () { el.hidden = true; }, 3400); }
  function salir() {
    var t = ses && ses.token; guardarSes(null); yo = null; pintarBoton(); marcarDeseos(); cerrarMenu();
    if (t) fetch('/api/cuenta?a=salir', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' }).catch(function () {});
    aviso('Cerraste sesión.');
    if (location.pathname === '/cuenta') pintar();
  }

  /* ---------- botón y menú de cuenta en el encabezado ---------- */
  function pintarBoton() {
    var b = $('#abrir-cuenta');
    if (!b) {
      var bolsa = $('#abrir-bolsa'); if (!bolsa) return;
      b = document.createElement('button'); b.id = 'abrir-cuenta'; b.type = 'button'; b.className = 'usuario';
      bolsa.parentNode.insertBefore(b, bolsa);
      b.addEventListener('click', function (e) { e.stopPropagation(); if (ses) alternarMenu(); else abrirAcceso('entrar'); });
    }
    b.innerHTML = ICONO + (ses ? '<span class="activa" aria-hidden="true"></span>' : '');
    b.setAttribute('aria-label', ses ? 'Tu cuenta (' + (ses.nombre || ses.correo) + ')' : 'Iniciar sesión o crear cuenta');
    b.setAttribute('aria-expanded', 'false');
  }
  function alternarMenu() { var m = $('#menu-cuenta'); if (m && !m.hidden) cerrarMenu(); else abrirMenu(); }
  function abrirMenu() {
    var m = $('#menu-cuenta');
    if (!m) { m = document.createElement('div'); m.id = 'menu-cuenta'; m.className = 'menu-cuenta'; m.setAttribute('role', 'menu'); document.body.appendChild(m); }
    var nombre = (yo && yo.nombre) || ses.nombre || ses.correo, admin = (yo ? yo.rol : ses.rol) === 'admin';
    m.innerHTML = '<div class="mc-cab"><b>' + esc(nombre) + '</b><span>' + esc(ses.correo) + '</span></div>' +
      '<a role="menuitem" href="/cuenta#datos" data-ir-cuenta="datos">Mi cuenta</a><a role="menuitem" href="/cuenta#pedidos" data-ir-cuenta="pedidos">Mis pedidos</a><a role="menuitem" href="/cuenta#deseos" data-ir-cuenta="deseos">Lista de deseos</a>' +
      (admin ? '<a role="menuitem" class="mc-admin" href="/admin">Panel de administración</a>' : '') +
      '<button role="menuitem" type="button" id="mc-salir">Cerrar sesión</button>';
    var r = $('#abrir-cuenta').getBoundingClientRect();
    m.style.top = (r.bottom + 8) + 'px'; m.style.right = Math.max(12, window.innerWidth - r.right) + 'px';
    m.hidden = false; $('#abrir-cuenta').setAttribute('aria-expanded', 'true');
    var pri = m.querySelector('a'); if (pri) pri.focus();
  }
  function cerrarMenu() { var m = $('#menu-cuenta'); if (m) m.hidden = true; var b = $('#abrir-cuenta'); if (b) b.setAttribute('aria-expanded', 'false'); }
  document.addEventListener('click', function (e) {
    if (e.target.closest('#mc-salir')) { salir(); return; }
    var ir = e.target.closest('[data-ir-cuenta]');
    if (ir) { e.preventDefault(); cerrarMenu(); seccion = ir.dataset.irCuenta; if (location.pathname === '/cuenta') pintar(); else if (T().navegar) T().navegar('/cuenta'); else location.href = '/cuenta'; return; }
    if (!e.target.closest('#menu-cuenta') && !e.target.closest('#abrir-cuenta')) cerrarMenu();
    var ac = e.target.closest('[data-acceso]'); if (ac) { e.preventDefault(); abrirAcceso(ac.dataset.acceso); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrarMenu(); });

  /* ---------- diálogo de acceso: entrar, crear cuenta, recuperar ---------- */
  function dlg() {
    var d = $('#dlg-acceso');
    if (!d) { d = document.createElement('dialog'); d.id = 'dlg-acceso'; d.className = 'acceso'; d.setAttribute('aria-labelledby', 'acc-t'); document.body.appendChild(d);
      d.addEventListener('click', function (e) { if (e.target === d || e.target.closest('[data-cerrar-acceso]')) d.close(); }); }
    return d;
  }
  var OJO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var OJO_NO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.6A10.6 10.6 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17.6 17.6 0 0 1-3.2 4"/><path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.6 6.5 10 6.5c1.9 0 3.5-.5 4.9-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  function campo(id, label, tipo, extra) {
    if (tipo === 'password') return '<div class="campo"><label for="' + id + '">' + label + '</label><div class="clave-caja"><input id="' + id + '" type="password" ' + (extra || '') + '><button type="button" class="ver-clave" data-ver-clave="' + id + '" aria-label="Mostrar contraseña" aria-pressed="false">' + OJO + '</button></div></div>';
    return '<div class="campo"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="' + tipo + '" ' + (extra || '') + '></div>';
  }
  /* Mostrar u ocultar la contraseña: funciona siempre, no solo la primera vez (como el ojito del navegador). */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-ver-clave]'); if (!b) return;
    var i = document.getElementById(b.dataset.verClave); if (!i) return;
    var ver = i.type === 'password';
    i.type = ver ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(ver)); b.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña'); b.innerHTML = ver ? OJO_NO : OJO;
    i.focus(); try { var n = i.value.length; i.setSelectionRange(n, n); } catch (x) {}
  });
  function abrirAcceso(modo, nota) {
    var d = dlg(), html;
    var cab = function (t, s) { return '<div class="acc-cab"><div><h2 id="acc-t">' + t + '</h2>' + (s ? '<p>' + s + '</p>' : '') + '</div><button class="x" type="button" data-cerrar-acceso aria-label="Cerrar">×</button></div>' + (nota ? '<p class="acc-nota">' + esc(nota) + '</p>' : ''); };
    if (modo === 'registro') {
      html = cab('Crea tu cuenta', 'Guarda tus direcciones, sigue tus pedidos y descarga tus facturas.') +
        '<form id="f-acc" novalidate>' + campo('acc-nombre', 'Nombre completo', 'text', 'autocomplete="name" maxlength="80"') + campo('acc-correo', 'Correo', 'email', 'autocomplete="email" maxlength="120"') +
        campo('acc-clave', 'Contraseña', 'password', 'autocomplete="new-password" maxlength="72" aria-describedby="acc-ayuda"') + '<p class="acc-ayuda" id="acc-ayuda">Al menos 8 caracteres, con letras y números.</p>' +
        '<p class="acc-legal">Al crear tu cuenta aceptas los <a href="/terminos" target="_blank" rel="noopener">Términos y condiciones</a> y la <a href="/privacidad" target="_blank" rel="noopener">Política de privacidad</a>.</p>' +
        '<p class="err" hidden></p><button class="btn" type="submit">Crear cuenta</button></form>' +
        '<p class="acc-pie">¿Ya tienes cuenta? <a href="#" data-acceso="entrar">Inicia sesión</a></p>';
    } else if (modo === 'recuperar') {
      html = cab('Recupera tu contraseña', 'Te enviamos un enlace a tu correo para elegir una contraseña nueva.') +
        '<form id="f-acc" novalidate>' + campo('acc-correo', 'Correo de tu cuenta', 'email', 'autocomplete="email" maxlength="120"') +
        '<p class="err" hidden></p><button class="btn" type="submit">Enviar enlace</button></form>' +
        '<p class="acc-pie"><a href="#" data-acceso="entrar">Volver a iniciar sesión</a></p>';
    } else {
      html = cab('Inicia sesión', 'Con tu cuenta de UniónDev.') +
        '<form id="f-acc" novalidate>' + campo('acc-correo', 'Correo', 'email', 'autocomplete="email" maxlength="120"') + campo('acc-clave', 'Contraseña', 'password', 'autocomplete="current-password" maxlength="72"') +
        '<p class="acc-olvido"><a href="#" data-acceso="recuperar">¿Olvidaste tu contraseña?</a></p>' +
        '<p class="err" hidden></p><button class="btn" type="submit">Iniciar sesión</button></form>' +
        '<p class="acc-pie">¿Primera vez aquí? <a href="#" data-acceso="registro">Crea tu cuenta</a></p>';
    }
    d.innerHTML = '<div class="acc-in">' + html + '</div>';
    if (!d.open) d.showModal();
    var pri = d.querySelector('input'); if (pri) pri.focus();
    $('#f-acc').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = this, er = f.querySelector('.err'), b = f.querySelector('[type=submit]'), txt = b.textContent;
      var val = function (id) { var x = $('#' + id); return x ? x.value.trim() : ''; };
      var correo = val('acc-correo'), msg = '';
      if (modo === 'registro' && val('acc-nombre').length < 3) msg = 'Escribe tu nombre completo.';
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo)) msg = 'Revisa tu correo: debe tener la forma nombre@dominio.com.';
      else if (modo !== 'recuperar' && !$('#acc-clave').value) msg = 'Escribe tu contraseña.';
      else if (modo === 'registro' && ($('#acc-clave').value.length < 8 || !/\d/.test($('#acc-clave').value) || !/[a-záéíóúñ]/i.test($('#acc-clave').value))) msg = 'La contraseña debe tener al menos 8 caracteres, con letras y números.';
      if (msg) { er.textContent = msg; er.hidden = false; return; }
      er.hidden = true; b.disabled = true; b.textContent = 'Un momento…';
      var p = modo === 'registro' ? llamar('registro', null, { nombre: val('acc-nombre'), correo: correo, clave: $('#acc-clave').value }, true)
        : modo === 'recuperar' ? llamar('recuperar', null, { correo: correo }, true)
        : llamar('entrar', null, { correo: correo, clave: $('#acc-clave').value }, true);
      p.then(function (s) {
        if (modo === 'recuperar') {
          d.querySelector('.acc-in').innerHTML = '<div class="acc-cab"><div><h2 id="acc-t">Revisa tu correo</h2><p>Si ' + esc(correo) + ' tiene una cuenta, te llegará un enlace para elegir una contraseña nueva. Vence en 1 hora.</p></div><button class="x" type="button" data-cerrar-acceso aria-label="Cerrar">×</button></div><p class="acc-nota">¿No lo ves? Revisa las carpetas de Spam o Promociones.</p><button class="btn" type="button" data-cerrar-acceso>Entendido</button>';
          return;
        }
        guardarSes(s); d.close(); pintarBoton();
        if (/[?&]entrar=admin/.test(location.search) && s.rol === 'admin') { location.href = '/admin'; return; }
        aviso(modo === 'registro' ? '¡Bienvenido, ' + s.nombre.split(' ')[0] + '! Tu cuenta está lista.' : 'Hola de nuevo, ' + (s.nombre || s.correo).split(' ')[0] + '.');
        cargarYo().then(function () {
          if (pendienteDeseo) { var c = pendienteDeseo; pendienteDeseo = null; if (yo && yo.deseos.indexOf(c) < 0) alternarDeseo(c); }
          if (T().repintarPago) { prellenado = false; T().repintarPago(); }
          if (location.pathname === '/cuenta') pintar();
        });
      }, function (x) { er.textContent = x.message; er.hidden = false; b.disabled = false; b.textContent = txt; });
    });
  }

  /* ---------- lista de deseos ---------- */
  function marcarDeseos() {
    var lista = (ses && yo && yo.deseos) || [];
    Array.prototype.forEach.call(document.querySelectorAll('[data-deseo]'), function (b) {
      var on = lista.indexOf(b.dataset.deseo) >= 0;
      if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
    });
  }
  function alternarDeseo(cod) {
    if (!ses) { pendienteDeseo = cod; abrirAcceso('entrar', 'Inicia sesión o crea tu cuenta para guardar productos en tu lista de deseos.'); return; }
    var lista = (yo && yo.deseos) || [], quiero = lista.indexOf(cod) < 0;
    if (yo) yo.deseos = quiero ? [cod].concat(lista) : lista.filter(function (c) { return c !== cod; });
    marcarDeseos();
    api('deseo', null, { cod: cod, quiero: quiero }).then(function () {
      aviso(quiero ? 'Guardado en tu lista de deseos.' : 'Quitado de tu lista de deseos.');
      if (location.pathname === '/cuenta' && seccion === 'deseos') pintar();
    }, function (e) { if (yo) yo.deseos = lista; marcarDeseos(); aviso(e.message); });
  }
  /* Las tarjetas se vuelven a dibujar a menudo: se marcan los corazones cada vez que cambian. */
  new MutationObserver(function () { if (ses && yo) { clearTimeout(marcarDeseos.t); marcarDeseos.t = setTimeout(marcarDeseos, 30); } })
    .observe(document.documentElement, { childList: true, subtree: true });

  /* ---------- pago con los datos de la cuenta ---------- */
  function prellenar(chk) {
    if (!ses || !yo || prellenado) return;
    prellenado = true;
    if (!chk.nombre) chk.nombre = yo.nombre || '';
    if (!chk.correo) chk.correo = yo.correo || '';
    if (!chk.tel && yo.telefono) chk.tel = yo.telefono;
    if (!chk.dui && yo.dui) chk.dui = yo.dui;
    var d = yo.direcciones.filter(function (x) { return x.predeterminada; })[0] || yo.direcciones[0];
    if (d && !chk.dir) { chk.municipio = d.municipio; chk.dir = d.direccion; chk.ref = d.referencia; }
    if (yo.pago && yo.pago.tipo) chk.pago = yo.pago.tipo;
    if (T().guardarChk) T().guardarChk();
  }
  function trasPagar(chk) {
    var form = $('#form-pago'); if (!form) return;
    if (!ses) {
      if (!$('#pago-cuenta')) form.insertAdjacentHTML('afterbegin', '<p class="pago-cuenta" id="pago-cuenta">¿Tienes cuenta? <a href="#" data-acceso="entrar">Inicia sesión</a> para usar tus datos y direcciones guardadas, o <a href="#" data-acceso="registro">crea una</a> para seguir tus pedidos.</p>');
      return;
    }
    if (!yo) { (cargando || cargarYo()).then(function () { if (yo && T().repintarPago) { prellenado = false; T().repintarPago(); } }); return; }
    var mun = $('#f-municipio');
    if (chk.entrega === 'domicilio' && mun) {
      var grupo = mun.closest('.campos');
      if (yo.direcciones.length && !$('#dir-guardada')) {
        grupo.insertAdjacentHTML('beforebegin', '<div class="campo dir-guardada"><label for="dir-guardada">Usar una dirección guardada</label><select id="dir-guardada"><option value="">Escribir otra dirección</option>' +
          yo.direcciones.map(function (x) { var sel = x.direccion === chk.dir && x.municipio === chk.municipio; return '<option value="' + x.id + '"' + (sel ? ' selected' : '') + '>' + esc(x.alias + ' · ' + x.direccion + ', ' + x.municipio) + '</option>'; }).join('') + '</select></div>');
        $('#dir-guardada').addEventListener('change', function () {
          var x = yo.direcciones.filter(function (y) { return String(y.id) === this.value; }, this)[0];
          if (x) { chk.municipio = x.municipio; chk.dir = x.direccion; chk.ref = x.referencia; } else { chk.dir = ''; chk.ref = ''; }
          T().guardarChk(); T().repintarPago();
        });
      }
      var conocida = yo.direcciones.some(function (x) { return x.direccion === chk.dir && x.municipio === chk.municipio; });
      if (!conocida && yo.direcciones.length < 5 && !$('#guardar-dir')) {
        grupo.insertAdjacentHTML('afterend', '<label class="check-guardar"><input type="checkbox" id="guardar-dir"' + (guardarDir ? ' checked' : '') + '> Guardar esta dirección en mi cuenta</label>');
        $('#guardar-dir').addEventListener('change', function () { guardarDir = this.checked; });
      }
    }
  }
  function trasCompra(chk) {
    if (!ses || !yo) return;
    var conocida = yo.direcciones.some(function (x) { return x.direccion === chk.dir && x.municipio === chk.municipio; });
    if (guardarDir && chk.entrega === 'domicilio' && chk.dir && !conocida) {
      api('direccion', null, { alias: yo.direcciones.length ? 'Dirección ' + (yo.direcciones.length + 1) : 'Casa', municipio: chk.municipio, direccion: chk.dir, referencia: chk.ref || '' })
        .then(function (d) { yo.direcciones.push(d); }, function () {});
    }
    guardarDir = false;
  }
  function cabecera() { return ses && ses.expira > Date.now() ? { Authorization: 'Bearer ' + ses.token } : {}; }

  /* ---------- Mi cuenta (/cuenta) ---------- */
  var SECCIONES = [['datos', 'Mis datos'], ['direcciones', 'Direcciones'], ['pedidos', 'Mis pedidos'], ['deseos', 'Lista de deseos'], ['pago', 'Método de pago'], ['seguridad', 'Contraseña']];
  var seccion = (location.hash || '').slice(1) || 'datos', pedidosCache = null;
  function vista() { return $('#v-cuenta'); }
  function pintar() {
    var v = vista(); if (!v) return;
    var h = location.hash || '';
    if (/type=recovery/.test(h) && /access_token=/.test(h)) return pintarRecuperacion(v, (/access_token=([^&]+)/.exec(h) || [])[1]);
    if (/^#[a-z]+$/.test(h) && SECCIONES.some(function (x) { return '#' + x[0] === h; })) seccion = h.slice(1);
    if (!ses) {
      v.innerHTML = '<div class="wrap cuenta-vacia"><h1>Mi cuenta</h1><p>Inicia sesión para ver tus datos, tus direcciones guardadas, tus pedidos y tu lista de deseos.</p><div class="acciones-c"><button class="btn" type="button" data-acceso="entrar">Iniciar sesión</button><button class="btn sec" type="button" data-acceso="registro">Crear cuenta</button></div></div>';
      return;
    }
    if (!yo) { v.innerHTML = '<div class="wrap cuenta"><p class="cargando-c">Cargando tu cuenta…</p></div>'; (cargando || cargarYo()).then(function () {
      if (yo || !ses) { pintar(); return; }
      /* No se pudo cargar (servidor o base de datos con problemas): se ofrece reintentar, sin repetir en bucle. */
      cargando = null;
      v.innerHTML = '<div class="wrap cuenta-vacia"><h1>Mi cuenta</h1><p>No pudimos cargar tu cuenta en este momento. Revisa tu conexión e inténtalo de nuevo en unos segundos.</p><div class="acciones-c"><button class="btn" type="button" id="c-reintentar">Reintentar</button></div></div>';
      $('#c-reintentar').addEventListener('click', pintar);
    }); return; }
    var admin = yo.rol === 'admin';
    v.innerHTML = '<div class="wrap cuenta"><div class="cuenta-cab"><div><h1>Hola, ' + esc((yo.nombre || 'cliente').split(' ')[0]) + '.</h1><p>' + esc(yo.correo) + '</p></div><button class="btn sec" type="button" id="c-salir">Cerrar sesión</button></div>' +
      (admin ? '<div class="aviso-admin"><div><b>Tu cuenta es de administrador.</b><span>Desde aquí entras al panel: productos, inventario, ventas y contabilidad.</span></div><a class="btn" href="/admin">Abrir panel de administración</a></div>' : '') +
      '<nav class="cuenta-nav" aria-label="Mi cuenta">' + SECCIONES.map(function (s) { return '<button type="button" data-sec="' + s[0] + '" aria-current="' + (s[0] === seccion ? 'page' : 'false') + '">' + s[1] + '</button>'; }).join('') + '</nav>' +
      '<section class="cuenta-cuerpo" id="cuenta-cuerpo"></section></div>';
    $('#c-salir').addEventListener('click', salir);
    v.querySelector('.cuenta-nav').addEventListener('click', function (e) { var b = e.target.closest('[data-sec]'); if (!b) return; seccion = b.dataset.sec; history.replaceState(null, '', '/cuenta#' + seccion); pintar(); });
    ({ datos: sDatos, direcciones: sDirecciones, pedidos: sPedidos, deseos: sDeseos, pago: sPago, seguridad: sSeguridad })[seccion]($('#cuenta-cuerpo'));
  }
  function formulario(c, html, enviar) {
    c.innerHTML = html;
    var f = c.querySelector('form'); if (!f) return;
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var er = f.querySelector('.err'), ok = f.querySelector('.ok-msg'), b = f.querySelector('[type=submit]'); er.hidden = true; if (ok) ok.hidden = true; b.disabled = true;
      enviar(f).then(function (m) { b.disabled = false; if (m) aviso(m); }, function (x) { er.textContent = x.message; er.hidden = false; b.disabled = false; });
    });
  }
  function sDatos(c) {
    formulario(c, '<h2>Mis datos</h2><p class="sub-c">Se llenan solos al pagar y aparecen en tu factura.</p><form class="campos-c" novalidate>' +
      campo('d-nombre', 'Nombre completo', 'text', 'autocomplete="name" maxlength="80" value="' + esc(yo.nombre) + '"') +
      '<div class="campo"><label for="d-correo">Correo</label><input id="d-correo" type="email" value="' + esc(yo.correo) + '" disabled><small>Es el correo de tu cuenta y el de tus facturas.</small></div>' +
      campo('d-tel', 'Teléfono <span class="opc">(opcional)</span>', 'tel', 'autocomplete="tel" inputmode="numeric" maxlength="9" placeholder="7777-1234" value="' + esc(yo.telefono) + '"') +
      campo('d-dui', 'DUI <span class="opc">(opcional)</span>', 'text', 'inputmode="numeric" maxlength="10" placeholder="01234567-8" value="' + esc(yo.dui) + '"') +
      '<p class="err" hidden></p><div class="pie-c"><button class="btn" type="submit">Guardar mis datos</button></div></form>', function () {
      var d = { nombre: $('#d-nombre').value.trim(), telefono: $('#d-tel').value.trim(), dui: $('#d-dui').value.trim() };
      return api('perfil', null, d).then(function () { yo.nombre = d.nombre; yo.telefono = d.telefono; yo.dui = d.dui; if (ses) { ses.nombre = d.nombre; guardarSes(ses); } prellenado = false; return 'Datos guardados.'; });
    });
  }
  function sDirecciones(c) {
    var lista = yo.direcciones;
    c.innerHTML = '<h2>Direcciones de entrega</h2><p class="sub-c">Elige una al pagar y no tendrás que escribirla otra vez. Puedes guardar hasta 5.</p>' +
      '<div class="dirs">' + lista.map(function (d) { return '<article class="dir"><div><b>' + esc(d.alias) + (d.predeterminada ? ' <span class="etq-c">Principal</span>' : '') + '</b><span>' + esc(d.direccion) + ', ' + esc(d.municipio) + '</span>' + (d.referencia ? '<small>' + esc(d.referencia) + '</small>' : '') + '</div><div class="dir-acc"><button class="btn sec chico" type="button" data-dir-edit="' + d.id + '">Editar</button><button class="btn sec chico" type="button" data-dir-del="' + d.id + '">Borrar</button></div></article>'; }).join('') + '</div>' +
      (lista.length ? '' : '<p class="vacio-c">Todavía no tienes direcciones guardadas.</p>') +
      (lista.length < 5 ? '<button class="btn" type="button" id="dir-nueva">Agregar dirección</button>' : '') + '<div id="dir-form"></div>';
    var abrir = function (d) {
      d = d || { alias: lista.length ? '' : 'Casa', municipio: (T().MUNICIPIOS || [])[0], direccion: '', referencia: '', predeterminada: !lista.length };
      var muns = (T().MUNICIPIOS || ['San Salvador Centro']).map(function (m) { return '<option' + (m === d.municipio ? ' selected' : '') + '>' + esc(m) + '</option>'; }).join('');
      formulario($('#dir-form'), '<form class="campos-c tarjeta-c" novalidate><h3>' + (d.id ? 'Editar dirección' : 'Nueva dirección') + '</h3>' +
        campo('x-alias', 'Nombre de la dirección', 'text', 'maxlength="30" placeholder="Casa, Trabajo…" value="' + esc(d.alias) + '"') +
        '<div class="campo"><label for="x-mun">Municipio</label><select id="x-mun">' + muns + '</select></div>' +
        '<div class="campo full"><label for="x-dir">Dirección</label><input id="x-dir" type="text" maxlength="160" autocomplete="street-address" placeholder="Colonia, calle, número de casa" value="' + esc(d.direccion) + '"></div>' +
        '<div class="campo full"><label for="x-ref">Punto de referencia <span class="opc">(opcional)</span></label><input id="x-ref" type="text" maxlength="200" value="' + esc(d.referencia) + '"></div>' +
        '<label class="check-guardar full"><input type="checkbox" id="x-pre"' + (d.predeterminada ? ' checked' : '') + '> Usarla como dirección principal</label>' +
        '<p class="err" hidden></p><div class="pie-c"><button class="btn sec" type="button" id="x-cancel">Cancelar</button><button class="btn" type="submit">Guardar dirección</button></div></form>', function () {
        return api('direccion', null, { id: d.id, alias: $('#x-alias').value.trim(), municipio: $('#x-mun').value, direccion: $('#x-dir').value.trim(), referencia: $('#x-ref').value.trim(), predeterminada: $('#x-pre').checked })
          .then(function () { return cargarYo(); }).then(function () { prellenado = false; sDirecciones(c); return 'Dirección guardada.'; });
      });
      $('#x-cancel').addEventListener('click', function () { $('#dir-form').innerHTML = ''; });
      $('#x-alias').focus();
    };
    var n = $('#dir-nueva'); if (n) n.addEventListener('click', function () { abrir(null); });
    c.querySelector('.dirs').addEventListener('click', function (e) {
      var ed = e.target.closest('[data-dir-edit]'), del = e.target.closest('[data-dir-del]');
      if (ed) abrir(lista.filter(function (d) { return String(d.id) === ed.dataset.dirEdit; })[0]);
      if (del) { del.disabled = true; api('direccion_borrar', null, { id: del.dataset.dirDel }).then(function () { return cargarYo(); }).then(function () { aviso('Dirección borrada.'); sDirecciones(c); }, function (x) { del.disabled = false; aviso(x.message); }); }
    });
  }
  var PAGOS = { efectivo: 'Efectivo', transferencia: 'Transferencia', 'tarjeta-prueba': 'Tarjeta', paypal: 'PayPal' };
  var ENVIOS = { recibido: 'Recibido', preparando: 'Preparando', enviado: 'En camino', listo: 'Listo para recoger', entregado: 'Entregado' };
  var AYUDA_ENVIO = { recibido: 'Recibimos tu pedido y tu pago.', preparando: 'Estamos preparando tus productos.', enviado: 'Tu pedido va en camino; te llamamos antes de llegar.', listo: 'Ya puedes recogerlo en la tienda con tu nombre o tu número de factura.', entregado: 'Pedido entregado. ¡Gracias por tu compra!' };
  function seguimiento(p, fch) {
    var pasos = p.entrega === 'domicilio' ? ['recibido', 'preparando', 'enviado', 'entregado'] : ['recibido', 'preparando', 'listo', 'entregado'];
    var hist = { recibido: p.fecha }; (p.envio_historial || []).forEach(function (h) { hist[h.estado] = h.fecha; });
    var actual = Math.max(0, pasos.indexOf(p.envio));
    return '<div class="seguimiento"><ol aria-label="Estado del pedido">' + pasos.map(function (e, i) {
      var cls = i < actual ? 'hecho' : i === actual ? 'actual' : '';
      return '<li class="' + cls + '"' + (i === actual ? ' aria-current="step"' : '') + '><span class="pto" aria-hidden="true"></span><b>' + ENVIOS[e] + '</b>' + (i <= actual && hist[e] ? '<small>' + fch(hist[e]) + '</small>' : '') + '</li>';
    }).join('') + '</ol><p>' + AYUDA_ENVIO[p.envio] + '</p></div>';
  }
  function sPedidos(c) {
    c.innerHTML = '<h2>Mis pedidos</h2><p class="sub-c">Tus compras con esta cuenta o con el correo ' + esc(yo.correo) + '.</p><p class="cargando-c">Cargando tus pedidos…</p>';
    api('pedidos').then(function (ls) {
      pedidosCache = ls;
      var fch = function (iso) { try { return new Date(iso).toLocaleDateString('es-SV', { timeZone: 'America/El_Salvador', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return iso; } };
      c.querySelector('.cargando-c').outerHTML = ls.length ? '<div class="pedidos">' + ls.map(function (p) {
        return '<article class="pedido"><div class="pe-cab"><div><b>Factura ' + String(p.correlativo).padStart(6, '0') + '</b><span>' + fch(p.fecha) + ' · ' + (PAGOS[p.pago] || p.pago) + ' · ' + (p.entrega === 'domicilio' ? 'Entrega a domicilio' : 'Recoger en tienda') + '</span></div><div class="pe-tot">' + money(p.ventas_gravadas) +
          (p.estado === 'anulada' ? '<span class="etq-c mal">Anulada</span>' : p.envio ? '<span class="etq-c' + (p.envio === 'entregado' ? ' ok' : '') + '">' + ENVIOS[p.envio] + '</span>' : '<span class="etq-c ok">Emitida</span>') + '</div></div>' +
          (p.estado !== 'anulada' && p.envio ? seguimiento(p, fch) : '') +
          '<ul>' + (p.productos || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
          (p.estado === 'anulada' ? '' : '<div class="pe-acc"><button class="btn sec chico" type="button" data-pdf="' + p.id + '">Descargar factura</button><button class="btn sec chico" type="button" data-reenviar="' + p.id + '">Enviarla a mi correo</button></div>') + '</article>';
      }).join('') + '</div>' : '<div class="vacio-c"><p>Todavía no tienes pedidos.</p><a class="btn" href="/">Ir a la tienda</a></div>';
      var cont = c.querySelector('.pedidos'); if (!cont) return;
      cont.addEventListener('click', function (e) {
        var pdf = e.target.closest('[data-pdf]'), re = e.target.closest('[data-reenviar]');
        if (pdf) { pdf.disabled = true; api('factura', { id: pdf.dataset.pdf }).then(function (f) { bajarPDF(f); pdf.disabled = false; }, function (x) { aviso(x.message); pdf.disabled = false; }); }
        if (re) { re.disabled = true; api('reenviar', null, { id: re.dataset.reenviar }).then(function (d) { aviso('Te enviamos la factura a ' + d.enviadoA + '. Si no la ves, revisa Spam.'); re.disabled = false; }, function (x) { aviso(x.message); re.disabled = false; }); }
      });
    }, function (x) { c.querySelector('.cargando-c').outerHTML = '<p class="err">' + esc(x.message) + '</p>'; });
  }
  function bajarPDF(f) {
    if (!window.jspdf || !window.UDFactura) { aviso('No se pudo preparar el PDF. Recarga la página.'); return; }
    var blob = window.UDFactura.crearPDF(window.jspdf.jsPDF, f, window.UDLogo).output('blob');
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'Factura-UnionDev-' + String(f.control).slice(-6) + '.pdf'; document.body.appendChild(a); a.click(); a.parentNode.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function sDeseos(c) {
    var t = T(), lista = yo.deseos.map(function (cod) { return t.by && t.by(cod); }).filter(Boolean);
    c.innerHTML = '<h2>Lista de deseos</h2><p class="sub-c">Los productos que guardaste con el corazón.</p>' +
      (lista.length ? '<div class="deseos-g">' + lista.map(function (p) {
        var o = t.precioBase(p), sin = p.stock <= 0;
        return '<article class="deseo-c"><a class="dc-img" href="/producto/' + p.cod + '">' + t.vis(p) + '</a><div class="dc-tx"><a href="/producto/' + p.cod + '"><b>' + esc(p.nombre) + '</b></a><span>' + esc(p.sp) + '</span>' +
          '<span class="dc-precio">' + money(o.tot) + (o.desc ? ' <s>' + money(o.normal) + '</s>' : '') + '</span>' + (sin ? '<small class="dc-agot">Agotado por ahora</small>' : '') + '</div>' +
          '<div class="dc-acc"><button class="btn chico" type="button" data-dc-add="' + p.cod + '"' + (sin ? ' disabled' : '') + '>Agregar al carrito</button><button class="btn sec chico" type="button" data-deseo="' + p.cod + '" aria-pressed="true">Quitar</button></div></article>';
      }).join('') + '</div>' : '<div class="vacio-c"><p>Tu lista está vacía. Toca el corazón de cualquier producto para guardarlo aquí.</p><a class="btn" href="/">Ver productos</a></div>');
    c.addEventListener('click', function (e) { var a = e.target.closest('[data-dc-add]'); if (a && t.alAgregar) t.alAgregar(a.dataset.dcAdd); });
  }
  function sPago(c) {
    var p = yo.pago || {}, tipo = p.tipo || '';
    var op = function (v, t, s) { return '<button class="opt" type="button" data-tipo="' + v + '" aria-pressed="' + (tipo === v) + '"><b>' + t + '</b><small>' + s + '</small></button>'; };
    formulario(c, '<h2>Método de pago preferido</h2><p class="sub-c">Lo dejamos elegido cuando pagas. <b>Nunca guardamos el número completo de tu tarjeta</b>: solo la marca y los últimos 4 dígitos para que la reconozcas.</p>' +
      '<form novalidate><div class="opts">' + op('tarjeta', 'Tarjeta', 'Débito o crédito') + op('paypal', 'PayPal', 'Con tu cuenta PayPal') + op('efectivo', 'Efectivo', 'Al recibir o recoger') + op('transferencia', 'Transferencia', 'Te mostramos la cuenta') + '</div>' +
      '<div class="campos-c" id="p-tarjeta"' + (tipo === 'tarjeta' ? '' : ' hidden') + '><div class="campo"><label for="p-marca">Marca</label><select id="p-marca">' + ['Visa', 'Mastercard', 'American Express', 'Otra'].map(function (m) { return '<option' + (p.marca === m ? ' selected' : '') + '>' + m + '</option>'; }).join('') + '</select></div>' +
      campo('p-ult4', 'Últimos 4 dígitos', 'text', 'inputmode="numeric" maxlength="4" autocomplete="off" placeholder="4242" value="' + esc(p.ult4 || '') + '"') + '</div>' +
      '<p class="err" hidden></p><div class="pie-c"><button class="btn" type="submit">Guardar método de pago</button></div></form>', function () {
      if (!tipo) return Promise.reject(new Error('Elige tu forma de pago preferida.'));
      return api('pago', null, { tipo: tipo, marca: $('#p-marca').value, ult4: $('#p-ult4').value.trim() }).then(function (d) { yo.pago = d; prellenado = false; sPago(c); return 'Método de pago guardado.'; });
    });
    c.querySelector('.opts').addEventListener('click', function (e) {
      var b = e.target.closest('[data-tipo]'); if (!b) return; tipo = b.dataset.tipo;
      Array.prototype.forEach.call(c.querySelectorAll('[data-tipo]'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      $('#p-tarjeta').hidden = tipo !== 'tarjeta';
    });
    $('#p-ult4').addEventListener('input', function () { this.value = this.value.replace(/\D/g, '').slice(0, 4); });
  }
  function sSeguridad(c) {
    formulario(c, '<h2>Contraseña</h2><p class="sub-c">Por seguridad, escribe tu contraseña actual antes de elegir una nueva.</p><form class="campos-c" novalidate>' +
      campo('s-actual', 'Contraseña actual', 'password', 'autocomplete="current-password" maxlength="72"') +
      campo('s-nueva', 'Contraseña nueva', 'password', 'autocomplete="new-password" maxlength="72" aria-describedby="s-ayuda"') +
      '<p class="acc-ayuda full" id="s-ayuda">Al menos 8 caracteres, con letras y números.</p>' +
      '<p class="err" hidden></p><div class="pie-c"><button class="btn" type="submit">Cambiar contraseña</button></div></form>', function () {
      return api('cambiar_clave', null, { actual: $('#s-actual').value, nueva: $('#s-nueva').value }).then(function () { $('#s-actual').value = $('#s-nueva').value = ''; return 'Contraseña actualizada.'; });
    });
  }
  function pintarRecuperacion(v, token) {
    v.innerHTML = '<div class="wrap cuenta-vacia"><h1>Elige tu contraseña nueva</h1><p>Después podrás iniciar sesión con ella.</p><div id="rec"></div></div>';
    formulario($('#rec'), '<form class="campos-c tarjeta-c" novalidate>' + campo('r-clave', 'Contraseña nueva', 'password', 'autocomplete="new-password" maxlength="72" aria-describedby="r-ayuda"') +
      '<p class="acc-ayuda full" id="r-ayuda">Al menos 8 caracteres, con letras y números.</p><p class="err" hidden></p><div class="pie-c"><button class="btn" type="submit">Guardar contraseña</button></div></form>', function () {
      return llamar('nueva_clave', null, { clave: $('#r-clave').value }, true, decodeURIComponent(token)).then(function () {
        history.replaceState(null, '', '/cuenta');
        v.innerHTML = '<div class="wrap cuenta-vacia"><h1>Listo, tu contraseña cambió.</h1><p>Ya puedes iniciar sesión con la nueva.</p><div class="acciones-c"><button class="btn" type="button" data-acceso="entrar">Iniciar sesión</button></div></div>';
      });
    });
  }

  window.UDCuenta = { pintar: pintar, prellenar: prellenar, trasPagar: trasPagar, trasCompra: trasCompra, cabecera: cabecera, alternarDeseo: alternarDeseo, marcarDeseos: marcarDeseos, abrirAcceso: abrirAcceso, sesion: function () { return ses; } };
  function iniciar() {
    /* Si Supabase manda el enlace de recuperación a la portada (Site URL) en vez de /cuenta, se lleva a /cuenta. */
    var h = location.hash || '';
    if (location.pathname !== '/cuenta' && /access_token=/.test(h) && /type=recovery/.test(h)) { location.replace('/cuenta' + h); return; }
    pintarBoton();
    var alPanel = /[?&]entrar=admin/.test(location.search);
    cargarYo().then(function () {
      if (alPanel && ses && yo && yo.rol === 'admin') { location.href = '/admin'; return; }
      if (location.pathname === '/cuenta') pintar(); else if (location.pathname === '/pagar' && T().repintarPago) T().repintarPago();
      if (alPanel) abrirAcceso('entrar', ses ? 'Tu cuenta actual no es de administrador. Inicia sesión con la cuenta de administrador para entrar al panel.' : 'Inicia sesión con tu cuenta de administrador para entrar al panel.');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
