-- CLUB SUHAIL - 008: la caja y la app, unidas. Solo añade: no cambia clientes, tarjetas, puntos ni compras.
-- 1. Los socios que se dan de alta en la app salen solos en la caja.   2. Cada compra guarda su ticket con los productos.
-- 3. Las ofertas puestas en la caja salen solas en la app.
begin;

-- =====================================================================
-- 1. SOCIOS: la caja pregunta «¿qué ha cambiado desde la última vez?»
-- =====================================================================
alter table clientes add column if not exists cambio timestamptz not null default clock_timestamp();
create index if not exists clientes_cambio on clientes(club, cambio, id);

create or replace function trg_cambio_cliente() returns trigger language plpgsql set search_path = public as $$
begin new.cambio := clock_timestamp(); return new; end $$;
create or replace trigger z_cambio before insert or update on clientes for each row execute function trg_cambio_cliente();

-- cambiar de tarjeta, bloquearla o entrar en la app también cuentan como un cambio de ese socio
create or replace function trg_cambio_de() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'INSERT' and old.cliente_id is not null then update clientes set cambio = clock_timestamp() where id = old.cliente_id; end if;
  if tg_op <> 'DELETE' and new.cliente_id is not null and (tg_op = 'INSERT' or new.cliente_id is distinct from old.cliente_id) then
    update clientes set cambio = clock_timestamp() where id = new.cliente_id; end if;
  return null;
end $$;
create or replace trigger z_cambio after insert or delete or update of cliente_id, estado on tarjetas for each row execute function trg_cambio_de();
create or replace trigger z_cambio after insert or delete or update of cliente_id on accesos for each row execute function trg_cambio_de();

