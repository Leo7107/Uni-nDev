/* Rearma una factura guardada en la base de datos con el mismo formato con que se emitió (para el PDF y el correo). */
const db = require('./_db');

async function facturaDesdeDB(id) {
  const [x] = await db.leer('/facturas?select=*&id=eq.' + id);
  if (!x) return null;
  const det = await db.leer('/factura_detalle?select=*&factura_id=eq.' + id + '&order=linea.asc');
  const n = v => Number(v) || 0;
  const f = {
    id: x.id, correlativo: x.correlativo, control: x.control, codigo: String(x.codigo_generacion || '').toUpperCase(), fecha: x.fecha,
    cliente: { nombre: x.cliente_nombre, correo: x.cliente_correo, tel: x.cliente_tel || '', dui: x.cliente_dui || '' },
    entrega: x.entrega, municipio: x.municipio || '', dir: x.direccion || '', ref: x.referencia || '', pago: x.pago, estado: x.estado,
    items: det.map(d => ({ cod: d.cod, desc: d.descripcion, ver: d.version || '', encargo: d.por_encargo, q: d.cantidad, pu: n(d.precio_unitario), tot: n(d.total), sin: n(d.ventas_netas), iva: n(d.iva),
      normal: d.precio_normal == null ? n(d.precio_unitario) : n(d.precio_normal), descuento: n(d.descuento), promo: d.promocion || '' })),
    total: n(x.ventas_gravadas), iva: n(x.iva_debito), gravadas: n(x.ventas_netas)
  };
  const pd = x.pago_detalle || {};
  if (x.pago === 'tarjeta-prueba' && pd.ult4) f.tarjeta = pd;
  if (x.pago === 'paypal' && pd.captura) f.paypal = pd;
  return { x, f };
}

module.exports = { facturaDesdeDB };
