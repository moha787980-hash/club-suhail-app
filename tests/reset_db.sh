#!/bin/sh
# Crea la base de pruebas desde cero (007 y 010 no: pg_cron solo existe en Supabase). Con BD=otra se prueba en otra base, y así caben varias pruebas a la vez.
# Con «antes» se queda como está hoy la de verdad: hasta la 004
BD=${BD:-club}; P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"; M=supabase/migrations
$P -c "drop database if exists $BD" -c "create database $BD" || exit 1
for f in tests/shim $M/001_club_suhail $M/002_fotos_mensajes $M/003_avisos_push $M/004_carta_sin_cuenta tests/carniceria supabase/seed; do $P -d $BD -f $f.sql || exit 1; done
[ "$1" = antes ] && exit 0
for f in 005_carta_kebab 006_club_puntos 008_caja_y_app 009_copias 011_productos_y_pedidos 012_catalogo 013_ofertas_finde; do $P -d $BD -f $M/$f.sql || exit 1; done
