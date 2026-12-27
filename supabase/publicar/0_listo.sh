#!/bin/sh
# ¿Se puede publicar? Desde la raíz, antes de pasar nada a main. Mira los dos caminos. web.yml lo repite y se para si algo falta.
R=0; T=$(mktemp -d); cp -r web "$T/web"
[ -f SOLO_SUPER ] && { sh supabase/publicar/solo_super.sh "$T/web" || R=1; }
(cd "$T" && grep -l 'FALTA' web/*.html) && { echo 'NO: esas páginas tienen datos sin poner. Pon los datos, o crea el archivo SOLO_SUPER para publicar solo el Supermercado.'; R=1; }
grep -q '24 meses' web/condiciones-supermercado.html && ! grep -q 'caducidad_meses = 24' supabase/publicar/3_ajustes.sql && { echo 'NO: las condiciones del súper dicen 24 meses y la base no.'; R=1; }
[ $R = 0 ] && echo 'Listo para publicar.'
rm -rf "$T"; exit $R
