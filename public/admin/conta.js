/* Pestaña Contabilidad del panel: libro diario, mayor, hoja de trabajo, estados financieros, cierre del mes,
   planilla, costos mensuales, activo fijo, inventario por categoría, catálogo de cuentas y control de cuadres. */
document.addEventListener('udadmin', function () {
  'use strict';
  var U = window.UDAdmin, $ = U.$, esc = U.esc, api = U.api;
  var m = function (n) { n = Number(n || 0); return (n < 0 ? '−' : '') + U.money(Math.abs(n)); };
  var m0 = function (n) { return Number(n) ? m(n) : ''; };
  var pct = function (n) { return (Math.round(Number(n) * 10000) / 100).toLocaleString('es-SV') + ' %'; };
  var fch = function (d) { var p = String(d).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0].slice(2); };

  var SUBS = [
    ['diario', 'Libro diario'], ['mayor', 'Libro mayor'], ['hoja', 'Hoja de trabajo'], ['estados', 'Estados financieros'], ['cierre', 'Cierre del mes'],
    ['planilla', 'Planilla'], ['costos', 'Costos mensuales'], ['activos', 'Activo fijo'], ['categorias', 'Inventario por categoría'], ['catalogo', 'Catálogo de cuentas'], ['control', 'Control']
  ];
  var ORIGEN = { excel: 'Excel', venta: 'Venta', anulacion: 'Anulación', compra: 'Compra', ajuste_inventario: 'Inventario', reposicion: 'Reposición', planilla: 'Planilla', gastos: 'Gastos del mes', cierre: 'Cierre', manual: 'Manual' };
  var D = null, per = null, sub = 'diario', filtroDiario = '';

  function vConta(c, s) {
    sub = SUBS.some(function (x) { return x[0] === s; }) ? s : 'diario';
    if (D && $('#conta-cuerpo')) { pintar(); return; }
    cargar(c);
  }
  vConta.conservar = true;
  U.vista('conta', vConta);

  function cargar(c, p, y) {
    c = c || $('#contenido');
    api('conta', p || per ? { periodo: p || per } : {}).then(function (d) {
      D = d; per = d.periodo;
      c.innerHTML = '<div class="cab"><div><h1>Contabilidad</h1><p>UNIONDEV, S.A. de C.V. · Expresado en dólares de los Estados Unidos de América</p></div>' +
        '<div class="herr"><label for="c-per">Mes contable</label><select id="c-per">' + d.periodos.map(function (x) { return '<option value="' + x.periodo + '"' + (x.periodo === per ? ' selected' : '') + '>' + esc(cap(x.nombre)) + (x.estado === 'cerrado' ? ' · cerrado' : '') + '</option>'; }).join('') + '</select><span id="c-estado"></span><button class="btn sec" type="button" id="c-excel">Descargar Excel</button></div></div>' +
        '<nav class="subtabs" aria-label="Contabilidad">' + SUBS.map(function (x) { return '<a href="#conta-' + x[0] + '" data-sub="' + x[0] + '">' + x[1] + '</a>'; }).join('') + '</nav>' +
        '<div id="conta-aviso"></div><div id="conta-cuerpo"></div>';
      $('#c-per').addEventListener('change', function () { per = this.value; recargar(); });
      $('#c-excel').addEventListener('click', bajarExcel);
      pintar();
      if (y != null) window.scrollTo(0, y);
    }, function (e) { D = null; U.fallo(c)(e); });
  }
  /* Excel del mes con la estructura del Excel del proyecto (diario, mayor, balanza, estados, planilla, costos…). */
  function bajarExcel() {
    var b = $('#c-excel'); b.disabled = true; b.textContent = 'Preparando…';
    api('c_excel', { periodo: per }).then(function (r) {
      var bin = atob(r.base64), u8 = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([u8], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      var a = document.createElement('a'); a.href = url; a.download = r.nombre; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      U.aviso('Excel de ' + D.nombre + ' descargado');
    }, function (e) { if (e.message !== 'sesion') U.aviso(e.message); }).then(function () { b.disabled = false; b.textContent = 'Descargar Excel'; });
  }
  function recargar() { cargar(null, per, window.scrollY); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function cerrado() { return D.info.estado === 'cerrado'; }

  function pintar() {
    Array.prototype.forEach.call(document.querySelectorAll('.subtabs a'), function (a) { if (a.dataset.sub === sub) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#c-estado').innerHTML = cerrado() ? '<span class="estado ok">Cerrado</span>' : '<span class="estado bajo">Abierto</span>';
    $('#conta-aviso').innerHTML = D.info.nota ? '<p class="aviso-conta">' + esc(D.info.nota) + '</p>' : '';
    var V = { diario: vDiario, mayor: vMayor, hoja: vHoja, estados: vEstados, cierre: vCierre, planilla: vPlanilla, costos: vCostos, activos: vActivos, categorias: vCategorias, catalogo: vCatalogo, control: vControl };
    $('#conta-cuerpo').innerHTML = V[sub]();
    if (sub === 'diario') enlazarDiario();
    if (sub === 'cierre') enlazarCierre();
    if (sub === 'planilla') enlazarPlanilla();
    if (sub === 'costos') enlazarCostos();
    if (sub === 'catalogo') enlazarCatalogo();
    if (sub === 'mayor') enlazarMayor();
  }
  function titulo(t, s) { return '<div class="c-tit"><h2>' + t + '</h2>' + (s ? '<p>' + s + '</p>' : '') + '</div>'; }
  function delMes() { return 'del 1 al ' + ultimo() + ' de ' + D.nombre; }
  function ultimo() { var p = per.split('-'); return new Date(+p[0], +p[1], 0).getDate(); }
  function alCierre() { return 'al ' + ultimo() + ' de ' + D.nombre; }

  /* ---------- libro diario ---------- */
  function filasPartida(p, borrable) {
    /* Encabezado repetido en cada partida para que se lea sola, aunque la tabla sea larga. */
    var h = '<tr class="p-tit" aria-hidden="true"><td>Fecha</td><td>Partida</td><td>Código</td><td>Cuenta / detalle</td><td class="r">Parcial</td><td class="r">Debe</td><td class="r">Haber</td></tr>';
    h += '<tr class="p-cab"><td>' + fch(p.fecha) + '</td><td colspan="2"><b>Partida n.º ' + esc(p.numero) + '</b></td><td colspan="4"><span class="origen o-' + p.origen + '">' + (ORIGEN[p.origen] || p.origen) + '</span>' +
      (borrable ? '<button class="btn sec chico borrar-p" type="button" data-borrar="' + p.id + '">Borrar</button>' : '') + '</td></tr>';
    var grupos = [];
    p.lineas.forEach(function (l) {
      var g = grupos[grupos.length - 1];
      var ladoL = l.debe > 0 ? 'd' : l.haber > 0 ? 'h' : (g && g.cuenta === l.cuenta ? g.lado : 'd');
      if (!g || g.cuenta !== l.cuenta || g.lado !== ladoL) { g = { cuenta: l.cuenta, nombre: l.cuenta_nombre, lado: ladoL, total: 0, subs: [] }; grupos.push(g); }
      g.total += l.debe + l.haber; if (l.subcuenta) g.subs.push(l);
    });
    grupos.forEach(function (g) {
      h += '<tr><td></td><td></td><td class="num">' + g.cuenta + '</td><td class="' + (g.lado === 'h' ? 'abono' : '') + '">' + esc(g.nombre) + '</td><td></td><td class="r">' + (g.lado === 'd' ? m(g.total) : '') + '</td><td class="r">' + (g.lado === 'h' ? m(g.total) : '') + '</td></tr>';
      g.subs.forEach(function (l) { h += '<tr class="p-sub"><td></td><td></td><td></td><td class="' + (g.lado === 'h' ? 'abono' : '') + '">' + esc(l.subcuenta) + '</td><td class="r">' + m(l.debe + l.haber) + '</td><td></td><td></td></tr>'; });
    });
    h += '<tr class="p-con"><td></td><td></td><td></td><td colspan="4">V/ ' + esc(p.concepto) + '</td></tr>';
    h += '<tr class="p-sum"><td></td><td></td><td></td><td>Sumas iguales</td><td></td><td class="r">' + m(p.debe) + '</td><td class="r">' + m(p.haber) + '</td></tr>';
    return h;
  }
  function vDiario() {
    var ps = D.partidas.filter(function (p) { return !filtroDiario || p.tipo === filtroDiario; });
    var sec = { operacion: 'OPERACIONES DEL MES', ajuste: 'PARTIDAS DE AJUSTE', cierre: 'PARTIDAS DE CIERRE' }, ult = '';
    var abierto = !cerrado();
    var cuerpo = ps.map(function (p) {
      var h = '';
      if (p.tipo !== ult) { ult = p.tipo; h += '<tr class="p-sec"><td colspan="7">' + sec[p.tipo] + '</td></tr>'; }
      return h + filasPartida(p, abierto && ['manual', 'planilla', 'gastos'].indexOf(p.origen) >= 0);
    }).join('');
    var td = ps.reduce(function (a, p) { return a + p.debe; }, 0), th = ps.reduce(function (a, p) { return a + p.haber; }, 0);
    return titulo('Libro diario', cap(delMes()) + (cerrado() ? ' (incluye partidas de ajuste y de cierre)' : '')) +
      '<div class="herr c-herr"><label for="c-filtro">Mostrar</label><select id="c-filtro"><option value="">Todas las partidas</option><option value="operacion"' + (filtroDiario === 'operacion' ? ' selected' : '') + '>Operaciones</option><option value="ajuste"' + (filtroDiario === 'ajuste' ? ' selected' : '') + '>Ajustes</option><option value="cierre"' + (filtroDiario === 'cierre' ? ' selected' : '') + '>Cierre</option></select>' +
      (abierto ? '<button class="btn" type="button" id="c-nueva">Nueva partida</button>' : '<span class="nota">Mes cerrado: para registrar movimientos, reábrelo en Cierre del mes.</span>') + '</div>' +
      (ps.length ? '<div class="tabla-caja"><table class="diario"><thead><tr><th>Fecha</th><th>Partida</th><th>Código</th><th>Cuenta / detalle</th><th class="r">Parcial</th><th class="r">Debe</th><th class="r">Haber</th></tr></thead><tbody>' + cuerpo +
        '</tbody><tfoot><tr><td colspan="5">Totales del libro diario</td><td class="r">' + m(td) + '</td><td class="r">' + m(th) + '</td></tr></tfoot></table></div>'
        : '<div class="bloque"><p class="vacio">No hay partidas en ' + esc(D.nombre) + '. Las ventas, compras y ajustes de la tienda aparecen aquí solas; los gastos y la planilla se registran desde sus pestañas.</p></div>') +
      '<p class="nota">Las partidas de la tienda (ventas, anulaciones, compras y ajustes de inventario) se crean solas, con el costo de lo vendido según el kardex (sistema perpetuo). Octubre de 2026 es el ejercicio del Excel del proyecto.</p>';
  }
  function enlazarDiario() {
    $('#c-filtro').addEventListener('change', function () { filtroDiario = this.value; pintar(); });
    var n = $('#c-nueva'); if (n) n.addEventListener('click', dPartida);
    Array.prototype.forEach.call(document.querySelectorAll('[data-borrar]'), function (b) {
      b.addEventListener('click', function () {
        var p = D.partidas.filter(function (x) { return String(x.id) === b.dataset.borrar; })[0];
        U.abrir(U.cab('Borrar partida n.º ' + esc(p.numero), esc(p.concepto)) + '<form id="f-borrar" class="campos" novalidate><p class="nota campo full">La partida se elimina del libro diario y del mayor. Puedes volver a registrarla después.</p><p class="err campo full" hidden></p><div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn peligro" type="submit">Borrar partida n.º ' + esc(p.numero) + '</button></div></form>');
        $('#f-borrar').addEventListener('submit', function (e) { e.preventDefault(); guardar(this, api('c_borrar', null, { id: p.id }), 'Partida borrada'); });
      });
    });
  }
  function guardar(form, promesa, ok) {
    var b = form.querySelector('[type=submit]'), er = form.querySelector('.err'); b.disabled = true; if (er) er.hidden = true;
    promesa.then(function () { U.cerrar(); U.aviso(ok); recargar(); }, function (e) { if (e.message === 'sesion') return; if (er) { er.textContent = e.message; er.hidden = false; } b.disabled = false; });
  }

  /* Nueva partida a mano. */
  function dPartida() {
    var hoy = new Date().toLocaleString('sv-SE', { timeZone: 'America/El_Salvador' }).slice(0, 10);
    var f0 = hoy.slice(0, 7) === per ? hoy : per + '-' + String(ultimo()).padStart(2, '0');
    var ops = D.cuentas.filter(function (c) { return c.codigo !== '6101'; }).map(function (c) { return '<option value="' + c.codigo + '">' + c.codigo + ' · ' + esc(c.nombre) + '</option>'; }).join('');
    var fila = function () { return '<div class="lin"><select aria-label="Cuenta" class="l-cta"><option value="">Cuenta…</option>' + ops + '</select><input class="l-sub" list="c-subs" placeholder="Subcuenta (opcional)" aria-label="Subcuenta"><input class="l-d" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Debe" aria-label="Debe"><input class="l-h" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Haber" aria-label="Haber"><button class="x" type="button" data-quitar-l aria-label="Quitar línea">×</button></div>'; };
    U.abrir(U.cab('Nueva partida', 'Registra un pago, un cobro u otra operación del mes. Los cargos deben ser iguales a los abonos.') +
      '<form id="f-partida" class="campos" novalidate><div class="campo"><label for="p-fecha">Fecha</label><input id="p-fecha" type="date" value="' + f0 + '" min="' + per + '-01" max="' + per + '-' + String(ultimo()).padStart(2, '0') + '"></div>' +
      '<div class="campo full"><label for="p-con">Concepto</label><input id="p-con" type="text" maxlength="240" placeholder="Ej.: Pago a proveedores de la compra de mercadería"></div>' +
      '<div class="campo full"><span class="lbl">Cargos y abonos</span><div id="p-lineas">' + fila() + fila() + '</div><button class="btn sec chico" type="button" id="p-mas">Agregar línea</button></div>' +
      '<datalist id="c-subs">' + D.subcuentas.map(function (s) { return '<option value="' + esc(s) + '">'; }).join('') + '</datalist>' +
      '<div class="vista-previa campo full" id="p-tot"></div><p class="err campo full" hidden></p>' +
      '<div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn" type="submit">Registrar partida</button></div></form>', true);
    var f = $('#f-partida'), cont = $('#p-lineas');
    var leer = function () { return Array.prototype.map.call(cont.querySelectorAll('.lin'), function (r) { return { cuenta: r.querySelector('.l-cta').value, subcuenta: r.querySelector('.l-sub').value, debe: Number(r.querySelector('.l-d').value) || 0, haber: Number(r.querySelector('.l-h').value) || 0 }; }); };
    var tot = function () {
      var ls = leer(), d = ls.reduce(function (a, l) { return a + l.debe; }, 0), h = ls.reduce(function (a, l) { return a + l.haber; }, 0), dif = Math.round((d - h) * 100) / 100;
      $('#p-tot').innerHTML = '<div><span>Total debe</span><b>' + m(d) + '</b></div><div><span>Total haber</span><b>' + m(h) + '</b></div><div><span>Diferencia</span><b' + (dif ? ' style="color:var(--mal)"' : '') + '>' + (dif ? m(dif) : 'Cuadra') + '</b></div>';
    };
    tot(); f.addEventListener('input', tot);
    $('#p-mas').addEventListener('click', function () { cont.insertAdjacentHTML('beforeend', fila()); });
    cont.addEventListener('click', function (e) { if (e.target.closest('[data-quitar-l]') && cont.children.length > 2) { e.target.closest('.lin').remove(); tot(); } });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var er = f.querySelector('.err'), ls = leer().filter(function (l) { return l.cuenta && (l.debe || l.haber); });
      var msg = !$('#p-con').value.trim() ? 'Escribe el concepto de la partida.' : ls.some(function (l) { return l.debe && l.haber; }) ? 'Cada línea lleva un cargo o un abono, no los dos.' : ls.length < 2 ? 'Agrega al menos un cargo y un abono con su cuenta.' : '';
      var d = ls.reduce(function (a, l) { return a + l.debe; }, 0), h = ls.reduce(function (a, l) { return a + l.haber; }, 0);
      if (!msg && Math.round((d - h) * 100)) msg = 'Los cargos (' + m(d) + ') deben ser iguales a los abonos (' + m(h) + ').';
      if (msg) { er.textContent = msg; er.hidden = false; return; }
      guardar(f, api('c_partida', null, { fecha: $('#p-fecha').value, concepto: $('#p-con').value.trim(), lineas: ls }), 'Partida registrada');
    });
  }

  /* ---------- libro mayor ---------- */
  function vMayor() {
    var cuentas = D.hoja.filas;
    if (!cuentas.length) return titulo('Libro mayor', cap(delMes())) + '<div class="bloque"><p class="vacio">No hay movimientos en ' + esc(D.nombre) + '.</p></div>';
    return titulo('Libro mayor', cap(delMes()) + '. Una cuenta por tabla, con su saldo después de cada partida.') +
      '<div class="herr c-herr"><label for="c-cta">Ir a la cuenta</label><select id="c-cta">' + cuentas.map(function (f) { return '<option value="' + f.codigo + '">' + f.codigo + ' · ' + esc(f.nombre) + '</option>'; }).join('') + '</select></div>' +
      '<div class="mayor">' + cuentas.map(function (f) {
        var cta = D.cuentas.filter(function (c) { return c.codigo === f.codigo; })[0] || {}, acre = cta.naturaleza === 'acreedora';
        var saldo = f.anterior.d - f.anterior.a, filas = '', td = 0, th = 0;
        if (saldo) filas += '<tr class="p-con"><td></td><td></td><td>Saldo anterior</td><td></td><td></td><td class="r">' + m(acre ? -saldo : saldo) + '</td></tr>';
        D.partidas.forEach(function (p) {
          var d = 0, h = 0; p.lineas.forEach(function (l) { if (l.cuenta === f.codigo) { d += l.debe; h += l.haber; } });
          if (!d && !h) return;
          saldo = Math.round((saldo + d - h) * 100) / 100; td += d; th += h;
          filas += '<tr><td>' + fch(p.fecha) + '</td><td class="num">' + esc(p.numero) + '</td><td class="desc">' + esc(p.concepto) + '</td><td class="r">' + m0(d) + '</td><td class="r">' + m0(h) + '</td><td class="r">' + m(acre ? -saldo : saldo) + '</td></tr>';
        });
        return '<section class="bloque t-cuenta" id="mayor-' + f.codigo + '"><h3>' + f.codigo + ' · ' + esc(f.nombre) + ' <small>Naturaleza ' + (cta.naturaleza || '') + '</small></h3><div class="tabla-caja"><table><thead><tr><th>Fecha</th><th>Partida</th><th>Concepto</th><th class="r">Debe</th><th class="r">Haber</th><th class="r">Saldo</th></tr></thead><tbody>' + filas +
          '</tbody><tfoot><tr><td colspan="3">Totales y saldo final</td><td class="r">' + m(td) + '</td><td class="r">' + m(th) + '</td><td class="r">' + m(acre ? -saldo : saldo) + '</td></tr></tfoot></table></div></section>';
      }).join('') + '</div>';
  }
  function enlazarMayor() { var s = $('#c-cta'); if (s) s.addEventListener('change', function () { var t = document.getElementById('mayor-' + this.value); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }

  /* ---------- hoja de trabajo ---------- */
  function vHoja() {
    var H = D.hoja, t = H.totales, hayAnt = t.anterior.d || t.anterior.a;
    var col = function (x, a, b) { return '<td class="r">' + m0(x[a]) + '</td><td class="r">' + m0(x[b]) + '</td>'; };
    var dif = function (x, a, b) { var d = Math.round((x[a] - x[b]) * 100) / 100; return '<td class="r ' + (d ? 'mal' : 'ok') + '" colspan="2">' + (d ? m(d) : '0.00') + '</td>'; };
    return titulo('Hoja de trabajo', 'Balance de comprobación ' + alCierre() + ', con ajustes y cierre') +
      (H.filas.length ? '<div class="tabla-caja"><table class="hoja"><thead><tr><th rowspan="2">Código</th><th rowspan="2">Cuenta</th>' + (hayAnt ? '<th colspan="2" class="c">Saldo anterior</th>' : '') + '<th colspan="2" class="c">Movimientos del mes</th><th colspan="2" class="c">Saldos sin ajustar</th><th colspan="2" class="c">Ajustes</th><th colspan="2" class="c">Saldos ajustados</th><th colspan="2" class="c">Partidas de cierre</th><th colspan="2" class="c">Saldos después del cierre</th></tr><tr>' +
        (hayAnt ? '<th class="r">Deudor</th><th class="r">Acreedor</th>' : '') + '<th class="r">Debe</th><th class="r">Haber</th><th class="r">Deudor</th><th class="r">Acreedor</th><th class="r">Debe</th><th class="r">Haber</th><th class="r">Deudor</th><th class="r">Acreedor</th><th class="r">Debe</th><th class="r">Haber</th><th class="r">Deudor</th><th class="r">Acreedor</th></tr></thead><tbody>' +
        H.filas.map(function (f) { return '<tr><td class="num">' + f.codigo + '</td><td class="desc">' + esc(f.nombre) + '</td>' + (hayAnt ? col(f.anterior, 'd', 'a') : '') + col(f.movimientos, 'd', 'h') + col(f.sin_ajustar, 'd', 'a') + col(f.ajustes, 'd', 'h') + col(f.ajustados, 'd', 'a') + col(f.cierre, 'd', 'h') + col(f.final, 'd', 'a') + '</tr>'; }).join('') +
        '</tbody><tfoot><tr><td colspan="2">Sumas iguales</td>' + (hayAnt ? col(t.anterior, 'd', 'a') : '') + col(t.movimientos, 'd', 'h') + col(t.sin_ajustar, 'd', 'a') + col(t.ajustes, 'd', 'h') + col(t.ajustados, 'd', 'a') + col(t.cierre, 'd', 'h') + col(t.final, 'd', 'a') + '</tr>' +
        '<tr class="dif"><td colspan="2">Diferencia (debe ser cero)</td>' + (hayAnt ? dif(t.anterior, 'd', 'a') : '') + dif(t.movimientos, 'd', 'h') + dif(t.sin_ajustar, 'd', 'a') + dif(t.ajustes, 'd', 'h') + dif(t.ajustados, 'd', 'a') + dif(t.cierre, 'd', 'h') + dif(t.final, 'd', 'a') + '</tr></tfoot></table></div>' +
        (cerrado() ? '' : '<p class="nota">El mes está abierto: las columnas de ajustes y cierre se llenan al cerrar el mes. Puedes ver la vista previa en Cierre del mes.</p>')
        : '<div class="bloque"><p class="vacio">No hay movimientos en ' + esc(D.nombre) + '.</p></div>');
  }

  /* ---------- estados financieros ---------- */
  function lin(t, v, cls) { return '<tr class="' + (cls || '') + '"><td>' + t + '</td><td class="r">' + (v === '' ? '' : m(v)) + '</td></tr>'; }
  function vEstados() {
    var E = D.er, B = D.bg, prelim = !E.cerrado;
    var aviso = prelim ? '<p class="aviso-conta">Estados preliminares: ' + esc(D.nombre) + ' todavía no se ha cerrado, así que no incluyen las partidas de ajuste (depreciación, aguinaldo, vacaciones e IVA) ni el impuesto sobre la renta. Ciérralo en Cierre del mes para obtener los definitivos.</p>' : '';
    var er = '<section class="bloque estado-f"><h3>Estado de resultados</h3><p class="sub">' + cap(delMes()) + '</p><table>' +
      lin('Ventas netas', E.ventas, 'fuerte') + lin('(−) Costo de ventas', E.costo) + lin('Utilidad bruta en ventas', E.bruta, 'total') +
      lin('Gastos de operación', '', 'grupo') + lin('Gastos de venta', E.gastos_venta, 'sang') + lin('Gastos de administración', E.gastos_admin, 'sang') + lin('(−) Total gastos de operación', E.gastos_operacion) +
      lin('Utilidad (pérdida) de operación', E.operacion, 'total') + (E.otros ? lin('(+) Otros ingresos (sobrantes de inventario)', E.otros) : '') +
      lin('Utilidad (pérdida) antes de impuesto', E.antes_isr, 'total') + lin('(−) Impuesto sobre la renta', E.isr) + lin('Utilidad (pérdida) del ejercicio', E.neta, 'final') +
      lin('Aplicación del resultado', '', 'grupo') + lin('Reserva legal', E.reserva, 'sang') + lin('Utilidad a disposición de los socios', E.disponible, 'sang') + '</table>' +
      (E.neta < 0 ? '<p class="nota">Con pérdida, el ISR y la reserva legal son $0.00 y la pérdida se traslada al patrimonio.</p>' : '') + '</section>';
    var a = B.activo, p = B.pasivo, pt = B.patrimonio;
    var bg = '<section class="bloque estado-f"><h3>Balance general</h3><p class="sub">' + cap(alCierre()) + '</p><table>' +
      lin('Activo', '', 'grupo') + lin('Activo corriente', '', 'sub2') + lin('Efectivo y equivalentes de efectivo', a.efectivo, 'sang') + lin('Inventarios', a.inventarios, 'sang') + lin('Crédito fiscal – IVA (remanente)', a.iva_remanente, 'sang') + lin('Total activo corriente', a.corriente, 'total') +
      lin('Activo no corriente', '', 'sub2') + a.ppe.map(function (x) { return lin(esc(x.nombre), x.valor, 'sang'); }).join('') + lin('Total propiedad, planta y equipo al costo', a.ppe_costo, 'sang') + lin('(−) Depreciación acumulada', a.depreciacion, 'sang') + lin('Propiedad, planta y equipo neto', a.ppe_neto, 'sang') +
      lin('Intangibles – gastos de constitución y permisos', a.intangibles, 'sang') + lin('Depósitos en garantía', a.depositos, 'sang') + lin('Total activo no corriente', a.no_corriente, 'total') + lin('Total activo', a.total, 'final') +
      lin('Pasivo', '', 'grupo') + lin('Pasivo corriente', '', 'sub2') + lin('Proveedores', p.proveedores, 'sang') + lin('Retenciones por pagar (ISSS, AFP y renta)', p.retenciones, 'sang') + lin('Provisiones (cuota patronal, IVA por pagar)', p.provisiones, 'sang') + lin('Beneficios a empleados por pagar (aguinaldo y vacaciones)', p.beneficios, 'sang') + lin('Impuesto sobre la renta por pagar', p.isr, 'sang') + lin('IVA – Débito fiscal', p.debito, 'sang') + lin('Total pasivo', p.total, 'total') +
      lin('Patrimonio', '', 'grupo') + lin('Capital social', pt.capital, 'sang') + lin('Reserva legal', pt.reserva, 'sang') + lin('Utilidades del ejercicio', pt.utilidades, 'sang') + lin('(−) Pérdidas del ejercicio', pt.perdidas, 'sang') + (pt.resultado_mes ? lin('Resultado del mes sin cerrar', pt.resultado_mes, 'sang') : '') + lin('Total patrimonio', pt.total, 'total') +
      lin('Total pasivo + patrimonio', B.total_pas_pat, 'final') + '<tr class="' + (B.diferencia ? 'mal' : 'ok') + '"><td>Diferencia (debe ser cero)</td><td class="r">' + m(B.diferencia) + '</td></tr></table></section>';
    var cp = '<section class="bloque estado-f ancho"><h3>Estado de cambios en el patrimonio</h3><p class="sub">' + cap(delMes()) + '</p><div class="tabla-caja"><table><thead><tr><th>Concepto</th><th class="r">Capital social</th><th class="r">Reserva legal</th><th class="r">Resultados</th><th class="r">Total patrimonio</th></tr></thead><tbody>' +
      D.patrimonio.map(function (f, i) { return '<tr' + (i === 0 || i === D.patrimonio.length - 1 ? ' class="total"' : '') + '><td>' + esc(f.concepto) + '</td><td class="r">' + m(f.capital) + '</td><td class="r">' + m(f.reserva) + '</td><td class="r">' + m(f.resultado) + '</td><td class="r">' + m(f.total) + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
    return titulo('Estados financieros', 'Estado de resultados, balance general y estado de cambios en el patrimonio') + aviso + '<div class="estados">' + er + bg + cp + '</div>';
  }

  /* ---------- cierre del mes y supuestos ---------- */
  function vCierre() {
    var h = titulo('Cierre del mes', 'Partidas de ajuste, partidas de cierre y supuestos de ' + esc(D.nombre));
    if (cerrado()) {
      h += '<div class="bloque"><p><b>' + esc(cap(D.nombre)) + ' está cerrado.</b> Las partidas de ajuste y de cierre están en el libro diario y los estados financieros son definitivos.</p>' +
        (D.info.bloqueado ? '<p class="nota">Este mes es el ejercicio del Excel del proyecto y no se puede reabrir.</p>' : '<p class="nota">Si necesitas corregir algo, reabre el mes: se borran sus partidas de ajuste y de cierre, registras la corrección y lo vuelves a cerrar.</p><button class="btn sec" type="button" id="c-reabrir">Reabrir ' + esc(D.nombre) + '</button>') + '</div>';
    } else {
      var C = D.cierre, r = C.resumen;
      var hechoPl = D.planilla.registrada, hechoGa = D.gastos.registrados;
      h += '<div class="dos-c"><section class="bloque"><h3>Antes de cerrar</h3><ul class="check">' +
        '<li class="' + (hechoPl ? 'ok' : 'pend') + '">' + (hechoPl ? 'Planilla del mes registrada' : 'Falta registrar la planilla del mes') + ' <a href="#conta-planilla">Planilla</a></li>' +
        '<li class="' + (hechoGa ? 'ok' : 'pend') + '">' + (hechoGa ? 'Gastos del mes registrados' : 'Faltan los gastos del mes (alquiler, servicios…)') + ' <a href="#conta-costos">Costos mensuales</a></li>' +
        '<li class="ok">Ventas, compras y ajustes de inventario de la tienda: se registran solos</li></ul>' +
        C.avisos.map(function (a) { return '<p class="nota">' + esc(a) + '</p>'; }).join('') + '</section>' +
        '<section class="bloque"><h3>Resultado que se cerrará</h3><div class="vista-previa"><div><span>Ingresos</span><b>' + m(r.ingresos) + '</b></div><div><span>Costos y gastos (con ajustes)</span><b>' + m(r.costos_gastos) + '</b></div><div><span>Utilidad (pérdida) antes de impuesto</span><b>' + m(r.utilidad) + '</b></div><div><span>Impuesto sobre la renta</span><b>' + m(r.isr) + '</b></div><div><span>Reserva legal</span><b>' + m(r.reserva) + '</b></div><div><span>Utilidad (pérdida) del ejercicio</span><b>' + m(r.neta) + '</b></div></div>' +
        '<button class="btn" type="button" id="c-cerrar">Cerrar ' + esc(D.nombre) + '</button></section></div>' +
        '<h3 class="c-sub">Vista previa de las partidas</h3>' +
        (C.partidas.length ? '<div class="tabla-caja"><table class="diario"><thead><tr><th>Fecha</th><th>Partida</th><th>Código</th><th>Cuenta / detalle</th><th class="r">Parcial</th><th class="r">Debe</th><th class="r">Haber</th></tr></thead><tbody>' +
          numerarVista(C.partidas).map(function (p) { return filasPartida(p, false); }).join('') + '</tbody></table></div>' : '<div class="bloque"><p class="vacio">No hay ajustes ni cierres que registrar.</p></div>');
    }
    h += '<h3 class="c-sub" id="supuestos">Supuestos de cierre y planilla</h3><form id="f-sup" class="bloque" novalidate><div class="sup-grid">' + D.supuestos.map(function (s) {
      var esPct = Number(s.valor) < 1 && ['aguinaldo_dias', 'vacacion_dias', 'isss_tope'].indexOf(s.clave) < 0;
      return '<div class="campo"><label for="s-' + s.clave + '">' + esc(s.etiqueta) + '</label><div class="sup-in"><input id="s-' + s.clave + '" data-clave="' + s.clave + '" data-pct="' + (esPct ? 1 : 0) + '" type="number" min="0" step="' + (esPct ? '0.01' : '1') + '" value="' + (esPct ? Math.round(s.valor * 10000) / 100 : Number(s.valor)) + '"><span>' + (esPct ? '%' : s.clave === 'isss_tope' ? '$' : 'días') + '</span></div><small>' + esc(s.nota) + '</small></div>';
    }).join('') + '</div><p class="err" hidden></p><div class="dlg-pie"><button class="btn sec" type="submit">Guardar supuestos</button></div></form>';
    return h;
  }
  function numerarVista(ps) {
    var n = { ajuste: 0, cierre: 0 };
    return ps.map(function (p) {
      n[p.tipo]++;
      var ls = p.lineas.map(function (l) { var c = D.cuentas.filter(function (x) { return x.codigo === l.cuenta; })[0]; return { cuenta: l.cuenta, cuenta_nombre: c ? c.nombre : l.cuenta, subcuenta: l.subcuenta || '', debe: Number(l.debe || 0), haber: Number(l.haber || 0) }; });
      return { id: 0, fecha: p.fecha, numero: (p.tipo === 'ajuste' ? 'A-' : 'C-') + n[p.tipo], origen: 'cierre', concepto: p.concepto, lineas: ls, debe: ls.reduce(function (a, l) { return a + l.debe; }, 0), haber: ls.reduce(function (a, l) { return a + l.haber; }, 0) };
    });
  }
  function enlazarCierre() {
    var c = $('#c-cerrar');
    if (c) c.addEventListener('click', function () {
      U.abrir(U.cab('Cerrar ' + esc(D.nombre), 'Se registran ' + D.cierre.partidas.length + ' partidas de ajuste y de cierre.') + '<form id="f-cerrar" class="campos" novalidate><p class="nota campo full">Después del cierre no se pueden registrar más partidas en este mes, salvo que lo reabras. Si entra una venta de la tienda con fecha de este mes, el cierre se deshace solo para que lo vuelvas a hacer con el dato nuevo.</p><p class="err campo full" hidden></p><div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn" type="submit">Cerrar ' + esc(D.nombre) + '</button></div></form>');
      $('#f-cerrar').addEventListener('submit', function (e) { e.preventDefault(); guardar(this, api('c_cerrar', null, { periodo: per }), cap(D.nombre) + ' cerrado'); });
    });
    var r = $('#c-reabrir');
    if (r) r.addEventListener('click', function () {
      U.abrir(U.cab('Reabrir ' + esc(D.nombre), 'Se borran las partidas de ajuste y de cierre del mes.') + '<form id="f-reabrir" class="campos" novalidate><p class="err campo full" hidden></p><div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn peligro" type="submit">Reabrir ' + esc(D.nombre) + '</button></div></form>');
      $('#f-reabrir').addEventListener('submit', function (e) { e.preventDefault(); guardar(this, api('c_reabrir', null, { periodo: per }), cap(D.nombre) + ' reabierto'); });
    });
    $('#f-sup').addEventListener('submit', function (e) {
      e.preventDefault(); var v = {}, f = this;
      Array.prototype.forEach.call(f.querySelectorAll('[data-clave]'), function (i) { var n = Number(i.value); v[i.dataset.clave] = i.dataset.pct === '1' ? n / 100 : n; });
      var b = f.querySelector('[type=submit]'), er = f.querySelector('.err'); b.disabled = true; er.hidden = true;
      api('c_supuestos', null, { valores: v }).then(function () { U.aviso('Supuestos guardados'); recargar(); }, function (x) { if (x.message === 'sesion') return; er.textContent = x.message; er.hidden = false; b.disabled = false; });
    });
  }

  /* ---------- planilla ---------- */
  function vPlanilla() {
    var P = D.planilla, t = P.totales, ab = !cerrado();
    var acc = P.registrada ? '<span class="estado ok">Planilla de ' + esc(D.nombre) + ' registrada</span>' : ab ? '<button class="btn" type="button" id="c-reg-pl">Registrar planilla de ' + esc(D.nombre) + '</button>' : '<span class="nota">Mes cerrado</span>';
    return titulo('Planilla de salarios', esc(cap(D.nombre)) + '. La renta se calcula con la tabla mensual de retención (Decreto Ejecutivo No. 10 de 2025).') +
      '<div class="herr c-herr">' + acc + '<button class="btn sec" type="button" id="c-emp-nuevo">Agregar empleado</button></div>' +
      '<div class="tabla-caja"><table><thead><tr><th>Empleado</th><th>Cargo</th><th>Área</th><th class="r">Salario</th><th class="r">ISSS 3 %</th><th class="r">AFP 7.25 %</th><th class="r">Renta gravable</th><th class="r">Renta</th><th class="r">Total retenciones</th><th class="r">Líquido a pagar</th><th class="r">ISSS patronal</th><th class="r">AFP patronal</th><th class="r">Total patronal</th><th></th></tr></thead><tbody>' +
      P.filas.map(function (f) { return '<tr><td class="desc">' + esc(f.nombre) + '</td><td>' + esc(f.cargo) + '</td><td>' + (f.area === 'ventas' ? 'Ventas' : 'Administración') + '</td><td class="r">' + m(f.salario) + '</td><td class="r">' + m(f.isss) + '</td><td class="r">' + m(f.afp) + '</td><td class="r">' + m(f.gravable) + '</td><td class="r">' + m(f.renta) + '</td><td class="r">' + m(f.retenciones) + '</td><td class="r">' + m(f.liquido) + '</td><td class="r">' + m(f.isss_patronal) + '</td><td class="r">' + m(f.afp_patronal) + '</td><td class="r">' + m(f.patronal) + '</td><td><button class="btn sec chico" type="button" data-emp="' + f.id + '">Editar</button></td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td colspan="3">Totales</td><td class="r">' + m(t.salario) + '</td><td class="r">' + m(t.isss) + '</td><td class="r">' + m(t.afp) + '</td><td class="r">' + m(t.gravable) + '</td><td class="r">' + m(t.renta) + '</td><td class="r">' + m(t.retenciones) + '</td><td class="r">' + m(t.liquido) + '</td><td class="r">' + m(t.isss_patronal) + '</td><td class="r">' + m(t.afp_patronal) + '</td><td class="r">' + m(t.patronal) + '</td><td></td></tr></tfoot></table></div>' +
      '<div class="dos-c"><section class="bloque"><h3>Por área</h3><div class="vista-previa"><div><span>Salarios del área de ventas (gastos de venta)</span><b>' + m(P.ventas.salario) + '</b></div><div><span>Salarios del área de administración (gastos de administración)</span><b>' + m(P.administracion.salario) + '</b></div></div>' +
      '<p class="nota">Al registrar se crean dos partidas, como en el Excel: el pago de la planilla con sus retenciones y la provisión de la cuota patronal. El aguinaldo y las vacaciones se provisionan al cerrar el mes.</p></section>' +
      '<section class="bloque"><h3>Tabla mensual de retención de renta</h3><table><thead><tr><th class="r">Desde</th><th class="r">% a aplicar</th><th class="r">Sobre el exceso de</th><th class="r">Cuota fija</th></tr></thead><tbody>' +
      P.tabla_renta.map(function (r) { return '<tr><td class="r">' + m(r.desde) + '</td><td class="r">' + pct(r.pct) + '</td><td class="r">' + m(r.exceso) + '</td><td class="r">' + m(r.cuota) + '</td></tr>'; }).join('') + '</tbody></table></section></div>';
  }
  function enlazarPlanilla() {
    var r = $('#c-reg-pl');
    if (r) r.addEventListener('click', function () { r.disabled = true; api('c_planilla_registrar', null, { periodo: per }).then(function () { U.aviso('Planilla registrada en el libro diario'); recargar(); }, function (e) { if (e.message !== 'sesion') U.aviso(e.message); r.disabled = false; }); });
    $('#c-emp-nuevo').addEventListener('click', function () { dEmpleado(null); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-emp]'), function (b) { b.addEventListener('click', function () { dEmpleado(D.planilla.filas.filter(function (f) { return String(f.id) === b.dataset.emp; })[0]); }); });
  }
  function dEmpleado(e) {
    e = e || { nombre: '', cargo: '', area: 'ventas', salario: '' };
    U.abrir(U.cab(e.id ? 'Editar empleado' : 'Agregar empleado', 'Los cambios se aplican a las planillas que registres después.') + '<form id="f-emp" class="campos" novalidate>' +
      '<div class="campo full"><label for="e-nom">Nombre completo</label><input id="e-nom" type="text" maxlength="80" value="' + esc(e.nombre) + '"></div>' +
      '<div class="campo"><label for="e-car">Cargo</label><input id="e-car" type="text" maxlength="60" value="' + esc(e.cargo) + '"></div>' +
      '<div class="campo"><label for="e-area">Área</label><select id="e-area"><option value="ventas"' + (e.area === 'ventas' ? ' selected' : '') + '>Ventas</option><option value="administracion"' + (e.area === 'administracion' ? ' selected' : '') + '>Administración</option></select></div>' +
      '<div class="campo"><label for="e-sal">Salario mensual</label><input id="e-sal" type="number" min="0" step="0.01" inputmode="decimal" value="' + esc(e.salario) + '"></div>' +
      (e.id ? '<div class="campo"><label for="e-act">Estado</label><select id="e-act"><option value="1">Activo</option><option value="0">Ya no trabaja aquí</option></select></div>' : '') +
      '<p class="err campo full" hidden></p><div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn" type="submit">' + (e.id ? 'Guardar cambios' : 'Agregar empleado') + '</button></div></form>');
    $('#f-emp').addEventListener('submit', function (x) {
      x.preventDefault(); var a = $('#e-act');
      guardar(this, api('c_empleado', null, { id: e.id, nombre: $('#e-nom').value, cargo: $('#e-car').value, area: $('#e-area').value, salario: $('#e-sal').value, activo: a ? a.value === '1' : true }), e.id ? 'Empleado actualizado' : 'Empleado agregado');
    });
  }

  /* ---------- costos mensuales ---------- */
  function vCostos() {
    var G = D.gastos, P = D.planilla, S = {}; D.supuestos.forEach(function (s) { S[s.clave] = Number(s.valor); });
    var r2 = function (n) { return Math.round(n * 100) / 100; };
    var ag = r2(P.ventas.salario / 30 * S.aguinaldo_dias / 12) + r2(P.administracion.salario / 30 * S.aguinaldo_dias / 12);
    var va = r2(P.ventas.salario / 30 * S.vacacion_dias * S.vacacion_recargo / 12) + r2(P.administracion.salario / 30 * S.vacacion_dias * S.vacacion_recargo / 12);
    var personal = P.filas.map(function (f) { return ['Salario ' + f.cargo.toLowerCase() + ' – ' + f.nombre, f.salario, false]; })
      .concat([['ISSS patronal (' + pct(S.isss_patronal) + ')', P.totales.isss_patronal, false], ['AFP patronal (' + pct(S.afp_patronal) + ')', P.totales.afp_patronal, false], ['Provisión de aguinaldo', r2(ag), false], ['Provisión de vacaciones (recargo ' + pct(S.vacacion_recargo) + ')', r2(va), false]]);
    var grupos = [['Personal', 'PERSONAL'], ['Local', 'LOCAL Y SERVICIOS'], ['Transporte', 'TRANSPORTE'], ['Marketing', 'VENTAS Y MARKETING'], ['Otros', 'OTROS']];
    var total = 0, ivaB = 0, filas = '';
    grupos.forEach(function (g) {
      filas += '<tr class="p-sec"><td colspan="5">' + g[1] + '</td></tr>';
      if (g[0] === 'Personal') personal.forEach(function (x) { total += x[1]; filas += '<tr><td class="desc">' + esc(x[0]) + '</td><td>No</td><td class="r">' + m(x[1]) + '</td><td><small>Planilla</small></td><td></td></tr>'; });
      G.lista.filter(function (x) { return x.categoria === g[0]; }).forEach(function (x) {
        var v = x.activo === false ? 0 : Number(x.monto); total += v; if (x.aplica_iva) ivaB += v;
        filas += '<tr><td class="desc">' + esc(x.concepto) + '</td><td>' + (x.aplica_iva ? 'Sí' : 'No') + '</td><td class="r">' + m(v) + '</td><td><small>' + esc(x.subcuenta) + '</small></td><td><button class="btn sec chico" type="button" data-gasto="' + x.id + '">Editar</button></td></tr>';
      });
    });
    var impr = r2(total * (S.imprevistos || 0)), ivaC = r2(ivaB * S.iva);
    filas += '<tr class="p-sec"><td colspan="5">PRESUPUESTO</td></tr><tr><td class="desc">Imprevistos (' + pct(S.imprevistos) + ' de los gastos anteriores)</td><td>No</td><td class="r">' + m(impr) + '</td><td><small>Solo presupuesto, no se contabiliza</small></td><td></td></tr>';
    var ab = !cerrado();
    return titulo('Costos y gastos mensuales', 'Gastos de operación de ' + esc(D.nombre) + ' · montos sin IVA') +
      '<div class="herr c-herr">' + (G.registrados ? '<span class="estado ok">Gastos de ' + esc(D.nombre) + ' registrados</span>' : ab ? '<button class="btn" type="button" id="c-reg-ga">Registrar pago de gastos de ' + esc(D.nombre) + '</button>' : '<span class="nota">Mes cerrado</span>') + '</div>' +
      '<div class="tabla-caja"><table><thead><tr><th>Concepto</th><th>Aplica IVA</th><th class="r">Monto del mes</th><th>Cuenta</th><th></th></tr></thead><tbody>' + filas +
      '</tbody><tfoot><tr><td colspan="2">Total gastos del mes (sin IVA)</td><td class="r">' + m(total + impr) + '</td><td colspan="2"></td></tr><tr><td colspan="2">IVA crédito fiscal (gastos con IVA)</td><td class="r">' + m(ivaC) + '</td><td colspan="2"></td></tr><tr><td colspan="2">Total a pagar en el mes (con IVA)</td><td class="r">' + m(total + impr + ivaC) + '</td><td colspan="2"></td></tr></tfoot></table></div>' +
      '<p class="nota">El personal se toma de la planilla. Al registrar el pago se crean ' + G.vista.length + ' partidas agrupadas como en el Excel (alquiler, servicios básicos, papelería y aseo, gastos sin IVA y varios), pagadas en efectivo.</p>';
  }
  function enlazarCostos() {
    var r = $('#c-reg-ga');
    if (r) r.addEventListener('click', function () { r.disabled = true; api('c_gastos_registrar', null, { periodo: per }).then(function (d) { U.aviso(d.partidas + ' partidas de gastos registradas'); recargar(); }, function (e) { if (e.message !== 'sesion') U.aviso(e.message); r.disabled = false; }); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-gasto]'), function (b) {
      b.addEventListener('click', function () {
        var g = D.gastos.lista.filter(function (x) { return String(x.id) === b.dataset.gasto; })[0];
        U.abrir(U.cab('Editar gasto', esc(g.concepto)) + '<form id="f-gasto" class="campos" novalidate><div class="campo"><label for="g-monto">Monto mensual sin IVA</label><input id="g-monto" type="number" min="0" step="0.01" inputmode="decimal" value="' + Number(g.monto).toFixed(2) + '"></div>' +
          '<div class="campo"><label for="g-act">Se paga este mes</label><select id="g-act"><option value="1"' + (g.activo !== false ? ' selected' : '') + '>Sí</option><option value="0"' + (g.activo === false ? ' selected' : '') + '>No</option></select></div>' +
          '<p class="nota campo full">Cuenta: ' + esc(g.cuenta + ' · ' + g.subcuenta) + (g.aplica_iva ? ' · lleva IVA crédito fiscal' : ' · sin IVA') + '</p><p class="err campo full" hidden></p><div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn" type="submit">Guardar</button></div></form>');
        $('#f-gasto').addEventListener('submit', function (e) { e.preventDefault(); guardar(this, api('c_gasto', null, { id: g.id, monto: $('#g-monto').value, activo: $('#g-act').value === '1' }), 'Gasto actualizado'); });
      });
    });
  }

  /* ---------- activo fijo (inversión inicial) ---------- */
  function vActivos() {
    var A = D.activos, cats = [], S = {}; D.supuestos.forEach(function (s) { S[s.clave] = Number(s.valor); });
    A.lista.forEach(function (a) { if (cats.indexOf(a.categoria) < 0) cats.push(a.categoria); });
    var tot = { sub: 0, iva: 0, total: 0 }, filas = '';
    cats.forEach(function (c) {
      var ls = A.lista.filter(function (a) { return a.categoria === c; }), s = { sub: 0, iva: 0, total: 0 };
      filas += '<tr class="p-sec"><td colspan="7">' + esc(c.toUpperCase()) + (A.depreciables.indexOf(c) >= 0 ? ' · se deprecia' : '') + '</td></tr>';
      ls.forEach(function (a) { s.sub += Number(a.subtotal); s.iva += Number(a.iva); s.total += Number(a.total);
        filas += '<tr><td class="desc">' + esc(a.concepto) + '<small>' + esc(a.fuente) + '</small></td><td class="r">' + a.cantidad + '</td><td class="r">' + m(a.precio_mercado) + '</td><td>' + (a.aplica_iva ? 'Sí' : 'No') + '</td><td class="r">' + m(a.subtotal) + '</td><td class="r">' + m(a.iva) + '</td><td class="r">' + m(a.total) + '</td></tr>'; });
      filas += '<tr class="total"><td colspan="4">Subtotal ' + esc(c) + '</td><td class="r">' + m(s.sub) + '</td><td class="r">' + m(s.iva) + '</td><td class="r">' + m(s.total) + '</td></tr>';
      tot.sub += s.sub; tot.iva += s.iva; tot.total += s.total;
    });
    var dep = A.depreciables.map(function (c) {
      var costo = A.lista.filter(function (a) { return a.categoria === c; }).reduce(function (x, a) { return x + Number(a.subtotal); }, 0), cuota = Math.round(costo * S.depreciacion / 12 * 100) / 100, ac = A.acumulada[c] || 0;
      return '<tr><td>' + esc(c) + '</td><td class="r">' + m(costo) + '</td><td class="r">' + m(cuota) + '</td><td class="r">' + m(ac) + '</td><td class="r">' + m(costo - ac) + '</td><td class="r">' + (cuota ? Math.ceil((costo - ac) / cuota) : 0) + '</td></tr>';
    }).join('');
    return titulo('Activo fijo e inversión inicial', 'Todo lo que se pagó una sola vez para poner el local · base de la depreciación') +
      '<section class="bloque"><h3>Depreciación (línea recta, ' + pct(S.depreciacion) + ' anual ÷ 12) ' + alCierre() + '</h3><div class="tabla-caja"><table><thead><tr><th>Grupo</th><th class="r">Costo sin IVA</th><th class="r">Cuota mensual</th><th class="r">Depreciación acumulada</th><th class="r">Valor en libros</th><th class="r">Meses que faltan</th></tr></thead><tbody>' + dep + '</tbody></table></div>' +
      '<p class="nota">Los gastos de constitución y permisos, el depósito del alquiler y la caja chica no se deprecian.</p></section>' +
      '<div class="tabla-caja" style="margin-top:16px"><table><thead><tr><th>Concepto</th><th class="r">Cantidad</th><th class="r">Precio de mercado</th><th>IVA</th><th class="r">Subtotal sin IVA</th><th class="r">IVA crédito fiscal</th><th class="r">Total</th></tr></thead><tbody>' + filas +
      '</tbody><tfoot><tr><td colspan="4">Total inversión inicial</td><td class="r">' + m(tot.sub) + '</td><td class="r">' + m(tot.iva) + '</td><td class="r">' + m(tot.total) + '</td></tr></tfoot></table></div>' +
      '<p class="nota">La inversión inicial forma parte del capital social de la partida n.º 1 de octubre, junto con el inventario inicial y el capital de trabajo ($27,685.78 en total).</p>';
  }

  /* ---------- inventario por categoría ---------- */
  function vCategorias() {
    var C = D.categorias.slice().sort(function (a, b) { return b.costo - a.costo; }), T = C.reduce(function (t, c) { t.a += c.articulos; t.u += c.unidades; t.c += c.costo; t.i += c.iva; t.v += c.valor_venta; return t; }, { a: 0, u: 0, c: 0, i: 0, v: 0 });
    return titulo('Inventario por categoría', 'Existencias actuales de la tienda, al costo promedio del kardex') +
      '<div class="tabla-caja"><table><thead><tr><th>Categoría</th><th class="r">Artículos distintos</th><th class="r">Unidades</th><th class="r">Costo total (sin IVA)</th><th class="r">IVA crédito fiscal</th><th class="r">Valor de venta (sin IVA)</th><th class="r">Margen bruto</th><th class="r">% del costo total</th></tr></thead><tbody>' +
      C.map(function (c) { return '<tr><td>' + esc(c.categoria) + '</td><td class="r">' + c.articulos + '</td><td class="r">' + c.unidades + '</td><td class="r">' + m(c.costo) + '</td><td class="r">' + m(c.iva) + '</td><td class="r">' + m(c.valor_venta) + '</td><td class="r">' + m(c.valor_venta - c.costo) + '</td><td class="r">' + (T.c ? pct(c.costo / T.c) : '') + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td>Total</td><td class="r">' + T.a + '</td><td class="r">' + T.u + '</td><td class="r">' + m(T.c) + '</td><td class="r">' + m(T.i) + '</td><td class="r">' + m(T.v) + '</td><td class="r">' + m(T.v - T.c) + '</td><td class="r">100 %</td></tr></tfoot></table></div>';
  }

  /* ---------- catálogo ---------- */
  function vCatalogo() {
    var tipos = [['activo', 'Activo'], ['pasivo', 'Pasivo'], ['patrimonio', 'Patrimonio'], ['costo', 'Costos'], ['gasto', 'Gastos'], ['ingreso', 'Ingresos'], ['cierre', 'Cuenta de cierre']];
    var saldo = {}; D.hoja.filas.forEach(function (f) { saldo[f.codigo] = f.neto.final; });
    return titulo('Catálogo de cuentas', 'Cuentas de mayor de UNIONDEV, S.A. de C.V. Las subcuentas se escriben en el detalle de cada partida.') +
      '<div class="herr c-herr"><button class="btn sec" type="button" id="c-cta-nueva">Agregar cuenta</button></div>' +
      '<div class="tabla-caja"><table><thead><tr><th>Código</th><th>Cuenta</th><th>Naturaleza</th><th>Descripción</th><th class="r">Saldo ' + alCierre() + '</th></tr></thead><tbody>' +
      tipos.map(function (t) {
        var cs = D.cuentas.filter(function (c) { return c.tipo === t[0]; }); if (!cs.length) return '';
        return '<tr class="p-sec"><td colspan="5">' + t[1].toUpperCase() + '</td></tr>' + cs.map(function (c) { var s = saldo[c.codigo] || 0; return '<tr><td class="num">' + c.codigo + '</td><td>' + esc(c.nombre) + '</td><td>' + (c.naturaleza === 'deudora' ? 'Deudora' : 'Acreedora') + '</td><td class="desc"><small>' + esc(c.descripcion) + '</small></td><td class="r">' + (s ? m(c.naturaleza === 'acreedora' ? -s : s) : '') + '</td></tr>'; }).join('');
      }).join('') + '</tbody></table></div>';
  }
  function enlazarCatalogo() {
    $('#c-cta-nueva').addEventListener('click', function () {
      U.abrir(U.cab('Agregar cuenta', 'El primer número define el tipo: 1 activo, 2 pasivo, 3 patrimonio, 4 gastos, 5 ingresos.') + '<form id="f-cta" class="campos" novalidate><div class="campo"><label for="k-cod">Código</label><input id="k-cod" type="text" inputmode="numeric" maxlength="4" placeholder="1102"></div><div class="campo"><label for="k-nom">Nombre</label><input id="k-nom" type="text" maxlength="80" placeholder="Cuentas por cobrar"></div><div class="campo full"><label for="k-des">Descripción <span class="opc">(opcional)</span></label><input id="k-des" type="text" maxlength="200"></div><p class="err campo full" hidden></p><div class="dlg-pie campo full"><button class="btn sec" type="button" data-cerrar>Cancelar</button><button class="btn" type="submit">Agregar cuenta</button></div></form>');
      $('#f-cta').addEventListener('submit', function (e) { e.preventDefault(); guardar(this, api('c_cuenta', null, { codigo: $('#k-cod').value, nombre: $('#k-nom').value, descripcion: $('#k-des').value }), 'Cuenta agregada'); });
    });
  }

  /* ---------- control ---------- */
  function vControl() {
    var malos = D.control.filter(function (c) { return !c.ok; }).length;
    return titulo('Control de cuadres', 'Cada fila compara dos valores que deben ser iguales en ' + esc(D.nombre) + '.') +
      '<div class="tabla-caja"><table><thead><tr><th>Verificación</th><th class="r">Valor A</th><th class="r">Valor B</th><th class="r">Diferencia</th><th>Estado</th></tr></thead><tbody>' +
      D.control.map(function (c) { return '<tr><td class="desc">' + esc(c.t) + (c.nota ? '<small>' + esc(c.nota) + '</small>' : '') + '</td><td class="r">' + m(c.a) + '</td><td class="r">' + m(c.b) + '</td><td class="r">' + m(Math.round((c.a - c.b) * 100) / 100) + '</td><td>' + (c.ok ? '<span class="estado ok">OK</span>' : '<span class="estado mal">Revisar</span>') + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td colspan="4">Resultado general</td><td>' + (malos ? '<span class="estado mal">' + malos + ' por revisar</span>' : '<span class="estado ok">Todo OK</span>') + '</td></tr></tfoot></table></div>';
  }
});
