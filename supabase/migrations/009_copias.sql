-- CLUB SUHAIL - 009: copias de seguridad y recuperación en un paso. Solo añade.
-- La copia es de todas las tablas del Club y se queda en «copias», donde no llega la app. Además, la caja se lleva una al día a su propio servidor.
begin;
create schema if not exists copias;
revoke all on schema copias from public;
-- Cada tabla se guarda en trozos de unas 250 filas. El trozo que no ha cambiado no se guarda otra vez: vale para todas las copias. Así caben muchas en el plan gratis y hacer una gasta poca memoria
create table if not exists copias.trozo (
  id bigint generated always as identity primary key,
  tabla text not null, parte int not null, filas int not null,
  huella text not null,                -- el md5 de los datos: dice si ha cambiado y si está entero
  datos text not null,                 -- las filas en JSON (la base lo guarda comprimido)
  unique (tabla, parte, huella)
);
create table if not exists copias.copia (
  id bigint generated always as identity primary key,
  hecha timestamptz not null default now(),
  motivo text not null,
  huella text not null,                -- para no guardar dos iguales
  filas jsonb not null,                -- cuántas hay de cada cosa
  datos bigint[] not null              -- los trozos que la forman
);
-- Quien se da de baja no vuelve aunque se recupere una copia de antes
create table if not exists copias.baja (cliente_id uuid primary key, fecha timestamptz not null default now());
create or replace function copias.trg_baja() returns trigger language plpgsql security definer set search_path = copias as $$
begin insert into copias.baja(cliente_id) values (new.id) on conflict do nothing; return null; end $$;
create or replace trigger z_baja_copias after update of baja on public.clientes for each row when (new.baja is not null and old.baja is null) execute function copias.trg_baja();

-- Las tablas del Club, en el orden en que se pueden volver a meter: primero las que no dependen de otras.
-- Van por su nombre porque en esta misma base están los pedidos de la web de la carnicería: ni se guardan ni, sobre todo, se tocan al recuperar. Una tabla nueva del Club se apunta aquí (tests/test_seguridad.py avisa si falta)
create or replace function copias.tablas() returns text[] language sql stable set search_path = public as $$
  select array_agg(t order by n) from unnest(array['negocios','reglas','staff','cajas','recompensas','clientes','ofertas','tarjetas','accesos','push_subs','mensajes','movimientos','tickets','canjes','auditoria',
    'cat_secciones','cat_grupos','cat_productos','cat_precios','cat_agotados','cat_versiones','comandas']) with ordinality x(t, n) where to_regclass('public.' || t) is not null;
$$;

-- Todas las filas, en trozos: las de la base o las de una copia traída de fuera. Es «stable» para mirarlas todas en el mismo instante: si alguien está comprando, sale la compra entera o no sale
create or replace function copias.foto(p_fuera json default null) returns table(tabla text, parte int, filas int, datos text) language plpgsql stable set search_path = public set timezone = 'UTC' as $$
declare t text; k text[]; num boolean;
begin
  if p_fuera is not null then
    return query select j.key, ((e.n - 1) / 250)::int, count(*)::int, json_agg(e.v order by e.n)::text from json_each(p_fuera) j cross join lateral json_array_elements(case when json_typeof(j.value) = 'array' then j.value else '[]' end) with ordinality e(v, n)
      where j.key = any(copias.tablas()) group by 1, 2;
    return; end if;
  foreach t in array copias.tablas() loop                                                                      -- seguidas si la clave es un número; si no, repartidas siempre igual en 64
    select array_agg(quote_ident(x.attname) order by u.n), (array_agg(x.atttypid = any('{int4,int8}'::regtype[]) order by u.n))[1] into k, num
      from pg_index i cross join unnest(i.indkey::int2[]) with ordinality u(a, n) join pg_attribute x on x.attrelid = i.indrelid and x.attnum = u.a where i.indisprimary and i.indrelid = format('public.%I', t)::regclass;
    return query execute format('select %L::text, (%s)::int, count(*)::int, json_agg(z order by %s)::text from public.%I z group by 2', t, case when num then k[1] || ' / 250' else 'hashtext(' || k[1] || '::text) & 63' end, array_to_string(k, ', '), t);
  end loop;
end $$;

