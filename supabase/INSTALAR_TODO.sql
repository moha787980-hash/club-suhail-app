-- ===== supabase/migrations/001_club_suhail.sql
-- =====================================================================
-- CLUB SUHAIL · Base de datos (Supabase / PostgreSQL 15+)
-- Todo el dinero se guarda en CÉNTIMOS (enteros) para no tener errores de redondeo.
-- Las escrituras se hacen SOLO mediante funciones (RPC) que comprueban permisos
-- y bloquean filas, así no hay puntos duplicados ni dobles canjes.
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- Negocios (se pueden añadir más desde el panel) ----------
create table negocios (
  id          text primary key,                 -- 'supermercado', 'kebab', 'carniceria'
  nombre      text not null,
  tipo        text not null default 'tienda',
  estado      text not null default 'activo' check (estado in ('activo','proximamente','oculto')),
  descripcion text,
  direccion   text,
  telefono    text,
  horario     text,
  logo_url    text,
  foto_url    text,
  enlaces     jsonb not null default '{}'::jsonb, -- {"glovo":"https://...","ubereats":"..."}
  menu        jsonb not null default '[]'::jsonb, -- carta o catálogo
  suma_puntos boolean not null default false,
  orden       int not null default 0,
  creado      timestamptz not null default now()
);

-- ---------- Personal (administrador / cajero) ----------
create table staff (
  user_id   uuid primary key,                   -- = auth.users.id
  nombre    text not null,
  rol       text not null check (rol in ('admin','cajero')),
  negocio   text references negocios(id),
  activo    boolean not null default true,
  creado    timestamptz not null default now()
);

-- ---------- Reglas de puntos (una fila por negocio) ----------
create table reglas (
  negocio              text primary key references negocios(id),
  centimos_por_tramo   int  not null default 500 check (centimos_por_tramo > 0), -- 5,00 €
  puntos_por_tramo     int  not null default 1   check (puntos_por_tramo >= 0),
  valor_punto_centimos numeric(8,3) not null default 10 check (valor_punto_centimos > 0), -- 10 pts = 1 €
  minimo_compra_cent   int  not null default 0,
  minimo_canje_puntos  int  not null default 10,
  paso_canje_puntos    int  not null default 10 check (paso_canje_puntos > 0),
  puntos_bienvenida    int  not null default 0,
  caducidad_meses      int  not null default 0,  -- 0 = no caducan; si no, caducan tras X meses sin comprar
  multiplicador_dias   jsonb not null default '{}'::jsonb, -- {"5":2} = viernes x2 (0=domingo)
  actualizado          timestamptz not null default now()
);

-- ---------- Clientes ----------
create table clientes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid unique,                    -- cuenta de la app (auth.users), si la tiene
  nombre        text not null,
  apellidos     text,
  telefono      text unique check (telefono ~ '^[0-9]{9,12}$'),
  email         text unique,
  tipo          text not null default 'normal' check (tipo in ('normal','restaurante','premium','personal')),
  acepta_datos  boolean not null default false, -- consentimiento RGPD
  acepta_ofertas boolean not null default false,-- consentimiento marketing
  consent_fecha timestamptz,
  puntos        int not null default 0 check (puntos >= 0),
  resto_cent    int not null default 0 check (resto_cent >= 0), -- euros sobrantes que aún no llegan a un tramo
  ultima_compra timestamptz,
  alta          timestamptz not null default now(),
  baja          timestamptz
);

-- ---------- Tarjetas físicas ----------
create table tarjetas (
  codigo     text primary key check (codigo ~ '^[0-9]{13}$'),
  serie      text not null check (serie in ('supermercado','restaurante','premium','personal')),
  estado     text not null default 'disponible' check (estado in ('disponible','activa','bloqueada')),
  cliente_id uuid references clientes(id),
  asignada   timestamptz,
  bloqueada  timestamptz,
  motivo     text,
  check ((estado='disponible') = (cliente_id is null) or estado='bloqueada')
);
create index on tarjetas(cliente_id);

-- ---------- Movimientos de puntos (historial que no se borra) ----------
create table movimientos (
  id          bigint generated always as identity primary key,
  cliente_id  uuid not null references clientes(id),
  negocio     text references negocios(id),
  tipo        text not null check (tipo in ('compra','descuento','canje','bono','ajuste','caducidad','devolucion')),
  puntos      int not null,
  importe_cent int not null default 0,
  descuento_cent int not null default 0,
  ticket      text,                              -- referencia del ticket del TPV
  detalle     text,
  usuario     uuid,                              -- quién lo hizo (staff)
  fecha       timestamptz not null default now()
);
create index on movimientos(cliente_id, fecha desc);
-- Un mismo ticket no puede sumar puntos dos veces en el mismo negocio
create unique index movimientos_ticket_unico on movimientos(negocio, ticket, tipo) where ticket is not null;

-- ---------- Catálogo de recompensas ----------
create table recompensas (
  id        bigint generated always as identity primary key,
  negocio   text not null default 'supermercado' references negocios(id),
  nombre    text not null,
  categoria text not null default 'Alimentación',
  puntos    int  not null check (puntos > 0),
  stock     int  not null default 0 check (stock >= 0),
  foto_url  text,
  activa    boolean not null default true,
  desde     date,
  hasta     date,
  orden     int not null default 0
);

-- ---------- Canjes de recompensas (código de un solo uso) ----------
create table canjes (
  codigo       text primary key,                -- 6 letras, se enseña en caja
  cliente_id   uuid not null references clientes(id),
  recompensa_id bigint not null references recompensas(id),
  puntos       int not null,
  estado       text not null default 'pendiente' check (estado in ('pendiente','entregado','anulado')),
  creado       timestamptz not null default now(),
  entregado    timestamptz,
  entregado_por uuid
);

-- ---------- Ofertas y campañas ----------
create table ofertas (
  id          bigint generated always as identity primary key,
  negocio     text not null default 'supermercado' references negocios(id),
  titulo      text not null,
  descripcion text,
  precio_antes text,
  precio_ahora text,
  foto_url    text,
  desde       date not null default current_date,
  hasta       date,
  destacada   boolean not null default false,
  activa      boolean not null default true,
  boton_texto text,
  boton_destino text,
  segmento    text not null default 'todos' check (segmento in ('todos','con_ofertas','normal','restaurante','premium')),
  vistas      int not null default 0,
  clics       int not null default 0,
  creado      timestamptz not null default now()
);

-- ---------- Mensajes / notificaciones (solo a quien da permiso) ----------
create table mensajes (
  id        bigint generated always as identity primary key,
  titulo    text not null,
  texto     text not null,
  segmento  text not null default 'con_ofertas',
  creado    timestamptz not null default now(),
  creado_por uuid
);

-- ---------- Cajas autorizadas para la API del TPV ----------
create table cajas (
  id        text primary key,                    -- 'super-caja-1'
  negocio   text not null references negocios(id),
  clave_hash text not null,                      -- sha256 de la clave secreta
  activa    boolean not null default true,
  puede_reglas boolean not null default true     -- la caja del encargado puede cambiar las normas de puntos
);

-- ---------- Registro de operaciones administrativas ----------
create table auditoria (
  id      bigint generated always as identity primary key,
  usuario uuid,
  accion  text not null,
  detalle jsonb,
  fecha   timestamptz not null default now()
);

-- =====================================================================
-- Funciones de apoyo
-- =====================================================================
create or replace function es_staff(rol_min text default 'cajero') returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from staff s where s.user_id = auth.uid() and s.activo
                and (rol_min = 'cajero' or s.rol = 'admin'));
$$;

-- Caja autorizada: personal con sesión o la API del TPV (clave service_role, nunca en el navegador)
create or replace function rol_jwt() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true),''),
                  nullif(current_setting('request.jwt.claims', true),'')::jsonb->>'role', '');
$$;
create or replace function puede_caja() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(es_staff(), false) or rol_jwt() = 'service_role';
$$;

create or replace function auditar(accion text, detalle jsonb) returns void
language sql security definer set search_path = public as $$
  insert into auditoria(usuario, accion, detalle) values (auth.uid(), accion, detalle);
$$;

create or replace function codigo_canje() returns text language plpgsql as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; r text := ''; i int;
begin
  for i in 1..6 loop r := r || substr(a, 1 + floor(random()*length(a))::int, 1); end loop;
  return r;
end $$;

-- Resumen del cliente que se devuelve a la caja y a la app
create or replace function resumen_cliente(c clientes, neg text default 'supermercado') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r reglas; disp int;
begin
  select * into r from reglas where negocio = neg;
  if not found then select * into r from reglas where negocio = 'supermercado'; end if;
  disp := (c.puntos / r.paso_canje_puntos) * r.paso_canje_puntos;
  if c.puntos < r.minimo_canje_puntos then disp := 0; end if;
  return jsonb_build_object(
    'id', c.id, 'nombre', c.nombre, 'apellidos', c.apellidos, 'tipo', c.tipo,
    'puntos', c.puntos,
    'valor_cent', floor(c.puntos * r.valor_punto_centimos)::int,
    'canjeable_puntos', disp,
    'canjeable_cent', floor(disp * r.valor_punto_centimos)::int,
    'paso_canje', r.paso_canje_puntos,
    'minimo_canje', r.minimo_canje_puntos,
    'valor_punto_centimos', r.valor_punto_centimos,
    'centimos_por_tramo', r.centimos_por_tramo,
    'puntos_por_tramo', r.puntos_por_tramo,
    'minimo_compra_cent', r.minimo_compra_cent,
    'mult_hoy', coalesce((r.multiplicador_dias ->> extract(dow from now())::int::text)::numeric, 1),
    'resto_cent', c.resto_cent,
    'acepta_ofertas', c.acepta_ofertas,
    'tarjeta', (select codigo from tarjetas t where t.cliente_id = c.id and t.estado='activa' limit 1));
end $$;

-- =====================================================================
-- CAJA: identificar tarjeta
-- =====================================================================
create or replace function caja_identificar(p_codigo text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; k canjes;
begin
  if not puede_caja() then raise exception 'sin permiso'; end if;
  -- ¿es un código de premio?
  select * into k from canjes where codigo = upper(trim(p_codigo));
  if found then
    return jsonb_build_object('tipo','canje','codigo',k.codigo,'estado',k.estado,
      'recompensa',(select nombre from recompensas where id=k.recompensa_id),'puntos',k.puntos,'entregado',k.entregado);
  end if;
  select * into t from tarjetas where codigo = trim(p_codigo);
  if not found then return jsonb_build_object('tipo','desconocido'); end if;
  if t.estado = 'bloqueada' then return jsonb_build_object('tipo','bloqueada','codigo',t.codigo); end if;
  if t.estado = 'disponible' then return jsonb_build_object('tipo','nueva','codigo',t.codigo,'serie',t.serie); end if;
  select * into c from clientes where id = t.cliente_id;
  return jsonb_build_object('tipo','cliente','codigo',t.codigo,'cliente',resumen_cliente(c,p_negocio));
end $$;

-- =====================================================================
-- CAJA: alta de cliente con una tarjeta nueva
-- =====================================================================
create or replace function caja_alta(p_codigo text, p_nombre text, p_apellidos text, p_telefono text,
                                     p_acepta_datos boolean, p_acepta_ofertas boolean,
                                     p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; tipo_c text;
begin
  if not puede_caja() then raise exception 'sin permiso'; end if;
  if not coalesce(p_acepta_datos,false) then raise exception 'falta el consentimiento del cliente'; end if;
  if coalesce(trim(p_nombre),'') = '' then raise exception 'falta el nombre'; end if;
  select * into t from tarjetas where codigo = p_codigo for update;
  if not found or t.estado <> 'disponible' then raise exception 'tarjeta no disponible'; end if;
  tipo_c := case t.serie when 'supermercado' then 'normal' else t.serie end;
  insert into clientes(nombre, apellidos, telefono, tipo, acepta_datos, acepta_ofertas, consent_fecha)
  values (trim(p_nombre), nullif(trim(p_apellidos),''), nullif(normalizar_tel(p_telefono),''),
          tipo_c, true, coalesce(p_acepta_ofertas,false), now())
  returning * into c;
  update tarjetas set estado='activa', cliente_id=c.id, asignada=now() where codigo = p_codigo;
  select * into r from reglas where negocio = p_negocio;
  if found and r.puntos_bienvenida > 0 then
    update clientes set puntos = puntos + r.puntos_bienvenida where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario)
    values (c.id, p_negocio, 'bono', r.puntos_bienvenida, 'Bienvenida Club Suhail', auth.uid());
  end if;
  return resumen_cliente(c, p_negocio);
end $$;

-- =====================================================================
-- CAJA: cobrar. Suma puntos y aplica descuento en UNA sola transacción.
-- p_ticket: referencia única del ticket → si se repite, no vuelve a sumar.
-- =====================================================================
-- p_extra_cent: lo que se ha gastado en productos de DOBLE PUNTOS (cuenta otra vez para los puntos, no para el importe)
create or replace function caja_compra(p_codigo text, p_importe_cent int, p_ticket text,
                                       p_usar_puntos int default 0, p_negocio text default 'supermercado',
                                       p_extra_cent int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; dto int := 0; base int; tramos int; ganados int; mult numeric := 1;
        prev movimientos; extra int := 0;
begin
  if not puede_caja() then raise exception 'sin permiso'; end if;
  if p_importe_cent is null or p_importe_cent < 0 then raise exception 'importe no válido'; end if;
  if coalesce(trim(p_ticket),'') = '' then raise exception 'falta la referencia del ticket'; end if;
  select * into r from reglas where negocio = p_negocio;
  if not found then raise exception 'este negocio no suma puntos'; end if;
  select * into t from tarjetas where codigo = p_codigo;
  if not found or t.estado <> 'activa' then raise exception 'tarjeta no válida'; end if;
  -- bloquea al cliente: dos cajas a la vez no pueden pisarse
  select * into c from clientes where id = t.cliente_id for update;

  -- ¿ticket ya registrado? devolvemos lo mismo sin sumar otra vez (idempotente)
  select * into prev from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'compra';
  if found then
    return jsonb_build_object('repetido', true, 'ganados', prev.puntos, 'descuento_cent',
      coalesce((select descuento_cent from movimientos where negocio=p_negocio and ticket=p_ticket and tipo='descuento'),0),
      'cliente', resumen_cliente(c, p_negocio));
  end if;

  -- 1) descuento con puntos
  if coalesce(p_usar_puntos,0) > 0 then
    if p_usar_puntos > c.puntos then raise exception 'puntos insuficientes'; end if;
    if p_usar_puntos < r.minimo_canje_puntos or p_usar_puntos % r.paso_canje_puntos <> 0 then
      raise exception 'los puntos se canjean de % en %', r.paso_canje_puntos, r.paso_canje_puntos; end if;
    dto := least(floor(p_usar_puntos * r.valor_punto_centimos)::int, p_importe_cent);
    update clientes set puntos = puntos - p_usar_puntos where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario)
    values (c.id, p_negocio, 'descuento', -p_usar_puntos, 0, dto, p_ticket, 'Descuento en caja', auth.uid());
  end if;

  -- 2) puntos ganados por lo que paga (después del descuento), con el sobrante acumulado
  base := p_importe_cent - dto;
  -- doble puntos: nunca más que lo que se paga
  extra := greatest(0, least(coalesce(p_extra_cent,0), base));
  ganados := 0;
  if base >= r.minimo_compra_cent then
    mult := coalesce((r.multiplicador_dias ->> extract(dow from now())::int::text)::numeric, 1);
    base := base + extra + c.resto_cent;
    tramos := base / r.centimos_por_tramo;
    ganados := floor(tramos * r.puntos_por_tramo * mult)::int;
    update clientes set puntos = puntos + ganados, resto_cent = base % r.centimos_por_tramo,
           ultima_compra = now() where id = c.id returning * into c;
  else
    update clientes set ultima_compra = now() where id = c.id returning * into c;
  end if;
  insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario)
  values (c.id, p_negocio, 'compra', ganados, p_importe_cent - dto, 0, p_ticket,
          case when extra > 0 then 'Incluye doble puntos' end, auth.uid());

  return jsonb_build_object('repetido', false, 'ganados', ganados, 'descuento_cent', dto,
                            'total_cent', p_importe_cent - dto, 'extra_cent', extra, 'cliente', resumen_cliente(c, p_negocio));
