-- =====================================================================
-- UniónDev · contabilidad (libro diario, mayor, hoja de trabajo, ajustes, cierre y estados financieros)
-- Ejecutar en Supabase → SQL Editor después de 05-promociones.sql. Se puede correr una sola vez.
--
--   cuentas            catálogo de cuentas (el mismo del Excel del proyecto)
--   periodos           meses contables: abierto o cerrado (octubre 2026 viene cerrado del Excel)
--   partidas           encabezado de cada partida del libro diario
--   partida_lineas     cargos (debe) y abonos (haber) de cada partida
--   supuestos          tasas para planilla, ajustes y cierre (editables desde el panel)
--   empleados          planilla
--   gastos_mensuales   gastos que se pagan cada mes (hoja Costos mensuales)
--   activos            inversión inicial del local (base de la depreciación)
--
-- Octubre de 2026 sale del Excel corregido (UNIONDEV_Archivo_Completo_corregido.xlsx): capital social = total necesario para
-- arrancar ($27,803.92, el inventario inicial se compra al contado), gastos de constitución como gasto (NIIF para las PYMES,
-- Sección 18), aguinaldo de 15 días y depreciación de las adecuaciones del local.
-- Desde noviembre, las ventas, anulaciones, compras y
-- ajustes de inventario de la tienda generan su partida con contab_sincronizar() (sistema perpetuo).
-- =====================================================================

create table if not exists cuentas (
  codigo       text primary key,
  nombre       text not null,
  tipo         text not null check (tipo in ('activo', 'pasivo', 'patrimonio', 'costo', 'gasto', 'ingreso', 'cierre')),
  naturaleza   text not null check (naturaleza in ('deudora', 'acreedora')),
  grupo        text not null default '',          -- corriente / no_corriente (para el balance general)
  orden        integer not null default 0,
  descripcion  text not null default ''
);
comment on table cuentas is 'Catálogo de cuentas de UNIONDEV, S.A. de C.V.';

insert into cuentas (codigo, nombre, tipo, naturaleza, grupo, orden, descripcion) values
  ('1101', 'Efectivo y equivalentes de efectivo', 'activo', 'deudora', 'corriente', 10, 'Caja general, caja chica, bancos y cuenta PayPal.'),
  ('1104', 'Inventarios', 'activo', 'deudora', 'corriente', 20, 'Mercadería para la venta, al costo promedio del kardex.'),
  ('1108', 'Crédito fiscal – IVA', 'activo', 'deudora', 'corriente', 30, 'IVA pagado en compras; se liquida contra el débito fiscal cada mes.'),
  ('1201', 'Propiedad, planta y equipo', 'activo', 'deudora', 'no_corriente', 40, 'Mobiliario, adecuaciones, equipo de cómputo y de seguridad.'),
  ('1202', 'Depreciación acumulada – PPE (R)', 'activo', 'acreedora', 'no_corriente', 50, 'Cuenta complementaria de activo (resta).'),
  ('1210', 'Intangibles', 'activo', 'deudora', 'no_corriente', 60, 'Gastos de constitución y permisos.'),
  ('1212', 'Depósitos en garantía', 'activo', 'deudora', 'no_corriente', 70, 'Depósito del alquiler del local.'),
  ('2101', 'Proveedores', 'pasivo', 'acreedora', 'corriente', 110, 'Compras de mercadería al crédito.'),
  ('2103', 'Cuentas y documentos por pagar', 'pasivo', 'acreedora', 'corriente', 120, 'Aguinaldos y vacaciones por pagar.'),
  ('2104', 'Provisiones', 'pasivo', 'acreedora', 'corriente', 130, 'Cuota patronal de ISSS y AFP, IVA por pagar.'),
  ('2105', 'Retenciones por pagar', 'pasivo', 'acreedora', 'corriente', 140, 'ISSS, AFP y renta retenidos a los empleados.'),
  ('2106', 'Impuesto sobre la renta por pagar', 'pasivo', 'acreedora', 'corriente', 150, 'ISR del ejercicio.'),
  ('2108', 'IVA – Débito fiscal', 'pasivo', 'acreedora', 'corriente', 160, 'IVA cobrado en las ventas.'),
  ('3102', 'Capital social', 'patrimonio', 'acreedora', '', 210, 'Aportes de los socios.'),
  ('3104', 'Utilidad del ejercicio actual', 'patrimonio', 'acreedora', '', 220, ''),
  ('3106', 'Pérdidas del ejercicio actual', 'patrimonio', 'deudora', '', 230, ''),
  ('3108', 'Reserva legal', 'patrimonio', 'acreedora', '', 240, '7 % de la utilidad hasta la quinta parte del capital social (Art. 123 Código de Comercio).'),
  ('4102', 'Gastos de ventas', 'gasto', 'deudora', '', 310, ''),
  ('4103', 'Gastos de administración', 'gasto', 'deudora', '', 320, ''),
  ('4105', 'Costo de ventas', 'costo', 'deudora', '', 300, 'Costo de la mercadería vendida (kardex).'),
  ('5102', 'Ventas', 'ingreso', 'acreedora', '', 410, ''),
  ('5103', 'Otros ingresos', 'ingreso', 'acreedora', '', 420, 'Sobrantes de inventario y otros ingresos de no operación.'),
  ('6101', 'Pérdidas y ganancias', 'cierre', 'acreedora', '', 510, 'Cuenta de cierre: debe quedar en cero.')
on conflict (codigo) do nothing;

create table if not exists periodos (
  periodo     text primary key check (periodo ~ '^\d{4}-\d{2}$'),
  estado      text not null default 'abierto' check (estado in ('abierto', 'cerrado')),
  bloqueado   boolean not null default false,     -- octubre 2026 (viene del Excel): no se puede reabrir
  cerrado_en  timestamptz,
  nota        text not null default ''
);

