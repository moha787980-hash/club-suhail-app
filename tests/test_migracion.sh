#!/bin/sh
# Lo nuevo sobre una base que ya tiene clientes, como la de verdad: nadie pierde ni gana puntos, y sus tarjetas y premios pedidos siguen igual.
# Y se puede pasar todo dos veces: lo que el encargado y los clientes hayan hecho entre medias se queda como está.
export BD=${BD:-club}_migra; P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -d $BD"; D="$P -At"
sh tests/reset_db.sh antes 2>/dev/null || exit 1
$D >/dev/null <<'S' || exit 1
select set_config('request.jwt.claim.role','service_role',false);
insert into tarjetas(codigo,serie) select lpad((9620000000000+g)::text,13,'0'),'supermercado' from generate_series(9001,9030) g on conflict do nothing;
select caja_alta(codigo,'Cliente '||codigo,'','6'||right(codigo,8),true,true) from tarjetas where codigo between '9620000009001' and '9620000009020';
select caja_compra(codigo,(random()*30000)::int,'T'||codigo||g) from tarjetas, generate_series(1,4) g where codigo between '9620000009001' and '9620000009020';
insert into canjes(codigo,cliente_id,recompensa_id,puntos) select 'ABCDEF', cliente_id, (select min(id) from recompensas), 5 from tarjetas where codigo='9620000009001';
S
foto() { $D -c "select md5(string_agg(t,'|' order by t)) from (select concat_ws(',',c.id,c.nombre,c.telefono,c.puntos,c.resto_cent,c.tipo) t from clientes c union all select concat_ws(',',codigo,serie,estado,cliente_id) from tarjetas union all select concat_ws(',',id,cliente_id,tipo,puntos,importe_cent,ticket) from movimientos union all select concat_ws(',',codigo,cliente_id,puntos,estado) from canjes union all select p::text from pedidos p) x"; }
pasa() { for f in 005_carta_kebab 006_club_puntos 008_caja_y_app 009_copias 011_productos_y_pedidos 012_catalogo 013_ofertas_finde; do $P -f supabase/migrations/$f.sql 2>/dev/null || { echo "  FALLO la $f no se puede pasar"; exit 1; }; done; }
A=$(foto); pasa; B=$(foto)
[ "$A" = "$B" ] && echo "  OK   clientes, puntos, tarjetas, compras y premios quedan igual" || { echo "  FALLO algo ha cambiado al aplicar lo nuevo"; exit 1; }
R=$($D <<'S'
begin;select set_config('request.jwt.claim.role','service_role',true);
select 'n='||(select puntos from clientes where telefono='600009001');
select 'v='||(caja_entregar_canje('ABCDEF')->>'ok')||(select puntos from clientes where telefono='600009001');
select 'd='||(caja_devolucion('T96200000090021',null,'DV1')->>'repetido');rollback;
S
)
N=$(echo "$R" | sed -n 's/^n=//p'); echo "$R" | grep -q "^v=true$N$" && echo "  OK   un premio pedido antes se entrega y no vuelve a quitar puntos" || { echo "  FALLO premio antiguo: $R"; exit 1; }
echo "$R" | grep -q "^d=false" && echo "  OK   se puede devolver una compra de antes" || { echo "  FALLO devolución antigua: $R"; exit 1; }
# un tiempo después: la tienda abierta, la tarjeta en el móvil con sus números, precios cambiados, un plato quitado, uno nuevo, un pedido cobrado y un cupón
$P -f tests/demo.sql >/dev/null && $D >/dev/null <<'S' || exit 1
select set_config('request.jwt.claim.role','service_role',false);
insert into tarjetas(codigo,serie,movil) select c||cifra_control(c),'kebab',true from (select '963'||lpad((g*7919)::text,9,'0') c from generate_series(1,20) g) x;
update negocios set pedidos='llegar', suma_puntos=true, tarjeta_movil=true, enlaces=enlaces||'{"tarjeta":"https://kiosco.example/alta"}', horas='{"1":["12:00-23:00"]}', direccion='Calle de prueba, 1' where id='kebab'; update reglas set centimos_por_tramo=500, caducidad_meses=24, caducidad_por_punto=true where negocio='supermercado';
update cat_productos set precio_cent=555, foto_url='img/k/otra.webp' where ref='kebab-pollo'; update cat_productos set activo=false where ref='harira'; update cat_grupos set opciones=opciones||'[{"id":"nueva","nombre":"Salsa nueva","suma":70}]' where ref='salsas'; update cat_secciones set nota='Lo que ha escrito el encargado' where ref='tacos';
insert into cat_productos(negocio,seccion,ref,nombre,foto_url,precio_cent) values ('kebab','tacos','plato-nuevo','Plato nuevo','img/k/tacos-ll.webp',700); update recompensas set activa=false; select caja_agotado('kebab','kebda');
insert into auth.users(id) values ('00000000-0000-4000-8000-0000000000bb'); select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000bb',false), set_config('request.jwt.claim.role','authenticated',false);
select app_alta('Cliente nuevo','699999999',true,true,null,'kebab'); select app_comanda('kebab','[{"ref":"kebab-pollo","n":2,"op":{"pan":["pita"]}}]',gen_random_uuid()); select set_config('request.jwt.claim.role','service_role',false); select caja_comanda((select max(id) from comandas),'cobrar');
S
todo() { $D -c "select tabla||' '||md5(string_agg(datos,'' order by parte)) from copias.foto() group by tabla order by 1" -c "select md5(string_agg(p::text,'|')) from pedidos p" -c "select md5(string_agg(coalesce(p.proacl::text,'')||p.oid::regprocedure::text,'|' order by p.oid::regprocedure::text)) from pg_proc p where p.pronamespace='public'::regnamespace"; }
$D -c "select (select count(*) from comandas where cobrado is not null)||' '||(select count(*) from tarjetas where movil and estado='activa')" | grep -q '^1 1$' || { echo "  FALLO no se ha podido pedir, o no le ha dado un número de la lista"; exit 1; }
T=$(mktemp -d); todo >"$T/a"; pasa; todo >"$T/b"; cmp -s "$T/a" "$T/b" && echo "  OK   pasarlo todo otra vez no cambia nada: ni los precios del encargado, ni de dónde sale la tarjeta, ni los pedidos, ni los permisos" || { echo "  FALLO al pasarlo dos veces cambia algo:"; diff "$T/a" "$T/b"; exit 1; }
$P -d postgres -c "drop database $BD" 2>/dev/null; exit 0
