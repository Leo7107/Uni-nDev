-- =====================================================================
-- UniónDev · cuentas de cliente, login único y seguridad del panel
-- Ejecutar en Supabase → SQL Editor después de 06-contabilidad.sql. Se puede correr más de una vez.
--
--   perfiles        datos de cada cuenta (nombre, teléfono, DUI, rol cliente/admin, método de pago preferido)
--   direcciones     direcciones de entrega guardadas por el cliente
--   deseos          lista de deseos (productos guardados)
--   intentos_login  bloqueo temporal tras varios intentos fallidos de contraseña
--   bitacora        quién hizo qué en el panel y cuándo (control interno)
--   facturas        se agrega usuario_id para ligar cada compra a la cuenta del cliente
--
-- Las cuentas viven en Supabase Auth; aquí solo se guardan sus datos. Nunca se guardan números de tarjeta:
-- del método de pago preferido solo queda el tipo y, si es tarjeta, la marca y los últimos 4 dígitos.
-- =====================================================================

create table if not exists perfiles (
  id              uuid primary key,                 -- el mismo id del usuario en Supabase Auth
  correo          text not null unique,
  nombre          text not null default '',
  telefono        text not null default '',
  dui             text not null default '',
  rol             text not null default 'cliente' check (rol in ('cliente', 'admin')),
  pago_preferido  jsonb not null default '{}'::jsonb,   -- { tipo, marca?, ult4? } — nunca el número completo
  creado          timestamptz not null default now(),
  actualizado     timestamptz not null default now()
);
comment on table perfiles is 'Datos de las cuentas de la tienda. rol = admin da acceso al panel.';

create table if not exists direcciones (
  id              bigint generated always as identity primary key,
  usuario         uuid not null references perfiles (id) on delete cascade,
  alias           text not null default 'Casa',
  municipio       text not null,
  direccion       text not null,
  referencia      text not null default '',
  predeterminada  boolean not null default false,
  creada          timestamptz not null default now()
);
create index if not exists direcciones_usuario_idx on direcciones (usuario);

create table if not exists deseos (
  usuario  uuid not null references perfiles (id) on delete cascade,
  cod      text not null references productos (cod) on delete cascade,
  creado   timestamptz not null default now(),
  primary key (usuario, cod)
);

create table if not exists intentos_login (
  correo           text primary key,
  fallidos         integer not null default 0,
  bloqueado_hasta  timestamptz,
  ultimo           timestamptz not null default now()
);

create table if not exists bitacora (
  id       bigint generated always as identity primary key,
  fecha    timestamptz not null default now(),
  usuario  text not null,                 -- correo de quien hizo la acción
  accion   text not null,
  detalle  text not null default '',
  ip       text not null default ''
);
create index if not exists bitacora_fecha_idx on bitacora (fecha desc);
comment on table bitacora is 'Registro de acciones del panel de administración y de inicios de sesión.';

alter table facturas add column if not exists usuario_id uuid;
create index if not exists facturas_usuario_idx on facturas (usuario_id);
create index if not exists facturas_correo_idx on facturas (lower(cliente_correo));

-- ---------------------------------------------------------------------
-- Intentos de inicio de sesión: 5 fallidos seguidos bloquean el correo 15 minutos.
-- ---------------------------------------------------------------------
create or replace function login_bloqueado(p_correo text)
returns integer   -- segundos que faltan para desbloquear (0 = puede intentar)
language sql
stable
set search_path = public
as $$
  select coalesce((select greatest(0, ceil(extract(epoch from (bloqueado_hasta - now()))))::integer
                   from intentos_login where correo = lower(p_correo)), 0);
$$;

create or replace function login_resultado(p_correo text, p_ok boolean)
returns integer   -- intentos que le quedan antes del bloqueo
language plpgsql
set search_path = public
as $$
declare
  n integer;
begin
  if p_ok then
    delete from intentos_login where correo = lower(p_correo);
    return 5;
  end if;
  insert into intentos_login (correo, fallidos, ultimo) values (lower(p_correo), 1, now())
  on conflict (correo) do update
    set fallidos = case when intentos_login.ultimo < now() - interval '30 minutes' then 1 else intentos_login.fallidos + 1 end,
        ultimo = now()
  returning fallidos into n;
  if n >= 5 then
    update intentos_login set bloqueado_hasta = now() + interval '15 minutes', fallidos = 0 where correo = lower(p_correo);
    return 0;
  end if;
  return 5 - n;
end;
$$;

-- ---------------------------------------------------------------------
-- Seguridad: solo el servidor (service_role) lee y escribe.
-- ---------------------------------------------------------------------
alter table perfiles enable row level security;
alter table direcciones enable row level security;
alter table deseos enable row level security;
alter table intentos_login enable row level security;
alter table bitacora enable row level security;
revoke all on perfiles, direcciones, deseos, intentos_login, bitacora from anon, authenticated;
grant select, insert, update, delete on perfiles, direcciones, deseos, intentos_login to service_role;
grant select, insert on bitacora to service_role;
grant usage, select on sequence direcciones_id_seq, bitacora_id_seq to service_role;
revoke execute on function login_bloqueado(text), login_resultado(text, boolean) from public;
grant execute on function login_bloqueado(text), login_resultado(text, boolean) to service_role;
