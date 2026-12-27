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
-- Fotos (ofertas, premios, negocios): bucket público de solo lectura; solo el administrador sube
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;
create policy "fotos lectura" on storage.objects for select using (bucket_id = 'fotos');
create policy "fotos admin sube" on storage.objects for insert with check (bucket_id = 'fotos' and public.es_staff('admin'));
create policy "fotos admin borra" on storage.objects for delete using (bucket_id = 'fotos' and public.es_staff('admin'));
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
-- La carta, la dirección y el teléfono se ven en la app sin entrar en una cuenta (quien solo tiene la tarjeta del Kebab).
-- La regla pub_negocios ya lo permitía, pero usa es_staff() y faltaba este permiso. Sin sesión es_staff() siempre dice que no.
grant execute on function es_staff(text) to anon;
-- Datos iniciales de Club Suhail
insert into negocios(id,nombre,tipo,estado,descripcion,direccion,telefono,horario,suma_puntos,orden,menu) values
('supermercado','Supermercado Suhail','supermercado','activo','Tu supermercado de confianza en Fuengirola. Aquí sumas y canjeas tus puntos del Club Suhail.','Avenida Conde San Isidro, 47 · 29640 Fuengirola','952 58 72 92',null,true,1,'[]'),
('kebab','Kebab Suhail','restaurante','activo','Kebab, tacos franceses y más, con carne fresca de la Carnicería Suhail. Para llevar.','C/ Jacinto Benavente, 10 · 29640 Fuengirola','952 198 304',null,false,2,
 '[{"seccion":"Tacos franceses","columnas":["M","L","XL"],"filas":[{"nombre":"Pollo","precios":["5 €","6 €","8 €"]},{"nombre":"Ternera","precios":["6 €","7 €","10 €"]}],"nota":"M incluye bebida · L incluye patatas. Agranda de M a L por solo 1 € más. Hazlo menú: M +1 €, L +1 €, XL +2 €"}]'),
('carniceria','Carnicería Suhail','carniceria','proximamente','Carne fresca de calidad, cortada al momento. Muy pronto también desde la app.','C/ Marbella, 51 · Fuengirola',null,null,false,3,'[]');

insert into reglas(negocio,centimos_por_tramo,puntos_por_tramo,valor_punto_centimos,minimo_compra_cent,minimo_canje_puntos,paso_canje_puntos,puntos_bienvenida,caducidad_meses)
values ('supermercado',500,1,10,0,10,10,0,12);  -- sin regalo de bienvenida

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

-- ===== supabase/migrations/006_club_puntos.sql =====
-- =====================================================================
-- CLUB DE PUNTOS (Supermercado y Kebab, cada uno por su lado)
-- Solo añade: no borra clientes, puntos ni tarjetas. Caja Suhail sigue igual: mismas acciones y mismas respuestas.
--   · Cada cliente es de un solo club. Nada del Kebab se ve en el Supermercado, ni al revés.
--   · Alta desde el móvil, premios con código que caduca, cupones, devoluciones, cumpleaños y días dobles.
-- Se aplica entera o nada (una sola transacción).
-- =====================================================================
begin;

-- ---------- Columnas nuevas ----------
alter table clientes
  add column if not exists club text not null default 'supermercado' references negocios(id),
  add column if not exists cumple text check (cumple ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'), -- mes y día, sin año
  add column if not exists cumple_premiado int,                    -- último año en que se le dio el regalo
  add column if not exists bienvenida_pendiente int not null default 0 check (bienvenida_pendiente >= 0), -- se da en la primera compra
  add column if not exists deuda_puntos int not null default 0 check (deuda_puntos >= 0), -- devolvió algo y ya había gastado los puntos
  add column if not exists aviso_caducidad date,                   -- para qué fecha se le avisó ya
  add column if not exists ofertas_fecha timestamptz,              -- cuándo dijo sí o no a las ofertas (consent_fecha es la del alta)
  add column if not exists textos_version text;                    -- qué condiciones aceptó
-- El mismo teléfono puede estar en los dos clubes, pero solo una vez en cada uno
create unique index if not exists clientes_club_telefono on clientes(club, telefono);
create unique index if not exists clientes_club_email on clientes(club, email);
alter table clientes drop constraint if exists clientes_telefono_key, drop constraint if exists clientes_email_key;

alter table reglas
  add column if not exists caducidad_por_punto boolean not null default false,  -- sí: cada punto caduca a los N meses de ganarlo. no: todos, si pasa N meses sin comprar
  add column if not exists puntos_cumple int not null default 0 check (puntos_cumple >= 0),
  add column if not exists fechas_dobles jsonb not null default '{}'::jsonb,   -- {"2027-01-06":2}
  add column if not exists minutos_canje int not null default 10 check (minutos_canje between 2 and 120),
  add column if not exists aviso_caducidad_dias int not null default 30 check (aviso_caducidad_dias between 1 and 180);

alter table tarjetas drop constraint if exists tarjetas_serie_check;
alter table tarjetas add constraint tarjetas_serie_check check (serie in ('supermercado','restaurante','premium','personal','kebab'));

-- La compra guarda con qué regla sumó, para poder deshacerla igual aunque la regla cambie después
alter table movimientos
  add column if not exists origen bigint references movimientos(id),
  add column if not exists base_cent int,
  add column if not exists tramo_cent int,
  add column if not exists tramo_puntos int,
  add column if not exists mult numeric;
create index if not exists movimientos_ultimas on movimientos(negocio, tipo, fecha desc);
create index if not exists movimientos_origen on movimientos(origen) where origen is not null;

-- Los códigos de antes ya tenían los puntos descontados (cobrado = true) y no caducan. Los nuevos descuentan al entregar.
alter table canjes alter column recompensa_id drop not null;
alter table canjes
  add column if not exists oferta_id bigint references ofertas(id),
  add column if not exists expira timestamptz,
  add column if not exists cobrado boolean not null default true;
alter table canjes drop constraint if exists canjes_que;
alter table canjes add constraint canjes_que check (num_nonnulls(recompensa_id, oferta_id) = 1);
create unique index if not exists canjes_cupon_unico on canjes(cliente_id, oferta_id) where oferta_id is not null and estado <> 'anulado';
create index if not exists canjes_cliente on canjes(cliente_id, creado desc);

alter table ofertas
  add column if not exists condiciones text,
  add column if not exists cupon boolean not null default false;   -- se activa con un toque y vale una vez por cliente
alter table mensajes
  add column if not exists negocio text not null default 'supermercado' references negocios(id),
  add column if not exists cliente_id uuid references clientes(id) on delete cascade; -- aviso para una sola persona

-- Kebab: cada 10 €, 1 €  (1 punto por euro y 10 puntos = 1 €)
insert into reglas(negocio, centimos_por_tramo, puntos_por_tramo, valor_punto_centimos, minimo_compra_cent, minimo_canje_puntos, paso_canje_puntos, puntos_bienvenida, caducidad_meses, caducidad_por_punto)
values ('kebab', 100, 1, 10, 0, 10, 10, 0, 6, true) on conflict (negocio) do nothing;

-- Sin regalo de bienvenida: se podría repetir abriendo cuentas (decidido el 24-12-2026). Quien ya lo tiene, lo conserva.
update reglas set puntos_bienvenida = 0;

-- ---------- Apoyo ----------
create or replace function hoy() returns date language sql stable as $$ select (now() at time zone 'Europe/Madrid')::date $$;

create or replace function mult_hoy(r reglas) returns numeric language sql stable set search_path = public as $$
  select greatest(coalesce((r.multiplicador_dias ->> extract(dow from hoy())::int::text)::numeric, 1),
                  coalesce((r.fechas_dobles ->> hoy()::text)::numeric, 1));
$$;

-- ¿Quién puede usar la caja de este negocio? El encargado, todas. Un cajero, solo la suya.
create or replace function puede_caja_en(neg text) returns boolean
language sql stable security definer set search_path = public as $$
  select rol_jwt() = 'service_role' or exists(select 1 from staff s where s.user_id = auth.uid() and s.activo
    and (s.rol = 'admin' or coalesce(s.negocio, 'supermercado') = neg));
$$;

-- Códigos imposibles de adivinar (los de antes salían de random())
create or replace function codigo_canje() returns text language plpgsql volatile as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; b bytea := uuid_send(gen_random_uuid()); r text := ''; i int;
begin
  foreach i in array array[0,1,2,3,4,5] loop r := r || substr(a, 1 + get_byte(b, i) % 32, 1); end loop;
  return r;
end $$;

-- Tarjeta del móvil: 962 (súper) o 963 (Kebab), 9 cifras y la de control EAN-13.
-- En el súper la cuarta cifra va del 5 al 9 para no coincidir nunca con las de plástico, que empiezan por 9620.
create or replace function codigo_digital(p_club text) returns text language plpgsql volatile as $$
declare h text := replace(gen_random_uuid()::text, '-', ''); n bigint := ('x' || substr(h, 1, 11))::bit(44)::bigint; d text; s int := 0;
begin
  d := case when p_club = 'kebab' then '963' || lpad((n % 1000000000)::text, 9, '0')
            else '962' || (500000000 + n % 500000000)::text end;
  for i in 1..12 loop s := s + substr(d, i, 1)::int * case when i % 2 = 0 then 3 else 1 end; end loop;
  return d || ((10 - s % 10) % 10)::text;
end $$;

-- Con caducidad por punto se gastan primero los más antiguos: la siguiente fecha y cuántos caducan ese día
create or replace function lote_caduca(p_cliente uuid, p_meses int, p_hasta date default null, out dia date, out n int, out ultimo date)
language sql stable security definer set search_path = public as $$
  with g as (select ((fecha + make_interval(months => p_meses)) at time zone 'Europe/Madrid')::date d, puntos, sum(puntos) over (order by fecha, id) ac
             from movimientos where cliente_id = p_cliente and puntos > 0),
       u as (select coalesce(-sum(puntos), 0) gastado from movimientos where cliente_id = p_cliente and puntos < 0),
       v as (select d, least(puntos, ac - gastado) q from g, u where ac > gastado)
  select min(d), sum(q)::int, max(d) from v where d <= greatest((select min(d) from v), p_hasta); -- lo primero que caduca o, con fecha, todo lo que caduca hasta ese día
$$;
create or replace function caduca_el(c clientes, r reglas) returns date language sql stable set search_path = public as $$
  select case when r.caducidad_meses > 0 and c.puntos > 0 then
    case when r.caducidad_por_punto then (select dia from lote_caduca(c.id, r.caducidad_meses))
    else ((coalesce(c.ultima_compra, c.alta) + make_interval(months => r.caducidad_meses)) at time zone 'Europe/Madrid')::date end end;
$$;

-- Estado real de un código: uno sin entregar que ha pasado de hora está caducado. El que ya va dentro de un pedido no caduca al cobrarlo: se cobra lo que se le dijo al cliente
create or replace function estado_canje(k canjes) returns text language sql stable set search_path = public as $$
  select case when k.estado = 'pendiente' and coalesce(current_setting('club.comanda', true), '') <> 'si' and (k.expira <= now() or exists(select 1 from ofertas o where o.id = k.oferta_id and (not o.activa or o.hasta < hoy()))) then 'caducado' else k.estado end; -- un cupón retirado deja de valer
$$;
create or replace function nombre_canje(k canjes) returns text language sql stable set search_path = public as $$
  select coalesce((select nombre from recompensas where id = k.recompensa_id),
                  'Cupón: ' || (select titulo || coalesce(' · ' || precio_ahora, '') from ofertas where id = k.oferta_id));
$$;

create or replace function resumen_cliente(c clientes, neg text default 'supermercado') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r reglas; disp int; cad date;
begin
  select * into r from reglas where negocio = c.club;
  if not found then select * into r from reglas where negocio = 'supermercado'; end if;
  disp := (c.puntos / r.paso_canje_puntos) * r.paso_canje_puntos;
  if c.puntos < r.minimo_canje_puntos then disp := 0; end if;
  cad := caduca_el(c, r);
  return jsonb_build_object(
    'id', c.id, 'nombre', c.nombre, 'apellidos', c.apellidos, 'tipo', c.tipo, 'club', c.club,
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
    'mult_hoy', mult_hoy(r),
    'resto_cent', c.resto_cent,
    'acepta_ofertas', c.acepta_ofertas,
    'cumple', c.cumple, 'deuda_puntos', c.deuda_puntos, 'bienvenida_pendiente', c.bienvenida_pendiente,
    'caduca', cad, 'caduca_puntos', case when cad is null then 0 when r.caducidad_por_punto then least(c.puntos, (select n from lote_caduca(c.id, r.caducidad_meses))) else c.puntos end,
    'caduca_pronto', coalesce(cad - hoy() <= r.aviso_caducidad_dias, false),
    'tarjeta', (select codigo from tarjetas t where t.cliente_id = c.id and t.estado='activa' order by asignada desc limit 1),
    'listos', coalesce((select jsonb_agg(jsonb_build_object('codigo', k.codigo, 'nombre', nombre_canje(k), 'puntos', k.puntos, 'cupon', k.oferta_id is not null) order by k.creado)
        from canjes k where k.cliente_id = c.id and estado_canje(k) = 'pendiente'), '[]'::jsonb));
end $$;

-- Regalo de cumpleaños: una vez al año, el mismo día, a quien ya era cliente. El 29 de febrero se celebra el 28 si no es bisiesto.
create or replace function regalo_cumple(p_cliente uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c clientes; n int; a int := extract(year from hoy())::int; d text := to_char(hoy(), 'MM-DD');
begin
  select * into c from clientes where id = p_cliente for update;
  if c.baja is not null or c.cumple is null or c.ultima_compra is null or coalesce(c.cumple_premiado, 0) >= a then return 0; end if;
  if not (c.cumple = d or (c.cumple = '02-29' and d = '02-28' and extract(day from hoy() + 1) = 1)) then return 0; end if;
  select puntos_cumple into n from reglas where negocio = c.club;
  if coalesce(n, 0) = 0 then return 0; end if;
  update clientes set puntos = puntos + n, cumple_premiado = a where id = c.id;
  insert into movimientos(cliente_id, negocio, tipo, puntos, detalle) values (c.id, c.club, 'bono', n, 'Regalo de cumpleaños');
  return n;
end $$;

-- Quien pone su cumpleaños el mismo día no cobra el regalo hasta el año que viene: si no, bastaría con poner la fecha de hoy.
-- El historial guarda lo que cambia el encargado, no cada vez que un cliente mira una oferta
create or replace function trg_auditar() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(new) - 'vistas' - 'clics' = to_jsonb(old) - 'vistas' - 'clics' then return null; end if;
  insert into auditoria(usuario, accion, detalle)
  values (auth.uid(), tg_op || ' ' || tg_table_name, case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return null;
end $$;

create or replace function trg_cumple() returns trigger language plpgsql set search_path = public as $$
begin
  if new.cumple = to_char(hoy(), 'MM-DD') and (tg_op = 'INSERT' or old.cumple is distinct from new.cumple) then new.cumple_premiado := extract(year from hoy())::int; end if;
  return new;
end $$;
create or replace trigger a_cumple before insert or update of cumple on clientes for each row execute function trg_cumple();

-- =====================================================================
-- CAJA
-- =====================================================================
create or replace function caja_identificar(p_codigo text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; k canjes; est text;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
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

create or replace function caja_alta(p_codigo text, p_nombre text, p_apellidos text, p_telefono text,
                                     p_acepta_datos boolean, p_acepta_ofertas boolean,
                                     p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; tel text := nullif(normalizar_tel(p_telefono),'');
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if not coalesce(p_acepta_datos,false) then raise exception 'falta el consentimiento del cliente'; end if;
  if coalesce(trim(p_nombre),'') = '' then raise exception 'falta el nombre'; end if;
  select * into t from tarjetas where codigo = p_codigo for update;
  if not found or t.estado <> 'disponible' or (t.serie = 'kebab') <> (p_negocio = 'kebab') then raise exception 'tarjeta no disponible'; end if;
  if tel is not null and exists(select 1 from clientes where club = p_negocio and telefono = tel) then
    raise exception 'ese teléfono ya tiene tarjeta. Para darle esta, cámbiala en Gestión, Tarjetas'; end if;
  insert into clientes(nombre, apellidos, telefono, tipo, club, acepta_datos, acepta_ofertas, consent_fecha, ofertas_fecha, textos_version)
  values (trim(p_nombre), nullif(trim(p_apellidos),''), tel,
          case when t.serie in ('supermercado','kebab') then 'normal' else t.serie end, p_negocio, true, coalesce(p_acepta_ofertas,false), now(), now(), '2026-12')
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

-- Cobrar: igual que antes, y además guarda la regla usada, cobra puntos pendientes de una devolución y da los regalos
create or replace function caja_compra(p_codigo text, p_importe_cent int, p_ticket text,
                                       p_usar_puntos int default 0, p_negocio text default 'supermercado',
                                       p_extra_cent int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; dto int := 0; base int; cuenta int := 0; tramos int; ganados int := 0; mult numeric := 1;
        prev movimientos; extra int := 0; pago int; regalo int := 0; usar int := coalesce(p_usar_puntos,0); compra bigint;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if p_importe_cent is null or p_importe_cent < 0 then raise exception 'importe no válido'; end if;
  if p_importe_cent > 500000 then raise exception 'el importe es demasiado grande: revísalo'; end if;
  if coalesce(trim(p_ticket),'') = '' then raise exception 'falta la referencia del ticket'; end if;
  select * into r from reglas where negocio = p_negocio;
  if not found then raise exception 'este negocio no suma puntos'; end if;
  if p_negocio = 'kebab' and not (select suma_puntos from negocios where id = 'kebab') then
    raise exception 'los puntos del Kebab están apagados'; end if;             -- si los lleva HioPOS, aquí no se suma nada
  select * into t from tarjetas where codigo = p_codigo;
  if not found or t.estado <> 'activa' or (t.serie = 'kebab') <> (p_negocio = 'kebab') then raise exception 'tarjeta no válida'; end if;
  select * into c from clientes where id = t.cliente_id for update;   -- dos cajas a la vez no pueden pisarse

  select * into prev from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'compra';
  if found then
    if prev.cliente_id <> c.id then raise exception 'ese número de ticket ya está apuntado a otro cliente'; end if;
    return jsonb_build_object('repetido', true, 'ganados', prev.puntos, 'descuento_cent',
      coalesce((select descuento_cent from movimientos where negocio=p_negocio and ticket=p_ticket and tipo='descuento'),0),
      'cliente', resumen_cliente(c, p_negocio));
  end if;

  if usar > 0 then
    if p_importe_cent = 0 then raise exception 'no se pueden usar puntos en un ticket de 0 €'; end if;
    if usar > c.puntos then raise exception 'puntos insuficientes'; end if;
    -- la caja del súper manda lo que ya ha descontado: si se quita un producto después de elegir los puntos deja de ser redondo, y rechazarlo perdería la compra
    if rol_jwt() <> 'service_role' and (usar < r.minimo_canje_puntos or usar % r.paso_canje_puntos <> 0) then
      raise exception 'los puntos se canjean de % en %', r.paso_canje_puntos, r.paso_canje_puntos; end if;
    usar := least(usar, greatest(r.minimo_canje_puntos, ceil(p_importe_cent / r.valor_punto_centimos / r.paso_canje_puntos)::int * r.paso_canje_puntos)); -- no gasta más de los que hacen falta
    dto := least(floor(usar * r.valor_punto_centimos)::int, p_importe_cent);
    update clientes set puntos = puntos - usar where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario)
    values (c.id, p_negocio, 'descuento', -usar, 0, dto, p_ticket, 'Descuento en caja', auth.uid());
  end if;

  base := p_importe_cent - dto;
  extra := greatest(0, least(coalesce(p_extra_cent,0), base));
  if base >= r.minimo_compra_cent then
    mult := mult_hoy(r);
    cuenta := base + extra;
    tramos := (cuenta + c.resto_cent) / r.centimos_por_tramo;
    ganados := floor(tramos * r.puntos_por_tramo * mult)::int;
    update clientes set puntos = puntos + ganados, resto_cent = (cuenta + c.resto_cent) % r.centimos_por_tramo where id = c.id;
  end if;
  insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario, base_cent, tramo_cent, tramo_puntos, mult)
  values (c.id, p_negocio, 'compra', ganados, base, 0, p_ticket,
          case when extra > 0 or mult > 1 then 'Incluye puntos extra' end, auth.uid(), cuenta, r.centimos_por_tramo, r.puntos_por_tramo, mult) returning id into compra;
  if p_importe_cent >= 100000 then perform auditar('compra_grande', jsonb_build_object('cliente', c.id, 'ticket', p_ticket, 'importe_cent', p_importe_cent)); end if;
  delete from intentos_vincular where telefono = c.telefono and fecha < now() - interval '1 day';

  pago := least(c.deuda_puntos, ganados);
  if pago > 0 then
    update clientes set puntos = puntos - pago, deuda_puntos = deuda_puntos - pago where id = c.id;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle) values (c.id, p_negocio, 'ajuste', -pago, 'Puntos pendientes de una devolución');
  end if;
  if c.bienvenida_pendiente > 0 and base > 0 then
    regalo := c.bienvenida_pendiente;
    update clientes set puntos = puntos + regalo, bienvenida_pendiente = 0 where id = c.id;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, origen) values (c.id, p_negocio, 'bono', regalo, 'Regalo de bienvenida', compra);
  end if;
  regalo := regalo + regalo_cumple(c.id);  -- antes de apuntar esta compra: cuenta quien ya había comprado
  if p_importe_cent > 0 then update clientes set ultima_compra = now(), aviso_caducidad = case when r.caducidad_por_punto then aviso_caducidad end where id = c.id; end if;
  select * into c from clientes where id = c.id;

  return jsonb_build_object('repetido', false, 'ganados', ganados, 'descuento_cent', dto, 'regalo', regalo,
                            'total_cent', base, 'extra_cent', extra, 'cliente', resumen_cliente(c, p_negocio));
end $$;

-- Entregar un premio o usar un cupón: una sola vez. Los puntos se descuentan aquí, al darlo.
drop function if exists caja_entregar_canje(text);
create or replace function caja_entregar_canje(p_codigo text, p_negocio text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k canjes; c clientes; rw recompensas; est text;
begin
  select * into k from canjes where codigo = upper(trim(p_codigo));
  if not found then
    if not puede_caja() then raise exception 'sin permiso'; end if;
    raise exception 'código de premio no existe'; end if;
  select * into c from clientes where id = k.cliente_id for update;    -- siempre primero el cliente, luego el código
  if not puede_caja_en(c.club) then raise exception 'sin permiso'; end if;
  if p_negocio is not null and p_negocio <> c.club then raise exception 'código de premio no existe'; end if;
  select * into k from canjes where codigo = k.codigo for update;
  est := estado_canje(k);
  if est <> 'pendiente' then return jsonb_build_object('ok', false, 'estado', est, 'entregado', k.entregado); end if;
  if k.recompensa_id is not null and not k.cobrado then
    select * into rw from recompensas where id = k.recompensa_id for update;
    if c.puntos < k.puntos then return jsonb_build_object('ok', false, 'estado', 'sin_puntos'); end if;
    if rw.stock <= 0 then return jsonb_build_object('ok', false, 'estado', 'agotado'); end if;
    update recompensas set stock = stock - 1 where id = rw.id;
    update clientes set puntos = puntos - k.puntos where id = c.id;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario) values (c.id, c.club, 'canje', -k.puntos, rw.nombre, auth.uid());
  end if;
  update canjes set estado='entregado', cobrado=true, entregado=now(), entregado_por=auth.uid() where codigo = k.codigo;
  return jsonb_build_object('ok', true, 'recompensa', nombre_canje(k), 'cupon', k.oferta_id is not null);
end $$;

-- Devolver una compra, entera o una parte. p_referencia identifica la devolución: repetirla no resta dos veces.
create or replace function caja_devolucion(p_ticket text, p_importe_cent int, p_referencia text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare m movimientos; prev movimientos; c clientes; hecho int; hecho_base int; veces int; queda int; imp int; base int; tramo int; falta int; tr int;
        quitar int := 0; devolver int := 0; regalo int := 0; neto int; aplicado int; resto int; total boolean;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if coalesce(trim(p_referencia),'') = '' then raise exception 'falta la referencia de la devolución'; end if;
  select * into m from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'compra';
  if not found then raise exception 'esa compra no está apuntada con tarjeta'; end if;
  select * into c from clientes where id = m.cliente_id for update;
  select * into prev from movimientos where negocio = p_negocio and ticket = p_referencia and tipo = 'devolucion';
  if found then return jsonb_build_object('repetido', true, 'puntos', prev.puntos, 'cliente', resumen_cliente(c, p_negocio)); end if;

  select coalesce(sum(-importe_cent),0), coalesce(sum(base_cent),0), count(*) into hecho, hecho_base, veces from movimientos where origen = m.id and tipo = 'devolucion';
  queda := m.importe_cent - hecho;
  imp := coalesce(p_importe_cent, queda);
  if imp < 0 or (imp = 0 and (queda > 0 or veces > 0)) then raise exception 'importe no válido'; end if;
  if imp > queda then raise exception 'esa compra ya está devuelta o el importe es mayor'; end if;
  total := imp = queda;
  -- la parte de la compra que contaba para puntos
  base := coalesce(m.base_cent, m.importe_cent);
  base := case when total then base - hecho_base else round(base::numeric * imp / m.importe_cent)::int end;
  tramo := coalesce(m.tramo_cent, (select centimos_por_tramo from reglas where negocio = p_negocio));
  resto := c.resto_cent;
  if base <= resto then resto := resto - base;
  else
    falta := base - resto; tr := ceil(falta::numeric / tramo)::int; resto := tr * tramo - falta;
    quitar := floor(tr * coalesce(m.tramo_puntos, (select puntos_por_tramo from reglas where negocio = p_negocio)) * coalesce(m.mult, 1))::int;
  end if;
  if total then select coalesce(-sum(puntos),0) into devolver from movimientos where negocio = p_negocio and ticket = p_ticket and tipo = 'descuento'; end if;
  -- si se devuelve entera la compra que trajo la bienvenida, el regalo vuelve a esperar a la próxima
  if total then select coalesce(sum(puntos),0) into regalo from movimientos where origen = m.id and tipo = 'bono'; end if;
  quitar := quitar + regalo;
  neto := devolver - quitar;
  aplicado := case when neto > 0 then neto - least(neto, c.deuda_puntos) else greatest(neto, -c.puntos) end; -- lo que vuelve paga antes lo que debía
  update clientes set bienvenida_pendiente = bienvenida_pendiente + regalo, puntos = puntos + aplicado, resto_cent = resto, deuda_puntos = deuda_puntos + (aplicado - neto) where id = c.id returning * into c;
  insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, ticket, detalle, usuario, origen, base_cent)
  values (c.id, p_negocio, 'devolucion', aplicado, -imp, p_referencia,
          case when devolver > 0 then 'Se devuelven ' || devolver || ' puntos usados' end, auth.uid(), m.id, base);
  perform auditar('devolucion', jsonb_build_object('cliente', c.id, 'ticket', p_ticket, 'importe_cent', imp, 'puntos', aplicado, 'pendiente', aplicado - neto));
  return jsonb_build_object('repetido', false, 'puntos', aplicado, 'quitados', quitar, 'devueltos', devolver, 'pendientes', c.deuda_puntos, 'cliente', resumen_cliente(c, p_negocio));
end $$;

-- =====================================================================
-- APP DEL CLIENTE
-- =====================================================================
-- Tope por hora, día y mes. Los candados hacen que las peticiones a la vez se cuenten de una en una.
-- Sin teléfono (hacerse socio) solo cuentan los del propio móvil: así nadie puede bloquear el alta de otra persona.
-- p_caja: entra con el código que le acaban de dar en caja. Solo cuentan los fallos de ese teléfono, que la caja borra al dar el código: los que hizo antes en su móvil no lo dejan fuera.
drop function if exists frena_intentos(text);
create or replace function frena_intentos(p_tel text, p_caja boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare h int; d int; m int;
begin
  perform pg_advisory_xact_lock(hashtextextended('intentos:' || auth.uid()::text, 0));
  if p_tel is not null then perform pg_advisory_xact_lock(hashtextextended('intentos:' || p_tel, 0)); end if;
  select count(*) filter (where fecha > now() - interval '1 hour'), count(*) filter (where fecha > now() - interval '1 day'), count(*) filter (where telefono = p_tel)
    into h, d, m from intentos_vincular where (telefono = p_tel or (not p_caja and user_id = auth.uid())) and fecha > now() - interval '30 days';
  if m >= 20 then return 'Demasiados intentos. Pide en caja un código para entrar.'; end if;
  if d >= 10 then return 'Demasiados intentos. Prueba mañana o pide en caja un código.'; end if;
  if h >= 5 then return 'Demasiados intentos. Prueba dentro de una hora o pide en caja un código.'; end if;
  return null;
end $$;

-- Código de 6 cifras para entrar en la app. Lo da la caja con la tarjeta delante, vale una vez y dura 15 minutos.
create table if not exists codigos_app (
  cliente_id uuid primary key references clientes(id) on delete cascade,
  codigo text not null,
  expira timestamptz not null
);
alter table codigos_app enable row level security;   -- sin reglas: solo lo tocan estas funciones
revoke all on codigos_app from anon, authenticated;
create or replace function caja_codigo_app(p_codigo text, p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; cod text := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 11))::bit(44)::bigint % 1000000)::text, 6, '0');
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  select * into t from tarjetas where codigo = trim(p_codigo);
  if not found or t.estado <> 'activa' or (t.serie = 'kebab') <> (p_negocio = 'kebab') then raise exception 'tarjeta no válida'; end if;
  delete from codigos_app where expira < now();
  insert into codigos_app(cliente_id, codigo, expira) values (t.cliente_id, cod, now() + interval '15 minutes')
  on conflict (cliente_id) do update set codigo = excluded.codigo, expira = excluded.expira;
  delete from intentos_vincular where telefono = (select telefono from clientes where id = t.cliente_id); -- quien está en caja no espera por los fallos de otro
  perform auditar('codigo_app', jsonb_build_object('cliente', t.cliente_id));
  return jsonb_build_object('codigo', cod, 'minutos', 15);