create table if not exists partidas (
  id               bigint generated always as identity primary key,
  periodo          text not null references periodos (periodo),
  numero           text,                           -- solo las importadas del Excel; las demás se numeran al mostrarse
  orden_importado  integer,
  fecha            date not null,
  tipo             text not null check (tipo in ('operacion', 'ajuste', 'cierre')),
  concepto         text not null,
  origen           text not null default 'manual'
                   check (origen in ('manual', 'excel', 'venta', 'anulacion', 'compra', 'ajuste_inventario', 'reposicion', 'planilla', 'gastos', 'cierre')),
  ref              text not null default '',
  creada           timestamptz not null default now()
);
create unique index if not exists partidas_origen_ref_idx on partidas (origen, ref) where ref <> '';
create index if not exists partidas_periodo_idx on partidas (periodo, fecha);

create table if not exists partida_lineas (
  id          bigint generated always as identity primary key,
  partida_id  bigint not null references partidas (id) on delete cascade,
  orden       integer not null,
  cuenta      text not null references cuentas (codigo),
  subcuenta   text not null default '',
  debe        numeric(12,2) not null default 0 check (debe >= 0),
  haber       numeric(12,2) not null default 0 check (haber >= 0),
  check (not (debe > 0 and haber > 0))
);
create index if not exists partida_lineas_partida_idx on partida_lineas (partida_id);
create index if not exists partida_lineas_cuenta_idx on partida_lineas (cuenta);

create table if not exists supuestos (
  clave     text primary key,
  valor     numeric(12,4) not null,
  etiqueta  text not null,
  nota      text not null default '',
  orden     integer not null default 0
);
insert into supuestos (clave, valor, etiqueta, nota, orden) values
  ('iva', 0.13, 'Tasa de IVA', 'Ley de IVA de El Salvador.', 10),
  ('depreciacion', 0.25, 'Tasa de depreciación anual', 'Línea recta: activo × tasa ÷ 12 cada mes. Aplica a mobiliario, adecuaciones del local, equipo de cómputo/POS y equipo de seguridad.', 20),
  ('isr', 0.25, 'Impuesto sobre la renta', 'Art. 41 LISR: 25 % si los ingresos gravados no superan $150,000 al año (30 % si los superan).', 30),
  ('reserva_legal', 0.07, 'Reserva legal', 'Art. 123 Código de Comercio: 7 % de la utilidad después de impuesto.', 40),
  ('reserva_tope', 0.20, 'Tope de la reserva legal', 'Hasta la quinta parte (20 %) del capital social.', 50),
  ('aguinaldo_dias', 15, 'Días de aguinaldo al año', 'Código de Trabajo, Art. 198: 15 días de salario de 1 a 3 años de servicio.', 60),
  ('vacacion_dias', 15, 'Días de vacación al año', 'Código de Trabajo.', 70),
  ('vacacion_recargo', 0.30, 'Recargo de vacación', 'Código de Trabajo: 30 % sobre el salario de los días de vacación.', 80),
  ('isss_laboral', 0.03, 'ISSS laboral', 'Descuento al empleado, sobre salario hasta el tope.', 90),
  ('afp_laboral', 0.0725, 'AFP laboral', 'Descuento al empleado.', 100),
  ('isss_patronal', 0.075, 'ISSS patronal', 'Sobre salario hasta el tope.', 110),
  ('afp_patronal', 0.0875, 'AFP patronal', 'Reforma de pensiones 2022.', 120),
  ('isss_tope', 1000, 'Tope salarial ISSS', 'Salario máximo sobre el que se calcula el ISSS.', 130),
  ('imprevistos', 0.05, 'Imprevistos (presupuesto)', 'Porcentaje sobre los gastos del mes; solo se muestra en Costos mensuales, no se contabiliza.', 140)
on conflict (clave) do nothing;
-- Correcciones acordadas: aguinaldo de 15 días y depreciación de las adecuaciones del local.
update supuestos set valor = 15, nota = 'Código de Trabajo, Art. 198: 15 días de salario de 1 a 3 años de servicio.' where clave = 'aguinaldo_dias' and valor = 10;
update supuestos set nota = 'Línea recta: activo × tasa ÷ 12 cada mes. Aplica a mobiliario, adecuaciones del local, equipo de cómputo/POS y equipo de seguridad.' where clave = 'depreciacion';

create table if not exists empleados (
  id       bigint generated always as identity primary key,
  nombre   text not null,
  cargo    text not null,
  area     text not null check (area in ('ventas', 'administracion')),
  salario  numeric(12,2) not null check (salario > 0),
  activo   boolean not null default true,
  orden    integer not null default 0
);

create table if not exists gastos_mensuales (
  id          bigint generated always as identity primary key,
  concepto    text not null,
  categoria   text not null,
  cuenta      text not null references cuentas (codigo),
  subcuenta   text not null default '',
  monto       numeric(12,2) not null default 0 check (monto >= 0),
  aplica_iva  boolean not null default false,
  grupo       text not null,                        -- los gastos del mismo grupo van en la misma partida
  activo      boolean not null default true,
  orden       integer not null default 0
);

create table if not exists activos (
  id              bigint generated always as identity primary key,
  orden           integer not null default 0,
  categoria       text not null,
  concepto        text not null,
  cantidad        integer not null default 1,
  precio_mercado  numeric(12,2) not null default 0,
  aplica_iva      boolean not null default false,
  costo_unitario  numeric(12,2) not null default 0,
  subtotal        numeric(12,2) not null default 0,   -- sin IVA
  iva             numeric(12,2) not null default 0,
  total           numeric(12,2) not null default 0,
  fuente          text not null default ''
);

-- Movimientos del libro diario con los datos de su partida (para el diario, el mayor y la hoja de trabajo).
create or replace view libro_diario_v as
select p.id as partida_id, p.periodo, p.fecha, p.tipo, p.numero, p.orden_importado, p.concepto, p.origen, p.ref, p.creada,
       l.orden, l.cuenta, c.nombre as cuenta_nombre, l.subcuenta, l.debe, l.haber
from partidas p join partida_lineas l on l.partida_id = p.id join cuentas c on c.codigo = l.cuenta;

-- ---------------------------------------------------------------------
-- Datos del Excel (solo si todavía no hay nada cargado)
-- ---------------------------------------------------------------------
insert into periodos (periodo, estado, bloqueado, cerrado_en, nota)
values ('2026-10', 'cerrado', true, timestamptz '2026-10-31 18:00-06', 'Ejercicio de octubre copiado del Excel del proyecto.')
on conflict (periodo) do nothing;

