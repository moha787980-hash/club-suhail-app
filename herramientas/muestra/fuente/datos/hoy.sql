-- Pone al día los datos de la muestra. Lo ejecuta el navegador al abrirla y otra vez en «Empezar de cero».
-- La base se hizo el día del montaje: si se abre otro día, todo se mueve por semanas enteras (así los sábados siguen siendo sábados),
-- se quita lo que aún no ha pasado y se añade lo de hoy, contado desde la hora que sea.
do $$
declare
  neg text; dias int; x record; cod text; f timestamptz; l jsonb; tot int; c clientes; hoy_empieza timestamptz := hoy()::timestamp at time zone 'Europe/Madrid';
begin
  select m.negocio, (hoy() - m.dia) / 7 * 7 into neg, dias from muestra.montada m;
  set local session_replication_role = replica;                                      -- sin disparadores: solo se cambian las fechas
  if dias > 0 then
    for x in select t.oid::regclass::text tabla, string_agg(format('%1$I = %1$I + %2$s', a.attname, case when a.atttypid = 'date'::regtype then dias::text else quote_literal(dias || ' days') || '::interval' end), ', ') cambios
             from pg_class t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.atttypid in ('date'::regtype, 'timestamptz'::regtype)
             where t.relkind = 'r' and t.relnamespace = 'public'::regnamespace group by t.oid loop
      execute format('update %s set %s', x.tabla, x.cambios); end loop;
  end if;
  delete from tickets where creado >= hoy_empieza; delete from movimientos where fecha >= hoy_empieza;
  update clientes z set puntos = coalesce((select sum(m.puntos) from movimientos m where m.cliente_id = z.id), 0), ultima_compra = (select max(m.fecha) from movimientos m where m.cliente_id = z.id and m.tipo = 'compra');
  set local session_replication_role = origin;

  if neg = 'kebab' then
    -- a la base del Kebab solo llega quien se hace la tarjeta: tres, hoy
    set local session_replication_role = replica;
    for x in select id, now() - make_interval(mins => (array[23, 96, 171])[n::int]) f from (select id, row_number() over (order by telefono) n from clientes) z where n <= 3 loop
      update clientes set alta = x.f, consent_fecha = x.f, ofertas_fecha = x.f where id = x.id; update tarjetas set asignada = x.f where cliente_id = x.id; update accesos set creado = x.f where cliente_id = x.id;
    end loop;
    set local session_replication_role = origin;
  else
    -- cuatro compras de hoy en la caja, con su ticket
    perform set_config('request.jwt.claim.role', 'service_role', true);
    for x in select * from (values (1, 214), (4, 143), (6, 82), (2, 31)) v(cual, hace) loop
      select z.* into c from clientes z order by z.telefono offset x.cual limit 1; f := now() - make_interval(mins => x.hace); cod := 'super-caja-1:9' || x.cual;
      l := muestra.compra_super(); tot := (select sum((z->>'i')::int) from jsonb_array_elements(l) z);
      perform caja_compra((select codigo from tarjetas where cliente_id = c.id and estado = 'activa'), tot, cod, 0, neg);
      perform caja_ticket(cod, jsonb_build_object('n', '9' || x.cual, 'l', l, 'total', tot, 'pago', 'efectivo'), neg);
      set local session_replication_role = replica;
      update tickets set creado = f where movimiento_id = (select id from movimientos where ticket = cod); update movimientos set fecha = f where ticket = cod; update clientes set ultima_compra = f where id = c.id;
      set local session_replication_role = origin;
    end loop;
  end if;
  update cat_versiones set vendidos_dia = null; perform cat_mira_vendidos(neg);
  delete from auditoria;                                                              -- el historial empieza limpio
end $$;
