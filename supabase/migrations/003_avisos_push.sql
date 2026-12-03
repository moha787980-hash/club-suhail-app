-- Avisos en el móvil (notificaciones push). Solo se guardan los móviles que lo activan.
create table push_subs (
  endpoint   text primary key,
  cliente_id uuid not null references clientes(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  creado     timestamptz not null default now()
);
alter table push_subs enable row level security;
create policy cli_push on push_subs for select using (es_staff('admin') or cliente_id = mi_cliente());
grant select on push_subs to authenticated;
grant all on push_subs to service_role;

create or replace function app_push_guardar(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  c := mi_cliente();
  if c is null then raise exception 'vincula primero tu tarjeta'; end if;
  if p_endpoint !~ '^https://' then raise exception 'suscripción no válida'; end if;
  insert into push_subs(endpoint, cliente_id, p256dh, auth) values (p_endpoint, c, p_p256dh, p_auth)
  on conflict (endpoint) do update set cliente_id = excluded.cliente_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create or replace function app_push_borrar(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and cliente_id = mi_cliente();
$$;
create or replace function app_push_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from push_subs s where s.cliente_id = mi_cliente());
$$;
grant execute on function app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo() to authenticated;
grant execute on function app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo() to service_role;

-- A quién se le manda cada mensaje: respeta el permiso de ofertas (RGPD)
create or replace function destinatarios_push(p_mensaje bigint) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth from push_subs s join clientes c on c.id = s.cliente_id
  join mensajes m on m.id = p_mensaje
  where c.baja is null and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
        or (m.segmento in ('normal','restaurante','premium') and c.tipo = m.segmento));
$$;
revoke execute on function destinatarios_push(bigint) from public, anon, authenticated;
grant execute on function destinatarios_push(bigint) to service_role;
alter table mensajes add column if not exists enviados int not null default 0;
