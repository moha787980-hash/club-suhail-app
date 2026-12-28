#!/bin/bash
# Solo en un Mac con Xcode (lo lanza .github/workflows/iphone.yml): pone en marcha el servidor de pruebas, abre un iPhone simulado en español y recorre las apps en el Safari de Apple, como un cliente.
# Uso: bash tests/iphone/pasa.sh "iPhone 17" 26.5      Las capturas salen por el registro, en líneas «FOTO nombre|…» (base64), al acabar cada recorrido; y al final, una línea por recorrido con «BIEN» o «MAL: dónde»
set -u; cd "$(dirname "$0")/../.."; TOPE=${TOPE:-3000} TITULO="Safari en $1 con iOS $2"; . tests/iphone/comun.sh; sintaxis; servidor; iphone "$1" "$2"
pasa calienta 720
antes; pasa super-alta 600; C=$(tarjeta $TEL supermercado); echo "TARJETA súper $C"; guardada super "$C"
# si el recorrido no llegó a crear la cuenta, la crea la caja: los demás entran con el teléfono y las 4 últimas cifras, y se prueban igual
[ -n "$C" ] || { C=$(caja "caja_alta('','Carmen','','$TEL',true,true,'supermercado')->>'tarjeta'"); apunta "la cuenta de Carmen" "OJO: super-alta no la creó. La ha hecho la caja ($C) para poder seguir"; }
CUATRO=${C: -4}; . tests/iphone/compra.sh
pasa super-socio 420
antes; pasa kebab 480; K=$(tarjeta 600333444 kebab); echo "TARJETA kebab $K"; guardada kebab "$K"
pasa kebab-pedido 480
pasa gestion 360
pasa real 300
kill $SRV; sleep 1; pasa super-sin-internet 240 super-socio
acaba
