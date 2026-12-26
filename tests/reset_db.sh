#!/bin/sh
# Crea la base de pruebas desde cero (007 y 010 no: pg_cron solo existe en Supabase)
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
M=supabase/migrations
$P -c "drop database if exists club" -c "create database club" && $P -d club -f tests/shim.sql && \
for f in 001_club_suhail 002_fotos_mensajes 003_avisos_push 004_carta_sin_cuenta; do $P -d club -f $M/$f.sql || exit 1; done && \
$P -d club -f supabase/seed.sql && $P -d club -f $M/005_carta_kebab.sql && $P -d club -f $M/006_club_puntos.sql && $P -d club -f $M/008_caja_y_app.sql && $P -d club -f $M/009_copias.sql
