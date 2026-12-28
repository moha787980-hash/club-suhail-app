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
-- La tarjeta del Kebab en el móvil. Los puntos los lleva su kiosco, y solo conoce los números que se le han cargado: por eso la app no se los puede inventar.
alter table tarjetas add column if not exists movil boolean not null default false;             -- del Kebab, sin imprimir: la da la app, y su número está también en el kiosco
alter table tarjetas add column if not exists inventada boolean not null default false;         -- el número se lo puso la base al dar el alta, con los puntos o los pedidos en la app: el kiosco no lo conoce
alter table negocios add column if not exists tarjeta_movil boolean not null default false;      -- encendido: quien se hace la cuenta en la app recibe uno de esos números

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
  return regexp_replace(r, '^([2-9]{1,3})X', '\1K');   -- la caja del súper entiende «4X…» como «4 unidades de…» y no leía el premio
end $$;

-- La última cifra de un código EAN-13: con ella se ve si un número está mal copiado
create or replace function cifra_control(p_doce text) returns text language sql immutable as $$
  select ((10 - sum(substr(p_doce, i, 1)::int * case when i % 2 = 0 then 3 else 1 end) % 10) % 10)::text from generate_series(1, 12) i;
$$;

-- Tarjeta del móvil: 962 (súper) o 963 (Kebab), 9 cifras y la de control EAN-13.
-- En el súper la cuarta cifra va del 5 al 9 para no coincidir nunca con las de plástico, que empiezan por 9620.
create or replace function codigo_digital(p_club text) returns text language plpgsql volatile as $$
declare h text := replace(gen_random_uuid()::text, '-', ''); n bigint := ('x' || substr(h, 1, 11))::bit(44)::bigint; d text;
begin
  d := case when p_club = 'kebab' then '963' || lpad((n % 1000000000)::text, 9, '0')
            else '962' || (500000000 + n % 500000000)::text end;
  return d || cifra_control(d);
end $$;

-- Uno de los números que el encargado ha cargado para el móvil, aquí y en el kiosco. Vacío si no quedan.
-- Al azar: por orden, quien se apunta detrás de otro sabría el suyo, y con el número basta para gastarle los puntos en el kiosco
create or replace function numero_movil() returns text language sql volatile set search_path = public as $$
  select codigo from tarjetas where serie = 'kebab' and movil and estado = 'disponible' order by gen_random_uuid() limit 1 for update skip locked;
