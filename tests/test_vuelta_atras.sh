#!/bin/sh
# El día de publicar, solo la base, con los mismos archivos y en el mismo orden que PENDIENTE-Y-PASOS.md: copia, lo nuevo, comprobar y ajustes. Se usa un rato y se vuelve atrás:
# las pruebas de la versión de antes (9fe89ff, la que estuvo puesta hasta el 27-12-2026) tienen que pasar enteras. Se prueba con la hora de la tienda: esa versión miraba el día en la del servidor, y pasada la medianoche de aquí le faltaban las ofertas. Y otro día se publica otra vez.
export BD=${BD:-club} PGTZ=Europe/Madrid; P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -d $BD"; D="$P -At"; Q=supabase/publicar; T=$(mktemp -d)
di() { [ "$2" = "$3" ] && echo "  OK   $1" || { echo "  FALLO $1: $2"; exit 1; }; }
pasa() { for f in 005_carta_kebab 006_club_puntos 008_caja_y_app 009_copias 011_productos_y_pedidos 012_catalogo 013_ofertas_finde; do $P -f supabase/migrations/$f.sql 2>/dev/null || { echo "  FALLO la $f"; exit 1; }; done; }
mira() { $D -f $Q/2_comprobar.sql 2>/dev/null | awk -F'|' '{n++; if($2=="t")t++; else printf "%s: ",$1} END{print t" de "n}'; }   # lo que dice que no, y cuántas dicen que sí
vecina() { $D -c "select md5(concat((select string_agg(p::text,'|') from pedidos p),(select string_agg(tgname,'|') from pg_trigger where tgrelid='pedidos'::regclass),(select string_agg(p.proname||p.prosrc||array_to_string(array(select x::text from unnest(p.proacl) x where x::text !~ '^service_role' order by 1),','),'|' order by p.proname) from pg_proc p where p.proname ~ '^(web_|admin_pedido)'), (select prosrc from pg_proc where proname='tg_pedidos')))"; }
sh tests/reset_db.sh antes 2>/dev/null || exit 1; $P -c "update reglas set centimos_por_tramo=1000 where negocio='supermercado'"; V=$(vecina)
$D >/dev/null <<'S' || exit 1
select set_config('request.jwt.claim.role','service_role',false); insert into tarjetas(codigo,serie) select lpad((9620000000000+g)::text,13,'0'),'supermercado' from generate_series(9001,9003) g;
select caja_alta(codigo,'Cliente '||codigo,'','6'||right(codigo,8),true,true) from tarjetas where codigo between '9620000009001' and '9620000009003'; select caja_compra(codigo,20000,'T'||codigo) from tarjetas where codigo between '9620000009001' and '9620000009003';
S
$P -f $Q/1_copia.sql >/dev/null && pasa; di "al comprobar, todo dice que sí menos los puntos del Kebab, que se deciden aparte" "$(mira)" "puntos del Kebab encendidos (se decide aparte): 13 de 14"
$P -f $Q/1_copia.sql >/dev/null 2>&1 && { echo "  FALLO la copia se puede pisar"; exit 1; } || echo "  OK   la copia no se puede pisar"
$P -f $Q/3_ajustes.sql >/dev/null && $P -f $Q/4_ofertas.sql >/dev/null && $P -f $Q/4_ofertas.sql >/dev/null || exit 1
di "salen las cinco ofertas del encargado, y pasarlo dos veces no cambia nada" "$($D -c "select string_agg(titulo||' '||cantidad||' '||precio_ahora,' / ' order by orden) from app_ofertas() where negocio='supermercado'")" "Yerba Mate Playadito 1 kg 6,50 € / Dátiles Goul-Ih 1 kg 3,99 € / Dátil a granel 500 g 2,50 € / Caja Roja Nestlé 21 bombones 6,95 € / Asad negro 100 ml 19,99 €"
di "súper 1 punto cada 5 € y Kebab por euro" "$($D -c "select string_agg(centimos_por_tramo::text,' ' order by negocio) from reglas")" "100 500"
# cómo está el Kebab: dónde se pide, si la app da tarjetas, el enlace del kiosco para pedirla, y los números del móvil libres y dados
kebab() { $D -c "select concat_ws(' ', pedidos, case when tarjeta_movil then 'da tarjetas' else 'no da tarjetas' end, coalesce(enlaces->>'tarjeta','sin enlace'), (select count(*) from tarjetas where movil and estado='disponible'), (select count(*) from tarjetas where movil and estado='activa')) from negocios where id='kebab'"; }
di "el Kebab nace con el kiosco y sin dar tarjetas" "$(kebab)" "kiosco no da tarjetas sin enlace 0 0"
# unos días con lo nuevo: números para el móvil, un pedido, un cupón y un aviso para una sola persona, y un premio pedido
$D >/dev/null <<'S' || exit 1
insert into tarjetas(codigo,serie,movil) select c||cifra_control(c),'kebab',true from (select '963'||lpad((g*7919)::text,9,'0') c from generate_series(1,20) g) x;
update negocios set pedidos='llegar', suma_puntos=true, tarjeta_movil=true, enlaces=enlaces||'{"tarjeta":"https://kiosco.example/alta"}' where id='kebab'; insert into auth.users(id) values ('00000000-0000-4000-8000-0000000000bb');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-0000000000bb',false), set_config('request.jwt.claim.role','authenticated',false); select app_alta('Zulema','699999999',true,true,null,'kebab');
select app_comanda('kebab','[{"ref":"kebab-pollo","n":2,"op":{"pan":["pita"]}}]',gen_random_uuid(),null,'timbre roto'); select set_config('request.jwt.claim.role','service_role',false); select caja_comanda((select max(id) from comandas),'cobrar');
insert into ofertas(negocio,titulo,cupon,segmento,cliente_id) select 'kebab','Solo para una','t','cliente',id from clientes where telefono='699999999'; insert into mensajes(titulo,texto,negocio,cliente_id) select 'Tienes 10 puntos','x','kebab',id from clientes where telefono='699999999';
S
antes() { $D -c "select md5(concat((select string_agg(c::text,'|' order by id) from clientes c),(select string_agg(m::text,'|' order by id) from movimientos m),(select string_agg(t::text,'|' order by codigo) from tarjetas t),(select string_agg(k::text,'|' order by id) from comandas k),(select string_agg(k::text,'|' order by movimiento_id) from tickets k)))"; }
H=$(antes); $P -f $Q/9_vuelta_atras.sql >/dev/null || { echo "  FALLO la vuelta atrás no se puede hacer"; exit 1; }; di "vuelta atrás: no se pierde ningún cliente, compra, ticket ni pedido" "$(antes)" "$H"
di "el Kebab vuelve al kiosco: la app de antes no recibe pedidos, no da tarjetas y no saca un botón que no sabe nombrar. Los números se quedan" "$(kebab)" "kiosco no da tarjetas sin enlace 19 1"
di "quedan las funciones de antes y ninguna más, salvo las tres que borran los datos de quien se da de baja" "$($D -c "select string_agg(f,' ' order by f) from (select p.oid::regprocedure::text f from pg_proc p where p.pronamespace='public'::regnamespace and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') except (select firma from copia_club.funciones union select firma from copia_club.vecina)) x")" "dar_de_baja(uuid) trg_baja_comandas() trg_baja_tickets()"
di "lo que era para una sola persona no lo ven las demás, y salen las mismas cinco ofertas" "$($D -c "select (select count(*) from app_ofertas() where negocio='supermercado')||' '||(select count(*) from app_ofertas() where segmento='cliente')||' '||(select count(*) from mensajes where cliente_id is not null)")" "5 0 0"
di "las copias se siguen haciendo, y se pueden recuperar" "$($D -c "select copias.hacer()>0" -c "delete from comandas" -c "select set_config('request.jwt.claim.role','service_role',false)" -c "select (copias.recuperar()->'vuelve'->>'comandas')" | tail -1)" "1"
$D -c "update clientes set baja=now(), nombre='(baja)', telefono=null where telefono='699999999'"; di "si se da de baja ahora, tampoco queda su nombre en los pedidos" "$($D -c "select count(*) from comandas where nombre is not null or nota is not null")" "0"
$P -c "update recompensas set activa=true"
git show 9fe89ff:tests/test_db.py > "$T/antes.py"; # dos cosas son distintas aquí: lo nuevo cierra push_subs del todo (antes, 0 filas; ahora, sin permiso) y ya había tres socios
sed -i "s/\['socios'\] == 1)/['socios'] == 4)/; s/q(X, \"select count(\*) from push_subs\") == 0/'permission denied' in (err(X, 'select count(*) from push_subs') or '')/; s/dbname=club\"/dbname=$BD\"/" "$T/antes.py"; R=$(python3 "$T/antes.py"); echo "$R" | grep FALLO; di "las $(echo "$R" | grep -c '^  OK') pruebas de la versión publicada pasan" "$(echo "$R" | tail -1 | sed 's/.*, //')" "0 fallos"
$P -f $Q/8_borrar_copia.sql 2>/dev/null && $P -f $Q/1_copia.sql >/dev/null && pasa && di "otro día se publica otra vez, y todo dice que sí" "$(mira)" "14 de 14" && $P -f $Q/3_ajustes.sql >/dev/null && $P -f $Q/4_ofertas.sql >/dev/null
di "con el Kebab en el kiosco y sin dar tarjetas, hasta que se vuelva a elegir en Gestión" "$(kebab)" "kiosco no da tarjetas sin enlace 19 1"
di "con las mismas cinco ofertas" "$($D -c "select count(*) from app_ofertas() where negocio='supermercado'")" 5
$P -c "update negocios set pedidos='no', tarjeta_movil=true where id='kebab'" && $P -f $Q/9_vuelta_atras.sql >/dev/null || exit 1; di "si se vuelve atrás con los pedidos quitados del todo, también queda en el kiosco" "$(kebab)" "kiosco no da tarjetas sin enlace 19 1"
di "y la web de la carnicería no se ha enterado de nada" "$(vecina)" "$V"; rm -rf "$T"
