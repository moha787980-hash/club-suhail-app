#!/bin/sh
# ¿Se puede publicar? Se ejecuta desde la raíz antes de pasar nada a main.
R=0
grep -l 'FALTA' web/*.html && { echo 'NO: esas páginas tienen datos sin poner (titular del Kebab).'; R=1; }
grep -q '24 meses' web/condiciones-supermercado.html && ! grep -q 'caducidad_meses = 24' supabase/publicar/3_ajustes.sql && { echo 'NO: las condiciones del súper dicen 24 meses y la base no.'; R=1; }
[ $R = 0 ] && echo 'Listo para publicar.'
exit $R
