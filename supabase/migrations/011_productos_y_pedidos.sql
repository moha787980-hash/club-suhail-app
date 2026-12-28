-- CLUB SUHAIL - 011: los productos del Kebab (fotos, precios y opciones) y sus pedidos. Solo añade: no cambia clientes, tarjetas, puntos ni compras.
-- 1. La carta del Kebab, que se lleva desde Gestión. El súper no tiene: su app no enseña los productos de la tienda.   2. Pedir desde el móvil y llevar los pedidos en la tienda.   3. Cupones que descuentan solos.
-- En el Kebab se pide y se paga en el kiosco del local: la app ayuda a elegir y no manda nada a la tienda. Mandar pedidos desde la app está hecho pero apagado, para el día que haya una persona que los cobre.
-- En esta misma base la web de la carnicería tiene su tabla «pedidos» y sus funciones web_… y admin_pedido…: no se tocan. Lo de aquí se llama cat_… y comandas.
begin;

-- =====================================================================
-- 1. PRODUCTOS
-- =====================================================================
create table if not exists cat_secciones (
  id       bigint generated always as identity primary key,
  negocio  text not null references negocios(id),
  ref      text not null check (ref ~ '^[a-z0-9-]{1,40}$'),            -- no cambia aunque cambie el nombre
  nombre   text not null check (length(trim(nombre)) between 1 and 60),
  corto    text, nota text, foto_url text,
  combina  text[] not null default '{}',                               -- lo que se ofrece al pedir algo de esta sección
  orden    int not null default 0,
  activa   boolean not null default true,
  unique (negocio, ref));

-- Lo que se elige igual en muchos platos: la bebida, las salsas, lo que se quita. Se cambia una vez y cambia en todos
create table if not exists cat_grupos (
  id       bigint generated always as identity primary key,
  negocio  text not null references negocios(id),
  ref      text not null check (ref ~ '^[a-z0-9-]{1,40}$'),
  nombre   text not null check (length(trim(nombre)) between 1 and 60),
  tipo     text not null default 'elige' check (tipo in ('elige','extra','quita')),  -- elige: hay que elegir · extra: se suma · quita: «sin cebolla»
  min      int not null default 1 check (min between 0 and 20),
  max      int not null default 1 check (max between 1 and 20),
  repite   boolean not null default false,                             -- se puede elegir dos veces lo mismo
  opciones jsonb not null default '[]',                                -- [{"id","nombre","suma" (céntimos),"nota","foto","segun":{"tamano:xl":200}}]
  unique (negocio, ref), check (max >= min));

create table if not exists cat_productos (
  id           bigint generated always as identity primary key,
  negocio      text not null references negocios(id),
  seccion      text not null,
  ref          text not null check (ref ~ '^[a-z0-9-]{1,60}$'),
  nombre       text not null check (length(trim(nombre)) between 1 and 80),
  detalle      text, descripcion text,
  foto_url     text,
  fotos        jsonb not null default '{}',                            -- otra foto según lo elegido: {"pan:rollo":"img/k/kebab-pollo-rollo.webp"}
  precio_cent  int check (precio_cent between 0 and 100000),           -- vacío: en la app sale sin precio y no se puede pedir
  rebaja_cent  int check (rebaja_cent between 0 and 100000), rebaja_desde date, rebaja_hasta date,
  opciones     jsonb not null default '[]',                            -- «bebida» (un grupo de arriba), {"de":"bebida","nombre":"Las 2 latas","min":2,"max":2} (el mismo, cambiado) o un grupo propio
  lleva        text[] not null default '{}',                           -- lo que trae
  usa          text[] not null default '{}',                           -- si se acaba uno de estos («ternera»), el plato sale agotado
  saber        jsonb,                                                  -- {"t":"Qué es el kebda","x":"…"}
  alergenos    text[],                                                 -- vacío (null): sin confirmar. '{}': confirmado que no lleva ninguno de los 14
  etiquetas    text[] not null default '{}',                           -- novedad, destacado, recomendado
  menu         jsonb,                                                  -- su versión en menú: {"ref":"menu-kebab","op":{"carne":["pollo"]}}
  orden        int not null default 0,
  activo       boolean not null default true,
  creado       timestamptz not null default now(),
  unique (negocio, ref),
  foreign key (negocio, seccion) references cat_secciones(negocio, ref) on update cascade,
  check (rebaja_cent is null or (precio_cent is not null and rebaja_cent < precio_cent and rebaja_hasta is not null and rebaja_hasta >= coalesce(rebaja_desde, rebaja_hasta))));

-- Qué ha costado cada cosa y cuándo. El precio tachado sale de aquí solo: por ley es el más bajo de los 30 días antes de la rebaja
create table if not exists cat_precios (
  producto_id bigint not null references cat_productos(id) on delete cascade,
  rebaja      boolean not null default false,
  desde       timestamptz not null default now(),
  hasta       timestamptz,
  cent        int not null,
  primary key (producto_id, rebaja, desde));

-- «Se ha acabado la ternera»: lo marca la tienda y vuelve solo al día siguiente
create table if not exists cat_agotados (
  negocio text not null references negocios(id),
  que     text not null,                                               -- la ref de un producto o el id de una opción
  hasta   date,                                                        -- vacío: hasta que se diga
  usuario uuid,
  creado  timestamptz not null default now(),
  primary key (negocio, que));

-- El móvil guarda la carta y solo la vuelve a pedir si el número ha cambiado
create table if not exists cat_versiones (
  negocio text primary key references negocios(id),
  version bigint not null default 1,
  vendidos text[] not null default '{}', vendidos_dia date);
insert into cat_versiones(negocio) select id from negocios on conflict do nothing;

create or replace function trg_cat_version() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into cat_versiones(negocio) values (coalesce(to_jsonb(new)->>'negocio', to_jsonb(old)->>'negocio')) on conflict (negocio) do update set version = cat_versiones.version + 1;
  return null;
end $$;
create or replace trigger z_version after insert or update or delete on cat_secciones for each row execute function trg_cat_version();
create or replace trigger z_version after insert or update or delete on cat_grupos    for each row execute function trg_cat_version();
create or replace trigger z_version after insert or update or delete on cat_productos for each row execute function trg_cat_version();
create or replace trigger z_version after insert or update or delete on cat_agotados  for each row execute function trg_cat_version();

-- Lo que hace el encargado queda apuntado (la carga del principio, no)
create or replace trigger a_cat_secciones after insert or update or delete on cat_secciones for each row when (auth.uid() is not null) execute function trg_auditar();
create or replace trigger a_cat_grupos    after insert or update or delete on cat_grupos    for each row when (auth.uid() is not null) execute function trg_auditar();
create or replace trigger a_cat_productos after insert or update or delete on cat_productos for each row when (auth.uid() is not null) execute function trg_auditar();

-- Unas opciones mal puestas dejarían un plato sin poder pedirse: se avisa al guardar
create or replace function cat_mira_opciones(g jsonb) returns void language plpgsql immutable set search_path = public as $$
declare o jsonb; k text; v text;
begin
  if jsonb_typeof(g->'opciones') is distinct from 'array' or jsonb_array_length(g->'opciones') = 0 then raise exception 'faltan las opciones de «%»', coalesce(g->>'nombre', '?'); end if;
  if (select count(*) <> count(distinct x->>'id') from jsonb_array_elements(g->'opciones') x) then raise exception 'hay dos opciones iguales en «%»', g->>'nombre'; end if;
  for o in select value from jsonb_array_elements(g->'opciones') loop
    if coalesce(o->>'id', '') !~ '^[a-z0-9-]{1,40}$' or length(trim(coalesce(o->>'nombre', ''))) not between 1 and 60 then raise exception 'una opción de «%» no tiene nombre', g->>'nombre'; end if;
    if coalesce(o->>'suma', '0') !~ '^\d{1,5}$' then raise exception 'el precio de «%» no vale', o->>'nombre'; end if;
    for k, v in select * from jsonb_each_text(case when jsonb_typeof(o->'segun') = 'object' then o->'segun' else '{}' end) loop
      if v !~ '^\d{1,5}$' then raise exception 'el precio de «%» no vale', o->>'nombre'; end if; end loop;
  end loop;