$$;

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
    -- en ese caso ha descontado justo la mitad de la compra, con sus céntimos, y manda los puntos redondeados: 34 puntos son 3,42 € y no 3,40 €
    if rol_jwt() = 'service_role' and usar % r.paso_canje_puntos <> 0 and round(p_importe_cent / 2.0 / r.valor_punto_centimos) = usar then dto := round(p_importe_cent / 2.0); end if;
    update clientes set puntos = puntos - usar where id = c.id returning * into c;
    insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, descuento_cent, ticket, detalle, usuario)
    values (c.id, p_negocio, 'descuento', -usar, 0, dto, p_ticket, case p_negocio when 'kebab' then 'Descuento con puntos' else 'Descuento en caja' end, auth.uid());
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
-- En el Kebab se paga en un kiosco: no hay caja a la que mandar a nadie. El código se lo da quien esté allí, desde la pantalla de la tienda.
drop function if exists frena_intentos(text);
drop function if exists frena_intentos(text, boolean);
create or replace function frena_intentos(p_tel text, p_caja boolean default false, p_club text default 'supermercado') returns text
language plpgsql security definer set search_path = public as $$
declare h int; d int; m int; k boolean := p_club = 'kebab';   -- en el Kebab no hay caja: las dudas, al personal
begin
  perform pg_advisory_xact_lock(hashtextextended('intentos:' || auth.uid()::text, 0));
  if p_tel is not null then perform pg_advisory_xact_lock(hashtextextended('intentos:' || p_tel, 0)); end if;
  select count(*) filter (where fecha > now() - interval '1 hour'), count(*) filter (where fecha > now() - interval '1 day'), count(*) filter (where telefono = p_tel)
    into h, d, m from intentos_vincular where (telefono = p_tel or (not p_caja and user_id = auth.uid())) and fecha > now() - interval '30 days';
  if m >= 20 then return 'Demasiados intentos. ' || case when k then 'Pregunta al personal del Kebab.' else 'Pide en caja un código para entrar.' end; end if;
  if d >= 10 then return 'Demasiados intentos. Prueba mañana o ' || case when k then 'pregunta al personal del Kebab.' else 'pide en caja un código.' end; end if;
  if h >= 5 then return 'Demasiados intentos. Prueba dentro de una hora o ' || case when k then 'pregunta al personal del Kebab.' else 'pide en caja un código.' end; end if;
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
declare tel text := normalizar_tel(p_telefono); cif text := coalesce(p_ultimos4, ''); c clientes; freno text; vale boolean := false; primero timestamptz;
begin
  if auth.uid() is null then raise exception 'inicia sesión'; end if;
  if tel !~ '^[0-9]{9,12}$' or cif !~ '^([0-9]{4}|[0-9]{6})$' then raise exception 'revisa el teléfono y las cifras'; end if;
  freno := frena_intentos(tel, length(cif) = 6, p_club);
  if freno is not null then return jsonb_build_object('error', freno); end if;
  select * into c from clientes where telefono = tel and club = p_club and baja is null for update;   -- si la está borrando en ese momento, se espera y ya no la encuentra
  if found and length(cif) = 6 then
    delete from codigos_app where cliente_id = c.id and codigo = cif and expira > now(); vale := found;
  elsif found then
    vale := exists(select 1 from tarjetas t where t.cliente_id = c.id and t.estado = 'activa' and t.codigo ~ '^(962[5-9]|963)' and right(t.codigo, 4) = cif
      and not exists(select 1 from auditoria a where a.accion = 'movil_fuera' and a.detalle->>'cliente' = c.id::text and a.fecha > t.asignada));   -- si se echó a alguien (abajo), ya ha visto esas cifras: hasta que se cambie la tarjeta, solo con código
  end if;
  if not vale then
    insert into intentos_vincular(telefono, user_id) values (tel, auth.uid());
    return jsonb_build_object('error', 'Los datos no coinciden. ' || case p_club when 'kebab' then 'Pregunta al personal del Kebab.' else 'Pide en caja un código para entrar.' end);
  end if;
  -- con el código de la caja y sin nada apuntado todavía, quien entra es el dueño del teléfono: el que ya estaba dentro cuando la caja dio el primer código se apuntó con su número, a propósito o por error, y se queda fuera. Quien entró después, con otro código, es de su casa
  if length(cif) = 6 and p_club <> 'kebab' and not exists (select 1 from movimientos where cliente_id = c.id) then
    select min(fecha) into primero from auditoria where accion = 'codigo_app' and detalle->>'cliente' = c.id::text;
    delete from accesos where cliente_id = c.id and user_id <> auth.uid() and creado < primero;
    if found then perform auditar('movil_fuera', jsonb_build_object('cliente', c.id, 'motivo', 'se apuntó antes con ese teléfono. Ahora se entra solo con código de la caja, hasta que se cambie la tarjeta'));
      delete from push_subs where endpoint in (select endpoint from push_subs where cliente_id = c.id and creado < primero for update skip locked); end if;   -- ni le llegan sus avisos. Sin esperar: si está borrando la cuenta en ese momento, se esperarían los dos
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
  if p_cumple is not null and c.cumple is not null and c.cumple <> p_cumple then
    raise exception '%', case c.club when 'kebab' then 'el cumpleaños ya está puesto. Para cambiarlo, pregunta al personal' else 'el cumpleaños solo se puede cambiar en caja' end; end if;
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
  -- por punto, un aviso junta todo lo que caduca en esos días: a quien compra cada semana le llegan como mucho dos al mes. Con los puntos apagados, ninguno: la app no los enseña
  for x in select c.id, c.club, r.caducidad_por_punto pp, coalesce(l.dia, caduca_el(c, r)) d, l.ultimo, least(c.puntos, coalesce(l.n, c.puntos)) puntos, hoy() + r.aviso_caducidad_dias hasta
           from clientes c join reglas r on r.negocio = c.club join negocios n on n.id = c.club and n.suma_puntos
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
       and (coalesce(p_texto,'') = '' or c.telefono like '%' || p_texto || '%'
            -- «fatima» encuentra a Fátima, y «lopez fatima» también: cada palabra, en el orden que se escriba
            or not exists(select 1 from unnest(string_to_array(translate(lower(p_texto), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc'), ' ')) w
                          where position(w in translate(lower(c.nombre || ' ' || coalesce(c.apellidos,'')), 'áàâäéèêëíìîïóòôöúùûüñç', 'aaaaeeeeiiiioooouuuunc')) = 0)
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
    'tarjetas', (select jsonb_object_agg(estado, n) from (select estado, count(*) n from tarjetas where (serie = 'kebab') = (p_negocio = 'kebab') and not (movil and estado = 'disponible') group by estado) x),
    'moviles_libres', (select count(*) from tarjetas where p_negocio = 'kebab' and movil and estado = 'disponible'),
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
    if exists(select 1 from clientes where id = t.cliente_id and baja is not null) then raise exception 'el cliente de esa tarjeta se dio de baja'; end if;
    select * into n from tarjetas where codigo = p_nuevo for update;
    if not found or n.estado <> 'disponible' or (n.serie = 'kebab') <> (t.serie = 'kebab') then raise exception 'la tarjeta nueva no está disponible'; end if;
    update tarjetas set estado='activa', cliente_id=t.cliente_id, asignada=now() where codigo=p_nuevo;
    update tarjetas set estado='bloqueada', bloqueada=coalesce(bloqueada,now()), motivo='sustituida por '||p_nuevo where codigo=p_codigo;
  elsif p_accion = 'desbloquear' then
    if exists(select 1 from clientes where id = t.cliente_id and baja is not null) then raise exception 'el cliente de esa tarjeta se dio de baja'; end if;
    -- los puntos del Kebab los guarda el kiosco con el número: si vuelve a estar libre, quien la reciba se lleva los de la persona de antes
    if t.serie = 'kebab' and t.cliente_id is null and t.asignada is not null then raise exception 'esa tarjeta ya fue de otra persona, y el kiosco puede tener sus puntos: da otra'; end if;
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
revoke execute on function hoy(), mult_hoy(reglas), codigo_canje(), cifra_control(text), codigo_digital(text), numero_movil(), caduca_el(clientes,reglas), estado_canje(canjes), nombre_canje(canjes),
  resumen_cliente(clientes,text), regalo_cumple(uuid), puede_caja(), puede_caja_en(text), auditar(text,jsonb), dar_de_baja(uuid), es_tarea(), rol_jwt(), trg_auditar(), destinatarios_push(bigint), frena_intentos(text,boolean,text), lote_caduca(uuid,int,date)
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