end $$;

-- Entrar en una cuenta que ya existe: teléfono y el código de caja, o las 4 últimas cifras en las tarjetas
-- del móvil y del Kebab. Las de plástico del súper, solo con código. Quien ya está dentro sigue dentro.
drop function if exists app_vincular(text, text);
create or replace function app_vincular(p_telefono text, p_ultimos4 text, p_club text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); cif text := coalesce(p_ultimos4, ''); c clientes; freno text; vale boolean := false;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if tel !~ '^[0-9]{9,12}$' or cif !~ '^([0-9]{4}|[0-9]{6})$' then raise exception 'revisa el teléfono y las cifras'; end if;
  freno := frena_intentos(tel, length(cif) = 6);
  if freno is not null then return jsonb_build_object('error', freno); end if;
  select * into c from clientes where telefono = tel and club = p_club and baja is null;
  if found and length(cif) = 6 then
    delete from codigos_app where cliente_id = c.id and codigo = cif and expira > now(); vale := found;
  elsif found then
    vale := exists(select 1 from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' and t.codigo ~ '^(962[5-9]|963)' and right(t.codigo, 4) = cif);
  end if;
  if not vale then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Los datos no coinciden. Pide en caja un código para entrar.');
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  return resumen_cliente(c);
end $$;

-- Hacerse socio desde el móvil, sin pasar por caja. El regalo de bienvenida llega con la primera compra.
-- p_codigo: la tarjeta de plástico del Kebab, si ya la tiene (las del súper se activan en caja).
create or replace function app_alta(p_nombre text, p_telefono text, p_acepta_datos boolean, p_acepta_ofertas boolean default false,
                                    p_cumple text default null, p_club text default 'supermercado', p_codigo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes; cod text; freno text;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if not exists(select 1 from negocios n join reglas r on r.negocio = n.id where n.id = p_club and n.suma_puntos) then
    return jsonb_build_object('error', 'Este club todavía no está abierto.'); end if;
  if mi_cliente() is not null then return jsonb_build_object('error', 'Este móvil ya tiene una cuenta abierta.'); end if;
  if not coalesce(p_acepta_datos, false) then return jsonb_build_object('error', 'Falta tu permiso para guardar tus datos.'); end if;
  if length(trim(coalesce(p_nombre,''))) not between 2 and 60 then return jsonb_build_object('error', 'Escribe tu nombre.'); end if;
  if tel !~ '^[6789][0-9]{8}$' then return jsonb_build_object('error', 'Escribe un teléfono de 9 cifras.'); end if;
  if p_cumple is not null and p_cumple !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then return jsonb_build_object('error', 'Revisa el cumpleaños.'); end if;
  freno := frena_intentos(null);
  if freno is not null then return jsonb_build_object('error', freno); end if;
  if exists(select 1 from clientes where telefono = tel and club = p_club) then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Ese teléfono ya tiene ' || case p_club when 'kebab' then 'cuenta. Toca «Ya tengo cuenta».' else 'tarjeta. Toca «Ya soy socio».' end);
  end if;
  if p_codigo is not null then
    perform 1 from tarjetas where codigo = p_codigo and serie = 'kebab' and p_club = 'kebab' and estado = 'disponible' for update;
    if not found then
      insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
      return jsonb_build_object('error', 'Esa tarjeta no se puede usar. Pregunta en el mostrador.'); end if;
  end if;
  insert into clientes(nombre, telefono, tipo, club, cumple, acepta_datos, acepta_ofertas, consent_fecha, ofertas_fecha, textos_version, bienvenida_pendiente)
  values (trim(p_nombre), tel, 'normal', p_club, p_cumple, true, coalesce(p_acepta_ofertas,false), now(), now(), '2026-12',
          (select puntos_bienvenida from reglas where negocio = p_club)) returning * into c;
  if p_codigo is not null then
    update tarjetas set estado = 'activa', cliente_id = c.id, asignada = now() where codigo = p_codigo;
  else
    loop
      cod := codigo_digital(p_club);
      insert into tarjetas(codigo, serie, estado, cliente_id, asignada) values (cod, p_club, 'activa', c.id, now()) on conflict do nothing;
      exit when found;
    end loop;
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
  return resumen_cliente(c);
end $$;

create or replace function app_preferencias(p_acepta_ofertas boolean) returns void
language sql security definer set search_path = public as $$
  update clientes set acepta_ofertas = coalesce(p_acepta_ofertas, false), ofertas_fecha = now() where id = mi_cliente();
$$;

-- Mira si algo ha cambiado. Es muy ligero: el móvil lo pregunta mientras se enseña el código en caja.
create or replace function app_pulso() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('puntos', c.puntos, 'mov', coalesce((select max(id) from movimientos where cliente_id = c.id), 0),
    'listos', (select count(*) from canjes k where k.cliente_id = c.id and estado_canje(k) = 'pendiente'))
  from clientes c where c.id = mi_cliente();
$$;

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
        (select id, tipo, puntos, importe_cent, descuento_cent, detalle, fecha, negocio from movimientos
          where cliente_id = c.id order by id desc limit 100) m), '[]'::jsonb),
    'canjes', coalesce((select jsonb_agg(jsonb_build_object('codigo',k.codigo,'estado',estado_canje(k),'creado',k.creado,'expira',k.expira,
        'segundos', ceil(extract(epoch from k.expira - now()))::int, 'entregado',k.entregado,'puntos',k.puntos,'cobrado',k.cobrado,
        'recompensa_id',k.recompensa_id,'oferta_id',k.oferta_id,'recompensa',nombre_canje(k)) order by k.creado desc)
        from (select * from canjes where cliente_id = c.id order by (oferta_id is not null) desc, creado desc limit 80) k), '[]'::jsonb),
    'telefono_fin', right(c.telefono,3), 'alta', c.alta, 'ha_comprado', c.ultima_compra is not null);
end $$;

