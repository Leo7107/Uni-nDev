-- 08 · Estado del pedido (seguimiento de la entrega).
-- Recoger en tienda:   recibido → preparando → listo → entregado
-- Entrega a domicilio: recibido → preparando → enviado → entregado
-- Se puede correr más de una vez.

alter table facturas add column if not exists envio text not null default 'recibido';
alter table facturas add column if not exists envio_historial jsonb not null default '[]'::jsonb;

do $$ begin
  alter table facturas add constraint facturas_envio_chk check (envio in ('recibido', 'preparando', 'enviado', 'listo', 'entregado'));
exception when duplicate_object then null; end $$;

comment on column facturas.envio is 'Estado de la entrega: recibido, preparando, enviado (domicilio), listo (recoger en tienda) o entregado.';
comment on column facturas.envio_historial is 'Cambios de estado: [{"estado": "...", "fecha": "..."}].';

-- Cambia el estado y guarda la fecha del cambio en el historial.
create or replace function pedido_estado(p_id bigint, p_estado text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare f facturas%rowtype;
begin
  select * into f from facturas where id = p_id for update;
  if not found then raise exception 'Esa factura no existe.'; end if;
  if f.estado = 'anulada' then raise exception 'La factura está anulada; su pedido ya no se entrega.'; end if;
  if p_estado not in ('recibido', 'preparando', 'enviado', 'listo', 'entregado') then raise exception 'Estado de pedido inválido.'; end if;
  if (f.entrega = 'tienda' and p_estado = 'enviado') or (f.entrega = 'domicilio' and p_estado = 'listo') then
    raise exception 'Ese estado no corresponde a la forma de entrega del pedido.';
  end if;
  if f.envio = p_estado then return jsonb_build_object('id', f.id, 'envio', f.envio, 'envio_historial', f.envio_historial); end if;
  update facturas set envio = p_estado,
    envio_historial = envio_historial || jsonb_build_array(jsonb_build_object('estado', p_estado, 'fecha', now()))
  where id = p_id returning * into f;
  return jsonb_build_object('id', f.id, 'envio', f.envio, 'envio_historial', f.envio_historial);
end $$;

revoke execute on function pedido_estado(bigint, text) from public, anon, authenticated;
grant execute on function pedido_estado(bigint, text) to service_role;

select 'Estado del pedido listo' as resultado;
