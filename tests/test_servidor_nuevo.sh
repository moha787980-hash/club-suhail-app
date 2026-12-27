#!/bin/sh
# ¿Y si desaparece el servidor entero? Se monta uno vacío con INSTALAR_TODO.sql y se le mete la copia que se llevó la caja.
# Mide cuánto tarda y comprueba que todo queda igual. Uso: sh tests/test_servidor_nuevo.sh [socios] [compras]
SOC=${1:-500}; COM=${2:-5000}; T=$(mktemp -d); export BD=${BD:-club}; BN=${BD}_nuevo; P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
sh supabase/instalar_todo.sh mira || { echo '  FALLO INSTALAR_TODO.sql está atrasado'; exit 1; }
sh tests/reset_db.sh 2>/dev/null || exit 1
$P -d $BD >/dev/null <<S || exit 1
select set_config('request.jwt.claim.role','service_role',false);
insert into tarjetas(codigo,serie) select lpad((9620000100000+g)::text,13,'0'),'supermercado' from generate_series(1,$SOC) g;
insert into auth.users select gen_random_uuid(), null from generate_series(1,$SOC);
insert into clientes(nombre,telefono,club,acepta_datos,puntos,ultima_compra) select 'Socio '||g,'6'||lpad(g::text,8,'0'),'supermercado',true,g%90,now() from generate_series(1,$SOC) g;
update tarjetas t set cliente_id=c.id, estado='activa', asignada=now() from clientes c where t.codigo=lpad((9620000100000+substr(c.telefono,2)::int)::text,13,'0');
insert into accesos(user_id,cliente_id) select u.id,c.id from (select id,row_number() over () n from auth.users) u join (select id,row_number() over () n from clientes) c using(n);
insert into movimientos(cliente_id,negocio,tipo,puntos,importe_cent,ticket,fecha) select c.id,'supermercado','compra',5,2500,'P'||g,now()-make_interval(mins=>g) from generate_series(1,$COM) g join (select id,row_number() over () n from clientes) c on c.n=1+g%$SOC;
insert into tickets(movimiento_id,cliente_id,articulos,detalle) select m.id,m.cliente_id,12,jsonb_build_object('n','001-'||m.id,'total',2500,'pago','tarjeta','l',(select jsonb_agg(jsonb_build_object('n','Producto del súper número '||(m.id*k%997),'q',1,'p',200+k,'i',200+k)) from generate_series(1,12) k)) from movimientos m;
insert into staff(user_id,nombre,rol) values (gen_random_uuid(),'Encargado de antes','admin'); insert into cajas(id,negocio,clave_hash) values ('caja-1','supermercado','x');
insert into ofertas(negocio,caja_ref,titulo,precio_ahora,foto_url,foto_hash) values ('supermercado','prueba:foto','Arroz','5 €','https://viejo.supabase.co/storage/v1/object/public/fotos/caja/abc.jpg','abc');
-- y el Kebab trabajando: la carta cambiada por el encargado, pedidos, un cupón para una persona y avisos
update negocios set pedidos='llegar', suma_puntos=true, horas='{"1":["12:00-23:00"]}' where id='kebab'; update cat_productos set precio_cent=555, rebaja_cent=500, rebaja_hasta=hoy()+9 where ref='kebab-pollo'; update cat_productos set activo=false where ref='harira'; select caja_agotado('kebab','kebda','siempre');
insert into clientes(nombre,telefono,club,puntos) select 'Cliente '||g,'7'||lpad(g::text,8,'0'),'kebab',50 from generate_series(1,40) g;
insert into push_subs(endpoint,cliente_id,p256dh,auth) select 'https://fcm.googleapis.com/'||id,id,'a','b' from clientes where club='kebab'; insert into mensajes(titulo,texto,negocio,cliente_id) select 'Hola','x','kebab',id from clientes where club='kebab';
insert into ofertas(negocio,titulo,cupon,dto_tipo,dto_valor,segmento,cliente_id) select 'kebab','Solo para ti',true,'importe',100,'cliente',id from clientes where telefono='700000001'; insert into canjes(codigo,cliente_id,oferta_id,puntos,cobrado) select 'CUPON2',cliente_id,id,0,false from ofertas where cliente_id is not null;
-- la tarjeta del Kebab en el móvil: 300 números cargados, 40 dados, uno de quien se fue y uno bloqueado a mano; y el Kebab con el kiosco, sin puntos y con su enlace
insert into staff(user_id,nombre,rol) values ('00000000-0000-4000-8000-0000000000ab','Carga','admin'); select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000ab',false), set_config('request.jwt.claim.role','authenticated',false);
select admin_importar_tarjetas(array(select '963'||lpad((g*7919)::text,9,'0')||cifra_control('963'||lpad((g*7919)::text,9,'0')) from generate_series(1,300) g),'kebab-movil'); select set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claim.role','service_role',false);
update tarjetas t set cliente_id=c.id, estado='activa', asignada=now() from (select id,row_number() over (order by telefono) n from clientes where club='kebab') c, (select codigo,row_number() over (order by codigo) n from tarjetas where movil) m where m.n=c.n and t.codigo=m.codigo;
select dar_de_baja((select id from clientes where telefono='700000040')); update tarjetas set estado='bloqueada', motivo='perdida' where codigo=(select max(codigo) from tarjetas where movil);
update negocios set pedidos='kiosco', suma_puntos=false, tarjeta_movil=true, enlaces=enlaces||'{"tarjeta":"https://kiosco.example/alta"}' where id='kebab';
insert into comandas(negocio,dia,numero,codigo,cliente_id,nombre,estado,lineas,articulos,suma_cent,total_cent,canje,nota,clave,creado) select 'kebab',hoy()-g/40,1+g%40,'P'||lpad(g::text,6,'0'),c.id,c.nombre,'entregado',
  '[{"ref":"kebab-pollo","n":1,"t":"Kebab pollo","p":500,"i":500,"sel":{"pan":["pita"]}}]',1,500,500,case when g=1 then 'CUPON2' end,'sin prisa',gen_random_uuid(),now()-make_interval(hours=>g) from generate_series(1,300) g join (select *,row_number() over (order by telefono) n from clientes where club='kebab') c on c.n=1+g%40;