do $seed$
begin
  -- Ya está la versión corregida de octubre: no se toca.
  if exists (select 1 from partidas where periodo = '2026-10' and concepto like '%NIIF para las PYMES%') then return; end if;
  -- Versión anterior (capital de $5,178.40, aguinaldo de 10 días, adecuaciones sin depreciar, constitución como intangible): se reemplaza octubre
  -- y se reabren los meses cerrados después, porque sus saldos iniciales cambian.
  if exists (select 1 from partidas where periodo = '2026-10') then
    delete from partidas where periodo = '2026-10';
    delete from partidas where origen = 'cierre' and periodo > '2026-10';
    update periodos set estado = 'abierto', cerrado_en = null,
           nota = 'Se reabrió porque se corrigió octubre (capital, constitución, aguinaldo y depreciación). Vuelve a cerrar el mes.'
     where periodo > '2026-10' and estado = 'cerrado';
  end if;
  insert into partidas (orden_importado, numero, periodo, fecha, tipo, concepto, origen) values
    (1, '1', '2026-10', date '2026-10-01', 'operacion', 'Asiento de apertura: aporte de capital para poner en marcha la empresa (bienes del local, inventario inicial y capital de trabajo); los gastos de constitución y permisos se reconocen como gasto (NIIF para las PYMES, Sección 18)', 'excel'),
    (2, '2', '2026-10', date '2026-10-01', 'operacion', 'Compra de inventario inicial de mercadería al contado (IVA 13 %)', 'excel'),
    (3, '3', '2026-10', date '2026-10-31', 'operacion', 'Ventas de octubre al contado (precio sin IVA más IVA débito fiscal 13 %)', 'excel'),
    (4, '4', '2026-10', date '2026-10-31', 'operacion', 'Pago de planilla de octubre, con retenciones de ISSS, AFP y renta', 'excel'),
    (5, '5', '2026-10', date '2026-10-31', 'operacion', 'Provisión de la cuota patronal de ISSS (7.5 %) y AFP (8.75 %) de octubre', 'excel'),
    (6, '6', '2026-10', date '2026-10-31', 'operacion', 'Pago del alquiler del local de octubre', 'excel'),
    (7, '7', '2026-10', date '2026-10-31', 'operacion', 'Pago de servicios básicos: energía eléctrica, agua e internet/telefonía', 'excel'),
    (8, '8', '2026-10', date '2026-10-31', 'operacion', 'Compra de papelería, rollos térmicos, bolsas y artículos de aseo', 'excel'),
    (9, '9', '2026-10', date '2026-10-31', 'operacion', 'Pago de honorarios del contador, tasas municipales y publicidad en redes (sin IVA)', 'excel'),
    (10, '10', '2026-10', date '2026-10-31', 'operacion', 'Pago de combustible, entregas a domicilio, sistema DTE y mantenimiento menor', 'excel'),
    (11, 'A-1', '2026-10', date '2026-10-31', 'ajuste', 'Registro del costo de ventas de octubre (mercadería disponible menos inventario final)', 'excel'),
    (12, 'A-2', '2026-10', date '2026-10-31', 'ajuste', 'Depreciación de activo fijo de octubre (25 % anual ÷ 12, línea recta), incluidas las adecuaciones del local', 'excel'),
    (13, 'A-3', '2026-10', date '2026-10-31', 'ajuste', 'Provisión mensual de aguinaldo (15 días de salario al año ÷ 12)', 'excel'),
    (14, 'A-4', '2026-10', date '2026-10-31', 'ajuste', 'Provisión mensual del recargo de vacaciones (15 días × 30 % al año ÷ 12)', 'excel'),
    (15, 'A-5', '2026-10', date '2026-10-31', 'ajuste', 'Liquidación del IVA del mes: débito fiscal contra crédito fiscal', 'excel'),
    (16, 'C-1', '2026-10', date '2026-10-31', 'cierre', 'Cierre de la cuenta de ingresos contra Pérdidas y Ganancias', 'excel'),
    (17, 'C-2', '2026-10', date '2026-10-31', 'cierre', 'Cierre del costo de ventas y de los gastos de operación contra Pérdidas y Ganancias', 'excel'),
    (18, 'C-3', '2026-10', date '2026-10-31', 'cierre', 'Provisión del Impuesto sobre la Renta (solo si hay utilidad)', 'excel'),
    (19, 'C-4', '2026-10', date '2026-10-31', 'cierre', 'Reserva legal 7 % (solo si hay utilidad después de impuesto)', 'excel'),
    (20, 'C-5', '2026-10', date '2026-10-31', 'cierre', 'Traslado de la utilidad neta del ejercicio al patrimonio (solo si hay utilidad)', 'excel'),
    (21, 'C-6', '2026-10', date '2026-10-31', 'cierre', 'Traslado de la pérdida del ejercicio al patrimonio (solo si hay pérdida)', 'excel');

  insert into partida_lineas (partida_id, orden, cuenta, subcuenta, debe, haber)
  select p.id, v.orden, v.cuenta, v.subcuenta, v.debe, v.haber from (values
    (1, 1, '1101', '110102 Caja chica', 200.00, 0),
    (1, 2, '1101', '110103 Bancos', 22625.52, 0),
    (1, 3, '1108', '', 380.03, 0),
    (1, 4, '1201', '120105 Mobiliario y equipo de oficina', 1237.99, 0),
    (1, 5, '1201', '120109 Adiciones y mejoras (adecuaciones del local)', 896.01, 0),
    (1, 6, '1201', '120110 Equipo de cómputo y punto de venta', 747.43, 0),
    (1, 7, '1201', '120111 Equipo de seguridad', 366.94, 0),
    (1, 8, '4103', '410340 Gastos de constitución y permisos', 800.00, 0),
    (1, 9, '1212', '', 550.00, 0),
    (1, 10, '3102', '', 0, 27803.92),
    (2, 1, '1104', '', 8500.18, 0),
    (2, 2, '1108', '', 1105.02, 0),
    (2, 3, '1101', '110103 Bancos', 0, 9605.20),
    (3, 1, '1101', '110101 Caja general', 12806.86, 0),
    (3, 2, '5102', '510201 Al contado', 0, 11333.50),
    (3, 3, '2108', '210801 Débito fiscal sobre ventas – IVA', 0, 1473.36),
    (4, 1, '4102', '410201 Sueldos y comisiones', 3250.00, 0),
    (4, 2, '4103', '410301 Sueldos', 800.00, 0),
    (4, 3, '2105', '210501 Cotización ISSS', 0, 121.50),
    (4, 4, '2105', '210502 Cotización a fondo de pensiones (AFP)', 0, 293.65),
    (4, 5, '2105', '210503 Retención de impuesto sobre la renta', 0, 139.52),
    (4, 6, '1101', '110101 Caja general', 0, 3495.33),
    (5, 1, '4102', '410207 Cuota patronal I.S.S.S.', 243.75, 0),
    (5, 2, '4102', '410208 Cuota patronal A.F.P.', 284.40, 0),
    (5, 3, '4103', '410307 Cuota patronal I.S.S.S.', 60.00, 0),
    (5, 4, '4103', '410308 Cuota patronal A.F.P.', 70.00, 0),
    (5, 5, '2104', '210401 Cuota patronal ISSS', 0, 303.75),
    (5, 6, '2104', '210402 Cuota patronal AFP', 0, 354.40),
    (6, 1, '4102', '410222 Alquiler de local', 550.00, 0),
    (6, 2, '1108', '', 71.50, 0),
    (6, 3, '1101', '', 0, 621.50),
    (7, 1, '4103', '410312 Servicio eléctrico', 120.00, 0),
    (7, 2, '4103', '410313 Servicio de agua', 15.00, 0),
    (7, 3, '4103', '410311 Teléfono y correo (internet)', 40.00, 0),
    (7, 4, '1108', '', 22.75, 0),
    (7, 5, '1101', '', 0, 197.75),
    (8, 1, '4103', '410310 Papelería y útiles', 25.00, 0),
    (8, 2, '4103', '410320 Aseo y limpieza', 25.00, 0),
    (8, 3, '1108', '', 6.50, 0),
    (8, 4, '1101', '', 0, 56.50),
    (9, 1, '4102', '410220 Propaganda y promociones', 75.00, 0),
    (9, 2, '4103', '410309 Honorarios', 100.00, 0),
    (9, 3, '4103', '410314 Impuestos fiscales y municipales', 30.00, 0),
    (9, 4, '1101', '', 0, 205.00),
    (10, 1, '4102', '410219 Combustibles y lubricantes', 80.00, 0),
    (10, 2, '4102', '410215 Fletes y transportes', 60.00, 0),
    (10, 3, '4103', '410324 Cuotas y suscripciones (sistema DTE)', 15.00, 0),
    (10, 4, '4103', '410317 Reparación y mantenimiento de mob. y equipo', 20.00, 0),
    (10, 5, '1108', '', 22.75, 0),
    (10, 6, '1101', '', 0, 197.75),
    (11, 1, '4105', '410501 Costo de lo vendido', 8500.18, 0),
    (11, 2, '1104', '', 0, 8500.18),
    (12, 1, '4103', '', 67.67, 0),
    (12, 2, '1202', '120204 Dep. acumulada de mobiliario y equipo de oficina', 0, 25.79),
    (12, 3, '1202', '120209 Dep. acumulada de adiciones y mejoras', 0, 18.67),
    (12, 4, '1202', '120210 Dep. acumulada de equipo de cómputo y punto de venta', 0, 15.57),
    (12, 5, '1202', '120211 Dep. acumulada de equipo de seguridad', 0, 7.64),
    (13, 1, '4102', '410204 Aguinaldos', 135.42, 0),
    (13, 2, '4103', '410304 Aguinaldos', 33.33, 0),
    (13, 3, '2103', '21030503 Aguinaldos por pagar', 0, 168.75),
    (14, 1, '4102', '410203 Vacaciones', 40.63, 0),
    (14, 2, '4103', '410303 Vacaciones', 10.00, 0),
    (14, 3, '2103', '21030502 Vacaciones por pagar', 0, 50.63),
    (15, 1, '2108', '210801 Débito fiscal sobre ventas – IVA', 1473.36, 0),
    (15, 2, '1108', '', 0, 1473.36),
    (15, 3, '2104', '210405 IVA por pagar', 0, 0.00),
    (16, 1, '5102', '', 11333.50, 0),
    (16, 2, '6101', '', 0, 11333.50),
    (17, 1, '6101', '', 15450.38, 0),
    (17, 2, '4105', '', 0, 8500.18),
    (17, 3, '4102', '', 0, 4719.20),
    (17, 4, '4103', '', 0, 2231.00),
    (18, 1, '6101', '', 0.00, 0),
    (18, 2, '2106', '', 0, 0.00),
    (19, 1, '6101', '', 0.00, 0),
    (19, 2, '3108', '', 0, 0.00),
    (20, 1, '6101', '', 0.00, 0),
    (20, 2, '3104', '', 0, 0.00),
    (21, 1, '3106', '', 4116.88, 0),
    (21, 2, '6101', '', 0, 4116.88)
  ) as v(oi, orden, cuenta, subcuenta, debe, haber) join partidas p on p.periodo = '2026-10' and p.orden_importado = v.oi;
