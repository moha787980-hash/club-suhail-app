#!/bin/sh
# Crea la base de pruebas desde cero, en el mismo orden en que está la de verdad: primero lo antiguo y los datos, luego lo nuevo
cd "$(dirname "$0")/.."
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"; M=supabase/migrations
$P -c "drop database if exists club" -c "create database club" && $P -d club -f tests/shim.sql \
  -f $M/001_club_suhail.sql -f $M/002_fotos_mensajes.sql -f $M/003_avisos_push.sql -f $M/004_carta_sin_cuenta.sql \
  -f supabase/seed.sql $ANTES -f $M/005_carta_kebab.sql -f $M/006_tiendas.sql -f $M/007_dos_tiendas.sql
