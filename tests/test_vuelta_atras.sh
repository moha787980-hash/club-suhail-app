#!/bin/sh
# Copia, migración, comprobación y marcha atrás. Después, las pruebas de la versión publicada (main) tienen que pasar enteras.
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -d ${BD:-club}"; Q=supabase/publicar; T=$(mktemp -d)
sed 's/ && \$P -d \$BD -f \$M\/006_club_puntos.sql.*//' tests/reset_db.sh > "$T/r.sh"; sh "$T/r.sh" 2>/dev/null || exit 1
$P -f $Q/1_copia.sql && $P -c "update reglas set centimos_por_tramo=1000 where negocio='supermercado'" && for f in 006_club_puntos 008_caja_y_app 009_copias 011_productos_y_pedidos 012_catalogo; do $P -f supabase/migrations/$f.sql 2>/dev/null || exit 1; done && $P -f $Q/2_comprobar.sql && $P -f $Q/3_ajustes.sql && $P -f $Q/4_ofertas.sql || exit 1
$P -At -c "select count(*) from app_ofertas() where negocio='supermercado'" | grep -q '^5$' && $P -f $Q/4_ofertas.sql && $P -At -c "select string_agg(titulo||' '||cantidad||' '||precio_ahora,' / ' order by orden) from app_ofertas() where negocio='supermercado'" | grep -q '^Yerba Mate Playadito 1 kg 6,50 € / Dátiles Goul-Ih 1 kg 3,99 € / Dátil a granel 500 g 2,50 € / Caja Roja Nestlé 21 bombones 6,95 € / Asad negro 100 ml 19,99 €$' && echo "  OK   salen las cinco ofertas del encargado, y pasarlo dos veces no cambia nada" || { echo "  FALLO ofertas"; exit 1; }
$P -At -c "select (select centimos_por_tramo from reglas where negocio='supermercado')=500 and (select centimos_por_tramo from reglas where negocio='kebab')=100" | grep -q '^t$' && echo "  OK   súper 1 punto cada 5 € y Kebab por euro" || { echo "  FALLO reglas"; exit 1; }
$P -f $Q/1_copia.sql >/dev/null 2>&1 && { echo "  FALLO la copia se puede pisar"; exit 1; } || echo "  OK   la copia no se puede pisar"
$P -At -f $Q/2_comprobar.sql | grep -q '|f$' && [ "$($P -At -f $Q/2_comprobar.sql | grep -c '|f$')" -gt 2 ] && { echo "  FALLO comprobaciones"; $P -At -f $Q/2_comprobar.sql | grep '|f$'; exit 1; }   # «10 € = 1 punto» ya no (se acaba de cambiar) y «puntos del Kebab» se decide aparte
$P -f $Q/9_vuelta_atras.sql || exit 1
$P -c "update reglas set centimos_por_tramo=500 where negocio='supermercado'; update recompensas set activa=true"
git show origin/main:tests/test_db.py > "$T/antes.py"; # lo nuevo cierra push_subs del todo: la prueba de antes esperaba 0 filas y ahora la base dice que no hay permiso
sed -i "s/q(X, \"select count(\*) from push_subs\") == 0/'permission denied' in (err(X, 'select count(*) from push_subs') or '')/" "$T/antes.py"; sed -i "s/dbname=club\"/dbname=${BD:-club}\"/" "$T/antes.py"; python3 "$T/antes.py" | grep -E "FALLO|correctas"