end;
$seed$;

-- Planilla del Excel.
do $s$ begin
  if exists (select 1 from empleados) then return; end if;
  insert into empleados (nombre, cargo, area, salario, orden) values
    ('Eduardo Leopoldo Hernández López', 'Encargado de tienda', 'administracion', 800.00, 1),
    ('Sonia Mariela Segovia Benitez', 'Vendedor/técnico', 'ventas', 650.00, 2),
    ('Kevin Alexander Ramírez Vides', 'Vendedor/técnico', 'ventas', 650.00, 3),
    ('Frederick Adrián Benavidez Flores', 'Vendedor/técnico', 'ventas', 650.00, 4),
    ('Rafael Alexander Vásquez Hernández', 'Vendedor/técnico', 'ventas', 650.00, 5),
    ('Misael Alexander Juárez Reyes', 'Vendedor/técnico', 'ventas', 650.00, 6);
end $s$;

-- Gastos mensuales del Excel (hoja Costos mensuales, sin los de planilla).
do $s$ begin
  if exists (select 1 from gastos_mensuales) then return; end if;
  insert into gastos_mensuales (concepto, categoria, cuenta, subcuenta, monto, aplica_iva, grupo, orden) values
    ('Alquiler del local (≈45 m², San Salvador)', 'Local', '4102', '410222 Alquiler de local', 550.00, true, 'alquiler', 1),
    ('Energía eléctrica', 'Local', '4103', '410312 Servicio eléctrico', 120.00, true, 'servicios', 2),
    ('Agua potable', 'Local', '4103', '410313 Servicio de agua', 15.00, true, 'servicios', 3),
    ('Internet y telefonía', 'Local', '4103', '410311 Teléfono y correo (internet)', 40.00, true, 'servicios', 4),
    ('Papelería, rollos térmicos y bolsas', 'Local', '4103', '410310 Papelería y útiles', 25.00, true, 'insumos', 5),
    ('Limpieza y artículos de aseo', 'Local', '4103', '410320 Aseo y limpieza', 25.00, true, 'insumos', 6),
    ('Publicidad en redes sociales', 'Marketing', '4102', '410220 Propaganda y promociones', 75.00, false, 'sin_iva', 7),
    ('Campaña de temporada (Black Friday y Navidad)', 'Marketing', '4102', '410220 Propaganda y promociones', 0.00, false, 'sin_iva', 8),
    ('Honorarios contador externo', 'Personal', '4103', '410309 Honorarios', 100.00, false, 'sin_iva', 9),
    ('Tasas e impuestos municipales', 'Local', '4103', '410314 Impuestos fiscales y municipales', 30.00, false, 'sin_iva', 10),
    ('Combustible y transporte de compras a proveedores', 'Transporte', '4102', '410219 Combustibles y lubricantes', 80.00, true, 'varios', 11),
    ('Entregas a domicilio (courier/motorista)', 'Transporte', '4102', '410215 Fletes y transportes', 60.00, true, 'varios', 12),
    ('Sistema de facturación electrónica (DTE)', 'Local', '4103', '410324 Cuotas y suscripciones (sistema DTE)', 15.00, true, 'varios', 13),
    ('Mantenimiento y reparaciones menores', 'Otros', '4103', '410317 Reparación y mantenimiento de mob. y equipo', 20.00, true, 'varios', 14);
