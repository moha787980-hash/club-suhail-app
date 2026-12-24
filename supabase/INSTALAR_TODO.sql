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
