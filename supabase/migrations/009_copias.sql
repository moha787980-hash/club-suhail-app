-- CLUB SUHAIL - 009: copias de seguridad y recuperación en un paso. Solo añade.
-- La copia es de TODAS las tablas del Club y se queda en «copias», donde no llega la app. Además, la caja se lleva una al día a su propio servidor.
begin;
create schema if not exists copias;
revoke all on schema copias from public;
create table if not exists copias.copia (
  id bigint generated always as identity primary key,
  hecha timestamptz not null default now(),
  motivo text not null,
  huella text not null,                -- para no guardar dos iguales
  filas jsonb not null,                -- cuántas hay de cada cosa
  datos text not null                  -- las tablas en JSON (la base lo guarda comprimido)
);
-- El detalle de los tickets es lo que más ocupa y nunca cambia: se guarda una sola vez, aparte, y vale para todas las copias
create table if not exists copias.ticket (movimiento_id bigint primary key, cliente_id uuid not null, articulos int not null, detalle jsonb not null, creado timestamptz not null);
create index if not exists ticket_cliente on copias.ticket(cliente_id);
-- Quien se da de baja no vuelve aunque se recupere una copia de antes
create table if not exists copias.baja (cliente_id uuid primary key, fecha timestamptz not null default now());
create or replace function copias.trg_baja() returns trigger language plpgsql security definer set search_path = copias as $$
begin insert into copias.baja(cliente_id) values (new.id) on conflict do nothing; delete from copias.ticket where cliente_id = new.id; return null; end $$;
create or replace trigger z_baja_copias after update of baja on public.clientes for each row when (new.baja is not null and old.baja is null) execute function copias.trg_baja();

-- Las tablas, en el orden en que se pueden volver a meter: primero las que no dependen de otras. Las nuevas entran solas.
create or replace function copias.tablas() returns text[] language plpgsql stable set search_path = public as $$
declare todas text[]; hechas text[] := '{}'; t text; alguna boolean;
begin
  select array_agg(c.relname::text order by c.relname) into todas from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    and c.relname not in ('tickets', 'intentos_vincular', 'codigos_app') and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e'); -- las dos últimas duran minutos
  loop alguna := false;
    foreach t in array todas loop
      continue when t = any(hechas) or exists (select 1 from pg_constraint k join pg_class r on r.oid = k.confrelid where k.contype = 'f' and k.conrelid = format('public.%I', t)::regclass
        and r.relname <> t and r.relname::text = any(todas) and r.relname::text <> all(hechas));
      hechas := hechas || t; alguna := true;
    end loop;
    exit when not alguna;
  end loop;
  return hechas || array(select x from unnest(todas) x where x <> all(hechas));
end $$;

-- Hacer una copia. Se guardan todas las de las últimas 24 horas y la última de cada día durante 30 días. Las demás se borran solas.
create or replace function copias.hacer(p_motivo text default 'cada hora') returns bigint
language plpgsql security definer set search_path = public, copias as $$
declare t text; d jsonb := '{}'; f jsonb := '{}'; x jsonb; n int; h text; k copias.copia; nueva bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('copias', 0));
  insert into copias.ticket select z.movimiento_id, z.cliente_id, z.articulos, z.detalle, z.creado from public.tickets z where not exists (select 1 from copias.ticket c where c.movimiento_id = z.movimiento_id);
  delete from copias.ticket where creado < now() - interval '24 months';
  foreach t in array copias.tablas() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(z)), ''[]''), count(*) from public.%I z', t) into x, n;
    d := d || jsonb_build_object(t, x); f := f || jsonb_build_object(t, n);
  end loop;
  h := md5(d::text);
  select * into k from copias.copia order by id desc limit 1;
  if found and k.huella = h then return k.id; end if;                                                          -- nada ha cambiado
  f := f || jsonb_build_object('tickets', (select count(*) from public.tickets));
  insert into copias.copia(motivo, huella, filas, datos) values (left(p_motivo, 60), h, f, d::text) returning id into nueva;
  delete from copias.copia c where c.hecha < now() - interval '24 hours' and (c.hecha < now() - interval '30 days'
    or exists (select 1 from copias.copia s where s.id > c.id and (s.hecha at time zone 'Europe/Madrid')::date = (c.hecha at time zone 'Europe/Madrid')::date));
  -- nunca ocupan más de 120 MB: si hace falta se quitan las más antiguas, y siempre quedan tres
  delete from copias.copia c using (select id, sum(pg_column_size(datos)) over (order by id desc) ocupa, row_number() over (order by id desc) puesto from copias.copia) s
    where c.id = s.id and s.ocupa > 120 * 1024 * 1024 and s.puesto > 3;
  return nueva;