end $$;

-- =====================================================================
-- CAJA: entregar un premio canjeado (solo una vez)
-- =====================================================================
create or replace function caja_entregar_canje(p_codigo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k canjes;
begin
  if not puede_caja() then raise exception 'sin permiso'; end if;
  select * into k from canjes where codigo = upper(trim(p_codigo)) for update;
  if not found then raise exception 'código de premio no existe'; end if;
  if k.estado <> 'pendiente' then
    return jsonb_build_object('ok', false, 'estado', k.estado, 'entregado', k.entregado);
  end if;
  update canjes set estado='entregado', entregado=now(), entregado_por=auth.uid() where codigo = k.codigo;
  return jsonb_build_object('ok', true, 'recompensa', (select nombre from recompensas where id=k.recompensa_id));
end $$;

-- =====================================================================
-- CLIENTE (app): vincular su cuenta con su tarjeta (código + 4 últimas cifras del teléfono)
-- =====================================================================
-- Un cliente puede entrar desde varios móviles: cada sesión de la app queda enlazada a su ficha
create table accesos (
  user_id    uuid primary key,
  cliente_id uuid not null references clientes(id) on delete cascade,
  creado     timestamptz not null default now()
);
create table intentos_vincular (telefono text, user_id uuid, fecha timestamptz default now());
create index on intentos_vincular(telefono, fecha);

create or replace function mi_cliente() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select cliente_id from accesos where user_id = auth.uid()),
                  (select id from clientes where user_id = auth.uid() and auth.uid() is not null));
$$;

create or replace function normalizar_tel(t text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(coalesce(t,''),'\D','','g'),'^(0034|34)(?=[6789][0-9]{8}$)','');
$$;