end $s$;

-- Inversión inicial del Excel.
do $s$ begin
  if exists (select 1 from activos) then return; end if;
  insert into activos (orden, categoria, concepto, cantidad, precio_mercado, aplica_iva, costo_unitario, subtotal, iva, total, fuente) values
    (1, 'Local y trámites', 'Depósito de alquiler (1 mes, reembolsable)', 1, 550.00, false, 550.00, 550.00, 0.00, 550.00, 'Vinculado al alquiler de ''Costos mensuales'''),
    (2, 'Local y trámites', 'Constitución de la S.A. de C.V. (notario y Registro de Comercio)', 1, 600.00, false, 600.00, 600.00, 0.00, 600.00, 'Estimado'),
    (3, 'Local y trámites', 'Matrícula de comercio, permisos municipales y de bomberos', 1, 200.00, false, 200.00, 200.00, 0.00, 200.00, 'Estimado'),
    (4, 'Adecuación del local', 'Pintura Sherwin Williams Excello (cubeta 5 gal)', 2, 55.00, true, 48.67, 97.34, 12.65, 109.99, 'Sherwin Williams: desde $55 la cubeta'),
    (5, 'Adecuación del local', 'Brochas, rodillos, cinta y masilla', 1, 30.00, true, 26.55, 26.55, 3.45, 30.00, 'Estimado'),
    (6, 'Adecuación del local', 'Mano de obra de pintor', 1, 150.00, false, 150.00, 150.00, 0.00, 150.00, 'Estimado'),
    (7, 'Adecuación del local', 'Iluminación LED (paneles y focos)', 1, 150.00, true, 132.74, 132.74, 17.26, 150.00, 'Estimado'),
    (8, 'Adecuación del local', 'Tomacorrientes adicionales (materiales y electricista)', 1, 100.00, false, 100.00, 100.00, 0.00, 100.00, 'Estimado'),
    (9, 'Adecuación del local', 'Rótulo de fachada en vinil/lona con logo', 1, 250.00, true, 221.24, 221.24, 28.76, 250.00, 'Estimado'),
    (10, 'Adecuación del local', 'Decoración (vinilos de marca y plantas)', 1, 100.00, true, 88.50, 88.50, 11.51, 100.01, 'Estimado'),
    (11, 'Adecuación del local', 'Ventilador de pared', 2, 45.00, true, 39.82, 79.64, 10.35, 89.99, 'Estimado'),
    (12, 'Mobiliario', 'Vitrina de vidrio horizontal 1.50 m con llave', 2, 309.50, true, 273.89, 547.78, 71.21, 618.99, 'El Salvador Tecnología'),
    (13, 'Mobiliario', 'Vitrina exhibidora vertical 1.70 m', 2, 135.00, true, 119.47, 238.94, 31.06, 270.00, 'El Salvador Tecnología'),
    (14, 'Mobiliario', 'Vitrina para área de cobros (hace de mostrador de caja)', 1, 249.95, true, 221.19, 221.19, 28.75, 249.94, 'El Salvador Tecnología'),
    (15, 'Mobiliario', 'Estantería metálica para bodega', 2, 85.00, true, 75.22, 150.44, 19.56, 170.00, 'Estimado'),
    (16, 'Mobiliario', 'Sillas para caja y área de clientes', 2, 45.00, true, 39.82, 79.64, 10.35, 89.99, 'Estimado'),
    (17, 'Caja y punto de venta', 'Laptop Lenovo Core i3 para caja (sistema POS)', 1, 599.00, true, 530.09, 530.09, 68.91, 599.00, 'Office Depot SV'),
    (18, 'Caja y punto de venta', 'Impresora térmica de tickets AON PR-100 58 mm', 1, 59.90, true, 53.01, 53.01, 6.89, 59.90, 'Intelmax SV'),
    (19, 'Caja y punto de venta', 'Gaveta de dinero AON CDK-34B', 1, 49.90, true, 44.16, 44.16, 5.74, 49.90, 'Intelmax SV'),
    (20, 'Caja y punto de venta', 'Lector de código de barras USB', 1, 45.00, true, 39.82, 39.82, 5.18, 45.00, 'Estimado'),
    (21, 'Caja y punto de venta', 'UPS Forza NT-751 para la caja', 1, 55.90, true, 49.47, 49.47, 6.43, 55.90, 'Intelmax SV'),
    (22, 'Caja y punto de venta', 'Router TP-Link Archer C50 para el local', 1, 34.90, true, 30.88, 30.88, 4.01, 34.89, 'Intelmax SV'),
    (23, 'Seguridad', 'Kit Dahua 4 cámaras Full HD + DVR (sin disco)', 1, 179.90, true, 159.20, 159.20, 20.70, 179.90, 'Intelmax SV'),
    (24, 'Seguridad', 'Disco duro 1TB para el DVR', 1, 65.00, true, 57.52, 57.52, 7.48, 65.00, 'Estimado'),
    (25, 'Seguridad', 'Instalación de cámaras', 1, 75.00, false, 75.00, 75.00, 0.00, 75.00, 'Estimado'),
    (26, 'Seguridad', 'Extintor PQS 10 lb y señalización', 1, 60.00, true, 53.10, 53.10, 6.90, 60.00, 'Estimado'),
    (27, 'Seguridad', 'Botiquín de primeros auxilios', 1, 25.00, true, 22.12, 22.12, 2.88, 25.00, 'Estimado'),
    (28, 'Otros', 'Fondo de caja chica y cambio para la caja', 1, 200.00, false, 200.00, 200.00, 0.00, 200.00, 'Efectivo; no es gasto');
  
