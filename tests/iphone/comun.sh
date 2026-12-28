# Lo que comparten las dos pruebas en iPhones simulados, pasa.sh (Safari) y app.sh (la app instalada). Se carga desde la raíz del repositorio: . tests/iphone/comun.sh
SALE=${SALE:-/tmp/iphone}; rm -rf "$SALE"; mkdir -p "$SALE"; MAL=
export PATH="$(brew --prefix postgresql@17)/bin:$HOME/.maestro/maestro/bin:$PATH" BD=iphone PUERTO=8899 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
Q="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -At"; caja(){ $Q -d $BD -c "begin; set local request.jwt.claim.role='service_role'; select $1; commit"; }
dura(){ perl -e 'alarm shift; exec @ARGV' "$@"; }   # el Mac no trae «timeout»
tarjeta(){ $Q -d $BD -c "select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='$1' and c.club='$2'"; }

servidor(){ echo "::group::Servidor de pruebas"
  initdb -D "$SALE/pg" -U postgres --auth=trust -E UTF8 --locale=en_US.UTF-8 >/dev/null && pg_ctl -D "$SALE/pg" -o "-p 5499 -k /tmp" -l "$SALE/pg.log" -w start >/dev/null || { cat "$SALE/pg.log"; exit 1; }
  sh tests/reset_db.sh && $Q -d $BD -f tests/demo.sql >/dev/null && $Q -d $BD -f tests/iphone/lunes.sql || exit 1
  python3 tests/iphone/servidor.py >"$SALE/servidor.log" 2>&1 & SRV=$!; sleep 2; curl -s -o /dev/null -w "servidor %{http_code}\n" http://localhost:$PUERTO/index.html; echo "::endgroup::"; }

iphone(){ echo "::group::iPhone"   # iphone "iPhone 17" 26.5 → deja en U el móvil, ya encendido y en español
  xcrun simctl list runtimes | grep -i ios; U=$(xcrun simctl create prueba "$1" "com.apple.CoreSimulator.SimRuntime.iOS-${2//./-}") || exit 1; echo "$1 con iOS $2: $U"
  xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1
  xcrun simctl spawn "$U" defaults write -g AppleLanguages -array es-ES; xcrun simctl spawn "$U" defaults write -g AppleLocale -string es_ES
  xcrun simctl spawn "$U" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true   # sin el cartel que enseña a escribir deslizando
  xcrun simctl shutdown "$U"; xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1
  xcrun simctl status_bar "$U" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularMode active --cellularBars 4; echo "::endgroup::"; }

pasa(){ echo "::group::$1"; dura ${2:-420} maestro test -e BASE="http://localhost:$PUERTO" --test-output-dir "$SALE/$1" "tests/iphone/$1.yaml" 2>&1 | grep -v "^$" | tail -90; R=${PIPESTATUS[0]}; mkdir -p "$SALE/$1"; [ $R = 0 ] || { MAL="$MAL $1"; xcrun simctl io "$U" screenshot "$SALE/$1/$1-donde-se-paro.png" >/dev/null 2>&1; }; echo "::endgroup::"; echo "RECORRIDO $1: $([ $R = 0 ] && echo bien || echo "MAL ($R)")"; }

pon(){ echo "FOTO $1|INICIO"; base64 -i "$2" | fold -w 1000 | sed "s/^/FOTO $1|/"; echo "FOTO $1|FIN"; }
acaba(){   # lo que ha contado el espía y las fotos, por el registro: así se ven sin bajar nada
  echo "::group::Lo que cuenta la página"; grep -E "^(IPHONE|RESPUESTA)" "$SALE/servidor.log" | awk '!v[$0]++' | cut -c1-600 | head -400; echo "::endgroup::"
  echo "ERRORES DE LA PÁGINA: $(grep -cE '^IPHONE.* (ERROR|MAL) ' "$SALE/servidor.log")"; grep -E '^IPHONE.* (ERROR|MAL) ' "$SALE/servidor.log" | sort | uniq -c | cut -c1-500 | head -40
  echo "::group::Fotos"
  find "$HOME/Library/Developer/CoreSimulator/Devices/$U/data/Media/DCIM" -type f \( -iname '*.png' -o -iname '*.jp*g' -o -iname '*.heic' \) 2>/dev/null | sort | while read -r f; do echo "GUARDADA $(basename "$f") $(sips -g pixelWidth -g pixelHeight "$f" | tail -2 | tr -d '\n') $(stat -f %z "$f")"; pon "guardada-$(basename "$f")" "$f"; done
  # las que empiezan por «ficha-» son para la App Store: enteras; las demás, pequeñas
  find "$SALE" -name '*.png' -size +2k | sort | while read -r f; do n=$(basename "$f" .png); case $n in ficha-*) sips -s format jpeg -s formatOptions 88 "$f" --out "$SALE/x.jpg";; *) sips -Z 1300 -s format jpeg -s formatOptions 60 "$f" --out "$SALE/x.jpg";; esac >/dev/null 2>&1 && pon "$n.jpg" "$SALE/x.jpg"; done
  echo "::endgroup::"; [ -z "$MAL" ] && echo "TODO BIEN" || { echo "HAN FALLADO:$MAL"; exit 1; }; }
