#!/bin/bash
# Enciende un Android de verdad (emulado) con su Chrome, pone en marcha el servidor de pruebas y recorre las dos apps como un cliente. Lo lanza .github/workflows/android.yml
# Uso, en un Linux con KVM y el SDK de Android:  bash tests/android/instala.sh 36 google_apis_playstore && bash tests/android/pasa.sh «nombre» 36 google_apis_playstore 1080 2400 420 4096 [partes]
# Las partes, si no se quieren todas, separadas por comas: están al final de recorre.py
# Las capturas salen por el registro en líneas «FOTO nombre|…» (base64), y al final una línea por cada cosa que va mal
set -u; cd "$(dirname "$0")/../.."; NOMBRE=$1 API=$2 IMG=$3 AN=$4 AL=$5 DE=$6 RAM=$7 PARTES=${8:-}
export SALE=${SALE:-/tmp/android} BD=android PUERTO=8899 PUERTO2=8898 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ANDROID_AVD_HOME=$HOME/.android/avd ANDROID_HOME=${ANDROID_HOME:-/usr/local/lib/android/sdk}
export PATH="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1):$ANDROID_HOME/platform-tools:$PATH"; mkdir -p "$SALE" "$ANDROID_AVD_HOME"; : >"$SALE/servidor.log"