end $s$;

-- ---------------------------------------------------------------------
-- contab_registrar: guarda una partida con sus líneas (cargos = abonos) en un solo paso.
--   p = { fecha, tipo, concepto, origen, ref, numero?, forzar?, lineas: [{cuenta, subcuenta, debe, haber}] }
--   Rechaza partidas en un mes cerrado salvo que venga forzar = true (uso interno).
-- ---------------------------------------------------------------------
create or replace function contab_registrar(p jsonb)
returns bigint
language plpgsql
set search_path = public
as $$
declare
  v_fecha   date := (p->>'fecha')::date;
  v_per     text := to_char((p->>'fecha')::date, 'YYYY-MM');
  v_id      bigint;
  v_debe    numeric(14,2) := 0;
  v_haber   numeric(14,2) := 0;
  v_est     text;
  li        jsonb;
  n         integer := 0;
begin
  if v_fecha is null then raise exception 'Falta la fecha de la partida.'; end if;
  if coalesce(trim(p->>'concepto'), '') = '' then raise exception 'Escribe el concepto de la partida.'; end if;
  if jsonb_typeof(p->'lineas') <> 'array' or jsonb_array_length(p->'lineas') < 2 then
    raise exception 'La partida necesita al menos un cargo y un abono.';
  end if;
  insert into periodos (periodo) values (v_per) on conflict (periodo) do nothing;
  select estado into v_est from periodos where periodo = v_per for update;
  if v_est = 'cerrado' and not coalesce((p->>'forzar')::boolean, false) then
    raise exception 'PERIODO_CERRADO:%', v_per;
  end if;
  for li in select * from jsonb_array_elements(p->'lineas') loop
    v_debe := v_debe + coalesce((li->>'debe')::numeric, 0);
    v_haber := v_haber + coalesce((li->>'haber')::numeric, 0);
  end loop;
  if round(v_debe, 2) <> round(v_haber, 2) then
    raise exception 'Los cargos ($%) no son iguales a los abonos ($%).', round(v_debe, 2), round(v_haber, 2);
  end if;
  if v_debe <= 0 and coalesce(p->>'origen', 'manual') <> 'cierre' then raise exception 'La partida no tiene montos.'; end if;

  insert into partidas (periodo, numero, fecha, tipo, concepto, origen, ref)
  values (v_per, nullif(p->>'numero', ''), v_fecha, coalesce(p->>'tipo', 'operacion'), trim(p->>'concepto'),
          coalesce(p->>'origen', 'manual'), coalesce(p->>'ref', ''))
  returning id into v_id;

  for li in select * from jsonb_array_elements(p->'lineas') loop
    n := n + 1;
    insert into partida_lineas (partida_id, orden, cuenta, subcuenta, debe, haber)
    values (v_id, n, li->>'cuenta', coalesce(li->>'subcuenta', ''),
            round(coalesce((li->>'debe')::numeric, 0), 2), round(coalesce((li->>'haber')::numeric, 0), 2));
  end loop;
  return v_id;
end;
$$;

-- Partida automática (de la tienda): si cae en un mes ya cerrado, ese cierre se deshace para volver a cerrarlo con el dato nuevo.
create or replace function contab_auto(p jsonb)
returns bigint
language plpgsql
set search_path = public
as $$
declare
  v_per text := to_char((p->>'fecha')::date, 'YYYY-MM');
  per   periodos%rowtype;
begin
  if exists (select 1 from partidas where origen = p->>'origen' and ref = p->>'ref') then return null; end if;
  select * into per from periodos where periodo = v_per;
  if found and per.estado = 'cerrado' and not per.bloqueado then
    delete from partidas where periodo = v_per and origen = 'cierre';
    update periodos set estado = 'abierto', cerrado_en = null,
           nota = 'El cierre se deshizo porque entró un movimiento de la tienda después de cerrar. Vuelve a cerrar el mes.'
     where periodo = v_per;
  end if;
  return contab_registrar(p || jsonb_build_object('forzar', true));
end;
$$;

