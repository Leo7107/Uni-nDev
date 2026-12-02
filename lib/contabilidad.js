/* Cálculos contables de UniónDev: planilla, partidas de gastos, ajustes y cierre del mes, hoja de trabajo y estados financieros.
   Trabaja sobre los movimientos del libro diario (vista libro_diario_v) ya leídos de la base de datos. */
'use strict';

/* Redondeo a centavos como Excel (mitad hacia arriba), sin el error de los decimales binarios (650 × 0.0875 = 56.875 → 56.88). */
const r2 = n => { const x = Number((Number(n) * 100).toFixed(6)); return (x < 0 ? -Math.round(-x) : Math.round(x)) / 100; };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = per => { const [y, m] = per.split('-'); return MESES[+m - 1] + ' de ' + y; };
const ultimoDia = per => { const [y, m] = per.split('-').map(Number); return per + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0'); };

/* Tabla MENSUAL de retención de renta (Decreto Ejecutivo No. 10 de 2025), la misma del Excel. */
const TABLA_RENTA = [
  { desde: 0.01, pct: 0, exceso: 0, cuota: 0 },
  { desde: 550.01, pct: 0.10, exceso: 550, cuota: 17.67 },
  { desde: 895.25, pct: 0.20, exceso: 895.24, cuota: 60 },
  { desde: 2038.11, pct: 0.30, exceso: 2038.10, cuota: 288.57 }
];
function renta(gravable) {
  let t = TABLA_RENTA[0];
  for (const f of TABLA_RENTA) if (gravable >= f.desde) t = f;
  return r2((gravable - t.exceso) * t.pct + t.cuota);
}

/* Categorías de la inversión inicial que se deprecian, y su subcuenta de depreciación acumulada. */
const DEPRECIABLES = {
  'Mobiliario': '120204 Dep. acumulada de mobiliario y equipo de oficina',
  'Adecuación del local': '120209 Dep. acumulada de adiciones y mejoras',
  'Caja y punto de venta': '120210 Dep. acumulada de equipo de cómputo y punto de venta',
  'Seguridad': '120211 Dep. acumulada de equipo de seguridad'
};

function sup(S, k, def) { const v = S[k]; return v == null ? def : Number(v); }

/* ---------- planilla ---------- */
function planilla(empleados, S) {
  const tope = sup(S, 'isss_tope', 1000);
  const filas = empleados.filter(e => e.activo !== false).map(e => {
    const sal = Number(e.salario), base = Math.min(sal, tope);
    const isss = r2(base * sup(S, 'isss_laboral', 0.03)), afp = r2(sal * sup(S, 'afp_laboral', 0.0725));
    const gravable = r2(sal - isss - afp), ren = renta(gravable);
    const ret = r2(isss + afp + ren);
    const isssP = r2(base * sup(S, 'isss_patronal', 0.075)), afpP = r2(sal * sup(S, 'afp_patronal', 0.0875));
    return { id: e.id, nombre: e.nombre, cargo: e.cargo, area: e.area, salario: sal, isss, afp, gravable, renta: ren, retenciones: ret, liquido: r2(sal - ret), isss_patronal: isssP, afp_patronal: afpP, patronal: r2(isssP + afpP) };
  });
  const suma = k => r2(filas.reduce((a, f) => a + f[k], 0));
  const area = (a, k) => r2(filas.filter(f => f.area === a).reduce((s, f) => s + f[k], 0));
  return {
    filas,
    totales: { salario: suma('salario'), isss: suma('isss'), afp: suma('afp'), gravable: suma('gravable'), renta: suma('renta'), retenciones: suma('retenciones'), liquido: suma('liquido'), isss_patronal: suma('isss_patronal'), afp_patronal: suma('afp_patronal'), patronal: suma('patronal') },
    ventas: { salario: area('ventas', 'salario'), isss_patronal: area('ventas', 'isss_patronal'), afp_patronal: area('ventas', 'afp_patronal'), patronal: area('ventas', 'patronal') },
    administracion: { salario: area('administracion', 'salario'), isss_patronal: area('administracion', 'isss_patronal'), afp_patronal: area('administracion', 'afp_patronal'), patronal: area('administracion', 'patronal') }
  };
}

/* Las dos partidas de planilla del Excel: pago con retenciones (n.º 4) y provisión de la cuota patronal (n.º 5). */
function partidasPlanilla(per, pl) {
  const f = ultimoDia(per), mes = MESES[+per.split('-')[1] - 1], t = pl.totales, v = pl.ventas, a = pl.administracion;
  const l = [];
  if (v.salario) l.push({ cuenta: '4102', subcuenta: '410201 Sueldos y comisiones', debe: v.salario });
  if (a.salario) l.push({ cuenta: '4103', subcuenta: '410301 Sueldos', debe: a.salario });
  l.push({ cuenta: '2105', subcuenta: '210501 Cotización ISSS', haber: t.isss });
  l.push({ cuenta: '2105', subcuenta: '210502 Cotización a fondo de pensiones (AFP)', haber: t.afp });
  if (t.renta) l.push({ cuenta: '2105', subcuenta: '210503 Retención de impuesto sobre la renta', haber: t.renta });
  l.push({ cuenta: '1101', subcuenta: '110101 Caja general', haber: t.liquido });
  const p = [];
  if (v.patronal) { p.push({ cuenta: '4102', subcuenta: '410207 Cuota patronal I.S.S.S.', debe: v.isss_patronal }); p.push({ cuenta: '4102', subcuenta: '410208 Cuota patronal A.F.P.', debe: v.afp_patronal }); }
  if (a.patronal) { p.push({ cuenta: '4103', subcuenta: '410307 Cuota patronal I.S.S.S.', debe: a.isss_patronal }); p.push({ cuenta: '4103', subcuenta: '410308 Cuota patronal A.F.P.', debe: a.afp_patronal }); }
  p.push({ cuenta: '2104', subcuenta: '210401 Cuota patronal ISSS', haber: t.isss_patronal });
  p.push({ cuenta: '2104', subcuenta: '210402 Cuota patronal AFP', haber: t.afp_patronal });
  return [
    { fecha: f, tipo: 'operacion', origen: 'planilla', ref: 'planilla:' + per + ':pago', concepto: 'Pago de planilla de ' + mes + ', con retenciones de ISSS, AFP y renta', lineas: l },
    { fecha: f, tipo: 'operacion', origen: 'planilla', ref: 'planilla:' + per + ':patronal', concepto: 'Provisión de la cuota patronal de ISSS y AFP de ' + mes, lineas: p }
  ];
}

/* ---------- gastos del mes (hoja Costos mensuales) ---------- */
const GRUPOS = {
  alquiler: mes => 'Pago del alquiler del local de ' + mes,
  servicios: () => 'Pago de servicios básicos: energía eléctrica, agua e internet/telefonía',
  insumos: () => 'Compra de papelería, rollos térmicos, bolsas y artículos de aseo',
  sin_iva: () => 'Pago de honorarios del contador, tasas municipales y publicidad en redes (sin IVA)',
  varios: () => 'Pago de combustible, entregas a domicilio, sistema DTE y mantenimiento menor'
};
function partidasGastos(per, gastos, S) {
  const iva = sup(S, 'iva', 0.13), mes = MESES[+per.split('-')[1] - 1], f = ultimoDia(per), grupos = [];
  gastos.filter(g => g.activo !== false && Number(g.monto) > 0).forEach(g => {
    let gr = grupos.find(x => x.grupo === g.grupo);
    if (!gr) { gr = { grupo: g.grupo, items: [] }; grupos.push(gr); }
    gr.items.push(g);
  });
  return grupos.map(gr => {
    const lin = [];
    ['4102', '4103'].concat(gr.items.map(i => i.cuenta)).filter((c, i, a) => a.indexOf(c) === i).forEach(c => {
      gr.items.filter(i => i.cuenta === c).forEach(i => {
        const ya = lin.find(x => x.cuenta === c && x.subcuenta === i.subcuenta);
        if (ya) ya.debe = r2(ya.debe + Number(i.monto)); else lin.push({ cuenta: c, subcuenta: i.subcuenta, debe: Number(i.monto) });
      });
    });
    const baseIva = r2(gr.items.filter(i => i.aplica_iva).reduce((a, i) => a + Number(i.monto), 0));
    const ivaC = r2(baseIva * iva);
    if (ivaC) lin.push({ cuenta: '1108', debe: ivaC });
    const tot = r2(lin.reduce((a, x) => a + x.debe, 0));
    lin.push({ cuenta: '1101', haber: tot });
    return { fecha: f, tipo: 'operacion', origen: 'gastos', ref: 'gastos:' + per + ':' + gr.grupo, concepto: (GRUPOS[gr.grupo] || (() => 'Pago de gastos del mes'))(mes), lineas: lin };
  });
}

/* ---------- movimientos, numeración y saldos ---------- */
function agrupar(movs) {
  const porId = new Map();
  for (const m of movs) {
    let p = porId.get(m.partida_id);
    if (!p) { p = { id: m.partida_id, periodo: m.periodo, fecha: String(m.fecha).slice(0, 10), tipo: m.tipo, numero: m.numero, orden_importado: m.orden_importado, concepto: m.concepto, origen: m.origen, ref: m.ref, lineas: [] }; porId.set(m.partida_id, p); }
    p.lineas.push({ orden: m.orden, cuenta: m.cuenta, cuenta_nombre: m.cuenta_nombre, subcuenta: m.subcuenta || '', debe: Number(m.debe), haber: Number(m.haber) });
  }
  const partidas = [...porId.values()];
  partidas.forEach(p => p.lineas.sort((a, b) => a.orden - b.orden));
  const peso = { operacion: 0, ajuste: 1, cierre: 2 };
  partidas.sort((a, b) => a.periodo.localeCompare(b.periodo) || peso[a.tipo] - peso[b.tipo] || (a.orden_importado || 0) - (b.orden_importado || 0) || a.fecha.localeCompare(b.fecha) || a.id - b.id);
  const cont = {};
  partidas.forEach(p => {
    const k = p.periodo + p.tipo; cont[k] = (cont[k] || 0) + 1;
    if (!p.numero) p.numero = (p.tipo === 'ajuste' ? 'A-' : p.tipo === 'cierre' ? 'C-' : '') + cont[k];
    p.debe = r2(p.lineas.reduce((a, l) => a + l.debe, 0)); p.haber = r2(p.lineas.reduce((a, l) => a + l.haber, 0));
  });
  return partidas;
}

/* Saldo neto (debe − haber) por cuenta de las partidas que cumplan el filtro. */
function saldos(partidas, filtro, porSub) {
  const s = {};
  for (const p of partidas) if (filtro(p)) for (const l of p.lineas) {
    const k = porSub ? l.cuenta + '|' + l.subcuenta : l.cuenta;
    s[k] = r2((s[k] || 0) + l.debe - l.haber);
  }
  return s;
}
const lado = n => n > 0.004 ? { d: r2(n), a: 0 } : n < -0.004 ? { d: 0, a: r2(-n) } : { d: 0, a: 0 };

/* Hoja de trabajo (balance de comprobación con ajustes y cierre), igual que la del Excel, más el saldo del mes anterior. */
function hojaTrabajo(partidas, per, cuentas) {
  const sumas = (f) => { const d = {}, h = {}; for (const p of partidas) if (f(p)) for (const l of p.lineas) { d[l.cuenta] = r2((d[l.cuenta] || 0) + l.debe); h[l.cuenta] = r2((h[l.cuenta] || 0) + l.haber); } return { d, h }; };
  const ant = saldos(partidas, p => p.periodo < per);
  const mov = sumas(p => p.periodo === per && p.tipo === 'operacion');
  const aju = sumas(p => p.periodo === per && p.tipo === 'ajuste');
  const cie = sumas(p => p.periodo === per && p.tipo === 'cierre');
  const filas = [];
  for (const c of cuentas) {
    const k = c.codigo, a0 = ant[k] || 0;
    const md = mov.d[k] || 0, mh = mov.h[k] || 0, ad = aju.d[k] || 0, ah = aju.h[k] || 0, cd = cie.d[k] || 0, ch = cie.h[k] || 0;
    if (!a0 && !md && !mh && !ad && !ah && !cd && !ch) continue;
    const sinAj = r2(a0 + md - mh), ajus = r2(sinAj + ad - ah), fin = r2(ajus + cd - ch);
    filas.push({ codigo: k, nombre: c.nombre, tipo: c.tipo, anterior: lado(a0), movimientos: { d: md, h: mh }, sin_ajustar: lado(sinAj), ajustes: { d: ad, h: ah }, ajustados: lado(ajus), cierre: { d: cd, h: ch }, final: lado(fin), neto: { sin_ajustar: sinAj, ajustados: ajus, final: fin } });
  }
  const tot = {};
  ['anterior', 'movimientos', 'sin_ajustar', 'ajustes', 'ajustados', 'cierre', 'final'].forEach(col => {
    const k1 = col === 'movimientos' || col === 'ajustes' || col === 'cierre' ? ['d', 'h'] : ['d', 'a'];
    tot[col] = { [k1[0]]: r2(filas.reduce((s, f) => s + f[col][k1[0]], 0)), [k1[1]]: r2(filas.reduce((s, f) => s + f[col][k1[1]], 0)) };
  });
  return { filas, totales: tot };
}

/* ---------- ajustes y cierre del mes ---------- */
function calcularCierre(partidas, per, ctx) {
  const S = ctx.S || ctx.supuestos || {}, f = ultimoDia(per), mes = MESES[+per.split('-')[1] - 1];
  const hasta = p => p.periodo <= per;
  const lista = [], avisos = [];
  let sal = saldos(partidas, hasta), salSub = saldos(partidas, hasta, true);
  const aplicar = pa => { for (const l of pa.lineas) { sal[l.cuenta] = r2((sal[l.cuenta] || 0) + (l.debe || 0) - (l.haber || 0)); } };
  const agregar = pa => { pa.lineas = pa.lineas.filter(l => r2(l.debe || 0) || r2(l.haber || 0)); if (pa.lineas.length) { lista.push(pa); aplicar(pa); } };

  // A) Inventario al valor del kardex (redondeos del costo promedio o diferencias de conteo). Solo si no hay movimientos posteriores.
  if (ctx.kardexValor != null) {
    const dif = r2(ctx.kardexValor - (sal['1104'] || 0));
    if (Math.abs(dif) >= 0.01) agregar({ fecha: f, tipo: 'ajuste', concepto: 'Ajuste del inventario al valor del kardex (diferencias de redondeo del costo promedio)', lineas: dif > 0
      ? [{ cuenta: '1104', debe: dif }, { cuenta: '4105', subcuenta: '410501 Costo de lo vendido', haber: dif }]
      : [{ cuenta: '4105', subcuenta: '410501 Costo de lo vendido', debe: -dif }, { cuenta: '1104', haber: -dif }] });
  } else avisos.push('Hay movimientos de inventario después de este mes: el ajuste del inventario al kardex se omite.');

  // B) Depreciación (línea recta, tasa anual ÷ 12), sin pasar del costo de cada grupo.
  const tasa = sup(S, 'depreciacion', 0.25), dep = [];
  for (const cat of Object.keys(DEPRECIABLES)) {
    const costo = r2(ctx.activos.filter(a => a.categoria === cat).reduce((s, a) => s + Number(a.subtotal), 0));
    if (!costo) continue;
    const acum = -(salSub['1202|' + DEPRECIABLES[cat]] || 0);
    const cuota = Math.min(r2(costo * tasa / 12), r2(costo - acum));
    if (cuota > 0) dep.push({ cuenta: '1202', subcuenta: DEPRECIABLES[cat], haber: cuota });
  }
  if (dep.length) agregar({ fecha: f, tipo: 'ajuste', concepto: 'Depreciación de activo fijo de ' + mes + ' (' + r2(tasa * 100) + ' % anual ÷ 12, línea recta)', lineas: [{ cuenta: '4103', debe: r2(dep.reduce((s, l) => s + l.haber, 0)) }].concat(dep) });

  // C) Aguinaldo y D) vacaciones, sobre los salarios de la planilla.
  const pl = planilla(ctx.empleados, S), sv = pl.ventas.salario, sa = pl.administracion.salario;
  const dA = sup(S, 'aguinaldo_dias', 10), dV = sup(S, 'vacacion_dias', 15), rV = sup(S, 'vacacion_recargo', 0.30);
  const agV = r2(sv / 30 * dA / 12), agA = r2(sa / 30 * dA / 12);
  if (agV + agA) agregar({ fecha: f, tipo: 'ajuste', concepto: 'Provisión mensual de aguinaldo (' + dA + ' días de salario al año ÷ 12)', lineas: [
    { cuenta: '4102', subcuenta: '410204 Aguinaldos', debe: agV }, { cuenta: '4103', subcuenta: '410304 Aguinaldos', debe: agA },
    { cuenta: '2103', subcuenta: '21030503 Aguinaldos por pagar', haber: r2(agV + agA) }] });
  const vaV = r2(sv / 30 * dV * rV / 12), vaA = r2(sa / 30 * dV * rV / 12);
  if (vaV + vaA) agregar({ fecha: f, tipo: 'ajuste', concepto: 'Provisión mensual del recargo de vacaciones (' + dV + ' días × ' + r2(rV * 100) + ' % al año ÷ 12)', lineas: [
    { cuenta: '4102', subcuenta: '410203 Vacaciones', debe: vaV }, { cuenta: '4103', subcuenta: '410303 Vacaciones', debe: vaA },
    { cuenta: '2103', subcuenta: '21030502 Vacaciones por pagar', haber: r2(vaV + vaA) }] });

  // E) Liquidación del IVA: débito contra crédito; la diferencia es IVA por pagar o queda como remanente.
  const deb = r2(-(sal['2108'] || 0)), cre = r2(sal['1108'] || 0);
  if (deb > 0) agregar({ fecha: f, tipo: 'ajuste', concepto: 'Liquidación del IVA del mes: débito fiscal contra crédito fiscal', lineas: [
    { cuenta: '2108', subcuenta: '210801 Débito fiscal sobre ventas – IVA', debe: deb },
    { cuenta: '1108', haber: Math.min(deb, Math.max(cre, 0)) },
    { cuenta: '2104', subcuenta: '210405 IVA por pagar', haber: r2(Math.max(0, deb - Math.max(cre, 0))) }] });

  // Cierre: ingresos, costos y gastos contra Pérdidas y ganancias; ISR, reserva legal y traslado del resultado.
  const cuentas = ctx.cuentas, tipoDe = c => (cuentas.find(x => x.codigo === c) || {}).tipo;
  const ing = Object.keys(sal).filter(c => tipoDe(c) === 'ingreso' && sal[c] < -0.004).sort();
  const gas = Object.keys(sal).filter(c => (tipoDe(c) === 'costo' || tipoDe(c) === 'gasto') && sal[c] > 0.004).sort((a, b) => (a === '4105' ? -1 : b === '4105' ? 1 : a.localeCompare(b)));
  const totIng = r2(ing.reduce((s, c) => s - sal[c], 0)), totGas = r2(gas.reduce((s, c) => s + sal[c], 0));
  if (totIng) agregar({ fecha: f, tipo: 'cierre', concepto: 'Cierre de las cuentas de ingresos contra Pérdidas y ganancias', lineas: ing.map(c => ({ cuenta: c, debe: -sal[c] })).concat([{ cuenta: '6101', haber: totIng }]) });
  if (totGas) agregar({ fecha: f, tipo: 'cierre', concepto: 'Cierre del costo de ventas y de los gastos de operación contra Pérdidas y ganancias', lineas: [{ cuenta: '6101', debe: totGas }].concat(gas.map(c => ({ cuenta: c, haber: sal[c] }))) });
  const util = r2(totIng - totGas);
  const isr = r2(Math.max(0, util) * sup(S, 'isr', 0.25));
  if (isr) agregar({ fecha: f, tipo: 'cierre', concepto: 'Provisión del impuesto sobre la renta (' + r2(sup(S, 'isr', 0.25) * 100) + ' %)', lineas: [{ cuenta: '6101', debe: isr }, { cuenta: '2106', haber: isr }] });
  const neta = r2(util - isr);
  let reserva = 0;
  if (neta > 0) {
    const capital = -(sal['3102'] || 0), yaReserva = -(sal['3108'] || 0);
    reserva = Math.max(0, Math.min(r2(neta * sup(S, 'reserva_legal', 0.07)), r2(capital * sup(S, 'reserva_tope', 0.20) - yaReserva)));
    if (reserva) agregar({ fecha: f, tipo: 'cierre', concepto: 'Reserva legal ' + r2(sup(S, 'reserva_legal', 0.07) * 100) + ' % de la utilidad después de impuesto', lineas: [{ cuenta: '6101', debe: reserva }, { cuenta: '3108', haber: reserva }] });
    agregar({ fecha: f, tipo: 'cierre', concepto: 'Traslado de la utilidad neta del ejercicio al patrimonio', lineas: [{ cuenta: '6101', debe: r2(neta - reserva) }, { cuenta: '3104', haber: r2(neta - reserva) }] });
  } else if (neta < 0) {
    agregar({ fecha: f, tipo: 'cierre', concepto: 'Traslado de la pérdida del ejercicio al patrimonio', lineas: [{ cuenta: '3106', debe: -neta }, { cuenta: '6101', haber: -neta }] });
  }
  if (!pl.filas.length) avisos.push('No hay empleados activos: no se provisionan aguinaldo ni vacaciones.');
  return { partidas: lista, avisos, resumen: { ingresos: totIng, costos_gastos: totGas, utilidad: util, isr, neta, reserva } };
}

/* ---------- estados financieros ---------- */
function estadoResultados(partidas, per, cuentas, prev) {
  // Saldos ajustados del mes (operación + ajustes); el ISR y la reserva salen del cierre si existe, o de la vista previa.
  const s = saldos(partidas, p => p.periodo === per && p.tipo !== 'cierre');
  const v = c => r2(s[c] || 0);
  const ventas = r2(-v('5102')), otros = r2(-v('5103')), costo = v('4105'), gv = v('4102'), ga = v('4103');
  const bruta = r2(ventas - costo), gop = r2(gv + ga), oper = r2(bruta - gop), antes = r2(oper + otros);
  const cie = partidas.filter(p => p.periodo === per && p.tipo === 'cierre');
  const enCierre = c => r2(cie.reduce((a, p) => a + p.lineas.filter(l => l.cuenta === c).reduce((x, l) => x + l.haber - l.debe, 0), 0));
  const cerrado = cie.length > 0;
  const isr = cerrado ? enCierre('2106') : (prev ? prev.isr : 0);
  const reserva = cerrado ? enCierre('3108') : (prev ? prev.reserva : 0);
  const neta = r2(antes - isr);
  return { ventas, otros, costo, bruta, gastos_venta: gv, gastos_admin: ga, gastos_operacion: gop, operacion: oper, antes_isr: antes, isr, neta, reserva, disponible: r2(Math.max(0, neta) - reserva), cerrado, preliminar: !cerrado };
}

function balanceGeneral(partidas, per, er) {
  const cerrado = er.cerrado;
  const s = saldos(partidas, p => p.periodo <= per), sub = saldos(partidas, p => p.periodo <= per, true);
  const v = c => r2(s[c] || 0);
  const ppe = Object.keys(sub).filter(k => k.startsWith('1201|')).map(k => ({ nombre: k.split('|')[1].replace(/^\d+ /, '') || 'Propiedad, planta y equipo', valor: sub[k] })).filter(x => Math.abs(x.valor) > 0.004);
  const efectivo = v('1101'), inv = v('1104'), iva = v('1108'), ppeCosto = v('1201'), depAc = v('1202'), intang = v('1210'), dep = v('1212');
  const actCorr = r2(efectivo + inv + Math.max(iva, 0)), actNoCorr = r2(ppeCosto + depAc + intang + dep);
  const pas = { proveedores: -v('2101'), beneficios: -v('2103'), provisiones: -v('2104'), retenciones: -v('2105'), isr: -v('2106'), debito: -v('2108') };
  const totPas = r2(Object.values(pas).reduce((a, b) => a + b, 0));
  // Si el mes no se ha cerrado, el resultado del mes todavía está en las cuentas de ingresos y gastos.
  const resultadoAbierto = cerrado ? 0 : r2(Object.keys(s).filter(c => /^[456]/.test(c)).reduce((a, c) => a - s[c], 0));
  const pat = { capital: -v('3102'), reserva: -v('3108'), utilidades: -v('3104'), perdidas: -v('3106'), resultado_mes: resultadoAbierto };
  const totPat = r2(pat.capital + pat.reserva + pat.utilidades + pat.perdidas + pat.resultado_mes);
  const totAct = r2(actCorr + actNoCorr);
  return { cerrado, activo: { efectivo, inventarios: inv, iva_remanente: Math.max(iva, 0), corriente: actCorr, ppe, ppe_costo: ppeCosto, depreciacion: depAc, ppe_neto: r2(ppeCosto + depAc), intangibles: intang, depositos: dep, no_corriente: actNoCorr, total: totAct },
    pasivo: Object.assign(pas, { total: totPas }), patrimonio: Object.assign(pat, { total: totPat }), total_pas_pat: r2(totPas + totPat), diferencia: r2(totAct - totPas - totPat) };
}

function cambiosPatrimonio(partidas, per) {
  const cols = { capital: '3102', reserva: '3108', resultado: ['3104', '3106'] };
  const val = (f, cs) => { const s = saldos(partidas, f); return r2([].concat(cs).reduce((a, c) => a - (s[c] || 0), 0)); };
  const fila = (f) => ({ capital: val(f, cols.capital), reserva: val(f, cols.reserva), resultado: val(f, cols.resultado) });
  const ini = fila(p => p.periodo < per);
  const aportes = fila(p => p.periodo === per && p.tipo === 'operacion');
  const resR = val(p => p.periodo === per && p.tipo === 'cierre', cols.reserva);
  // Como en el Excel: el resultado entra completo y la reserva legal se traslada del resultado a la reserva.
  const result = { capital: 0, reserva: 0, resultado: r2(val(p => p.periodo === per && p.tipo === 'cierre', cols.resultado) + resR) };
  const res = { capital: 0, reserva: resR, resultado: -resR };
  const otros = fila(p => p.periodo === per && p.tipo === 'ajuste');
  const fin = { capital: r2(ini.capital + aportes.capital + otros.capital), reserva: r2(ini.reserva + aportes.reserva + otros.reserva + res.reserva), resultado: r2(ini.resultado + aportes.resultado + otros.resultado + result.resultado + res.resultado) };
  const t = x => r2(x.capital + x.reserva + x.resultado);
  return [
    { concepto: 'Saldo al inicio de ' + nombreMes(per), ...ini, total: t(ini) },
    { concepto: 'Aportes y movimientos de los socios', ...aportes, total: t(aportes) },
    { concepto: 'Utilidad (pérdida) del ejercicio', ...result, total: t(result) },
    { concepto: 'Reserva legal del ejercicio', ...res, total: t(res) },
    { concepto: 'Saldo al cierre de ' + nombreMes(per), ...fin, total: t(fin) }
  ];
}

module.exports = { r2, MESES, nombreMes, ultimoDia, TABLA_RENTA, renta, DEPRECIABLES, planilla, partidasPlanilla, partidasGastos, agrupar, saldos, hojaTrabajo, calcularCierre, estadoResultados, balanceGeneral, cambiosPatrimonio };
