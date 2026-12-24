#!/bin/sh
# Crea la base de pruebas desde cero
P="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists club" -c "create database club" && $P -d club -f tests/shim.sql && \
$P -d club -f supabase/migrations/001_club_suhail.sql && $P -d club -f supabase/migrations/002_fotos_mensajes.sql && $P -d club -f supabase/migrations/003_avisos_push.sql && $P -d club -f supabase/migrations/004_carta_sin_cuenta.sql && $P -d club -f supabase/seed.sql && $P -d club -f supabase/migrations/005_carta_kebab.sql
