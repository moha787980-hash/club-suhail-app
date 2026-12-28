#!/bin/bash
# Solo en un Mac con Xcode (lo lanza .github/workflows/iphone.yml): pone en marcha el servidor de pruebas, abre un iPhone simulado en español y recorre las apps en el Safari de Apple, como un cliente.
# Uso: bash tests/iphone/pasa.sh "iPhone 17" 26.5      Las capturas salen al final en el registro, en líneas «FOTO nombre|…» (base64): así se ven sin bajar nada
set -u; cd "$(dirname "$0")/../.."; . tests/iphone/comun.sh; servidor; iphone "$1" "$2"
pasa super-alta 480; C=$(tarjeta 600111222 supermercado); echo "TARJETA súper $C"
[ -n "$C" ] || C=$(caja "caja_alta('','Carmen','','600111222',true,true,'supermercado')->>'codigo'")
. tests/iphone/compra.sh
pasa super-socio 300
pasa kebab 480; echo "TARJETA kebab $(tarjeta 600333444 kebab)"
pasa gestion 300
pasa real 300
kill $SRV; sleep 1; pasa super-sin-internet 200
acaba
