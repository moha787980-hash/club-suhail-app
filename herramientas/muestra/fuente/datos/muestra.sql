-- Un mes de actividad de mentira para la muestra. Nadie de aquí existe y nada de esto ha pasado.
-- Lo ejecuta el montador después de las migraciones, tests/demo.sql y (en el súper) 4_ofertas.sql. El navegador ya se lo encuentra hecho.
-- «muestra.negocio» dice de cuál es la muestra: kebab o supermercado.
-- Los platos y las ofertas llevan el precio que tienen en el proyecto: aquí no se inventa ninguno. Lo inventado son los clientes y cuándo compran.
select setseed(0.42);

create schema muestra;
create table muestra.montada(dia date not null, negocio text not null);
insert into muestra.montada values (hoy(), current_setting('muestra.negocio'));

-- ---------- El personal ----------
insert into auth.users(id, email) values
  ('00000000-0000-4000-8000-000000000001', 'encargado@example.com'),
  ('00000000-0000-4000-8000-000000000002', 'mostrador@example.com');
insert into staff(user_id, nombre, rol, negocio)
select '00000000-0000-4000-8000-000000000001'::uuid, 'Encargado', 'admin', null
union all select '00000000-0000-4000-8000-000000000002'::uuid, 'Mostrador', 'cajero', negocio from muestra.montada;

-- ---------- Lo de la otra tienda no va en esta muestra ----------
do $$ declare t text; neg text := (select negocio from muestra.montada); begin
  delete from ofertas where negocio <> neg; delete from recompensas where negocio <> neg;
  delete from tarjetas where (serie = 'kebab') <> (neg = 'kebab');
  foreach t in array array['cat_agotados', 'cat_productos', 'cat_grupos', 'cat_secciones'] loop execute format('delete from %I where negocio <> $1', t) using neg; end loop;
end $$;

-- ---------- Los clientes: el apellido ya dice que son de prueba ----------
do $$
declare n text; i int := 0; c uuid; u uuid; neg text := (select negocio from muestra.montada);
begin
  foreach n in array array['Ana Prueba', 'Luis Ejemplo', 'Marta Muestra', 'Omar Ensayo', 'Lucía Prueba', 'Javier Ejemplo', 'Nadia Muestra', 'Paco Ensayo', 'Elena Prueba', 'Karim Ejemplo', 'Laura Muestra', 'Sergio Ensayo', 'Samira Prueba', 'Diego Ejemplo'] loop
    i := i + 1;
    insert into clientes(nombre, apellidos, telefono, club, acepta_datos, acepta_ofertas, cumple, alta, consent_fecha, ofertas_fecha)
    values (split_part(n, ' ', 1), split_part(n, ' ', 2), '600000' || lpad((i * 11)::text, 3, '0'), neg, true, i % 3 <> 0, lpad((1 + i * 5 % 12)::text, 2, '0') || '-' || lpad((1 + i * 5 % 28)::text, 2, '0'),
            now() - make_interval(days => case when i > 11 then 40 - i * 2 else 60 + i * 9 end, hours => i), now(), now()) returning id into c;
    insert into tarjetas(codigo, serie, estado, cliente_id, asignada) values (codigo_digital(neg), neg, 'activa', c, (select alta from clientes where id = c));
    if i % 4 <> 0 then insert into auth.users(id) values (gen_random_uuid()) returning id into u; insert into accesos(user_id, cliente_id) values (u, c); end if;   -- tres de cada cuatro usan la app
  end loop;
end $$;

-- Un producto de la carta con lo que haya que elegir, elegido al azar (o lo primero, si se pide): la línea la hace la función de verdad
create function muestra.elige(p_ref text, p_azar boolean default true) returns jsonb language plpgsql as $$
declare p cat_productos; g jsonb; op jsonb := '{}';
begin
  select * into strict p from cat_productos where negocio = 'kebab' and ref = p_ref;
  for g in select value from jsonb_array_elements(cat_grupos_de(p)) where (value->>'min')::int > 0 loop
    op := op || jsonb_build_object(g->>'ref', (select jsonb_agg(id) from (select o->>'id' id from jsonb_array_elements(g->'opciones') with ordinality z(o, k) order by case when p_azar then random() else k end limit (g->>'min')::int) w));
  end loop;
  return jsonb_build_object('ref', p.ref, 'n', 1, 'op', op);