end $$;

-- Recuperar. Antes de tocar nada hace otra copia, así que también se puede deshacer.
--   p_todo = false: vuelve a poner lo que falte. No toca nada de lo que hay ahora.
--   p_todo = true:  lo deja todo como estaba en esa copia. Lo de después desaparece.
create or replace function copias.recuperar(p_id bigint default null, p_todo boolean default false) returns jsonb
language plpgsql security definer set search_path = public, copias as $$
declare k copias.copia; d jsonb; t text; cols text; q text; n int; r jsonb := '{}'; fila jsonb; orden text[]; a record; b record; yo jsonb; ini timestamptz := clock_timestamp();
begin
  select to_jsonb(z) into yo from staff z where z.user_id = auth.uid() and z.activo;
  select * into k from copias.copia where p_id is null or id = p_id order by id desc limit 1;
  if not found then raise exception 'no hay ninguna copia'; end if;
  perform copias.hacer('antes de recuperar');
  d := k.datos::jsonb; orden := copias.tablas();
  foreach t in array orden || 'tickets'::text loop execute format('alter table public.%I disable trigger user', t); end loop;     -- nadie escribe mientras tanto
  if p_todo then for i in reverse array_length(orden, 1)..1 loop
    if d ? orden[i] then execute format('delete from public.%I', orden[i]); end if; end loop; end if;
  foreach t in array orden loop
    continue when not d ? t or jsonb_array_length(d->t) = 0;
    select string_agg(quote_ident(x.attname), ', ' order by x.attnum) into cols from pg_attribute x                -- si la tabla tiene columnas más nuevas que la copia, se quedan con su valor normal
      where x.attrelid = format('public.%I', t)::regclass and x.attnum > 0 and not x.attisdropped and x.attgenerated = '' and d->t->0 ? x.attname;
    q := format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict do nothing', t, cols, cols, t);
    begin execute q using d->t; get diagnostics n = row_count;
    exception when foreign_key_violation then n := 0;                                                          -- alguna fila ya no encaja: una a una, y esa se salta
      for fila in select value from jsonb_array_elements(d->t) loop
        begin execute q using jsonb_build_array(fila); n := n + 1; exception when foreign_key_violation then null; end; end loop;
    end;
    r := r || jsonb_build_object(t, n);
  end loop;
  insert into public.tickets(movimiento_id, cliente_id, articulos, detalle, creado) select c.movimiento_id, c.cliente_id, c.articulos, c.detalle, c.creado from copias.ticket c
    join public.movimientos m on m.id = c.movimiento_id and m.cliente_id = c.cliente_id on conflict do nothing;
  get diagnostics n = row_count; r := r || jsonb_build_object('tickets', n);
  -- quien está recuperando sigue siendo encargado: en un servidor nuevo su usuario no está en la copia, y se quedaría fuera
  if yo is not null then insert into staff select * from jsonb_populate_record(null::staff, yo) on conflict (user_id) do update set rol = excluded.rol, activo = true; end if;
  -- las fotos subidas no van en la copia. Si una no está en este servidor se quita, y la caja la vuelve a mandar
  begin
    update ofertas o set foto_url = null, foto_hash = null where o.foto_url like '%/object/public/fotos/%' and not exists (select 1 from storage.objects s where s.bucket_id = 'fotos' and s.name = split_part(o.foto_url, '/object/public/fotos/', 2));
    update recompensas o set foto_url = null where o.foto_url like '%/object/public/fotos/%' and not exists (select 1 from storage.objects s where s.bucket_id = 'fotos' and s.name = split_part(o.foto_url, '/object/public/fotos/', 2));
  exception when others then raise warning 'fotos: %', sqlerrm; end;
  -- los números de compra, oferta… siguen después del último
  for a in select c.relname t, x.attname c, pg_get_serial_sequence(format('public.%I', c.relname), x.attname) s from pg_class c join pg_attribute x on x.attrelid = c.oid
           where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and x.attnum > 0 and not x.attisdropped and (x.attidentity <> '' or x.atthasdef) loop
    continue when a.s is null;
    execute format('select setval(%L, greatest(coalesce((select max(%I) from public.%I), 0), coalesce(pg_sequence_last_value(%L::regclass), 0), 1))', a.s, a.c, a.t, a.s);
  end loop;
  update clientes set cambio = clock_timestamp();                                                              -- la caja vuelve a recibir a todos
  foreach t in array orden || 'tickets'::text loop execute format('alter table public.%I enable trigger user', t); end loop;
  for b in select c.id from clientes c join copias.baja z on z.cliente_id = c.id where c.baja is null loop perform dar_de_baja(b.id); end loop;
  perform auditar('recuperar_copia', jsonb_build_object('copia', k.id, 'hecha', k.hecha, 'todo', p_todo));
  return jsonb_build_object('copia', k.id, 'hecha', k.hecha, 'vuelve', r, 'segundos', round(extract(epoch from clock_timestamp() - ini)::numeric, 1));
