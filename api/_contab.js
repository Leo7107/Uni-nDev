/* Acciones de contabilidad del panel (/api/admin?a=c_...). Todo se calcula en el servidor con lib/contabilidad.js. */
const db = require('./_db');
const C = require('../lib/contabilidad.js');
const r2 = C.r2;

const PER = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesActual = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/El_Salvador' }).slice(0, 7);
const periodoDe = q => { const p = String(q || ''); if (!PER.test(p)) throw new Error('Mes inválido.'); return p; };

function sinTabla(e) { return /contab_|libro_diario_v|partidas|supuestos|relation .* does not exist|Could not find/i.test(String(e && e.message)); }

/* Todo lo que la pestaña Contabilidad necesita para un mes, en una sola lectura. */
async function contexto(per) {
  try { await db.rpc('contab_sincronizar', {}); } catch (e) {
    if (sinTabla(e)) throw new Error('Falta correr supabase/06-contabilidad.sql en Supabase (SQL Editor).');
    throw e;
  }
  const [periodos, cuentas, sup, empleados, gastos, activos, productos] = await Promise.all([
    db.leer('/periodos?select=*&order=periodo.asc'), db.leer('/cuentas?select=*&order=orden.asc'), db.leer('/supuestos?select=*&order=orden.asc'),
    db.leer('/empleados?select=*&order=orden.asc,id.asc'), db.leer('/gastos_mensuales?select=*&order=orden.asc,id.asc'), db.leer('/activos?select=*&order=orden.asc,id.asc'),
    db.leer('/productos?select=cod,categoria,existencia,costo_unitario,precio_sin_iva,activo')
  ]);
  const lista = periodos.map(p => p.periodo);
  if (!lista.includes(mesActual())) lista.push(mesActual());
  lista.sort();
  if (!per) per = lista.filter(p => p <= mesActual()).pop() || lista[lista.length - 1];
  const movs = await db.leer('/libro_diario_v?select=*&periodo=lte.' + per + '&order=fecha.asc,partida_id.asc,orden.asc');
  const S = {}; sup.forEach(s => { S[s.clave] = Number(s.valor); });
  const fin = C.ultimoDia(per);
  const despues = await db.leer('/kardex?select=id&fecha=gt.' + encodeURIComponent(fin + 'T23:59:59-06:00') + '&limit=1');
  const kardexValor = despues.length ? null : r2(productos.reduce((a, p) => a + Number(p.existencia) * Number(p.costo_unitario), 0));
  return { per, lista, periodos, cuentas, S, sup, empleados, gastos, activos, productos, partidas: C.agrupar(movs), kardexValor };
}

function infoPeriodo(ctx) {
  const p = ctx.periodos.find(x => x.periodo === ctx.per) || { periodo: ctx.per, estado: 'abierto', bloqueado: false, nota: '' };
  return p;
}

/* Cuadres de control (como la hoja Control del Excel). */
function control(ctx, hoja, er, bg) {
  const delMes = ctx.partidas.filter(p => p.periodo === ctx.per);
  const chk = (t, a, b, nota, tol) => ({ t, a: r2(a), b: r2(b), ok: Math.abs(r2(a) - r2(b)) <= (tol || 0) + 0.004, nota: nota || '' });
  const out = [
    chk('Libro diario: total del debe = total del haber', delMes.reduce((s, p) => s + p.debe, 0), delMes.reduce((s, p) => s + p.haber, 0)),
    chk('Hoja de trabajo: movimientos del mes', hoja.totales.movimientos.d, hoja.totales.movimientos.h),
    chk('Hoja de trabajo: saldos sin ajustar', hoja.totales.sin_ajustar.d, hoja.totales.sin_ajustar.a),
    chk('Hoja de trabajo: saldos ajustados', hoja.totales.ajustados.d, hoja.totales.ajustados.a),
    chk('Hoja de trabajo: saldos después del cierre', hoja.totales.final.d, hoja.totales.final.a),
    chk('Balance general: Activo = Pasivo + Patrimonio', bg.activo.total, bg.total_pas_pat)
  ];
  if (er.cerrado) {
    const pyg = hoja.filas.find(f => f.codigo === '6101');
    out.push(chk('Pérdidas y ganancias queda en cero después del cierre', pyg ? pyg.neto.final : 0, 0));
    const res = r2(-(C.saldos(delMes.filter(p => p.tipo === 'cierre'), () => true)['3104'] || 0) - (C.saldos(delMes.filter(p => p.tipo === 'cierre'), () => true)['3106'] || 0));
    out.push(chk('Resultado del estado de resultados = resultado trasladado al patrimonio', er.neta, r2(res + er.reserva)));
  }
  const inv = r2(C.saldos(ctx.partidas, p => p.periodo <= ctx.per)['1104'] || 0);
  if (ctx.per >= '2026-11' && ctx.kardexValor != null) {
    out.push(chk('Inventarios en libros = valor del kardex (existencia × costo promedio)', inv, ctx.kardexValor, er.cerrado ? '' : 'Las diferencias de centavos por redondeo se ajustan al cerrar el mes.', er.cerrado ? 0 : 1));
  }
  const ventas = delMes.filter(p => p.origen === 'venta' || p.origen === 'anulacion');
  if (ventas.length) {
    const s = C.saldos(ventas, () => true);
    out.push(chk('IVA débito fiscal = 13 % de las ventas netas', -(s['2108'] || 0), r2(-(s['5102'] || 0) * (ctx.S.iva || 0.13)), 'Se aceptan diferencias de centavos: el IVA se redondea en cada factura.', r2(ventas.length * 0.01)));
  }
  return out;
}