-- Hacer una copia. Se guardan todas las de las últimas 24 horas y la última de cada día durante 30 días. Las demás se borran solas.
create or replace function copias.hacer(p_motivo text default 'cada hora', p_fuera json default null) returns bigint
language plpgsql security definer set search_path = public, copias as $$
declare d bigint[]; f jsonb; k copias.copia; nueva bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('copias', 0));
  with x as materialized (select *, md5(datos) huella from copias.foto(p_fuera)),
    n as (insert into copias.trozo(tabla, parte, filas, huella, datos) select tabla, parte, filas, huella, datos from x on conflict do nothing returning id, tabla, parte),
    y as (select x.tabla, x.parte, x.filas, coalesce(n.id, z.id) id from x left join n using (tabla, parte) left join copias.trozo z on z.tabla = x.tabla and z.parte = x.parte and z.huella = x.huella)
  select coalesce((select array_agg(id order by tabla, parte) from y), '{}'),
    (select jsonb_object_agg(t, coalesce((select sum(filas) from y where tabla = t), 0)) from unnest(copias.tablas()) t where p_fuera is null or t = any(array(select json_object_keys(p_fuera)))) into d, f;
  select * into k from copias.copia order by id desc limit 1;
  if found and k.datos = d then return k.id; end if;                                                           -- nada ha cambiado
  insert into copias.copia(motivo, huella, filas, datos) values (left(p_motivo, 60), md5(d::text), f, d) returning id into nueva;
  if p_motivo = 'antes de recuperar' then return nueva; end if;                                                -- ahora no se quita ninguna: puede ser la que se va a recuperar
  delete from copias.copia c where c.hecha < now() - interval '24 hours' and (c.hecha < now() - interval '30 days'
    or exists (select 1 from copias.copia s where s.id > c.id and (s.hecha at time zone 'Europe/Madrid')::date = (c.hecha at time zone 'Europe/Madrid')::date));
  -- nunca ocupan más de 120 MB: si hace falta se quitan las más antiguas, y siempre quedan tres. Cada trozo se le cuenta a la copia más nueva que lo lleva
  delete from copias.copia c using (select v.id, sum(coalesce(m.ocupa, 0)) over (order by v.id desc) ocupa, row_number() over (order by v.id desc) puesto from copias.copia v
      left join (select copia, sum(ocupa) ocupa from (select max(v.id) copia, max(pg_column_size(z.datos)) ocupa from copias.copia v cross join unnest(v.datos) u join copias.trozo z on z.id = u group by z.id) g group by 1) m on m.copia = v.id) s
    where c.id = s.id and s.ocupa > 120 * 1024 * 1024 and s.puesto > 3;
  delete from copias.trozo z where not exists (select 1 from copias.copia v cross join unnest(v.datos) u where u = z.id);
  return nueva;
end $$;

