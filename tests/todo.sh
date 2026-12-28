#!/bin/sh
# Todas las pruebas, varias a la vez: cada una con su base de datos y su puerto. Al final dice cuántas van bien y enseña solo los fallos.
# Uso: sh tests/todo.sh            todas          sh tests/todo.sh kebab db caja     solo esas          J=2 sh tests/todo.sh    dos a la vez
LISTA="$(ls tests/test_*.py | sed "s/.*test_//;s/.py$//" | tr "\n" " ") vuelta_atras servidor_nuevo migracion publicar publicar_solo $(node tests/test_apps.js --lista | sed "s/rapidez//")"
if [ "$1" = --una ]; then N=$2; Q=$3; export BD=prueba_${PREFIJO}$N PUERTO=$((${PUERTO0:-8800} + N)) PYTHONDONTWRITEBYTECODE=1 NO_PROXY=127.0.0.1,localhost; F="$SALE/$Q.txt"; A=$(date +%s)
  case $Q in
    publicar_solo) sh tests/test_publicar.sh solo ;;
    vuelta_atras|servidor_nuevo|migracion|publicar) sh tests/test_$Q.sh ;;
    cartera|appstore) python3 tests/test_$Q.py ;;   # no usan la base
    *) sh tests/reset_db.sh 2>/dev/null || exit 1; if [ -f tests/test_$Q.py ]; then python3 tests/test_$Q.py; R=$?; (exit $R); else
       psql -h /tmp -p 5499 -U postgres -d $BD -q -f tests/demo.sql || exit 1
       python3 tests/mock_supabase.py >"$SALE/$Q.servidor" 2>&1 & S=$!; sleep 1; timeout ${T:-240} node tests/test_apps.js $Q; R=$?; kill $S; (exit $R); fi ;;
  esac >"$F" 2>&1; R=$?; grep -q FALLO "$F" && R=1
  printf '%-5s %-15s %3d bien  %s s\n' "$([ $R = 0 ] && echo OK || echo FALLO)" $Q "$(grep -c '^  OK' "$F")" $(($(date +%s) - A)); [ $R = 0 ] || { echo 1 >>"$SALE/mal"; grep FALLO "$F" | head -20; tail -3 "$F"; }
  psql -h /tmp -p 5499 -U postgres -q -c "drop database if exists $BD with (force)" -c "drop database if exists ${BD}_migra" 2>/dev/null; exit 0
fi
export SALE=$(mktemp -d); I=0; for Q in ${@:-$LISTA}; do I=$((I + 1)); echo "$I $Q"; done | xargs -P ${J:-4} -L 1 sh tests/todo.sh --una
[ $# = 0 ] && { export PREFIJO=r; sh tests/todo.sh --una 90 rapidez; }   # la rapidez se mide sola, con el ordenador tranquilo
[ -f "$SALE/mal" ] && { echo "HAY FALLOS. Lo que ha salido está en $SALE"; exit 1; }; echo "Todo bien. $(cat "$SALE"/*.txt | grep -c '^  OK') comprobaciones."