end $$;

-- Meter una copia guardada fuera (la que deja la caja en Descargas y en su servidor) para recuperarla, por ejemplo, en un servidor nuevo
create or replace function copias.meter(p_copia jsonb) returns bigint language plpgsql security definer set search_path = public, copias as $$
declare d jsonb := coalesce(p_copia->'club'->'datos', p_copia->'datos', p_copia); dia text := coalesce(p_copia->'club'->>'hecha', p_copia->>'hecha'); tk jsonb := coalesce(d->'tickets', '[]'); f jsonb; n bigint;
begin
  if jsonb_typeof(d->'clientes') is distinct from 'array' or jsonb_typeof(d->'movimientos') is distinct from 'array' or jsonb_typeof(d->'tarjetas') is distinct from 'array' then raise exception 'eso no es una copia del Club'; end if;
  select jsonb_object_agg(key, jsonb_array_length(value)) into f from jsonb_each(d) where jsonb_typeof(value) = 'array';
  insert into copias.ticket select x.* from jsonb_populate_recordset(null::copias.ticket, tk) x where not exists (select 1 from copias.baja b where b.cliente_id = x.cliente_id) on conflict do nothing;
  d := d - 'tickets';
  insert into copias.copia(motivo, huella, filas, datos) values ('traída de fuera' || coalesce(', es del ' || to_char(dia::timestamptz at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), ''), md5(d::text), f, d::text) returning id into n; return n;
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
create or replace function admin_meter_copia(p_copia jsonb) returns bigint language plpgsql security definer set search_path = public, copias set statement_timeout = '55s' as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  return copias.meter(p_copia);
end $$;
-- La caja se lleva la copia del día y la guarda en su servidor, que es de otra empresa: aunque desapareciera este, está allí.
-- Va todo; de los tickets, los 6.000 últimos (los de antes los tiene la caja en sus ventas).
create or replace function caja_copia(p_negocio text default 'supermercado') returns jsonb language plpgsql security definer set search_path = public, copias set statement_timeout = '55s' as $$
declare k copias.copia; n bigint;
begin
  if rol_jwt() <> 'service_role' then raise exception 'sin permiso'; end if;
  n := copias.hacer('la de la caja'); select * into k from copias.copia where id = n;
  return jsonb_build_object('hecha', k.hecha, 'filas', k.filas, 'datos', k.datos::jsonb || jsonb_build_object('tickets',
    coalesce((select jsonb_agg(to_jsonb(z)) from (select * from copias.ticket order by movimiento_id desc limit 6000) z), '[]'::jsonb)));
end $$;

revoke execute on all functions in schema copias from public, anon, authenticated;
revoke execute on function admin_copias(), admin_copia_ahora(), admin_recuperar(bigint,boolean), admin_meter_copia(jsonb), caja_copia(text) from public, anon;
revoke execute on function caja_copia(text) from authenticated;
grant execute on function admin_copias(), admin_copia_ahora(), admin_recuperar(bigint,boolean), admin_meter_copia(jsonb) to authenticated;
grant execute on function admin_copias(), admin_copia_ahora(), admin_recuperar(bigint,boolean), admin_meter_copia(jsonb), caja_copia(text) to service_role;
commit;