-- ---------------------------------------------------------------------
-- contab_sincronizar: crea las partidas que faltan por movimientos de la tienda (idempotente).
--   · reposición del inventario inicial al arrancar la tienda en línea (1/11/2026)
--   · cada factura emitida (venta + costo de lo vendido) y cada anulación (reversión)
--   · compras y ajustes de inventario registrados en el panel
-- ---------------------------------------------------------------------
create or replace function contab_sincronizar()
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_iva    numeric := coalesce((select valor from supuestos where clave = 'iva'), 0.13);
  v_n      integer := 0;
  v_val    numeric(12,2);
  v_ivac   numeric(12,2);
  f        record;
  k        record;
  v_env    numeric(12,2);
  v_costo  numeric(12,2);
  v_caja   text;
  v_lin    jsonb;
  v_pago   text;
begin
  -- 1) Reposición: la tienda en línea arranca con la misma mercadería del inventario inicial del kardex.
  if not exists (select 1 from partidas where origen = 'reposicion') then
    select coalesce(sum(costo_total), 0) into v_val from kardex where tipo = 'entrada' and referencia like 'Inventario inicial ·%';
    if v_val > 0 then
      v_ivac := round(v_val * v_iva, 2);
      perform contab_auto(jsonb_build_object('fecha', '2026-11-01', 'tipo', 'operacion', 'origen', 'reposicion', 'ref', 'inventario-inicial',
        'concepto', 'Reposición del inventario para el arranque de la tienda en línea (misma mercadería del inventario inicial), compra al crédito con IVA 13 %',
        'lineas', jsonb_build_array(
          jsonb_build_object('cuenta', '1104', 'debe', v_val),
          jsonb_build_object('cuenta', '1108', 'debe', v_ivac),
          jsonb_build_object('cuenta', '2101', 'haber', v_val + v_ivac))));
      v_n := v_n + 1;
    end if;
  end if;

  -- 2) Ventas (facturas emitidas, aunque después se hayan anulado).
  for f in select * from facturas x
           where not exists (select 1 from partidas where origen = 'venta' and ref = 'factura:' || x.id)
           order by x.fecha, x.id loop
    select coalesce(sum(ventas_netas), 0) into v_env from factura_detalle where factura_id = f.id and cod = 'SERV-ENV';
    select coalesce(sum(costo_total), 0) into v_costo from kardex where factura_id = f.id and tipo = 'salida';
    v_caja := case f.pago when 'efectivo' then '110101 Caja general' when 'paypal' then '110104 Cuenta PayPal' else '110103 Bancos' end;
    v_pago := case f.pago when 'efectivo' then 'efectivo' when 'paypal' then 'PayPal' when 'transferencia' then 'transferencia' else 'tarjeta' end;
    v_lin := jsonb_build_array(
      jsonb_build_object('cuenta', '1101', 'subcuenta', v_caja, 'debe', f.ventas_gravadas),
      jsonb_build_object('cuenta', '5102', 'subcuenta', '510201 Ventas al contado', 'haber', f.ventas_netas - v_env));
    if v_env > 0 then v_lin := v_lin || jsonb_build_array(jsonb_build_object('cuenta', '5102', 'subcuenta', '510202 Servicio de entrega a domicilio', 'haber', v_env)); end if;
    v_lin := v_lin || jsonb_build_array(jsonb_build_object('cuenta', '2108', 'subcuenta', '210801 Débito fiscal sobre ventas – IVA', 'haber', f.iva_debito));
    if v_costo > 0 then
      v_lin := v_lin || jsonb_build_array(
        jsonb_build_object('cuenta', '4105', 'subcuenta', '410501 Costo de lo vendido', 'debe', v_costo),
        jsonb_build_object('cuenta', '1104', 'haber', v_costo));
    end if;
    perform contab_auto(jsonb_build_object('fecha', (f.fecha at time zone 'America/El_Salvador')::date, 'tipo', 'operacion', 'origen', 'venta',
      'ref', 'factura:' || f.id, 'lineas', v_lin,
      'concepto', 'Venta al contado según factura n.º ' || lpad(f.correlativo::text, 6, '0') || ' a ' || f.cliente_nombre || ' (' || v_pago || '), con su costo de lo vendido'));
    v_n := v_n + 1;
  end loop;

  -- 3) Anulaciones: se revierte la partida de la venta, incluido el costo (las unidades vuelven al inventario).
  for f in select x.*, p.id as pid from facturas x join partidas p on p.origen = 'venta' and p.ref = 'factura:' || x.id
           where x.estado = 'anulada' and not exists (select 1 from partidas where origen = 'anulacion' and ref = 'factura:' || x.id)
           order by x.anulada_fecha, x.id loop
    select jsonb_agg(jsonb_build_object('cuenta', cuenta, 'subcuenta', subcuenta, 'debe', haber, 'haber', debe) order by orden)
      into v_lin from partida_lineas where partida_id = f.pid;
    perform contab_auto(jsonb_build_object('fecha', (coalesce(f.anulada_fecha, now()) at time zone 'America/El_Salvador')::date, 'tipo', 'operacion',
      'origen', 'anulacion', 'ref', 'factura:' || f.id, 'lineas', v_lin,
      'concepto', 'Anulación de la factura n.º ' || lpad(f.correlativo::text, 6, '0') || coalesce(': ' || nullif(f.anulada_motivo, ''), '') || ' (se revierte la venta y el costo)'));
    v_n := v_n + 1;
  end loop;

  -- 4) Compras y ajustes de inventario del panel.
  for k in select * from kardex x
           where ((x.tipo = 'entrada' and x.referencia not like 'Inventario inicial ·%') or x.tipo in ('ajuste-entrada', 'ajuste-salida'))
             and not exists (select 1 from partidas where ref = 'kardex:' || x.id)
           order by x.fecha, x.id loop
    if exists (select 1 from partidas where ref = 'kardex:' || k.id) then continue; end if;
    if k.tipo = 'entrada' then
      v_ivac := round(k.costo_total * v_iva, 2);
      perform contab_auto(jsonb_build_object('fecha', (k.fecha at time zone 'America/El_Salvador')::date, 'tipo', 'operacion', 'origen', 'compra',
        'ref', 'kardex:' || k.id,
        'concepto', 'Compra de mercadería al crédito: ' || k.cantidad || ' u. de ' || k.cod || ' a $' || k.costo_unitario || ' c/u (' || k.referencia || ')',
        'lineas', jsonb_build_array(
          jsonb_build_object('cuenta', '1104', 'debe', k.costo_total),
          jsonb_build_object('cuenta', '1108', 'debe', v_ivac),
          jsonb_build_object('cuenta', '2101', 'haber', k.costo_total + v_ivac))));
    elsif k.tipo = 'ajuste-salida' then
      perform contab_auto(jsonb_build_object('fecha', (k.fecha at time zone 'America/El_Salvador')::date, 'tipo', 'operacion', 'origen', 'ajuste_inventario',
        'ref', 'kardex:' || k.id,
        'concepto', 'Faltante de inventario: ' || k.cantidad || ' u. de ' || k.cod || ' (' || k.referencia || ')',
        'lineas', jsonb_build_array(
          jsonb_build_object('cuenta', '4103', 'subcuenta', '410330 Faltantes y mermas de inventario', 'debe', k.costo_total),
          jsonb_build_object('cuenta', '1104', 'haber', k.costo_total))));
    else
      perform contab_auto(jsonb_build_object('fecha', (k.fecha at time zone 'America/El_Salvador')::date, 'tipo', 'operacion', 'origen', 'ajuste_inventario',
        'ref', 'kardex:' || k.id,
        'concepto', 'Sobrante de inventario: ' || k.cantidad || ' u. de ' || k.cod || ' (' || k.referencia || ')',
        'lineas', jsonb_build_array(
          jsonb_build_object('cuenta', '1104', 'debe', k.costo_total),
          jsonb_build_object('cuenta', '5103', 'subcuenta', '510301 Sobrantes de inventario', 'haber', k.costo_total))));
    end if;
    v_n := v_n + 1;
  end loop;

  return jsonb_build_object('creadas', v_n);
