-- Los datos de mentira de la muestra. Nadie de aquí existe y nada de esto ha pasado.
-- Lo ejecuta el montador después de las migraciones, tests/demo.sql y (en el súper) 4_ofertas.sql. El navegador ya se lo encuentra hecho.
-- «muestra.negocio» dice de cuál es la muestra: kebab o supermercado.
-- El Kebab está como el día que se abre: se pide y se paga en el kiosco, que lleva también los puntos, y la app da la tarjeta para el móvil. A esta base no le llega nada de lo que se vende allí:
-- no hay pedidos, ni ventas, ni puntos, ni premios. Solo la carta, sus dos promociones y los clientes que se han hecho la tarjeta.
-- El súper lleva un mes de compras con su ticket.
-- Los platos y las ofertas llevan el precio que tienen en el proyecto: aquí no se inventa ninguno. Lo inventado son los clientes, los números de las tarjetas y cuándo compran.
select setseed(0.42);

create schema muestra;
create table muestra.montada(dia date not null, negocio text not null);
insert into muestra.montada values (hoy(), current_setting('muestra.negocio'));

-- ---------- El personal ----------
insert into auth.users(id, email) values
  ('00000000-0000-4000-8000-000000000001', 'encargado@example.com'),
  ('00000000-0000-4000-8000-000000000002', 'tienda@example.com');
insert into staff(user_id, nombre, rol, negocio)
select '00000000-0000-4000-8000-000000000001'::uuid, 'Encargado', 'admin', null
union all select '00000000-0000-4000-8000-000000000002'::uuid, 'Trabajador', 'cajero', negocio from muestra.montada;

-- ---------- Lo de la otra tienda no va en esta muestra ----------
do $$ declare t text; neg text := (select negocio from muestra.montada); begin
  delete from ofertas where negocio <> neg; delete from recompensas where negocio <> neg;
  delete from tarjetas where (serie = 'kebab') <> (neg = 'kebab');
  foreach t in array array['cat_agotados', 'cat_productos', 'cat_grupos', 'cat_secciones'] loop execute format('delete from %I where negocio <> $1', t) using neg; end loop;
end $$;

-- ---------- Los números de las tarjetas del Kebab: inventados, con su cifra de control. Los de la app van en el 700… y los de plástico en el 800…: ninguno es de una tarjeta de verdad ----------
create function muestra.numero(p_serie int, p_cual int) returns text language sql as $$ select d || cifra_control(d) from (select '963' || (p_serie * 100000000 + p_cual * 7919)::text d) x $$;

-- ---------- Los clientes: el apellido ya dice que son de prueba ----------
do $$
declare n text; i int := 0; c uuid; u uuid; neg text := (select negocio from muestra.montada); ke boolean := (select negocio = 'kebab' from muestra.montada); f timestamptz;
begin
  foreach n in array array['Ana Prueba', 'Luis Ejemplo', 'Marta Muestra', 'Omar Ensayo', 'Lucía Prueba', 'Javier Ejemplo', 'Nadia Muestra', 'Paco Ensayo', 'Elena Prueba', 'Karim Ejemplo', 'Laura Muestra', 'Sergio Ensayo', 'Samira Prueba', 'Diego Ejemplo'] loop
    i := i + 1;
    -- en el Kebab nadie los apunta: cada uno se ha hecho la tarjeta con su móvil, estas dos semanas y con el local abierto. Los del súper vienen de antes
    f := case when ke then ((hoy() - (array[1,1,2,2,3,4,5,6,6,7,8,9,11,13])[i])::timestamp + make_interval(hours => (array[21,14,22,13,20,21,14,22,13,21,20,14,21,22])[i], mins => i * 17 % 60)) at time zone 'Europe/Madrid'
              else now() - make_interval(days => case when i > 11 then 40 - i * 2 else 60 + i * 9 end, hours => i) end;
    insert into clientes(nombre, apellidos, telefono, club, acepta_datos, acepta_ofertas, cumple, alta, consent_fecha, ofertas_fecha)
    values (split_part(n, ' ', 1), split_part(n, ' ', 2), '600000' || lpad((i * 11)::text, 3, '0'), neg, true, i % 3 <> 0, case when not ke then lpad((1 + i * 5 % 12)::text, 2, '0') || '-' || lpad((1 + i * 5 % 28)::text, 2, '0') end, f, f, f) returning id into c;
    insert into tarjetas(codigo, serie, movil, estado, cliente_id, asignada) values (case when ke then muestra.numero(7, i) else codigo_digital(neg) end, neg, ke, 'activa', c, f);
    if ke or i % 4 <> 0 then insert into auth.users(id) values (gen_random_uuid()) returning id into u; insert into accesos(user_id, cliente_id) values (u, c); end if;   -- en el súper, tres de cada cuatro usan la app
  end loop;