end $$;
create or replace function trg_cat_opciones() returns trigger language plpgsql security definer set search_path = public as $$
declare g jsonb; vistos text[] := '{}'; r text;
begin
  if tg_table_name = 'cat_grupos' then perform cat_mira_opciones(to_jsonb(new)); return new; end if;
  if jsonb_typeof(new.opciones) is distinct from 'array' then raise exception 'las opciones no valen'; end if;
  for g in select value from jsonb_array_elements(new.opciones) loop
    r := case when jsonb_typeof(g) = 'string' then g #>> '{}' else coalesce(g->>'ref', g->>'de') end;
    if coalesce(r, '') !~ '^[a-z0-9-]{1,40}$' or r = any(vistos) then raise exception 'las opciones no valen: %', coalesce(r, '?'); end if;
    vistos := vistos || r;
    if jsonb_typeof(g) = 'string' or g ? 'de' then
      if not exists (select 1 from cat_grupos z where z.negocio = new.negocio and z.ref = coalesce(g->>'de', g #>> '{}')) then raise exception 'no existe el grupo «%»', coalesce(g->>'de', g #>> '{}'); end if;
    else perform cat_mira_opciones(g); end if;
  end loop;
  return new;
end $$;
create or replace trigger b_opciones before insert or update of opciones on cat_grupos for each row execute function trg_cat_opciones();
create or replace trigger b_opciones before insert or update of opciones on cat_productos for each row execute function trg_cat_opciones();

create or replace function trg_cat_precio() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.precio_cent is not null and (tg_op = 'INSERT' or new.precio_cent is distinct from old.precio_cent) then
    update cat_precios set hasta = now() where producto_id = new.id and not rebaja and hasta is null;
    insert into cat_precios(producto_id, cent) values (new.id, new.precio_cent) on conflict (producto_id, rebaja, desde) do update set cent = excluded.cent, hasta = null;
  end if;
  if tg_op = 'UPDATE' and (new.rebaja_cent, new.rebaja_desde, new.rebaja_hasta) is not distinct from (old.rebaja_cent, old.rebaja_desde, old.rebaja_hasta) then return null; end if;
  if tg_op = 'UPDATE' and new.rebaja_cent = old.rebaja_cent and new.rebaja_desde is not distinct from old.rebaja_desde then   -- solo cambia el último día: es la misma rebaja y sigue tachando el mismo precio
    update cat_precios set hasta = greatest(now(), (new.rebaja_hasta + 1)::timestamp at time zone 'Europe/Madrid') where producto_id = new.id and rebaja and hasta > now();
    if found then return null; end if;
  end if;
  if tg_op = 'UPDATE' then
    delete from cat_precios where producto_id = new.id and rebaja and desde >= now();
    update cat_precios set hasta = now() where producto_id = new.id and rebaja and hasta > now();
  end if;
  if new.rebaja_cent is not null then
    insert into cat_precios(producto_id, rebaja, cent, desde, hasta) values (new.id, true, new.rebaja_cent,
      greatest(now(), coalesce(new.rebaja_desde, hoy())::timestamp at time zone 'Europe/Madrid'), greatest(now(), (new.rebaja_hasta + 1)::timestamp at time zone 'Europe/Madrid'))
    on conflict (producto_id, rebaja, desde) do update set cent = excluded.cent, hasta = excluded.hasta;
  end if;
  return null;
end $$;
create or replace trigger y_precio after insert or update of precio_cent, rebaja_cent, rebaja_desde, rebaja_hasta on cat_productos for each row execute function trg_cat_precio();

-- El precio de hoy y, si está rebajado, el de antes
create or replace function cat_precio(p cat_productos, out cent int, out antes int, out hasta date) language plpgsql stable set search_path = public as $$
declare ini timestamptz;
begin
  cent := p.precio_cent;
  if p.rebaja_cent is null or hoy() not between coalesce(p.rebaja_desde, hoy()) and p.rebaja_hasta then return; end if;
  cent := p.rebaja_cent; hasta := p.rebaja_hasta;
  select min(z.desde) into ini from cat_precios z where z.producto_id = p.id and z.rebaja and z.desde <= now() and z.hasta > now();
  ini := coalesce(ini, now());
  select min(z.cent) into antes from cat_precios z where z.producto_id = p.id and z.desde < ini and coalesce(z.hasta, 'infinity') > ini - interval '30 days';
  if antes <= cent then antes := null; end if;
end $$;

-- Los grupos de un plato, ya completos
create or replace function cat_grupos_de(p cat_productos) returns jsonb language plpgsql stable set search_path = public as $$
declare o jsonb; g cat_grupos; r jsonb := '[]'; ops jsonb;
begin
  for o in select value from jsonb_array_elements(p.opciones) loop
    if jsonb_typeof(o) = 'object' and not o ? 'de' then r := r || jsonb_build_array('{"tipo":"elige","min":1,"max":1,"repite":false}'::jsonb || o); continue; end if;
    select * into g from cat_grupos z where z.negocio = p.negocio and z.ref = coalesce(o->>'de', o #>> '{}');
    continue when not found;
    ops := g.opciones;
    if o ? 'solo' then select coalesce(jsonb_agg(v order by k), '[]') into ops from jsonb_array_elements(g.opciones) with ordinality z(v, k) where o->'solo' ? (v->>'id'); end if;
    r := r || jsonb_build_array(jsonb_build_object('ref', g.ref, 'nombre', g.nombre, 'tipo', g.tipo, 'min', g.min, 'max', g.max, 'repite', g.repite, 'opciones', ops)
              || case when jsonb_typeof(o) = 'object' then o - 'de' - 'solo' else '{}'::jsonb end);
  end loop;
  return r;
end $$;

-- =====================================================================
-- 2. PEDIDOS
-- =====================================================================
-- Cómo se pide. no: la app solo enseña la carta · kiosco: el cliente prepara su pedido en la app, y lo pide y lo paga él solo en el kiosco del local. La app no manda nada a la tienda
-- llegar: la app lo manda, y se prepara cuando el cliente llega y paga a una persona · antes: la app lo manda y se prepara antes de que llegue
-- En el Kebab hay un kiosco y nadie cobra: nace en «kiosco». Solo la primera vez: si el encargado lo cambia, se queda como él lo deje
do $$ begin
  if not exists (select 1 from pg_attribute where attrelid = 'negocios'::regclass and attname = 'pedidos' and not attisdropped) then
    alter table negocios add column pedidos text not null default 'no' check (pedidos in ('no','kiosco','llegar','antes'));
    update negocios set pedidos = 'kiosco' where id = 'kebab';
  end if; end $$;
alter table negocios
  add column if not exists pedidos_pausa boolean not null default false,                    -- «ahora no cogemos más»: lo pone la tienda
  add column if not exists pedidos_minutos int not null default 15 check (pedidos_minutos between 1 and 180),
  add column if not exists pedidos_max_cent int not null default 10000 check (pedidos_max_cent > 0),
  add column if not exists horas jsonb;                                                      -- {"1":["12:00-16:00","19:00-00:30"], … "7":[]}, del lunes al domingo. Vacío: no se sabe
alter table staff add column if not exists permisos text[];                                  -- vacío: todo lo de un trabajador. Si no, solo lo que diga: puntos, pedidos, agotar, pausa

-- ¿Qué puede hacer cada trabajador? El encargado, todo
create or replace function puede(neg text, que text) returns boolean language sql stable security definer set search_path = public as $$
  select rol_jwt() = 'service_role' or exists(select 1 from staff s where s.user_id = auth.uid() and s.activo
    and (s.rol = 'admin' or (coalesce(s.negocio, 'supermercado') = neg and (s.permisos is null or que = any(s.permisos)))));
$$;
-- La caja de los puntos: quien no la tiene permitida no la usa, pero sí puede cobrar un pedido (la compra se apunta por dentro)
create or replace function puede_caja_en(neg text) returns boolean language sql stable security definer set search_path = public as $$
  select puede(neg, 'puntos') or (coalesce(current_setting('club.comanda', true), '') = 'si' and puede(neg, 'pedidos'));   -- sin el coalesce daba «no se sabe», y «no se sabe» dejaba pasar
$$;

-- ¿Está abierto a esa hora? Vacío si el encargado no ha puesto las horas
create or replace function abierto(p_horas jsonb, p_cuando timestamptz default now()) returns boolean language plpgsql stable set search_path = public as $$
declare t timestamp := p_cuando at time zone 'Europe/Madrid'; r text; a time; b time;
begin
  if jsonb_typeof(p_horas) is distinct from 'object' or p_horas = '{}' then return null; end if;
  for r in select jsonb_array_elements_text(coalesce(p_horas->(extract(isodow from t)::int::text), '[]')) loop
    a := split_part(r, '-', 1)::time; b := split_part(r, '-', 2)::time;
    if t::time >= a and (t::time < b or b <= a) then return true; end if; end loop;
  for r in select jsonb_array_elements_text(coalesce(p_horas->(extract(isodow from t - interval '1 day')::int::text), '[]')) loop   -- lo que quedaba abierto de anoche
    a := split_part(r, '-', 1)::time; b := split_part(r, '-', 2)::time;
    if b <= a and t::time < b then return true; end if; end loop;
  return false;
end $$;
create or replace function trg_horas() returns trigger language plpgsql set search_path = public as $$
begin
  if new.horas is null or new.horas = '{}' then new.horas := null; return new; end if;
  if jsonb_typeof(new.horas) <> 'object' or exists (select 1 from jsonb_each(new.horas) d(k, v) where k !~ '^[1-7]$' or jsonb_typeof(v) <> 'array'
       or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(v) = 'array' then v else '[]' end) r where r !~ '^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$')) then
    raise exception 'el horario no vale: ponlo así, 12:00-16:00'; end if;
  return new;
end $$;
create or replace trigger b_horas before insert or update of horas on negocios for each row execute function trg_horas();
-- Los enlaces los abre la app con un toque: de https:// y nada más («javascript:» y «data:» son código, no una página). El WhatsApp vale también como número. Lo que ya estaba puesto no se mira
create or replace function trg_enlaces() returns trigger language plpgsql set search_path = public as $$
begin
  if jsonb_typeof(new.enlaces) <> 'object' or exists (select 1 from jsonb_each(new.enlaces) e(k, v) where (tg_op = 'INSERT' or v is distinct from old.enlaces->k)
       and (jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 2000 or v #>> '{}' !~ '^(https://[^\s"<>]+|[0-9]{9,15})?$')) then
    raise exception 'ese enlace no vale: tiene que empezar por https:// y no llevar espacios'; end if;
  return new;
end $$;
create or replace trigger b_enlaces before insert or update of enlaces on negocios for each row execute function trg_enlaces();

create table if not exists comandas (
  id          bigint generated always as identity primary key,
  negocio     text not null references negocios(id),
  dia         date not null default (now() at time zone 'Europe/Madrid')::date,
  numero      int not null,                                            -- el que se dice en el mostrador: 1, 2, 3… cada día
  codigo      text not null unique,                                    -- P y seis más: el del QR
  cliente_id  uuid references clientes(id) on delete set null,
  nombre      text,
  estado      text not null default 'recibido' check (estado in ('recibido','preparando','listo','entregado','cancelado','no_recogido')),
  antes       boolean not null default false,                          -- se prepara antes de que llegue
  lineas      jsonb not null,                                          -- [{ref,t,n,p,i,op:[{g,t,n,s}],sel,f}]: como estaba la carta en ese momento
  articulos   int not null,
  suma_cent   int not null, descuento_cent int not null default 0, total_cent int not null check (total_cent >= 0),
  canje       text references canjes(codigo) on delete set null,       -- el cupón o premio que lleva
  nota        text check (length(nota) <= 200),
  para        timestamptz,                                             -- a qué hora lo quiere (vacío: cuanto antes)
  lista_para  timestamptz,                                             -- a qué hora dice la tienda que estará
  aqui        timestamptz,                                             -- el cliente ha dicho «ya estoy aquí»
  cobrado     timestamptz,
  motivo      text,
  clave       uuid not null unique,                                    -- la pone el móvil: si se corta internet y lo repite, no salen dos
  pasos       jsonb not null default '{}',                             -- a qué hora pasó cada cosa
  usuario     uuid,
  creado      timestamptz not null default now(),
  cambio      timestamptz not null default clock_timestamp());
create index if not exists comandas_dia on comandas(negocio, dia, numero);         -- sin «unique»: al recuperar una copia puede volver un pedido con un número que hoy ya se ha dado otra vez, y es peor perderlo que verlo repetido
create index if not exists comandas_vivas on comandas(negocio, estado) where estado in ('recibido','preparando','listo');
create index if not exists comandas_cliente on comandas(cliente_id, id desc);
create index if not exists comandas_cambio on comandas(negocio, cambio desc);
create index if not exists comandas_canje on comandas(canje) where canje is not null;

create or replace function trg_comanda() returns trigger language plpgsql set search_path = public as $$
begin
  new.cambio := clock_timestamp();
  if tg_op = 'INSERT' or new.estado <> old.estado then new.pasos := new.pasos || jsonb_build_object(new.estado, now()); end if;
  return new;
end $$;
create or replace trigger b_comanda before insert or update on comandas for each row execute function trg_comanda();

-- Al borrar la cuenta, sus pedidos se quedan sin nombre (la venta sigue contando). El que no se ha empezado se cancela; el que ya está en cocina se termina, que puede estar pagado.
-- Se van también el cupón que era solo para esa persona y la cuenta con correo que tenían los primeros socios
create or replace function trg_baja_comandas() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update comandas set cliente_id = null, nombre = null, nota = null, motivo = case when estado = 'recibido' then 'Ha borrado su cuenta' else motivo end, estado = case when estado = 'recibido' then 'cancelado' else estado end where cliente_id = new.id;
  update ofertas set activa = false, titulo = 'Cupón de una cuenta borrada', descripcion = null, condiciones = null where cliente_id = new.id;       -- el encargado pudo escribir su nombre: ni en el cupón ni en el historial
  delete from auditoria where accion like '% ofertas' and detalle->>'cliente_id' = new.id::text;
  delete from codigos_app where cliente_id = new.id;
  begin delete from auth.users u where u.id = old.user_id and not exists (select 1 from staff s where s.user_id = u.id);
  exception when others then perform auditar('baja_sesion_sin_borrar', jsonb_build_object('cliente', new.id, 'error', sqlerrm)); end;
  return null;
end $$;
create or replace trigger z_baja_comandas after update of baja on clientes for each row when (new.baja is not null and old.baja is null) execute function trg_baja_comandas();

-- ---------- Cupones que descuentan solos en el pedido ----------
alter table ofertas
  add column if not exists dto_tipo text check (dto_tipo in ('importe','porcentaje','producto')),   -- vacío: el cupón se enseña en caja, como siempre
  add column if not exists dto_valor int check (dto_valor >= 0),           -- importe: céntimos menos · porcentaje: 1 a 100 · producto: a cuánto se queda (0 = gratis)
  add column if not exists dto_minimo int not null default 0,              -- compra mínima, en céntimos
  add column if not exists dto_producto text,                              -- a qué producto (su ref)
  add column if not exists cliente_id uuid references clientes(id) on delete cascade;    -- un cupón para una sola persona
alter table recompensas add column if not exists producto text;            -- el premio es este producto de la carta: se puede meter en el pedido
do $$ begin
  alter table ofertas drop constraint if exists ofertas_segmento_check;
  alter table ofertas add constraint ofertas_segmento_check check (segmento in ('todos','con_ofertas','normal','restaurante','premium','nuevos','dormidos','cumple','cliente'));
  if not exists (select 1 from pg_constraint where conname = 'ofertas_dto') then
    alter table ofertas add constraint ofertas_dto check (dto_tipo is null or (cupon and dto_valor is not null and (dto_tipo <> 'porcentaje' or dto_valor between 1 and 100) and (dto_tipo <> 'importe' or dto_valor > 0) and (dto_tipo <> 'producto' or dto_producto is not null))); end if;
end $$;

-- Las de cada uno: por su tipo, los nuevos (30 días), los que llevan un mes sin venir, la semana del cumpleaños o una sola persona
create or replace function app_ofertas() returns setof ofertas
language sql stable security definer set search_path = public as $$
  select o.* from ofertas o
  left join clientes c on c.id = mi_cliente()
  where o.activa and not o.oculta and o.desde <= hoy() and (o.hasta is null or o.hasta >= hoy()) and (o.caja_ref is null or o.foto_url is not null)
    and (c.id is null or o.negocio = c.club or (c.club <> 'kebab' and o.negocio <> 'kebab'))
    and (o.cliente_id is null or o.cliente_id = c.id)
    and (o.segmento in ('todos', 'cliente')
         or (o.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (o.segmento in ('normal','restaurante','premium') and c.tipo = o.segmento)
         or (o.segmento = 'nuevos' and c.alta > now() - interval '30 days')
         or (o.segmento = 'dormidos' and c.ultima_compra < now() - interval '30 days')
         or (o.segmento = 'cumple' and c.cumple in (select to_char(hoy() - g, 'MM-DD') from generate_series(0, 6) g)))
    and (o.segmento <> 'cliente' or o.cliente_id is not null)
  order by o.destacada desc, o.orden, o.creado desc;
$$;

-- ---------- Las cuentas del pedido: las hace siempre la base. El precio que mande el móvil no cuenta ----------
create or replace function comanda_linea(p_negocio text, l jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare p cat_productos; gs jsonb; g jsonb; o jsonb; ids text[]; fuera text[]; todas text[] := '{}'; ops jsonb := '[]'; n int; pu int; s int; c int; hay int; f text; limpio jsonb := '{}';
        sel jsonb := case when jsonb_typeof(l->'op') = 'object' then l->'op' else '{}'::jsonb end;
begin
  n := case when l->>'n' ~ '^\d{1,2}$' then (l->>'n')::int else 0 end;
  if n not between 1 and 20 then raise exception 'cantidad no válida'; end if;
  select * into p from cat_productos z where z.negocio = p_negocio and z.ref = l->>'ref' and z.activo and exists (select 1 from cat_secciones s where s.negocio = z.negocio and s.ref = z.seccion and s.activa);
  if not found then raise exception 'ese producto ya no está en la carta'; end if;
  fuera := array(select a.que from cat_agotados a where a.negocio = p_negocio and (a.hasta is null or a.hasta >= hoy()));
  if fuera && array['pollo', 'ternera'] then fuera := fuera || 'mixto'::text; end if;                           -- el mixto lleva las dos (igual que en catalogo.js)
  if 'patatas' = any(fuera) then fuera := fuera || array['l-patatas', 'menu-patatas']; end if;                  -- y el taco L y el taco en menú, las patatas
  if p.ref = any(fuera) or p.usa && fuera then raise exception 'se ha agotado: %', p.nombre; end if;
  select z.cent into pu from cat_precio(p) z;
  if pu is null then raise exception 'ese producto no se puede pedir desde la app'; end if;
  gs := cat_grupos_de(p);
  if exists (select 1 from jsonb_object_keys(sel) k where not exists (select 1 from jsonb_array_elements(gs) z where z->>'ref' = k)) then raise exception 'opción no válida en %', p.nombre; end if;
  for g in select value from jsonb_array_elements(gs) loop
    ids := array(select jsonb_array_elements_text(case when jsonb_typeof(sel->(g->>'ref')) = 'array' then sel->(g->>'ref') else '[]' end));
    if cardinality(ids) < (g->>'min')::int then raise exception 'falta elegir «%» en %', g->>'nombre', p.nombre; end if;
    if cardinality(ids) > (g->>'max')::int or (not (g->>'repite')::boolean and (select count(*) <> count(distinct x) from unnest(ids) x)) then raise exception 'has elegido de más en «%»', g->>'nombre'; end if;
    todas := todas || array(select (g->>'ref') || ':' || x from unnest(ids) x);
    if cardinality(ids) > 0 then limpio := limpio || jsonb_build_object(g->>'ref', to_jsonb(ids)); end if;
  end loop;
  for g in select value from jsonb_array_elements(gs) loop
    ids := array(select jsonb_array_elements_text(coalesce(limpio->(g->>'ref'), '[]'))); hay := 0;
    for o in select value from jsonb_array_elements(g->'opciones') loop
      c := (select count(*) from unnest(ids) x where x = o->>'id'); continue when c = 0; hay := hay + c;
      if g->>'tipo' <> 'quita' and o->>'id' = any(fuera) then raise exception 'se ha agotado: %', o->>'nombre'; end if;
      s := coalesce((select v::int from jsonb_each_text(case when jsonb_typeof(o->'segun') = 'object' then o->'segun' else '{}' end) z(k, v) where k = any(todas) limit 1), (o->>'suma')::int, 0);
      pu := pu + s * c;
      ops := ops || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('g', g->>'ref', 't', case when g->>'tipo' = 'quita' then 'Sin ' || lower(o->>'nombre') else o->>'nombre' end, 'n', nullif(c, 1), 's', nullif(s, 0))));
    end loop;
    if hay <> cardinality(ids) then raise exception 'opción no válida en %', p.nombre; end if;
  end loop;
  select z.v into f from jsonb_each_text(p.fotos) z(k, v) where string_to_array(z.k, '+') <@ todas order by cardinality(string_to_array(z.k, '+')) desc limit 1;
  return jsonb_strip_nulls(jsonb_build_object('ref', p.ref, 't', p.nombre, 'n', n, 'p', pu, 'i', pu * n, 'op', nullif(ops, '[]'), 'sel', nullif(limpio, '{}'), 'f', coalesce(f, p.foto_url)));
end $$;

-- Lo que quita un cupón (o un premio, que es un producto a 0 €). Los extras del plato no entran
create or replace function comanda_descuento(p_negocio text, p_tipo text, p_valor int, p_minimo int, p_producto text, p_lineas jsonb, p_suma int) returns int
language plpgsql stable set search_path = public as $$
declare d int;
begin
  if p_suma < coalesce(p_minimo, 0) then return 0; end if;
  if p_tipo = 'importe' then return least(p_valor, p_suma); end if;
  if p_tipo = 'porcentaje' then return floor(p_suma * p_valor / 100.0)::int; end if;
  if not exists (select 1 from jsonb_array_elements(p_lineas) x where x->>'ref' = p_producto) then return 0; end if;
  select z.cent into d from cat_productos p cross join lateral cat_precio(p) z where p.negocio = p_negocio and p.ref = p_producto;
  return greatest(0, coalesce(d, 0) - p_valor);
end $$;

create or replace function ver_comanda(k comandas, p_tienda boolean default false) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('id', k.id, 'numero', k.numero, 'codigo', k.codigo, 'estado', k.estado, 'antes', k.antes, 'lineas', k.lineas, 'articulos', k.articulos,
      'suma', k.suma_cent, 'descuento', nullif(k.descuento_cent, 0), 'total', k.total_cent, 'vale', (select nombre_canje(z) from canjes z where z.codigo = k.canje), 'nota', k.nota, 'para', k.para,
      'lista_para', k.lista_para, 'aqui', k.aqui, 'cobrado', k.cobrado, 'motivo', k.motivo, 'creado', k.creado, 'pasos', k.pasos))
    || case when p_tienda then jsonb_strip_nulls(jsonb_build_object('nombre', coalesce(k.nombre, 'Cliente'), 'telefono', (select telefono from clientes where id = k.cliente_id),
      'veces', (select count(*) from comandas z where z.cliente_id = k.cliente_id and z.estado = 'entregado'), 'plantones', nullif((select count(*) from comandas z where z.cliente_id = k.cliente_id and z.estado = 'no_recogido' and z.creado > now() - interval '180 days'), 0),
      'devuelto', (select nullif(-sum(d.importe_cent), 0) from movimientos m join movimientos d on d.origen = m.id and d.tipo = 'devolucion' where m.negocio = k.negocio and m.ticket = 'app:' || k.codigo and m.tipo = 'compra'))) else '{}'::jsonb end; -- lo que ya se le dio en Tarjetas
$$;

-- Los que nadie ha terminado se cierran solos. Se mira cada vez que alguien abre los pedidos. Uno para la noche no se cierra antes de su hora
create or replace function cierra_comandas(p_negocio text) returns void language plpgsql security definer set search_path = public as $$
begin
  update comandas set estado = 'cancelado', motivo = 'No viniste a por él' where negocio = p_negocio and estado = 'recibido' and not antes and creado < now() - interval '12 hours';
  update comandas set estado = 'cancelado', motivo = 'La tienda no ha podido prepararlo' where negocio = p_negocio and estado = 'recibido' and antes and greatest(creado, coalesce(para, creado)) < now() - interval '45 minutes';
  update comandas set estado = case when cobrado is not null then 'entregado' when estado = 'listo' then 'no_recogido' else 'cancelado' end where negocio = p_negocio and estado in ('preparando', 'listo') and greatest(cambio, coalesce(lista_para, cambio)) < now() - interval '5 hours';
  update canjes set estado = 'anulado' where estado = 'pendiente' and codigo in (select canje from comandas where negocio = p_negocio and canje is not null and estado in ('cancelado', 'no_recogido') and cambio > now() - interval '1 day');
end $$;

-- Lo que necesita saber la app para dejar pedir
create or replace function comandas_como(n negocios) returns jsonb language sql stable set search_path = public as $$
  select jsonb_strip_nulls(jsonb_build_object('modo', n.pedidos, 'pausa', nullif(n.pedidos_pausa, false), 'minutos', n.pedidos_minutos, 'max', n.pedidos_max_cent, 'abierto', abierto(n.horas), 'horas', n.horas,
    'ahora', to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM-DD"T"HH24:MI')));
$$;

create or replace function app_catalogo(p_negocio text, p_version text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n negocios; v cat_versiones; ver text; r jsonb;
begin
  select * into n from negocios where id = p_negocio and estado <> 'oculto';
  if not found then return null; end if;
  select * into v from cat_versiones where negocio = p_negocio;
  ver := coalesce(v.version, 0) || '.' || to_char(hoy(), 'YYMMDD');
  r := jsonb_build_object('version', ver, 'pedidos', comandas_como(n));
  if p_version = ver then return r || '{"igual":true}'; end if;
  return r || jsonb_build_object(
    'secciones', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('ref', s.ref, 'nombre', s.nombre, 'corto', s.corto, 'nota', s.nota, 'foto', s.foto_url, 'combina', nullif(s.combina, '{}'))) order by s.orden, s.id) from cat_secciones s where s.negocio = n.id and s.activa), '[]'::jsonb),
    'grupos', coalesce((select jsonb_object_agg(g.ref, jsonb_build_object('ref', g.ref, 'nombre', g.nombre, 'tipo', g.tipo, 'min', g.min, 'max', g.max, 'repite', g.repite, 'opciones', g.opciones)) from cat_grupos g where g.negocio = n.id), '{}'::jsonb),
    'productos', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('ref', p.ref, 'seccion', p.seccion, 'nombre', p.nombre, 'detalle', p.detalle, 'texto', p.descripcion, 'foto', p.foto_url, 'fotos', nullif(p.fotos, '{}'),
        'precio', h.cent, 'antes', h.antes, 'hasta', h.hasta, 'opciones', nullif(p.opciones, '[]'), 'lleva', nullif(p.lleva, '{}'), 'usa', nullif(p.usa, '{}'), 'saber', p.saber, 'alergenos', p.alergenos,
        'etiquetas', nullif(p.etiquetas, '{}'), 'menu', p.menu)) order by s.orden, p.orden, p.id)
        from cat_productos p join cat_secciones s on s.negocio = p.negocio and s.ref = p.seccion and s.activa cross join lateral cat_precio(p) h where p.negocio = n.id and p.activo), '[]'::jsonb),
    'agotados', coalesce((select jsonb_agg(a.que) from cat_agotados a where a.negocio = n.id and (a.hasta is null or a.hasta >= hoy())), '[]'::jsonb),
    'vendidos', to_jsonb(coalesce(v.vendidos, '{}')));