S
# Una línea por tabla. No se comparan quién trabaja (el servidor nuevo tiene ya su encargado), el historial ni las marcas para que la caja y los móviles lo bajen todo otra vez
cat > "$T/huella.sql" <<'S'
select format('select %L||'' ''||count(*)||'' ''||md5(coalesce(string_agg(x,''|'' order by x),'''')) from (select (to_jsonb(z)-''cambio'')::text x from %I z%s) y', t, t,
  case t when 'tickets' then ' order by movimiento_id desc limit 6000' when 'comandas' then ' order by id desc limit 6000' else '' end) from unnest(copias.tablas()) t where t not in ('staff','auditoria','cat_versiones') \gexec
S
s() { date +%s.%N; }; dif() { echo "$2 $1" | awk '{printf "%.1f",$1-$2}'; }
A=$(s); $P -d $BD -At -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select caja_copia()" | tail -n +2 > "$T/copia.json"; B=$(s)
echo "  La caja se lleva la copia: $(du -h "$T/copia.json" | cut -f1) en $(dif $A $B) s"
$P -d $BD -c "update ofertas set foto_url=null,foto_hash=null where caja_ref='prueba:foto'"   # las fotos subidas no van en la copia: las vuelve a mandar la caja
$P -d $BD -At -f "$T/huella.sql" > "$T/una"
$P -c "drop database if exists $BN" -c "create database $BN" && $P -d $BN -f tests/shim.sql || exit 1
A=$(s); $P -d $BN -f supabase/INSTALAR_TODO.sql >/dev/null 2>&1 || { echo '  FALLO no se monta el servidor vacío'; exit 1; }; B=$(s)
# como se hace de verdad: el encargado, con su usuario nuevo, la trae y la recupera desde Gestión
YO="select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000aa',false), set_config('request.jwt.claim.role','authenticated',false);"
$P -d $BN -c "insert into staff(user_id,nombre,rol) values ('00000000-0000-4000-8000-0000000000aa','Encargado','admin')"
printf "$YO set role authenticated; select admin_recuperar(admin_meter_copia(\$copia\$" > "$T/m.sql"; tr -d '\n' < "$T/copia.json" >> "$T/m.sql"; printf "\$copia\$::json), true);" >> "$T/m.sql"
R=$($P -d $BN -At -f "$T/m.sql"); C=$(s); $P -d $BN -At -f "$T/huella.sql" > "$T/dos"
echo "  Servidor vacío montado en $(dif $A $B) s; copia recuperada en $(dif $B $C) s"
[ "$(grep -c . "$T/una")" = 19 ] && cmp -s "$T/una" "$T/dos" && echo "  OK   el servidor nuevo queda igual que el de antes, en sus 19 tablas: $SOC socios, $COM compras con sus tickets, la carta, los pedidos y los cupones" || { echo "  FALLO no queda igual:"; diff "$T/una" "$T/dos"; echo "$R"; rm -rf "$T"; exit 1; }
$P -d $BN -At -c "$YO" -c "set role authenticated" -c "select 'dentro '||jsonb_array_length(admin_copias())" 2>&1 | grep -q '^dentro' && echo "  OK   el encargado sigue dentro de Gestión" || { echo "  FALLO el encargado se queda fuera"; exit 1; }
F=$($P -d $BN -At -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select caja_ofertas('[{\"ref\":\"prueba:foto\",\"titulo\":\"Arroz\",\"precio_ahora\":\"5 €\",\"foto\":\"abc\"}]')->'manda_foto'" | tail -1)
[ "$F" = '["prueba:foto"]' ] && echo "  OK   la caja vuelve a mandar las fotos que faltan" || { echo "  FALLO con las fotos: $F"; exit 1; }
N=$($P -d $BN -At -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select caja_compra('9620000100007',5000,'NUEVA',0)->>'ok', (select max(id) from movimientos)" | tail -1)
K=$($P -d $BN -At -c "select concat_ws(' ', pedidos, tarjeta_movil, suma_puntos, enlaces->>'tarjeta', (select count(*) from tarjetas where movil and estado='disponible'), (select count(*) from tarjetas where movil and estado='activa'), (select count(*) from tarjetas where movil and estado='bloqueada')) from negocios where id='kebab'")
[ "$K" = "kiosco t f https://kiosco.example/alta 259 39 2" ] && echo "  OK   el Kebab sigue con su kiosco y sus números del móvil: libres, dados y bloqueados" || { echo "  FALLO con el Kebab: $K"; exit 1; }
K=$($P -d $BN -At -c "insert into auth.users(id) values ('00000000-0000-4000-8000-0000000000cc')" -c "select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000cc',false), set_config('request.jwt.claim.role','authenticated',false)" -c "set role authenticated" -c "select left(app_alta('Nueva','700009999',true,false,null,'kebab')->>'tarjeta',3)" | tail -1)
[ "$K" = 963 ] && echo "  OK   y allí da el siguiente número de la lista" || { echo "  FALLO al apuntarse en el Kebab: $K"; exit 1; }
echo "$N" | grep -q "|" && $P -d $BN -At -c "select count(*) from movimientos where ticket='NUEVA'" | grep -q '^1$' && echo "  OK   y se puede cobrar en él" || { echo "  FALLO al cobrar: $N"; exit 1; }
rm -rf "$T"; $P -c "drop database $BN"