end $$;

-- ---------- Un mes de compras del súper, con su ticket: lo que llevan son las ofertas del proyecto, a su precio ----------
-- Llega hasta dentro de seis días para poder moverlo por semanas enteras (ver hoy.sql) sin que cambie el día de cada cosa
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

-- ---------- Unos cuantos premios ya recogidos en el súper ----------
do $$
declare c record; r recompensas; f timestamptz;
begin
  if (select negocio from muestra.montada) <> 'supermercado' then return; end if;
  for c in select a.id, a.club, row_number() over (order by a.telefono) n, (select coalesce(sum(m.puntos), 0) from movimientos m where m.cliente_id = a.id and m.fecha < hoy() - 6) pts from clientes a loop
    select * into r from recompensas where negocio = c.club and activa and puntos <= c.pts order by puntos desc limit 1; continue when not found or c.n % 2 = 0;
    f := (hoy() - 1 - (c.n % 5)::int)::timestamp at time zone 'Europe/Madrid' + interval '14 hours' + make_interval(mins => c.n::int * 7);
    insert into canjes(codigo, cliente_id, recompensa_id, puntos, estado, creado, expira, entregado, cobrado) values (codigo_canje(), c.id, r.id, r.puntos, 'entregado', f - interval '3 minutes', f + interval '7 minutes', f, true);
    insert into movimientos(cliente_id, negocio, tipo, puntos, detalle, fecha) values (c.id, c.club, 'canje', -r.puntos, r.nombre, f);
  end loop;
end $$;

-- ---------- Ajustes de cada muestra ----------
do $$ begin
  if (select negocio from muestra.montada) = 'kebab' then
    -- como estará el lunes: se pide, se paga y se suman los puntos en el kiosco, y la tarjeta del móvil la da la app. Sin horario, para que se pueda probar a cualquier hora
    update negocios set pedidos = 'kiosco', suma_puntos = false, tarjeta_movil = true, enlaces = coalesce(enlaces, '{}') - 'tarjeta', pedidos_pausa = false, horas = null where id = 'kebab';
    insert into tarjetas(codigo, serie, movil) select muestra.numero(7, 100 + n), 'kebab', true from generate_series(1, 90) n;    -- los que la app puede dar. Con menos de 50, Gestión avisa de que quedan pocos
    insert into tarjetas(codigo, serie) select muestra.numero(8, n), 'kebab' from generate_series(1, 20) n;                       -- de plástico, para probar a escanear una
    -- los premios y cupones de tests/demo.sql son para las pruebas: con los puntos en el kiosco no salen, y Gestión no puede enseñar lo que no hay. Quedan las dos promociones de siempre
    delete from recompensas where negocio = 'kebab'; update ofertas set titulo = 'Nuevo Kebab Box', cupon = false, condiciones = null, hasta = null where negocio = 'kebab' and titulo = 'Ejemplo: Kebab Box';
    delete from ofertas where negocio = 'kebab' and (cupon or titulo like 'Ejemplo:%');
  else
    update ofertas set activa = false where cupon and titulo like 'Ejemplo:%';                          -- que salgan las cinco del encargado y ninguna más
    insert into cajas(id, negocio, clave_hash, activa, puede_reglas) values ('super-caja-1', 'supermercado', encode(sha256('de-prueba'), 'hex'), true, false)
    on conflict (id) do update set clave_hash = excluded.clave_hash, activa = true;
  end if;
end $$;

-- ---------- Fuera lo que ya no sale en ningún sitio, y con ello sus fotos: la carta de antes de que hubiera productos y el historial de haber montado esto ----------
do $$ begin update negocios set menu = '[]'; exception when undefined_column then null; end $$;
delete from auditoria;