-- Recuperar. Antes de tocar nada hace otra copia, así que también se puede deshacer.
--   p_todo = false: vuelve a poner lo que falte. No toca nada de lo que hay ahora.
--   p_todo = true:  lo deja todo como estaba en esa copia. Lo de después desaparece.
create or replace function copias.recuperar(p_id bigint default null, p_todo boolean default false) returns jsonb
language plpgsql security definer set search_path = public, copias as $$
declare k copias.copia; antes copias.copia; orden text[] := copias.tablas(); lista text; z record; d jsonb; t text; c text; cols text; q text; n int; m int; r jsonb := '{}'; fila jsonb; ini timestamptz := clock_timestamp();
begin
  select string_agg(format('public.%I', x), ', ') into lista from unnest(orden) x;
  execute format('lock table %s in %s mode', lista, case when p_todo then 'access exclusive' else 'share row exclusive' end);       -- nadie escribe mientras tanto
  select * into k from copias.copia where p_id is null or id = p_id order by id desc limit 1;
  if not found then raise exception 'no hay ninguna copia'; end if;
  if exists (select 1 from unnest(k.datos) u left join copias.trozo x on x.id = u where x.id is null or md5(x.datos) <> x.huella) then raise exception 'esa copia está dañada: elige otra'; end if;
  n := copias.hacer('antes de recuperar'); select * into antes from copias.copia where id = n;
  foreach t in array orden loop execute format('alter table public.%I disable trigger user', t); end loop;
  if p_todo then execute 'truncate ' || lista || ', public.codigos_app'; end if;                               -- vaciar de golpe deja libre el sitio en el momento; con «delete» habría que contar con el doble
  foreach t in array orden loop
    n := 0;
    -- con «todo como estaba», los trabajadores y las cajas se quedan como están ahora (quien ya no trabaja no vuelve a entrar), y también las tablas que esa copia no llevaba
    for z in select x.datos from unnest(case when not p_todo then k.datos when t in ('staff', 'cajas') then antes.datos || k.datos when k.filas ? t then k.datos else antes.datos end) with ordinality u(id, puesto)
        join copias.trozo x on x.id = u.id where x.tabla = t order by u.puesto loop
      d := z.datos::jsonb;
      select string_agg(quote_ident(x.attname), ', ' order by x.attnum) into cols from pg_attribute x              -- si la tabla tiene columnas más nuevas que la copia, se quedan con su valor normal
        where x.attrelid = format('public.%I', t)::regclass and x.attnum > 0 and not x.attisdropped and x.attgenerated = '' and d->0 ? x.attname;
      q := format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict do nothing', t, cols, cols, t);
      begin execute q using d; get diagnostics m = row_count; n := n + m;
      exception when foreign_key_violation then                                                                -- alguna fila ya no encaja: una a una, y esa se salta
        for fila in select value from jsonb_array_elements(d) loop
          begin execute q using jsonb_build_array(fila); get diagnostics m = row_count; n := n + m; exception when foreign_key_violation then null; end; end loop;
      end;
    end loop;
    if p_todo and k.filas ? t and t in ('tickets', 'comandas') then                                            -- la copia de la caja solo lleva los últimos: los de antes de esos se quedan los que hay
      c := case t when 'tickets' then 'movimiento_id' else 'id' end;
      execute format('insert into public.%1$I overriding system value select y.* from copias.trozo x cross join lateral jsonb_populate_recordset(null::public.%1$I, x.datos::jsonb) y where x.id = any($1) and x.tabla = %1$L and y.%2$I < (select min(%2$I) from public.%1$I) on conflict do nothing', t, c) using antes.datos;
    end if;
    r := r || jsonb_build_object(t, n);
  end loop;
  -- los números del Kebab para el móvil también están en el kiosco, y allí no hay copia que valga: el que ya se ha dado, aunque fuera después, no vuelve a estar libre (quien lo recibiera se llevaría los puntos del anterior), y los cargados después se quedan
  if p_todo then
    insert into tarjetas(codigo, serie, movil, estado, asignada, bloqueada, motivo)
      select y.codigo, y.serie, true, case when y.asignada is null then y.estado else 'bloqueada' end, y.asignada, case when y.asignada is null then y.bloqueada else now() end, case when y.asignada is null then y.motivo else 'se dio después de la copia que se recuperó' end
      from copias.trozo x cross join lateral jsonb_populate_recordset(null::public.tarjetas, x.datos::jsonb) y where x.id = any(antes.datos) and x.tabla = 'tarjetas' and y.movil
    on conflict (codigo) do update set estado = excluded.estado, asignada = excluded.asignada, bloqueada = excluded.bloqueada, motivo = excluded.motivo where tarjetas.estado = 'disponible' and excluded.asignada is not null;
  else   -- «lo que falte» sirve también para arrepentirse de un «todo como estaba»: quien vuelve tiene que volver con su tarjeta, que se había quedado sin dueño
    update tarjetas t set cliente_id = y.cliente_id, estado = y.estado, asignada = y.asignada, bloqueada = y.bloqueada, motivo = y.motivo
      from copias.trozo x cross join lateral jsonb_populate_recordset(null::public.tarjetas, x.datos::jsonb) y join clientes c on c.id = y.cliente_id and c.baja is null
      where x.id = any(k.datos) and x.tabla = 'tarjetas' and t.codigo = y.codigo and t.cliente_id is null and (t.estado = 'disponible' or t.motivo = 'se dio después de la copia que se recuperó')
        and (y.estado <> 'activa' or not exists (select 1 from tarjetas o where o.cliente_id = c.id and o.estado = 'activa'));
  end if;
  -- las fotos subidas no van en la copia. Si una no está en este servidor se quita, y la caja la vuelve a mandar
  begin
    update ofertas o set foto_url = null, foto_hash = null where o.foto_url like '%/object/public/fotos/%' and not exists (select 1 from storage.objects s where s.bucket_id = 'fotos' and s.name = split_part(o.foto_url, '/object/public/fotos/', 2));
    update recompensas o set foto_url = null where o.foto_url like '%/object/public/fotos/%' and not exists (select 1 from storage.objects s where s.bucket_id = 'fotos' and s.name = split_part(o.foto_url, '/object/public/fotos/', 2));
  exception when others then raise warning 'fotos: %', sqlerrm; end;
  -- los números de compra, oferta… siguen después del último
  for z in select t.t, x.attname c, pg_get_serial_sequence(format('public.%I', t.t), x.attname) s from unnest(orden) t(t) join pg_attribute x on x.attrelid = format('public.%I', t.t)::regclass and x.attnum > 0 and not x.attisdropped and (x.attidentity <> '' or x.atthasdef) loop
    continue when z.s is null;
    execute format('select setval(%L, greatest(coalesce((select max(%I) from public.%I), 0), coalesce(pg_sequence_last_value(%L::regclass), 0), 1))', z.s, z.c, z.t, z.s);
  end loop;
  update clientes set cambio = clock_timestamp();                                                              -- la caja vuelve a recibir a todos
  foreach t in array orden loop execute format('alter table public.%I enable trigger user', t); end loop;
  -- a quien se dio de baja después de esa copia se le quita otra vez todo: su ficha, sus avisos, sus tickets y el nombre de sus pedidos
  for z in select c.id, b.fecha from clientes c join copias.baja b on b.cliente_id = c.id loop
    update clientes set baja = null where id = z.id; perform dar_de_baja(z.id); update clientes set baja = z.fecha where id = z.id; end loop;
  perform auditar('recuperar_copia', jsonb_build_object('copia', k.id, 'hecha', k.hecha, 'todo', p_todo));
  return jsonb_build_object('copia', k.id, 'hecha', k.hecha, 'vuelve', r, 'segundos', round(extract(epoch from clock_timestamp() - ini)::numeric, 1));