const ACCIONES = {
  async conta(q) {
    const ctx = await contexto(q.periodo ? periodoDe(q.periodo) : null);
    const per = ctx.per, info = infoPeriodo(ctx);
    const prev = info.estado === 'abierto' ? C.calcularCierre(ctx.partidas, per, ctx) : null;
    const hoja = C.hojaTrabajo(ctx.partidas, per, ctx.cuentas);
    const er = C.estadoResultados(ctx.partidas, per, ctx.cuentas, prev && prev.resumen);
    const bg = C.balanceGeneral(ctx.partidas, per, er);
    const pl = C.planilla(ctx.empleados, ctx.S);
    const delMes = ctx.partidas.filter(p => p.periodo === per);
    const registrado = pref => delMes.some(p => p.ref.startsWith(pref));
    // Depreciación acumulada por grupo de activos.
    const subSal = C.saldos(ctx.partidas, p => p.periodo <= per, true);
    const depGrupo = {}; Object.keys(C.DEPRECIABLES).forEach(cat => { depGrupo[cat] = r2(-(subSal['1202|' + C.DEPRECIABLES[cat]] || 0)); });
    // Inventario por categoría (existencias actuales de la tienda).
    const iva = ctx.S.iva || 0.13, cats = {};
    ctx.productos.filter(p => p.activo !== false).forEach(p => {
      const c = cats[p.categoria] || (cats[p.categoria] = { categoria: p.categoria, articulos: 0, unidades: 0, costo: 0, valor_venta: 0 });
      c.articulos++; c.unidades += Number(p.existencia); c.costo = r2(c.costo + Number(p.existencia) * Number(p.costo_unitario)); c.valor_venta = r2(c.valor_venta + Number(p.existencia) * Number(p.precio_sin_iva));
    });
    // IVA por categoría repartido para que la suma sea igual al IVA del costo total (método del mayor residuo).
    const categorias = Object.values(cats);
    const ivaTot = Math.round(r2(categorias.reduce((a, c) => a + c.costo, 0)) * iva * 100);
    const base = categorias.map(c => { const x = c.costo * iva * 100; return { c, piso: Math.floor(x + 1e-9), resto: x - Math.floor(x + 1e-9) }; });
    let falta = ivaTot - base.reduce((a, b) => a + b.piso, 0);
    base.slice().sort((a, b) => b.resto - a.resto).forEach(b => { if (falta > 0) { b.piso++; falta--; } });
    base.forEach(b => { b.c.iva = b.piso / 100; });
    return {
      periodo: per, periodos: ctx.lista.map(p => { const x = ctx.periodos.find(y => y.periodo === p); return { periodo: p, nombre: C.nombreMes(p), estado: x ? x.estado : 'abierto', bloqueado: x ? x.bloqueado : false }; }),
      info, nombre: C.nombreMes(per), cuentas: ctx.cuentas, supuestos: ctx.sup,
      partidas: delMes, hoja, er, bg, patrimonio: C.cambiosPatrimonio(ctx.partidas, per), control: control(ctx, hoja, er, bg),
      cierre: prev ? { partidas: prev.partidas, avisos: prev.avisos, resumen: prev.resumen } : null,
      planilla: Object.assign(pl, { registrada: registrado('planilla:' + per), tabla_renta: C.TABLA_RENTA }),
      gastos: { lista: ctx.gastos, registrados: registrado('gastos:' + per), vista: C.partidasGastos(per, ctx.gastos, ctx.S) },
      activos: { lista: ctx.activos, depreciables: Object.keys(C.DEPRECIABLES), acumulada: depGrupo },
      categorias,
      subcuentas: [...new Set(ctx.partidas.flatMap(p => p.lineas.map(l => l.subcuenta)).filter(Boolean))].sort()
    };
  },

  /* Libro de Excel del mes (misma estructura del Excel del proyecto). */
  async c_excel(q) {
    const d = await ACCIONES.conta(q);
    const productos = await db.leer('/productos?select=cod,categoria,nombre,descripcion,marca,existencia,costo_unitario,precio_sin_iva,precio,activo');
    const buf = await require('./_excel').libroMes(d, { productos });
    return { nombre: 'UNIONDEV_Contabilidad_' + d.periodo + '.xlsx', base64: Buffer.from(buf).toString('base64') };
  },

  /* Partida hecha a mano. */
  async c_partida(q, b) {
    const fecha = String(b.fecha || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('Elige la fecha de la partida.');
    const lineas = (Array.isArray(b.lineas) ? b.lineas : []).map(l => ({ cuenta: String(l.cuenta || ''), subcuenta: String(l.subcuenta || '').trim().slice(0, 80), debe: r2(Number(l.debe) || 0), haber: r2(Number(l.haber) || 0) }))
      .filter(l => l.cuenta && (l.debe || l.haber));
    if (lineas.some(l => l.debe < 0 || l.haber < 0 || (l.debe && l.haber))) throw new Error('Cada línea lleva un cargo o un abono, no los dos.');
    if (lineas.length < 2) throw new Error('La partida necesita al menos un cargo y un abono.');
    const concepto = String(b.concepto || '').trim().slice(0, 240);
    if (concepto.length < 4) throw new Error('Escribe el concepto (el "V/" de la partida).');
    const id = await db.rpc('contab_registrar', { p: { fecha, tipo: 'operacion', origen: 'manual', concepto, lineas } });
    return { id };
  },
  async c_borrar(q, b) { await db.rpc('contab_borrar', { p_id: parseInt(b.id, 10) }); return { ok: true }; },

  async c_planilla_registrar(q, b) {
    const per = periodoDe(b.periodo), ctx = await contexto(per);
    if (ctx.partidas.some(p => p.periodo === per && p.ref.startsWith('planilla:' + per))) throw new Error('La planilla de ' + C.nombreMes(per) + ' ya está registrada.');
    const pl = C.planilla(ctx.empleados, ctx.S);
    if (!pl.filas.length) throw new Error('No hay empleados activos en la planilla.');
    for (const p of C.partidasPlanilla(per, pl)) await db.rpc('contab_registrar', { p });
    return { ok: true };
  },
  async c_gastos_registrar(q, b) {
    const per = periodoDe(b.periodo), ctx = await contexto(per);
    if (ctx.partidas.some(p => p.periodo === per && p.ref.startsWith('gastos:' + per))) throw new Error('Los gastos de ' + C.nombreMes(per) + ' ya están registrados.');
    const ps = C.partidasGastos(per, ctx.gastos, ctx.S);
    if (!ps.length) throw new Error('No hay gastos con monto para registrar.');
    for (const p of ps) await db.rpc('contab_registrar', { p });
    return { ok: true, partidas: ps.length };
  },

  async c_cerrar(q, b) {
    const per = periodoDe(b.periodo), ctx = await contexto(per);
    const info = infoPeriodo(ctx);
    if (info.estado === 'cerrado') throw new Error('Ese mes ya está cerrado.');
    if (!ctx.partidas.some(p => p.periodo === per)) throw new Error('Ese mes no tiene movimientos.');
    const c = C.calcularCierre(ctx.partidas, per, ctx);
    await db.rpc('contab_cerrar', { p_periodo: per, p_partidas: c.partidas });
    return { ok: true, partidas: c.partidas.length };
  },
  async c_reabrir(q, b) { await db.rpc('contab_reabrir', { p_periodo: periodoDe(b.periodo) }); return { ok: true }; },

  async c_supuestos(q, b) {
    const cambios = b && typeof b.valores === 'object' ? b.valores : {};
    const actuales = await db.leer('/supuestos?select=clave');
    for (const k of Object.keys(cambios)) {
      if (!actuales.some(s => s.clave === k)) continue;
      const v = Number(cambios[k]);
      if (!(v >= 0) || v > 100000) throw new Error('Revisa el valor de ' + k + '.');
      await db.actualizar('/supuestos?clave=eq.' + encodeURIComponent(k), { valor: v });
    }
    return { ok: true };
  },
  async c_empleado(q, b) {
    const datos = { nombre: String(b.nombre || '').trim().slice(0, 80), cargo: String(b.cargo || '').trim().slice(0, 60), area: b.area === 'administracion' ? 'administracion' : 'ventas', salario: r2(Number(b.salario)), activo: b.activo !== false };
    if (datos.nombre.length < 3) throw new Error('Escribe el nombre del empleado.');
    if (!datos.cargo) throw new Error('Escribe el cargo.');
    if (!(datos.salario > 0)) throw new Error('El salario debe ser mayor que $0.');
    const id = parseInt(b.id, 10);
    const r = id > 0 ? await db.actualizar('/empleados?id=eq.' + id, datos) : await db.insertar('/empleados', Object.assign(datos, { orden: 100 }));
    return r && r[0];
  },
  async c_gasto(q, b) {
    const id = parseInt(b.id, 10); if (!(id > 0)) throw new Error('Gasto inválido.');
    const monto = r2(Number(b.monto));
    if (!(monto >= 0) || monto > 1000000) throw new Error('Revisa el monto.');
    const r = await db.actualizar('/gastos_mensuales?id=eq.' + id, { monto, activo: b.activo !== false });
    return r && r[0];
  },
  async c_cuenta(q, b) {
    const codigo = String(b.codigo || '').trim();
    if (!/^\d{4}$/.test(codigo)) throw new Error('El código de cuenta lleva 4 números, por ejemplo 1102.');
    const tipos = { '1': 'activo', '2': 'pasivo', '3': 'patrimonio', '4': 'gasto', '5': 'ingreso', '6': 'cierre' };
    const tipo = codigo === '4105' ? 'costo' : tipos[codigo[0]];
    if (!tipo) throw new Error('El código debe empezar con 1 a 6.');
    const nombre = String(b.nombre || '').trim().slice(0, 80);
    if (nombre.length < 3) throw new Error('Escribe el nombre de la cuenta.');
    const naturaleza = ['activo', 'costo', 'gasto'].includes(tipo) ? 'deudora' : 'acreedora';
    const grupo = tipo === 'activo' ? (codigo[1] === '1' ? 'corriente' : 'no_corriente') : tipo === 'pasivo' ? (codigo[1] === '1' ? 'corriente' : 'no_corriente') : '';
    const r = await db.insertar('/cuentas', { codigo, nombre, tipo, naturaleza, grupo, orden: parseInt(codigo, 10), descripcion: String(b.descripcion || '').trim().slice(0, 200) });
    return r && r[0];
  }
};

const ESCRITURA = ['c_partida', 'c_borrar', 'c_planilla_registrar', 'c_gastos_registrar', 'c_cerrar', 'c_reabrir', 'c_supuestos', 'c_empleado', 'c_gasto', 'c_cuenta'];

function mensaje(e) {
  const m = String((e && e.message) || '');
  let x;
  if ((x = /PERIODO_CERRADO:(\d{4}-\d{2})/.exec(m))) return C.nombreMes(x[1]).replace(/^./, c => c.toUpperCase()) + ' está cerrado. Reábrelo en Cierre del mes para registrar movimientos.';
  if ((x = /CERRAR_ANTES:(\d{4}-\d{2})/.exec(m))) return 'Primero cierra ' + C.nombreMes(x[1]) + ': los meses se cierran en orden.';
  if ((x = /REABRIR_DESPUES:(\d{4}-\d{2})/.exec(m))) return 'Primero reabre ' + C.nombreMes(x[1]) + ': los meses se reabren del más reciente al más antiguo.';
  if (/partida_lineas_cuenta_fkey|violates foreign key.*cuentas/i.test(m)) return 'Una de las cuentas no existe en el catálogo.';
  if (/cuentas_pkey|duplicate key.*cuentas/i.test(m)) return 'Ya existe una cuenta con ese código.';
  if (/partidas_origen_ref_idx|duplicate key/i.test(m)) return 'Esa partida ya estaba registrada.';
  if (e && e.datos && e.datos.code === 'P0001') return m;
  return null;
}

module.exports = { ACCIONES, ESCRITURA, mensaje };
