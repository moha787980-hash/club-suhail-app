#!/bin/sh
# Copia, migración, comprobación y marcha atrás. Después, las pruebas de la versión publicada (main) tienen que pasar enteras.
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -d club"; Q=supabase/publicar; T=$(mktemp -d)
sed 's/ && \$P -d club -f \$M\/006_club_puntos.sql//' tests/reset_db.sh > "$T/r.sh"; sh "$T/r.sh" 2>/dev/null || exit 1
$P -f $Q/1_copia.sql && $P -c "update reglas set centimos_por_tramo=1000 where negocio='supermercado'" && $P -f supabase/migrations/006_club_puntos.sql 2>/dev/null && $P -f $Q/2_comprobar.sql || exit 1
$P -f $Q/1_copia.sql >/dev/null 2>&1 && { echo "  FALLO la copia se puede pisar"; exit 1; } || echo "  OK   la copia no se puede pisar"
$P -f $Q/9_vuelta_atras.sql || exit 1
$P -c "update reglas set centimos_por_tramo=500 where negocio='supermercado'"
git show origin/main:tests/test_db.py > "$T/antes.py"; python3 "$T/antes.py" | grep -E "FALLO|correctas"