end $$;

-- Meter una copia guardada fuera (la que deja la caja en Descargas y en su servidor) para recuperarla, por ejemplo, en un servidor nuevo
create or replace function copias.meter(p_copia json) returns bigint language plpgsql security definer set search_path = public, copias as $$
declare d json := coalesce(p_copia->'club'->'datos', p_copia->'datos', p_copia); dia text := coalesce(p_copia->'club'->>'hecha', p_copia->>'hecha');
begin
  if json_typeof(d->'clientes') is distinct from 'array' or json_typeof(d->'movimientos') is distinct from 'array' or json_typeof(d->'tarjetas') is distinct from 'array' then raise exception 'eso no es una copia del Club'; end if;
  return copias.hacer('traída de fuera' || coalesce(', es del ' || to_char(dia::timestamptz at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), ''), d);
end $$;

-- ---------- Para Gestión (solo el encargado) y para la caja (con su clave) ----------
-- Con muchos años de compras tarda unos segundos: por eso llevan más tiempo que los 8 segundos normales de Supabase
create or replace function admin_copias() returns jsonb language plpgsql stable security definer set search_path = public, copias as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'hecha', hecha, 'motivo', motivo, 'socios', filas->'clientes', 'compras', filas->'movimientos', 'tickets', filas->'tickets') order by id desc) from copias.copia), '[]'::jsonb);
end $$;
create or replace function admin_copia_ahora() returns bigint language plpgsql security definer set search_path = public, copias set statement_timeout = '55s' as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  return copias.hacer('hecha a mano');
end $$;
create or replace function admin_recuperar(p_id bigint, p_todo boolean default false) returns jsonb language plpgsql security definer set search_path = public, copias set statement_timeout = '55s' as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  if p_id is null then raise exception 'elige una copia'; end if;
  return copias.recuperar(p_id, p_todo);
end $$;
create or replace function admin_meter_copia(p_copia json) returns bigint language plpgsql security definer set search_path = public, copias set statement_timeout = '55s' as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  return copias.meter(p_copia);
end $$;
-- La caja se lleva la copia del día y la guarda en su servidor, que es de otra empresa: aunque desapareciera este, está allí.
-- Va todo; de los tickets y los pedidos, los 6.000 últimos (los tickets de antes los tiene la caja en sus ventas). Se junta como texto y de una vez: montarla pieza a pieza gasta seis veces más memoria
create or replace function caja_copia(p_negocio text default 'supermercado') returns json language plpgsql security definer set search_path = public, copias set statement_timeout = '55s' as $$
declare k copias.copia; n bigint;
begin
  if rol_jwt() <> 'service_role' then raise exception 'sin permiso'; end if;
  n := copias.hacer('la de la caja'); select * into k from copias.copia where id = n;
  return (with t as (select * from jsonb_object_keys(k.filas) with ordinality z(t, o)),
      x as (select t.t, t.o, z.parte, z.datos, sum(z.filas) over w - z.filas detras, row_number() over w puesto from t join copias.trozo z on z.tabla = t.t where z.id = any(k.datos) window w as (partition by t.t order by z.parte desc))
    select string_agg(s, '' order by o, p)::json from (select 0 o, 0 p, '{"hecha":' || to_json(k.hecha) || ',"filas":' || k.filas || ',"datos":{' s
      union all select o, 0, case when o > 1 then ',' else '' end || '"' || t || '":[' from t
      union all select o, parte + 1, substr(datos, 2, length(datos) - 2) || case when puesto > 1 then ',' else '' end from x where t not in ('tickets', 'comandas') or detras < 6000
      union all select o, 2000000000, ']' from t union all select 1000000, 0, '}}') z);
end $$;

revoke execute on all functions in schema copias from public, anon, authenticated;
revoke execute on function admin_copias(), admin_copia_ahora(), admin_recuperar(bigint,boolean), admin_meter_copia(json), caja_copia(text) from public, anon;
revoke execute on function caja_copia(text) from authenticated;
grant execute on function admin_copias(), admin_copia_ahora(), admin_recuperar(bigint,boolean), admin_meter_copia(json) to authenticated;
grant execute on function admin_copias(), admin_copia_ahora(), admin_recuperar(bigint,boolean), admin_meter_copia(json), caja_copia(text) to service_role;
commit;