-- p_desde: lo que devolvió la vez anterior en «hasta» (vacío = todos). Se repiten los últimos 2 minutos para no perder a nadie que se
-- estuviera guardando justo entonces; la caja compara y no pasa nada por recibirlo dos veces.
-- Quien se ha dado de baja llega sin nombre ni teléfono, para que la caja también los borre.
create or replace function caja_socios(p_desde text default null, p_negocio text default 'supermercado', p_max int default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d timestamptz := '-infinity'; i uuid := '00000000-0000-0000-0000-000000000000'; tope int := greatest(1, least(coalesce(p_max, 300), 500)); l jsonb; n int; ult text;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if p_desde ~ '^\d{4}-\d\d-\d\d[ T][0-9:.+-]+\|[0-9a-f-]{36}$' then
    begin d := split_part(p_desde, '|', 1)::timestamptz; i := split_part(p_desde, '|', 2)::uuid; exception when others then d := '-infinity'; end; -- si no se entiende, todos
  end if;
  with x as (select c from clientes c where c.club = p_negocio and (c.cambio, c.id) > (d, i) order by c.cambio, c.id limit tope)
  select count(*), max(to_char((x.c).cambio at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00|' || (x.c).id),
         jsonb_agg((case when (x.c).baja is not null then jsonb_build_object('baja', true) else resumen_cliente(x.c, p_negocio) || jsonb_build_object(
             'telefono', (x.c).telefono, 'alta', (x.c).alta, 'app', exists(select 1 from accesos a where a.cliente_id = (x.c).id) or (x.c).user_id is not null) end)
           || jsonb_build_object('antes', coalesce((select jsonb_agg(t.codigo order by t.asignada desc) from tarjetas t where t.cliente_id = (x.c).id and t.estado = 'bloqueada'), '[]'::jsonb))
           order by (x.c).cambio, (x.c).id)
    into n, ult, l from x;
  return jsonb_build_object('socios', coalesce(l, '[]'::jsonb), 'mas', n = tope,
    'hasta', case when n = tope then ult else to_char((now() - interval '2 minutes') at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00|00000000-0000-0000-0000-000000000000' end);
end $$;

-- Alta en caja. Sin tarjeta de plástico (p_codigo vacío) se le da un código como los de la app: luego entra en la app con su teléfono.
-- En el Kebab con el kiosco no se apunta a nadie desde la tienda: la tarjeta se la hace cada cliente en su móvil. Un trabajador podía gastar en un momento toda la lista de números, que es la que conoce el kiosco.
create or replace function caja_alta(p_codigo text, p_nombre text, p_apellidos text, p_telefono text,
                                     p_acepta_datos boolean, p_acepta_ofertas boolean,
                                     p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; tel text := nullif(normalizar_tel(p_telefono),''); cod text := nullif(trim(p_codigo),'');
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if p_negocio = 'kebab' and not exists(select 1 from negocios where id = 'kebab' and (suma_puntos or pedidos in ('llegar', 'antes'))) then
    raise exception 'con el kiosco, la tarjeta se la hace cada cliente en su móvil'; end if;
  if not coalesce(p_acepta_datos,false) then raise exception 'falta el consentimiento del cliente'; end if;
  if coalesce(trim(p_nombre),'') = '' then raise exception 'falta el nombre'; end if;
  perform pg_advisory_xact_lock(hashtextextended('alta:' || p_negocio || ':' || tel, 0));   -- a la vez que él en su móvil: el segundo se encuentra con el primero ya apuntado
  if tel is not null and exists(select 1 from clientes where club = p_negocio and telefono = tel) then
    raise exception 'ese teléfono ya tiene tarjeta. Para darle esta, cámbiala en Gestión, Tarjetas'; end if;
  if cod is null then
    if tel is null then raise exception 'sin tarjeta hace falta el teléfono'; end if;
    if p_negocio = 'kebab' and exists(select 1 from negocios where id = 'kebab' and tarjeta_movil) then
      cod := numero_movil();
      if cod is null then raise exception 'no quedan números para el móvil. Se cargan en Gestión, Tarjetas'; end if;
    else loop
      cod := codigo_digital(p_negocio);
      insert into tarjetas(codigo, serie, estado, inventada) values (cod, p_negocio, 'disponible', true) on conflict do nothing;
      exit when found;
    end loop; end if;
  end if;
  select * into t from tarjetas where codigo = cod for update;
  if not found or t.estado <> 'disponible' or (t.serie = 'kebab') <> (p_negocio = 'kebab') then raise exception 'tarjeta no disponible'; end if;
  insert into clientes(nombre, apellidos, telefono, tipo, club, acepta_datos, acepta_ofertas, consent_fecha, ofertas_fecha, textos_version)
  values (trim(p_nombre), nullif(trim(p_apellidos),''), tel,
          case when t.serie in ('supermercado','kebab') then 'normal' else t.serie end, p_negocio, true, coalesce(p_acepta_ofertas,false), now(), now(), '2026-12')
  returning * into c;
  update tarjetas set estado='activa', cliente_id=c.id, asignada=now() where codigo = cod;
  select * into r from reglas where negocio = p_negocio;
  if found and r.puntos_bienvenida > 0 then
    update clientes set puntos = puntos + r.puntos_bienvenida where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario)
    values (c.id, p_negocio, 'bono', r.puntos_bienvenida, 'Bienvenida Club Suhail', auth.uid());
  end if;
  return resumen_cliente(c, p_negocio);
end $$;

-- =====================================================================
-- 2. EL TICKET CON SUS PRODUCTOS
-- =====================================================================
create table if not exists tickets (
  movimiento_id bigint primary key references movimientos(id) on delete cascade,   -- la compra
  cliente_id uuid not null references clientes(id) on delete cascade,
  articulos int not null,
  detalle jsonb not null,
  creado timestamptz not null default now()
);
create index if not exists tickets_cliente on tickets(cliente_id);
alter table tickets enable row level security;   -- sin reglas: solo se llega por las funciones de abajo
revoke all on tickets from anon, authenticated;

-- La caja manda el ticket después de apuntar la compra. Si el ticket viene mal, la compra y sus puntos ya están: solo se queda sin detalle.
-- Todo en céntimos. l = líneas: n nombre, q cantidad, kg si va por peso, p precio, i importe, o lo que le quita la oferta
create or replace function caja_ticket(p_ticket text, p_detalle jsonb, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare m movimientos; l jsonb; art int; suma int; tot int; cup int; pts int; aho int; ent int; cam int;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  select * into m from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'compra';
  if not found then return jsonb_build_object('ok', false, 'falta', true); end if;       -- esa compra aún no ha llegado: la caja lo manda luego
  if exists (select 1 from clientes where id = m.cliente_id and baja is not null) then return jsonb_build_object('ok', false); end if;
  if exists (select 1 from tickets where movimiento_id = m.id) then return jsonb_build_object('ok', true, 'repetido', true); end if;
  if jsonb_typeof(p_detalle) is distinct from 'object' or jsonb_typeof(p_detalle->'l') is distinct from 'array' then raise exception 'ticket no válido'; end if;
  if jsonb_array_length(p_detalle->'l') not between 1 and 400 or length(p_detalle::text) > 80000 then raise exception 'ticket demasiado largo'; end if;
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('n', left(coalesce(nullif(trim(x->>'n'), ''), 'Producto'), 80), 'q', round((x->>'q')::numeric, 3), 'kg', case when x->>'kg' = 'true' then true end,
             'p', (x->>'p')::int, 'i', (x->>'i')::int, 'o', nullif((x->>'o')::int, 0), 'e', case when x->>'e' ~ '^\d{8,14}$' then x->>'e' end)) order by k),   -- e: el código de barras, si la caja lo manda
         coalesce(sum((x->>'i')::int - coalesce((x->>'o')::int, 0)), 0),
         coalesce(sum(case when x->>'kg' = 'true' then 1 else greatest(1, round((x->>'q')::numeric)) end), 0)
    into l, suma, art from jsonb_array_elements(p_detalle->'l') with ordinality z(x, k);
  tot := (p_detalle->>'total')::int; cup := coalesce((p_detalle->>'cupon')::int, 0); pts := coalesce((p_detalle->>'con_puntos')::int, 0); aho := coalesce((p_detalle->>'ahorro')::int, 0);
  ent := (p_detalle->>'entrega')::int; cam := (p_detalle->>'cambio')::int;
  -- si la mitad de la compra cae en un número redondo de puntos, hasta aquí no se sabe que la caja descontó unos céntimos más o menos (como mucho, medio punto): vale lo que se cobró
  if pts > 0 and tot <> m.importe_cent then
    update movimientos set descuento_cent = pts where negocio = p_negocio and ticket = p_ticket and tipo = 'descuento' and descuento_cent + m.importe_cent = pts + tot and abs(descuento_cent - pts) <= 5;
    if found then update movimientos set importe_cent = tot where id = m.id returning * into m; end if;
  end if;
  -- lo que ve el cliente tiene que cuadrar al céntimo con lo que pagó
  if tot is distinct from m.importe_cent or abs(suma - cup - pts - tot) > 2 then raise exception 'el ticket no cuadra con la compra'; end if;
  insert into tickets(movimiento_id, cliente_id, articulos, detalle) values (m.id, m.cliente_id, least(art, 9999), jsonb_strip_nulls(jsonb_build_object(
      'n', left(p_detalle->>'n', 20), 'codigo', case when p_detalle->>'codigo' ~ '^\d{13}$' then p_detalle->>'codigo' end, 'l', l, 'cupon', nullif(cup, 0), 'con_puntos', nullif(pts, 0),
      'total', tot, 'ahorro', nullif(aho, 0), 'pago', case when p_detalle->>'pago' in ('tarjeta','efectivo','pendiente','restaurante') then p_detalle->>'pago' end, 'entrega', ent, 'cambio', cam,
      'iva', (select jsonb_agg(jsonb_build_object('t', (y->>'t')::numeric, 'b', (y->>'b')::int, 'c', (y->>'c')::int)) from jsonb_array_elements(case when jsonb_typeof(p_detalle->'iva') = 'array' then p_detalle->'iva' else '[]' end) y))))
  on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- El ticket entero: para su dueño, y para el encargado en Gestión (devoluciones y dudas)
create or replace function app_ticket(p_id bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((select jsonb_build_object('detalle', t.detalle) from tickets t where t.movimiento_id = p_id and (t.cliente_id = mi_cliente() or es_staff('admin'))), '{}'::jsonb);
$$;

-- ahorro_cent: lo que se ha ahorrado en su club en lo que va de año (hora de Madrid). Son las ofertas y los cupones que dice cada ticket (el de un pedido del Kebab solo trae el cupón)
-- y lo que descontó con puntos, que va aparte en movimientos. Una compra devuelta entera no cuenta
create or replace function app_yo() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare c clientes;
begin
  select * into c from clientes where id = mi_cliente();
  if not found then return null; end if;
  if c.cumple is not null and coalesce(c.cumple_premiado,0) < extract(year from hoy())::int and regalo_cumple(c.id) > 0 then
    select * into c from clientes where id = c.id; end if;
  return resumen_cliente(c) || jsonb_build_object(
    'movimientos', coalesce((select jsonb_agg(m order by m.id desc) from
        (select v.id, v.tipo, v.puntos, v.importe_cent, v.descuento_cent, v.detalle, v.fecha, v.negocio, v.origen, t.articulos from movimientos v
          left join tickets t on t.movimiento_id = v.id where v.cliente_id = c.id order by v.id desc limit 400) m), '[]'::jsonb),
    'canjes', coalesce((select jsonb_agg(jsonb_build_object('codigo',k.codigo,'estado',estado_canje(k),'creado',k.creado,'expira',k.expira,
        'segundos', ceil(extract(epoch from k.expira - now()))::int, 'entregado',k.entregado,'puntos',k.puntos,'cobrado',k.cobrado,
        'recompensa_id',k.recompensa_id,'oferta_id',k.oferta_id,'recompensa',nombre_canje(k)) order by k.creado desc)
        from (select * from canjes where cliente_id = c.id order by (oferta_id is not null) desc, creado desc limit 80) k), '[]'::jsonb),
    'ahorro_cent', (select coalesce(sum(greatest(coalesce((t.detalle->>'ahorro')::int, (t.detalle->>'cupon')::int, 0), 0) + coalesce(p.descuento_cent, 0)), 0) from movimientos m
        left join tickets t on t.movimiento_id = m.id left join movimientos p on p.negocio = m.negocio and p.ticket = m.ticket and p.tipo = 'descuento'
        where m.cliente_id = c.id and m.tipo = 'compra' and m.fecha >= make_timestamptz(extract(year from hoy())::int, 1, 1, 0, 0, 0, 'Europe/Madrid')
          and not exists (select 1 from movimientos d where d.origen = m.id and d.tipo = 'devolucion' having sum(-d.importe_cent) >= m.importe_cent)),
    'telefono_fin', right(c.telefono,3), 'alta', c.alta, 'ha_comprado', c.ultima_compra is not null)
    -- en el Kebab, si el kiosco conoce su tarjeta. Entonces la app se la enseña, aunque las nuevas se den ya de otra manera
    || case when c.club = 'kebab' then jsonb_build_object('movil', coalesce((select not t.inventada from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' order by t.asignada desc limit 1), false)) else '{}' end;
end $$;

-- Lo que ve el encargado en su móvil: el día de hoy, y la ficha de un cliente con sus compras
create or replace function admin_hoy(p_negocio text default 'supermercado') returns jsonb
language sql stable security definer set search_path = public as $$
  with d as (select hoy()::timestamp at time zone 'Europe/Madrid' as desde)
  select case when es_staff('admin') then jsonb_build_object(
    'socios', (select count(*) from clientes where baja is null and club = p_negocio),
    'nuevos', (select count(*) from clientes, d where baja is null and club = p_negocio and alta >= d.desde),
    'compras', (select count(*) from movimientos m, d where m.negocio = p_negocio and m.tipo = 'compra' and m.fecha >= d.desde),
    'vendido_cent', (select coalesce(sum(m.importe_cent), 0) from movimientos m, d where m.negocio = p_negocio and m.tipo in ('compra', 'devolucion') and m.fecha >= d.desde),
    'ultimas', coalesce((select jsonb_agg(x order by x.fecha desc, x.id desc) from (select m.id, m.cliente_id, m.fecha, m.importe_cent, m.puntos, c.nombre, c.apellidos, t.articulos
        from movimientos m join clientes c on c.id = m.cliente_id left join tickets t on t.movimiento_id = m.id where m.negocio = p_negocio and m.tipo = 'compra' and c.baja is null order by m.fecha desc, m.id desc limit 8) x), '[]'::jsonb),
    'altas', coalesce((select jsonb_agg(x order by x.alta desc) from (select c.id, c.nombre, c.apellidos, c.telefono, c.alta from clientes c where c.baja is null and c.club = p_negocio order by c.alta desc limit 8) x), '[]'::jsonb)) end;
$$;
create or replace function admin_ficha(p_cliente uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when es_staff('admin') then (select jsonb_build_object('id', c.id, 'nombre', c.nombre, 'apellidos', c.apellidos, 'telefono', c.telefono, 'tipo', c.tipo, 'club', c.club, 'puntos', c.puntos,
      'valor_cent', floor(c.puntos * r.valor_punto_centimos), 'alta', c.alta, 'cumple', c.cumple, 'acepta_ofertas', c.acepta_ofertas, 'app', c.user_id is not null or exists(select 1 from accesos a where a.cliente_id = c.id),
      'tarjeta', (select codigo from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' order by asignada desc limit 1),
      'compras', (select count(*) from movimientos m where m.cliente_id = c.id and m.tipo = 'compra'),
      'gastado_cent', (select coalesce(sum(m.importe_cent), 0) from movimientos m where m.cliente_id = c.id and m.tipo in ('compra', 'devolucion')),
      'movimientos', coalesce((select jsonb_agg(x order by x.id desc) from (select m.id, m.fecha, m.tipo, m.puntos, m.importe_cent, m.descuento_cent, m.detalle, t.articulos,
          coalesce((select s.nombre from staff s where s.user_id = m.usuario), case when m.ticket is not null then 'Caja' end) quien
        from movimientos m left join tickets t on t.movimiento_id = m.id where m.cliente_id = c.id order by m.id desc limit 200) x), '[]'::jsonb))
    from clientes c join reglas r on r.negocio = c.club where c.id = p_cliente and c.baja is null) end;
$$;

-- Al darse de baja se borran también sus tickets
create or replace function trg_baja_tickets() returns trigger language plpgsql security definer set search_path = public as $$
begin delete from tickets where cliente_id = new.id; return null; end $$;
create or replace trigger z_baja_tickets after update of baja on clientes for each row when (new.baja is not null and old.baja is null) execute function trg_baja_tickets();
-- y el detalle de cada compra se guarda 24 meses, lo mismo que duran los puntos. La compra (fecha, importe y puntos) se queda
create or replace function limpia_tickets() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (es_staff('admin') or es_tarea()) then raise exception 'solo administrador'; end if;
  delete from tickets where creado < now() - interval '24 months'; get diagnostics n = row_count; return n;
end $$;

-- =====================================================================
-- 3. LAS OFERTAS DE LA CAJA
-- =====================================================================
alter table ofertas
  add column if not exists cantidad text,                                -- «1 kg», «2 perfumes», «Desde»: encima del precio
  add column if not exists etiqueta text,                                -- «Nuevo», «Oferta limitada»: en la foto
  add column if not exists solo_socios boolean not null default false,   -- el precio es solo con la tarjeta
  add column if not exists orden int not null default 0,
  add column if not exists caja_ref text,                                -- la que viene de la caja: con qué nombre la conoce la caja
  add column if not exists foto_hash text,                               -- qué foto de la caja es la que hay puesta
  add column if not exists oculta boolean not null default false;        -- la caja la manda, pero el encargado no la quiere en la app
create unique index if not exists ofertas_caja on ofertas(negocio, caja_ref) where caja_ref is not null;
alter table negocios add column if not exists ofertas_caja timestamptz;    -- cuándo mandó la caja sus ofertas por primera vez

-- La caja manda su lista entera. Las que ya no están se ocultan (no se borran). Devuelve a cuáles les falta la foto.
-- La que el encargado no quiere en la app sigue sin salir aunque la caja la mande; si la quita en la caja y la vuelve a poner, sale.
-- La primera vez que la caja manda, si el encargado ya había elegido, las que no se conocían tampoco salen. Desde ahí, las nuevas salen solas.
create or replace function caja_ofertas(p_ofertas jsonb, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; k bigint; ref text; refs text[] := '{}'; o ofertas; faltan jsonb := '[]'; sin jsonb := '[]'; n int := 0; primera boolean;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if jsonb_typeof(p_ofertas) is distinct from 'array' or jsonb_array_length(p_ofertas) > 300 then raise exception 'ofertas no válidas'; end if;
  perform pg_advisory_xact_lock(hashtextextended('ofertas:' || p_negocio, 0));
  update negocios set ofertas_caja = now() where id = p_negocio and ofertas_caja is null; primera := found;
  primera := primera and exists(select 1 from ofertas where negocio = p_negocio and caja_ref is not null and oculta);
  for x, k in select value, ordinality from jsonb_array_elements(p_ofertas) with ordinality loop
    ref := left(trim(x->>'ref'), 300);
    continue when coalesce(ref, '') = '' or coalesce(trim(x->>'titulo'), '') = '' or coalesce(trim(x->>'precio_ahora'), '') = '' or ref = any(refs);
    refs := refs || ref;
    insert into ofertas(negocio, caja_ref, titulo, cantidad, descripcion, precio_ahora, precio_antes, etiqueta, solo_socios, desde, hasta, orden, activa, oculta)
    values (p_negocio, ref, left(trim(x->>'titulo'), 120), nullif(left(trim(x->>'cantidad'), 40), ''), nullif(left(trim(x->>'descripcion'), 300), ''), left(trim(x->>'precio_ahora'), 30),
            nullif(left(trim(x->>'precio_antes'), 30), ''), nullif(left(trim(x->>'etiqueta'), 40), ''), coalesce(x->>'solo_socios' = 'true', false),
            coalesce(nullif(x->>'desde', '')::date, hoy()), nullif(x->>'hasta', '')::date, k::int, true, primera)
    on conflict (negocio, caja_ref) where caja_ref is not null do update set titulo = excluded.titulo, cantidad = excluded.cantidad, descripcion = excluded.descripcion,
      precio_ahora = excluded.precio_ahora, precio_antes = excluded.precio_antes, etiqueta = excluded.etiqueta, solo_socios = excluded.solo_socios,
      desde = coalesce(nullif(x->>'desde', '')::date, ofertas.desde), hasta = excluded.hasta, orden = excluded.orden, activa = true, oculta = ofertas.oculta and ofertas.activa
    returning * into o;
    if coalesce(x->>'foto', '') <> '' and x->>'foto' is distinct from o.foto_hash then faltan := faltan || to_jsonb(ref); end if;
    if o.oculta then null; elsif o.foto_url is null then sin := sin || to_jsonb(ref); else n := n + 1; end if;
  end loop;
  update ofertas set activa = false where negocio = p_negocio and caja_ref is not null and activa and caja_ref <> all(refs);
  return jsonb_build_object('en_la_app', n, 'manda_foto', faltan, 'sin_foto', sin);
end $$;

create or replace function caja_oferta_foto(p_ref text, p_hash text, p_url text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  update ofertas set foto_url = p_url, foto_hash = p_hash where negocio = p_negocio and caja_ref = p_ref;
  if not found then raise exception 'esa oferta ya no está'; end if;
  return jsonb_build_object('ok', true, 'url', p_url);
end $$;

-- Las de la caja sin foto no salen. El orden es el de la caja; las que pone la persona a mano en Gestión van antes.
create or replace function app_ofertas() returns setof ofertas
language sql stable security definer set search_path = public as $$
  select o.* from ofertas o
  left join clientes c on c.id = mi_cliente()
  where o.activa and not o.oculta and o.desde <= hoy() and (o.hasta is null or o.hasta >= hoy()) and (o.caja_ref is null or o.foto_url is not null)
    and (c.id is null or o.negocio = c.club or (c.club <> 'kebab' and o.negocio <> 'kebab'))
    and (o.segmento = 'todos'
         or (o.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (o.segmento in ('normal','restaurante','premium') and c.tipo = o.segmento))
  order by o.destacada desc, o.orden, o.creado desc;
$$;

-- =====================================================================
-- Permisos
-- =====================================================================
revoke execute on function trg_cambio_cliente(), trg_cambio_de(), trg_baja_tickets(), caja_socios(text,text,int), caja_ticket(text,jsonb,text), app_ticket(bigint), limpia_tickets(),
  caja_ofertas(jsonb,text), caja_oferta_foto(text,text,text,text), admin_hoy(text), admin_ficha(uuid) from public;
revoke execute on function trg_cambio_cliente(), trg_cambio_de(), trg_baja_tickets() from anon, authenticated;
revoke execute on function caja_socios(text,text,int), caja_ticket(text,jsonb,text), app_ticket(bigint), limpia_tickets(), caja_ofertas(jsonb,text), caja_oferta_foto(text,text,text,text), admin_hoy(text), admin_ficha(uuid) from anon;
-- los socios de golpe, los tickets y las ofertas solo los toca la caja (con su clave, por la función tpv): un cajero con su usuario no
revoke execute on function caja_socios(text,text,int), caja_ticket(text,jsonb,text), caja_ofertas(jsonb,text), caja_oferta_foto(text,text,text,text) from authenticated;
grant execute on function app_ticket(bigint), limpia_tickets(), admin_hoy(text), admin_ficha(uuid) to authenticated;   -- las dos últimas miran ellas mismas que sea el encargado
grant execute on function caja_socios(text,text,int), caja_ticket(text,jsonb,text), app_ticket(bigint), limpia_tickets(), caja_ofertas(jsonb,text), caja_oferta_foto(text,text,text,text) to service_role;

commit;
