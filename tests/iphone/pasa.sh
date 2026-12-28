#!/bin/bash
# Solo en un Mac con Xcode (lo lanza .github/workflows/iphone.yml): pone en marcha el servidor de pruebas, abre un iPhone simulado en español y recorre las apps en el Safari de Apple, como un cliente.
# Uso: bash tests/iphone/pasa.sh "iPhone 17" 26.5      Las capturas salen al final en el registro, en líneas «FOTO nombre|…» (base64): así se ven sin bajar nada
set -u; MOVIL=$1 IOS=$2; cd "$(dirname "$0")/../.."; SALE=${SALE:-/tmp/iphone}; rm -rf "$SALE"; mkdir -p "$SALE"; MAL=
export PATH="$(brew --prefix postgresql@17)/bin:$HOME/.maestro/maestro/bin:$PATH" BD=iphone PUERTO=8899 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
Q="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -At"; caja(){ $Q -d $BD -c "begin; set local request.jwt.claim.role='service_role'; select $1; commit"; }
dura(){ perl -e 'alarm shift; exec @ARGV' "$@"; }   # el Mac no trae «timeout»

echo "::group::Servidor de pruebas"
initdb -D "$SALE/pg" -U postgres --auth=trust -E UTF8 --locale=en_US.UTF-8 >/dev/null && pg_ctl -D "$SALE/pg" -o "-p 5499 -k /tmp" -l "$SALE/pg.log" -w start >/dev/null || { cat "$SALE/pg.log"; exit 1; }
sh tests/reset_db.sh && $Q -d $BD -f tests/demo.sql >/dev/null && $Q -d $BD <<'SQL' || exit 1
-- como el lunes: el Kebab con su kiosco y con números cargados para el móvil, y el súper con su regla de verdad (50 € = 1 €)
update negocios set pedidos='kiosco', suma_puntos=false, tarjeta_movil=true where id='kebab';
update reglas set puntos_bienvenida=0, centimos_por_tramo=500, puntos_por_tramo=1, valor_punto_centimos=10, minimo_compra_cent=0, fechas_dobles='{}' where negocio='supermercado';
insert into tarjetas(codigo,serie,movil) select c || cifra_control(c), 'kebab', true from (select '963' || lpad(n::text, 9, '0') c from generate_series(700000000, 700000059) n) x;
insert into auth.users values (gen_random_uuid(),'encargado@x.es'); insert into staff(user_id,nombre,rol,negocio) select id,'Encargado','admin',null from auth.users where email='encargado@x.es';
SQL
python3 tests/iphone/servidor.py >"$SALE/servidor.log" 2>&1 & SRV=$!; sleep 2; curl -s -o /dev/null -w "servidor %{http_code}\n" http://localhost:$PUERTO/index.html; echo "::endgroup::"

echo "::group::iPhone"
xcrun simctl list runtimes | grep -i ios; U=$(xcrun simctl create prueba "$MOVIL" "com.apple.CoreSimulator.SimRuntime.iOS-${IOS//./-}") || exit 1; echo "$MOVIL con iOS $IOS: $U"
xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1
xcrun simctl spawn "$U" defaults write -g AppleLanguages -array es-ES; xcrun simctl spawn "$U" defaults write -g AppleLocale -string es_ES
xcrun simctl spawn "$U" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true   # sin el cartel que enseña a escribir deslizando
xcrun simctl shutdown "$U"; xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1; echo "::endgroup::"

pasa(){ echo "::group::$1"; dura ${2:-420} maestro test -e BASE="http://localhost:$PUERTO" --test-output-dir "$SALE/$1" "tests/iphone/$1.yaml" 2>&1 | grep -v "^$" | tail -90; R=${PIPESTATUS[0]}; mkdir -p "$SALE/$1"; [ $R = 0 ] || { MAL="$MAL $1"; xcrun simctl io "$U" screenshot "$SALE/$1/$1-donde-se-paro.png" >/dev/null 2>&1; }; echo "::endgroup::"; echo "RECORRIDO $1: $([ $R = 0 ] && echo bien || echo "MAL ($R)")"; }
pasa super-alta 480
C=$($Q -d $BD -c "select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='600111222' and c.club='supermercado'"); echo "TARJETA súper $C"
[ -n "$C" ] || C=$(caja "caja_alta('','Carmen','','600111222',true,true,'supermercado')->>'codigo'")
caja "caja_compra('$C',5000,'IP-1')" | cut -c1-200; caja "caja_ticket('IP-1','{\"n\":\"001-004793\",\"codigo\":\"9800000047934\",\"l\":[{\"n\":\"Leche entera 1 L\",\"q\":6,\"p\":95,\"i\":570},{\"n\":\"Ternera de primera\",\"q\":0.634,\"kg\":true,\"p\":1190,\"i\":754},{\"n\":\"Perfume Yara 100 ml\",\"q\":1,\"p\":3676,\"i\":3676}],\"total\":5000,\"pago\":\"efectivo\",\"entrega\":10000,\"cambio\":5000,\"iva\":[{\"t\":4,\"b\":548,\"c\":22},{\"t\":21,\"b\":3661,\"c\":769}]}')" >/dev/null
pasa super-socio 300
pasa kebab 480; echo "TARJETA kebab $($Q -d $BD -c "select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='600333444' and c.club='kebab'")"
pasa gestion 300
pasa real 300
kill $SRV; sleep 1; pasa super-sin-internet 200

echo "::group::Lo que cuenta Safari"; grep -E "^(IPHONE|RESPUESTA)" "$SALE/servidor.log" | awk '!v[$0]++' | cut -c1-600 | head -400; echo "::endgroup::"
echo "ERRORES DE LA PÁGINA: $(grep -cE '^IPHONE.* (ERROR|MAL) ' "$SALE/servidor.log")"; grep -E '^IPHONE.* (ERROR|MAL) ' "$SALE/servidor.log" | sort | uniq -c | cut -c1-500 | head -40
echo "::group::Fotos"
pon(){ echo "FOTO $1|INICIO"; base64 -i "$2" | fold -w 1000 | sed "s/^/FOTO $1|/"; echo "FOTO $1|FIN"; }
find "$HOME/Library/Developer/CoreSimulator/Devices/$U/data/Media/DCIM" -type f \( -iname '*.png' -o -iname '*.jp*g' -o -iname '*.heic' \) 2>/dev/null | sort | while read -r f; do echo "GUARDADA $(basename "$f") $(sips -g pixelWidth -g pixelHeight "$f" | tail -2 | tr -d '\n') $(stat -f %z "$f")"; pon "guardada-$(basename "$f")" "$f"; done
find "$SALE" -name '*.png' -size +2k | sort | while read -r f; do n=$(basename "$f" .png); sips -Z 1300 -s format jpeg -s formatOptions 60 "$f" --out "$SALE/x.jpg" >/dev/null 2>&1 && pon "$n.jpg" "$SALE/x.jpg"; done
echo "::endgroup::"
[ -z "$MAL" ] && echo "TODO BIEN" || { echo "HAN FALLADO:$MAL"; exit 1; }
