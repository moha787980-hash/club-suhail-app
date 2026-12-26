#!/bin/sh
# ¿Y si desaparece el servidor entero? Se monta uno vacío con INSTALAR_TODO.sql y se le mete la copia que se llevó la caja.
# Mide cuánto tarda y comprueba que todo queda igual. Uso: sh tests/test_servidor_nuevo.sh [socios] [compras]
SOC=${1:-500}; COM=${2:-5000}; T=$(mktemp -d); P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
sh supabase/instalar_todo.sh mira || exit 1
sh tests/reset_db.sh 2>/dev/null || exit 1
$P -d club >/dev/null <<S || exit 1
select set_config('request.jwt.claim.role','service_role',false);
insert into tarjetas(codigo,serie) select lpad((9620000100000+g)::text,13,'0'),'supermercado' from generate_series(1,$SOC) g;
insert into auth.users select gen_random_uuid(), null from generate_series(1,$SOC);
insert into clientes(nombre,telefono,club,acepta_datos,puntos,ultima_compra) select 'Socio '||g,'6'||lpad(g::text,8,'0'),'supermercado',true,g%90,now() from generate_series(1,$SOC) g;
update tarjetas t set cliente_id=c.id, estado='activa', asignada=now() from clientes c where t.codigo=lpad((9620000100000+substr(c.telefono,2)::int)::text,13,'0');
insert into accesos(user_id,cliente_id) select u.id,c.id from (select id,row_number() over () n from auth.users) u join (select id,row_number() over () n from clientes) c using(n);
insert into movimientos(cliente_id,negocio,tipo,puntos,importe_cent,ticket,fecha) select c.id,'supermercado','compra',5,2500,'P'||g,now()-make_interval(mins=>g) from generate_series(1,$COM) g join (select id,row_number() over () n from clientes) c on c.n=1+g%$SOC;
insert into tickets(movimiento_id,cliente_id,articulos,detalle) select m.id,m.cliente_id,12,jsonb_build_object('n','001-'||m.id,'total',2500,'pago','tarjeta','l',(select jsonb_agg(jsonb_build_object('n','Producto del súper número '||(m.id*k%997),'q',1,'p',200+k,'i',200+k)) from generate_series(1,12) k)) from movimientos m;
insert into staff(user_id,nombre,rol) values (gen_random_uuid(),'Encargado de antes','admin');
insert into ofertas(negocio,caja_ref,titulo,precio_ahora,foto_url,foto_hash) values ('supermercado','prueba:foto','Arroz','5 €','https://viejo.supabase.co/storage/v1/object/public/fotos/caja/abc.jpg','abc');
S
HUELLA="select md5(concat((select string_agg(t::text,'|' order by codigo) from tarjetas t),(select string_agg((to_jsonb(c)-'cambio')::text,'|' order by id) from clientes c),(select string_agg(m::text,'|' order by id) from movimientos m),(select string_agg(o::text,'|' order by id) from ofertas o),(select string_agg(x::text,'|' order by movimiento_id) from (select * from tickets order by movimiento_id desc limit 6000) x),(select string_agg(a::text,'|' order by user_id) from accesos a),(select string_agg(r::text,'|' order by negocio) from reglas r),(select string_agg(r::text,'|' order by id) from recompensas r),(select string_agg(r::text,'|' order by id) from negocios r)))"
s() { date +%s.%N; }; dif() { echo "$2 $1" | awk '{printf "%.1f",$1-$2}'; }
A=$(s); $P -d club -At -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select caja_copia()" | tail -n +2 > "$T/copia.json"; B=$(s)
echo "  La caja se lleva la copia: $(du -h "$T/copia.json" | cut -f1) en $(dif $A $B) s"
$P -d club -c "update ofertas set foto_url=null,foto_hash=null where caja_ref='prueba:foto'"   # las fotos subidas no van en la copia: las vuelve a mandar la caja
UNA=$($P -d club -At -c "$HUELLA")
$P -c "drop database if exists club_nuevo" -c "create database club_nuevo" && $P -d club_nuevo -f tests/shim.sql || exit 1
A=$(s); $P -d club_nuevo -f supabase/INSTALAR_TODO.sql >/dev/null 2>&1 || { echo '  FALLO no se monta el servidor vacío'; exit 1; }; B=$(s)
# como se hace de verdad: el encargado, con su usuario nuevo, la trae y la recupera desde Gestión
YO="select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000aa',false), set_config('request.jwt.claim.role','authenticated',false);"
$P -d club_nuevo -c "insert into staff(user_id,nombre,rol) values ('00000000-0000-4000-8000-0000000000aa','Encargado','admin')"
printf "$YO set role authenticated; select admin_recuperar(admin_meter_copia(\$copia\$" > "$T/m.sql"; tr -d '\n' < "$T/copia.json" >> "$T/m.sql"; printf "\$copia\$::jsonb), true);" >> "$T/m.sql"
R=$($P -d club_nuevo -At -f "$T/m.sql"); C=$(s); DOS=$($P -d club_nuevo -At -c "$HUELLA")
echo "  Servidor vacío montado en $(dif $A $B) s; copia recuperada en $(dif $B $C) s"
[ "$UNA" = "$DOS" ] && echo "  OK   el servidor nuevo queda igual que el de antes: $SOC socios, $COM compras y sus tickets" || { echo "  FALLO no queda igual"; echo "$R"; rm -rf "$T"; exit 1; }
$P -d club_nuevo -At -c "$YO" -c "set role authenticated" -c "select 'dentro '||jsonb_array_length(admin_copias())" 2>&1 | grep -q '^dentro' && echo "  OK   el encargado sigue dentro de Gestión" || { echo "  FALLO el encargado se queda fuera"; exit 1; }
F=$($P -d club_nuevo -At -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select caja_ofertas('[{\"ref\":\"prueba:foto\",\"titulo\":\"Arroz\",\"precio_ahora\":\"5 €\",\"foto\":\"abc\"}]')->'manda_foto'" | tail -1)
[ "$F" = '["prueba:foto"]' ] && echo "  OK   la caja vuelve a mandar las fotos que faltan" || { echo "  FALLO con las fotos: $F"; exit 1; }
N=$($P -d club_nuevo -At -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select caja_compra('9620000100007',5000,'NUEVA',0)->>'ok', (select max(id) from movimientos)" | tail -1)
echo "$N" | grep -q "|" && $P -d club_nuevo -At -c "select count(*) from movimientos where ticket='NUEVA'" | grep -q '^1$' && echo "  OK   y se puede cobrar en él" || { echo "  FALLO al cobrar: $N"; exit 1; }
rm -rf "$T"; $P -c "drop database club_nuevo"