-- CLIENTE (app): entrar con su TELÉFONO + las 4 últimas cifras de su TARJETA
create or replace function app_vincular(p_telefono text, p_ultimos4 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if tel !~ '^[0-9]{9,12}$' or coalesce(p_ultimos4,'') !~ '^[0-9]{4}$' then raise exception 'revisa el teléfono y las 4 cifras'; end if;
  -- máximo 5 intentos por teléfono y hora (impide probar números al azar)
  if (select count(*) from intentos_vincular where telefono = tel and fecha > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('error', 'Demasiados intentos con este teléfono. Prueba dentro de una hora.'); end if;
  select * into c from clientes where telefono = tel and baja is null;
  if not found or not exists(select 1 from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' and right(t.codigo,4) = p_ultimos4) then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());  -- queda guardado (no se deshace)
    return jsonb_build_object('error', 'El teléfono y la tarjeta no coinciden.');
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  return resumen_cliente(c);
end $$;

-- CLIENTE: sus datos
create or replace function app_yo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c clientes;
begin
  select * into c from clientes where id = mi_cliente();
  if not found then return null; end if;
  return resumen_cliente(c) || jsonb_build_object(
    'movimientos', coalesce((select jsonb_agg(m order by m.fecha desc) from
        (select tipo, puntos, importe_cent, descuento_cent, ticket, detalle, fecha, negocio from movimientos
          where cliente_id = c.id order by fecha desc limit 100) m), '[]'::jsonb),
    'canjes', coalesce((select jsonb_agg(jsonb_build_object('codigo',k.codigo,'estado',k.estado,'creado',k.creado,
        'recompensa',(select nombre from recompensas where id=k.recompensa_id)) order by k.creado desc)
        from canjes k where k.cliente_id = c.id), '[]'::jsonb),
    'telefono_fin', right(c.telefono,3), 'alta', c.alta);
end $$;

-- CLIENTE: canjear recompensa (descuenta puntos y stock a la vez, con bloqueo)
create or replace function app_canjear(p_recompensa bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; rw recompensas; cod text;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  select * into rw from recompensas where id = p_recompensa for update;
  if not found or not rw.activa or (rw.desde is not null and rw.desde > current_date)
     or (rw.hasta is not null and rw.hasta < current_date) then raise exception 'premio no disponible'; end if;
  if rw.stock <= 0 then raise exception 'premio agotado'; end if;
  if c.puntos < rw.puntos then raise exception 'puntos insuficientes'; end if;
  loop cod := codigo_canje(); exit when not exists(select 1 from canjes where codigo = cod); end loop;
  update recompensas set stock = stock - 1 where id = rw.id;
  update clientes set puntos = puntos - rw.puntos where id = c.id;
  insert into canjes(codigo, cliente_id, recompensa_id, puntos) values (cod, c.id, rw.id, rw.puntos);
  insert into movimientos(cliente_id, negocio, tipo, puntos, detalle)
  values (c.id, rw.negocio, 'canje', -rw.puntos, rw.nombre || ' · ' || cod);
  return jsonb_build_object('codigo', cod, 'recompensa', rw.nombre, 'puntos', rw.puntos);
end $$;

-- CLIENTE: preferencias de comunicación (RGPD)
create or replace function app_preferencias(p_acepta_ofertas boolean) returns void
language sql security definer set search_path = public as $$
  update clientes set acepta_ofertas = p_acepta_ofertas, consent_fecha = now() where id = mi_cliente();
$$;

-- CLIENTE: ofertas que le tocan (según su segmento) y contador de vistas/clics
create or replace function app_ofertas() returns setof ofertas
language sql stable security definer set search_path = public as $$
  select o.* from ofertas o
  left join clientes c on c.id = mi_cliente()
  where o.activa and o.desde <= current_date and (o.hasta is null or o.hasta >= current_date)
    and (o.segmento = 'todos'
         or (o.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (o.segmento in ('normal','restaurante','premium') and c.tipo = o.segmento))
  order by o.destacada desc, o.creado desc;
$$;
create or replace function app_oferta_evento(p_id bigint, p_tipo text) returns void
language sql security definer set search_path = public as $$
  update ofertas set vistas = vistas + (p_tipo='vista')::int, clics = clics + (p_tipo='clic')::int where id = p_id;
$$;

-- =====================================================================
-- ADMINISTRACIÓN
-- =====================================================================
create or replace function admin_ajuste(p_cliente uuid, p_puntos int, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  if coalesce(trim(p_motivo),'') = '' then raise exception 'pon un motivo'; end if;
  select * into c from clientes where id = p_cliente for update;
  if c.puntos + p_puntos < 0 then raise exception 'el saldo no puede quedar negativo'; end if;
  update clientes set puntos = puntos + p_puntos where id = c.id returning * into c;
  insert into movimientos(cliente_id, tipo, puntos, detalle, usuario) values (c.id, 'ajuste', p_puntos, p_motivo, auth.uid());
  perform auditar('ajuste_puntos', jsonb_build_object('cliente', p_cliente, 'puntos', p_puntos, 'motivo', p_motivo));
  return resumen_cliente(c);
end $$;

create or replace function admin_tarjeta(p_codigo text, p_accion text, p_nuevo text default null, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; n tarjetas;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  select * into t from tarjetas where codigo = p_codigo for update;
  if not found then raise exception 'no existe la tarjeta'; end if;
  if p_accion = 'bloquear' then
    update tarjetas set estado='bloqueada', bloqueada=now(), motivo=coalesce(p_motivo,'perdida') where codigo=p_codigo;
  elsif p_accion = 'sustituir' then
    if t.estado <> 'activa' and t.estado <> 'bloqueada' then raise exception 'la tarjeta no tiene cliente'; end if;
    select * into n from tarjetas where codigo = p_nuevo for update;
    if not found or n.estado <> 'disponible' then raise exception 'la tarjeta nueva no está disponible'; end if;
    update tarjetas set estado='activa', cliente_id=t.cliente_id, asignada=now() where codigo=p_nuevo;
    update tarjetas set estado='bloqueada', bloqueada=coalesce(bloqueada,now()), motivo='sustituida por '||p_nuevo where codigo=p_codigo;
  elsif p_accion = 'desbloquear' then
    update tarjetas set estado = case when cliente_id is null then 'disponible' else 'activa' end, bloqueada=null, motivo=null where codigo=p_codigo;
  else raise exception 'acción no válida'; end if;
  perform auditar('tarjeta_'||p_accion, jsonb_build_object('codigo',p_codigo,'nuevo',p_nuevo));
  return jsonb_build_object('ok',true);
end $$;

create or replace function admin_importar_tarjetas(p_codigos text[], p_serie text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x text; ok int := 0; dup int := 0; malos text[] := '{}';
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  foreach x in array p_codigos loop
    x := regexp_replace(x,'\D','','g');
    if x !~ '^[0-9]{13}$' then malos := malos || x; continue; end if;
    insert into tarjetas(codigo, serie) values (x, p_serie) on conflict do nothing;
    if found then ok := ok + 1; else dup := dup + 1; end if;
  end loop;
  perform auditar('importar_tarjetas', jsonb_build_object('serie',p_serie,'nuevas',ok));
  return jsonb_build_object('nuevas',ok,'repetidas',dup,'revisar',malos);
end $$;

-- Caducidad: ejecutar una vez al día (pg_cron o desde el panel)
create or replace function caducar_puntos() returns int
language plpgsql security definer set search_path = public as $$
declare r reglas; n int := 0; c record;
begin
  select * into r from reglas where negocio='supermercado';
  if r.caducidad_meses = 0 then return 0; end if;
  for c in select * from clientes where puntos > 0 and coalesce(ultima_compra, alta) < now() - make_interval(months => r.caducidad_meses) for update loop
    insert into movimientos(cliente_id, tipo, puntos, detalle) values (c.id,'caducidad',-c.puntos,'Puntos caducados por inactividad');
    update clientes set puntos = 0 where id = c.id; n := n + 1;
  end loop;
  return n;
end $$;

-- Estadísticas para el panel
create or replace function admin_resumen() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not es_staff('admin') then null else jsonb_build_object(
    'socios', (select count(*) from clientes where baja is null),
    'socios_ofertas', (select count(*) from clientes where acepta_ofertas),
    'tarjetas', (select jsonb_object_agg(estado, n) from (select estado, count(*) n from tarjetas group by estado) x),
    'ventas_30d_cent', (select coalesce(sum(importe_cent),0) from movimientos where tipo='compra' and fecha > now()-interval '30 days'),
    'compras_30d', (select count(*) from movimientos where tipo='compra' and fecha > now()-interval '30 days'),
    'puntos_vivos', (select coalesce(sum(puntos),0) from clientes),
    'canjes_pendientes', (select count(*) from canjes where estado='pendiente'),
    'top_premios', (select coalesce(jsonb_agg(x),'[]') from (select r.nombre, count(*) n from canjes k join recompensas r on r.id=k.recompensa_id group by r.nombre order by n desc limit 5) x),
    'ofertas', (select coalesce(jsonb_agg(x),'[]') from (select titulo, vistas, clics from ofertas order by clics desc limit 10) x)
  ) end;
$$;

-- =====================================================================
-- Seguridad: RLS. Nadie escribe directamente en tablas sensibles;
-- todo pasa por las funciones de arriba.
-- =====================================================================
alter table negocios enable row level security;
alter table staff enable row level security;
alter table reglas enable row level security;
alter table clientes enable row level security;
alter table tarjetas enable row level security;
alter table movimientos enable row level security;
alter table recompensas enable row level security;
alter table canjes enable row level security;
alter table ofertas enable row level security;
alter table mensajes enable row level security;
alter table cajas enable row level security;
alter table auditoria enable row level security;
alter table intentos_vincular enable row level security;
alter table accesos enable row level security;

-- Público (app sin sesión): negocios visibles, recompensas activas, reglas
create policy pub_negocios on negocios for select using (estado <> 'oculto' or es_staff());
create policy pub_recompensas on recompensas for select using (activa or es_staff());
create policy pub_reglas on reglas for select using (true);
-- Ofertas: solo staff directamente (los clientes usan app_ofertas, que aplica el segmento)
create policy staff_ofertas_sel on ofertas for select using (es_staff());
-- Cliente: ve solo lo suyo
create policy cli_clientes on clientes for select using (id = mi_cliente() or es_staff());
create policy cli_tarjetas on tarjetas for select using (es_staff() or cliente_id = mi_cliente());
create policy cli_movs on movimientos for select using (es_staff() or cliente_id = mi_cliente());
create policy cli_canjes on canjes for select using (es_staff() or cliente_id = mi_cliente());
-- Staff
create policy st_staff on staff for select using (user_id = auth.uid() or es_staff('admin'));
create policy st_mensajes on mensajes for select using (es_staff());
create policy st_auditoria on auditoria for select using (es_staff('admin'));
-- Admin escribe catálogo, ofertas, negocios, reglas, mensajes y personal
create policy ad_negocios on negocios for all using (es_staff('admin')) with check (es_staff('admin'));
create policy ad_reglas on reglas for all using (es_staff('admin')) with check (es_staff('admin'));
create policy ad_recompensas on recompensas for all using (es_staff('admin')) with check (es_staff('admin'));
create policy ad_ofertas on ofertas for all using (es_staff('admin')) with check (es_staff('admin'));
create policy ad_mensajes on mensajes for all using (es_staff('admin')) with check (es_staff('admin'));
create policy ad_staff on staff for all using (es_staff('admin')) with check (es_staff('admin'));
create policy ad_clientes_upd on clientes for update using (es_staff('admin')) with check (es_staff('admin'));

-- Quitar permisos por defecto y dar solo los necesarios
revoke all on all tables in schema public from anon, authenticated;
grant select on negocios, recompensas, reglas to anon, authenticated;
grant select on clientes, tarjetas, movimientos, canjes, ofertas, staff, mensajes, auditoria to authenticated;
grant insert, update, delete on negocios, reglas, recompensas, ofertas, mensajes, staff to authenticated;
grant update (nombre, apellidos, telefono, tipo, acepta_ofertas, baja) on clientes to authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on function app_vincular(text,text), app_yo(), app_canjear(bigint), app_preferencias(boolean),
  app_ofertas(), app_oferta_evento(bigint,text),
  caja_identificar(text,text), caja_alta(text,text,text,text,boolean,boolean,text), caja_compra(text,int,text,int,text,int),
  caja_entregar_canje(text), admin_ajuste(uuid,int,text), admin_tarjeta(text,text,text,text),
  admin_importar_tarjetas(text[],text), admin_resumen(), caducar_puntos(), es_staff(text), mi_cliente() to authenticated;
grant execute on function app_ofertas() to anon;
-- La API del TPV usa service_role (solo en el servidor)
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Cambios en reglas/recompensas/ofertas quedan registrados
create or replace function trg_auditar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into auditoria(usuario, accion, detalle)
  values (auth.uid(), tg_op || ' ' || tg_table_name, to_jsonb(coalesce(new, old)));
  return coalesce(new, old);
end $$;
create trigger a_reglas after insert or update or delete on reglas for each row execute function trg_auditar();
create trigger a_recompensas after insert or update or delete on recompensas for each row execute function trg_auditar();
create trigger a_ofertas after insert or update or delete on ofertas for each row execute function trg_auditar();
create trigger a_negocios after insert or update or delete on negocios for each row execute function trg_auditar();
create trigger a_staff after insert or update or delete on staff for each row execute function trg_auditar();

-- Novedades/mensajes que ve el cliente en la app (solo si ha aceptado ofertas, cuando el segmento lo pide)
create or replace function app_mensajes() returns setof mensajes
language sql stable security definer set search_path = public as $$
  select m.* from mensajes m join clientes c on c.id = mi_cliente()
  where m.creado > now() - interval '60 days'
    and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (m.segmento in ('normal','restaurante','premium') and c.tipo = m.segmento))
  order by m.creado desc limit 20;
$$;
grant execute on function app_mensajes() to authenticated;

-- Lista de socios que han dado permiso para recibir ofertas (para campañas por correo o WhatsApp)
create or replace function admin_lista_ofertas() returns table(nombre text, telefono text, email text, tipo text)
language sql stable security definer set search_path = public as $$
  select nombre, telefono, email, tipo from clientes where acepta_ofertas and baja is null and es_staff('admin') order by nombre;
$$;
grant execute on function admin_lista_ofertas() to authenticated;

-- Baja de un cliente (derecho de supresión RGPD): se anonimiza, se mantiene el historial contable
create or replace function admin_baja_cliente(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  update tarjetas set estado='bloqueada', bloqueada=now(), motivo='baja del cliente' where cliente_id = p_cliente and estado='activa';
  delete from accesos where cliente_id = p_cliente;
  update clientes set nombre='(baja)', apellidos=null, telefono=null, email=null, user_id=null,
         acepta_ofertas=false, puntos=0, baja=now() where id = p_cliente;
  perform auditar('baja_cliente', jsonb_build_object('cliente', p_cliente));
end $$;
grant execute on function admin_baja_cliente(uuid) to authenticated;

-- ===== supabase/migrations/002_fotos_mensajes.sql
-- Fotos (ofertas, premios, negocios): bucket público de solo lectura; solo el administrador sube
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
create policy "fotos lectura" on storage.objects for select using (bucket_id = 'fotos');
create policy "fotos admin sube" on storage.objects for insert with check (bucket_id = 'fotos' and public.es_staff('admin'));
create policy "fotos admin borra" on storage.objects for delete using (bucket_id = 'fotos' and public.es_staff('admin'));

-- ===== supabase/migrations/003_avisos_push.sql
-- Avisos en el móvil (notificaciones push). Solo se guardan los móviles que lo activan.
create table push_subs (
  endpoint   text primary key,
  cliente_id uuid not null references clientes(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  creado     timestamptz not null default now()
);
alter table push_subs enable row level security;
create policy cli_push on push_subs for select using (es_staff('admin') or cliente_id = mi_cliente());
grant select on push_subs to authenticated;
grant all on push_subs to service_role;

create or replace function app_push_guardar(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid;
begin
  c := mi_cliente();
  if c is null then raise exception 'vincula primero tu tarjeta'; end if;
  if p_endpoint !~ '^https://' then raise exception 'suscripción no válida'; end if;
  insert into push_subs(endpoint, cliente_id, p256dh, auth) values (p_endpoint, c, p_p256dh, p_auth)
  on conflict (endpoint) do update set cliente_id = excluded.cliente_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
create or replace function app_push_borrar(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint and cliente_id = mi_cliente();
$$;
create or replace function app_push_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from push_subs s where s.cliente_id = mi_cliente());
$$;
grant execute on function app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo() to authenticated;
grant execute on function app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo() to service_role;

-- A quién se le manda cada mensaje: respeta el permiso de ofertas (RGPD)
create or replace function destinatarios_push(p_mensaje bigint) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth from push_subs s join clientes c on c.id = s.cliente_id
  join mensajes m on m.id = p_mensaje
  where c.baja is null and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
        or (m.segmento in ('normal','restaurante','premium') and c.tipo = m.segmento));
$$;
revoke execute on function destinatarios_push(bigint) from public, anon, authenticated;
grant execute on function destinatarios_push(bigint) to service_role;
alter table mensajes add column if not exists enviados int not null default 0;

-- ===== supabase/migrations/004_carta_sin_cuenta.sql
-- La carta, la dirección y el teléfono se ven en la app sin entrar en una cuenta (quien solo tiene la tarjeta del Kebab).
-- La regla pub_negocios ya lo permitía, pero usa es_staff() y faltaba este permiso. Sin sesión es_staff() siempre dice que no.
grant execute on function es_staff(text) to anon;

-- ===== supabase/seed.sql
-- Datos iniciales de Club Suhail
insert into negocios(id,nombre,tipo,estado,descripcion,direccion,telefono,horario,suma_puntos,orden,menu) values
('supermercado','Supermercado Suhail','supermercado','activo','Tu supermercado de confianza en Fuengirola. Aquí sumas y canjeas tus puntos del Club Suhail.','Avenida Conde San Isidro, 47 · 29640 Fuengirola','952 58 72 92',null,true,1,'[]'),
('kebab','Kebab Suhail','restaurante','activo','Kebab, tacos franceses y más, con carne fresca de la Carnicería Suhail. Para llevar.','C/ Jacinto Benavente, 10 · 29640 Fuengirola','952 198 304',null,false,2,
 '[{"seccion":"Tacos franceses","columnas":["M","L","XL"],"filas":[{"nombre":"Pollo","precios":["5 €","6 €","8 €"]},{"nombre":"Ternera","precios":["6 €","7 €","10 €"]}],"nota":"M incluye bebida · L incluye patatas. Agranda de M a L por solo 1 € más. Hazlo menú: M +1 €, L +1 €, XL +2 €"}]'),
('carniceria','Carnicería Suhail','carniceria','proximamente','Carne fresca de calidad, cortada al momento. Muy pronto también desde la app.','C/ Marbella, 51 · Fuengirola',null,null,false,3,'[]');

insert into reglas(negocio,centimos_por_tramo,puntos_por_tramo,valor_punto_centimos,minimo_compra_cent,minimo_canje_puntos,paso_canje_puntos,puntos_bienvenida,caducidad_meses)
values ('supermercado',500,1,10,0,10,10,2,12);  -- 2 puntos de bienvenida = 0,20 €

insert into tarjetas(codigo,serie) values
('0000000000000','personal'),
('9999999999999','personal'),
('0000000000001','restaurante'),
('0000000000002','restaurante'),
('0000000000003','restaurante'),
('0000000000004','restaurante'),
('0000000000005','restaurante'),
('0000000000006','restaurante'),
('0000000000007','restaurante'),
('0000000000008','restaurante'),
('0000000000009','restaurante'),
('0000000000010','restaurante'),
('0000000000011','restaurante'),
('0000000000012','restaurante'),
('0000000000013','restaurante'),
('0000000000014','restaurante'),
('0000000000015','restaurante'),
('0000000000016','restaurante'),
('0000000000017','restaurante'),
('0000000000018','restaurante'),
('0000000000019','restaurante'),
('0000000000020','restaurante'),
('0000000000021','restaurante'),
('0000000000022','restaurante'),
('0000000000023','restaurante'),
('0000000000024','restaurante'),
('0000000000025','restaurante'),
('0000000000026','restaurante'),
('0000000000027','restaurante'),
('0000000000028','restaurante'),
('0000000000029','restaurante'),
('0000000000030','restaurante'),
('0000000000031','restaurante'),
('0000000000032','restaurante'),
('0000000000033','restaurante'),
('0000000000034','restaurante'),
('0000000000035','restaurante'),
('0000000000036','restaurante'),
('0000000000037','restaurante'),
('0000000000038','restaurante'),
('0000000000039','restaurante'),
('0000000000040','restaurante'),
('0000000000041','restaurante'),
('0000000000042','restaurante'),
('0000000000043','restaurante'),
('0000000000044','restaurante'),
('0000000000045','restaurante'),
('0000000000046','restaurante'),
('0000000000047','restaurante'),
('0000000000048','restaurante'),
('0000000000049','restaurante'),
('0000000000050','supermercado'),
('0000000000051','supermercado'),
('0000000000052','supermercado'),
('0000000000053','supermercado'),
('0000000000054','supermercado'),
('0000000000055','supermercado'),
('0000000000056','supermercado'),
('0000000000057','supermercado'),
('0000000000058','supermercado'),
('0000000000059','supermercado'),
('0000000000060','supermercado'),
('0000000000061','supermercado'),
('0000000000062','supermercado'),
('0000000000063','supermercado'),
('0000000000064','supermercado'),
('0000000000065','supermercado'),
('0000000000066','supermercado'),
('0000000000067','supermercado'),
('0000000000068','supermercado'),
('0000000000069','supermercado'),
('0000000000070','supermercado'),
('0000000000071','supermercado'),
('0000000000072','supermercado'),
('0000000000073','supermercado'),
('0000000000074','supermercado'),
('0000000000075','supermercado'),
('0000000000076','supermercado'),
('0000000000077','supermercado'),
('0000000000078','supermercado'),
('0000000000079','supermercado'),
('0000000000080','supermercado'),
('0000000000081','supermercado'),
('0000000000082','supermercado'),
('0000000000083','supermercado'),
('0000000000084','supermercado'),
('0000000000085','supermercado'),
('0000000000086','supermercado'),
('0000000000087','supermercado'),
('0000000000088','supermercado'),
('0000000000089','supermercado'),
('0000000000090','supermercado'),
('0000000000091','supermercado'),
('0000000000092','supermercado'),
('0000000000093','supermercado'),
('0000000000094','supermercado'),
('0000000000095','supermercado'),
('0000000000096','supermercado'),
('0000000000097','supermercado'),
('0000000000098','supermercado'),
('0000000000099','supermercado'),
('0000000000100','supermercado'),
('0000000000101','supermercado'),
('0000000000102','supermercado'),
('0000000000103','supermercado'),
('0000000000104','supermercado'),
('0000000000105','supermercado'),
('0000000000106','supermercado'),
('0000000000107','supermercado'),
('0000000000108','supermercado'),
('0000000000109','supermercado'),
('0000000000110','supermercado'),
('0000000000111','supermercado'),
('0000000000112','supermercado'),
('0000000000113','supermercado'),
('0000000000114','supermercado'),
('0000000000115','supermercado'),
('0000000000116','supermercado'),
('0000000000117','supermercado'),
('0000000000118','supermercado'),
('0000000000119','supermercado'),
('0000000000120','supermercado'),
('0000000000121','supermercado'),
('0000000000122','supermercado'),
('0000000000123','supermercado'),
('0000000000124','supermercado'),
('0000000000125','supermercado'),
('0000000000126','supermercado'),
('0000000000127','supermercado'),
('0000000000128','supermercado'),
('0000000000129','supermercado'),
('0000000000130','supermercado'),
('0000000000131','supermercado'),
('0000000000132','supermercado'),
('0000000000133','supermercado'),
('0000000000134','supermercado'),
('0000000000135','supermercado'),
('0000000000136','supermercado'),
('0000000000137','supermercado'),
('0000000000138','supermercado'),
('0000000000139','supermercado'),
('0000000000140','supermercado'),
('0000000000141','supermercado'),
('0000000000142','supermercado'),
('0000000000143','supermercado'),
('0000000000144','supermercado'),
('0000000000145','supermercado'),
('0000000000146','supermercado'),
('0000000000147','supermercado'),
('0000000000148','supermercado'),
('0000000000149','supermercado'),
('0000000000150','supermercado'),
('0000000000151','supermercado'),
('0000000000152','supermercado'),
('0000000000153','supermercado'),
('0000000000154','supermercado'),
('0000000000155','supermercado'),
('0000000000156','supermercado'),
('0000000000157','supermercado'),
('0000000000158','supermercado'),
('0000000000159','supermercado'),
('0000000000160','supermercado'),
('0000000000161','supermercado'),
('0000000000162','supermercado'),
('0000000000163','supermercado'),
('0000000000164','supermercado'),
('0000000000165','supermercado'),
('0000000000166','supermercado'),
('0000000000167','supermercado'),
('0000000000168','supermercado'),
('0000000000169','supermercado'),
('0000000000170','supermercado'),
('0000000000171','supermercado'),
('0000000000172','supermercado'),
('0000000000173','supermercado'),
('0000000000174','supermercado'),
('0000000000175','supermercado'),
('0000000000176','supermercado'),
('0000000000177','supermercado'),
('0000000000178','supermercado'),
('0000000000179','supermercado'),
('0000000000180','supermercado'),
('0000000000181','supermercado'),
('0000000000182','supermercado'),
('0000000000183','supermercado'),
('0000000000184','supermercado'),
('0000000000185','supermercado'),
('0000000000186','supermercado'),
('0000000000187','supermercado'),
('0000000000188','supermercado'),
('0000000000189','supermercado'),
('0000000000190','supermercado'),
('0000000000191','supermercado'),
('0000000000192','supermercado'),
('0000000000193','supermercado'),
('0000000000194','supermercado'),
('0000000000195','supermercado'),
('0000000000196','supermercado'),
('0000000000197','supermercado'),
('0000000000198','supermercado'),
('0000000000199','supermercado'),
('0000000000200','supermercado'),
('0000000000201','supermercado'),
('0000000000202','supermercado'),
('0000000000203','supermercado'),
('0000000000204','supermercado'),
('0000000000205','supermercado'),
('0000000000206','supermercado'),
('0000000000207','supermercado'),
('0000000000208','supermercado'),
('0000000000209','supermercado'),
('0000000000210','supermercado'),
('0000000000211','supermercado'),
('0000000000212','supermercado'),
('0000000000213','supermercado'),
('0000000000214','supermercado'),
('0000000000215','supermercado'),
('0000000000216','supermercado'),
('0000000000217','supermercado'),
('0000000000218','supermercado'),
('0000000000219','supermercado'),
('0000000000220','supermercado'),
('0000000000221','supermercado'),
('0000000000222','supermercado'),
('0000000000223','supermercado'),
('0000000000224','supermercado'),
('0000000000225','supermercado'),
('0000000000226','supermercado'),
('0000000000227','supermercado'),
('0000000000228','supermercado'),
('0000000000229','supermercado'),
('0000000000230','supermercado'),
('0000000000231','supermercado'),
('0000000000232','supermercado'),
('0000000000233','supermercado'),
('0000000000234','supermercado'),
('0000000000235','supermercado'),
('0000000000236','supermercado'),
('0000000000237','supermercado'),
('0000000000238','supermercado'),
('0000000000239','supermercado'),
('0000000000240','supermercado'),
('0000000000241','supermercado'),
('0000000000242','supermercado'),
('0000000000243','supermercado'),
('0000000000244','supermercado'),
('0000000000245','supermercado'),
('0000000000246','supermercado'),
('0000000000247','supermercado'),
('0000000000248','supermercado'),
('0000000000249','supermercado'),
('0000000000250','supermercado'),
('0000000000251','supermercado'),
('0000000000252','supermercado'),
('0000000000253','supermercado'),
('0000000000254','supermercado'),
('0000000000255','supermercado'),
('0000000000256','supermercado'),
('0000000000257','supermercado'),
('0000000000258','supermercado'),
('0000000000259','supermercado'),
('0000000000260','supermercado'),
('0000000000261','supermercado'),
('0000000000262','supermercado'),
('0000000000263','supermercado'),
('0000000000264','supermercado'),
('0000000000265','supermercado'),
('0000000000266','supermercado'),
('0000000000267','supermercado'),
('0000000000268','supermercado'),
('0000000000269','supermercado'),
('0000000000270','supermercado'),
('0000000000271','supermercado'),
('0000000000272','supermercado'),
('0000000000273','supermercado'),
('0000000000274','supermercado'),
('0000000000275','supermercado'),
('0000000000276','supermercado'),
('0000000000277','supermercado'),
('0000000000278','supermercado'),
('0000000000279','supermercado'),
('0000000000280','supermercado'),
('0000000000281','supermercado'),
('0000000000282','supermercado'),
('0000000000283','supermercado'),
('0000000000284','supermercado'),
('0000000000285','supermercado'),
('0000000000286','supermercado'),
('0000000000287','supermercado'),
('0000000000288','supermercado'),
('0000000000289','supermercado'),
('0000000000290','supermercado'),
('0000000000291','supermercado'),
('0000000000292','supermercado'),
('0000000000293','supermercado'),
('0000000000294','supermercado'),
('0000000000295','supermercado'),
('0000000000296','supermercado'),
('0000000000297','supermercado'),
('0000000000298','supermercado'),
('0000000000299','supermercado'),
('0000000000300','supermercado'),
('0000000000301','supermercado'),
('0000000000302','supermercado'),
('0000000000303','supermercado'),
('0000000000304','supermercado'),
('0000000000305','supermercado'),
('0000000000306','supermercado'),
('0000000000307','supermercado'),
('0000000000308','supermercado'),
('0000000000309','supermercado'),
('0000000000310','supermercado'),
('0000000000311','supermercado'),
('0000000000312','supermercado'),
('0000000000313','supermercado'),
('0000000000314','supermercado'),
('0000000000315','supermercado'),
('0000000000316','supermercado'),
('0000000000317','supermercado'),
('0000000000318','supermercado'),
('0000000000319','supermercado'),
('0000000000320','supermercado'),
('0000000000321','supermercado'),
('0000000000322','supermercado'),
('0000000000323','supermercado'),
('0000000000324','supermercado'),
('0000000000325','supermercado'),
('0000000000326','supermercado'),
('0000000000327','supermercado'),
('0000000000328','supermercado'),
('0000000000329','supermercado'),
('0000000000330','supermercado'),
('0000000000331','supermercado'),
('0000000000332','supermercado'),
('0000000000333','supermercado'),
('0000000000334','supermercado'),
('0000000000335','supermercado'),
('0000000000336','supermercado'),
('0000000000337','supermercado'),
('0000000000338','supermercado'),
('0000000000339','supermercado'),
('0000000000340','supermercado'),
('0000000000341','supermercado'),
('0000000000342','supermercado'),
('0000000000343','supermercado'),
('0000000000344','supermercado'),
('0000000000345','supermercado'),
('0000000000346','supermercado'),
('0000000000347','supermercado'),
('0000000000348','supermercado'),
('0000000000349','supermercado'),
('0000000000350','supermercado'),
('0000000000351','supermercado'),
('0000000000352','supermercado'),
('0000000000353','supermercado'),
('0000000000354','supermercado'),
('0000000000355','supermercado'),
('0000000000356','supermercado'),
('0000000000357','supermercado'),
('0000000000358','supermercado'),
('0000000000359','supermercado'),
('0000000000360','supermercado'),
('0000000000361','supermercado'),
('0000000000362','supermercado'),
('0000000000363','supermercado'),
('0000000000364','supermercado'),
('0000000000365','supermercado'),
('0000000000366','supermercado'),
('0000000000367','supermercado'),
('0000000000368','supermercado'),
('0000000000369','supermercado'),
('0000000000370','supermercado'),
('0000000000371','supermercado'),
('0000000000372','supermercado'),
('0000000000373','supermercado'),
('0000000000374','supermercado'),
('0000000000375','supermercado'),
('0000000000376','supermercado'),
('0000000000377','supermercado'),
('0000000000378','supermercado'),
('0000000000379','supermercado'),
('0000000000380','supermercado'),
('0000000000381','supermercado'),
('0000000000382','supermercado'),
('0000000000383','supermercado'),
('0000000000384','supermercado'),
('0000000000385','supermercado'),
('0000000000386','supermercado'),
('0000000000387','supermercado'),
('0000000000388','supermercado'),
('0000000000389','supermercado'),
('0000000000390','supermercado'),
('0000000000391','supermercado'),
('0000000000392','supermercado'),
('0000000000393','supermercado'),
('0000000000394','supermercado'),
('0000000000395','supermercado'),
('0000000000396','supermercado'),
('0000000000397','supermercado'),
('0000000000398','supermercado'),
('0000000000399','supermercado'),
('0000000000400','supermercado'),
('0000000000401','supermercado'),
('0000000000402','supermercado'),
('0000000000403','supermercado'),
('0000000000404','supermercado'),
('0000000000405','supermercado'),
('0000000000406','supermercado'),
('0000000000407','supermercado'),
('0000000000408','supermercado'),
('0000000000409','supermercado'),
('0000000000410','supermercado'),
('0000000000411','supermercado'),
('0000000000412','supermercado'),
('0000000000413','supermercado'),
('0000000000414','supermercado'),
('0000000000415','supermercado'),
('0000000000416','supermercado'),
('0000000000417','supermercado'),
('0000000000418','supermercado'),
('0000000000419','supermercado'),
('0000000000420','supermercado'),
('0000000000421','supermercado'),
('0000000000422','supermercado'),
('0000000000423','supermercado'),
('0000000000424','supermercado'),
('0000000000425','supermercado'),
('0000000000426','supermercado'),
('0000000000427','supermercado'),
('0000000000428','supermercado'),
('0000000000429','supermercado'),
('0000000000430','supermercado'),
('0000000000431','supermercado'),
('0000000000432','supermercado'),
('0000000000433','supermercado'),
('0000000000434','supermercado'),
('0000000000435','supermercado'),
('0000000000436','supermercado'),
('0000000000437','supermercado'),
('0000000000438','supermercado'),
('0000000000439','supermercado'),
('0000000000440','supermercado'),
('0000000000441','supermercado'),
('0000000000442','supermercado'),
('0000000000443','supermercado'),
('0000000000444','supermercado'),
('0000000000445','supermercado'),
('0000000000446','supermercado'),
('0000000000447','supermercado'),
('0000000000448','supermercado'),
('0000000000449','supermercado'),
('0000000000450','supermercado'),
('0000000000451','supermercado'),
('0000000000452','supermercado'),
('0000000000453','supermercado'),
('0000000000454','supermercado'),
('0000000000455','supermercado'),
('0000000000456','supermercado'),
('0000000000457','supermercado'),
('0000000000458','supermercado'),
('0000000000459','supermercado'),
('0000000000460','supermercado'),
('0000000000461','supermercado'),
('0000000000462','supermercado'),
('0000000000463','supermercado'),
('0000000000464','supermercado'),
('0000000000465','supermercado'),
('0000000000466','supermercado'),
('0000000000467','supermercado'),
('0000000000468','supermercado'),
('0000000000469','supermercado'),
('0000000000470','supermercado'),
('0000000000471','supermercado'),
('0000000000472','supermercado'),
('0000000000473','supermercado'),
('0000000000474','supermercado'),
('0000000000475','supermercado'),
('0000000000476','supermercado'),
('0000000000477','supermercado'),
('0000000000478','supermercado'),
('0000000000479','supermercado'),
('0000000000480','supermercado'),
('0000000000481','supermercado'),
('0000000000482','supermercado'),
('0000000000483','supermercado'),
('0000000000484','supermercado'),
('0000000000485','supermercado'),
('0000000000486','supermercado'),
('0000000000487','supermercado'),
('0000000000488','supermercado'),
('0000000000489','supermercado'),
('0000000000490','supermercado'),
('0000000000491','supermercado'),
('0000000000492','supermercado'),
('0000000000493','supermercado'),
('0000000000494','supermercado'),
('0000000000495','supermercado'),
('0000000000496','supermercado'),
('0000000000497','supermercado'),
('0000000000498','supermercado'),
('0000000000499','supermercado'),
('0000000000500','supermercado'),
('0000000000501','supermercado'),
('0000000000502','supermercado'),
('0000000000503','supermercado'),
('0000000000504','supermercado'),
('0000000000505','supermercado'),
('0000000000506','supermercado'),
('0000000000507','supermercado'),
('0000000000508','supermercado'),
('0000000000509','supermercado'),
('0000000000510','supermercado'),
('0000000000511','supermercado'),
('0000000000512','supermercado'),
('0000000000513','supermercado'),
('0000000000514','supermercado'),
('0000000000515','supermercado'),
('0000000000516','supermercado'),
('0000000000517','supermercado'),
('0000000000518','supermercado'),
('0000000000519','supermercado'),
('0000000000520','supermercado'),
('0000000000521','supermercado'),
('0000000000522','supermercado'),
('0000000000523','supermercado'),
('0000000000524','supermercado'),
('0000000000525','supermercado'),
('0000000000526','supermercado'),
('0000000000527','supermercado'),
('0000000000528','supermercado'),
('0000000000529','supermercado'),
('0000000000530','supermercado'),
('0000000000531','supermercado'),
('0000000000532','supermercado'),
('0000000000533','supermercado'),
('0000000000534','supermercado'),
('0000000000535','supermercado'),
('0000000000536','supermercado'),
('0000000000537','supermercado'),
('0000000000538','supermercado'),
('0000000000539','supermercado'),
('0000000000540','supermercado'),
('0000000000541','supermercado'),
('0000000000542','supermercado'),
('0000000000543','supermercado'),
('0000000000544','supermercado'),
('0000000000545','supermercado'),
('0000000000546','supermercado'),
('0000000000547','supermercado'),
('0000000000548','supermercado'),
('0000000000549','supermercado'),
('1000000000001','premium'),
('1000000000002','premium'),
('1000000000003','premium'),
('1000000000004','premium'),
('1000000000005','premium'),
('1000000000006','premium'),
('1000000000007','premium'),
('1000000000008','premium'),
('1000000000009','premium'),
('1000000000010','premium'),
('1000000000011','premium'),
('1000000000012','premium'),
('1000000000013','premium'),
('1000000000014','premium'),
('1000000000015','premium'),
('1000000000016','premium'),
('1000000000017','premium'),
('1000000000018','premium'),
('1000000000019','premium'),
('1000000000020','premium'),
('1000000000021','premium'),
('1000000000022','premium'),
('1000000000023','premium'),
('1000000000024','premium'),
('1000000000025','premium'),
('1000000000026','premium'),
('1000000000027','premium'),
('1000000000028','premium'),
('1000000000029','premium'),
('1000000000030','premium'),
('1000000000031','premium'),
('1000000000032','premium'),
('1000000000033','premium'),
('1000000000034','premium'),
('1000000000035','premium'),
('1000000000036','premium'),
('1000000000037','premium'),
('1000000000038','premium'),
('1000000000039','premium'),
('1000000000040','premium'),
('1000000000041','premium'),
('1000000000042','premium'),
('1000000000043','premium'),
('1000000000044','premium'),
('1000000000045','premium'),
('1000000000046','premium'),
('1000000000047','premium'),
('1000000000048','premium'),
('1000000000049','premium'),
('1000000000050','premium');

insert into recompensas(nombre,categoria,puntos,stock,foto_url,orden) values
('Polvorones Gamito surtidos','Dulces',40,20,'img/polvorones.webp',1),
('Yerba Mate Kurupí Menta y Boldo 500 g','Alimentación',50,12,'img/kurupi.webp',2),
('Yerba Mate Verdeflor Naranja 500 g','Alimentación',50,12,'img/verdeflor.webp',3),
('Perfume Afnan 9PM Rebel','Perfumes',450,3,'img/perfume-9pm.webp',4),
('Perfume Armaf Club de Nuit Iconic','Perfumes',500,3,'img/perfume-cdn.webp',5),
('Suavizante 2 L','Limpieza',30,15,null,6),
('Lavavajillas a mano','Limpieza',25,20,null,7),
('Detergente líquido 40 lavados','Limpieza',90,8,null,8),
('Gel de ducha 750 ml','Higiene',35,10,null,9),
('Pasta de dientes','Higiene',20,25,null,10),
('Bombones surtidos 200 g','Dulces',60,12,null,11);

insert into ofertas(negocio,titulo,descripcion,precio_antes,precio_ahora,desde,hasta,destacada,boton_texto,boton_destino) values
('supermercado','Yerba Mate Kurupí Menta y Boldo 500 g','2 paquetes. 1 unidad: 4,79 €','9,58 €','2x9 €',current_date,current_date+14,true,'Ver ofertas','ofertas'),
('kebab','Nuevo Kebab Box','Kebab, patatas y ensalada en su caja. Pruébalo en Kebab Suhail.',null,null,current_date,null,false,'Ver la carta','negocios'),
('supermercado','Dátiles','Calidad premium',null,'9,99 €',current_date,current_date+30,false,null,null),
('kebab','Tacos franceses','Agranda de M a L por solo 1 € más',null,'desde 5 €',current_date,null,false,'Ver la carta','negocios');
update ofertas set foto_url='img/tacos.jpg' where titulo='Tacos franceses';
update ofertas set foto_url='img/kurupi.webp' where titulo like 'Yerba Mate Kurupí%';
update ofertas set foto_url='img/kebabbox.webp' where titulo='Nuevo Kebab Box';
update negocios set foto_url='img/kebab.webp', menu = menu || '[{"seccion":"Nuestros productos","fotos":[{"img":"img/kebab.webp","nombre":"Kebab"},{"img":"img/tacos.jpg","nombre":"Tacos franceses"},{"img":"img/kebabbox.webp","nombre":"Kebab Box"},{"img":"img/hamburguesa.webp","nombre":"Hamburguesas"},{"img":"img/alitas.webp","nombre":"Alitas"},{"img":"img/patatas.webp","nombre":"Patatas"}]}]'::jsonb where id='kebab';
update negocios set foto_url='img/tienda-super.webp' where id='supermercado';

-- ===== supabase/migrations/005_carta_kebab.sql
-- La carta completa del Kebab, copiada de la carta impresa (más los tacos franceses, que ya estaban). Se aplica el día que se publica la app, después de que el encargado confirme los precios.
update public.negocios set menu = $carta$[{"seccion": "Menús", "corto": "Menús", "nota": "Con patatas y bebida", "columnas": ["Pollo", "Ternera", "Kebda", "Mixto"], "filas": [{"nombre": "Kebab", "precios": ["6 €", "7 €", "6 €", "7 €"]}, {"nombre": "Plato kebab", "precios": ["8 €", "9 €", "8 €", "9 €"]}, {"nombre": "Kebab box", "precios": ["7 €", "8 €"]}, {"nombre": "Hamburguesa", "precios": ["6 €", "7 €"]}, {"nombre": "Hamburguesa doble", "precios": ["9 €", "11 €"]}, {"nombre": "Salchicha (3 und.)", "precios": ["6 €", "7 €"]}, {"nombre": "Pinchito", "precios": ["6 €", "7 €"]}], "sueltos": [{"nombre": "Alitas de pollo (5 und.)", "precios": ["5 €"]}, {"nombre": "Falafel", "precios": ["6 €"]}, {"nombre": "Chuletas de cordero (3 und.)", "precios": ["15 €"]}]},
  {"seccion": "Packs Suhail", "corto": "Packs", "filas": [{"nombre": "Pack Ternera", "detalle": "Kebab ternera, hamburguesa ternera, 3 alitas y 2 latas", "precios": ["14,99 €"]}, {"nombre": "Pack Pollo", "detalle": "Kebab pollo, hamburguesa pollo, 2 alitas y 1 lata", "precios": ["9,99 €"]}, {"nombre": "Pack Mix", "detalle": "2 kebabs pollo, hamburguesa pollo, 5 alitas, patatas y 3 latas", "precios": ["19,99 €"]}]},
  {"seccion": "Kebab Box", "filas": [{"nombre": "Box kebab pollo", "precios": ["6 €"]}, {"nombre": "Box kebab ternera", "precios": ["7 €"]}, {"nombre": "Box kebab kebda (hígado)", "precios": ["6 €"]}, {"nombre": "Box kebab mixto", "precios": ["7 €"]}], "nota": "Incluye bebida 330 ml"},
  {"seccion": "Kebabs, pita o rollo", "corto": "Kebabs", "foto": "img/kebab-corte.webp", "filas": [{"nombre": "Kebab pollo", "precios": ["5 €"]}, {"nombre": "Kebab ternera", "precios": ["6 €"]}, {"nombre": "Kebab kebda (hígado)", "precios": ["6 €"]}, {"nombre": "Kebab mixto", "precios": ["6 €"]}, {"nombre": "Pollo solo carne", "precios": ["6 €"]}, {"nombre": "Ternera solo carne", "precios": ["7 €"]}, {"nombre": "Falafel pita o rollo", "precios": ["6 €"]}], "nota": "Incluye bebida 330 ml"},
  {"seccion": "Tacos franceses", "corto": "Tacos", "columnas": ["M", "L", "XL"], "filas": [{"nombre": "Pollo", "precios": ["5 €", "6 €", "8 €"]}, {"nombre": "Ternera", "precios": ["6 €", "7 €", "10 €"]}], "nota": "M incluye bebida · L incluye patatas. Agranda de M a L por solo 1 € más. Hazlo menú: M +1 €, L +1 €, XL +2 €"},
  {"seccion": "Hamburguesas", "foto": "img/hamburguesa-corte.webp", "filas": [{"nombre": "Pollo", "precios": ["4 €"]}, {"nombre": "Pollo doble", "precios": ["7 €"]}, {"nombre": "Ternera", "precios": ["5 €"]}, {"nombre": "Ternera doble", "precios": ["9 €"]}]},
  {"seccion": "Alitas de pollo", "corto": "Alitas", "foto": "img/alitas-corte.webp", "filas": [{"nombre": "5 und.", "precios": ["3 €"]}, {"nombre": "5 und. + patatas + bebida", "precios": ["5 €"]}, {"nombre": "15 und. + bebida", "precios": ["10 €"]}]},
  {"seccion": "Barbacoa", "filas": [{"nombre": "Salchicha pollo (3 und.)", "precios": ["6 €"]}, {"nombre": "Salchicha ternera (3 und.)", "precios": ["7 €"]}, {"nombre": "Pinchitos de pollo", "precios": ["5 €"]}, {"nombre": "Pinchitos de ternera", "precios": ["7 €"]}, {"nombre": "Perrito caliente", "precios": ["5 €"]}, {"nombre": "Chuletas cordero (3 und.)", "precios": ["14 €"]}]},
  {"seccion": "Especialidad marroquí", "corto": "Marroquí", "filas": [{"nombre": "Dulces", "precios": ["2 €"]}, {"nombre": "Harira", "precios": ["3 €"]}, {"nombre": "Bisara", "precios": ["3 €"]}, {"nombre": "Pastela", "precios": ["5 €"]}, {"nombre": "Batido zaza", "precios": ["5 €"]}]},
  {"seccion": "Extras", "foto": "img/patatas-corte.webp", "filas": [{"nombre": "Ketchup", "precios": ["0,50 €"]}, {"nombre": "Mayonesa", "precios": ["0,50 €"]}, {"nombre": "Salsa blanca", "precios": ["0,50 €"]}, {"nombre": "Salsa picante", "precios": ["0,50 €"]}, {"nombre": "Otras salsas", "precios": ["1 €"]}, {"nombre": "Queso extra", "precios": ["1 €"]}, {"nombre": "Patatas fritas", "precios": ["2 €"]}, {"nombre": "Patatas deluxe", "precios": ["2 €"]}, {"nombre": "Carne extra", "precios": ["2 €"]}, {"nombre": "Aceitunas", "precios": ["2 €"]}]},
  {"seccion": "Bebidas", "filas": [{"nombre": "Agua (pequeña)", "precios": ["0,70 €"]}, {"nombre": "Agua (grande 1,5 l)", "precios": ["1 €"]}, {"nombre": "Agua con gas", "precios": ["1 €"]}, {"nombre": "Rostoy 330 ml", "precios": ["1 €"]}, {"nombre": "Latas 330 ml", "detalle": "Coca-Cola, Sprite, Fanta, Seven Up o Nestea", "precios": ["1 €"]}, {"nombre": "Monster", "precios": ["2 €"]}, {"nombre": "Red Bull 250 ml", "precios": ["2 €"]}]}]$carta$::jsonb where id = 'kebab';

-- ===== supabase/migrations/006_tiendas.sql
-- Horario y texto de las tiendas. La carta del Kebab va en 005_carta_kebab.sql.
-- Creado por herramientas/datos-tiendas.mjs.
update negocios set estado = 'activo', horario = coalesce(horario, 'Todos los días, de 9:00 a 21:00') where id = 'carniceria' and estado = 'proximamente';
update negocios set descripcion = 'Carne fresca de calidad, cortada al momento. Encarga tus cortes desde la app.' where id = 'carniceria' and descripcion like '%Muy pronto%';
update negocios set horario = coalesce(horario, 'De 10:00 a 20:00') where id = 'supermercado';

-- ===== supabase/migrations/007_dos_tiendas.sql
-- =====================================================================
-- DOS APPS, DOS TIENDAS: Supermercado y Kebab, cada una con sus clientes y sus puntos.
--
-- Cómo se separan: cada cliente es de UNA tienda (clientes.negocio). Quien compra en las dos
-- tiene dos fichas y dos códigos, y los puntos no se mezclan nunca.
-- Los clientes, puntos y tarjetas que ya existen se quedan como están: son del Supermercado.
-- Lo que usa Caja Suhail (caja_identificar, caja_compra, caja_alta, caja_entregar_canje) se llama igual,
-- con los mismos datos y las mismas respuestas. Lo nuevo solo se añade.
-- =====================================================================

-- ---------- Tablas: solo se añaden columnas ----------
alter table clientes add column negocio text not null default 'supermercado' references negocios(id),
  add column cumple date,
  add column cumple_puesto timestamptz,
  add column deuda int not null default 0 check (deuda >= 0);   -- puntos de una devolución que ya se había gastado
alter table clientes drop constraint clientes_telefono_key;
alter table clientes add constraint clientes_telefono_tienda unique (negocio, telefono);
create index clientes_alta on clientes(negocio, alta);

alter table tarjetas drop constraint tarjetas_serie_check;
alter table tarjetas add constraint tarjetas_serie_check check (serie in ('supermercado','restaurante','premium','personal','kebab'));

alter table reglas add column puntos_cumple int not null default 0 check (puntos_cumple >= 0),
  add column minutos_canje int not null default 10 check (minutos_canje between 1 and 120),
  add column fechas_dobles jsonb not null default '{}'::jsonb,   -- {"2026-12-31": 2}
  add column aviso_dias int not null default 30 check (aviso_dias between 0 and 120), -- avisar X días antes de caducar
  add column empieza date;                                       -- antes de este día no se suman puntos

-- 'cobrado': en los códigos antiguos los puntos se quitaban al pedirlos. En los nuevos se quitan al entregar el premio.
alter table canjes add column caduca timestamptz, add column cobrado boolean not null default true;
alter table canjes alter column cobrado set default false;

alter table movimientos add column base jsonb;                   -- con qué regla se sumó: hace falta para devolver
alter table movimientos add column origen bigint references movimientos(id);
create index movimientos_origen on movimientos(origen) where origen is not null;
create index movimientos_tienda on movimientos(negocio, tipo, fecha);
create unique index movimientos_cumple on movimientos(cliente_id, detalle) where tipo = 'bono' and detalle like 'Regalo de cumpleaños %';

alter table ofertas add column condiciones text, add column un_uso boolean not null default true;
create table cupones (                                           -- ofertas que el cliente ha activado
  cliente_id uuid not null references clientes(id) on delete cascade,
  oferta_id  bigint not null references ofertas(id) on delete cascade,
  activado   timestamptz not null default now(),
  usado      timestamptz,
  usado_por  uuid,
  primary key (cliente_id, oferta_id)
);
alter table mensajes add column negocio text not null default 'supermercado' references negocios(id);
create table avisos (                                            -- avisos para una sola persona (caducidad, cumpleaños)
  id         bigint generated always as identity primary key,
  cliente_id uuid not null references clientes(id) on delete cascade,
  clave      text not null,                                      -- para no avisar dos veces de lo mismo
  titulo     text not null,
  texto      text not null,
  creado     timestamptz not null default now(),
  enviado    timestamptz,
  unique (cliente_id, clave)
);
create table codigos_entrada (                                   -- entrar en un móvil nuevo con un código que da la caja
  cliente_id uuid primary key references clientes(id) on delete cascade,
  codigo     text not null,
  caduca     timestamptz not null
);
alter table cupones enable row level security;
alter table avisos enable row level security;
alter table codigos_entrada enable row level security;
revoke all on cupones, avisos, codigos_entrada from anon, authenticated;
grant all on cupones, avisos, codigos_entrada to service_role;
grant update (cumple) on clientes to authenticated;              -- solo el encargado (regla ad_clientes_upd)

-- ---------- Reglas del Kebab: cada 10 €, 1 € ----------
-- 1 € = 1 punto y 10 puntos = 1 €. Empieza el 1 de enero de 2027. No caducan hasta que se diga otra cosa.
insert into reglas(negocio, centimos_por_tramo, puntos_por_tramo, valor_punto_centimos, minimo_canje_puntos, paso_canje_puntos, puntos_bienvenida, caducidad_meses, empieza)
values ('kebab', 100, 1, 10, 10, 10, 0, 0, '2027-01-01') on conflict (negocio) do nothing;
update negocios set suma_puntos = true where id = 'kebab';

-- =====================================================================
-- Funciones de apoyo
-- =====================================================================
create or replace function hoy() returns date language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Madrid')::date;
$$;

-- Por cuánto se multiplican hoy los puntos: día de la semana o fecha suelta, lo que sea mayor
create or replace function multiplicador(r reglas) returns numeric language sql stable set search_path = public as $$
  select case when r.empieza > hoy() then 0 else greatest(
    coalesce((r.multiplicador_dias ->> extract(dow from hoy())::int::text)::numeric, 1),
    coalesce((r.fechas_dobles ->> to_char(hoy(), 'YYYY-MM-DD'))::numeric, 1)) end;
$$;

-- El cajero solo trabaja con su tienda; el encargado, con todas. La API de la caja ya dice de qué tienda es.
create or replace function puede_caja_en(p_negocio text) returns boolean
language sql stable security definer set search_path = public as $$
  select rol_jwt() = 'service_role' or exists(select 1 from staff s where s.user_id = auth.uid() and s.activo
    and (s.rol = 'admin' or coalesce(s.negocio, 'supermercado') = p_negocio));
$$;

-- Cuándo caducan los puntos (null = no caducan)
create or replace function caducan_el(c clientes, r reglas) returns date language sql stable set search_path = public as $$
  select case when r.caducidad_meses > 0 and c.puntos > 0
    then ((coalesce(c.ultima_compra, c.alta) + make_interval(months => r.caducidad_meses)) at time zone 'Europe/Madrid')::date end;
$$;

create or replace function resumen_cliente(c clientes, neg text default 'supermercado') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r reglas; disp int;
begin
  select * into r from reglas where negocio = c.negocio;
  disp := (c.puntos / r.paso_canje_puntos) * r.paso_canje_puntos;
  if c.puntos < r.minimo_canje_puntos then disp := 0; end if;
  return jsonb_build_object(
    'id', c.id, 'nombre', c.nombre, 'apellidos', c.apellidos, 'tipo', c.tipo,
    'puntos', c.puntos,
    'valor_cent', floor(c.puntos * r.valor_punto_centimos)::int,
    'canjeable_puntos', disp,
    'canjeable_cent', floor(disp * r.valor_punto_centimos)::int,
    'paso_canje', r.paso_canje_puntos,
    'minimo_canje', r.minimo_canje_puntos,
    'valor_punto_centimos', r.valor_punto_centimos,
    'centimos_por_tramo', r.centimos_por_tramo,
    'puntos_por_tramo', r.puntos_por_tramo,
    'minimo_compra_cent', r.minimo_compra_cent,
    'mult_hoy', multiplicador(r),
    'resto_cent', c.resto_cent,
    'acepta_ofertas', c.acepta_ofertas,
    'tarjeta', (select codigo from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' order by t.asignada desc nulls last, t.codigo limit 1),
    -- nuevo
    'negocio', c.negocio, 'caducan', caducan_el(c, r), 'deuda', c.deuda);
end $$;

-- Tarjeta para el móvil: 962 (Supermercado) o 963 (Kebab), 9 cifras al azar y la de control (EAN-13).
-- En el Supermercado la cuarta cifra va del 5 al 9, para no coincidir con las de plástico.
create or replace function codigo_digital(p_negocio text) returns text
language plpgsql volatile set search_path = public as $$
declare d text; s int := 0;
begin
  d := case p_negocio when 'kebab' then '963' || floor(random() * 10)::int else '962' || (5 + floor(random() * 5))::int end
       || lpad(floor(random() * 100000000)::bigint::text, 8, '0');
  for i in 1..12 loop s := s + substr(d, i, 1)::int * case when i % 2 = 0 then 3 else 1 end; end loop;
  return d || ((10 - s % 10) % 10)::text;
end $$;

create or replace function dar_bienvenida(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c clientes; r reglas;
begin
  select * into c from clientes where id = p_cliente for update;
  select * into r from reglas where negocio = c.negocio;
  if r.puntos_bienvenida > 0 then
    update clientes set puntos = puntos + r.puntos_bienvenida where id = c.id;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario)
    values (c.id, c.negocio, 'bono', r.puntos_bienvenida, 'Regalo de bienvenida', auth.uid());
  end if;
end $$;

-- =====================================================================
-- CAJA
-- =====================================================================
create or replace function caja_identificar(p_codigo text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; k canjes; rw recompensas;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  select * into k from canjes where codigo = upper(trim(p_codigo));
  if found then
    select * into rw from recompensas where id = k.recompensa_id;
    if rw.negocio <> p_negocio then return jsonb_build_object('tipo','desconocido','motivo','otra_tienda'); end if;
    return jsonb_build_object('tipo','canje','codigo',k.codigo,
      'estado', case when k.estado = 'pendiente' and k.caduca < now() then 'caducado' else k.estado end,
      'recompensa',rw.nombre,'puntos',k.puntos,'entregado',k.entregado,
      'caduca',k.caduca,'cobrado',k.cobrado,'cliente_nombre',(select nombre from clientes where id = k.cliente_id));
  end if;
  select * into t from tarjetas where codigo = trim(p_codigo);
  if not found then return jsonb_build_object('tipo','desconocido'); end if;
  if (t.serie = 'kebab') <> (p_negocio = 'kebab') then return jsonb_build_object('tipo','desconocido','motivo','otra_tienda'); end if;
  if t.estado = 'bloqueada' then return jsonb_build_object('tipo','bloqueada','codigo',t.codigo); end if;
  if t.estado = 'disponible' then return jsonb_build_object('tipo','nueva','codigo',t.codigo,'serie',t.serie); end if;
  select * into c from clientes where id = t.cliente_id;
  return jsonb_build_object('tipo','cliente','codigo',t.codigo,'cliente',resumen_cliente(c),
    'cupones', coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'titulo',o.titulo,'precio',o.precio_ahora,'condiciones',o.condiciones) order by u.activado)
      from cupones u join ofertas o on o.id = u.oferta_id
      where u.cliente_id = c.id and u.usado is null and o.activa and o.desde <= hoy() and (o.hasta is null or o.hasta >= hoy())), '[]'::jsonb));
end $$;

create or replace function caja_alta(p_codigo text, p_nombre text, p_apellidos text, p_telefono text,
                                     p_acepta_datos boolean, p_acepta_ofertas boolean,
                                     p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if not coalesce(p_acepta_datos,false) then raise exception 'falta el consentimiento del cliente'; end if;
  if coalesce(trim(p_nombre),'') = '' then raise exception 'falta el nombre'; end if;
  select * into t from tarjetas where codigo = p_codigo for update;
  if not found or t.estado <> 'disponible' or (t.serie = 'kebab') <> (p_negocio = 'kebab') then raise exception 'tarjeta no disponible'; end if;
  insert into clientes(negocio, nombre, apellidos, telefono, tipo, acepta_datos, acepta_ofertas, consent_fecha)
  values (p_negocio, trim(p_nombre), nullif(trim(p_apellidos),''), nullif(normalizar_tel(p_telefono),''),
          case when t.serie in ('supermercado','kebab') then 'normal' else t.serie end, true, coalesce(p_acepta_ofertas,false), now())
  returning * into c;
  update tarjetas set estado='activa', cliente_id=c.id, asignada=now() where codigo = p_codigo;
  perform dar_bienvenida(c.id);
  select * into c from clientes where id = c.id;
  return resumen_cliente(c);
end $$;

create or replace function caja_compra(p_codigo text, p_importe_cent int, p_ticket text,
                                       p_usar_puntos int default 0, p_negocio text default 'supermercado',
                                       p_extra_cent int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; dto int := 0; base int; tramos int; ganados int; mult numeric := 1;
        prev movimientos; extra int := 0; paga int; con jsonb;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if p_importe_cent is null or p_importe_cent < 0 then raise exception 'importe no válido'; end if;
  if coalesce(trim(p_ticket),'') = '' then raise exception 'falta la referencia del ticket'; end if;
  select * into r from reglas where negocio = p_negocio;
  if not found then raise exception 'este negocio no suma puntos'; end if;
  select * into t from tarjetas where codigo = p_codigo;
  if not found or t.estado <> 'activa' then raise exception 'tarjeta no válida'; end if;
  select * into c from clientes where id = t.cliente_id for update;  -- dos cajas a la vez no pueden pisarse
  if c.negocio <> p_negocio then raise exception 'tarjeta no válida'; end if;

  -- ¿ticket ya registrado? devolvemos lo mismo sin sumar otra vez
  select * into prev from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'compra';
  if found then
    return jsonb_build_object('repetido', true, 'ganados', prev.puntos, 'descuento_cent',
      coalesce((select descuento_cent from movimientos where negocio=p_negocio and ticket=p_ticket and tipo='descuento'),0),
      'cliente', resumen_cliente(c));
  end if;

  -- 1) descuento con puntos
  if coalesce(p_usar_puntos,0) > 0 then
    if p_usar_puntos > c.puntos then raise exception 'puntos insuficientes'; end if;
    if p_usar_puntos < r.minimo_canje_puntos or p_usar_puntos % r.paso_canje_puntos <> 0 then
      raise exception 'los puntos se canjean de % en %', r.paso_canje_puntos, r.paso_canje_puntos; end if;
    dto := least(floor(p_usar_puntos * r.valor_punto_centimos)::int, p_importe_cent);
    update clientes set puntos = puntos - p_usar_puntos where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario)
    values (c.id, p_negocio, 'descuento', -p_usar_puntos, 0, dto, p_ticket, 'Descuento en caja', auth.uid());
  end if;

  -- 2) puntos ganados por lo que paga, con el sobrante guardado
  base := p_importe_cent - dto;
  extra := greatest(0, least(coalesce(p_extra_cent,0), base));
  ganados := 0;
  mult := multiplicador(r);
  if base >= r.minimo_compra_cent and mult > 0 then
    con := jsonb_build_object('cent', base + extra, 'tramo', r.centimos_por_tramo, 'puntos', r.puntos_por_tramo, 'mult', mult);
    base := base + extra + c.resto_cent;
    tramos := base / r.centimos_por_tramo;
    ganados := floor(tramos * r.puntos_por_tramo * mult)::int;
    -- si debía puntos de una devolución, se descuentan primero
    paga := least(ganados, c.deuda);
    update clientes set puntos = puntos + ganados - paga, deuda = deuda - paga, resto_cent = base % r.centimos_por_tramo,
           ultima_compra = now() where id = c.id returning * into c;
  else
    paga := 0;
    update clientes set ultima_compra = now() where id = c.id returning * into c;
  end if;
  insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario, base)
  values (c.id, p_negocio, 'compra', ganados, p_importe_cent - dto, 0, p_ticket,
          case when extra > 0 or mult > 1 then 'Incluye doble puntos' end, auth.uid(), con);
  if paga > 0 then
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario)
    values (c.id, p_negocio, 'ajuste', -paga, 'Puntos pendientes de una devolución', auth.uid());
  end if;

  return jsonb_build_object('repetido', false, 'ganados', ganados, 'descuento_cent', dto,
                            'total_cent', p_importe_cent - dto, 'extra_cent', extra, 'cliente', resumen_cliente(c));
end $$;

-- Devolución: quita los puntos de lo devuelto. Sin importe, se devuelve el ticket entero (y vuelven los puntos que se usaron).
-- p_ref: número del ticket de devolución. Si se repite, no se resta dos veces.
create or replace function caja_devolver(p_ticket text, p_importe_cent int default null, p_ref text default null,
                                         p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare m movimientos; c clientes; ref text;
        antes int; imp int; cent int; n int := 0; quitar int := 0; saca int; vuelven int := 0; prev movimientos; total boolean;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  select * into m from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'compra';
  if not found and coalesce(p_ticket,'') <> '' then
    -- la API guarda el ticket con el nombre de la caja delante («super-caja-1:77»); a mano se escribe solo el número
    if (select count(*) from movimientos where negocio = p_negocio and tipo = 'compra' and split_part(ticket, ':', 2) = p_ticket) > 1 then
      raise exception 'hay varias cajas con ese ticket: escríbelo entero, con el nombre de la caja'; end if;
    select * into m from movimientos where negocio = p_negocio and tipo = 'compra' and split_part(ticket, ':', 2) = p_ticket;
  end if;
  if m.id is null then raise exception 'no hay ninguna compra con ese ticket'; end if;
  ref := coalesce(nullif(trim(p_ref),''), m.ticket || ':devolucion');
  select * into c from clientes where id = m.cliente_id for update;
  select * into prev from movimientos where negocio = p_negocio and ticket = ref and tipo = 'devolucion';
  if found then
    if prev.origen is distinct from m.id then raise exception 'esa devolución es de otro ticket'; end if;
    return jsonb_build_object('repetido', true, 'quitados', -prev.puntos, 'cliente', resumen_cliente(c));
  end if;
  select coalesce(sum(-importe_cent),0) into antes from movimientos where origen = m.id and tipo = 'devolucion';
  if exists(select 1 from movimientos where origen = m.id and tipo = 'devolucion') and antes >= m.importe_cent then
    raise exception 'ese ticket ya está devuelto'; end if;
  imp := coalesce(p_importe_cent, m.importe_cent - antes);
  if imp < 0 or (imp = 0 and m.importe_cent > 0) then raise exception 'importe no válido'; end if;
  if antes + imp > m.importe_cent then raise exception 'se devuelve más de lo que costó'; end if;
  total := antes + imp = m.importe_cent;
  if m.base is not null then
    -- la misma cuenta que al sumar, al revés: primero se gasta el sobrante y luego se quitan tramos enteros
    cent := round((m.base->>'cent')::numeric * (antes + imp) / greatest(m.importe_cent,1))::int
          - round((m.base->>'cent')::numeric * antes / greatest(m.importe_cent,1))::int;
    n := greatest(0, ceil((cent - c.resto_cent)::numeric / (m.base->>'tramo')::int))::int;
    quitar := floor(n * (m.base->>'puntos')::int * (m.base->>'mult')::numeric)::int;
    update clientes set resto_cent = c.resto_cent + n * (m.base->>'tramo')::int - cent where id = c.id returning * into c;
  elsif m.puntos > 0 then  -- compras de antes de este cambio: en proporción
    quitar := floor(m.puntos::numeric * (antes + imp) / greatest(m.importe_cent,1))::int
            - floor(m.puntos::numeric * antes / greatest(m.importe_cent,1))::int;
  end if;
  if total then
    select coalesce(-sum(puntos),0) into vuelven from movimientos where negocio = p_negocio and ticket = m.ticket and tipo = 'descuento';
    if vuelven > 0 then
      update clientes set puntos = puntos + vuelven where id = c.id returning * into c;
      insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario, origen)
      values (c.id, p_negocio, 'ajuste', vuelven, 'Vuelven los puntos usados en la compra devuelta', auth.uid(), m.id);
    end if;
  end if;
  saca := least(quitar, c.puntos);
  update clientes set puntos = puntos - saca, deuda = deuda + quitar - saca where id = c.id returning * into c;
  insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, ticket, detalle, usuario, origen)
  values (c.id, p_negocio, 'devolucion', -saca, -imp, ref,
          case when quitar > saca then 'Faltan ' || (quitar - saca) || ' puntos: se restan de la próxima compra' end, auth.uid(), m.id);
  return jsonb_build_object('repetido', false, 'quitados', saca, 'pendientes', quitar - saca, 'devueltos', vuelven,
                            'importe_cent', imp, 'cliente', resumen_cliente(c));
end $$;

-- Entregar un premio: aquí se quitan los puntos y el stock. Solo una vez, y solo si el código no ha caducado.
drop function caja_entregar_canje(text);
create function caja_entregar_canje(p_codigo text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare k canjes; c clientes; rw recompensas;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  -- mismo orden de bloqueo que en las demás funciones: primero el cliente
  select cl.* into c from clientes cl join canjes x on x.cliente_id = cl.id where x.codigo = upper(trim(p_codigo)) for update of cl;
  if not found then raise exception 'código de premio no existe'; end if;
  select * into k from canjes where codigo = upper(trim(p_codigo)) for update;
  select * into rw from recompensas where id = k.recompensa_id for update;
  if rw.negocio <> p_negocio then raise exception 'ese premio es de otra tienda'; end if;
  if k.estado <> 'pendiente' then
    return jsonb_build_object('ok', false, 'estado', k.estado, 'entregado', k.entregado);
  end if;
  if k.caduca < now() then return jsonb_build_object('ok', false, 'estado', 'caducado', 'entregado', null); end if;
  if not k.cobrado then
    if c.puntos < k.puntos then return jsonb_build_object('ok', false, 'estado', 'sin_puntos', 'entregado', null); end if;
    if rw.stock <= 0 then return jsonb_build_object('ok', false, 'estado', 'agotado', 'entregado', null); end if;
    update recompensas set stock = stock - 1 where id = rw.id;
    update clientes set puntos = puntos - k.puntos where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario)
    values (c.id, rw.negocio, 'canje', -k.puntos, rw.nombre, auth.uid());
  end if;
  update canjes set estado='entregado', cobrado=true, entregado=now(), entregado_por=auth.uid() where codigo = k.codigo;
  return jsonb_build_object('ok', true, 'recompensa', rw.nombre, 'puntos', k.puntos, 'saldo', c.puntos);
end $$;

-- Usar un cupón que el cliente ha activado
create or replace function caja_usar_cupon(p_codigo text, p_oferta bigint, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare o ofertas; n int;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  select * into o from ofertas where id = p_oferta and negocio = p_negocio;
  if not found or not o.activa or o.desde > hoy() or o.hasta < hoy() then return jsonb_build_object('ok', false, 'motivo', 'La oferta ha terminado'); end if;
  if not o.un_uso then return jsonb_build_object('ok', true, 'titulo', o.titulo); end if;
  update cupones u set usado = now(), usado_por = auth.uid() from tarjetas t
   where t.codigo = p_codigo and t.estado = 'activa' and u.cliente_id = t.cliente_id and u.oferta_id = p_oferta and u.usado is null;
  get diagnostics n = row_count;
  return case when n = 1 then jsonb_build_object('ok', true, 'titulo', o.titulo) else jsonb_build_object('ok', false, 'motivo', 'Cupón sin activar o ya usado') end;
end $$;

-- El cliente ha cambiado de móvil: la caja busca su teléfono y le da un código para entrar, de 10 minutos
create or replace function caja_codigo_entrada(p_telefono text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; cod text;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  select * into c from clientes where negocio = p_negocio and telefono = normalizar_tel(p_telefono) and baja is null;
  if not found then return jsonb_build_object('error', 'No hay ningún cliente con ese teléfono.'); end if;
  cod := lpad((('x' || substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint % 1000000)::text, 6, '0');
  insert into codigos_entrada(cliente_id, codigo, caduca) values (c.id, cod, now() + interval '10 minutes')
  on conflict (cliente_id) do update set codigo = excluded.codigo, caduca = excluded.caduca;
  perform auditar('codigo_entrada', jsonb_build_object('cliente', c.id));
  return jsonb_build_object('codigo', cod, 'nombre', c.nombre, 'minutos', 10);
end $$;

-- =====================================================================
-- APP DEL CLIENTE
-- =====================================================================
create or replace function app_alta(p_nombre text, p_telefono text, p_acepta_datos boolean, p_acepta_ofertas boolean,
                                    p_negocio text, p_cumple date default null, p_tarjeta text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes; cod text; plastico text := regexp_replace(coalesce(p_tarjeta,''), '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if not exists(select 1 from reglas where negocio = p_negocio) then raise exception 'tienda no válida'; end if;
  if mi_cliente() is not null then return jsonb_build_object('error', 'Este móvil ya tiene una cuenta abierta.'); end if;
  if not coalesce(p_acepta_datos, false) then return jsonb_build_object('error', 'Falta tu permiso para guardar tus datos.'); end if;
  if length(trim(coalesce(p_nombre,''))) not between 2 and 60 then return jsonb_build_object('error', 'Escribe tu nombre.'); end if;
  if tel !~ '^[6789][0-9]{8}$' then return jsonb_build_object('error', 'Escribe un teléfono de 9 cifras.'); end if;
  if p_cumple is not null and p_cumple not between date '1900-01-01' and hoy() then return jsonb_build_object('error', 'Revisa la fecha de cumpleaños.'); end if;
  if (select count(*) from intentos_vincular where user_id = auth.uid() and fecha > now() - interval '1 hour') >= 5
     or (select count(*) from clientes where negocio = p_negocio and alta > now() - interval '1 hour') >= 300 then
    return jsonb_build_object('error', 'Demasiados intentos. Prueba dentro de una hora.'); end if;
  if exists(select 1 from clientes where negocio = p_negocio and telefono = tel) then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Ese teléfono ya tiene cuenta. Toca «Ya tengo cuenta».', 'existe', true);
  end if;
  -- Tarjeta de plástico del Kebab sin estrenar (su número es al azar: solo lo sabe quien la tiene).
  -- Las del Supermercado van seguidas y se podrían adivinar: esas se dan de alta en caja.
  if plastico <> '' then
    if p_negocio <> 'kebab' then return jsonb_build_object('error', 'Esa tarjeta se activa en la caja.'); end if;
    perform 1 from tarjetas where codigo = plastico and serie = 'kebab' and estado = 'disponible' for update;
    if not found then
      insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
      return jsonb_build_object('error', 'Esa tarjeta no vale o ya la usa otra persona.');
    end if;
  end if;
  insert into clientes(negocio, nombre, telefono, tipo, acepta_datos, acepta_ofertas, consent_fecha, cumple, cumple_puesto)
  values (p_negocio, trim(p_nombre), tel, 'normal', true, coalesce(p_acepta_ofertas,false), now(), p_cumple, case when p_cumple is not null then now() end)
  returning * into c;
  if plastico <> '' then
    update tarjetas set estado = 'activa', cliente_id = c.id, asignada = now() where codigo = plastico;
  else
    loop
      cod := codigo_digital(p_negocio);
      insert into tarjetas(codigo, serie, estado, cliente_id, asignada) values (cod, p_negocio, 'activa', c.id, now()) on conflict do nothing;
      exit when found;
    end loop;
  end if;
  perform dar_bienvenida(c.id);
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  select * into c from clientes where id = c.id;
  return resumen_cliente(c);
end $$;

-- Entrar con el teléfono y las 4 últimas cifras de la tarjeta, o con el código de 6 cifras que da la caja
drop function app_vincular(text,text);
create function app_vincular(p_telefono text, p_ultimos4 text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes; bien boolean := false;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if tel !~ '^[0-9]{9,12}$' or coalesce(p_ultimos4,'') !~ '^([0-9]{4}|[0-9]{6})$' then raise exception 'revisa el teléfono y las 4 cifras'; end if;
  if (select count(*) from intentos_vincular where telefono = tel and fecha > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('error', 'Demasiados intentos con este teléfono. Prueba dentro de una hora.'); end if;
  select * into c from clientes where negocio = p_negocio and telefono = tel and baja is null;
  if found then
    if length(p_ultimos4) = 4 then
      bien := exists(select 1 from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' and right(t.codigo,4) = p_ultimos4);
    else
      delete from codigos_entrada where cliente_id = c.id and codigo = p_ultimos4 and caduca > now();
      bien := found;
    end if;
  end if;
  if not bien then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', case when length(p_ultimos4) = 6 then 'El código no vale o ha caducado.' else 'El teléfono y la tarjeta no coinciden.' end);
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  return resumen_cliente(c);
end $$;

create or replace function app_yo() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c clientes; r reglas;
begin
  select * into c from clientes where id = mi_cliente();
  if not found then return null; end if;
  select * into r from reglas where negocio = c.negocio;
  return resumen_cliente(c) || jsonb_build_object(
    'movimientos', coalesce((select jsonb_agg(m order by m.fecha desc, m.id desc) from
        (select id, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, fecha, negocio from movimientos
          where cliente_id = c.id order by fecha desc, id desc limit 100) m), '[]'::jsonb),
    'canjes', coalesce((select jsonb_agg(jsonb_build_object('codigo',k.codigo,
        'estado', case when k.estado = 'pendiente' and k.caduca < now() then 'caducado' else k.estado end,
        'creado',k.creado,'caduca',k.caduca,'entregado',k.entregado,'puntos',k.puntos,
        'recompensa',(select nombre from recompensas where id=k.recompensa_id)) order by k.creado desc)
        from canjes k where k.cliente_id = c.id and (k.estado = 'entregado' or (k.estado = 'pendiente' and (k.caduca is null or k.caduca > now())))), '[]'::jsonb),
    'telefono_fin', right(c.telefono,3), 'telefono', c.telefono, 'alta', c.alta, 'cumple', c.cumple,
    'avisar_caducan', caducan_el(c, r) is not null and caducan_el(c, r) <= hoy() + r.aviso_dias);
end $$;

-- Todo lo que hace falta para abrir la app, en una sola llamada (con o sin cuenta)
create or replace function app_inicio(p_negocio text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c clientes; r reglas;
begin
  select * into c from clientes where id = mi_cliente() and negocio = p_negocio;
  select * into r from reglas where negocio = p_negocio;
  if not found then raise exception 'tienda no válida'; end if;
  return jsonb_build_object(
    'yo', case when c.id is not null then app_yo() end,
    'reglas', to_jsonb(r) - 'actualizado' || jsonb_build_object('mult_hoy', multiplicador(r)),
    'negocio', (select to_jsonb(n) - 'creado' from negocios n where n.id = p_negocio),
    'premios', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nombre',p.nombre,'categoria',p.categoria,'puntos',p.puntos,
        'foto_url',p.foto_url,'agotado',p.stock <= 0,'hasta',p.hasta) order by p.puntos, p.orden, p.id)
        from recompensas p where p.negocio = p_negocio and p.activa and (p.desde is null or p.desde <= hoy()) and (p.hasta is null or p.hasta >= hoy())), '[]'::jsonb),
    'ofertas', coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'titulo',o.titulo,'descripcion',o.descripcion,'condiciones',o.condiciones,
        'precio_antes',o.precio_antes,'precio_ahora',o.precio_ahora,'foto_url',o.foto_url,'hasta',o.hasta,'destacada',o.destacada,
        'activado',u.activado is not null,'usado',u.usado is not null) order by o.destacada desc, o.creado desc, o.id)
        from ofertas o left join cupones u on u.oferta_id = o.id and u.cliente_id = c.id
        where o.negocio = p_negocio and o.activa and o.desde <= hoy() and (o.hasta is null or o.hasta >= hoy())
          and (o.segmento = 'todos' or (o.segmento = 'con_ofertas' and c.acepta_ofertas) or o.segmento = c.tipo)), '[]'::jsonb),
    'mensajes', coalesce((select jsonb_agg(x order by x.creado desc) from (
        select 'a' || a.id as id, a.titulo, a.texto, a.creado from avisos a where a.cliente_id = c.id and a.creado > now() - interval '30 days'
        union all
        select 'm' || m.id, m.titulo, m.texto, m.creado from mensajes m where c.id is not null and m.negocio = p_negocio and m.creado > now() - interval '60 days'
          and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas) or m.segmento = c.tipo)
        order by 4 desc limit 10) x), '[]'::jsonb));
end $$;

-- Lo mínimo para ver el saldo al momento mientras el código está en pantalla
create or replace function app_saldo() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('puntos', c.puntos, 'ultimo', coalesce((select max(m.id) from movimientos m where m.cliente_id = c.id), 0))
  from clientes c where c.id = mi_cliente();
$$;

-- Pedir un premio: da un código de un solo uso que caduca. Los puntos no se quitan hasta que se entrega.
create or replace function app_canjear(p_recompensa bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; rw recompensas; cod text; mins int; fin timestamptz;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  select * into rw from recompensas where id = p_recompensa;
  if not found or rw.negocio <> c.negocio or not rw.activa or rw.desde > hoy() or rw.hasta < hoy() then raise exception 'premio no disponible'; end if;
  if rw.stock <= 0 then raise exception 'premio agotado'; end if;
  if c.puntos < rw.puntos then raise exception 'puntos insuficientes'; end if;
  select minutos_canje into mins from reglas where negocio = c.negocio;
  -- un solo código vivo a la vez: pedir otro anula el anterior
  update canjes set estado = 'anulado' where cliente_id = c.id and estado = 'pendiente' and not cobrado;
  loop cod := codigo_canje(); exit when not exists(select 1 from canjes where codigo = cod); end loop;
  fin := now() + make_interval(mins => mins);
  insert into canjes(codigo, cliente_id, recompensa_id, puntos, caduca, cobrado) values (cod, c.id, rw.id, rw.puntos, fin, false);
  return jsonb_build_object('codigo', cod, 'recompensa', rw.nombre, 'puntos', rw.puntos, 'caduca', fin, 'segundos', mins * 60);
end $$;

create or replace function app_canje_estado(p_codigo text) returns text language sql stable security definer set search_path = public as $$
  select case when estado = 'pendiente' and caduca < now() then 'caducado' else estado end
  from canjes where codigo = p_codigo and cliente_id = mi_cliente();
$$;

create or replace function app_cupon(p_oferta bigint, p_activar boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; o ofertas;
begin
  select * into c from clientes where id = mi_cliente();
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  select * into o from ofertas where id = p_oferta;
  if not found or o.negocio <> c.negocio or not o.activa or o.desde > hoy() or o.hasta < hoy()
     or not (o.segmento = 'todos' or (o.segmento = 'con_ofertas' and c.acepta_ofertas) or o.segmento = c.tipo) then raise exception 'oferta no disponible'; end if;
  if p_activar then
    insert into cupones(cliente_id, oferta_id) values (c.id, o.id) on conflict do nothing;
    if found then update ofertas set clics = clics + 1 where id = o.id; end if;
  else delete from cupones where cliente_id = c.id and oferta_id = o.id and usado is null; end if;
  return jsonb_build_object('activado', exists(select 1 from cupones where cliente_id = c.id and oferta_id = o.id));
end $$;

-- El cumpleaños solo se puede poner una vez: si está mal, lo cambia el encargado
create or replace function app_datos(p_nombre text, p_cumple date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  if length(trim(coalesce(p_nombre,''))) not between 2 and 60 then return jsonb_build_object('error', 'Escribe tu nombre.'); end if;
  if p_cumple is not null and p_cumple not between date '1900-01-01' and hoy() then return jsonb_build_object('error', 'Revisa la fecha de cumpleaños.'); end if;
  if c.cumple is not null and p_cumple is distinct from c.cumple and p_cumple is not null then
    return jsonb_build_object('error', 'El cumpleaños ya está puesto. Si está mal, dilo en la tienda.'); end if;
  update clientes set nombre = trim(p_nombre), cumple = coalesce(cumple, p_cumple),
    cumple_puesto = case when cumple is null and p_cumple is not null then now() else cumple_puesto end
  where id = c.id returning * into c;
  return resumen_cliente(c) || jsonb_build_object('cumple', c.cumple);
end $$;

-- Borrar los datos de una persona. Quedan los importes de las compras, sin nombre.
create or replace function borrar_datos(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from intentos_vincular where telefono = (select telefono from clientes where id = p_cliente);
  delete from push_subs where cliente_id = p_cliente;
  delete from cupones where cliente_id = p_cliente;
  delete from avisos where cliente_id = p_cliente;
  delete from codigos_entrada where cliente_id = p_cliente;
  delete from accesos where cliente_id = p_cliente;
  update canjes set estado = 'anulado' where cliente_id = p_cliente and estado = 'pendiente';
  update tarjetas set estado='bloqueada', bloqueada=now(), motivo='baja del cliente' where cliente_id = p_cliente and estado='activa';
  update clientes set nombre='(baja)', apellidos=null, telefono=null, email=null, user_id=null, cumple=null, cumple_puesto=null,
         acepta_ofertas=false, puntos=0, resto_cent=0, deuda=0, baja=now() where id = p_cliente;
end $$;
create or replace function app_borrar_cuenta() returns void
language plpgsql security definer set search_path = public as $$
declare cli uuid := mi_cliente();
begin
  if cli is null then raise exception 'no hay ninguna cuenta abierta'; end if;
  perform borrar_datos(cli);
  perform auditar('baja_desde_app', jsonb_build_object('cliente', cli));
end $$;
create or replace function admin_baja_cliente(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  perform borrar_datos(p_cliente);
  perform auditar('baja_cliente', jsonb_build_object('cliente', p_cliente));
end $$;

-- =====================================================================
-- PANEL DEL JEFE
-- =====================================================================
create or replace function admin_ajuste(p_cliente uuid, p_puntos int, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  if coalesce(p_puntos,0) = 0 then raise exception 'pon cuántos puntos'; end if;
  if coalesce(trim(p_motivo),'') = '' then raise exception 'pon un motivo'; end if;
  select * into c from clientes where id = p_cliente and baja is null for update;
  if not found then raise exception 'no existe el cliente'; end if;
  if c.puntos + p_puntos < 0 then raise exception 'el saldo no puede quedar negativo'; end if;
  update clientes set puntos = puntos + p_puntos where id = c.id returning * into c;
  insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario) values (c.id, c.negocio, 'ajuste', p_puntos, trim(p_motivo), auth.uid());
  perform auditar('ajuste_puntos', jsonb_build_object('cliente', p_cliente, 'puntos', p_puntos, 'motivo', p_motivo));
  return resumen_cliente(c);
end $$;

-- Historial de un cliente, con el nombre de quien hizo cada cosa
create or replace function admin_historial(p_cliente uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when es_staff('admin') then coalesce((select jsonb_agg(x order by x.fecha desc, x.id desc) from (
    select m.id, m.fecha, m.tipo, m.puntos, m.importe_cent, m.descuento_cent, m.ticket, m.detalle, s.nombre as quien
    from movimientos m left join staff s on s.user_id = m.usuario where m.cliente_id = p_cliente order by m.fecha desc, m.id desc limit 200) x), '[]'::jsonb) end;
$$;
create or replace function admin_operaciones() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when es_staff('admin') then coalesce((select jsonb_agg(x order by x.fecha desc) from (
    select a.fecha, a.accion, a.detalle, s.nombre as quien from auditoria a left join staff s on s.user_id = a.usuario order by a.fecha desc limit 200) x), '[]'::jsonb) end;
$$;

create or replace function admin_tarjeta(p_codigo text, p_accion text, p_nuevo text default null, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; n tarjetas;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  select * into t from tarjetas where codigo = p_codigo for update;
  if not found then raise exception 'no existe la tarjeta'; end if;
  if p_accion = 'bloquear' then
    update tarjetas set estado='bloqueada', bloqueada=now(), motivo=coalesce(p_motivo,'perdida') where codigo=p_codigo;
  elsif p_accion = 'sustituir' then
    if t.estado <> 'activa' and t.estado <> 'bloqueada' or t.cliente_id is null then raise exception 'la tarjeta no tiene cliente'; end if;
    select * into n from tarjetas where codigo = p_nuevo for update;
    if not found or n.estado <> 'disponible' then raise exception 'la tarjeta nueva no está disponible'; end if;
    if (n.serie = 'kebab') <> (t.serie = 'kebab') then raise exception 'la tarjeta nueva es de otra tienda'; end if;
    update tarjetas set estado='activa', cliente_id=t.cliente_id, asignada=now() where codigo=p_nuevo;
    update tarjetas set estado='bloqueada', bloqueada=coalesce(bloqueada,now()), motivo='sustituida por '||p_nuevo where codigo=p_codigo;
  elsif p_accion = 'desbloquear' then
    if exists(select 1 from clientes where id = t.cliente_id and baja is not null) then raise exception 'ese cliente se dio de baja'; end if;
    update tarjetas set estado = case when cliente_id is null then 'disponible' else 'activa' end, bloqueada=null, motivo=null where codigo=p_codigo;
  else raise exception 'acción no válida'; end if;
  perform auditar('tarjeta_'||p_accion, jsonb_build_object('codigo',p_codigo,'nuevo',p_nuevo));
  return jsonb_build_object('ok',true);
end $$;

drop function admin_resumen();
create function admin_resumen(p_negocio text default 'supermercado') returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not es_staff('admin') then null else (
    with cl as (select * from clientes where negocio = p_negocio),
         co as (select * from movimientos where negocio = p_negocio and tipo = 'compra' and fecha > now() - interval '30 days')
    select jsonb_build_object(
    'socios', (select count(*) from cl where baja is null),
    'socios_ofertas', (select count(*) from cl where acepta_ofertas and baja is null),
    'nuevos_30d', (select count(*) from cl where baja is null and alta > now() - interval '30 days'),
    'compran_30d', (select count(distinct cliente_id) from co),
    -- vuelven: han comprado en dos días distintos o más en los últimos 30 días
    'vuelven_30d', (select count(*) from (select cliente_id from co group by cliente_id having count(distinct (fecha at time zone 'Europe/Madrid')::date) >= 2) v),
    'tarjetas', (select coalesce(jsonb_object_agg(estado, n), '{}') from (select estado, count(*) n from tarjetas where (serie = 'kebab') = (p_negocio = 'kebab') group by estado) x),
    'ventas_30d_cent', (select coalesce(sum(importe_cent),0) from movimientos where negocio = p_negocio and tipo in ('compra','devolucion') and fecha > now()-interval '30 days'),
    'compras_30d', (select count(*) from co),
    'puntos_vivos', (select coalesce(sum(puntos),0) from cl),
    'canjes_pendientes', (select count(*) from canjes k join recompensas r on r.id = k.recompensa_id where r.negocio = p_negocio and k.estado='pendiente' and (k.caduca is null or k.caduca > now())),
    'avisos_pendientes', (select count(*) from avisos a join cl on cl.id = a.cliente_id where a.enviado is null and exists(select 1 from push_subs s where s.cliente_id = cl.id)),
    'top_premios', (select coalesce(jsonb_agg(x),'[]') from (select r.nombre, count(*) n from canjes k join recompensas r on r.id=k.recompensa_id where r.negocio = p_negocio and k.estado = 'entregado' group by r.nombre order by n desc limit 10) x),
    'ofertas', (select coalesce(jsonb_agg(x),'[]') from (select o.titulo, o.vistas, (select count(*) from cupones u where u.oferta_id = o.id) as clics,
        (select count(*) from cupones u where u.oferta_id = o.id and u.usado is not null) as usados from ofertas o where o.negocio = p_negocio order by clics desc, o.creado desc limit 10) x)
  )) end;
$$;

drop function admin_lista_ofertas();
create function admin_lista_ofertas(p_negocio text default 'supermercado') returns table(nombre text, telefono text, email text, tipo text)
language sql stable security definer set search_path = public as $$
  select nombre, telefono, email, tipo from clientes where acepta_ofertas and baja is null and negocio = p_negocio and es_staff('admin') order by nombre;
$$;

-- =====================================================================
-- TAREAS DE CADA DÍA: caducidad, aviso de caducidad y cumpleaños
-- =====================================================================
create or replace function tareas_diarias() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r reglas; c clientes; n_cad int := 0; n_av int := 0; n_cum int := 0; f date; ano text := to_char(hoy(),'YYYY');
begin
  for r in select * from reglas loop
    if r.caducidad_meses > 0 then
      for c in select * from clientes x where x.negocio = r.negocio and x.puntos > 0 and x.baja is null for update loop
        f := caducan_el(c, r);
        if f < hoy() then
          insert into movimientos(cliente_id, negocio, tipo, puntos, detalle) values (c.id, c.negocio, 'caducidad', -c.puntos, 'Puntos caducados por no comprar');
          update clientes set puntos = 0, resto_cent = 0 where id = c.id; n_cad := n_cad + 1;
        elsif f <= hoy() + r.aviso_dias then
          insert into avisos(cliente_id, clave, titulo, texto) values (c.id, 'caduca-' || f, 'Tus puntos caducan pronto',
            'Tienes ' || c.puntos || ' puntos hasta el ' || to_char(f,'DD/MM/YYYY') || '. Compra antes y no los pierdes.') on conflict do nothing;
          if found then n_av := n_av + 1; end if;
        end if;
      end loop;
    end if;
    if r.puntos_cumple > 0 then
      -- el cumpleaños tiene que llevar puesto 7 días; quien nació un 29 de febrero, el 28 si el año no es bisiesto
      for c in select * from clientes x where x.negocio = r.negocio and x.baja is null and coalesce(x.cumple_puesto, x.alta) < now() - interval '7 days'
        and (to_char(x.cumple,'MM-DD') = to_char(hoy(),'MM-DD')
             or (to_char(x.cumple,'MM-DD') = '02-29' and to_char(hoy(),'MM-DD') = '02-28' and to_char(hoy() + 1,'MM-DD') = '03-01')) for update loop
        insert into movimientos(cliente_id, negocio, tipo, puntos, detalle) values (c.id, c.negocio, 'bono', r.puntos_cumple, 'Regalo de cumpleaños ' || ano) on conflict do nothing;
        if found then
          update clientes set puntos = puntos + r.puntos_cumple where id = c.id;
          insert into avisos(cliente_id, clave, titulo, texto) values (c.id, 'cumple-' || ano, 'Feliz cumpleaños, ' || c.nombre,
            'Te regalamos ' || r.puntos_cumple || ' puntos.') on conflict do nothing;
          n_cum := n_cum + 1;
        end if;
      end loop;
    end if;
  end loop;
  delete from intentos_vincular where fecha < now() - interval '2 days';
  delete from codigos_entrada where caduca < now();
  return jsonb_build_object('caducados', n_cad, 'avisados', n_av, 'cumples', n_cum);
end $$;
-- Antes la podía lanzar cualquiera con sesión. Ahora, solo el encargado desde el panel.
create or replace function caducar_puntos() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  return (tareas_diarias() ->> 'caducados')::int;
end $$;
create or replace function admin_tareas() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  return tareas_diarias();
end $$;

-- ---------- Avisos al móvil: cada tienda, a los suyos ----------
create or replace function app_mensajes() returns setof mensajes
language sql stable security definer set search_path = public as $$
  select m.* from mensajes m join clientes c on c.id = mi_cliente()
  where m.negocio = c.negocio and m.creado > now() - interval '60 days'
    and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (m.segmento in ('normal','restaurante','premium') and c.tipo = m.segmento))
  order by m.creado desc limit 20;
$$;
create or replace function destinatarios_push(p_mensaje bigint) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth from push_subs s join clientes c on c.id = s.cliente_id
  join mensajes m on m.id = p_mensaje
  where c.baja is null and c.negocio = m.negocio and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
        or (m.segmento in ('normal','restaurante','premium') and c.acepta_ofertas and c.tipo = m.segmento));
$$;
-- Avisos personales por enviar (solo a quien ha activado los avisos en su móvil)
create or replace function avisos_push() returns table(aviso bigint, negocio text, titulo text, texto text, endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select a.id, c.negocio, a.titulo, a.texto, s.endpoint, s.p256dh, s.auth
  from avisos a join clientes c on c.id = a.cliente_id join push_subs s on s.cliente_id = c.id
  where a.enviado is null and a.creado > now() - interval '3 days' and c.baja is null;
$$;

-- =====================================================================
-- PERMISOS. Supabase da permiso a todos en cada función nueva: se quita y se da uno a uno.
-- =====================================================================
revoke execute on function hoy(), multiplicador(reglas), puede_caja(), puede_caja_en(text), rol_jwt(), caducan_el(clientes,reglas),
  resumen_cliente(clientes,text), codigo_digital(text), codigo_canje(), dar_bienvenida(uuid), borrar_datos(uuid), auditar(text,jsonb),
  normalizar_tel(text), trg_auditar(), tareas_diarias(), destinatarios_push(bigint), avisos_push(),
  caja_identificar(text,text), caja_alta(text,text,text,text,boolean,boolean,text), caja_compra(text,int,text,int,text,int),
  caja_devolver(text,int,text,text), caja_entregar_canje(text,text), caja_usar_cupon(text,bigint,text), caja_codigo_entrada(text,text),
  app_alta(text,text,boolean,boolean,text,date,text), app_vincular(text,text,text), app_yo(), app_inicio(text), app_saldo(), app_canjear(bigint),
  app_canje_estado(text), app_cupon(bigint,boolean), app_datos(text,date), app_borrar_cuenta(), app_mensajes(), app_preferencias(boolean),
  app_ofertas(), app_oferta_evento(bigint,text), app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo(),
  admin_ajuste(uuid,int,text), admin_historial(uuid), admin_operaciones(), admin_tarjeta(text,text,text,text), admin_importar_tarjetas(text[],text),
  admin_resumen(text), admin_lista_ofertas(text), admin_baja_cliente(uuid), admin_tareas(), caducar_puntos(), mi_cliente(), es_staff(text)
  from public, anon, authenticated;
grant execute on function
  caja_identificar(text,text), caja_alta(text,text,text,text,boolean,boolean,text), caja_compra(text,int,text,int,text,int),
  caja_devolver(text,int,text,text), caja_entregar_canje(text,text), caja_usar_cupon(text,bigint,text), caja_codigo_entrada(text,text),
  app_alta(text,text,boolean,boolean,text,date,text), app_vincular(text,text,text), app_yo(), app_saldo(), app_canjear(bigint),
  app_canje_estado(text), app_cupon(bigint,boolean), app_datos(text,date), app_borrar_cuenta(), app_mensajes(), app_preferencias(boolean),
  app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo(),
  admin_ajuste(uuid,int,text), admin_historial(uuid), admin_operaciones(), admin_tarjeta(text,text,text,text), admin_importar_tarjetas(text[],text),
  admin_resumen(text), admin_lista_ofertas(text), admin_baja_cliente(uuid), admin_tareas(), caducar_puntos() to authenticated;
-- las usan las reglas de seguridad de las tablas, o se ven sin cuenta
grant execute on function mi_cliente() to authenticated;
grant execute on function es_staff(text), app_inicio(text), app_ofertas(), app_oferta_evento(bigint,text) to anon, authenticated;
grant execute on all functions in schema public to service_role;

-- Cada noche, a las 4:10 UTC (en Supabase; en las pruebas no hay pg_cron)
do $$ begin
  if exists(select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('club-tareas-diarias', '10 4 * * *', 'select public.tareas_diarias()');
  end if;
end $$;

