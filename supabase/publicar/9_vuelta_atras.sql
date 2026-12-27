-- SOLO SI ALGO FALLA EN LA BASE. Vuelven las funciones de antes, tal como estaban en la copia. No se borra ningún cliente, compra, punto, ticket ni pedido.
-- Si lo que falla es solo la web, no hace falta: la web de antes funciona con la base nueva. Basta con deshacer el cambio en main.
-- Las copias de cada hora (009 y 010) se siguen haciendo. Para volver a publicar otro día: 8_borrar_copia.sql y otra vez desde el paso 1.
begin;
set local check_function_bodies = off;
do $$ declare t text; begin                                             -- las tareas de cada noche, que usan funciones nuevas
  foreach t in array array['club-suhail-diaria', 'club-suhail-tickets'] loop begin execute format('select cron.unschedule(%L)', t); exception when others then null; end; end loop; end $$;
-- lo que la app de antes no entiende: ni se mandan pedidos ni se dan tarjetas en el móvil (el enlace del kiosco para pedirla tampoco: saldría un botón sin nombre), las ofertas quitadas de la app no salen, y los avisos a una sola persona no los ven los demás.
-- Queda como nace, así que al publicar otro día hay que volver a elegir en Gestión, Tarjetas, de dónde sale la del Kebab. Los números ya cargados y los ya dados se quedan
update negocios n set pedidos = m.modo, tarjeta_movil = false, enlaces = n.enlaces - 'tarjeta' from (select id, case id when 'kebab' then 'kiosco' else 'no' end modo from negocios) m
  where m.id = n.id and (n.pedidos <> m.modo or n.tarjeta_movil or n.enlaces ? 'tarjeta');
update ofertas set activa = false where activa and (oculta or cliente_id is not null);
delete from mensajes where cliente_id is not null;
-- los premios pedidos y aún sin entregar no habían quitado puntos: se anulan para que nadie se los lleve gratis
update canjes set estado = 'anulado' where estado = 'pendiente' and not cobrado;
do $$ declare f record; r text; quien text; nuevas text[]; begin
  -- se quitan las que se pusieron al publicar, con sus avisos entre tablas. Se quedan las tres que borran los datos de quien se da de baja
  if to_regclass('copia_club.nuevas') is not null then execute 'select array_agg(firma) from copia_club.nuevas' into nuevas; end if;
  nuevas := array(select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(web_|admin_pedido)' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    and (nuevas is null or p.oid::regprocedure::text = any(nuevas)) and p.oid::regprocedure::text not in (select firma from copia_club.funciones union select firma from copia_club.vecina)
    and p.oid::regprocedure::text not in ('dar_de_baja(uuid)', 'trg_baja_tickets()', 'trg_baja_comandas()'));
  for f in select t.tgname, t.tgrelid::regclass tabla from pg_trigger t where not t.tgisinternal and t.tgfoid::regprocedure::text = any(nuevas) loop execute format('drop trigger %I on %s', f.tgname, f.tabla); end loop;
  foreach r in array nuevas loop execute 'drop function ' || r; end loop;
  for f in select * from copia_club.funciones loop
    begin execute f.def; exception when others then execute 'drop function ' || f.firma; execute f.def; end;
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.firma);
    if f.permisos is null then execute format('grant execute on function %s to public', f.firma);
    else foreach r in array f.permisos loop quien := split_part(r, '=', 1); if r like '%=%X%' then execute format('grant execute on function %s to %s', f.firma, case when quien = '' then 'public' else quien end); end if; end loop; end if;
  end loop; end $$;
commit;
select 'funciones de antes puestas' que, count(*) from copia_club.funciones;