end $$;

-- Hacer un pedido. p_total es lo que el cliente ha visto: si la carta ha cambiado mientras tanto, se le avisa antes de mandarlo
create or replace function app_comanda(p_club text, p_lineas jsonb, p_clave uuid, p_total int default null, p_nota text default null, p_para timestamptz default null,
                                       p_cupon bigint default null, p_premio bigint default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; n negocios; k comandas; o ofertas; rw recompensas; l jsonb; i int := 0; ls jsonb := '[]'; suma int := 0; arts int := 0; dto int := 0; vale text; cod text; va_antes boolean;
begin
  select * into c from clientes where id = mi_cliente() and baja is null for update;
  if not found or c.club <> p_club then return jsonb_build_object('error', 'Para pedir, crea antes tu cuenta.', 'por', 'cuenta'); end if;
  if p_clave is null then raise exception 'falta la clave del pedido'; end if;
  select * into k from comandas where clave = p_clave;
  if found then if k.cliente_id is distinct from c.id then raise exception 'pedido no válido'; end if; return ver_comanda(k); end if;      -- el móvil lo repite porque no le llegó la respuesta
  perform cierra_comandas(p_club);
  select * into n from negocios where id = p_club;
  if n.pedidos not in ('llegar', 'antes') then return jsonb_build_object('error', case n.pedidos when 'kiosco' then 'Se pide y se paga en el kiosco del local.' else 'Ahora no se puede pedir desde la app.' end, 'por', 'apagado'); end if;
  if n.pedidos_pausa then return jsonb_build_object('error', 'Ahora mismo no podemos coger más pedidos. Prueba dentro de un rato.', 'por', 'pausa'); end if;
  if (select count(*) from comandas where cliente_id = c.id and estado in ('recibido', 'preparando', 'listo')) >= 2 then return jsonb_build_object('error', 'Ya tienes dos pedidos en marcha.', 'por', 'limite'); end if;
  if (select count(*) from comandas where cliente_id = c.id and creado > now() - interval '24 hours') >= 12 then return jsonb_build_object('error', 'Has hecho muchos pedidos hoy. Pide en el mostrador.', 'por', 'limite'); end if;
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) not between 1 and 30 or length(p_lineas::text) > 30000 then return jsonb_build_object('error', 'El pedido está vacío.', 'por', 'vacio'); end if;
  for l in select value from jsonb_array_elements(p_lineas) loop
    begin l := comanda_linea(p_club, l); ls := ls || jsonb_build_array(l); suma := suma + (l->>'i')::int; arts := arts + (l->>'n')::int;
    exception when raise_exception then return jsonb_build_object('error', upper(left(sqlerrm, 1)) || substr(sqlerrm, 2) || '.', 'por', 'linea', 'linea', i); end;
    i := i + 1;
  end loop;
  if suma > n.pedidos_max_cent then return jsonb_build_object('error', 'Para un pedido tan grande, habla antes con la tienda.', 'por', 'maximo'); end if;
  -- el cupón o el premio: cuánto quita
  if p_cupon is not null then
    select * into o from app_ofertas() x where x.id = p_cupon and x.cupon and x.dto_tipo is not null and x.negocio = p_club;
    if not found then return jsonb_build_object('error', 'Ese cupón ya no está.', 'por', 'cupon'); end if;
    dto := comanda_descuento(p_club, o.dto_tipo, o.dto_valor, o.dto_minimo, o.dto_producto, ls, suma);
    if dto = 0 then return jsonb_build_object('error', case when suma < o.dto_minimo then 'Ese cupón es para pedidos de ' || replace(to_char(o.dto_minimo / 100.0, 'FM9990.00'), '.', ',') || ' € o más.' else 'Ese cupón no vale para lo que has pedido.' end, 'por', 'cupon'); end if;
  elsif p_premio is not null then
    select * into rw from recompensas where id = p_premio and producto is not null and negocio = p_club;
    if not found then return jsonb_build_object('error', 'Ese premio se pide en el mostrador.', 'por', 'cupon'); end if;
    dto := comanda_descuento(p_club, 'producto', 0, 0, rw.producto, ls, suma);
    if dto = 0 then return jsonb_build_object('error', 'Añade antes al pedido: ' || rw.nombre || '.', 'por', 'cupon'); end if;
  end if;
  if p_total is not null and p_total <> suma - dto then return jsonb_build_object('error', 'El precio ha cambiado.', 'por', 'precio', 'lineas', ls, 'total', suma - dto); end if;
  -- quien ha dejado dos sin recoger, desde entonces pide «al llegar»
  va_antes := n.pedidos = 'antes' and (select count(*) from comandas where cliente_id = c.id and estado = 'no_recogido' and creado > now() - interval '180 days') < 2;
  if va_antes and abierto(n.horas, coalesce(p_para, now())) = false then return jsonb_build_object('error', 'A esa hora está cerrado.', 'por', 'cerrado'); end if;
  if va_antes and p_para is not null and p_para not between now() + make_interval(mins => n.pedidos_minutos - 2) and now() + interval '24 hours' then return jsonb_build_object('error', 'Elige otra hora.', 'por', 'hora'); end if;
  -- y se aparta al final, cuando ya no puede fallar nada más
  begin
    if p_cupon is not null then vale := app_activar(p_cupon)->>'codigo'; elsif p_premio is not null then vale := app_canjear(p_premio)->>'codigo'; end if;
  exception when raise_exception then return jsonb_build_object('error', upper(left(sqlerrm, 1)) || substr(sqlerrm, 2) || '.', 'por', 'cupon'); end;
  if vale is not null and exists (select 1 from comandas where canje = vale and estado in ('recibido', 'preparando', 'listo')) then return jsonb_build_object('error', 'Eso ya lo llevas en otro pedido.', 'por', 'cupon'); end if;
  if p_premio is not null and p_cupon is null then update canjes set expira = now() + interval '14 hours' where codigo = vale; end if;
  perform pg_advisory_xact_lock(hashtextextended('comanda:' || p_club, 0));
  loop cod := 'P' || codigo_canje(); exit when not exists (select 1 from comandas where codigo = cod); end loop;
  insert into comandas(negocio, numero, codigo, cliente_id, nombre, antes, lineas, articulos, suma_cent, descuento_cent, total_cent, canje, nota, para, clave)
  values (p_club, coalesce((select max(numero) from comandas where negocio = p_club and dia = hoy()), 0) + 1, cod, c.id, c.nombre, va_antes, ls, arts, suma, dto, suma - dto, vale,
          nullif(left(trim(regexp_replace(left(coalesce(p_nota, ''), 1000), '\s+', ' ', 'g')), 200), ''), case when va_antes then p_para end, p_clave) returning * into k;
  return ver_comanda(k);