-- Pedir un premio: da un código que caduca a los pocos minutos. No quita puntos hasta que lo entregan en caja.
create or replace function app_canjear(p_recompensa bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; rw recompensas; k canjes; cod text; reservado int;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  select * into rw from recompensas where id = p_recompensa;
  if not found or not rw.activa or rw.negocio <> c.club or (rw.desde is not null and rw.desde > hoy())
     or (rw.hasta is not null and rw.hasta < hoy()) then raise exception 'premio no disponible'; end if;
  select * into k from canjes x where x.cliente_id = c.id and x.recompensa_id = rw.id and not x.cobrado and estado_canje(x) = 'pendiente' limit 1;
  if not found then
    if rw.stock <= 0 then raise exception 'premio agotado'; end if;
    select coalesce(sum(puntos),0) into reservado from canjes x where x.cliente_id = c.id and not x.cobrado and estado_canje(x) = 'pendiente';
    if c.puntos < rw.puntos then raise exception 'puntos insuficientes'; end if;
    if c.puntos - reservado < rw.puntos then raise exception 'ya tienes otro premio pedido con esos puntos'; end if;
    loop cod := codigo_canje(); exit when not exists(select 1 from canjes where codigo = cod); end loop;
    insert into canjes(codigo, cliente_id, recompensa_id, puntos, cobrado, expira)
    values (cod, c.id, rw.id, rw.puntos, false, now() + make_interval(mins => coalesce((select minutos_canje from reglas where negocio = c.club), 10)))
    returning * into k;
  end if;
  return jsonb_build_object('codigo', k.codigo, 'recompensa', rw.nombre, 'puntos', k.puntos, 'expira', k.expira,
                            'segundos', ceil(extract(epoch from k.expira - now()))::int);
end $$;

create or replace function app_anular(p_codigo text) returns void
language sql security definer set search_path = public as $$
  update canjes set estado = 'anulado' where codigo = p_codigo and cliente_id = mi_cliente() and estado = 'pendiente' and not cobrado and recompensa_id is not null;
$$;

-- Activar un cupón con un toque. Vale una vez por cliente, hasta el último día de la oferta.
create or replace function app_activar(p_oferta bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes; o ofertas; k canjes; cod text;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  select * into o from app_ofertas() x where x.id = p_oferta and x.cupon and x.negocio = c.club;
  if not found then raise exception 'esa oferta ya no está'; end if;
  if c.ultima_compra is null then raise exception 'los cupones se activan después de tu primera compra'; end if; -- si no, se repetirían abriendo cuentas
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

create or replace function app_ofertas() returns setof ofertas
language sql stable security definer set search_path = public as $$
  select o.* from ofertas o
  left join clientes c on c.id = mi_cliente()
  where o.activa and o.desde <= hoy() and (o.hasta is null or o.hasta >= hoy())
    and (c.id is null or o.negocio = c.club or (c.club <> 'kebab' and o.negocio <> 'kebab'))
    and (o.segmento = 'todos'
         or (o.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (o.segmento in ('normal','restaurante','premium') and c.tipo = o.segmento))
  order by o.destacada desc, o.creado desc;
$$;

-- El cliente completa sus datos. El cumpleaños se pone una vez; para cambiarlo, en caja.
create or replace function app_datos(p_nombre text default null, p_cumple text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes;
begin
  select * into c from clientes where id = mi_cliente() for update;
  if not found then raise exception 'vincula primero tu tarjeta'; end if;
  if p_cumple is not null and p_cumple !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then raise exception 'revisa el cumpleaños'; end if;
  if p_cumple is not null and c.cumple is not null and c.cumple <> p_cumple then raise exception 'el cumpleaños solo se puede cambiar en caja'; end if;
  if p_nombre is not null and length(trim(p_nombre)) not between 2 and 60 then raise exception 'escribe tu nombre'; end if;
  update clientes set nombre = coalesce(trim(p_nombre), nombre), cumple = coalesce(cumple, p_cumple) where id = c.id returning * into c;
  return resumen_cliente(c);
end $$;

-- Baja: borra los datos personales; quedan los importes de las compras sin nombre
create or replace function dar_de_baja(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from push_subs where cliente_id = p_cliente;
  delete from mensajes where cliente_id = p_cliente;
  delete from intentos_vincular where telefono = (select telefono from clientes where id = p_cliente);
  update canjes set estado='anulado' where cliente_id = p_cliente and estado='pendiente';
  update tarjetas set estado='bloqueada', bloqueada=now(), motivo='baja del cliente' where cliente_id = p_cliente and estado='activa';
  -- también la sesión anónima del móvil (las de los trabajadores tienen correo y no se tocan)
  begin
    delete from auth.users where email is null and id in (select user_id from accesos where cliente_id = p_cliente union select user_id from clientes where id = p_cliente);
  exception when others then perform auditar('baja_sesion_sin_borrar', jsonb_build_object('cliente', p_cliente, 'error', sqlerrm)); end;
  delete from accesos where cliente_id = p_cliente;
  update clientes set nombre='(baja)', apellidos=null, telefono=null, email=null, user_id=null, cumple=null,
         acepta_ofertas=false, puntos=0, deuda_puntos=0, bienvenida_pendiente=0, baja=now() where id = p_cliente;
end $$;
create or replace function app_borrar_cuenta() returns void
language plpgsql security definer set search_path = public as $$
declare cli uuid := mi_cliente();
begin
  if cli is null then raise exception 'no hay ninguna cuenta abierta'; end if;
  perform dar_de_baja(cli);
  perform auditar('baja_desde_app', jsonb_build_object('cliente', cli));
end $$;

-- «todos» es solo para avisos del club; lo demás llega únicamente a quien aceptó ofertas
create or replace function app_mensajes() returns setof mensajes
language sql stable security definer set search_path = public as $$
  select m.* from mensajes m join clientes c on c.id = mi_cliente()
  where m.creado > now() - interval '60 days'
    and (m.cliente_id = c.id or (m.cliente_id is null and m.negocio = c.club and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
         or (m.segmento in ('normal','restaurante','premium') and c.tipo = m.segmento and c.acepta_ofertas))))
  order by m.creado desc limit 20;
$$;
create or replace function destinatarios_push(p_mensaje bigint) returns table(endpoint text, p256dh text, auth text)
language sql stable security definer set search_path = public as $$
  select s.endpoint, s.p256dh, s.auth from push_subs s join clientes c on c.id = s.cliente_id
  join mensajes m on m.id = p_mensaje
  where c.baja is null and (m.cliente_id = c.id or (m.cliente_id is null and m.negocio = c.club and (m.segmento = 'todos' or (m.segmento = 'con_ofertas' and c.acepta_ofertas)
        or (m.segmento in ('normal','restaurante','premium') and c.tipo = m.segmento and c.acepta_ofertas))));
$$;

-- =====================================================================
-- CADA DÍA: caducidad, avisos y cumpleaños
-- =====================================================================
create or replace function es_tarea() returns boolean language sql stable as $$
  select rol_jwt() = 'service_role' or (rol_jwt() = '' and session_user in ('postgres','supabase_admin'));
$$;
-- Antes la podía lanzar cualquiera con sesión. Ahora, solo el encargado o la tarea de cada noche.
create or replace function caducar_puntos() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; x record; c clientes; r reglas; q int;
begin
  if not (es_staff('admin') or es_tarea()) then raise exception 'solo administrador'; end if;
  -- uno a uno: primero el candado del cliente y después la cuenta, por si está comprando en ese momento
  for x in select a.id from clientes a join reglas b on b.negocio = a.club where a.puntos > 0 and b.caducidad_meses > 0 order by a.id loop
    select * into c from clientes where id = x.id for update;
    select * into r from reglas where negocio = c.club;
    if r.caducidad_por_punto then
      -- cada punto por su fecha: los ganados hace más de N meses que no se han gastado
      select least(c.puntos, coalesce(sum(m.puntos) filter (where m.puntos < 0 or ((m.fecha + make_interval(months => r.caducidad_meses)) at time zone 'Europe/Madrid')::date < hoy()), 0))::int
        into q from movimientos m where m.cliente_id = c.id;
    else q := case when caduca_el(c, r) < hoy() then c.puntos else 0 end; end if;
    continue when q <= 0;
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle) values (c.id, c.club, 'caducidad', -q, case when r.caducidad_por_punto then 'Puntos caducados' else 'Puntos caducados por inactividad' end);
    update clientes set puntos = puntos - q, resto_cent = case when r.caducidad_por_punto then resto_cent else 0 end where id = c.id; n := n + 1;
  end loop;
  return n;
end $$;

create or replace function tarea_diaria() returns jsonb
language plpgsql security definer set search_path = public as $$
declare x record; cad int; av int := 0; cu int := 0;
begin
  if not (es_staff('admin') or es_tarea()) then raise exception 'solo administrador'; end if;
  cad := caducar_puntos();
  delete from intentos_vincular where fecha < now() - interval '30 days';
  -- por punto, un aviso junta todo lo que caduca en esos días: a quien compra cada semana le llegan como mucho dos al mes
  for x in select c.id, c.club, r.caducidad_por_punto pp, coalesce(l.dia, caduca_el(c, r)) d, l.ultimo, least(c.puntos, coalesce(l.n, c.puntos)) puntos, hoy() + r.aviso_caducidad_dias hasta
           from clientes c join reglas r on r.negocio = c.club
           left join lateral lote_caduca(c.id, r.caducidad_meses, hoy() + r.aviso_caducidad_dias) l on r.caducidad_por_punto
           where c.baja is null and c.puntos > 0 and r.caducidad_meses > 0 and coalesce(l.dia, caduca_el(c, r)) - hoy() between 0 and r.aviso_caducidad_dias
             and case when r.caducidad_por_punto then c.aviso_caducidad is null or l.dia > c.aviso_caducidad
                 or (lote_caduca(c.id, r.caducidad_meses, hoy() + r.aviso_caducidad_dias / 2)).ultimo > c.aviso_caducidad -- lo que aún no se ha avisado, con tiempo de usarlo
               else c.aviso_caducidad is distinct from caduca_el(c, r) end loop
    insert into mensajes(titulo, texto, segmento, negocio, cliente_id)
    values ('Tus puntos caducan pronto', case when x.pp then x.puntos || case when x.puntos = 1 then ' punto caduca' else ' puntos caducan' end
              || case when x.ultimo > x.d then ' entre el ' || to_char(x.d, 'DD/MM/YYYY') || ' y el ' || to_char(x.ultimo, 'DD/MM/YYYY') else ' el ' || to_char(x.d, 'DD/MM/YYYY') end || '. Úsalos antes.'
            else 'Tienes ' || x.puntos || ' puntos hasta el ' || to_char(x.d, 'DD/MM/YYYY') || '. Haz una compra o úsalos antes.' end, 'todos', x.club, x.id);
    update clientes set aviso_caducidad = case when x.pp then x.hasta else x.d end where id = x.id; av := av + 1;
  end loop;
  for x in select id from clientes where baja is null and cumple in (to_char(hoy(), 'MM-DD'), '02-29') loop
    if regalo_cumple(x.id) > 0 then cu := cu + 1; end if;
  end loop;
  return jsonb_build_object('caducados', cad, 'avisados', av, 'cumples', cu);
end $$;

-- =====================================================================
-- GESTIÓN
-- =====================================================================
create or replace function admin_ajuste(p_cliente uuid, p_puntos int, p_motivo text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c clientes;
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  if coalesce(trim(p_motivo),'') = '' then raise exception 'pon un motivo'; end if;
  if coalesce(p_puntos,0) = 0 then raise exception 'pon los puntos'; end if;
  select * into c from clientes where id = p_cliente for update;
  if not found or c.baja is not null then raise exception 'ese cliente ya no está'; end if;
  if abs(p_puntos) > 100000 then raise exception 'son demasiados puntos: revísalo'; end if;
  if c.puntos + p_puntos < 0 then raise exception 'el saldo no puede quedar negativo'; end if;
  update clientes set puntos = puntos + p_puntos where id = c.id returning * into c;
  insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, usuario) values (c.id, c.club, 'ajuste', p_puntos, p_motivo, auth.uid());
  perform auditar('ajuste_puntos', jsonb_build_object('cliente', p_cliente, 'puntos', p_puntos, 'motivo', p_motivo));
  return resumen_cliente(c);
end $$;

create or replace function admin_historial(p_cliente uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when es_staff('admin') then coalesce((select jsonb_agg(x order by x.id desc) from
    (select m.id, m.fecha, m.tipo, m.puntos, m.importe_cent, m.descuento_cent, m.detalle, m.ticket,
       coalesce((select s.nombre from staff s where s.user_id = m.usuario), case when m.ticket is not null then 'Caja' end) quien
     from movimientos m where m.cliente_id = p_cliente order by m.id desc limit 200) x), '[]'::jsonb) end;
$$;

create or replace function admin_buscar(p_texto text, p_negocio text default 'supermercado') returns jsonb
language sql stable security definer set search_path = public as $$
  select case when es_staff('admin') then coalesce((select jsonb_agg(x) from
    (select c.id, c.nombre, c.apellidos, c.telefono, c.tipo, c.puntos, c.acepta_ofertas, c.cumple, c.alta, c.ultima_compra,
       (select codigo from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' order by asignada desc limit 1) tarjeta,
       (select count(*) from movimientos m where m.cliente_id = c.id and m.tipo = 'compra') compras
     from clientes c where c.baja is null and c.club = p_negocio
       and (coalesce(p_texto,'') = '' or translate(lower(c.nombre || ' ' || coalesce(c.apellidos,'')), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc') -- «fatima» encuentra a Fátima
              like '%' || translate(lower(p_texto), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc') || '%' or c.telefono like '%' || p_texto || '%'
            or exists(select 1 from tarjetas t where t.cliente_id = c.id and t.codigo like '%' || p_texto || '%'))
     order by c.alta desc limit 200) x), '[]'::jsonb) end;
$$;

drop function if exists admin_resumen();
create or replace function admin_resumen(p_negocio text default 'supermercado') returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not es_staff('admin') then null else jsonb_build_object(
    'socios', (select count(*) from clientes where baja is null and club = p_negocio),
    'socios_ofertas', (select count(*) from clientes where acepta_ofertas and baja is null and club = p_negocio),
    'nuevos_30d', (select count(*) from clientes where baja is null and club = p_negocio and alta > now()-interval '30 days'),
    'vuelven_30d', (select count(*) from (select cliente_id from movimientos where tipo='compra' and negocio = p_negocio and fecha > now()-interval '30 days'
                    group by cliente_id having count(distinct (fecha at time zone 'Europe/Madrid')::date) > 1) v),
    'compran_30d', (select count(distinct cliente_id) from movimientos where tipo='compra' and negocio = p_negocio and fecha > now()-interval '30 days'),
    'tarjetas', (select jsonb_object_agg(estado, n) from (select estado, count(*) n from tarjetas where (serie = 'kebab') = (p_negocio = 'kebab') group by estado) x),
    'ventas_30d_cent', (select coalesce(sum(importe_cent),0) from movimientos where tipo in ('compra','devolucion') and negocio = p_negocio and fecha > now()-interval '30 days'),
    'compras_30d', (select count(*) from movimientos where tipo='compra' and negocio = p_negocio and fecha > now()-interval '30 days'),
    'puntos_vivos', (select coalesce(sum(puntos),0) from clientes where club = p_negocio),
    'canjes_pendientes', (select count(*) from canjes k join clientes c on c.id = k.cliente_id where estado_canje(k)='pendiente' and k.recompensa_id is not null and c.club = p_negocio),
    'top_premios', (select coalesce(jsonb_agg(x),'[]') from (select r.nombre, count(*) n from canjes k join recompensas r on r.id=k.recompensa_id
                    where r.negocio = p_negocio and k.estado = 'entregado' group by r.nombre order by n desc limit 8) x),
    'cupones', (select coalesce(jsonb_agg(x),'[]') from (select o.titulo, count(*) activados, count(*) filter (where k.estado='entregado') usados
                    from canjes k join ofertas o on o.id=k.oferta_id where o.negocio = p_negocio group by o.id, o.titulo order by 2 desc limit 10) x),
    'ofertas', (select coalesce(jsonb_agg(x),'[]') from (select titulo, vistas, clics from ofertas where negocio = p_negocio order by clics desc limit 10) x)
  ) end;
$$;

drop function if exists admin_lista_ofertas();
create or replace function admin_lista_ofertas(p_negocio text default 'supermercado') returns table(nombre text, telefono text, email text, tipo text)
language sql stable security definer set search_path = public as $$
  select nombre, telefono, email, tipo from clientes where acepta_ofertas and baja is null and club = p_negocio and es_staff('admin') order by nombre;
$$;

create or replace function admin_baja_cliente(p_cliente uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not es_staff('admin') then raise exception 'solo administrador'; end if;
  perform dar_de_baja(p_cliente);
  perform auditar('baja_cliente', jsonb_build_object('cliente', p_cliente));
end $$;

-- Cambiar de tarjeta: la nueva tiene que ser del mismo club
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
    if t.cliente_id is null then raise exception 'la tarjeta no tiene cliente'; end if;
    select * into n from tarjetas where codigo = p_nuevo for update;
    if not found or n.estado <> 'disponible' or (n.serie = 'kebab') <> (t.serie = 'kebab') then raise exception 'la tarjeta nueva no está disponible'; end if;
    update tarjetas set estado='activa', cliente_id=t.cliente_id, asignada=now() where codigo=p_nuevo;
    update tarjetas set estado='bloqueada', bloqueada=coalesce(bloqueada,now()), motivo='sustituida por '||p_nuevo where codigo=p_codigo;
  elsif p_accion = 'desbloquear' then
    if exists(select 1 from clientes where id = t.cliente_id and baja is not null) then raise exception 'el cliente de esa tarjeta se dio de baja'; end if;
    if t.cliente_id is not null and exists(select 1 from tarjetas where cliente_id = t.cliente_id and estado = 'activa' and codigo <> p_codigo) then
      raise exception 'ese cliente ya tiene otra tarjeta activa'; end if;
    update tarjetas set estado = case when cliente_id is null then 'disponible' else 'activa' end, bloqueada=null, motivo=null where codigo=p_codigo;
  else raise exception 'acción no válida'; end if;
  perform auditar('tarjeta_'||p_accion, jsonb_build_object('codigo',p_codigo,'nuevo',p_nuevo));
  return jsonb_build_object('ok',true);
end $$;

-- =====================================================================
-- PERMISOS: lo interno no se puede llamar desde el móvil
-- =====================================================================
-- Las fichas y las compras, solo el encargado y cada cliente las suyas. El cajero usa las funciones de caja de su tienda.
drop policy if exists cli_clientes on clientes;
create policy cli_clientes on clientes for select using (id = mi_cliente() or es_staff('admin'));
drop policy if exists cli_tarjetas on tarjetas;
create policy cli_tarjetas on tarjetas for select using (cliente_id = mi_cliente() or es_staff('admin'));
drop policy if exists cli_movs on movimientos;
create policy cli_movs on movimientos for select using (cliente_id = mi_cliente() or es_staff('admin'));
drop policy if exists cli_canjes on canjes;
create policy cli_canjes on canjes for select using (cliente_id = mi_cliente() or es_staff('admin'));
drop policy if exists st_mensajes on mensajes;
create policy st_mensajes on mensajes for select using (es_staff('admin'));
revoke all on push_subs from anon, authenticated;

create or replace function caja_ultimas(p_negocio text, p_cliente uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  return coalesce((select jsonb_agg(x) from
    (select m.ticket, m.fecha, m.puntos, m.importe_cent, c.nombre,
       (select coalesce(-sum(d.importe_cent),0) from movimientos d where d.origen = m.id and d.tipo = 'devolucion') devuelto,
       exists(select 1 from movimientos d where d.origen = m.id and d.tipo = 'devolucion') hay_devolucion
     from movimientos m join clientes c on c.id = m.cliente_id
     where m.negocio = p_negocio and m.tipo = 'compra' and (p_cliente is null or m.cliente_id = p_cliente)
     order by m.fecha desc limit 20) x), '[]'::jsonb);
end $$;

-- Avisos al móvil: solo a los servicios de Google, Apple, Mozilla y Microsoft, y como mucho 5 móviles por cliente
create or replace function app_push_guardar(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := mi_cliente();
begin
  if c is null then raise exception 'vincula primero tu tarjeta'; end if;
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|mozilla\.com|notify\.windows\.com)/' then raise exception 'suscripción no válida'; end if;
  if not exists(select 1 from push_subs where endpoint = p_endpoint) and (select count(*) from push_subs where cliente_id = c) >= 5 then
    raise exception 'ya tienes los avisos puestos en 5 móviles'; end if;
  insert into push_subs(endpoint, cliente_id, p256dh, auth) values (p_endpoint, c, p_p256dh, p_auth)
  on conflict (endpoint) do update set cliente_id = excluded.cliente_id, p256dh = excluded.p256dh, auth = excluded.auth;
end $$;

grant update (cumple) on clientes to authenticated;  -- la regla ad_clientes_upd solo deja al encargado
-- Solo las del Club: en la misma base hay otras (los pedidos de la web) que no se tocan
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^(web_|admin_pedido)'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('revoke execute on function %s from public', f); end loop;
end $$;
revoke execute on function hoy(), mult_hoy(reglas), codigo_canje(), codigo_digital(text), caduca_el(clientes,reglas), estado_canje(canjes), nombre_canje(canjes),
  resumen_cliente(clientes,text), regalo_cumple(uuid), puede_caja(), puede_caja_en(text), auditar(text,jsonb), dar_de_baja(uuid), es_tarea(), rol_jwt(), trg_auditar(), destinatarios_push(bigint), frena_intentos(text,boolean), lote_caduca(uuid,int,date)
  from anon, authenticated;
revoke execute on function app_vincular(text,text,text), app_alta(text,text,boolean,boolean,text,text,text), app_pulso(), app_yo(), app_canjear(bigint), app_anular(text),
  app_activar(bigint), app_datos(text,text), app_borrar_cuenta(), app_mensajes(), app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo(),
  caja_identificar(text,text), caja_alta(text,text,text,text,boolean,boolean,text), caja_compra(text,int,text,int,text,int), caja_entregar_canje(text,text), caja_devolucion(text,int,text,text), caja_ultimas(text,uuid), caja_codigo_app(text,text),
  caducar_puntos(), tarea_diaria(), admin_ajuste(uuid,int,text), admin_historial(uuid), admin_buscar(text,text), admin_resumen(text), admin_lista_ofertas(text), admin_baja_cliente(uuid),
  admin_tarjeta(text,text,text,text) from anon;
grant execute on function app_vincular(text,text,text), app_alta(text,text,boolean,boolean,text,text,text), app_pulso(), app_yo(), app_canjear(bigint), app_anular(text),
  app_activar(bigint), app_datos(text,text), app_borrar_cuenta(), app_mensajes(), app_push_guardar(text,text,text), app_push_borrar(text), app_push_activo(),
  caja_identificar(text,text), caja_alta(text,text,text,text,boolean,boolean,text), caja_compra(text,int,text,int,text,int), caja_entregar_canje(text,text), caja_devolucion(text,int,text,text), caja_ultimas(text,uuid), caja_codigo_app(text,text),
  caducar_puntos(), tarea_diaria(), admin_ajuste(uuid,int,text), admin_historial(uuid), admin_buscar(text,text), admin_resumen(text), admin_lista_ofertas(text), admin_baja_cliente(uuid),
  admin_tarjeta(text,text,text,text) to authenticated;
grant execute on function app_ofertas(), es_staff(text), mi_cliente() to anon, authenticated;
grant execute on all functions in schema public to service_role;

commit;

-- ===== supabase/migrations/008_caja_y_app.sql =====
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
create or replace function caja_alta(p_codigo text, p_nombre text, p_apellidos text, p_telefono text,
                                     p_acepta_datos boolean, p_acepta_ofertas boolean,
                                     p_negocio text default 'supermercado') returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tarjetas; c clientes; r reglas; tel text := nullif(normalizar_tel(p_telefono),''); cod text := nullif(trim(p_codigo),'');
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if not coalesce(p_acepta_datos,false) then raise exception 'falta el consentimiento del cliente'; end if;
  if coalesce(trim(p_nombre),'') = '' then raise exception 'falta el nombre'; end if;
  if tel is not null and exists(select 1 from clientes where club = p_negocio and telefono = tel) then
    raise exception 'ese teléfono ya tiene tarjeta. Para darle esta, cámbiala en Gestión, Tarjetas'; end if;
  if cod is null then
    if tel is null then raise exception 'sin tarjeta hace falta el teléfono'; end if;
    loop
      cod := codigo_digital(p_negocio);
      insert into tarjetas(codigo, serie, estado) values (cod, p_negocio, 'disponible') on conflict do nothing;
      exit when found;
    end loop;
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
          left join tickets t on t.movimiento_id = v.id where v.cliente_id = c.id order by v.id desc limit 100) m), '[]'::jsonb),
    'canjes', coalesce((select jsonb_agg(jsonb_build_object('codigo',k.codigo,'estado',estado_canje(k),'creado',k.creado,'expira',k.expira,
        'segundos', ceil(extract(epoch from k.expira - now()))::int, 'entregado',k.entregado,'puntos',k.puntos,'cobrado',k.cobrado,
        'recompensa_id',k.recompensa_id,'oferta_id',k.oferta_id,'recompensa',nombre_canje(k)) order by k.creado desc)
        from (select * from canjes where cliente_id = c.id order by (oferta_id is not null) desc, creado desc limit 80) k), '[]'::jsonb),
    'telefono_fin', right(c.telefono,3), 'alta', c.alta, 'ha_comprado', c.ultima_compra is not null);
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

-- ===== supabase/migrations/009_copias.sql =====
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

-- ===== supabase/migrations/011_productos_y_pedidos.sql =====
-- CLUB SUHAIL - 011: los productos de las dos apps (fotos, precios y opciones) y los pedidos. Solo añade: no cambia clientes, tarjetas, puntos ni compras.
-- 1. La carta del Kebab y las familias del súper, que se llevan desde Gestión.   2. Pedir desde el móvil y llevar los pedidos en la tienda.   3. Cupones que descuentan solos.
-- Los pedidos nacen APAGADOS: el encargado los enciende en Gestión cuando quiera.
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
  tipo     text not null default 'familia' check (tipo in ('familia','conjunto')),  -- conjunto: productos de varias familias que van juntos («Para hacer cuscús»)
  refs     text[] not null default '{}',                               -- los productos del conjunto, en su orden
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
  ref          text not null check (ref ~ '^[a-z0-9-]{1,60}$'),        -- en el súper, el código de barras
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
alter table negocios
  add column if not exists pedidos text not null default 'no' check (pedidos in ('no','llegar','antes')),  -- no: apagado · llegar: se prepara cuando el cliente llega y paga · antes: se prepara antes de que llegue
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
    'secciones', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('ref', s.ref, 'nombre', s.nombre, 'corto', s.corto, 'nota', s.nota, 'foto', s.foto_url, 'tipo', s.tipo,
        'refs', nullif(s.refs, '{}'), 'combina', nullif(s.combina, '{}'))) order by s.orden, s.id) from cat_secciones s where s.negocio = n.id and s.activa), '[]'::jsonb),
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
  if n.pedidos = 'no' then return jsonb_build_object('error', 'Ahora no se puede pedir desde la app.', 'por', 'apagado'); end if;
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
  if k.estado <> 'recibido' then raise exception 'ya lo están preparando: díselo en el mostrador'; end if;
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
        'productos', coalesce((select jsonb_agg(jsonb_build_object('ref', ref, 't', t, 'n', n, 'c', cent, 'f', (select foto_url from cat_productos p where p.negocio = p_negocio and p.ref = z.ref)) order by n desc, cent desc) from (
            select coalesce(nullif(x->>'e', ''), x->>'n') ref, min(x->>'n') t, sum(case when x->>'kg' = 'true' then 1 else greatest(1, round((x->>'q')::numeric)) end)::int n, sum((x->>'i')::int - coalesce((x->>'o')::int, 0)) cent
            from c join tickets t on t.movimiento_id = c.id cross join lateral jsonb_array_elements(t.detalle->'l') x group by 1 order by 3 desc, 4 desc limit 30) z), '[]'::jsonb)));
  end if;
  -- neto: lo cobrado menos lo que se haya devuelto después en «Tarjetas», como en las ventas del súper
  return (with c as (select * from comandas where negocio = p_negocio and dia >= d), v as (select c.*, total_cent - coalesce((select -sum(x.importe_cent) from movimientos m join movimientos x on x.origen = m.id and x.tipo = 'devolucion' where m.negocio = c.negocio and m.ticket = 'app:' || c.codigo and m.tipo = 'compra'), 0)::int neto from c where cobrado is not null and estado not in ('cancelado', 'no_recogido'))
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
-- Hacerse la cuenta: también cuando los puntos están apagados pero se puede pedir
create or replace function app_alta(p_nombre text, p_telefono text, p_acepta_datos boolean, p_acepta_ofertas boolean default false,
                                    p_cumple text default null, p_club text default 'supermercado', p_codigo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tel text := normalizar_tel(p_telefono); c clientes; cod text; freno text;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if not exists(select 1 from negocios n join reglas r on r.negocio = n.id where n.id = p_club and (n.suma_puntos or n.pedidos <> 'no')) then
    return jsonb_build_object('error', 'Este club todavía no está abierto.'); end if;
  if mi_cliente() is not null then return jsonb_build_object('error', 'Este móvil ya tiene una cuenta abierta.'); end if;
  if not coalesce(p_acepta_datos, false) then return jsonb_build_object('error', 'Falta tu permiso para guardar tus datos.'); end if;
  if length(trim(coalesce(p_nombre,''))) not between 2 and 60 then return jsonb_build_object('error', 'Escribe tu nombre.'); end if;
  if tel !~ '^[6789][0-9]{8}$' then return jsonb_build_object('error', 'Escribe un teléfono de 9 cifras.'); end if;
  if p_cumple is not null and p_cumple !~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' then return jsonb_build_object('error', 'Revisa el cumpleaños.'); end if;
  freno := frena_intentos(null);
  if freno is not null then return jsonb_build_object('error', freno); end if;
  if exists(select 1 from clientes where telefono = tel and club = p_club) then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Ese teléfono ya tiene ' || case p_club when 'kebab' then 'cuenta. Toca «Ya tengo cuenta».' else 'tarjeta. Toca «Ya soy socio».' end);
  end if;
  if p_codigo is not null then
    perform 1 from tarjetas where codigo = p_codigo and serie = 'kebab' and p_club = 'kebab' and estado = 'disponible' for update;
    if not found then
      insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
      return jsonb_build_object('error', 'Esa tarjeta no se puede usar. Pregunta en el mostrador.'); end if;
  end if;
  insert into clientes(nombre, telefono, tipo, club, cumple, acepta_datos, acepta_ofertas, consent_fecha, ofertas_fecha, textos_version, bienvenida_pendiente)
  values (trim(p_nombre), tel, 'normal', p_club, p_cumple, true, coalesce(p_acepta_ofertas,false), now(), now(), '2026-12',
          (select puntos_bienvenida from reglas where negocio = p_club)) returning * into c;
  if p_codigo is not null then
    update tarjetas set estado = 'activa', cliente_id = c.id, asignada = now() where codigo = p_codigo;
  else
    loop
      cod := codigo_digital(p_club);
      insert into tarjetas(codigo, serie, estado, cliente_id, asignada) values (cod, p_club, 'activa', c.id, now()) on conflict do nothing;
      exit when found;
    end loop;
  end if;
  insert into accesos(user_id, cliente_id) values (auth.uid(), c.id)
  on conflict (user_id) do update set cliente_id = excluded.cliente_id, creado = now();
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
-- Con tope, 60 veces por hora y 200 al día cada trabajador: nadie se va a llevar la lista de clientes a base de probar
create or replace function caja_buscar(p_texto text, p_negocio text default 'supermercado') returns jsonb language plpgsql security definer set search_path = public as $$
declare t text := trim(left(coalesce(p_texto, ''), 60)); q text := translate(lower(t), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc'); tel text := normalizar_tel(t); es_tel boolean := t ~ '^[0-9 +().-]+$'; yo text := 'buscar:' || auth.uid(); hora int; dia int;
begin
  if not puede_caja_en(p_negocio) then raise exception 'sin permiso'; end if;
  if (es_tel and length(tel) < 4) or length(q) < 3 then return '[]'; end if;
  select count(*) filter (where fecha > now() - interval '1 hour'), count(*) into hora, dia from intentos_vincular where telefono = yo and fecha > now() - interval '1 day';
  if hora >= 60 or dia >= 200 then raise exception 'has buscado muchas veces: pide su código o prueba más tarde'; end if;
  insert into intentos_vincular(telefono) values (yo);
  return coalesce((select jsonb_agg(x) from (
    select j.codigo, trim(c.nombre || ' ' || coalesce(c.apellidos, '')) nombre, coalesce(right(c.telefono, 3), '') fin
    from clientes c join lateral (select codigo from tarjetas where cliente_id = c.id and estado = 'activa' order by asignada desc limit 1) j on true
    where c.club = p_negocio and c.baja is null and case when es_tel then right(c.telefono, length(tel)) = tel
      else position(' ' || q in ' ' || translate(lower(c.nombre || ' ' || coalesce(c.apellidos, '')), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc')) > 0 end
    order by c.alta desc limit 8) x), '[]'::jsonb);
end $$;

-- «Lo que sueles llevar»: sale solo de los tickets de ese cliente. Con el código de barras de cada línea (lo mandará la caja) lleva también su foto
create or replace function app_habituales() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('n', z.n, 'veces', z.veces, 'p', z.p, 'ref', p.ref, 'foto', p.foto_url)) order by z.veces desc, z.ultima desc), '[]'::jsonb)
  from (select l->>'n' n, count(distinct t.movimiento_id) veces, max(t.creado) ultima, (array_agg((l->>'p')::int order by t.creado desc))[1] p, max(l->>'e') e
        from tickets t cross join lateral jsonb_array_elements(t.detalle->'l') l where t.cliente_id = mi_cliente() and t.creado > now() - interval '6 months'
        group by 1 having count(distinct t.movimiento_id) >= 2 order by 2 desc, 3 desc limit 12) z
  left join lateral (select x.ref, x.foto_url from cat_productos x where x.negocio = 'supermercado' and x.activo and (x.ref = z.e or lower(x.nombre) = lower(z.n)) order by (x.ref = z.e) desc nulls last limit 1) p on true;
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
    delete from canjes where cliente_id = any(viejos); delete from movimientos where cliente_id = any(viejos); update tarjetas set cliente_id = null where cliente_id = any(viejos); delete from clientes where id = any(viejos); end if;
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
revoke execute on function trg_cat_version(), trg_cat_opciones(), trg_cat_precio(), trg_cat_foto(), trg_horas(), trg_comanda(), trg_baja_comandas(), cat_mira_opciones(jsonb), cat_precio(cat_productos), cat_grupos_de(cat_productos), puede(text,text), abierto(jsonb,timestamptz),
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

-- ===== supabase/migrations/012_catalogo.sql =====
-- CLUB SUHAIL - 012: el catálogo. La carta del Kebab (53 platos, con sus opciones) y las familias del Supermercado (190 productos, sin precio: el encargado no los ha dado).
-- La escribe herramientas/catalogo.py. Solo pone lo que falta: si se vuelve a aplicar, lo que el encargado haya cambiado en Gestión se queda como está.
-- Los precios son los del local (carta impresa). El kebab de pollo va sin bebida (encargado, 24-12-2026). Alérgenos: sin poner hasta que él los dé.
begin;
insert into cat_grupos(negocio, ref, nombre, tipo, min, max, repite, opciones)
select 'kebab', x->>'ref', x->>'nombre', x->>'tipo', (x->>'min')::int, (x->>'max')::int, (x->>'repite')::boolean, x->'opciones'
from jsonb_array_elements($cat$[
  {"ref": "pan", "nombre": "¿Cómo lo quieres?", "tipo": "elige", "min": 1, "max": 1, "repite": false, "opciones": [{"id": "pita", "nombre": "Pita", "foto": "img/k/i-pan.webp"}, {"id": "rollo", "nombre": "Rollo", "foto": "img/k/i-tortilla.webp"}]},
  {"ref": "bebida", "nombre": "Tu bebida", "tipo": "elige", "min": 1, "max": 1, "repite": false, "opciones": [{"id": "coca-cola", "nombre": "Coca-Cola", "foto": "img/k/lata-coca.webp"}, {"id": "fanta", "nombre": "Fanta", "foto": "img/k/lata-fanta.webp"}, {"id": "sprite", "nombre": "Sprite", "foto": "img/k/lata-sprite.webp"}, {"id": "seven-up", "nombre": "Seven Up", "foto": "img/k/lata-sieteup.webp"}, {"id": "nestea", "nombre": "Nestea", "foto": "img/k/lata-nestea.webp"}]},
  {"ref": "sin", "nombre": "¿Le quitamos algo?", "tipo": "quita", "min": 0, "max": 8, "repite": false, "opciones": [{"id": "lechuga", "nombre": "Lechuga"}, {"id": "tomate", "nombre": "Tomate"}, {"id": "cebolla", "nombre": "Cebolla"}, {"id": "lombarda", "nombre": "Lombarda"}, {"id": "ensalada", "nombre": "Ensalada"}, {"id": "salsa-blanca", "nombre": "Salsa blanca"}, {"id": "ketchup", "nombre": "Kétchup"}, {"id": "salsa-picante", "nombre": "Salsa picante"}]},
  {"ref": "extras", "nombre": "Ponle más", "tipo": "extra", "min": 0, "max": 6, "repite": true, "opciones": [{"id": "queso", "nombre": "Queso extra", "suma": 100, "foto": "img/k/queso-extra.webp"}, {"id": "carne", "nombre": "Carne extra", "suma": 200, "foto": "img/k/carne-extra.webp"}]},
  {"ref": "salsas", "nombre": "Más salsa", "tipo": "extra", "min": 0, "max": 6, "repite": true, "opciones": [{"id": "ketchup", "nombre": "Kétchup", "suma": 50, "foto": "img/k/ketchup.webp", "nota": "Dulce y de tomate. La clásica, no falla."}, {"id": "mayonesa", "nombre": "Mayonesa", "suma": 50, "foto": "img/k/mayonesa.webp", "nota": "Cremosa, va con todo."}, {"id": "salsa-blanca", "nombre": "Salsa blanca", "suma": 50, "foto": "img/k/salsa-blanca.webp", "nota": "Suave, de yogur y ajo. La de siempre."}, {"id": "salsa-picante", "nombre": "Salsa picante", "suma": 50, "foto": "img/k/salsa-picante.webp", "nota": "Roja y picante. Para quien la quiere con fuerza."}, {"id": "alioli", "nombre": "Alioli", "suma": 100, "foto": "img/k/s-alioli.webp", "nota": "Cremosa, de ajo y aceite."}, {"id": "barbacoa", "nombre": "Barbacoa", "suma": 100, "foto": "img/k/s-barbacoa.webp", "nota": "Ahumada, con un toque dulce."}, {"id": "argelina", "nombre": "Argelina", "suma": 100, "foto": "img/k/s-argelina.webp", "nota": "Pica un poco. Lleva cebolla y especias."}, {"id": "samurai", "nombre": "Samurái", "suma": 100, "foto": "img/k/s-samurai.webp", "nota": "Cremosa y muy picante."}, {"id": "andalouse", "nombre": "Andalouse", "suma": 100, "foto": "img/k/s-andalouse.webp", "nota": "Cremosa, de mayonesa, tomate y especias."}]}
]$cat$::jsonb) x on conflict (negocio, ref) do nothing;
insert into cat_secciones(negocio, ref, nombre, corto, nota, foto_url, tipo, refs, combina, orden)
select 'kebab', x->>'ref', x->>'nombre', x->>'corto', x->>'nota', x->>'foto_url', coalesce(x->>'tipo', 'familia'),
  array(select jsonb_array_elements_text(coalesce(x->'refs', '[]'))), array(select jsonb_array_elements_text(coalesce(x->'combina', '[]'))), k * 10
from jsonb_array_elements($cat$[
  {"ref": "packs", "nombre": "Packs Suhail", "corto": "Packs", "nota": "Kebab, hamburguesa, alitas y bebida, todo junto", "foto_url": "img/k/pack-mix.webp", "tipo": "familia", "combina": ["dulces", "batido-zaza", "patatas-fritas"]},
  {"ref": "menus", "nombre": "Menús", "nota": "Con patatas y bebida", "foto_url": "img/k/menu-kebab-ternera.webp", "tipo": "familia", "combina": ["alitas-5", "dulces", "batido-zaza"]},
  {"ref": "kebabs", "nombre": "Kebabs", "nota": "En pita o en rollo", "foto_url": "img/k/kebabs.webp", "tipo": "familia", "combina": ["patatas-fritas", "lata", "alitas-5", "dulces"]},
  {"ref": "box", "nombre": "Kebab Box", "corto": "Box", "nota": "La carne sobre patatas, con su bebida", "foto_url": "img/k/box-pollo.webp", "tipo": "familia", "combina": ["alitas-5", "dulces", "batido-zaza"]},
  {"ref": "tacos", "nombre": "Tacos franceses", "corto": "Tacos", "nota": "M, L o XL", "foto_url": "img/k/tacos-ll.webp", "tipo": "familia", "combina": ["alitas-5", "dulces"]},
  {"ref": "hamburguesas", "nombre": "Hamburguesas", "nota": "De pollo o de ternera, sencilla o doble", "foto_url": "img/k/hamburguesa-ternera-doble.webp", "tipo": "familia", "combina": ["patatas-fritas", "lata", "alitas-5", "batido-zaza"]},
  {"ref": "alitas", "nombre": "Alitas de pollo", "corto": "Alitas", "nota": "Crujientes, en su cubo", "foto_url": "img/k/alitas-5.webp", "tipo": "familia", "combina": ["patatas-fritas", "lata", "dulces"]},
  {"ref": "barbacoa", "nombre": "Barbacoa", "nota": "Hecho a la parrilla", "foto_url": "img/k/pinchitos-pollo.webp", "tipo": "familia", "combina": ["patatas-fritas", "lata", "dulces"]},
  {"ref": "marroqui", "nombre": "Especialidad marroquí", "corto": "Marroquí", "nota": "Como en Marruecos", "foto_url": "img/k/harira.webp", "tipo": "familia", "combina": ["dulces", "batido-zaza", "harira"]},
  {"ref": "extras", "nombre": "Patatas y extras", "corto": "Patatas", "foto_url": "img/k/patatas-fritas.webp", "tipo": "familia"},
  {"ref": "bebidas", "nombre": "Bebidas", "foto_url": "img/k/latas.webp", "tipo": "familia"}
]$cat$::jsonb) with ordinality z(x, k) on conflict (negocio, ref) do nothing;
insert into cat_productos(negocio, seccion, ref, nombre, detalle, descripcion, foto_url, fotos, precio_cent, opciones, lleva, usa, saber, etiquetas, menu, orden)
select 'kebab', x->>'seccion', x->>'ref', x->>'nombre', x->>'detalle', x->>'descripcion', x->>'foto_url', coalesce(x->'fotos', '{}'), (x->>'precio_cent')::int, coalesce(x->'opciones', '[]'),
  array(select jsonb_array_elements_text(coalesce(x->'lleva', '[]'))), array(select jsonb_array_elements_text(coalesce(x->'usa', '[]'))), x->'saber', array(select jsonb_array_elements_text(coalesce(x->'etiquetas', '[]'))), x->'menu', k * 10
from jsonb_array_elements($cat$[
  {"seccion": "packs", "ref": "pack-pollo", "nombre": "Pack Suhail Pollo", "descripcion": "Un kebab de pollo, una hamburguesa de pollo, 2 alitas y una lata.", "foto_url": "img/k/pack-pollo.webp", "precio_cent": 999, "opciones": [{"de": "pan", "nombre": "El kebab, ¿cómo lo quieres?"}, {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, "bebida"], "lleva": ["Kebab de pollo", "Hamburguesa de pollo", "2 alitas", "1 lata"], "usa": ["pollo", "alitas"], "etiquetas": ["recomendado"]},
  {"seccion": "packs", "ref": "pack-ternera", "nombre": "Pack Suhail Ternera", "descripcion": "Un kebab de ternera, una hamburguesa de ternera, 3 alitas y 2 latas.", "foto_url": "img/k/pack-ternera.webp", "precio_cent": 1499, "opciones": [{"de": "pan", "nombre": "El kebab, ¿cómo lo quieres?"}, {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, {"de": "bebida", "nombre": "Las 2 latas", "min": 2, "max": 2, "repite": true}], "lleva": ["Kebab de ternera", "Hamburguesa de ternera", "3 alitas", "2 latas"], "usa": ["ternera", "alitas"]},
  {"seccion": "packs", "ref": "pack-mix", "nombre": "Pack Suhail Mix", "descripcion": "Dos kebabs de pollo, una hamburguesa de pollo, 5 alitas, patatas y 3 latas. Para compartir.", "foto_url": "img/k/pack-mix.webp", "precio_cent": 1999, "opciones": [{"de": "pan", "nombre": "Los 2 kebabs, ¿cómo los quieres?", "min": 2, "max": 2, "repite": true}, {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, {"de": "bebida", "nombre": "Las 3 latas", "min": 3, "max": 3, "repite": true}], "lleva": ["2 kebabs de pollo", "Hamburguesa de pollo", "5 alitas", "Patatas", "3 latas"], "usa": ["pollo", "patatas", "alitas"], "etiquetas": ["destacado"]},
  {"seccion": "menus", "ref": "menu-kebab", "nombre": "Menú kebab", "descripcion": "Elige pollo, ternera, kebda o mixto, en pita o en rollo. Va con patatas y bebida.", "foto_url": "img/k/menu-kebab-pollo-rollo.webp", "fotos": {"carne:pollo": "img/k/menu-kebab-pollo.webp", "carne:pollo+pan:rollo": "img/k/menu-kebab-pollo-rollo.webp", "carne:ternera": "img/k/menu-kebab-ternera.webp", "carne:ternera+pan:pita": "img/k/menu-kebab-ternera-pita.webp", "carne:kebda": "img/k/menu-kebab-kebda.webp", "carne:mixto": "img/k/menu-kebab-mixto.webp"}, "precio_cent": 600, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}, {"id": "kebda", "nombre": "Kebda", "suma": 0, "foto": "img/k/i-kebda.webp", "nota": "Hígado salteado con especias"}, {"id": "mixto", "nombre": "Mixto", "suma": 100, "foto": "img/k/carne-extra.webp", "nota": "Pollo y ternera"}]}, "pan", "bebida", {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, "extras", "salsas"], "usa": ["patatas"], "etiquetas": ["destacado"]},
  {"seccion": "menus", "ref": "menu-plato", "nombre": "Menú plato kebab", "descripcion": "La carne en el plato, con ensalada y patatas. La bebida va incluida.", "foto_url": "img/k/menu-plato.webp", "precio_cent": 800, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}, {"id": "kebda", "nombre": "Kebda", "suma": 0, "foto": "img/k/i-kebda.webp", "nota": "Hígado salteado con especias"}, {"id": "mixto", "nombre": "Mixto", "suma": 100, "foto": "img/k/carne-extra.webp", "nota": "Pollo y ternera"}]}, "bebida", {"de": "sin", "solo": ["ensalada"]}, "extras", "salsas"], "usa": ["patatas"]},
  {"seccion": "menus", "ref": "menu-box", "nombre": "Menú kebab box", "descripcion": "La caja con su carne, unas patatas aparte y la bebida.", "foto_url": "img/k/menu-box.webp", "precio_cent": 700, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}]}, "bebida", {"de": "sin", "solo": ["ensalada", "salsa-blanca", "ketchup", "salsa-picante"]}, "extras", "salsas"], "usa": ["patatas"]},
  {"seccion": "menus", "ref": "menu-hamburguesa", "nombre": "Menú hamburguesa", "descripcion": "La hamburguesa de pollo o de ternera, con patatas y bebida.", "foto_url": "img/k/menu-hamburguesa-ternera.webp", "fotos": {"carne:pollo": "img/k/menu-hamburguesa-pollo.webp", "carne:ternera": "img/k/menu-hamburguesa-ternera.webp"}, "precio_cent": 600, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}]}, "bebida", {"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["patatas"]},
  {"seccion": "menus", "ref": "menu-hamburguesa-doble", "nombre": "Menú hamburguesa doble", "descripcion": "La hamburguesa doble, de pollo o de ternera, con patatas y bebida.", "foto_url": "img/k/menu-doble-ternera.webp", "fotos": {"carne:pollo": "img/k/menu-doble-pollo.webp", "carne:ternera": "img/k/menu-doble-ternera.webp"}, "precio_cent": 900, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 200, "foto": "img/k/i-ternera.webp"}]}, "bebida", {"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["patatas"]},
  {"seccion": "menus", "ref": "menu-alitas", "nombre": "Menú alitas de pollo (5 und.)", "descripcion": "Cinco alitas crujientes, con patatas y bebida.", "foto_url": "img/k/menu-alitas.webp", "precio_cent": 500, "opciones": ["bebida", "salsas"], "usa": ["patatas", "alitas"], "etiquetas": ["recomendado"]},
  {"seccion": "menus", "ref": "menu-falafel", "nombre": "Menú falafel", "descripcion": "Falafel en pita o en rollo, con patatas y bebida.", "foto_url": "img/k/menu-falafel.webp", "precio_cent": 600, "opciones": ["pan", "bebida", {"de": "sin", "solo": ["lechuga", "tomate", "lombarda"]}, {"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["patatas", "falafel"], "saber": {"t": "Qué es el falafel", "x": "Croquetas de legumbres con especias, muy típicas de Oriente Medio. No llevan carne."}},
  {"seccion": "menus", "ref": "menu-salchicha", "nombre": "Menú salchicha (3 und.)", "descripcion": "Tres salchichas a la parrilla, con patatas y bebida.", "foto_url": "img/k/menu-salchicha-ternera.webp", "fotos": {"carne:pollo": "img/k/menu-salchicha-pollo.webp", "carne:ternera": "img/k/menu-salchicha-ternera.webp"}, "precio_cent": 600, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}]}, "bebida", "salsas"], "usa": ["patatas"]},
  {"seccion": "menus", "ref": "menu-pinchito", "nombre": "Menú pinchito", "descripcion": "Pinchito a la parrilla, de pollo o de ternera, con patatas y bebida.", "foto_url": "img/k/menu-pinchito-pollo.webp", "fotos": {"carne:pollo": "img/k/menu-pinchito-pollo.webp", "carne:ternera": "img/k/menu-pinchito-ternera.webp"}, "precio_cent": 600, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}]}, "bebida", "salsas"], "usa": ["patatas"]},
  {"seccion": "menus", "ref": "menu-chuletas", "nombre": "Menú chuletas de cordero (3 und.)", "descripcion": "Tres chuletas de cordero a la parrilla, con patatas y bebida.", "foto_url": "img/k/menu-chuletas.webp", "precio_cent": 1500, "opciones": ["bebida", "salsas"], "usa": ["patatas", "cordero"]},
  {"seccion": "kebabs", "ref": "kebab-pollo", "nombre": "Kebab pollo", "descripcion": "Pollo recién cortado del asador, con lechuga, tomate, cebolla y lombarda. Lleva salsa blanca, kétchup y picante.", "foto_url": "img/k/kebab-pollo.webp", "fotos": {"pan:rollo": "img/k/kebab-pollo-rollo.webp"}, "precio_cent": 500, "opciones": ["pan", {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, "extras", "salsas"], "usa": ["pollo"], "menu": {"ref": "menu-kebab", "op": {"carne": ["pollo"]}}},
  {"seccion": "kebabs", "ref": "kebab-ternera", "nombre": "Kebab ternera", "descripcion": "Ternera recién cortada del asador, con lechuga, tomate, cebolla y lombarda. Lleva salsa blanca, kétchup y picante, y una lata de 330 ml.", "foto_url": "img/k/kebab-ternera.webp", "fotos": {"pan:pita": "img/k/kebab-ternera-pita.webp"}, "precio_cent": 600, "opciones": ["pan", "bebida", {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, "extras", "salsas"], "usa": ["ternera"], "menu": {"ref": "menu-kebab", "op": {"carne": ["ternera"]}}},
  {"seccion": "kebabs", "ref": "kebab-mixto", "nombre": "Kebab mixto", "detalle": "Pollo y ternera", "descripcion": "Pollo y ternera en el mismo kebab, con lechuga, tomate, cebolla y lombarda. Lleva salsa blanca, kétchup y picante, y una lata de 330 ml.", "foto_url": "img/k/kebab-mixto.webp", "precio_cent": 600, "opciones": ["pan", "bebida", {"de": "sin", "solo": ["lechuga", "tomate", "cebolla", "lombarda", "salsa-blanca", "ketchup", "salsa-picante"]}, "extras", "salsas"], "usa": ["pollo", "ternera"], "etiquetas": ["recomendado"], "menu": {"ref": "menu-kebab", "op": {"carne": ["mixto"]}}},
  {"seccion": "kebabs", "ref": "kebab-kebda", "nombre": "Kebab kebda", "detalle": "Hígado salteado con especias", "descripcion": "Hígado salteado con especias, con lechuga, tomate y lombarda. En pita o en rollo, y con una lata de 330 ml.", "foto_url": "img/k/kebab-kebda.webp", "precio_cent": 600, "opciones": ["pan", "bebida", {"de": "sin", "solo": ["lechuga", "tomate", "lombarda"]}, "extras", "salsas"], "usa": ["kebda"], "saber": {"t": "Qué es el kebda", "x": "Kebda es hígado en árabe. Se saltea con especias, como en Marruecos, y tiene un sabor intenso."}, "menu": {"ref": "menu-kebab", "op": {"carne": ["kebda"]}}},
  {"seccion": "kebabs", "ref": "kebab-solo-pollo", "nombre": "Pollo solo carne", "detalle": "Sin verduras", "descripcion": "Todo pollo del asador, sin verdura. En pita o en rollo.", "foto_url": "img/k/kebab-solo-pollo.webp", "precio_cent": 600, "opciones": ["pan", "extras", "salsas"], "usa": ["pollo"]},
  {"seccion": "kebabs", "ref": "kebab-solo-ternera", "nombre": "Ternera solo carne", "detalle": "Sin verduras", "descripcion": "Todo ternera del asador, sin verdura. En pita o en rollo, y con una lata de 330 ml.", "foto_url": "img/k/kebab-solo-ternera.webp", "precio_cent": 700, "opciones": ["pan", "bebida", "extras", "salsas"], "usa": ["ternera"]},
  {"seccion": "kebabs", "ref": "kebab-falafel", "nombre": "Falafel", "detalle": "Sin carne", "descripcion": "Falafel con lechuga, tomate y lombarda, sin carne. En pita o en rollo, y con una lata de 330 ml.", "foto_url": "img/k/kebab-falafel.webp", "precio_cent": 600, "opciones": ["pan", "bebida", {"de": "sin", "solo": ["lechuga", "tomate", "lombarda"]}, {"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["falafel"], "saber": {"t": "Qué es el falafel", "x": "Croquetas de legumbres con especias, muy típicas de Oriente Medio. No llevan carne."}, "menu": {"ref": "menu-falafel"}},
  {"seccion": "box", "ref": "box-pollo", "nombre": "Box kebab pollo", "descripcion": "Pollo sobre patatas y con ensalada, en su caja para llevar. Lleva salsa blanca, kétchup y picante, y una lata de 330 ml.", "foto_url": "img/k/box-pollo.webp", "precio_cent": 600, "opciones": ["bebida", {"de": "sin", "solo": ["ensalada", "salsa-blanca", "ketchup", "salsa-picante"]}, "extras", "salsas"], "usa": ["pollo", "patatas"], "etiquetas": ["novedad", "destacado"], "menu": {"ref": "menu-box", "op": {"carne": ["pollo"]}}},
  {"seccion": "box", "ref": "box-ternera", "nombre": "Box kebab ternera", "descripcion": "Ternera sobre patatas y con ensalada, en su caja para llevar. Lleva salsa blanca y kétchup, y una lata de 330 ml.", "foto_url": "img/k/box-ternera.webp", "precio_cent": 700, "opciones": ["bebida", {"de": "sin", "solo": ["ensalada", "salsa-blanca", "ketchup"]}, "extras", "salsas"], "usa": ["ternera", "patatas"], "etiquetas": ["novedad"], "menu": {"ref": "menu-box", "op": {"carne": ["ternera"]}}},
  {"seccion": "box", "ref": "box-mixto", "nombre": "Box kebab mixto", "detalle": "Pollo y ternera", "descripcion": "Pollo y ternera sobre patatas y con ensalada, en su caja para llevar. Lleva salsa blanca y kétchup, y una lata de 330 ml.", "foto_url": "img/k/box-mixto.webp", "precio_cent": 700, "opciones": ["bebida", {"de": "sin", "solo": ["ensalada", "salsa-blanca", "ketchup"]}, "extras", "salsas"], "usa": ["pollo", "ternera", "patatas"], "etiquetas": ["novedad"]},
  {"seccion": "box", "ref": "box-kebda", "nombre": "Box kebab kebda", "detalle": "Hígado salteado con especias", "descripcion": "Hígado salteado con especias sobre patatas y con ensalada, en su caja para llevar. Con una lata de 330 ml.", "foto_url": "img/k/box-kebda.webp", "precio_cent": 600, "opciones": ["bebida", {"de": "sin", "solo": ["ensalada"]}, "extras", "salsas"], "usa": ["kebda", "patatas"], "saber": {"t": "Qué es el kebda", "x": "Kebda es hígado en árabe. Se saltea con especias, como en Marruecos, y tiene un sabor intenso."}, "etiquetas": ["novedad"]},
  {"seccion": "tacos", "ref": "taco-frances", "nombre": "Taco francés", "descripcion": "De pollo o de ternera, en tres tamaños. De M a L, por solo 1 € más. Si lleva bebida, la eliges en el mostrador.", "foto_url": "img/k/tacos-ll.webp", "precio_cent": 500, "opciones": [{"ref": "carne", "nombre": "¿De qué?", "opciones": [{"id": "pollo", "nombre": "Pollo", "suma": 0, "foto": "img/k/i-pollo.webp"}, {"id": "ternera", "nombre": "Ternera", "suma": 100, "foto": "img/k/i-ternera.webp"}]}, {"ref": "tamano", "nombre": "¿Qué tamaño?", "opciones": [{"id": "m", "nombre": "M", "nota": "Con bebida"}, {"id": "l-patatas", "nombre": "L", "suma": 100, "nota": "Con patatas"}, {"id": "xl", "nombre": "XL", "suma": 300, "segun": {"carne:ternera": 400}}]}, {"ref": "en-menu", "nombre": "¿Lo hacemos menú?", "opciones": [{"id": "solo", "nombre": "Así está bien"}, {"id": "menu-patatas", "nombre": "En menú", "suma": 100, "segun": {"tamano:xl": 200}, "nota": "Con patatas y bebida"}]}]},
  {"seccion": "hamburguesas", "ref": "hamburguesa-pollo", "nombre": "Hamburguesa pollo", "descripcion": "Hamburguesa de pollo crujiente. Sola, o en menú con patatas y bebida.", "foto_url": "img/k/hamburguesa-pollo.webp", "precio_cent": 400, "opciones": [{"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["pollo"], "menu": {"ref": "menu-hamburguesa", "op": {"carne": ["pollo"]}}},
  {"seccion": "hamburguesas", "ref": "hamburguesa-pollo-doble", "nombre": "Hamburguesa pollo doble", "descripcion": "Dos hamburguesas de pollo crujiente en el mismo pan. Sola, o en menú con patatas y bebida.", "foto_url": "img/k/hamburguesa-pollo-doble.webp", "precio_cent": 700, "opciones": [{"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["pollo"], "menu": {"ref": "menu-hamburguesa-doble", "op": {"carne": ["pollo"]}}},
  {"seccion": "hamburguesas", "ref": "hamburguesa-ternera", "nombre": "Hamburguesa ternera", "descripcion": "Hamburguesa de ternera. Sola, o en menú con patatas y bebida.", "foto_url": "img/k/hamburguesa-ternera.webp", "precio_cent": 500, "opciones": [{"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["ternera"], "menu": {"ref": "menu-hamburguesa", "op": {"carne": ["ternera"]}}},
  {"seccion": "hamburguesas", "ref": "hamburguesa-ternera-doble", "nombre": "Hamburguesa ternera doble", "descripcion": "Dos hamburguesas de ternera en el mismo pan. Sola, o en menú con patatas y bebida.", "foto_url": "img/k/hamburguesa-ternera-doble.webp", "precio_cent": 900, "opciones": [{"de": "extras", "solo": ["queso"]}, "salsas"], "usa": ["ternera"], "etiquetas": ["destacado"], "menu": {"ref": "menu-hamburguesa-doble", "op": {"carne": ["ternera"]}}},
  {"seccion": "alitas", "ref": "alitas-5", "nombre": "Alitas, 5 und.", "descripcion": "Cinco alitas de pollo crujientes, en su cubo.", "foto_url": "img/k/alitas-5.webp", "precio_cent": 300, "opciones": ["salsas"], "usa": ["alitas"], "menu": {"ref": "menu-alitas"}},
  {"seccion": "alitas", "ref": "alitas-15", "nombre": "Alitas, 15 und. con bebida", "descripcion": "Quince alitas crujientes para compartir, con bebida.", "foto_url": "img/k/alitas-15.webp", "precio_cent": 1000, "opciones": ["bebida", "salsas"], "usa": ["alitas"]},
  {"seccion": "barbacoa", "ref": "pinchitos-pollo", "nombre": "Pinchitos de pollo", "descripcion": "Pinchitos de pollo hechos a la parrilla.", "foto_url": "img/k/pinchitos-pollo.webp", "precio_cent": 500, "opciones": ["salsas"], "usa": ["pollo"], "etiquetas": ["recomendado"]},
  {"seccion": "barbacoa", "ref": "pinchitos-ternera", "nombre": "Pinchitos de ternera", "descripcion": "Pinchitos de ternera hechos a la parrilla.", "foto_url": "img/k/pinchitos-ternera.webp", "precio_cent": 700, "opciones": ["salsas"], "usa": ["ternera"]},
  {"seccion": "barbacoa", "ref": "salchichas-pollo", "nombre": "Salchicha pollo (3 und.)", "descripcion": "Tres salchichas de pollo a la parrilla.", "foto_url": "img/k/salchichas-pollo.webp", "precio_cent": 600, "opciones": ["salsas"], "usa": ["pollo"], "menu": {"ref": "menu-salchicha", "op": {"carne": ["pollo"]}}},
  {"seccion": "barbacoa", "ref": "salchichas-ternera", "nombre": "Salchicha ternera (3 und.)", "descripcion": "Tres salchichas de ternera a la parrilla.", "foto_url": "img/k/salchichas-ternera.webp", "precio_cent": 700, "opciones": ["salsas"], "usa": ["ternera"], "menu": {"ref": "menu-salchicha", "op": {"carne": ["ternera"]}}},
  {"seccion": "barbacoa", "ref": "chuletas", "nombre": "Chuletas de cordero (3 und.)", "descripcion": "Tres chuletas de cordero a la parrilla.", "foto_url": "img/k/chuletas.webp", "precio_cent": 1400, "opciones": ["salsas"], "usa": ["cordero"], "menu": {"ref": "menu-chuletas"}},
  {"seccion": "barbacoa", "ref": "perrito", "nombre": "Perrito caliente", "descripcion": "Perrito caliente, con la salsa que tú digas.", "foto_url": "img/k/perrito.webp", "precio_cent": 500, "opciones": [{"ref": "salsa", "nombre": "¿Qué salsa le ponemos?", "opciones": [{"id": "ketchup", "nombre": "Kétchup", "foto": "img/k/ketchup.webp"}, {"id": "mayonesa", "nombre": "Mayonesa", "foto": "img/k/mayonesa.webp"}, {"id": "salsa-blanca", "nombre": "Salsa blanca", "foto": "img/k/salsa-blanca.webp"}, {"id": "salsa-picante", "nombre": "Salsa picante", "foto": "img/k/salsa-picante.webp"}, {"id": "ninguna", "nombre": "Sin salsa"}]}, {"de": "extras", "solo": ["queso"]}]},
  {"seccion": "marroqui", "ref": "harira", "nombre": "Harira", "detalle": "Sopa marroquí", "descripcion": "La sopa marroquí de toda la vida, bien caliente.", "foto_url": "img/k/harira.webp", "precio_cent": 300, "saber": {"t": "Qué es la harira", "x": "La sopa más conocida de Marruecos. En Ramadán se toma al romper el ayuno, y el resto del año, siempre que apetece algo caliente."}, "etiquetas": ["recomendado"]},
  {"seccion": "marroqui", "ref": "bisara", "nombre": "Bisara", "detalle": "Crema marroquí", "descripcion": "Crema marroquí, bien caliente.", "foto_url": "img/k/bisara.webp", "precio_cent": 300, "saber": {"t": "Qué es la bisara", "x": "Una crema espesa de legumbres. En Marruecos se toma sobre todo en los meses de frío, a cucharadas o mojando pan."}},
  {"seccion": "marroqui", "ref": "pastela", "nombre": "Pastela", "detalle": "Hojaldre relleno de carne y frutos secos", "descripcion": "Hojaldre marroquí relleno de carne sazonada y frutos secos.", "foto_url": "img/k/pastela.webp", "precio_cent": 500, "saber": {"t": "Qué es la pastela", "x": "Un pastel de hojaldre muy fino que junta lo dulce y lo salado. En Marruecos se sirve en las comidas especiales."}},
  {"seccion": "marroqui", "ref": "dulces", "nombre": "Dulces", "detalle": "Repostería marroquí", "descripcion": "Dulces tradicionales marroquíes, para acabar bien.", "foto_url": "img/k/dulces.webp", "precio_cent": 200, "saber": {"t": "Cómo se toman", "x": "En Marruecos, con un té a la menta. Y en Ramadán no faltan en la mesa al caer el sol."}},
  {"seccion": "marroqui", "ref": "batido-zaza", "nombre": "Batido zaza", "detalle": "Con fruta y chocolate", "descripcion": "Batido con fruta y chocolate.", "foto_url": "img/k/batido-zaza.webp", "precio_cent": 500, "saber": {"t": "Qué es el zaza", "x": "Un batido marroquí muy espeso, de los que se toman con cuchara. El nombre viene de «agitar»."}},
  {"seccion": "extras", "ref": "patatas-fritas", "nombre": "Patatas fritas", "descripcion": "Patatas fritas crujientes, en su cajita.", "foto_url": "img/k/patatas-fritas.webp", "precio_cent": 200, "opciones": ["salsas"], "usa": ["patatas"]},
  {"seccion": "extras", "ref": "patatas-deluxe", "nombre": "Patatas deluxe", "descripcion": "Patatas deluxe, cortadas en gajos.", "foto_url": "img/k/patatas-deluxe.webp", "precio_cent": 200, "opciones": ["salsas"]},
  {"seccion": "extras", "ref": "aceitunas", "nombre": "Aceitunas", "descripcion": "Aceitunas aliñadas.", "foto_url": "img/k/aceitunas.webp", "precio_cent": 200},
  {"seccion": "extras", "ref": "salsa", "nombre": "Salsa aparte", "descripcion": "La que más te guste, en su tarrina.", "foto_url": "img/k/otras-salsas.webp", "fotos": {"cual:ketchup": "img/k/ketchup.webp", "cual:mayonesa": "img/k/mayonesa.webp", "cual:salsa-blanca": "img/k/salsa-blanca.webp", "cual:salsa-picante": "img/k/salsa-picante.webp", "cual:alioli": "img/k/s-alioli.webp", "cual:barbacoa": "img/k/s-barbacoa.webp", "cual:argelina": "img/k/s-argelina.webp", "cual:samurai": "img/k/s-samurai.webp", "cual:andalouse": "img/k/s-andalouse.webp"}, "precio_cent": 50, "opciones": [{"ref": "cual", "nombre": "¿Cuál quieres?", "opciones": [{"id": "ketchup", "nombre": "Kétchup", "suma": 0, "foto": "img/k/ketchup.webp", "nota": "Dulce y de tomate. La clásica, no falla."}, {"id": "mayonesa", "nombre": "Mayonesa", "suma": 0, "foto": "img/k/mayonesa.webp", "nota": "Cremosa, va con todo."}, {"id": "salsa-blanca", "nombre": "Salsa blanca", "suma": 0, "foto": "img/k/salsa-blanca.webp", "nota": "Suave, de yogur y ajo. La de siempre."}, {"id": "salsa-picante", "nombre": "Salsa picante", "suma": 0, "foto": "img/k/salsa-picante.webp", "nota": "Roja y picante. Para quien la quiere con fuerza."}, {"id": "alioli", "nombre": "Alioli", "suma": 50, "foto": "img/k/s-alioli.webp", "nota": "Cremosa, de ajo y aceite."}, {"id": "barbacoa", "nombre": "Barbacoa", "suma": 50, "foto": "img/k/s-barbacoa.webp", "nota": "Ahumada, con un toque dulce."}, {"id": "argelina", "nombre": "Argelina", "suma": 50, "foto": "img/k/s-argelina.webp", "nota": "Pica un poco. Lleva cebolla y especias."}, {"id": "samurai", "nombre": "Samurái", "suma": 50, "foto": "img/k/s-samurai.webp", "nota": "Cremosa y muy picante."}, {"id": "andalouse", "nombre": "Andalouse", "suma": 50, "foto": "img/k/s-andalouse.webp", "nota": "Cremosa, de mayonesa, tomate y especias."}]}]},
  {"seccion": "bebidas", "ref": "lata", "nombre": "Lata de 330 ml", "descripcion": "Coca-Cola, Fanta, Sprite, Seven Up o Nestea. Elige la tuya.", "foto_url": "img/k/latas.webp", "fotos": {"bebida:coca-cola": "img/k/lata-coca.webp", "bebida:fanta": "img/k/lata-fanta.webp", "bebida:sprite": "img/k/lata-sprite.webp", "bebida:seven-up": "img/k/lata-sieteup.webp", "bebida:nestea": "img/k/lata-nestea.webp"}, "precio_cent": 100, "opciones": [{"de": "bebida", "nombre": "¿Cuál quieres?"}]},
  {"seccion": "bebidas", "ref": "rostoy", "nombre": "Rostoy 330 ml", "descripcion": "Refresco de frutas, en lata de 330 ml.", "foto_url": "img/k/rostoy.webp", "precio_cent": 100},
  {"seccion": "bebidas", "ref": "agua-pequena", "nombre": "Agua pequeña", "descripcion": "Una botella pequeña de agua.", "foto_url": "img/k/agua-pequena.webp", "precio_cent": 70},
  {"seccion": "bebidas", "ref": "agua-grande", "nombre": "Agua grande, 1,5 l", "descripcion": "Una botella de litro y medio.", "foto_url": "img/k/agua-grande.webp", "precio_cent": 100},
  {"seccion": "bebidas", "ref": "agua-gas", "nombre": "Agua con gas", "descripcion": "Una botella de agua con gas.", "foto_url": "img/k/agua-gas.webp", "precio_cent": 100},
  {"seccion": "bebidas", "ref": "monster", "nombre": "Monster", "descripcion": "Bebida energética, en lata.", "foto_url": "img/k/monster.webp", "precio_cent": 200},
  {"seccion": "bebidas", "ref": "red-bull", "nombre": "Red Bull 250 ml", "descripcion": "Bebida energética, en lata de 250 ml.", "foto_url": "img/k/red-bull.webp", "precio_cent": 200}
]$cat$::jsonb) with ordinality z(x, k) on conflict (negocio, ref) do nothing;
insert into cat_secciones(negocio, ref, nombre, corto, nota, foto_url, tipo, refs, combina, orden)
select 'supermercado', x->>'ref', x->>'nombre', x->>'corto', x->>'nota', x->>'foto_url', coalesce(x->>'tipo', 'familia'),
  array(select jsonb_array_elements_text(coalesce(x->'refs', '[]'))), array(select jsonb_array_elements_text(coalesce(x->'combina', '[]'))), k * 10
from jsonb_array_elements($cat$[
  {"ref": "te", "nombre": "Té, café y mate", "corto": "Té y mate", "foto_url": "img/productos/f-te.webp", "tipo": "familia"},
  {"ref": "datiles", "nombre": "Dátiles y fruta seca", "corto": "Dátiles", "foto_url": "img/productos/f-datiles.webp", "tipo": "familia"},
  {"ref": "especias", "nombre": "Especias y salsas", "corto": "Especias", "foto_url": "img/productos/f-especias.webp", "tipo": "familia"},
  {"ref": "cuscus", "nombre": "Cuscús y harina", "corto": "Cuscús", "foto_url": "img/productos/f-cuscus.webp", "tipo": "familia"},
  {"ref": "frutos-secos", "nombre": "Frutos secos", "foto_url": "img/productos/f-frutos-secos.webp", "tipo": "familia"},
  {"ref": "aceitunas", "nombre": "Aceitunas", "foto_url": "img/productos/f-aceitunas.webp", "tipo": "familia"},
  {"ref": "dulces", "nombre": "Dulces y chocolate", "corto": "Dulces", "foto_url": "img/productos/f-dulces.webp", "tipo": "familia"},
  {"ref": "hummus", "nombre": "Hummus, habas y atún", "corto": "Hummus", "foto_url": "img/productos/f-hummus.webp", "tipo": "familia"},
  {"ref": "arroz", "nombre": "Arroz y pasta", "corto": "Arroz", "foto_url": "img/productos/f-arroz.webp", "tipo": "familia"},
  {"ref": "conservas", "nombre": "Tomate y conservas", "corto": "Conservas", "foto_url": "img/productos/f-conservas.webp", "tipo": "familia"},
  {"ref": "pan", "nombre": "Pan y desayuno", "corto": "Pan", "foto_url": "img/productos/f-pan.webp", "tipo": "familia"},
  {"ref": "reposteria", "nombre": "Repostería", "foto_url": "img/productos/f-reposteria.webp", "tipo": "familia"},
  {"ref": "lacteos", "nombre": "Lácteos", "foto_url": "img/productos/f-lacteos.webp", "tipo": "familia"},
  {"ref": "refrescos", "nombre": "Refrescos", "foto_url": "img/productos/f-refrescos.webp", "tipo": "familia"},
  {"ref": "zumos", "nombre": "Zumos y batidos", "corto": "Zumos", "foto_url": "img/productos/f-zumos.webp", "tipo": "familia"},
  {"ref": "agua", "nombre": "Agua", "foto_url": "img/productos/f-agua.webp", "tipo": "familia"},
  {"ref": "aceite", "nombre": "Aceite y vinagre", "corto": "Aceite", "foto_url": "img/productos/f-aceite.webp", "tipo": "familia"},
  {"ref": "hierbas", "nombre": "Semillas", "foto_url": "img/productos/f-hierbas.webp", "tipo": "familia"},
  {"ref": "casa", "nombre": "Casa y baño", "corto": "Casa", "foto_url": "img/productos/f-casa.webp", "tipo": "familia"},
  {"ref": "idea-cuscus", "nombre": "Para hacer cuscús", "foto_url": "img/ideas/cuscus-ll.webp", "tipo": "conjunto", "refs": ["6111094000013", "8710314000475", "8423792034084", "8423792006258", "8410564015013", "6194055500272"]},
  {"ref": "idea-harira", "nombre": "Para hacer harira", "foto_url": "img/ideas/harira-ll.webp", "tipo": "conjunto", "refs": ["8410000814941", "6111094000198", "8423792034084", "6009880127726"]},
  {"ref": "idea-falafel", "nombre": "Falafel en casa", "foto_url": "img/ideas/falafel-ll.webp", "tipo": "conjunto", "refs": ["6251136006945", "8424536936862", "8436579820053", "6210241395139"]},
  {"ref": "idea-picar", "nombre": "Para picar con pan", "foto_url": "img/ideas/picar-ll.webp", "tipo": "conjunto", "refs": ["8436579820053", "aceitunas-morunas", "6210241395139", "8681506261663", "6210242293168", "6251136006976"]},
  {"ref": "idea-pastas-almendra", "nombre": "Pastas de almendra", "foto_url": "img/ideas/pastas-almendra-ll.webp", "tipo": "conjunto", "refs": ["8410564005663", "8437013281102", "6111180000231", "5410350310240"]}
]$cat$::jsonb) with ordinality z(x, k) on conflict (negocio, ref) do nothing;
insert into cat_productos(negocio, seccion, ref, nombre, detalle, descripcion, foto_url, fotos, precio_cent, opciones, lleva, usa, saber, etiquetas, menu, orden)
select 'supermercado', x->>'seccion', x->>'ref', x->>'nombre', x->>'detalle', x->>'descripcion', x->>'foto_url', coalesce(x->'fotos', '{}'), (x->>'precio_cent')::int, coalesce(x->'opciones', '[]'),
  array(select jsonb_array_elements_text(coalesce(x->'lleva', '[]'))), array(select jsonb_array_elements_text(coalesce(x->'usa', '[]'))), x->'saber', array(select jsonb_array_elements_text(coalesce(x->'etiquetas', '[]'))), x->'menu', k * 10
from jsonb_array_elements($cat$[
  {"seccion": "te", "ref": "6217000144021", "nombre": "Yerba mate Kharta", "foto_url": "img/productos/6217000144021.webp"},
  {"seccion": "te", "ref": "8050880510283", "nombre": "Té verde con jazmín Al Mouhajir", "detalle": "170 g", "foto_url": "img/productos/8050880510283.webp"},
  {"seccion": "te", "ref": "5420038401467", "nombre": "Té de jazmín Jasmin Chay", "detalle": "170 g", "foto_url": "img/productos/5420038401467.webp"},
  {"seccion": "te", "ref": "022644006354", "nombre": "Café Najjar Selection", "detalle": "200 g", "foto_url": "img/productos/022644006354.webp", "etiquetas": ["recomendado"]},
  {"seccion": "te", "ref": "6923818812082", "nombre": "Té verde El León 4011", "detalle": "200 g", "foto_url": "img/productos/6923818812082.webp"},
  {"seccion": "te", "ref": "3664887000118", "nombre": "Té verde Las Palmas", "detalle": "200 g", "foto_url": "img/productos/3664887000118.webp", "etiquetas": ["recomendado"]},
  {"seccion": "te", "ref": "054881005982", "nombre": "Té negro Ahmad English Tea No. 1", "detalle": "100 bolsitas", "foto_url": "img/productos/054881005982.webp"},
  {"seccion": "te", "ref": "054881009683", "nombre": "Té negro Ahmad English Breakfast", "detalle": "500 g", "foto_url": "img/productos/054881009683.webp"},
  {"seccion": "te", "ref": "8720608019779", "nombre": "Té Lipton Yellow Label", "detalle": "25 bolsitas", "foto_url": "img/productos/8720608019779.webp"},
  {"seccion": "te", "ref": "6210554058189", "nombre": "Café Hamwi con cardamomo", "detalle": "450 g", "foto_url": "img/productos/6210554058189.webp"},
  {"seccion": "te", "ref": "8411105000208", "nombre": "Café molido Santa Cristina", "foto_url": "img/productos/8411105000208.webp"},
  {"seccion": "te", "ref": "022644006361", "nombre": "Café Najjar con cardamomo", "detalle": "200 g", "foto_url": "img/productos/022644006361.webp"},
  {"seccion": "te", "ref": "6111029000118", "nombre": "Azúcar en lingotes Cosumar", "detalle": "1 kg", "foto_url": "img/productos/6111029000118.webp"},
  {"seccion": "te", "ref": "8410714107483", "nombre": "Azúcar moreno Azucarera", "detalle": "800 g", "foto_url": "img/productos/8410714107483.webp"},
  {"seccion": "datiles", "ref": "8410564015013", "nombre": "Pasas rubias Frinuts", "detalle": "400 g", "foto_url": "img/productos/8410564015013.webp"},
  {"seccion": "datiles", "ref": "8410564018007", "nombre": "Ciruelas pasas Frinuts", "detalle": "400 g", "foto_url": "img/productos/8410564018007.webp"},
  {"seccion": "datiles", "ref": "8410564027085", "nombre": "Coco rallado Frinuts", "detalle": "400 g", "foto_url": "img/productos/8410564027085.webp"},
  {"seccion": "datiles", "ref": "6009880127726", "nombre": "Dátiles Medjoul SunCrest", "detalle": "1 kg", "foto_url": "img/productos/6009880127726.webp", "etiquetas": ["recomendado"]},
  {"seccion": "datiles", "ref": "6213088525042", "nombre": "Sirope de dátil Dana", "detalle": "500 g", "foto_url": "img/productos/6213088525042.webp"},
  {"seccion": "datiles", "ref": "8410564012883", "nombre": "Revuelto tropical Frinuts", "foto_url": "img/productos/8410564012883.webp"},
  {"seccion": "datiles", "ref": "8410564014993", "nombre": "Pasas rubias Frinuts", "detalle": "700 g", "foto_url": "img/productos/8410564014993.webp"},
  {"seccion": "especias", "ref": "6111180003379", "nombre": "Sopa chorba Idéal", "detalle": "110 g", "foto_url": "img/productos/6111180003379.webp"},
  {"seccion": "especias", "ref": "8416200104134", "nombre": "Colorante alimentario El Aeroplano", "foto_url": "img/productos/8416200104134.webp"},
  {"seccion": "especias", "ref": "8423792006258", "nombre": "Pimienta negra molida", "foto_url": "img/productos/8423792006258.webp"},
  {"seccion": "especias", "ref": "8423792034084", "nombre": "Jengibre molido", "detalle": "195 g", "foto_url": "img/productos/8423792034084.webp"},
  {"seccion": "especias", "ref": "8423792021084", "nombre": "Curry Madrás", "foto_url": "img/productos/8423792021084.webp"},
  {"seccion": "especias", "ref": "011210115644", "nombre": "Tabasco", "detalle": "60 ml", "foto_url": "img/productos/011210115644.webp"},
  {"seccion": "especias", "ref": "7613033488788", "nombre": "Maggi Arome", "detalle": "160 ml", "foto_url": "img/productos/7613033488788.webp"},
  {"seccion": "especias", "ref": "6194055550789", "nombre": "Harissa Sicam en tubo", "detalle": "70 g", "foto_url": "img/productos/6194055550789.webp"},
  {"seccion": "especias", "ref": "6251136006976", "nombre": "Zaatar rojo Durra", "detalle": "400 g", "foto_url": "img/productos/6251136006976.webp"},
  {"seccion": "especias", "ref": "5425021580235", "nombre": "Salsa argelina Nawhal's", "foto_url": "img/productos/5425021580235.webp"},
  {"seccion": "especias", "ref": "6194055500272", "nombre": "Harissa Sicam en lata", "detalle": "380 g", "foto_url": "img/productos/6194055500272.webp", "etiquetas": ["recomendado"]},
  {"seccion": "especias", "ref": "6210921024014", "nombre": "Molokhia seca Al Ghouta", "detalle": "200 g", "foto_url": "img/productos/6210921024014.webp"},
  {"seccion": "cuscus", "ref": "6111094000013", "nombre": "Cuscús Dari medio", "detalle": "1 kg", "foto_url": "img/productos/6111094000013.webp", "etiquetas": ["recomendado"]},
  {"seccion": "cuscus", "ref": "6111094000228", "nombre": "Cuscús Dari fino", "detalle": "1 kg", "foto_url": "img/productos/6111094000228.webp"},
  {"seccion": "cuscus", "ref": "6111012201027", "nombre": "Cuscús Tria fino", "detalle": "1 kg", "foto_url": "img/productos/6111012201027.webp"},
  {"seccion": "cuscus", "ref": "6111094002352", "nombre": "Cuscús Salam medio", "detalle": "1 kg", "foto_url": "img/productos/6111094002352.webp"},
  {"seccion": "cuscus", "ref": "6111094000273", "nombre": "Cuscús de cebada Dari", "detalle": "500 g", "foto_url": "img/productos/6111094000273.webp"},
  {"seccion": "cuscus", "ref": "7861035520061", "nombre": "Copos de avena Quaker", "detalle": "250 g", "foto_url": "img/productos/7861035520061.webp"},
  {"seccion": "cuscus", "ref": "8410069019639", "nombre": "Harina de repostería Gallo", "detalle": "1 kg", "foto_url": "img/productos/8410069019639.webp"},
  {"seccion": "cuscus", "ref": "8437004479532", "nombre": "Harina morada América", "detalle": "500 g", "foto_url": "img/productos/8437004479532.webp"},
  {"seccion": "cuscus", "ref": "5420038408312", "nombre": "Harina de trigo MayMouna", "detalle": "5 kg", "foto_url": "img/productos/5420038408312.webp"},
  {"seccion": "cuscus", "ref": "5420038408350", "nombre": "Harina de cebada MayMouna", "detalle": "5 kg", "foto_url": "img/productos/5420038408350.webp"},
  {"seccion": "frutos-secos", "ref": "8410564023933", "nombre": "Pistachos sin cáscara Frinuts", "detalle": "250 g", "foto_url": "img/productos/8410564023933.webp"},
  {"seccion": "frutos-secos", "ref": "8410564005700", "nombre": "Almendras con cáscara Frinuts", "foto_url": "img/productos/8410564005700.webp"},
  {"seccion": "frutos-secos", "ref": "8410564011831", "nombre": "Revuelto de frutos secos Frinuts", "detalle": "400 g", "foto_url": "img/productos/8410564011831.webp"},
  {"seccion": "frutos-secos", "ref": "8410564004079", "nombre": "Avellanas tostadas Frit Ravich", "foto_url": "img/productos/8410564004079.webp"},
  {"seccion": "frutos-secos", "ref": "8410564022325", "nombre": "Nueces Frinuts", "detalle": "400 g", "foto_url": "img/productos/8410564022325.webp"},
  {"seccion": "frutos-secos", "ref": "8410199013026", "nombre": "Pistachos al horno Matutano", "detalle": "70 g", "foto_url": "img/productos/8410199013026.webp"},
  {"seccion": "frutos-secos", "ref": "8410564008510", "nombre": "Pipas de calabaza Frit Ravich", "detalle": "75 g", "foto_url": "img/productos/8410564008510.webp"},
  {"seccion": "frutos-secos", "ref": "8410564008251", "nombre": "Pipas saladas Frit Ravich", "foto_url": "img/productos/8410564008251.webp"},
  {"seccion": "frutos-secos", "ref": "8410564011329", "nombre": "Revuelto de frutos secos Frit Ravich", "detalle": "1 kg", "foto_url": "img/productos/8410564011329.webp"},
  {"seccion": "frutos-secos", "ref": "8410564005335", "nombre": "Almendra cruda sin piel Frit Ravich", "detalle": "1 kg", "foto_url": "img/productos/8410564005335.webp"},
  {"seccion": "frutos-secos", "ref": "8410564006998", "nombre": "Almendra cruda con piel Frit Ravich", "detalle": "1 kg", "foto_url": "img/productos/8410564006998.webp"},
  {"seccion": "frutos-secos", "ref": "8410564014016", "nombre": "Anacardos fritos Frit Ravich", "detalle": "1 kg", "foto_url": "img/productos/8410564014016.webp"},
  {"seccion": "frutos-secos", "ref": "8410564024190", "nombre": "Pistachos sin cáscara Frit Ravich", "foto_url": "img/productos/8410564024190.webp"},
  {"seccion": "aceitunas", "ref": "aceitunas-morunas", "nombre": "Aceitunas morunas", "foto_url": "img/productos/aceitunas-morunas.webp"},
  {"seccion": "aceitunas", "ref": "aceitunas-negras", "nombre": "Aceitunas negras", "foto_url": "img/productos/aceitunas-negras.webp"},
  {"seccion": "aceitunas", "ref": "8411578270115", "nombre": "Aceitunas negras sin hueso Fruyper", "foto_url": "img/productos/8411578270115.webp"},
  {"seccion": "dulces", "ref": "8425197712024", "nombre": "Chocolate con almendras Maruja", "detalle": "150 g", "foto_url": "img/productos/8425197712024.webp"},
  {"seccion": "dulces", "ref": "6111242600577", "nombre": "Mini Gala blanco", "foto_url": "img/productos/6111242600577.webp"},
  {"seccion": "dulces", "ref": "80310891", "nombre": "Kinder Joy", "detalle": "20 g", "foto_url": "img/productos/80310891.webp"},
  {"seccion": "dulces", "ref": "6281016210124", "nombre": "Maamoul de dátil Teashop", "foto_url": "img/productos/6281016210124.webp", "etiquetas": ["recomendado"]},
  {"seccion": "dulces", "ref": "4260639070706", "nombre": "Halva con pistacho Baladna", "detalle": "350 g", "foto_url": "img/productos/4260639070706.webp"},
  {"seccion": "dulces", "ref": "4009900537445", "nombre": "Chicles Orbit Bubblemint", "detalle": "46 chicles", "foto_url": "img/productos/4009900537445.webp"},
  {"seccion": "dulces", "ref": "4009900552028", "nombre": "Chicles Orbit sandía y frambuesa", "foto_url": "img/productos/4009900552028.webp"},
  {"seccion": "dulces", "ref": "50173358", "nombre": "Chicles Orbit hierbabuena", "foto_url": "img/productos/50173358.webp"},
  {"seccion": "dulces", "ref": "8710411045263", "nombre": "Crema de cacahuete PCD", "detalle": "500 g", "foto_url": "img/productos/8710411045263.webp"},
  {"seccion": "dulces", "ref": "8414606865840", "nombre": "Crema con avellanas Afnan", "foto_url": "img/productos/8414606865840.webp"},
  {"seccion": "dulces", "ref": "8436602110694", "nombre": "Crema de chocolate con avellanas Joyrachoc", "foto_url": "img/productos/8436602110694.webp"},
  {"seccion": "hummus", "ref": "6251136006945", "nombre": "Mezcla para falafel Durra", "detalle": "350 g", "foto_url": "img/productos/6251136006945.webp"},
  {"seccion": "hummus", "ref": "6251136032067", "nombre": "Hummus Durra Special", "foto_url": "img/productos/6251136032067.webp", "etiquetas": ["recomendado"]},
  {"seccion": "hummus", "ref": "6210241395139", "nombre": "Hummus con tahini Durra", "detalle": "370 g", "foto_url": "img/productos/6210241395139.webp"},
  {"seccion": "hummus", "ref": "8410599023106", "nombre": "Atún en aceite de girasol Pescamar", "detalle": "3 x 80 g", "foto_url": "img/productos/8410599023106.webp"},
  {"seccion": "hummus", "ref": "8428653323802", "nombre": "Atún El Puerto El Barco", "detalle": "pack de 3", "foto_url": "img/productos/8428653323802.webp"},
  {"seccion": "hummus", "ref": "8410599040226", "nombre": "Sardinas picantes Pescamar", "foto_url": "img/productos/8410599040226.webp"},
  {"seccion": "hummus", "ref": "5285001400096", "nombre": "Habas foul medammas Chtoura Garden", "detalle": "475 g", "foto_url": "img/productos/5285001400096.webp"},
  {"seccion": "hummus", "ref": "6210242293168", "nombre": "Habas foul medammas Durra", "detalle": "400 g", "foto_url": "img/productos/6210242293168.webp"},
  {"seccion": "hummus", "ref": "8681506261663", "nombre": "Berenjena asada Baladna", "detalle": "470 g", "foto_url": "img/productos/8681506261663.webp"},
  {"seccion": "arroz", "ref": "8410693116223", "nombre": "Macarrones Romero", "detalle": "500 g", "foto_url": "img/productos/8410693116223.webp"},
  {"seccion": "arroz", "ref": "8410069005588", "nombre": "Hélices con tomate y espinacas Gallo", "detalle": "250 g", "foto_url": "img/productos/8410069005588.webp"},
  {"seccion": "arroz", "ref": "6111094000198", "nombre": "Fideos cabello de ángel Dari", "detalle": "500 g", "foto_url": "img/productos/6111094000198.webp"},
  {"seccion": "arroz", "ref": "8411426010207", "nombre": "Alubias blancas El Pica", "detalle": "1 kg", "foto_url": "img/productos/8411426010207.webp"},
  {"seccion": "arroz", "ref": "633152002112", "nombre": "Arroz basmati Mehran", "detalle": "1 kg", "foto_url": "img/productos/633152002112.webp"},
  {"seccion": "arroz", "ref": "8436048720037", "nombre": "Maíz mote América", "detalle": "500 g", "foto_url": "img/productos/8436048720037.webp"},
  {"seccion": "arroz", "ref": "6957986202260", "nombre": "Fideos chinos Longkou", "detalle": "200 g", "foto_url": "img/productos/6957986202260.webp"},
  {"seccion": "arroz", "ref": "6912977000041", "nombre": "Fideos chinos Dizhu", "detalle": "250 g", "foto_url": "img/productos/6912977000041.webp"},
  {"seccion": "arroz", "ref": "089686170269", "nombre": "Fideos Indomie de verduras", "foto_url": "img/productos/089686170269.webp"},
  {"seccion": "arroz", "ref": "8410324223412", "nombre": "Arroz de Valencia Dacsa", "foto_url": "img/productos/8410324223412.webp"},
  {"seccion": "arroz", "ref": "8410324012115", "nombre": "Arroz para paella La Cazuela", "detalle": "1 kg", "foto_url": "img/productos/8410324012115.webp"},
  {"seccion": "arroz", "ref": "5998398311349", "nombre": "Arroz Nagykun", "detalle": "1 kg", "foto_url": "img/productos/5998398311349.webp"},
  {"seccion": "arroz", "ref": "8697449904444", "nombre": "Arroz Mahmood", "detalle": "4,5 kg", "foto_url": "img/productos/8697449904444.webp"},
  {"seccion": "conservas", "ref": "8420309600244", "nombre": "Corazones de alcachofa Alsur", "detalle": "390 g", "foto_url": "img/productos/8420309600244.webp"},
  {"seccion": "conservas", "ref": "8420309400035", "nombre": "Ensalada de pimiento asado Alsur", "detalle": "410 g", "foto_url": "img/productos/8420309400035.webp"},
  {"seccion": "conservas", "ref": "8420309500728", "nombre": "Maíz dulce Alsur", "foto_url": "img/productos/8420309500728.webp"},
  {"seccion": "conservas", "ref": "8410313122245", "nombre": "Champiñón laminado Cidacos", "detalle": "355 g", "foto_url": "img/productos/8410313122245.webp"},
  {"seccion": "conservas", "ref": "6111021090100", "nombre": "Tomate concentrado Aicha", "detalle": "210 g", "foto_url": "img/productos/6111021090100.webp"},
  {"seccion": "conservas", "ref": "6111021026000", "nombre": "Tomate concentrado Aicha", "detalle": "105 g", "foto_url": "img/productos/6111021026000.webp"},
  {"seccion": "conservas", "ref": "8412100024008", "nombre": "Guisantes Lozano", "foto_url": "img/productos/8412100024008.webp"},
  {"seccion": "conservas", "ref": "8420309210054", "nombre": "Habitas fritas Alsur", "foto_url": "img/productos/8420309210054.webp"},
  {"seccion": "conservas", "ref": "8420309400875", "nombre": "Zanahoria en tiras Alsur", "detalle": "345 g", "foto_url": "img/productos/8420309400875.webp"},
  {"seccion": "conservas", "ref": "8420309010302", "nombre": "Acelgas Alsur", "detalle": "660 g", "foto_url": "img/productos/8420309010302.webp"},
  {"seccion": "conservas", "ref": "8410066000067", "nombre": "Tomate frito Orlando", "detalle": "780 g", "foto_url": "img/productos/8410066000067.webp"},
  {"seccion": "conservas", "ref": "8410066000074", "nombre": "Tomate frito Orlando", "detalle": "350 g", "foto_url": "img/productos/8410066000074.webp"},
  {"seccion": "conservas", "ref": "8410000814941", "nombre": "Tomate triturado Apis", "detalle": "400 g", "foto_url": "img/productos/8410000814941.webp"},
  {"seccion": "conservas", "ref": "8410000814958", "nombre": "Tomate triturado Apis", "detalle": "800 g", "foto_url": "img/productos/8410000814958.webp"},
  {"seccion": "conservas", "ref": "6111021090056", "nombre": "Tomate concentrado Aicha", "detalle": "730 g", "foto_url": "img/productos/6111021090056.webp"},
  {"seccion": "pan", "ref": "6111184000213", "nombre": "Confitura de albaricoque El Baraka", "detalle": "430 g", "foto_url": "img/productos/6111184000213.webp"},
  {"seccion": "pan", "ref": "6111021010221", "nombre": "Confitura de fresa Aicha Light", "foto_url": "img/productos/6111021010221.webp"},
  {"seccion": "pan", "ref": "6130098001444", "nombre": "Confitura de albaricoque Sicam", "detalle": "500 g", "foto_url": "img/productos/6130098001444.webp"},
  {"seccion": "pan", "ref": "5902808784531", "nombre": "Tortillas de trigo Turka de 25 cm", "foto_url": "img/productos/5902808784531.webp"},
  {"seccion": "pan", "ref": "7861035520061", "nombre": "Copos de avena Quaker", "detalle": "250 g", "foto_url": "img/productos/7861035520061.webp"},
  {"seccion": "pan", "ref": "8437007863093", "nombre": "Endulzante Domínguez Roncero", "foto_url": "img/productos/8437007863093.webp"},
  {"seccion": "pan", "ref": "8410175050823", "nombre": "Verduritas Hero Baby", "foto_url": "img/productos/8410175050823.webp"},
  {"seccion": "pan", "ref": "8710411045263", "nombre": "Crema de cacahuete PCD", "detalle": "500 g", "foto_url": "img/productos/8710411045263.webp"},
  {"seccion": "pan", "ref": "8436579820053", "nombre": "Pan libanés La Espiga de Marbella", "foto_url": "img/productos/8436579820053.webp", "etiquetas": ["recomendado"]},
  {"seccion": "pan", "ref": "5902808785712", "nombre": "Tortillas de trigo Tortil Love de 30 cm", "foto_url": "img/productos/5902808785712.webp"},
  {"seccion": "pan", "ref": "8437013281102", "nombre": "Huevos camperos Salvi", "detalle": "6 huevos", "foto_url": "img/productos/8437013281102.webp"},
  {"seccion": "pan", "ref": "8715000998630", "nombre": "Leche en polvo Nido", "detalle": "400 g", "foto_url": "img/productos/8715000998630.webp"},
  {"seccion": "reposteria", "ref": "6111180005342", "nombre": "Crema pastelera Idéal", "detalle": "200 g", "foto_url": "img/productos/6111180005342.webp"},
  {"seccion": "reposteria", "ref": "6111180006059", "nombre": "Crema chantilly Idéal", "detalle": "100 g", "foto_url": "img/productos/6111180006059.webp"},
  {"seccion": "reposteria", "ref": "6111180000231", "nombre": "Levadura Idéal", "detalle": "80 g", "foto_url": "img/productos/6111180000231.webp"},
  {"seccion": "reposteria", "ref": "8410000005332", "nombre": "Natillas Royal", "detalle": "25 raciones", "foto_url": "img/productos/8410000005332.webp"},
  {"seccion": "reposteria", "ref": "84100559", "nombre": "Cuajada Royal", "detalle": "16 raciones", "foto_url": "img/productos/84100559.webp"},
  {"seccion": "reposteria", "ref": "6111180003270", "nombre": "Flan Japan", "foto_url": "img/productos/6111180003270.webp"},
  {"seccion": "reposteria", "ref": "6111180007650", "nombre": "Cacao puro Idéal", "detalle": "35 g", "foto_url": "img/productos/6111180007650.webp"},
  {"seccion": "reposteria", "ref": "5410350310240", "nombre": "Agua de azahar Samra", "detalle": "245 ml", "foto_url": "img/productos/5410350310240.webp"},
  {"seccion": "reposteria", "ref": "8711100080060", "nombre": "Maizena", "detalle": "400 g", "foto_url": "img/productos/8711100080060.webp"},
  {"seccion": "reposteria", "ref": "8410127012183", "nombre": "Flanín El Niño", "detalle": "24 flanes", "foto_url": "img/productos/8410127012183.webp"},
  {"seccion": "reposteria", "ref": "8410564005663", "nombre": "Almendra molida Frinuts", "detalle": "400 g", "foto_url": "img/productos/8410564005663.webp"},
  {"seccion": "reposteria", "ref": "8410069019639", "nombre": "Harina de repostería Gallo", "detalle": "1 kg", "foto_url": "img/productos/8410069019639.webp"},
  {"seccion": "reposteria", "ref": "8410714107483", "nombre": "Azúcar moreno Azucarera", "detalle": "800 g", "foto_url": "img/productos/8410714107483.webp"},
  {"seccion": "lacteos", "ref": "8436579752507", "nombre": "Queso edam Oro de Holanda", "detalle": "300 g", "foto_url": "img/productos/8436579752507.webp"},
  {"seccion": "lacteos", "ref": "7622201520724", "nombre": "Queso en lonchas El Caserío", "detalle": "150 g", "foto_url": "img/productos/7622201520724.webp"},
  {"seccion": "lacteos", "ref": "8007990404964", "nombre": "Crema para montar Hulalá", "detalle": "500 ml", "foto_url": "img/productos/8007990404964.webp"},
  {"seccion": "lacteos", "ref": "8410259102158", "nombre": "Quesitos La Vaca que ríe", "detalle": "24 quesitos", "foto_url": "img/productos/8410259102158.webp"},
  {"seccion": "lacteos", "ref": "8410259101052", "nombre": "Quesitos La Vaca que ríe", "detalle": "8 quesitos", "foto_url": "img/productos/8410259101052.webp"},
  {"seccion": "lacteos", "ref": "8410172462810", "nombre": "Quesitos El Caserío", "detalle": "8 quesitos", "foto_url": "img/productos/8410172462810.webp"},
  {"seccion": "lacteos", "ref": "5760466923743", "nombre": "Queso crema Puck", "detalle": "240 g", "foto_url": "img/productos/5760466923743.webp"},
  {"seccion": "lacteos", "ref": "8719200264595", "nombre": "Margarina Tulipán", "detalle": "225 g", "foto_url": "img/productos/8719200264595.webp"},
  {"seccion": "lacteos", "ref": "8437005045545", "nombre": "Laben Atlas", "detalle": "1 L", "foto_url": "img/productos/8437005045545.webp"},
  {"seccion": "lacteos", "ref": "8437005045484", "nombre": "Saikouk Atlas con tchicha", "foto_url": "img/productos/8437005045484.webp"},
  {"seccion": "lacteos", "ref": "8437005045613", "nombre": "Batut Atlas de pistacho", "detalle": "500 ml", "foto_url": "img/productos/8437005045613.webp"},
  {"seccion": "lacteos", "ref": "4027394003635", "nombre": "Ayran C-Yayla", "detalle": "1 L", "foto_url": "img/productos/4027394003635.webp"},
  {"seccion": "lacteos", "ref": "8425986010058", "nombre": "Laban El Barranquillo", "detalle": "1 L", "foto_url": "img/productos/8425986010058.webp"},
  {"seccion": "refrescos", "ref": "8410494300050", "nombre": "Pepsi en lata", "detalle": "33 cl", "foto_url": "img/productos/8410494300050.webp"},
  {"seccion": "refrescos", "ref": "3124480184344", "nombre": "Orangina en lata", "detalle": "33 cl", "foto_url": "img/productos/3124480184344.webp"},
  {"seccion": "refrescos", "ref": "5449000144874", "nombre": "Poms en lata", "detalle": "25 cl", "foto_url": "img/productos/5449000144874.webp"},
  {"seccion": "refrescos", "ref": "4060800102683", "nombre": "Pepsi", "detalle": "50 cl", "foto_url": "img/productos/4060800102683.webp"},
  {"seccion": "refrescos", "ref": "5449000000088", "nombre": "Fanta Limón", "detalle": "1 L", "foto_url": "img/productos/5449000000088.webp"},
  {"seccion": "refrescos", "ref": "9002490256289", "nombre": "Red Bull albaricoque y fresa", "detalle": "250 ml", "foto_url": "img/productos/9002490256289.webp"},
  {"seccion": "refrescos", "ref": "5061013946360", "nombre": "Monster Mango Loco", "detalle": "500 ml", "foto_url": "img/productos/5061013946360.webp"},
  {"seccion": "refrescos", "ref": "8410261657424", "nombre": "Limonada Don Simón", "detalle": "1,5 L", "foto_url": "img/productos/8410261657424.webp"},
  {"seccion": "refrescos", "ref": "8717700002105", "nombre": "7UP Zero", "detalle": "2 L", "foto_url": "img/productos/8717700002105.webp"},
  {"seccion": "refrescos", "ref": "8435068852407", "nombre": "Hawai Tropical", "detalle": "1,5 L", "foto_url": "img/productos/8435068852407.webp"},
  {"seccion": "refrescos", "ref": "8435068852445", "nombre": "Poms", "detalle": "1,5 L", "foto_url": "img/productos/8435068852445.webp"},
  {"seccion": "refrescos", "ref": "5609060338907", "nombre": "Go Chill Caramel Macchiato", "detalle": "230 ml", "foto_url": "img/productos/5609060338907.webp"},
  {"seccion": "zumos", "ref": "8410128891169", "nombre": "Bifrutas Original Tropical", "detalle": "330 ml", "foto_url": "img/productos/8410128891169.webp"},
  {"seccion": "zumos", "ref": "8410707001538", "nombre": "Juver Fruta + Leche tropical", "detalle": "330 ml", "foto_url": "img/productos/8410707001538.webp"},
  {"seccion": "zumos", "ref": "4000177155417", "nombre": "Capri-Sun naranja y melocotón", "detalle": "330 ml", "foto_url": "img/productos/4000177155417.webp"},
  {"seccion": "zumos", "ref": "8410128276003", "nombre": "Bifrutas Tropical", "detalle": "pack de 6", "foto_url": "img/productos/8410128276003.webp"},
  {"seccion": "zumos", "ref": "8410707118458", "nombre": "Juver Disfruta melocotón", "detalle": "2 L", "foto_url": "img/productos/8410707118458.webp"},
  {"seccion": "zumos", "ref": "4000177158418", "nombre": "Capri-Sun Safari Fruits", "detalle": "200 ml", "foto_url": "img/productos/4000177158418.webp"},
  {"seccion": "zumos", "ref": "84117205", "nombre": "Puleva Tido con chocolate", "detalle": "6 x 200 ml", "foto_url": "img/productos/84117205.webp"},
  {"seccion": "zumos", "ref": "8410261603612", "nombre": "Don Simón melocotón, manzana y uva", "detalle": "6 x 200 ml", "foto_url": "img/productos/8410261603612.webp"},
  {"seccion": "zumos", "ref": "8410261775081", "nombre": "Rostoy melocotón", "detalle": "1 L", "foto_url": "img/productos/8410261775081.webp"},
  {"seccion": "zumos", "ref": "8410810009865", "nombre": "Mocitos Disfruta naranja", "detalle": "1 L", "foto_url": "img/productos/8410810009865.webp"},
  {"seccion": "zumos", "ref": "8410810010144", "nombre": "Mocitos Disfruta melocotón", "detalle": "1,5 L", "foto_url": "img/productos/8410810010144.webp"},
  {"seccion": "agua", "ref": "8414493960031", "nombre": "Agua Monssalus", "foto_url": "img/productos/8414493960031.webp"},
  {"seccion": "agua", "ref": "8429359001452", "nombre": "Agua Font Natura", "foto_url": "img/productos/8429359001452.webp"},
  {"seccion": "agua", "ref": "8437002460044", "nombre": "Agua Aquadeus", "detalle": "1,5 L", "foto_url": "img/productos/8437002460044.webp"},
  {"seccion": "agua", "ref": "8410728180120", "nombre": "Agua Lanjarón", "detalle": "1,5 L", "foto_url": "img/productos/8410728180120.webp"},
  {"seccion": "aceite", "ref": "6111184001036", "nombre": "Vinagre National", "detalle": "50 cl", "foto_url": "img/productos/6111184001036.webp"},
  {"seccion": "aceite", "ref": "8415001321030", "nombre": "Aceite de oliva virgen extra Esencia de Olivo", "detalle": "500 ml", "foto_url": "img/productos/8415001321030.webp"},
  {"seccion": "aceite", "ref": "8710314000475", "nombre": "Smen (ghee) Gold Medal", "foto_url": "img/productos/8710314000475.webp"},
  {"seccion": "aceite", "ref": "8424536936862", "nombre": "Aceite de girasol Fontasol", "detalle": "1 L", "foto_url": "img/productos/8424536936862.webp"},
  {"seccion": "aceite", "ref": "6111184001661", "nombre": "Vinagre blanco Star", "detalle": "50 cl", "foto_url": "img/productos/6111184001661.webp"},
  {"seccion": "aceite", "ref": "8437009817018", "nombre": "Aceite de oliva virgen extra Almazara de Lubrín", "detalle": "5 L", "foto_url": "img/productos/8437009817018.webp"},
  {"seccion": "hierbas", "ref": "sesamo", "nombre": "Sésamo", "foto_url": "img/productos/sesamo.webp"},
  {"seccion": "hierbas", "ref": "sesamo-dorado", "nombre": "Sésamo dorado", "foto_url": "img/productos/sesamo-dorado.webp"},
  {"seccion": "hierbas", "ref": "hinojo-en-grano", "nombre": "Hinojo en grano", "foto_url": "img/productos/hinojo-en-grano.webp"},
  {"seccion": "casa", "ref": "3014260000318", "nombre": "Espuma de afeitar Gillette", "detalle": "200 ml", "foto_url": "img/productos/3014260000318.webp"},
  {"seccion": "casa", "ref": "8710447493861", "nombre": "Desodorante Rexona Men", "foto_url": "img/productos/8710447493861.webp"},
  {"seccion": "casa", "ref": "8411135005921", "nombre": "Gel fijador Giorgi Line", "foto_url": "img/productos/8411135005921.webp"},
  {"seccion": "casa", "ref": "8410225513322", "nombre": "Jabón de manos Heno de Pravia", "foto_url": "img/productos/8410225513322.webp"},
  {"seccion": "casa", "ref": "8433295058753", "nombre": "Jabón de manos Agrado Kids", "detalle": "500 ml", "foto_url": "img/productos/8433295058753.webp"},
  {"seccion": "casa", "ref": "8714789698922", "nombre": "Jabón Palmolive Naturals", "detalle": "3 x 90 g", "foto_url": "img/productos/8714789698922.webp"},
  {"seccion": "casa", "ref": "8718951612365", "nombre": "Pasta de dientes Profidén", "foto_url": "img/productos/8718951612365.webp"},
  {"seccion": "casa", "ref": "6291069206708", "nombre": "Pasta de dientes Miswak Dabur", "foto_url": "img/productos/6291069206708.webp"},
  {"seccion": "casa", "ref": "8410436463836", "nombre": "Gel de ducha Magno", "detalle": "600 ml", "foto_url": "img/productos/8410436463836.webp"},
  {"seccion": "casa", "ref": "6111056012979", "nombre": "Champú Cadum al huevo", "detalle": "380 ml", "foto_url": "img/productos/6111056012979.webp"},
  {"seccion": "casa", "ref": "8014002000748", "nombre": "Toallitas Baby Lindo", "foto_url": "img/productos/8014002000748.webp"},
  {"seccion": "casa", "ref": "8413329070098", "nombre": "Limpiador Volvone", "foto_url": "img/productos/8413329070098.webp"},
  {"seccion": "casa", "ref": "4015400917304", "nombre": "Lavavajillas Fairy", "detalle": "480 ml", "foto_url": "img/productos/4015400917304.webp"}
]$cat$::jsonb) with ordinality z(x, k) on conflict (negocio, ref) do nothing;
commit;
