#!/bin/sh
# La migración 006 sobre una base que ya tiene clientes: nadie pierde ni gana puntos, y sus tarjetas y premios pedidos siguen igual.
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"; M=supabase/migrations; D="$P -d club_migra -At"
$P -c "drop database if exists club_migra" -c "create database club_migra" && $P -d club_migra -f tests/shim.sql || exit 1
for f in 001_club_suhail 002_fotos_mensajes 003_avisos_push 004_carta_sin_cuenta; do $P -d club_migra -f $M/$f.sql || exit 1; done
$P -d club_migra -f supabase/seed.sql && $P -d club_migra -f $M/005_carta_kebab.sql || exit 1
$D >/dev/null <<'S' || exit 1
select set_config('request.jwt.claim.role','service_role',false);
insert into tarjetas(codigo,serie) select lpad((9620000000000+g)::text,13,'0'),'supermercado' from generate_series(9001,9030) g on conflict do nothing;
select caja_alta(codigo,'Cliente '||codigo,'','6'||right(codigo,8),true,true) from tarjetas where codigo between '9620000009001' and '9620000009020';
select caja_compra(codigo,(random()*30000)::int,'T'||codigo||g) from tarjetas, generate_series(1,4) g where codigo between '9620000009001' and '9620000009020';
insert into canjes(codigo,cliente_id,recompensa_id,puntos) select 'ABCDEF', cliente_id, (select min(id) from recompensas), 5 from tarjetas where codigo='9620000009001';
S
foto() { $D -c "select md5(string_agg(t,'|' order by t)) from (select concat_ws(',',c.id,c.nombre,c.telefono,c.puntos,c.resto_cent,c.tipo) t from clientes c union all select concat_ws(',',codigo,serie,estado,cliente_id) from tarjetas union all select concat_ws(',',id,cliente_id,tipo,puntos,importe_cent,ticket) from movimientos union all select concat_ws(',',codigo,cliente_id,puntos,estado) from canjes) x"; }
A=$(foto); $P -d club_migra -f $M/006_club_puntos.sql || exit 1; B=$(foto)
[ "$A" = "$B" ] && echo "  OK   clientes, puntos, tarjetas, compras y premios quedan igual" || { echo "  FALLO algo ha cambiado al aplicar la 006"; exit 1; }
R=$($D <<'S'
begin;select set_config('request.jwt.claim.role','service_role',true);
select 'n='||(select puntos from clientes where telefono='600009001');
select 'v='||(caja_entregar_canje('ABCDEF')->>'ok')||(select puntos from clientes where telefono='600009001');
select 'd='||(caja_devolucion('T96200000090021',null,'DV1')->>'repetido');rollback;
S
)
N=$(echo "$R" | sed -n 's/^n=//p'); echo "$R" | grep -q "^v=true$N$" && echo "  OK   un premio pedido antes se entrega y no vuelve a quitar puntos" || { echo "  FALLO premio antiguo: $R"; exit 1; }
echo "$R" | grep -q "^d=false" && echo "  OK   se puede devolver una compra de antes" || { echo "  FALLO devolución antigua: $R"; exit 1; }
