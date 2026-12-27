-- La web de la carnicería vive en la misma base y se puso después de la 004. No es del Club: ninguna migración, copia ni vuelta atrás la puede tocar. Aquí, lo justo para comprobarlo
create table public.pedidos(id bigint generated always as identity primary key, nombre text not null, telefono text, creado timestamptz not null default now());
alter table public.pedidos enable row level security; revoke all on public.pedidos from anon, authenticated;
create function public.tg_pedidos() returns trigger language plpgsql as $$ begin new.nombre := trim(new.nombre); return new; end $$;
create trigger pedidos_nombre before insert or update on public.pedidos for each row execute function public.tg_pedidos();
create function public.web_pedido(p_nombre text) returns bigint language sql security definer set search_path = '' as $$ insert into public.pedidos(nombre) values (p_nombre) returning id $$;
create function public.admin_pedidos() returns setof public.pedidos language sql stable security definer set search_path = '' as $$ select * from public.pedidos where false $$;
revoke execute on function public.web_pedido(text), public.admin_pedidos() from public, anon, authenticated; grant execute on function public.web_pedido(text) to anon, authenticated; grant execute on function public.admin_pedidos() to authenticated;
insert into public.pedidos(nombre) values ('Pedido de la carnicería');
