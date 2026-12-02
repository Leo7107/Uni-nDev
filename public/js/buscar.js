/* Buscador de productos: botón de lupa en el encabezado, atajo "/" y resultados al escribir. */
(function () {
  'use strict';
  var T = window.UDTienda; if (!T) return;
  var esc = T.esc, MAX = 8;
  var SUGERENCIAS = ['Laptop gamer', 'Monitor', 'Teclado', 'Audífonos', 'SSD', 'Impresora', 'Router', 'UPS'];

  /* Sin mayúsculas ni tildes: "audifonos" encuentra "Audífonos". */
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/(\d)\s+(tb|gb|mb|hz|mhz|va|w)\b/g, '$1$2'); }
  /* Sinónimos de lo que la gente suele escribir. */
  var SINONIMOS = { gamer: 'gaming', juegos: 'gaming', compu: 'laptop', computadora: 'laptop', notebook: 'laptop', mouse: 'mouse', raton: 'mouse', disco: 'almacenamiento', memoria: 'memoria', bocina: 'parlante', parlantes: 'parlante', auriculares: 'audifonos', cascos: 'audifonos', wifi: 'wi-fi', pantalla: 'monitor' };

  function indice(p) {
    var d = T.detalle(p.cod) || {};
    var specs = (d.specs || []).map(function (x) { return x.join(' '); }).join(' ');
    return { nombre: norm(p.nombre), marca: norm(p.marca), cat: norm(p.cat), cod: norm(p.cod), resto: norm([p.sp, specs, d.res, d.desc, p.gaming || /gaming|rtx|jugar/i.test(p.sp + ' ' + specs) ? 'gaming gamer' : ''].join(' ')) };
  }
  function buscar(q) {
    var palabras = norm(q).split(/[^a-z0-9"\-.]+/).filter(Boolean);
    if (!palabras.length) return [];
    return T.productos().map(function (p, orden) {
      var ix = indice(p), puntos = 0;
      for (var i = 0; i < palabras.length; i++) {
        var w = palabras[i], alt = SINONIMOS[w], mejor = 0;
        [w, alt].forEach(function (x) {
          if (!x) return;
          var raiz = x.length > 4 && /s$/.test(x) ? x.slice(0, -1) : x; /* "monitores" → "monitore", "laptops" → "laptop" */
          if (raiz.length > 6 && /e$/.test(raiz)) raiz = raiz.slice(0, -1);
          if (ix.cod === x) mejor = Math.max(mejor, 100);
          if (new RegExp('(^|\\W)' + raiz.replace(/[.\-]/g, '\\$&')).test(ix.nombre)) mejor = Math.max(mejor, 12);
          else if (ix.nombre.indexOf(raiz) >= 0) mejor = Math.max(mejor, 8);
          if (ix.marca.indexOf(raiz) === 0) mejor = Math.max(mejor, 10);
          if (ix.cat.indexOf(raiz) >= 0) mejor = Math.max(mejor, 9);
          if (ix.cod.indexOf(raiz) >= 0) mejor = Math.max(mejor, 6);
          if (ix.resto.indexOf(raiz) >= 0) mejor = Math.max(mejor, 3);
        });
        if (!mejor) return null; /* todas las palabras deben aparecer */
        puntos += mejor;
      }
      return { p: p, puntos: puntos, orden: orden };
    }).filter(Boolean).filter(function (r, i, a) {
      /* Si hay coincidencias en el nombre, marca o categoría, no se muestran las que solo lo mencionan en la descripción. */
      var max = Math.max.apply(null, a.map(function (x) { return x.puntos; }));
      return r.puntos * 2 >= max;
    }).sort(function (a, b) { return b.puntos - a.puntos || a.orden - b.orden; }).map(function (r) { return r.p; });
  }

  /* ---------- ventana ---------- */
  var dlg, campo, lista, activo = -1, hallados = [];
  var LUPA = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
  function crear() {
    dlg = document.createElement('dialog'); dlg.className = 'buscar'; dlg.setAttribute('aria-label', 'Buscar productos');
    dlg.innerHTML = '<div class="bus-cab">' + LUPA +
      '<input id="bus-q" type="search" placeholder="Busca por nombre, marca o característica" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="bus-lista" aria-autocomplete="list" aria-label="Buscar productos">' +
      '<button type="button" class="bus-cerrar" data-bus-cerrar>Cerrar</button></div>' +
      '<div class="bus-cuerpo"><p class="bus-estado" id="bus-estado" aria-live="polite"></p><ul id="bus-lista" role="listbox" aria-label="Resultados"></ul></div>';
    document.body.appendChild(dlg);
    campo = dlg.querySelector('#bus-q'); lista = dlg.querySelector('#bus-lista');
    campo.addEventListener('input', pintar);
    campo.addEventListener('keydown', teclas);
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('[data-bus-cerrar]')) { cerrar(); return; }
      var s = e.target.closest('[data-sugerencia]'); if (s) { campo.value = s.dataset.sugerencia; pintar(); campo.focus(); return; }
      var a = e.target.closest('a[data-ir]'); if (a) { e.preventDefault(); ir(a.dataset.ir); }
    });
    dlg.addEventListener('close', function () { document.documentElement.classList.remove('bus-abierto'); });
  }
  function abrir() {
    if (!dlg) crear();
    if (dlg.open) { campo.focus(); return; }
    dlg.showModal(); document.documentElement.classList.add('bus-abierto');
    campo.select(); pintar();
  }
  function cerrar() { if (dlg && dlg.open) dlg.close(); }
  function ir(cod) { cerrar(); T.navegar('/producto/' + cod); window.scrollTo(0, 0); }

  function fila(p, i) {
    var d = p.marca + ' · ' + p.cat + (p.stock > 0 ? '' : ' · agotado');
    return '<li role="option" id="bus-o' + i + '" aria-selected="' + (i === activo) + '"><a href="/producto/' + p.cod + '" data-ir="' + p.cod + '">' +
      '<span class="bus-img">' + T.vis(p) + '</span><span class="bus-txt"><b>' + esc(p.nombre) + '</b><small>' + esc(d) + '</small></span>' +
      T.precioTarjeta(p) + '</a></li>';
  }
  function pintar() {
    var q = campo.value.trim(), est = dlg.querySelector('#bus-estado');
    activo = -1; campo.removeAttribute('aria-activedescendant');
    if (!q) {
      hallados = [];
      est.innerHTML = '<span>Prueba con</span>' + SUGERENCIAS.map(function (s) { return '<button type="button" class="bus-chip" data-sugerencia="' + esc(s) + '">' + esc(s) + '</button>'; }).join('');
      lista.innerHTML = ''; return;
    }
    hallados = buscar(q);
    if (!hallados.length) {
      est.innerHTML = 'No encontramos nada con «' + esc(q) + '». Revisa cómo está escrito o prueba con algo más general, como <button type="button" class="bus-chip" data-sugerencia="Laptop">Laptop</button><button type="button" class="bus-chip" data-sugerencia="Monitor">Monitor</button>';
      lista.innerHTML = ''; return;
    }
    est.textContent = hallados.length === 1 ? '1 producto' : hallados.length + ' productos' + (hallados.length > MAX ? ' · se muestran los ' + MAX + ' más parecidos' : '');
    lista.innerHTML = hallados.slice(0, MAX).map(fila).join('');
  }
  function marcar(i) {
    var n = Math.min(hallados.length, MAX); if (!n) return;
    activo = (i + n) % n;
    [].forEach.call(lista.children, function (li, k) { li.setAttribute('aria-selected', String(k === activo)); });
    var li = lista.children[activo]; campo.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' });
  }
  function teclas(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); marcar(activo + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); marcar(activo - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); var p = hallados[activo >= 0 ? activo : 0]; if (p) ir(p.cod); }
  }

  var btn = document.getElementById('abrir-buscar');
  if (btn) btn.addEventListener('click', abrir);
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement; if (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
    e.preventDefault(); abrir();
  });
  window.UDBuscar = { buscar: buscar, abrir: abrir };
})();
