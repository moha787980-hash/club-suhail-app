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
