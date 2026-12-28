#!/bin/sh
# Fabrica las apps para Google Play: salida/<tienda>.aab (la que se sube) y salida/<tienda>.apk (la misma, para probarla en un móvil).
# Uso: LLAVE=/ruta/suhail-subida.jks CLAVE=… VERSION=2 sh hacer.sh [supermercado|kebab]…   Cada vez que se sube hay que poner una VERSION más alta que la anterior.
# La llave y su clave las guarda el encargado: nunca en este repositorio, que es público. Si se pierde, Google deja cambiarla (Play Console, «Firma de aplicaciones»).
set -e
cd "$(dirname "$0")"; mkdir -p salida; [ $# -gt 0 ] || set -- supermercado kebab
[ -f "$LLAVE" ] && [ -n "$CLAVE" ] || { echo "Falta LLAVE (el archivo) o CLAVE"; exit 1; }
export LLAVE CLAVE; G=gradle; command -v gradle >/dev/null || G=/opt/gradle/bin/gradle
for t in "$@"; do T=$(printf %s "$t" | cut -c1 | tr a-z A-Z)$(printf %s "$t" | cut -c2-); set -- "$@" ":app:bundle${T}Release" ":app:assemble${T}Release"; done
o=; for x in "$@"; do case $x in :*) o="$o $x";; esac; done
$G --no-daemon --console=plain -q $o
for x in "$@"; do case $x in :*) ;; *) cp "app/build/outputs/bundle/${x}Release/app-$x-release.aab" "salida/$x.aab"; cp "app/build/outputs/apk/$x/release/app-$x-release.apk" "salida/$x.apk"; ls -l "salida/$x.aab" "salida/$x.apk";; esac; done
