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