echo "::group::Encender el móvil"; echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" -s create avd -f -n movil -k "system-images;android-$API;$IMG;x86_64" >/dev/null || exit 1
C=$ANDROID_AVD_HOME/movil.avd/config.ini; pon(){ sed -i "/^$1 *=/d" "$C"; echo "$1=$2" >>"$C"; }
pon hw.lcd.width $AN; pon hw.lcd.height $AL; pon hw.lcd.density $DE; pon hw.keyboard no; pon hw.mainKeys no; pon hw.ramSize $RAM; pon disk.dataPartition.size 6G; pon hw.gpu.enabled yes; pon hw.gpu.mode swiftshader_indirect; pon hw.camera.back none; pon hw.camera.front none; pon fastboot.forceColdBoot yes; pon skin.name ${AN}x$AL; pon skin.path _no_skin; pon showDeviceFrame no
MAS=; [ "$API" = 36 ] && MAS="-feature -Vulkan" # con el Android 16 el emulador se cae solo a los pocos minutos («Segmentation fault» suyo, pintando con Vulkan): se enciende sin eso
enciende(){ nohup "$ANDROID_HOME/emulator/emulator" -avd movil -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu $1 $MAS -timezone Europe/Madrid >"$SALE/emulador.log" 2>&1 & EMU=$!; sleep 8; kill -0 $EMU 2>/dev/null; }
apaga(){ kill -9 $EMU 2>/dev/null; sleep 4; rm -f "$ANDROID_AVD_HOME"/movil.avd/*.lock; adb kill-server; }
enciende swiftshader_indirect || { tail -5 "$SALE/emulador.log"; enciende auto || { cat "$SALE/emulador.log"; exit 1; }; }
trap 'kill $EMU ${SRV:-} ${SR2:-} 2>/dev/null' EXIT

# mientras se enciende, la base y el servidor, con los datos como estarán cuando se publique el Kebab
Q="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -At"; initdb -D "$SALE/pg" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null && pg_ctl -D "$SALE/pg" -o "-p 5499 -k /tmp" -l "$SALE/pg.log" -w start >/dev/null || { cat "$SALE/pg.log"; exit 1; }
sh tests/reset_db.sh && for f in tests/demo supabase/publicar/4_ofertas tests/android/lunes; do $Q -d $BD -f $f.sql >/dev/null || exit 1; done || exit 1
python3 tests/android/servidor.py >"$SALE/servidor.log" 2>&1 & SRV=$!; sleep 2; curl -s -o /dev/null -w "servidor %{http_code}\n" http://localhost:$PUERTO/index.html
# la misma web con arreglo.patch puesto, en otro puerto y sin tocar web/. El día que esté puesto de verdad, el parche no entra y esa parte se salta sola
mkdir -p "$SALE/con"; if git archive HEAD web | tar -x -C "$SALE/con" && (cd "$SALE/con" && git init -q . && git apply "$OLDPWD/tests/android/arreglo.patch"); then WEB="$SALE/con/web" PUERTO=$PUERTO2 python3 tests/android/servidor.py >"$SALE/servidor2.log" 2>&1 & SR2=$!; else echo "sin arreglo que probar"; fi

listo(){ for i in $(seq ${1:-200}); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && adb shell pm path android >/dev/null 2>&1 && return 0; kill -0 $EMU 2>/dev/null || break; sleep 2; done; echo "EL MÓVIL NO SE ENCIENDE"; tail -30 "$SALE/emulador.log"; return 1; }
adb start-server >/dev/null 2>&1; timeout 200 adb wait-for-device; if ! listo ${MAS:+90}; then [ -n "$MAS" ] || exit 1; echo "así no arranca: se enciende como los demás"; apaga; MAS=; enciende swiftshader_indirect; timeout 200 adb wait-for-device; listo || exit 1; fi; echo "ENCENDIDO a los $SECONDS s $MAS"; adb logcat -G 8M
# como el de un cliente: en español, sin la bienvenida de Chrome y con el teclado en la pantalla. Las animaciones de Android, fuera, para que cada toque caiga donde toca; las de la web se dejan
adb push "$SALE/apk/idioma.dex" /data/local/tmp/ >/dev/null 2>&1 && adb shell CLASSPATH=/data/local/tmp/idioma.dex app_process / Idioma es ES 2>&1 | tail -3
adb shell 'settings put secure show_ime_with_hard_keyboard 1; settings put secure stylus_handwriting_enabled 0; settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put system screen_off_timeout 1800000; svc power stayon true; wm dismiss-keyguard
  echo "_ --disable-fre --no-first-run --no-default-browser-check --disable-search-engine-choice-screen" >/data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome; pm grant com.android.chrome android.permission.POST_NOTIFICATIONS 2>/dev/null'
adb install -r "$SALE/apk/visor-a.apk" 2>&1 | tail -1; [ -s "$SALE/apk/firefox.apk" ] && adb install -r "$SALE/apk/firefox.apk" 2>&1 | tail -1; adb reverse tcp:$PUERTO tcp:$PUERTO; sleep 20; echo "::endgroup::"

A=$SECONDS; for i in 1 2 3; do # si se cae el emulador (99), se enciende otra vez y sigue por donde iba
  timeout $((${TOPE:-1980} - SECONDS + A)) python3 tests/android/recorre.py "$NOMBRE" "$PARTES"; R=$?; [ $R = 99 ] && [ $i != 3 ] || break
  echo "::group::SE HA CAÍDO EL EMULADOR, se enciende otra vez"; tail -8 "$SALE/emulador.log"; apaga; enciende swiftshader_indirect; timeout 200 adb wait-for-device; listo || break; adb reverse tcp:$PUERTO tcp:$PUERTO; sleep 20; PARTES=$(cat "$SALE/faltan"); echo "::endgroup::"
done; [ $R = 124 ] && echo "NO HA DADO TIEMPO a pasarlo todo"
echo "::group::Lo que cuenta la página"; cat "$SALE"/servidor*.log | grep -E "^(ESPIA|RESPUESTA)" | cut -c1-420 | head -500; echo "::endgroup::"
echo "ERRORES DE LA PÁGINA: $(cat "$SALE"/servidor*.log | grep -cE '^ESPIA.* · ERROR ')"; cat "$SALE"/servidor*.log | grep -E '^ESPIA.* · ERROR ' | cut -d' ' -f3- | sort | uniq -c | cut -c1-400 | head -30
echo "::group::El emulador"; tail -25 "$SALE/emulador.log" | cut -c1-240; echo "::endgroup::"; exit $R
