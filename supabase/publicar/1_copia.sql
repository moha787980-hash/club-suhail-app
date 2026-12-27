-- PASO 1. Copia de todo lo del Club antes de tocar nada: datos y funciones. Queda en la misma base, en «copia_club», donde no llega la app.
-- Si ya existe una copia, se para: así nunca se pisa la buena.
begin;
create schema copia_club;
revoke all on schema copia_club from public;
do $$ declare t text; begin
  foreach t in array array['negocios','staff','reglas','clientes','tarjetas','movimientos','recompensas','canjes','ofertas','mensajes','cajas','auditoria','accesos','push_subs'] loop
    if to_regclass('public.' || t) is not null then execute format('create table copia_club.%I as table public.%I', t, t); end if;
  end loop; end $$;
-- Lo de la web de la carnicería, que vive en la misma base, no se copia porque no se toca. Solo se apunta cómo está, para comprobar después que sigue igual
create table copia_club.vecina as
  select p.oid::regprocedure::text firma, md5(p.prosrc) texto, has_function_privilege('anon', p.oid, 'execute') sin_cuenta, has_function_privilege('authenticated', p.oid, 'execute') con_cuenta
  from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname ~ '^(web_|admin_pedido)' or exists (select 1 from pg_trigger t where t.tgfoid = p.oid and t.tgrelid = to_regclass('public.pedidos')));
create table copia_club.funciones as
  select p.oid::regprocedure::text firma, pg_get_functiondef(p.oid) def, p.proacl::text[] permisos, pg_get_userbyid(p.proowner) duenyo
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.oid::regprocedure::text not in (select firma from copia_club.vecina)
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');
commit;
select (select count(*) from copia_club.clientes) clientes, (select coalesce(sum(puntos),0) from copia_club.clientes) puntos, (select count(*) from copia_club.tarjetas) tarjetas,
       (select count(*) from copia_club.movimientos) movimientos, (select count(*) from copia_club.canjes) canjes, (select count(*) from copia_club.funciones) funciones;