end $$;

-- ---------- Un mes de pedidos del Kebab, con más gente los fines de semana ----------
-- Llega hasta dentro de seis días para poder moverlo por semanas enteras (ver hoy.sql) sin que cambie el día de cada cosa
do $$
declare d int; j int; cuantos int; c clientes; l jsonb; ls jsonb; tot int; ar int; t timestamptz; est text; num int; cod text; m bigint;
begin
  if (select negocio from muestra.montada) <> 'kebab' then return; end if;
  for d in reverse 40..-6 loop
    cuantos := case extract(isodow from hoy() - d) when 5 then 11 when 6 then 14 when 7 then 11 when 1 then 4 else 6 end + floor(random() * 4)::int; num := 0;
    for t in select ((hoy() - d)::timestamp + make_interval(hours => (array[13,13,14,14,15,20,20,21,21,21,22,22])[1 + floor(random() * 12)::int], mins => floor(random() * 60)::int)) at time zone 'Europe/Madrid' from generate_series(1, cuantos) order by 1 loop
      select * into c from clientes where alta < t order by random() * (60 + right(telefono, 3)::int) limit 1;     -- unos vienen más que otros
      ls := '[]'; tot := 0; ar := 0;
      for l in select comanda_linea('kebab', muestra.elige(ref)) from (select ref from cat_productos where negocio = 'kebab' and activo and precio_cent is not null
                 order by random() * case seccion when 'menus' then .3 when 'kebabs' then .35 when 'packs' then .5 else 1 end limit 1 + floor(random() * 2.6)::int) z loop
        ls := ls || jsonb_build_array(l); tot := tot + (l->>'i')::int; ar := ar + 1; end loop;
      num := num + 1; est := case when random() < .04 then 'cancelado' else 'entregado' end; cod := 'P' || codigo_canje();
      insert into comandas(negocio, dia, numero, codigo, cliente_id, nombre, estado, lineas, articulos, suma_cent, total_cent, clave, cobrado, motivo, creado)
      values ('kebab', hoy() - d, num, cod, c.id, c.nombre, est, ls, ar, tot, tot, gen_random_uuid(), case when est = 'entregado' then t + interval '4 minutes' end, case when est = 'cancelado' then 'Lo has cancelado tú' end, t);
      if est = 'entregado' then
        insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, ticket, detalle, fecha) values (c.id, 'kebab', 'compra', tot / 100, tot, 'app:' || cod, 'Compra', t + interval '4 minutes') returning id into m;
        insert into tickets(movimiento_id, cliente_id, articulos, detalle, creado) values (m, c.id, ar, jsonb_build_object('n', num::text, 'total', tot, 'cupon', 0, 'l',
          (select jsonb_agg(jsonb_build_object('n', (x->>'t') || coalesce(' · ' || (select string_agg(y->>'t', ', ') from jsonb_array_elements(x->'op') y), ''), 'q', (x->>'n')::int, 'p', (x->>'p')::int, 'i', (x->>'i')::int)) from jsonb_array_elements(ls) x)), t + interval '4 minutes');
      end if;
    end loop;
  end loop;
end $$;

-- ---------- Un mes de compras del súper, con su ticket: lo que llevan son las ofertas del proyecto, a su precio ----------
create function muestra.compra_super() returns jsonb language sql volatile as $$
  select jsonb_agg(jsonb_build_object('n', titulo || coalesce(' ' || cantidad, ''), 'q', 1, 'p', cent, 'i', cent))
  from (select titulo, cantidad, round(replace(substring(precio_ahora from '^[\d,]+'), ',', '.')::numeric * 100)::int cent from ofertas
        where negocio = 'supermercado' and not cupon and precio_ahora ~ '^\d+(,\d+)?[\s\u00a0]*€$' and coalesce(cantidad, '') not in ('Desde', 'Llevando 5 o más') and orden is not null
        order by random() * case when cantidad = '2 perfumes' then 6 when titulo = 'Manta Colorado' then 4 else 1 end limit 2 + floor(random() * 4)::int) z;
