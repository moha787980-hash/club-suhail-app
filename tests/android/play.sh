#!/bin/bash
# Enciende un Android emulado, le pone las dos apps de Google Play (app-movil/play/salida/*.apk, ya firmadas) y las usa como un cliente contra la web de verdad, solo mirando. Lo lanza .github/workflows/android-play.yml
# Uso, en un Linux con KVM y el SDK de Android:  bash tests/android/instala.sh 36 google_apis_playstore && bash tests/android/play.sh «nombre» 36 google_apis_playstore 1080 2400 420 4096 [partes]
# Hace falta la app firmada con la llave de subida: con otra, Chrome le pone la barra de la dirección (assetlinks.json). La llave no está aquí: las apps se fabrican fuera con hacer.sh
set -u; cd "$(dirname "$0")/../.."; NOMBRE=$1 API=$2 IMG=$3 AN=$4 AL=$5 DE=$6 RAM=$7 PARTES=${8:-}
export SALE=${SALE:-/tmp/android} APPS=${APPS:-app-movil/play/salida} PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 ANDROID_AVD_HOME=$HOME/.android/avd ANDROID_HOME=${ANDROID_HOME:-/usr/local/lib/android/sdk}
export PATH="$ANDROID_HOME/platform-tools:$PATH"; mkdir -p "$SALE/apk" "$ANDROID_AVD_HOME"

echo "::group::Encender el móvil"; echo no | "$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager" -s create avd -f -n movil -k "system-images;android-$API;$IMG;x86_64" >/dev/null || exit 1
C=$ANDROID_AVD_HOME/movil.avd/config.ini; pon(){ sed -i "/^$1 *=/d" "$C"; echo "$1=$2" >>"$C"; }
pon hw.lcd.width $AN; pon hw.lcd.height $AL; pon hw.lcd.density $DE; pon hw.keyboard no; pon hw.mainKeys no; pon hw.ramSize $RAM; pon disk.dataPartition.size 6G; pon hw.gpu.enabled yes; pon hw.gpu.mode swiftshader_indirect; pon hw.camera.back none; pon hw.camera.front none; pon fastboot.forceColdBoot yes; pon skin.name ${AN}x$AL; pon skin.path _no_skin; pon showDeviceFrame no
nohup "$ANDROID_HOME/emulator/emulator" -avd movil -no-window -no-audio -no-boot-anim -no-snapshot -no-metrics -gpu swiftshader_indirect -timezone Europe/Madrid >"$SALE/emulador.log" 2>&1 & EMU=$!; trap 'kill $EMU 2>/dev/null' EXIT

# la misma app firmada por otro, para ver que entonces sí sale la barra
B=$(ls -d "$ANDROID_HOME"/build-tools/3* | sort -V | tail -1); "$B/apksigner" verify --print-certs "$APPS/supermercado.apk" | grep -m1 'SHA-256' ; "$B/apksigner" sign --ks "$SALE/apk/k.jks" --ks-pass pass:prueba1 --out "$SALE/apk/otra-firma.apk" "$APPS/supermercado.apk" || echo "FALTA la de otra firma"
echo "lo que dice la web: $(curl -fsS --max-time 30 https://clubsuhail.com/.well-known/assetlinks.json | tr -d '\n ' | cut -c1-420)"

listo(){ for i in $(seq 200); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && adb shell pm path android >/dev/null 2>&1 && return 0; kill -0 $EMU 2>/dev/null || break; sleep 2; done; echo "EL MÓVIL NO SE ENCIENDE"; tail -30 "$SALE/emulador.log"; return 1; }
adb start-server >/dev/null 2>&1; timeout 300 adb wait-for-device; listo || exit 1; echo "ENCENDIDO a los $SECONDS s"
adb push "$SALE/apk/idioma.dex" /data/local/tmp/ >/dev/null 2>&1 && adb shell CLASSPATH=/data/local/tmp/idioma.dex app_process / Idioma es ES 2>&1 | tail -3
adb shell 'settings put secure show_ime_with_hard_keyboard 1; settings put secure stylus_handwriting_enabled 0; settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put system screen_off_timeout 1800000; svc power stayon true; wm dismiss-keyguard; am set-debug-app --persistent com.android.chrome'
sleep 20; echo "::endgroup::"
timeout ${TOPE:-1800} python3 tests/android/play.py "$NOMBRE" "$PARTES"; R=$?; [ $R = 124 ] && echo "NO HA DADO TIEMPO a pasarlo todo"
echo "::group::Lo que dice Android de la app"; adb logcat -d -v time 2>/dev/null | grep -i -E "suhail|digitalassetlinks|OriginVerifier|TWA|TrustedWeb|IntentFilterVerif|DomainVerif|AndroidRuntime.*FATAL" | cut -c1-260 | tail -60; echo "::endgroup::"; exit $R