end;
$$;

-- ---------------------------------------------------------------------
-- contab_cerrar: guarda las partidas de ajuste y de cierre (calculadas por el servidor) y cierra el mes.
-- contab_reabrir: borra esas partidas y vuelve a abrir el mes.
-- ---------------------------------------------------------------------
create or replace function contab_cerrar(p_periodo text, p_partidas jsonb)
returns integer
language plpgsql
set search_path = public
as $$
declare
  per  periodos%rowtype;
  x    jsonb;
  n    integer := 0;
  ant  text;
begin
  select * into per from periodos where periodo = p_periodo for update;
  if not found then raise exception 'Ese mes no tiene movimientos.'; end if;
  if per.estado = 'cerrado' then raise exception 'Ese mes ya está cerrado.'; end if;
  select min(periodo) into ant from periodos where periodo < p_periodo and estado = 'abierto';
  if ant is not null then raise exception 'CERRAR_ANTES:%', ant; end if;
  delete from partidas where periodo = p_periodo and origen = 'cierre';
  for x in select * from jsonb_array_elements(p_partidas) loop
    perform contab_registrar(x || jsonb_build_object('origen', 'cierre', 'ref', ''));
    n := n + 1;
  end loop;
  update periodos set estado = 'cerrado', cerrado_en = now(), nota = '' where periodo = p_periodo;
  return n;
end;
$$;

create or replace function contab_reabrir(p_periodo text)
returns void
language plpgsql
set search_path = public
as $$
declare
  per  periodos%rowtype;
  sig  text;
begin
  select * into per from periodos where periodo = p_periodo for update;
  if not found or per.estado <> 'cerrado' then raise exception 'Ese mes no está cerrado.'; end if;
  if per.bloqueado then raise exception 'Octubre de 2026 viene del Excel del proyecto y no se puede reabrir.'; end if;
  select min(periodo) into sig from periodos where periodo > p_periodo and estado = 'cerrado';
  if sig is not null then raise exception 'REABRIR_DESPUES:%', sig; end if;
  delete from partidas where periodo = p_periodo and origen = 'cierre';
  update periodos set estado = 'abierto', cerrado_en = null, nota = '' where periodo = p_periodo;
end;
$$;

-- Borra una partida hecha a mano (o de planilla / gastos del mes) si su mes sigue abierto.
create or replace function contab_borrar(p_id bigint)
returns void
language plpgsql
set search_path = public
as $$
declare
  pa  partidas%rowtype;
begin
  select * into pa from partidas where id = p_id;
  if not found then raise exception 'Esa partida no existe.'; end if;
  if pa.origen not in ('manual', 'planilla', 'gastos') then
    raise exception 'Las partidas automáticas de la tienda, de cierre y del Excel no se pueden borrar.';
  end if;
  if (select estado from periodos where periodo = pa.periodo) = 'cerrado' then raise exception 'PERIODO_CERRADO:%', pa.periodo; end if;
  delete from partidas where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Seguridad: solo el servidor (service_role) lee y escribe.
-- ---------------------------------------------------------------------
alter table cuentas enable row level security;
alter table periodos enable row level security;
alter table partidas enable row level security;
alter table partida_lineas enable row level security;
alter table supuestos enable row level security;
alter table empleados enable row level security;
alter table gastos_mensuales enable row level security;
alter table activos enable row level security;
revoke all on cuentas, periodos, partidas, partida_lineas, supuestos, empleados, gastos_mensuales, activos, libro_diario_v from anon, authenticated;
grant select, insert, update on cuentas, periodos, supuestos, empleados, gastos_mensuales, activos to service_role;
grant select, insert, update, delete on partidas, partida_lineas to service_role;
grant delete on empleados, gastos_mensuales to service_role;
grant select on libro_diario_v to service_role;
grant usage, select on sequence partidas_id_seq, partida_lineas_id_seq, empleados_id_seq, gastos_mensuales_id_seq, activos_id_seq to service_role;
revoke execute on function contab_registrar(jsonb), contab_auto(jsonb), contab_sincronizar(), contab_cerrar(text, jsonb), contab_reabrir(text), contab_borrar(bigint) from public;
grant execute on function contab_registrar(jsonb), contab_auto(jsonb), contab_sincronizar(), contab_cerrar(text, jsonb), contab_reabrir(text), contab_borrar(bigint) to service_role;

-- Primera sincronización con lo que ya pasó en la tienda.
select contab_sincronizar();
