-- Pone al día los datos de la muestra. Lo ejecuta el navegador al abrirla y otra vez en «Empezar de cero».
-- La base se hizo el día del montaje: si se abre otro día, todo se mueve por semanas enteras (así los sábados siguen siendo sábados),
-- se quita lo que aún no ha pasado y se añade lo de hoy, contado desde la hora que sea.
do $$
declare
  neg text; dias int; x record; k bigint; cod text; f timestamptz; l jsonb; tot int; c clientes; hoy_empieza timestamptz := hoy()::timestamp at time zone 'Europe/Madrid';
  tienda constant text := '00000000-0000-4000-8000-000000000002';
begin
  select m.negocio, (hoy() - m.dia) / 7 * 7 into neg, dias from muestra.montada m;
  set local session_replication_role = replica;                                      -- sin disparadores: solo se cambian las fechas
  if dias > 0 then
    -- «dia» se lleva lejos y se trae después: el número de pedido no se puede repetir en un mismo día, ni un momento
    for x in select t.oid::regclass::text tabla, bool_or(a.attname = 'dia') con_dia, string_agg(format('%1$I = %1$I + %2$s', a.attname, case when a.attname = 'dia' then (dias + 100000)::text when a.atttypid = 'date'::regtype then dias::text else quote_literal(dias || ' days') || '::interval' end), ', ') cambios
             from pg_class t join pg_attribute a on a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.atttypid in ('date'::regtype, 'timestamptz'::regtype)
             where t.relkind = 'r' and t.relnamespace = 'public'::regnamespace group by t.oid loop
      execute format('update %s set %s', x.tabla, x.cambios); if x.con_dia then execute format('update %s set dia = dia - 100000', x.tabla); end if; end loop;
    update comandas set pasos = (select jsonb_object_agg(key, (value #>> '{}')::timestamptz + make_interval(days => dias)) from jsonb_each(pasos)) where pasos <> '{}';
  end if;
  delete from comandas where creado >= hoy_empieza; delete from tickets where creado >= hoy_empieza; delete from movimientos where fecha >= hoy_empieza;
  update clientes z set puntos = coalesce((select sum(m.puntos) from movimientos m where m.cliente_id = z.id), 0), ultima_compra = (select max(m.fecha) from movimientos m where m.cliente_id = z.id and m.tipo = 'compra');
  set local session_replication_role = origin;

  if neg = 'kebab' then
    -- lo de hoy, con las funciones de verdad: tres ya recogidos, uno listo y uno haciéndose. Después, cada uno a su hora
    for x in select * from (values (1, 205, 21, array['menu-kebab', 'patatas-fritas']), (4, 128, 19, array['kebab-ternera']), (6, 71, 18, array['hamburguesa-ternera', 'lata']),
                                   (2, 16, 0, array['kebab-pollo', 'alitas-5']), (5, 5, 0, array['menu-plato'])) v(cual, hace, tarda, que) order by hace desc loop
      select z.* into c from clientes z order by z.telefono offset x.cual limit 1; f := now() - make_interval(mins => x.hace);
      perform set_config('request.jwt.claim.sub', (select user_id::text from accesos where cliente_id = c.id), true);
      l := app_comanda('kebab', (select jsonb_agg(muestra.elige(r, false)) from unnest(x.que) r), gen_random_uuid());
      if l ? 'error' then raise exception 'pedido de muestra: %', l->>'error'; end if; k := (l->>'id')::bigint;
      perform set_config('request.jwt.claim.sub', tienda, true); perform caja_comanda(k, 'cobrar', 12);
      if x.cual <> 5 then perform caja_comanda(k, 'listo'); end if; if x.tarda > 0 then perform caja_comanda(k, 'entregar'); end if;
      set local session_replication_role = replica;
      update comandas set creado = f, cobrado = f + interval '2 minutes', lista_para = f + interval '14 minutes', dia = (f at time zone 'Europe/Madrid')::date,
        numero = 1 + coalesce((select max(z.numero) from comandas z where z.negocio = neg and z.dia = (f at time zone 'Europe/Madrid')::date and z.id <> k), 0),
        pasos = jsonb_strip_nulls(jsonb_build_object('recibido', f, 'preparando', f + interval '2 minutes', 'listo', case when estado <> 'preparando' then f + interval '13 minutes' end, 'entregado', case when estado = 'entregado' then f + make_interval(mins => x.tarda) end)),
        cambio = f + case estado when 'preparando' then interval '2 minutes' when 'listo' then interval '13 minutes' else make_interval(mins => x.tarda) end where id = k returning codigo into cod;
      update tickets set creado = f + interval '2 minutes' where movimiento_id = (select id from movimientos where ticket = 'app:' || cod);
      update movimientos set fecha = f + interval '2 minutes' where ticket = 'app:' || cod;
      update clientes set ultima_compra = f + interval '2 minutes' where id = c.id;
      set local session_replication_role = origin;
    end loop;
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