$$;
do $$
declare d int; c clientes; l jsonb; tot int; t timestamptz; m bigint; k int := 1000;
begin
  if (select negocio from muestra.montada) <> 'supermercado' then return; end if;
  for d in reverse 40..-6 loop
    for t in select ((hoy() - d)::timestamp + make_interval(hours => 10 + floor(random() * 12)::int, mins => floor(random() * 60)::int)) at time zone 'Europe/Madrid' from generate_series(1, 5 + floor(random() * 7)::int) order by 1 loop
      select * into c from clientes where alta < t order by random() * (60 + right(telefono, 3)::int) limit 1;
      l := muestra.compra_super(); tot := (select sum((x->>'i')::int) from jsonb_array_elements(l) x); k := k + 1;
      insert into movimientos(cliente_id, negocio, tipo, puntos, importe_cent, ticket, detalle, fecha) values (c.id, 'supermercado', 'compra', tot / 500, tot, 'super-caja-1:' || k, 'Compra', t) returning id into m;
      insert into tickets(movimiento_id, cliente_id, articulos, detalle, creado) values (m, c.id, jsonb_array_length(l), jsonb_build_object('n', k::text, 'l', l, 'total', tot, 'pago', 'efectivo'), t);
    end loop;
  end loop;
end $$;

-- ---------- Unos cuantos premios ya recogidos ----------
do $$
declare c record; r recompensas; f timestamptz;
begin
  for c in select a.id, a.club, row_number() over (order by a.telefono) n, (select coalesce(sum(m.puntos), 0) from movimientos m where m.cliente_id = a.id and m.fecha < hoy() - 6) pts from clientes a loop
    select * into r from recompensas where negocio = c.club and activa and puntos <= c.pts order by puntos desc limit 1; continue when not found or c.n % 2 = 0;
    f := (hoy() - 1 - (c.n % 5)::int)::timestamp at time zone 'Europe/Madrid' + interval '14 hours' + make_interval(mins => c.n::int * 7);
    insert into canjes(codigo, cliente_id, recompensa_id, puntos, estado, creado, expira, entregado, cobrado) values (codigo_canje(), c.id, r.id, r.puntos, 'entregado', f - interval '3 minutes', f + interval '7 minutes', f, true);
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, fecha) values (c.id, c.club, 'canje', -r.puntos, r.nombre, f);
  end loop;
end $$;

-- ---------- Los pasos de cada pedido, a su hora (el disparador les había puesto la de ahora) ----------
set session_replication_role = replica;
update comandas set cambio = creado + case estado when 'cancelado' then interval '6 minutes' else interval '21 minutes' end,
  pasos = case estado when 'cancelado' then jsonb_build_object('recibido', creado, 'cancelado', creado + interval '6 minutes')
          else jsonb_build_object('recibido', creado, 'preparando', creado + interval '4 minutes', 'listo', creado + interval '17 minutes', 'entregado', creado + interval '21 minutes') end;
set session_replication_role = origin;

-- ---------- Ajustes de cada muestra ----------
do $$ begin
  if (select negocio from muestra.montada) = 'kebab' then
    insert into tarjetas(codigo, serie) select codigo_digital('kebab'), 'kebab' from generate_series(1, 20);    -- tarjetas de plástico sin dueño, para probar a escanear una
    update negocios set pedidos = 'llegar', pedidos_pausa = false, horas = null where id = 'kebab';    -- sin horario: se puede probar a cualquier hora
  else
    update ofertas set activa = false where cupon and titulo like 'Ejemplo:%';                          -- que salgan las cinco del encargado y ninguna más
    insert into cajas(id, negocio, clave_hash, activa, puede_reglas) values ('super-caja-1', 'supermercado', encode(sha256('de-prueba'), 'hex'), true, false)
    on conflict (id) do update set clave_hash = excluded.clave_hash, activa = true;
  end if;
end $$;

-- ---------- Fuera lo que ya no sale en ningún sitio, y con ello sus fotos: la carta de antes de que hubiera productos y el historial de haber montado esto ----------
do $$ begin update negocios set menu = '[]'; exception when undefined_column then null; end $$;
delete from auditoria;
