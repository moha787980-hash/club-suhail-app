-- SOLO SI ALGO FALLA EN LA BASE. Vuelven las funciones de antes, tal como estaban en la copia. No se borra ningún cliente, compra ni punto nuevo.
-- Si lo que falla es solo la web, no hace falta: la web de antes funciona con la base nueva. Basta con deshacer el cambio en main.
begin;
drop trigger if exists a_cumple on clientes;
-- lo de la 008 (los socios en la caja y los tickets). Los tickets guardados se quedan; las copias de la 009 siguen funcionando
do $$ declare t text; begin
  foreach t in array array['clientes', 'tarjetas', 'accesos'] loop execute format('drop trigger if exists z_cambio on %I', t); end loop;
  drop trigger if exists z_baja_tickets on clientes;
  begin execute $c$select cron.unschedule('club-suhail-tickets')$c$; exception when others then null; end;   -- la 010, si está puesta
end $$;
-- lo de la 011: la carta y los pedidos guardados se quedan en sus tablas, sin usarse. Se quitan los avisos entre tablas que dependen de funciones nuevas
do $$ declare f record; begin
  for f in select t.tgname, t.tgrelid::regclass tabla from pg_trigger t join pg_proc p on p.oid = t.tgfoid join pg_class c on c.oid = t.tgrelid
      where not t.tgisinternal and p.pronamespace = 'public'::regnamespace and c.relnamespace = 'public'::regnamespace and p.proname !~ '^(web_|admin_pedido)' and p.oid::regprocedure::text not in (select firma from copia_club.funciones) loop
    execute format('drop trigger if exists %I on %s', f.tgname, f.tabla); end loop;
end $$;
-- los premios pedidos y aún sin entregar no habían quitado puntos: se anulan para que nadie se los lleve gratis
update canjes set estado = 'anulado' where estado = 'pendiente' and not cobrado;
do $$ declare f record; r text; quien text; begin
  for f in select p.oid::regprocedure::text firma from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(web_|admin_pedido)'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') and p.oid::regprocedure::text not in (select firma from copia_club.funciones) loop
    execute 'drop function ' || f.firma; end loop;
  for f in select * from copia_club.funciones loop
    begin execute f.def; exception when others then execute 'drop function ' || f.firma; execute f.def; end;
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.permisos is null then execute format('grant execute on function %s to public', f.firma);
    else foreach r in array f.permisos loop quien := split_part(r, '=', 1); if r like '%=%X%' then execute format('grant execute on function %s to %s', f.firma, case when quien = '' then 'public' else quien end); end if; end loop; end if;
  end loop; end $$;
commit;
select 'funciones de antes puestas' que, count(*) from copia_club.funciones;