end $$;

create or replace function app_comandas() returns jsonb language plpgsql security definer set search_path = public as $$
declare c uuid := mi_cliente();
begin
  if c is null then return '[]'; end if;
  perform cierra_comandas((select club from clientes where id = c));
  return coalesce((select jsonb_agg(ver_comanda(k) order by k.id desc) from (select * from comandas where cliente_id = c order by id desc limit 30) k), '[]'::jsonb);
end $$;
create or replace function app_comanda_ver(p_id bigint) returns jsonb language sql stable security definer set search_path = public as $$
  select ver_comanda(k) from comandas k where k.id = p_id and k.cliente_id = mi_cliente();
$$;
create or replace function app_comanda_cancela(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare k comandas;
begin
  perform 1 from clientes where id = mi_cliente() for update;
  select * into k from comandas where id = p_id and cliente_id = mi_cliente() for update;
  if not found then raise exception 'ese pedido no está'; end if;
  if k.estado = 'cancelado' then return ver_comanda(k); end if;
  if k.estado <> 'recibido' then raise exception 'ya lo están preparando: díselo al personal'; end if;
  update comandas set estado = 'cancelado', motivo = 'Lo has cancelado tú' where id = k.id returning * into k;
  update canjes set estado = 'anulado' where codigo = k.canje and estado = 'pendiente';
  return ver_comanda(k);
end $$;
create or replace function app_comanda_aqui(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare k comandas;
begin
  update comandas set aqui = coalesce(aqui, now()) where id = p_id and cliente_id = mi_cliente() and estado in ('recibido', 'preparando', 'listo') returning * into k;
  if not found then raise exception 'ese pedido no está'; end if;
  return ver_comanda(k);
end $$;

-- ---------- La tienda ----------
-- p_marca: la que devolvió la vez anterior. Si no ha cambiado nada, contesta con dos palabras
create or replace function caja_comandas(p_negocio text, p_marca text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare n negocios; m text; r jsonb;
begin
  if not puede(p_negocio, 'pedidos') then raise exception 'sin permiso'; end if;
  perform cierra_comandas(p_negocio);
  select * into n from negocios where id = p_negocio;
  m := coalesce(to_char((select max(cambio) from comandas where negocio = p_negocio) at time zone 'UTC', 'YYMMDDHH24MISSUS'), '0') || '.' || coalesce((select version from cat_versiones where negocio = p_negocio), 0) || '.' || n.pedidos || n.pedidos_pausa || n.pedidos_minutos || '.' || hoy()
    || coalesce((select '.' || max(fecha) from movimientos where negocio = p_negocio and tipo = 'devolucion'), '');
  if m = p_marca then return jsonb_build_object('marca', m, 'igual', true); end if;
  r := jsonb_build_object('marca', m, 'pedidos', comandas_como(n), 'agotados', coalesce((select jsonb_agg(jsonb_build_object('que', a.que, 'hasta', a.hasta)) from cat_agotados a where a.negocio = n.id and (a.hasta is null or a.hasta >= hoy())), '[]'::jsonb),
    'vivas', coalesce((select jsonb_agg(ver_comanda(k, true) order by k.id) from comandas k where k.negocio = p_negocio and k.estado in ('recibido', 'preparando', 'listo')), '[]'::jsonb),
    'hechas', coalesce((select jsonb_agg(ver_comanda(k, true) order by k.cambio desc) from (select * from comandas where negocio = p_negocio and estado not in ('recibido', 'preparando', 'listo') and cambio > now() - interval '18 hours' order by cambio desc limit 40) k), '[]'::jsonb));
  return r;
end $$;
create or replace function caja_comanda_ver(p_negocio text, p_codigo text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not puede(p_negocio, 'pedidos') then raise exception 'sin permiso'; end if;
  return (select ver_comanda(k, true) from comandas k where k.negocio = p_negocio and k.codigo = upper(trim(p_codigo)));
end $$;

-- Cobrado: si el club tiene los puntos encendidos, la compra se apunta sola con el número del pedido (así nunca suma dos veces) y le sale en sus tickets
create or replace function comanda_cobra(k comandas) returns void language plpgsql security definer set search_path = public as $$
declare t text;
begin
  perform set_config('club.comanda', 'si', true);
  select codigo into t from tarjetas where cliente_id = k.cliente_id and estado = 'activa' order by asignada desc limit 1;
  if t is not null and k.total_cent > 0 and (select suma_puntos from negocios where id = k.negocio) then
    perform caja_compra(t, k.total_cent, 'app:' || k.codigo, 0, k.negocio);
    begin perform caja_ticket('app:' || k.codigo, jsonb_build_object('n', k.numero::text, 'total', k.total_cent, 'cupon', k.descuento_cent,
        'l', (select jsonb_agg(jsonb_build_object('n', (x->>'t') || coalesce(' · ' || (select string_agg(y->>'t', ', ') from jsonb_array_elements(x->'op') y), ''), 'q', (x->>'n')::int, 'p', (x->>'p')::int, 'i', (x->>'i')::int)) from jsonb_array_elements(k.lineas) x)), k.negocio);
    exception when raise_exception then perform auditar('comanda_sin_ticket', jsonb_build_object('comanda', k.id, 'error', sqlerrm)); end;
  else update clientes set ultima_compra = now() where id = k.cliente_id; end if;
  perform set_config('club.comanda', '', true);
end $$;

-- cobrar: ha pagado y pasa a cocina · aceptar: se hace antes de que llegue · listo · entregar · cancelar · no_viene · atras: me he equivocado
create or replace function caja_comanda(p_id bigint, p_accion text, p_minutos int default null, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k comandas; v comandas; z canjes; m int; r jsonb;
begin
  select * into k from comandas where id = p_id;
  if not found or not puede(k.negocio, 'pedidos') then raise exception 'sin permiso'; end if;
  perform 1 from clientes where id = k.cliente_id for update;                                             -- siempre primero el cliente, luego lo suyo
  select * into k from comandas where id = p_id for update; v := k;
  m := least(greatest(coalesce(p_minutos, (select pedidos_minutos from negocios where id = k.negocio)), 1), 180);
  if p_accion = 'cobrar' then
    if k.cobrado is not null then return ver_comanda(k, true); end if;
    if k.estado not in ('recibido', 'preparando', 'listo') then raise exception 'ese pedido ya está cerrado'; end if;
    k.cobrado := now(); if k.estado = 'recibido' then k.estado := 'preparando'; k.lista_para := now() + make_interval(mins => m); end if;
  elsif p_accion = 'aceptar' then
    if k.estado = 'preparando' then return ver_comanda(k, true); end if;
    if k.estado <> 'recibido' then raise exception 'ese pedido ya está cerrado'; end if;
    k.estado := 'preparando'; k.lista_para := greatest(now() + make_interval(mins => m), k.para);
  elsif p_accion = 'minutos' then
    if k.estado <> 'preparando' then raise exception 'ese pedido no se está preparando'; end if; k.lista_para := now() + make_interval(mins => m);
  elsif p_accion = 'listo' then
    if k.estado = 'listo' then return ver_comanda(k, true); end if;
    if k.estado <> 'preparando' then raise exception 'ese pedido no se está preparando'; end if; k.estado := 'listo';
  elsif p_accion = 'entregar' then
    if k.estado = 'entregado' then return ver_comanda(k, true); end if;
    if k.estado not in ('recibido', 'preparando', 'listo') then raise exception 'ese pedido ya está cerrado'; end if; k.estado := 'entregado'; k.cobrado := coalesce(k.cobrado, now());
  elsif p_accion in ('cancelar', 'no_viene') then
    if k.estado in ('cancelado', 'no_recogido') then return ver_comanda(k, true); end if;
    if k.estado = 'entregado' or (p_accion = 'no_viene' and (k.cobrado is not null or not k.antes)) then raise exception 'ese pedido ya está cobrado'; end if;
    k.estado := case when p_accion = 'no_viene' then 'no_recogido' else 'cancelado' end; k.motivo := coalesce(nullif(left(trim(p_motivo), 100), ''), case when p_accion = 'cancelar' then 'Lo ha cancelado la tienda' end);
  elsif p_accion = 'atras' then
    if k.estado = 'listo' then k.estado := 'preparando';
    elsif k.estado = 'entregado' and k.cambio > now() - interval '30 minutes' then k.estado := 'listo';
    elsif k.estado = 'preparando' and k.cobrado is null then k.estado := 'recibido'; k.lista_para := null;
    else raise exception 'eso ya no se puede deshacer'; end if;
  else raise exception 'acción desconocida'; end if;
  if k.cobrado is not null and v.cobrado is null and k.canje is not null then
    perform set_config('club.comanda', 'si', true); r := caja_entregar_canje(k.canje, k.negocio); perform set_config('club.comanda', '', true);
    if not coalesce((r->>'ok')::boolean, false) then      -- lo ha gastado en otro sitio o ya no le llegan los puntos: el pedido vuelve a su precio y la tienda lo ve antes de cobrar
      update comandas set canje = null, descuento_cent = 0, total_cent = suma_cent where id = k.id returning * into k;
      return ver_comanda(k, true) || jsonb_build_object('aviso', 'El vale de este pedido ya no sirve. Ahora son ' || replace(to_char(k.total_cent / 100.0, 'FM9990.00'), '.', ',') || ' €.');
    end if;
  end if;
  update comandas set estado = k.estado, cobrado = k.cobrado, lista_para = k.lista_para, motivo = k.motivo, usuario = auth.uid() where id = k.id returning * into k;
  if k.cobrado is not null and v.cobrado is null then perform comanda_cobra(k); perform cat_mira_vendidos(k.negocio); end if;
  if k.estado in ('cancelado', 'no_recogido') then
    if k.canje is not null then
      select * into z from canjes where codigo = k.canje for update;
      update canjes set estado = 'anulado' where codigo = k.canje;                                           -- el cupón lo puede usar otra vez
      if z.estado = 'entregado' and z.recompensa_id is not null then                                         -- y si era un premio, le vuelven los puntos
        update clientes set puntos = puntos + z.puntos where id = z.cliente_id and baja is null;
        if found then insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario) values (z.cliente_id, k.negocio, 'ajuste', z.puntos, 'Premio devuelto', auth.uid()); end if;
        update recompensas set stock = stock + 1 where id = z.recompensa_id;
      end if;
    end if;
    perform set_config('club.comanda', 'si', true);
    if v.cobrado is not null and exists (select 1 from movimientos m where m.negocio = k.negocio and m.ticket = 'app:' || k.codigo and m.tipo = 'compra'
        and m.importe_cent > (select coalesce(-sum(d.importe_cent), 0) from movimientos d where d.origen = m.id and d.tipo = 'devolucion')) then      -- lo que quede por devolver: puede que en Tarjetas ya se haya devuelto una parte, o todo
      perform caja_devolucion('app:' || k.codigo, null, 'app:' || k.codigo || ':dev', k.negocio); end if;
    perform set_config('club.comanda', '', true);
    perform auditar('comanda_' || k.estado, jsonb_build_object('comanda', k.id, 'numero', k.numero, 'total', k.total_cent, 'cobrado', v.cobrado is not null, 'motivo', k.motivo));
  end if;
  return ver_comanda(k, true);
end $$;

-- p_hasta: hoy (vuelve solo mañana) · siempre (hasta que se diga) · no (ya hay)
create or replace function caja_agotado(p_negocio text, p_que text, p_hasta text default 'hoy') returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not puede(p_negocio, 'agotar') then raise exception 'sin permiso'; end if;
  if p_hasta = 'no' then delete from cat_agotados where negocio = p_negocio and que = p_que;
  elsif p_hasta in ('hoy', 'siempre') then
    if not exists (select 1 from cat_productos where negocio = p_negocio and (ref = p_que or p_que = any(usa) or exists (select 1 from jsonb_array_elements(opciones) g where g->'opciones' @> jsonb_build_array(jsonb_build_object('id', p_que)))))
       and not exists (select 1 from cat_grupos where negocio = p_negocio and opciones @> jsonb_build_array(jsonb_build_object('id', p_que))) then raise exception 'eso no está en la carta'; end if;
    insert into cat_agotados(negocio, que, hasta, usuario) values (p_negocio, p_que, case when p_hasta = 'hoy' then hoy() end, auth.uid())
    on conflict (negocio, que) do update set hasta = excluded.hasta, usuario = excluded.usuario, creado = now();
  else raise exception 'acción desconocida'; end if;
  perform auditar('agotado', jsonb_build_object('negocio', p_negocio, 'que', p_que, 'hasta', p_hasta));
  return coalesce((select jsonb_agg(jsonb_build_object('que', a.que, 'hasta', a.hasta)) from cat_agotados a where a.negocio = p_negocio and (a.hasta is null or a.hasta >= hoy())), '[]'::jsonb);
end $$;
create or replace function caja_comandas_pausa(p_negocio text, p_pausa boolean, p_minutos int default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare n negocios;
begin
  if not puede(p_negocio, 'pausa') then raise exception 'sin permiso'; end if;
  update negocios set pedidos_pausa = coalesce(p_pausa, pedidos_pausa), pedidos_minutos = least(greatest(coalesce(p_minutos, pedidos_minutos), 1), 180) where id = p_negocio returning * into n;
  return comandas_como(n);
end $$;

-- «Más pedidos»: solo con pedidos de verdad. Hace falta que lo hayan pedido cinco personas distintas en 30 días. Se mira una vez al día
create or replace function cat_mira_vendidos(p_negocio text) returns void language plpgsql security definer set search_path = public as $$
begin
  update cat_versiones set vendidos_dia = hoy(), version = version + 1, vendidos = array(select x->>'ref' from comandas c cross join lateral jsonb_array_elements(c.lineas) x
      join cat_productos p on p.negocio = c.negocio and p.ref = x->>'ref' and p.activo and p.seccion not in ('bebidas', 'extras')
      where c.negocio = p_negocio and c.cobrado is not null and c.estado <> 'cancelado' and c.creado > now() - interval '30 days' group by 1 having count(distinct c.cliente_id) >= 5 order by sum((x->>'n')::int) desc limit 6)
  where negocio = p_negocio and vendidos_dia is distinct from hoy();
end $$;

-- ---------- El encargado ----------
create or replace function admin_ventas(p_negocio text, p_dias int default 30) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare d date := hoy() - least(greatest(coalesce(p_dias, 30), 1), 730) + 1;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  if p_negocio <> 'kebab' then   -- el súper no tiene pedidos: son las compras de sus socios, con el detalle que manda la caja
    return (with v as (select m.id, m.tipo, m.cliente_id, m.importe_cent, m.fecha at time zone 'Europe/Madrid' f from movimientos m where m.negocio = p_negocio and m.tipo in ('compra', 'devolucion') and m.fecha >= d::timestamp at time zone 'Europe/Madrid'), c as (select * from v where tipo = 'compra')
      select jsonb_build_object('desde', d, 'cobrados', (select count(*) from c), 'vendido', (select coalesce(sum(importe_cent), 0) from v), 'medio', (select coalesce(round(avg(importe_cent)), 0) from c), 'clientes', (select count(distinct cliente_id) from c),
        'repiten', (select count(*) from (select cliente_id from c group by 1 having count(distinct f::date) > 1) z),
        'dias', coalesce((select jsonb_agg(jsonb_build_object('d', dia, 'n', n, 'c', cent) order by dia) from (select f::date dia, count(*) filter (where tipo = 'compra') n, sum(importe_cent) cent from v group by 1) z), '[]'::jsonb),
        'horas', coalesce((select jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h) from (select extract(hour from f)::int h, count(*) n from c group by 1) z), '[]'::jsonb),
        'productos', coalesce((select jsonb_agg(jsonb_build_object('ref', ref, 't', t, 'n', n, 'c', cent) order by n desc, cent desc) from (
            select coalesce(nullif(x->>'e', ''), x->>'n') ref, min(x->>'n') t, sum(case when x->>'kg' = 'true' then 1 else greatest(1, round((x->>'q')::numeric)) end)::int n, sum((x->>'i')::int - coalesce((x->>'o')::int, 0)) cent
            from c join tickets t on t.movimiento_id = c.id cross join lateral jsonb_array_elements(t.detalle->'l') x group by 1 order by 3 desc, 4 desc limit 30) z), '[]'::jsonb)));
  end if;
  -- neto: lo cobrado menos lo que se haya devuelto después en «Tarjetas», como en las ventas del súper
  return (with c as (select * from comandas where negocio = p_negocio and dia >= d), dv as (select m.ticket, -sum(x.importe_cent)::int dev from movimientos x join movimientos m on m.id = x.origen where x.negocio = p_negocio and x.tipo = 'devolucion' group by 1),
      v as (select c.*, total_cent - coalesce(dev, 0) neto from c left join dv on ticket = 'app:' || codigo where cobrado is not null and estado not in ('cancelado', 'no_recogido'))
    select jsonb_build_object('desde', d, 'pedidos', (select count(*) from c), 'cobrados', (select count(*) from v), 'cancelados', (select count(*) from c where estado = 'cancelado'), 'no_recogidos', (select count(*) from c where estado = 'no_recogido'),
      'vendido', (select coalesce(sum(neto), 0) from v), 'medio', (select coalesce(round(avg(neto)), 0) from v), 'clientes', (select count(distinct cliente_id) from v),
      'repiten', (select count(*) from (select cliente_id from v where cliente_id is not null group by 1 having count(*) > 1) z), 'con_cupon', (select count(*) from v where canje is not null), 'descontado', (select coalesce(sum(descuento_cent), 0) from v),
      'dias', coalesce((select jsonb_agg(jsonb_build_object('d', dia, 'n', n, 'c', cent) order by dia) from (select dia, count(*) n, sum(neto) cent from v group by 1) z), '[]'::jsonb),
      'horas', coalesce((select jsonb_agg(jsonb_build_object('h', h, 'n', n) order by h) from (select extract(hour from creado at time zone 'Europe/Madrid')::int h, count(*) n from v group by 1) z), '[]'::jsonb),
      'productos', coalesce((select jsonb_agg(jsonb_build_object('ref', ref, 't', t, 'n', n, 'c', cent, 'f', (select foto_url from cat_productos p where p.negocio = p_negocio and p.ref = z.ref)) order by n desc, cent desc) from (select x->>'ref' ref, min(x->>'t') t, sum((x->>'n')::int) n, sum((x->>'i')::int) cent from v cross join lateral jsonb_array_elements(v.lineas) x group by 1 order by 3 desc limit 30) z), '[]'::jsonb)));
end $$;
create or replace function admin_comandas(p_negocio text, p_dia date default null, p_antes bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  perform cierra_comandas(p_negocio);
  return coalesce((select jsonb_agg(ver_comanda(k, true) order by k.id desc) from (select * from comandas where negocio = p_negocio and (p_dia is null or dia = p_dia) and (p_antes is null or id < p_antes) order by id desc limit 50) k), '[]'::jsonb);
end $$;

-- Aviso al móvil del cliente cuando cambia su pedido. Solo lo usa la función del servidor
create or replace function destinatarios_comanda(p_id bigint) returns table(endpoint text, p256dh text, auth text, negocio text, numero int, estado text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth, k.negocio, k.numero, k.estado from comandas k join push_subs s on s.cliente_id = k.cliente_id where k.id = p_id and k.estado in ('preparando', 'listo', 'cancelado');
$$;

-- =====================================================================
-- 3. LO DE ANTES, AMPLIADO
-- =====================================================================
-- Cargar números de tarjeta. Los de la serie «kebab-movil» son del Kebab, no están impresos y se dan en la app: los mismos tienen que estar cargados en el kiosco.
-- En esos se mira también la cifra de control: el del móvil no lo ha leído antes ningún lector, y con uno mal copiado el cliente no sumaría nunca. El que ya estaba, de plástico o del móvil, se queda como está
create or replace function admin_importar_tarjetas(p_codigos text[], p_serie text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x text; ok int := 0; dup int := 0; malos text[] := '{}'; es_movil boolean := p_serie = 'kebab-movil'; s text := case when p_serie = 'kebab-movil' then 'kebab' else p_serie end;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cargar tarjetas', 0));   -- dos con la misma lista en otro orden se esperaban el uno al otro, y uno acababa en error
  foreach x in array coalesce(p_codigos, '{}') loop
    x := regexp_replace(coalesce(x, ''), '\D', '', 'g');
    if x !~ '^[0-9]{13}$' or (es_movil and (x !~ '^963' or right(x, 1) <> cifra_control(left(x, 12)))) then malos := malos || x; continue; end if;
    insert into tarjetas(codigo, serie, movil) values (x, s, es_movil) on conflict do nothing;
    if found then ok := ok + 1; else dup := dup + 1; end if;
  end loop;
  perform auditar('importar_tarjetas', jsonb_build_object('serie', p_serie, 'nuevas', ok));
  return jsonb_build_object('nuevas', ok, 'repetidas', dup, 'revisar', malos);
end $$;

-- Hacerse la cuenta: con los puntos encendidos; con ellos apagados, para poder pedir o para tener la tarjeta en el móvil.
-- Con tarjeta_movil, el número no se inventa: sale de los que el encargado ha cargado para los móviles, que son los que conoce el kiosco.
-- Esos números se acaban, y abrir una sesión nueva es gratis: con teléfonos inventados se podía vaciar la lista en un minuto. Por eso hay un tope para todos, el doble de lo que trae un sábado muy bueno
create or replace function app_alta(p_nombre text, p_telefono text, p_acepta_datos boolean, p_acepta_ofertas boolean default false,
                                    p_cumple text default null, p_club text default 'supermercado', p_codigo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes; n negocios; cod text; freno text;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  select x.* into n from negocios x join reglas r on r.negocio = x.id where x.id = p_club and (x.suma_puntos or x.tarjeta_movil or x.pedidos in ('llegar', 'antes'));
  if not found then return jsonb_build_object('error', 'Este club todavía no está abierto.'); end if;
  if not coalesce(p_acepta_datos, false) then return jsonb_build_object('error', 'Falta tu permiso para guardar tus datos.'); end if;
  if length(trim(coalesce(p_nombre,''))) not between 2 and 60 then return jsonb_build_object('error', 'Escribe tu nombre.'); end if;
  if tel !~ '^[6789][0-9]{8}$' then return jsonb_build_object('error', 'Escribe un teléfono de 9 cifras.'); end if;
  if p_cumple is not null and p_cumple !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then return jsonb_build_object('error', 'Revisa el cumpleaños.'); end if;
  freno := frena_intentos(null, false, p_club);
  if freno is not null then return jsonb_build_object('error', freno); end if;   -- desde aquí, las altas de este móvil van de una en una
  if mi_cliente() is not null then return jsonb_build_object('error', 'Este móvil ya tiene una cuenta abierta.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('alta:' || p_club || ':' || tel, 0));   -- y las del mismo teléfono también: la segunda se encuentra con la primera ya hecha
  if exists(select 1 from clientes where telefono = tel and club = p_club) then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Ese teléfono ya tiene ' || case p_club when 'kebab' then 'cuenta. Toca «Ya tengo cuenta».' else 'tarjeta. Toca «Ya soy socio».' end);
  end if;
  if p_codigo is not null then
    perform 1 from tarjetas where codigo = p_codigo and serie = 'kebab' and p_club = 'kebab' and estado = 'disponible' and not movil for update;   -- los del móvil no se eligen: los da la base
    if not found then
      insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
      return jsonb_build_object('error', 'Esa tarjeta no se puede usar. Pregunta en el ' || case p_club when 'kebab' then 'Kebab.' else 'mostrador.' end); end if;
  elsif n.tarjeta_movil and p_club = 'kebab' then
    perform pg_advisory_xact_lock(hashtextextended('altas:kebab', 0));
    if (select count(*) filter (where asignada > now() - interval '1 hour') >= 120 or count(*) >= 500 from tarjetas where movil and asignada > now() - interval '1 day') then
      return jsonb_build_object('error', 'Ahora mismo se está apuntando mucha gente. Prueba más tarde.', 'por', 'espera'); end if;
    cod := numero_movil();
    if cod is null then return jsonb_build_object('error', 'Ahora no quedan tarjetas para el móvil. Prueba otro día.', 'por', 'sin_tarjetas'); end if;
  end if;
  insert into clientes(nombre, telefono, tipo, club, cumple, acepta_datos, acepta_ofertas, consent_fecha, ofertas_fecha, textos_version, bienvenida_pendiente)
  values (trim(p_nombre), tel, 'normal', p_club, p_cumple, true, coalesce(p_acepta_ofertas,false), now(), now(), '2026-12',
          (select puntos_bienvenida from reglas where negocio = p_club)) returning * into c;
  if coalesce(p_codigo, cod) is not null then
    update tarjetas set estado = 'activa', cliente_id = c.id, asignada = now() where codigo = coalesce(p_codigo, cod);
  else
    loop
      cod := codigo_digital(p_club);
      insert into tarjetas(codigo, serie, estado, inventada, cliente_id, asignada) values (cod, p_club, 'activa', true, c.id, now()) on conflict do nothing;
      exit when found;
    end loop;
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  insert into intentos_vincular(user_id) values (auth.uid());   -- las altas también cuentan: con una sola sesión se podía apuntar y borrar sin parar, y llenar la base
  return resumen_cliente(c);
end $$;

-- Activar un cupón: como antes, después de la primera compra. Los que el encargado pone «para nuevos» valen ya en la primera
create or replace function app_activar(p_oferta bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; o ofertas; k canjes; cod text;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  select * into o from app_ofertas() x where x.id = p_oferta and x.cupon and x.negocio = c.club;
  if not found then raise exception 'esa oferta ya no está'; end if;
  if c.ultima_compra is null and o.segmento not in ('nuevos', 'cliente') then raise exception 'los cupones se activan después de tu primera compra'; end if;
  select * into k from canjes where cliente_id = c.id and oferta_id = o.id and estado <> 'anulado';
  if found and k.estado = 'entregado' then raise exception 'ya has usado este cupón'; end if;
  if found then
    update canjes set expira = ((o.hasta + 1)::timestamp at time zone 'Europe/Madrid') where codigo = k.codigo;
  else
    loop cod := codigo_canje(); exit when not exists(select 1 from canjes where codigo = cod); end loop;
    insert into canjes(codigo, cliente_id, oferta_id, puntos, expira)
    values (cod, c.id, o.id, 0, ((o.hasta + 1)::timestamp at time zone 'Europe/Madrid')) returning * into k;
    update ofertas set clics = clics + 1 where id = o.id;
  end if;
  return jsonb_build_object('codigo', k.codigo, 'nombre', nombre_canje(k));
end $$;

-- El lector de la caja: además de tarjetas y premios, entiende el QR de un pedido
create or replace function caja_identificar(p_codigo text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; k canjes; est text; x bigint;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if upper(trim(p_codigo)) ~ '^P[A-Z2-9]{6}$' then
    select id into x from comandas where codigo = upper(trim(p_codigo)) and negocio = p_negocio;
    return case when x is null then jsonb_build_object('tipo', 'desconocido') else jsonb_build_object('tipo', 'pedido', 'id', x, 'codigo', upper(trim(p_codigo))) end;
  end if;
  select * into k from canjes where codigo = upper(trim(p_codigo));
  if found then
    if (select club from clientes where id = k.cliente_id) <> p_negocio then return jsonb_build_object('tipo','desconocido'); end if;
    est := estado_canje(k);
    if est = 'pendiente' and not k.cobrado and k.recompensa_id is not null then
      if (select puntos from clientes where id = k.cliente_id) < k.puntos then est := 'sin_puntos';
      elsif (select stock from recompensas where id = k.recompensa_id) <= 0 then est := 'agotado'; end if;
    end if;
    return jsonb_build_object('tipo','canje','codigo',k.codigo,'estado',est,
      'recompensa',nombre_canje(k),'puntos',k.puntos,'entregado',k.entregado,'cupon',k.oferta_id is not null,
      'condiciones',(select condiciones from ofertas where id = k.oferta_id));
  end if;
  select * into t from tarjetas where codigo = trim(p_codigo);
  if not found or (t.serie = 'kebab') <> (p_negocio = 'kebab') then return jsonb_build_object('tipo','desconocido'); end if;
  if t.estado = 'bloqueada' then return jsonb_build_object('tipo','bloqueada','codigo',t.codigo); end if;
  if t.estado = 'disponible' then return jsonb_build_object('tipo','nueva','codigo',t.codigo,'serie',t.serie); end if;
  select * into c from clientes where id = t.cliente_id;
  return jsonb_build_object('tipo','cliente','codigo',t.codigo,'cliente',resumen_cliente(c,p_negocio));
end $$;

-- Quien no trae el código: por su nombre (desde el principio de una palabra) o por su teléfono, entero o las 4 últimas cifras. Ocho como mucho, primero los últimos en apuntarse, y del teléfono solo se ve el final.
-- Con tope, 60 veces por hora y 200 al día cada trabajador: nadie se va a llevar la lista de clientes a base de probar.
-- En el Kebab con el kiosco, 20 y 40, y queda apuntado quién ha mirado a quién: allí se paga con el número, y lo que se gasta no pasa por aquí
create or replace function caja_buscar(p_texto text, p_negocio text default 'supermercado') returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := trim(left(coalesce(p_texto, ''), 60)); q text := translate(lower(t), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc'); tel text := normalizar_tel(t); es_tel boolean := t ~ '^[0-9 +().-]+$'; yo text := 'buscar:' || auth.uid(); hora int; dia int; r jsonb;
  kio boolean := p_negocio = 'kebab' and not exists(select 1 from negocios where id = 'kebab' and (suma_puntos or pedidos in ('llegar', 'antes')));
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if (es_tel and length(tel) < 4) or length(replace(q, ' ', '')) < 3 then return '[]'; end if;
  perform pg_advisory_xact_lock(hashtextextended(yo, 0));   -- de una en una: pidiendo treinta a la vez se saltaba el tope
  select count(*) filter (where fecha > now() - interval '1 hour'), count(*) into hora, dia from intentos_vincular where telefono = yo and fecha > now() - interval '1 day';
  if hora >= (case when kio then 20 else 60 end) or dia >= (case when kio then 40 else 200 end) then raise exception 'has buscado muchas veces: pide su código o prueba más tarde'; end if;
  insert into intentos_vincular(telefono) values (yo);
  select coalesce(jsonb_agg(x), '[]') into r from (
    select j.codigo, trim(c.nombre || ' ' || coalesce(c.apellidos, '')) nombre, coalesce(right(c.telefono, 3), '') fin
    from clientes c join lateral (select codigo from tarjetas where cliente_id = c.id and estado = 'activa' order by asignada desc limit 1) j on true
    where c.club = p_negocio and c.baja is null and case when es_tel then right(c.telefono, length(tel)) = tel
      else not exists(select 1 from unnest(string_to_array(q, ' ')) w -- cada palabra, en el orden que se escriba: vale «lopez ana»
                      where position(' ' || w in ' ' || translate(lower(c.nombre || ' ' || coalesce(c.apellidos, '')), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc')) = 0) end
    order by c.alta desc limit 8) x;
  if kio and r <> '[]' then perform auditar('cliente_buscado', (select jsonb_build_object('motivo', 'salen ' || count(*), 'clientes', jsonb_agg(t.cliente_id)) from jsonb_array_elements(r) e join tarjetas t on t.codigo = e->>'codigo')); end if;
  return r;
end $$;

-- Lo que ese cliente suele llevar, para apuntarlo en su lista con un toque: lo que sale en dos tickets suyos o más de los últimos 6 meses.
-- Con otras mayúsculas, tildes o espacios es el mismo producto, y sale escrito como en su último ticket. No son para apuntar la bolsa ni lo que la caja cobró sin decir qué era («Bazar»)
create or replace function app_habituales() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('n', regexp_replace(n, '\s+', ' ', 'g'), 'veces', veces) order by veces desc, ultima desc, n), '[]'::jsonb)
  from (select (array_agg(n order by creado desc))[1] n, count(distinct movimiento_id) veces, max(creado) ultima
        from (select t.movimiento_id, t.creado, l->>'n' n, translate(lower(l->>'n'), E'áàâäéèêëíìîïóòôöúùûüñç \t\u00a0', 'aaaaeeeeiiiioooouuuunc') k
              from tickets t cross join lateral jsonb_array_elements(t.detalle->'l') l where t.cliente_id = mi_cliente() and t.creado > now() - interval '6 months' offset 0) x   -- offset 0: que cada nombre se arregle una sola vez
        where k not in ('producto', 'bazar', 'alimentacion', 'perfume', 'carniceria') and (k !~ '^bolsa' or k ~ 'basura|congela|hielo')
        group by k having count(distinct movimiento_id) >= 2 order by 2 desc, 3 desc, 1 limit 12) z;
$$;

-- Cada noche, lo que ya no hay que guardar (es lo que dicen las páginas de privacidad): el detalle de los tickets, el nombre de los pedidos y el historial de Gestión, 24 meses;
-- los pedidos sin nombre y las compras de quien borró su cuenta, 6 años; los avisos a una sola persona, 60 días, que es lo que se ven en la app. Y se cierran los pedidos sin terminar
create or replace function limpia_tickets() returns int language plpgsql security definer set search_path = public as $$
declare n int; viejos uuid[];
begin
  if not (es_staff('admin') or es_tarea()) then raise exception 'solo administrador'; end if;
  delete from tickets where creado < now() - interval '24 months'; get diagnostics n = row_count;
  perform cierra_comandas(id) from negocios;
  update comandas set cliente_id = null, nombre = null, nota = null where creado < now() - interval '24 months' and (cliente_id is not null or nombre is not null or nota is not null);
  delete from comandas where creado < now() - interval '6 years';
  delete from auditoria where fecha < now() - interval '24 months';
  delete from mensajes where cliente_id is not null and creado < now() - interval '60 days';
  delete from cat_agotados where hasta < hoy() - 7;
  viejos := array(select id from clientes where baja < now() - interval '6 years');
  if cardinality(viejos) > 0 then
    delete from canjes where cliente_id = any(viejos); delete from movimientos where cliente_id = any(viejos); update tarjetas set cliente_id = null, estado = 'bloqueada' where cliente_id = any(viejos); delete from clientes where id = any(viejos); end if;
  return n;
end $$;

-- Al recuperar una copia: el número de la carta sube (si volviera a uno ya usado, un móvil creería que la suya está al día), y la foto subida que ya no esté en el servidor se quita
create or replace function trg_cat_foto() returns trigger language plpgsql security definer set search_path = public as $$
declare t text;
begin
  begin foreach t in array array['cat_productos', 'cat_secciones'] loop
    execute format('update %I o set foto_url = null where o.foto_url like ''%%/object/public/fotos/%%'' and not exists (select 1 from storage.objects s where s.bucket_id = ''fotos'' and s.name = split_part(o.foto_url, ''/object/public/fotos/'', 2))', t); end loop;
  exception when others then raise warning 'fotos: %', sqlerrm; end;
  update cat_versiones set version = greatest(version + 1, extract(epoch from now())::bigint);
  return null;
end $$;
create or replace trigger z_cat_foto after insert on auditoria for each row when (new.accion = 'recuperar_copia') execute function trg_cat_foto();

-- El encargado puede corregir un cumpleaños: la regla de «quien lo pone hoy no cobra hoy» miraba el día con los permisos de quien lo cambia, y no le dejaba
create or replace function trg_cumple() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.cumple = to_char(hoy(), 'MM-DD') and (tg_op = 'INSERT' or old.cumple is distinct from new.cumple) then new.cumple_premiado := extract(year from hoy())::int; end if;
  return new;
end $$;

-- Textos enormes, no: cualquiera con cuenta podría llenar la base. «not valid»: solo se mira en lo nuevo
do $$ begin
  alter table push_subs drop constraint if exists push_subs_largo; alter table push_subs add constraint push_subs_largo check (length(p256dh) <= 200 and length(auth) <= 100) not valid;
  alter table clientes drop constraint if exists clientes_largo; alter table clientes add constraint clientes_largo check (length(nombre) <= 120 and length(apellidos) <= 120 and length(telefono) <= 30 and length(email) <= 200) not valid;
end $$;
-- Buscar por cliente al avisarle, al cambiarle la tarjeta y al borrar su cuenta
create index if not exists accesos_cliente on accesos(cliente_id);
create index if not exists push_subs_cliente on push_subs(cliente_id);
create index if not exists mensajes_cliente on mensajes(cliente_id) where cliente_id is not null;
create index if not exists canjes_oferta on canjes(oferta_id) where oferta_id is not null;

-- =====================================================================
-- Permisos
-- =====================================================================
alter table cat_secciones enable row level security; alter table cat_grupos enable row level security; alter table cat_productos enable row level security;
alter table cat_precios enable row level security;   alter table cat_agotados enable row level security; alter table cat_versiones enable row level security; alter table comandas enable row level security;
revoke all on cat_secciones, cat_grupos, cat_productos, cat_precios, cat_agotados, cat_versiones, comandas from public, anon, authenticated;
grant select, insert, update, delete on cat_secciones, cat_grupos, cat_productos to authenticated;   -- lo demás, por sus funciones
grant select on cat_precios, cat_agotados, comandas to authenticated;
grant all on cat_secciones, cat_grupos, cat_productos, cat_precios, cat_agotados, cat_versiones, comandas to service_role;
do $$ declare t text; begin
  foreach t in array array['cat_secciones','cat_grupos','cat_productos'] loop
    execute format('drop policy if exists ad_todo on %I', t); execute format('create policy ad_todo on %I for all using (es_staff(''admin'')) with check (es_staff(''admin''))', t); end loop;
  drop policy if exists ad_ve on cat_precios; create policy ad_ve on cat_precios for select using (es_staff('admin'));
  drop policy if exists ad_ve on cat_agotados; create policy ad_ve on cat_agotados for select using (es_staff('admin'));
  drop policy if exists cli_comandas on comandas; create policy cli_comandas on comandas for select using (cliente_id = mi_cliente() or es_staff('admin'));
end $$;
drop policy if exists staff_ofertas_sel on ofertas;                                                    -- un trabajador no tiene por qué ver las que no han salido ni los cupones de una sola persona (en caja se ven por el código)
revoke execute on function trg_cumple(), normalizar_tel(text) from public, anon, authenticated;
revoke execute on function trg_cat_version(), trg_cat_opciones(), trg_cat_precio(), trg_cat_foto(), trg_horas(), trg_enlaces(), trg_comanda(), trg_baja_comandas(), cat_mira_opciones(jsonb), cat_precio(cat_productos), cat_grupos_de(cat_productos), puede(text,text), abierto(jsonb,timestamptz),
  comanda_linea(text,jsonb), comanda_descuento(text,text,int,int,text,jsonb,int), ver_comanda(comandas,boolean), cierra_comandas(text), comandas_como(negocios), comanda_cobra(comandas), cat_mira_vendidos(text), destinatarios_comanda(bigint),
  app_catalogo(text,text), app_comanda(text,jsonb,uuid,int,text,timestamptz,bigint,bigint), app_comandas(), app_comanda_ver(bigint), app_comanda_cancela(bigint), app_comanda_aqui(bigint), app_habituales(),
  caja_comandas(text,text), caja_comanda_ver(text,text), caja_comanda(bigint,text,int,text), caja_agotado(text,text,text), caja_comandas_pausa(text,boolean,int), caja_buscar(text,text), admin_ventas(text,int), admin_comandas(text,date,bigint) from public, anon, authenticated;
grant execute on function app_catalogo(text,text) to anon, authenticated;                             -- la carta se ve sin cuenta
grant execute on function app_comanda(text,jsonb,uuid,int,text,timestamptz,bigint,bigint), app_comandas(), app_comanda_ver(bigint), app_comanda_cancela(bigint), app_comanda_aqui(bigint), app_habituales(),
  caja_comandas(text,text), caja_comanda_ver(text,text), caja_comanda(bigint,text,int,text), caja_agotado(text,text,text), caja_comandas_pausa(text,boolean,int), caja_buscar(text,text), admin_ventas(text,int), admin_comandas(text,date,bigint) to authenticated;
do $$ declare f regprocedure; begin                                                                   -- el servidor, todas las del Club (las de la web de la carnicería no son nuestras)
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(web_|admin_pedido)' and p.proowner = current_user::regrole and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('grant execute on function %s to service_role', f); end loop; end $$;

commit;
