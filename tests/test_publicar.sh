#!/bin/sh
# Prepara la base nueva y compara con la web que está publicada (rama main). Cambia de una a otra como el día de publicar.
# Con «solo» se ensaya publicando únicamente el Supermercado.
D=$(mktemp -d); git worktree add -q --detach "$D/antes" origin/main || exit 1
N="$(pwd)/web"; if [ "$1" = solo ]; then cp -r web "$D/nueva"; sh supabase/publicar/solo_super.sh "$D/nueva" || { git worktree remove --force "$D/antes"; exit 1; }; N="$D/nueva"
  # archivo por archivo: de la app del súper solo cambia la portada, que ya no pregunta qué app se quiere
  C=$(cd web && find . -type f | sort | while read -r f; do if [ ! -f "$N/$f" ]; then echo "${f#./} fuera"; elif ! cmp -s "$f" "$N/$f"; then echo "${f#./} cambia"; fi; done | grep -v '^[a-z-]*-kebab\.html fuera$' | tr '\n' ',')
  [ "$C" = "index.html cambia,kebab.html cambia,kebab.webmanifest fuera," ] && echo '  OK   solo el súper: de su app no cambia nada más que la portada' || echo "  FALLO solo el súper: ha cambiado algo más: $C"
fi
sh tests/reset_db.sh 2>/dev/null; ln -s "$D/antes/web" "$D/sitio"
export SOLO=$1 PUERTO=${PUERTO:-8788}; GUARDA=1 WEB="$D/sitio" python3 tests/mock_supabase.py >/dev/null 2>&1 & S=$!
sleep 1; node tests/test_publicar.js "$D/antes/web" "$N" "$D/sitio"; R=$?
kill $S; git worktree remove --force "$D/antes"; rm -rf "$D"; exit $R
