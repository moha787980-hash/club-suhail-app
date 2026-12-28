#!/bin/sh
# Cambia la web que está publicada (rama main) por esta, como el día de publicar, y después vuelve atrás.
# Con «solo» se ensaya publicando únicamente el Supermercado.
D=$(mktemp -d); git worktree add -q --detach "$D/antes" "${ANTES:-origin/main}" || exit 1
# la de antes, tal como la publica web.yml
[ -f "$D/antes/SOLO_SUPER" ] && { (cd "$D/antes" && sh supabase/publicar/solo_super.sh web) || { git worktree remove --force "$D/antes"; exit 1; }; }
cp -r web "$D/nueva"; N="$D/nueva"; if [ "$1" = solo ]; then sh supabase/publicar/solo_super.sh "$N" || { git worktree remove --force "$D/antes"; exit 1; }
  # archivo por archivo: de la app del súper solo cambia la portada, que ya no lleva a la del Kebab
  C=$(cd web && find . -type f | sort | while read -r f; do if [ ! -f "$N/$f" ]; then echo "${f#./} fuera"; elif ! cmp -s "$f" "$N/$f"; then echo "${f#./} cambia"; fi; done | grep -v '^[a-z-]*-kebab\.html fuera$' | tr '\n' ',')
  [ "$C" = "index.html cambia,kebab.html cambia," ] && echo '  OK   solo el súper: de su app no cambia nada más que la portada, y del Kebab queda la carta' || echo "  FALLO solo el súper: ha cambiado algo más: $C"
fi
# una marca en cada una, para saber cuál está viendo cada móvil
for x in antes/web nueva; do sed -i "s|</title>|</title><meta name=\"prueba\" content=\"${x%/web}\">|" "$D/$x/index.html" "$D/$x/kebab.html"; done
sh tests/reset_db.sh 2>/dev/null; ln -s "$D/antes/web" "$D/sitio"
export SOLO=$1 PUERTO=${PUERTO:-8788}; GUARDA=1 WEB="$D/sitio" python3 tests/mock_supabase.py >/dev/null 2>&1 & S=$!
sleep 1; node tests/test_publicar.js "$D/antes/web" "$N" "$D/sitio"; R=$?
kill $S; git worktree remove --force "$D/antes"; rm -rf "$D"; exit $R
