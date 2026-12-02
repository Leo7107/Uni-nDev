/* Libro de Excel de un mes contable, con la misma estructura del Excel del proyecto.
   Las hojas se enlazan con fórmulas como en el original: la balanza suma desde el libro diario,
   los estados financieros toman sus valores de la balanza y la planilla calcula la renta con su tabla. */
const ExcelJS = require('exceljs');

const MONEDA = '#,##0.00;[Red]-#,##0.00;"–"';
const AZUL = 'FF1F4FD8', GRIS = 'FFF3F5F8', NEGRO = 'FF16181D';

function hojaBase(wb, nombre, titulo, sub, anchos) {
  const ws = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 0 }] });
  ws.columns = anchos.map(w => ({ width: w }));
  ws.getCell('A1').value = 'UNIONDEV, S.A. DE C.V.'; ws.getCell('A1').font = { bold: true, size: 13, color: { argb: NEGRO } };
  ws.getCell('A2').value = titulo; ws.getCell('A2').font = { bold: true, size: 12, color: { argb: AZUL } };
  if (sub) { ws.getCell('A3').value = sub; ws.getCell('A3').font = { italic: true, color: { argb: 'FF6B7080' } }; }
  return ws;
}
function encabezado(ws, fila, textos) {
  const r = ws.getRow(fila); r.values = textos;
  r.eachCell(c => { c.font = { bold: true, color: { argb: 'FF3A4152' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GRIS } }; c.border = { bottom: { style: 'thin', color: { argb: 'FFD5DAE2' } } }; c.alignment = { vertical: 'middle', wrapText: true }; });
  return r;
}
function dinero(ws, cols) { cols.forEach(c => { ws.getColumn(c).numFmt = MONEDA; }); }
const F = f => ({ formula: f });
const esc = s => "'" + s.replace(/'/g, "''") + "'";

/* d = datos de la acción conta; extra = { productos, supuestos } */
async function libroMes(d, extra) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'UniónDev'; wb.created = new Date(); wb.calcProperties.fullCalcOnLoad = true;
  const mes = d.nombre, cerrado = d.info.estado === 'cerrado', per = d.periodo;
  const ult = (() => { const [y, m] = per.split('-').map(Number); return new Date(y, m, 0).getDate(); })();
  const S = {}; d.supuestos.forEach(s => { S[s.clave] = Number(s.valor); });

  const rg = wb.addWorksheet('Resumen general', { properties: { tabColor: { argb: AZUL } } });   // portada (se llena al final)

  // ---------- Supuestos (antes que las demás, porque otras hojas lo usan) ----------
  const sup = hojaBase(wb, 'Supuestos', 'Supuestos para planilla, ajustes y cierre', 'Valores del panel al momento de descargar. Si cambias uno, las hojas enlazadas se recalculan.', [44, 14, 90]);
  encabezado(sup, 5, ['Concepto', 'Valor', 'Fuente / nota']);
  const celSup = {};
  d.supuestos.forEach((s, i) => { const r = 6 + i; sup.getRow(r).values = [s.etiqueta, Number(s.valor), s.nota]; celSup[s.clave] = 'Supuestos!$B$' + r; sup.getCell('B' + r).font = { color: { argb: AZUL } }; if (['aguinaldo_dias', 'vacacion_dias', 'isss_tope'].indexOf(s.clave) < 0) sup.getCell('B' + r).numFmt = '0.00%'; });

  // ---------- Libro diario ----------
  const ld = hojaBase(wb, 'Libro Diario', 'Libro Diario – del 1 al ' + ult + ' de ' + mes + (cerrado ? ' (incluye partidas de ajuste y de cierre)' : ' (mes abierto: sin ajustes ni cierre)'), 'Expresado en dólares de los Estados Unidos de América', [11, 13, 11, 9, 62, 13, 14, 14]);
  encabezado(ld, 5, ['Fecha', 'Partida', 'Tipo', 'Código', 'Cuenta / Detalle', 'Parcial', 'Debe', 'Haber']);
  dinero(ld, [6, 7, 8]);
  const TIPO = { operacion: 'Operación', ajuste: 'Ajuste', cierre: 'Cierre' }, SEC = { operacion: 'OPERACIONES DEL MES', ajuste: 'PARTIDAS DE AJUSTE', cierre: 'PARTIDAS DE CIERRE' };
  let r = 6, sec = '';
  const fch = s => { const [y, m, dd] = String(s).slice(0, 10).split('-'); return dd + '/' + m + '/' + y.slice(2); };
  for (const p of d.partidas) {
    if (p.tipo !== sec) { sec = p.tipo; ld.getCell('A' + r).value = SEC[sec]; ld.getCell('A' + r).font = { bold: true, color: { argb: AZUL } }; r++; }
    ld.getRow(r).values = [fch(p.fecha), 'Partida n° ' + p.numero]; ld.getRow(r).font = { bold: true }; r++;
    const ini = r, grupos = [];
    p.lineas.forEach(l => {
      const lado = l.debe > 0 ? 'd' : l.haber > 0 ? 'h' : ((grupos[grupos.length - 1] || {}).cuenta === l.cuenta ? grupos[grupos.length - 1].lado : 'd');
      let g = grupos[grupos.length - 1];
      if (!g || g.cuenta !== l.cuenta || g.lado !== lado) { g = { cuenta: l.cuenta, nombre: l.cuenta_nombre, lado, total: 0, subs: [] }; grupos.push(g); }
      g.total += l.debe + l.haber; if (l.subcuenta) g.subs.push(l);
    });
    grupos.forEach(g => {
      const fila = ld.getRow(r); fila.getCell(3).value = TIPO[p.tipo]; fila.getCell(4).value = Number(g.cuenta); fila.getCell(5).value = (g.lado === 'h' ? '      ' : '') + g.nombre;
      fila.getCell(g.lado === 'd' ? 7 : 8).value = Math.round(g.total * 100) / 100; r++;
      g.subs.forEach(l => { const s = ld.getRow(r); s.getCell(5).value = (g.lado === 'h' ? '            ' : '      ') + l.subcuenta; s.getCell(6).value = l.debe + l.haber; s.font = { color: { argb: 'FF5B6170' } }; r++; });
    });
    ld.getCell('E' + r).value = 'V/ ' + p.concepto; ld.getCell('E' + r).font = { italic: true, color: { argb: 'FF5B6170' } }; ld.getCell('E' + r).alignment = { wrapText: true }; r++;
    ld.getCell('E' + r).value = 'Sumas iguales'; ld.getCell('G' + r).value = F('SUM(G' + ini + ':G' + (r - 1) + ')'); ld.getCell('H' + r).value = F('SUM(H' + ini + ':H' + (r - 1) + ')');
    ['E', 'G', 'H'].forEach(c => { ld.getCell(c + r).font = { bold: true }; }); ['G', 'H'].forEach(c => { ld.getCell(c + r).border = { top: { style: 'thin' } }; });
    r += 2;
  }
  const ldTot = r;
  ld.getCell('E' + r).value = 'TOTALES DEL LIBRO DIARIO';
  ld.getCell('G' + r).value = F('SUMIFS(G6:G' + (r - 1) + ',D6:D' + (r - 1) + ',"<>")'); ld.getCell('H' + r).value = F('SUMIFS(H6:H' + (r - 1) + ',D6:D' + (r - 1) + ',"<>")');
  ld.getRow(r).font = { bold: true };

  // ---------- Libro mayor ----------
  const lm = hojaBase(wb, 'Libro Mayor', 'Libro Mayor – ' + mes, 'Mayorizado con ' + (cerrado ? 'operaciones, ajustes y cierre' : 'las operaciones del mes'), [11, 9, 70, 14, 14, 14]);
  dinero(lm, [4, 5, 6]);
  r = 5;
  for (const f of d.hoja.filas) {
    const cta = d.cuentas.find(c => c.codigo === f.codigo) || {}, acre = cta.naturaleza === 'acreedora';
    lm.getCell('A' + r).value = f.codigo + '  ' + f.nombre; lm.getCell('A' + r).font = { bold: true, color: { argb: AZUL } }; lm.getCell('F' + r).value = acre ? 'Saldo acreedor' : 'Saldo deudor'; r++;
    encabezado(lm, r, ['Fecha', 'Partida', 'Concepto', 'Debe', 'Haber', 'Saldo']); r++;
    const ini = r; let ant = f.anterior.d - f.anterior.a;
    if (ant) { lm.getRow(r).values = ['', '', 'Saldo anterior', '', '', acre ? -ant : ant]; r++; }
    for (const p of d.partidas) {
      let de = 0, ha = 0; p.lineas.forEach(l => { if (l.cuenta === f.codigo) { de += l.debe; ha += l.haber; } });
      if (!de && !ha) continue;
      lm.getRow(r).values = [fch(p.fecha), p.numero, 'V/ ' + p.concepto, Math.round(de * 100) / 100, Math.round(ha * 100) / 100];
      lm.getCell('F' + r).value = F((r === ini ? '0' : 'F' + (r - 1)) + (acre ? '+E' + r + '-D' + r : '+D' + r + '-E' + r));
      lm.getCell('C' + r).alignment = { wrapText: true }; r++;
    }
    lm.getRow(r).values = ['', '', 'Totales / saldo final']; lm.getCell('D' + r).value = F('SUM(D' + ini + ':D' + (r - 1) + ')'); lm.getCell('E' + r).value = F('SUM(E' + ini + ':E' + (r - 1) + ')'); lm.getCell('F' + r).value = F('F' + (r - 1));
    lm.getRow(r).font = { bold: true }; r += 2;
  }

  // ---------- Balance de comprobación (hoja de trabajo) ----------
  const bc = hojaBase(wb, 'Balance de Comprobación', 'Balance de Comprobación – al ' + ult + ' de ' + mes + ' (hoja de trabajo)', '', [9, 38, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13]);
  const t4 = bc.getRow(4); t4.values = ['Código', 'Cuenta', 'Saldo anterior', '', 'Movimientos del mes', '', 'Saldos sin ajustar', '', 'Ajustes', '', 'Saldos ajustados', '', 'Partidas de cierre', '', 'Saldos después del cierre', ''];
  ['C4:D4', 'E4:F4', 'G4:H4', 'I4:J4', 'K4:L4', 'M4:N4', 'O4:P4'].forEach(m => bc.mergeCells(m));
  t4.font = { bold: true }; t4.alignment = { horizontal: 'center' };
  encabezado(bc, 5, ['', '', 'Deudor', 'Acreedor', 'Debe', 'Haber', 'Deudor', 'Acreedor', 'Debe', 'Haber', 'Deudor', 'Acreedor', 'Debe', 'Haber', 'Deudor', 'Acreedor']);
  dinero(bc, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  const filaBC = {}; r = 6;
  const porCod = {}; d.hoja.filas.forEach(f => { porCod[f.codigo] = f; });
  const LDr = "'Libro Diario'!";
  for (const c of d.cuentas) {
    const f = porCod[c.codigo]; filaBC[c.codigo] = r;
    const sumif = (col, tipo) => 'SUMIFS(' + LDr + '$' + col + ':$' + col + ',' + LDr + '$D:$D,' + c.codigo + ',' + LDr + '$C:$C,"' + tipo + '")';
    bc.getRow(r).values = [Number(c.codigo), c.nombre, f ? f.anterior.d : 0, f ? f.anterior.a : 0];
    bc.getCell('E' + r).value = F(sumif('G', 'Operación')); bc.getCell('F' + r).value = F(sumif('H', 'Operación'));
    bc.getCell('G' + r).value = F('MAX(0,C' + r + '-D' + r + '+E' + r + '-F' + r + ')'); bc.getCell('H' + r).value = F('MAX(0,D' + r + '-C' + r + '+F' + r + '-E' + r + ')');
    bc.getCell('I' + r).value = F(sumif('G', 'Ajuste')); bc.getCell('J' + r).value = F(sumif('H', 'Ajuste'));
    bc.getCell('K' + r).value = F('MAX(0,G' + r + '-H' + r + '+I' + r + '-J' + r + ')'); bc.getCell('L' + r).value = F('MAX(0,H' + r + '-G' + r + '+J' + r + '-I' + r + ')');
    bc.getCell('M' + r).value = F(sumif('G', 'Cierre')); bc.getCell('N' + r).value = F(sumif('H', 'Cierre'));
    bc.getCell('O' + r).value = F('MAX(0,K' + r + '-L' + r + '+M' + r + '-N' + r + ')'); bc.getCell('P' + r).value = F('MAX(0,L' + r + '-K' + r + '+N' + r + '-M' + r + ')');
    r++;
  }
  const bcSum = r, bcFin = r - 1;
  bc.getCell('B' + r).value = 'SUMAS IGUALES';
  'CDEFGHIJKLMNOP'.split('').forEach(col => { bc.getCell(col + r).value = F('SUM(' + col + '6:' + col + bcFin + ')'); });
  bc.getRow(r).font = { bold: true };
  bc.getCell('B' + (r + 1)).value = 'Diferencia (debe ser cero)';
  ['C', 'E', 'G', 'I', 'K', 'M', 'O'].forEach((col, i) => { const col2 = 'DFHJLNP'[i]; bc.getCell(col + (r + 1)).value = F('ROUND(' + col + r + '-' + col2 + r + ',2)'); });
  const B = (col, cod) => "'Balance de Comprobación'!$" + col + '$' + filaBC[cod];

  // ---------- Estado de resultados ----------
  const er = hojaBase(wb, 'Estado de Resultados', 'Estado de Resultados – del 1 al ' + ult + ' de ' + mes + (cerrado ? '' : ' (preliminar: el mes no se ha cerrado)'), 'Expresado en dólares de los Estados Unidos de América', [56, 4, 16]);
  dinero(er, [3]);
  const L = (a, b) => B(a, b);
  const erFilas = [
    ['VENTAS NETAS', F(L('L', '5102') + '-' + L('K', '5102')), true],
    ['(–) COSTO DE VENTAS', F(L('K', '4105') + '-' + L('L', '4105'))],
    ['UTILIDAD BRUTA EN VENTAS', F('C5-C6'), true],
    ['GASTOS DE OPERACIÓN', null, true],
    ['   Gastos de venta', F(L('K', '4102') + '-' + L('L', '4102'))],
    ['   Gastos de administración', F(L('K', '4103') + '-' + L('L', '4103'))],
    ['(–) Total gastos de operación', F('C9+C10')],
    ['UTILIDAD (PÉRDIDA) DE OPERACIÓN', F('C7-C11'), true],
    ['(+) Otros ingresos (sobrantes de inventario)', F(L('L', '5103') + '-' + L('K', '5103'))],
    ['UTILIDAD (PÉRDIDA) ANTES DE IMPUESTO', F('C12+C13'), true],
    ['(–) Impuesto sobre la renta', d.er.isr],
    ['UTILIDAD (PÉRDIDA) DEL EJERCICIO', F('C14-C15'), true],
    ['APLICACIÓN DEL RESULTADO', null, true],
    ['   Reserva legal', d.er.reserva],
    ['   Utilidad a disposición de los socios', F('MAX(0,C16)-C18')]
  ];
  erFilas.forEach((x, i) => { const rr = 5 + i; er.getCell('A' + rr).value = x[0]; if (x[1] != null) er.getCell('C' + rr).value = x[1]; if (x[2]) er.getRow(rr).font = { bold: true }; });
  er.getCell('C16').border = { top: { style: 'thin' }, bottom: { style: 'double' } };
  er.getCell('A21').value = cerrado ? 'El ISR y la reserva legal salen de las partidas de cierre.' : 'Mes abierto: no incluye las partidas de ajuste (depreciación, aguinaldo, vacaciones e IVA) ni el ISR.';
  er.getCell('A21').font = { italic: true, color: { argb: 'FF6B7080' } };

  // ---------- Balance general ----------
  const bg = hojaBase(wb, 'Balance General', 'Balance General – al ' + ult + ' de ' + mes + (cerrado ? '' : ' (preliminar)'), 'Expresado en dólares de los Estados Unidos de América', [60, 16]);
  dinero(bg, [2]);
  const sd = cod => B('O', cod) + '-' + B('P', cod), sa = cod => B('P', cod) + '-' + B('O', cod);
  const filasBG = []; const add = (t, v, fuerte) => { filasBG.push([t, v, fuerte]); return 4 + filasBG.length; };
  add('ACTIVO', null, true); add('ACTIVO CORRIENTE', null, true);
  const fEf = add('Efectivo y equivalentes de efectivo', F(sd('1101')));
  add('Inventarios', F(sd('1104')));
  add('Crédito fiscal – IVA (remanente)', F('MAX(0,' + sd('1108') + ')'));
  const fAC = add('Total activo corriente', F('SUM(B' + fEf + ':B' + (fEf + 2) + ')'), true);
  add('ACTIVO NO CORRIENTE', null, true);
  d.bg.activo.ppe.forEach(x => add(x.nombre, x.valor));
  const fPPE = add('Total propiedad, planta y equipo al costo', F(sd('1201')));
  const fDep = add('(–) Depreciación acumulada', F('-(' + sa('1202') + ')'));
  const fNeto = add('Propiedad, planta y equipo neto', F('B' + fPPE + '+B' + fDep));
  const fInt = add('Intangibles', F(sd('1210')));
  const fDepo = add('Depósitos en garantía (alquiler)', F(sd('1212')));
  const fANC = add('Total activo no corriente', F('B' + fNeto + '+B' + fInt + '+B' + fDepo), true);
  const fTA = add('TOTAL ACTIVO', F('B' + fAC + '+B' + fANC), true);
  add('', null); add('PASIVO', null, true); add('PASIVO CORRIENTE', null, true);
  const fP1 = add('Proveedores', F(sa('2101')));
  add('Retenciones por pagar (ISSS, AFP y renta de empleados)', F(sa('2105')));
  add('Provisiones (cuota patronal ISSS y AFP, IVA por pagar)', F(sa('2104')));
  add('Beneficios a empleados por pagar (aguinaldo y vacaciones)', F(sa('2103')));
  add('Impuesto sobre la renta por pagar', F(sa('2106')));
  const fP6 = add('IVA – Débito fiscal', F(sa('2108')));
  const fTP = add('TOTAL PASIVO', F('SUM(B' + fP1 + ':B' + fP6 + ')'), true);
  add('', null); add('PATRIMONIO', null, true);
  const fC = add('Capital social', F(sa('3102')));
  add('Reserva legal', F(sa('3108')));
  add('Utilidades del ejercicio', F(sa('3104')));
  const resCods = d.cuentas.filter(c => /^[456]/.test(c.codigo)).map(c => c.codigo);
  add('(–) Pérdidas del ejercicio', F('-(' + sd('3106') + ')'));
  const fRes = add('Resultado del mes sin cerrar', F(resCods.map(c => '(' + sa(c) + ')').join('+')));
  const fTPat = add('TOTAL PATRIMONIO', F('SUM(B' + fC + ':B' + fRes + ')'), true);
  add('', null);
  const fTPP = add('TOTAL PASIVO + PATRIMONIO', F('B' + fTP + '+B' + fTPat), true);
  const fDif = add('Diferencia (debe ser cero)', F('ROUND(B' + fTA + '-B' + fTPP + ',2)'));
  filasBG.forEach((x, i) => { const rr = 5 + i; bg.getCell('A' + rr).value = x[0]; if (x[1] != null) bg.getCell('B' + rr).value = x[1]; if (x[2]) bg.getRow(rr).font = { bold: true }; });

  // ---------- Cambios en el patrimonio ----------
  const cp = hojaBase(wb, 'Cambios en el Patrimonio', 'Estado de cambios en el patrimonio – ' + mes, '', [44, 16, 16, 18, 18]);
  encabezado(cp, 4, ['Concepto', 'Capital social', 'Reserva legal', 'Resultados', 'Total patrimonio']);
  dinero(cp, [2, 3, 4, 5]);
  d.patrimonio.forEach((f, i) => { const rr = 5 + i; cp.getRow(rr).values = [f.concepto, f.capital, f.reserva, f.resultado]; cp.getCell('E' + rr).value = F('SUM(B' + rr + ':D' + rr + ')'); if (i === 0 || i === d.patrimonio.length - 1) cp.getRow(rr).font = { bold: true }; });

  // ---------- Planilla ----------
  const pl = hojaBase(wb, 'Planilla', 'Planilla de salarios – ' + mes, 'La renta se calcula con la tabla mensual de retención (Decreto Ejecutivo No. 10 de 2025).', [36, 20, 15, 12, 11, 11, 13, 12, 13, 13, 13, 13, 13]);
  encabezado(pl, 5, ['Empleado', 'Cargo', 'Área', 'Salario', 'ISSS laboral', 'AFP laboral', 'Renta gravable', 'Renta mensual', 'Total retenciones', 'Líquido a pagar', 'ISSS patronal', 'AFP patronal', 'Total cuota patronal']);
  dinero(pl, [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  const filas = d.planilla.filas, n0 = 6, nF = n0 + Math.max(filas.length, 1) - 1, tR = nF + 6;
  const TR = '$A$' + (tR + 1) + ':$E$' + (tR + 4);
  filas.forEach((e, i) => {
    const rr = n0 + i; pl.getRow(rr).values = [e.nombre, e.cargo, e.area === 'ventas' ? 'Ventas' : 'Administración', e.salario];
    pl.getCell('E' + rr).value = F('ROUND(MIN(D' + rr + ',' + celSup.isss_tope + ')*' + celSup.isss_laboral + ',2)');
    pl.getCell('F' + rr).value = F('ROUND(D' + rr + '*' + celSup.afp_laboral + ',2)');
    pl.getCell('G' + rr).value = F('D' + rr + '-E' + rr + '-F' + rr);
    pl.getCell('H' + rr).value = F('ROUND((G' + rr + '-VLOOKUP(G' + rr + ',' + TR + ',4,TRUE))*VLOOKUP(G' + rr + ',' + TR + ',3,TRUE)+VLOOKUP(G' + rr + ',' + TR + ',5,TRUE),2)');
    pl.getCell('I' + rr).value = F('E' + rr + '+F' + rr + '+H' + rr);
    pl.getCell('J' + rr).value = F('D' + rr + '-I' + rr);
    pl.getCell('K' + rr).value = F('ROUND(MIN(D' + rr + ',' + celSup.isss_tope + ')*' + celSup.isss_patronal + ',2)');
    pl.getCell('L' + rr).value = F('ROUND(D' + rr + '*' + celSup.afp_patronal + ',2)');
    pl.getCell('M' + rr).value = F('K' + rr + '+L' + rr);
  });
  const tot = nF + 1;
  pl.getCell('A' + tot).value = 'TOTALES'; 'DEFGHIJKLM'.split('').forEach(c => { pl.getCell(c + tot).value = F('SUM(' + c + n0 + ':' + c + nF + ')'); }); pl.getRow(tot).font = { bold: true };
  pl.getCell('A' + (tot + 1)).value = 'Salarios del área de ventas (gastos de venta)'; pl.getCell('D' + (tot + 1)).value = F('SUMIF(C' + n0 + ':C' + nF + ',"Ventas",D' + n0 + ':D' + nF + ')');
  pl.getCell('A' + (tot + 2)).value = 'Salarios del área de administración (gastos de administración)'; pl.getCell('D' + (tot + 2)).value = F('SUMIF(C' + n0 + ':C' + nF + ',"Administración",D' + n0 + ':D' + nF + ')');
  pl.getCell('A' + tR).value = 'Tabla MENSUAL de retención de renta'; pl.getCell('A' + tR).font = { bold: true };
  encabezado(pl, tR, ['Desde', 'Hasta', '% a aplicar', 'Sobre el exceso de', 'Cuota fija']);
  d.planilla.tabla_renta.forEach((t, i) => { const nx = d.planilla.tabla_renta[i + 1]; pl.getRow(tR + 1 + i).values = [t.desde, nx ? Math.round((nx.desde - 0.01) * 100) / 100 : 'En adelante', t.pct, t.exceso, t.cuota]; pl.getCell('C' + (tR + 1 + i)).numFmt = '0%'; });

  // ---------- Costos mensuales ----------
  const cm = hojaBase(wb, 'Costos mensuales', 'Costos y gastos de operación de ' + mes, 'Montos sin IVA · el personal sale de la planilla', [62, 14, 12, 16, 46]);
  encabezado(cm, 5, ['Concepto', 'Categoría', 'Aplica IVA', 'Monto del mes', 'Cuenta']);
  dinero(cm, [4]);
  r = 6;
  const pFila = (t, cat, iva, v, cta) => { cm.getRow(r).values = [t, cat, iva ? 'Sí' : 'No', v, cta]; r++; };
  const sv = d.planilla.ventas.salario, sa2 = d.planilla.administracion.salario, rnd = x => Math.round(x * 100) / 100;
  const ag = rnd(sv / 30 * S.aguinaldo_dias / 12) + rnd(sa2 / 30 * S.aguinaldo_dias / 12), va = rnd(sv / 30 * S.vacacion_dias * S.vacacion_recargo / 12) + rnd(sa2 / 30 * S.vacacion_dias * S.vacacion_recargo / 12);
  const iniC = r;
  filas.forEach(e => pFila('Salario ' + e.cargo.toLowerCase() + ' – ' + e.nombre, 'Personal', false, e.salario, 'Planilla'));
  pFila('ISSS patronal', 'Personal', false, d.planilla.totales.isss_patronal, 'Planilla');
  pFila('AFP patronal', 'Personal', false, d.planilla.totales.afp_patronal, 'Planilla');
  pFila('Provisión de aguinaldo (' + S.aguinaldo_dias + ' días al año ÷ 12)', 'Personal', false, rnd(ag), 'Cierre del mes');
  pFila('Provisión de vacaciones (recargo)', 'Personal', false, rnd(va), 'Cierre del mes');
  d.gastos.lista.forEach(g => pFila(g.concepto, g.categoria, g.aplica_iva, g.activo === false ? 0 : Number(g.monto), g.cuenta + ' · ' + g.subcuenta));
  const finC = r - 1;
  pFila('Imprevistos (' + Math.round(S.imprevistos * 100) + ' % de los gastos anteriores)', 'Presupuesto', false, null, 'No se contabiliza');
  cm.getCell('D' + (r - 1)).value = F('ROUND(SUM(D' + iniC + ':D' + finC + ')*' + celSup.imprevistos + ',2)');
  r++;
  cm.getCell('A' + r).value = 'TOTAL GASTOS DEL MES (sin IVA)'; cm.getCell('D' + r).value = F('SUM(D' + iniC + ':D' + (r - 2) + ')'); cm.getRow(r).font = { bold: true };
  cm.getCell('A' + (r + 1)).value = 'IVA crédito fiscal (gastos con IVA)'; cm.getCell('D' + (r + 1)).value = F('ROUND(SUMIF(C' + iniC + ':C' + finC + ',"Sí",D' + iniC + ':D' + finC + ')*' + celSup.iva + ',2)');
  cm.getCell('A' + (r + 2)).value = 'TOTAL A PAGAR EN EL MES (con IVA)'; cm.getCell('D' + (r + 2)).value = F('D' + r + '+D' + (r + 1)); cm.getRow(r + 2).font = { bold: true };

  // ---------- Inventario (existencias actuales de la tienda) ----------
  const iv = hojaBase(wb, 'Inventario', 'Inventario de mercadería (existencias actuales de la tienda)', 'Costo promedio del kardex · precios con IVA de la tienda', [10, 16, 50, 12, 11, 13, 14, 13, 12, 14, 13, 15]);
  encabezado(iv, 5, ['Código', 'Categoría', 'Descripción', 'Marca', 'Existencia', 'Costo unitario (sin IVA)', 'Costo total (sin IVA)', 'Precio venta sin IVA', 'IVA débito por unidad', 'Precio venta con IVA', 'Margen bruto por unidad', 'Valor de venta total (sin IVA)']);
  dinero(iv, [6, 7, 8, 9, 10, 11, 12]);
  const prods = extra.productos.filter(p => p.activo !== false).sort((a, b) => a.cod.localeCompare(b.cod));
  prods.forEach((p, i) => {
    const rr = 6 + i; iv.getRow(rr).values = [p.cod, p.categoria, p.nombre || p.descripcion, p.marca, Number(p.existencia), Number(p.costo_unitario)];
    iv.getCell('G' + rr).value = F('ROUND(E' + rr + '*F' + rr + ',2)'); iv.getCell('H' + rr).value = Number(p.precio_sin_iva);
    iv.getCell('I' + rr).value = F('J' + rr + '-H' + rr); iv.getCell('J' + rr).value = Number(p.precio);
    iv.getCell('K' + rr).value = F('H' + rr + '-F' + rr); iv.getCell('L' + rr).value = F('ROUND(E' + rr + '*H' + rr + ',2)');
  });
  const ivF = 5 + prods.length, ivT = ivF + 1;
  iv.getCell('A' + ivT).value = 'TOTALES'; iv.getCell('E' + ivT).value = F('SUM(E6:E' + ivF + ')'); iv.getCell('G' + ivT).value = F('SUM(G6:G' + ivF + ')'); iv.getCell('L' + ivT).value = F('SUM(L6:L' + ivF + ')'); iv.getRow(ivT).font = { bold: true };
  iv.getCell('C' + (ivT + 2)).value = 'Costo del inventario (sin IVA)'; iv.getCell('G' + (ivT + 2)).value = F('G' + ivT);
  iv.getCell('C' + (ivT + 3)).value = 'IVA crédito fiscal (13 %)'; iv.getCell('G' + (ivT + 3)).value = F('ROUND(G' + ivT + '*' + celSup.iva + ',2)');
  iv.getCell('C' + (ivT + 4)).value = 'Total con IVA'; iv.getCell('G' + (ivT + 4)).value = F('G' + (ivT + 2) + '+G' + (ivT + 3));

  // ---------- Resumen por categoría ----------
  const rc = hojaBase(wb, 'Resumen por categoría', 'Inventario por categoría', '', [18, 12, 11, 16, 14, 16, 12]);
  encabezado(rc, 4, ['Categoría', 'Artículos distintos', 'Unidades', 'Costo total (sin IVA)', 'IVA crédito fiscal', 'Valor de venta (sin IVA)', '% del costo total']);
  dinero(rc, [4, 5, 6]);
  const cats = d.categorias.slice().sort((a, b) => b.costo - a.costo), rcF = 4 + cats.length, rcT = rcF + 1, IV = "Inventario!";
  cats.forEach((c, i) => {
    const rr = 5 + i, q = 'A' + rr;
    rc.getCell(q).value = c.categoria;
    rc.getCell('B' + rr).value = F('COUNTIF(' + IV + '$B$6:$B$' + ivF + ',' + q + ')');
    rc.getCell('C' + rr).value = F('SUMIF(' + IV + '$B$6:$B$' + ivF + ',' + q + ',' + IV + '$E$6:$E$' + ivF + ')');
    rc.getCell('D' + rr).value = F('SUMIF(' + IV + '$B$6:$B$' + ivF + ',' + q + ',' + IV + '$G$6:$G$' + ivF + ')');
    // la categoría más grande absorbe el redondeo para que el IVA total sea igual al de la hoja Inventario
    rc.getCell('E' + rr).value = i === 0 && cats.length > 1 ? F(IV + '$G$' + (ivT + 3) + '-SUM(E6:E' + rcF + ')') : F('ROUND(D' + rr + '*' + celSup.iva + ',2)');
    rc.getCell('F' + rr).value = F('SUMIF(' + IV + '$B$6:$B$' + ivF + ',' + q + ',' + IV + '$L$6:$L$' + ivF + ')');
    rc.getCell('G' + rr).value = F('IF($D$' + rcT + '=0,0,D' + rr + '/$D$' + rcT + ')'); rc.getCell('G' + rr).numFmt = '0.00%';
  });
  rc.getCell('A' + rcT).value = 'TOTAL'; 'BCDEF'.split('').forEach(c => { rc.getCell(c + rcT).value = F('SUM(' + c + '5:' + c + rcF + ')'); }); rc.getCell('G' + rcT).value = F('SUM(G5:G' + rcF + ')'); rc.getCell('G' + rcT).numFmt = '0.00%'; rc.getRow(rcT).font = { bold: true };
  rc.getCell('A' + (rcT + 2)).value = 'La categoría con mayor costo absorbe el redondeo del IVA para que el total sea igual al de la hoja Inventario.'; rc.getCell('A' + (rcT + 2)).font = { italic: true, color: { argb: 'FF6B7080' } };

  // ---------- Inversión inicial ----------
  const ii = hojaBase(wb, 'Inversión inicial', 'Inversión inicial para poner el local', 'Todo lo que se paga una sola vez antes de abrir · USD', [22, 58, 10, 14, 10, 14, 14, 14, 14, 30]);
  encabezado(ii, 5, ['Categoría', 'Concepto', 'Cantidad', 'Precio unitario de mercado', 'Aplica IVA', 'Costo unitario sin IVA', 'Subtotal sin IVA', 'IVA crédito fiscal', 'Total a pagar', 'Fuente / nota']);
  dinero(ii, [4, 6, 7, 8, 9]);
  d.activos.lista.forEach((a, i) => { const rr = 6 + i; ii.getRow(rr).values = [a.categoria, a.concepto, a.cantidad, Number(a.precio_mercado), a.aplica_iva ? 'Sí' : 'No', Number(a.costo_unitario), Number(a.subtotal), Number(a.iva), Number(a.total), a.fuente]; });
  const iiF = 5 + d.activos.lista.length;
  ii.getCell('A' + (iiF + 1)).value = 'TOTAL INVERSIÓN INICIAL'; ['G', 'H', 'I'].forEach(c => { ii.getCell(c + (iiF + 1)).value = F('SUM(' + c + '6:' + c + iiF + ')'); }); ii.getRow(iiF + 1).font = { bold: true };

  // ---------- Control ----------
  const ct = hojaBase(wb, 'Control', 'Control de cuadres – ' + mes, 'Cada fila compara dos valores que deben ser iguales. Si alguno no cuadra, la columna Estado dice REVISAR.', [62, 16, 16, 14, 12]);
  encabezado(ct, 5, ['Verificación', 'Valor A', 'Valor B', 'Diferencia', 'Estado']);
  dinero(ct, [2, 3, 4]);
  const BCs = "'Balance de Comprobación'!";
  const ctl = [
    ['Libro Diario: total Debe = total Haber', F(LDr + 'G' + ldTot), F(LDr + 'H' + ldTot)],
    ['Balance de comprobación: movimientos', F(BCs + 'E' + bcSum), F(BCs + 'F' + bcSum)],
    ['Balance de comprobación: saldos sin ajustar', F(BCs + 'G' + bcSum), F(BCs + 'H' + bcSum)],
    ['Balance de comprobación: saldos ajustados', F(BCs + 'K' + bcSum), F(BCs + 'L' + bcSum)],
    ['Balance de comprobación: saldos después del cierre', F(BCs + 'O' + bcSum), F(BCs + 'P' + bcSum)],
    ['Balance general: Activo = Pasivo + Patrimonio', F("'Balance General'!B" + fTA), F("'Balance General'!B" + fTPP)],
    ['IVA total por categoría = IVA de la hoja Inventario', F("'Resumen por categoría'!E" + rcT), F(IV + 'G' + (ivT + 3))],
    ['Salarios de la planilla = salarios en Costos mensuales', F('Planilla!D' + tot), F('SUM(\'Costos mensuales\'!D' + iniC + ':D' + (iniC + filas.length - 1) + ')')]
  ];
  if (cerrado) ctl.push(['Pérdidas y ganancias queda en cero después del cierre', F(BCs + 'O' + filaBC['6101'] + '-' + BCs + 'P' + filaBC['6101']), 0]);
  ctl.forEach((x, i) => { const rr = 6 + i; ct.getRow(rr).values = [x[0], x[1], x[2]]; ct.getCell('D' + rr).value = F('ROUND(B' + rr + '-C' + rr + ',2)'); ct.getCell('E' + rr).value = F('IF(ABS(D' + rr + ')<0.005,"OK","REVISAR")'); });
  const cF = 5 + ctl.length;
  ct.getCell('A' + (cF + 1)).value = 'RESULTADO GENERAL'; ct.getCell('E' + (cF + 1)).value = F('IF(COUNTIF(E6:E' + cF + ',"REVISAR")=0,"TODO OK","REVISAR")'); ct.getRow(cF + 1).font = { bold: true };
  ct.getCell('A' + (cF + 3)).value = 'Las hojas Inventario y Resumen por categoría muestran las existencias de hoy (al momento de descargar).';
  ct.getCell('A' + (cF + 3)).font = { italic: true, color: { argb: 'FF6B7080' } };

  // ---------- Portada ----------
  rg.columns = [{ width: 52 }, { width: 18 }, { width: 50 }];
  rg.getCell('A1').value = 'UNIONDEV, S.A. de C.V. — Contabilidad de ' + mes; rg.getCell('A1').font = { bold: true, size: 14 };
  rg.getCell('A2').value = 'Venta de computadoras y periféricos · San Salvador · cifras en USD · ' + (cerrado ? 'mes cerrado' : 'mes abierto (cifras preliminares)');
  rg.getCell('A3').value = 'Descargado del panel de UniónDev el ' + new Date().toLocaleString('es-SV', { timeZone: 'America/El_Salvador' });
  encabezado(rg, 5, ['Dato', 'Monto', 'De dónde sale']);
  dinero(rg, [2]);
  [['Ventas netas del mes', F("'Estado de Resultados'!C5"), 'Estado de Resultados'],
   ['Utilidad (pérdida) del ejercicio', F("'Estado de Resultados'!C16"), 'Estado de Resultados'],
   ['Total activo', F("'Balance General'!B" + fTA), 'Balance General'],
   ['Total pasivo', F("'Balance General'!B" + fTP), 'Balance General'],
   ['Total patrimonio', F("'Balance General'!B" + fTPat), 'Balance General'],
   ['Efectivo y equivalentes', F("'Balance General'!B" + fEf), 'Balance General'],
   ['Partidas en el libro diario', d.partidas.length, 'Libro Diario'],
   ['Resultado de los controles', F('Control!E' + (cF + 1)), 'Control']
  ].forEach((x, i) => { rg.getRow(6 + i).values = x; });
  rg.getCell('B12').numFmt = '0'; rg.getCell('B13').numFmt = '@';

  wb.worksheets.forEach(ws => { ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; });
  return wb.xlsx.writeBuffer();
}

module.exports = { libroMes };
