#!/bin/sh
# Junta en INSTALAR_TODO.sql lo que hace falta para montar la base desde cero. Se ejecuta al cambiar o añadir una migración.
# No lleva la 007 ni la 010: usan pg_cron y van aparte. Con «mira» solo dice si está al día.
cd "$(dirname "$0")" || exit 1; T=$(mktemp)
cat migrations/001_club_suhail.sql migrations/002_fotos_mensajes.sql migrations/003_avisos_push.sql migrations/004_carta_sin_cuenta.sql seed.sql migrations/005_carta_kebab.sql > "$T"
for f in 006_club_puntos 008_caja_y_app 009_copias 011_productos_y_pedidos 012_catalogo 013_ofertas_finde; do printf '\n-- ===== supabase/migrations/%s.sql =====\n' $f >> "$T"; cat migrations/$f.sql >> "$T"; done
if [ "$1" = mira ]; then cmp -s "$T" INSTALAR_TODO.sql && echo 'INSTALAR_TODO.sql está al día' || { echo 'NO: falta ejecutar supabase/instalar_todo.sh'; rm -f "$T"; exit 1; }
else cp "$T" INSTALAR_TODO.sql; echo 'INSTALAR_TODO.sql hecho'; fi; rm -f "$T"
