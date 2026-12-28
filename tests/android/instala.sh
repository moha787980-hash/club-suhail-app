#!/bin/bash
# Deja la máquina de GitHub lista para encender un Android: el acelerador (KVM), el emulador con su imagen y lo que usan el servidor de pruebas y el lector de códigos. Todo gratuito.
# Uso: bash tests/android/instala.sh 36.1 google_apis_playstore
set -u; cd "$(dirname "$0")"; SDK=${ANDROID_HOME:-/usr/local/lib/android/sdk}; SALE=${SALE:-/tmp/android}; mkdir -p "$SALE/apk"
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null; sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm
(yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --install emulator platform-tools "system-images;android-$1;$2;x86_64" >"$SALE/sdk.log" 2>&1 || { tail -20 "$SALE/sdk.log"; echo "FALTA el emulador o su imagen"; }) & M=$!
python3 -m pip install -q psycopg2-binary zxing-cpp pillow || exit 1
# un navegador que no es de Google, del archivo de Mozilla. Con versión fija: las de ahora piden aceptar condiciones al abrirlas
[ -n "${FIREFOX:-}" ] && { curl -fsSL --max-time 180 -o "$SALE/apk/firefox.apk" "https://archive.mozilla.org/pub/fenix/releases/$FIREFOX/android/fenix-$FIREFOX-android-x86_64/fenix-$FIREFOX.multi.android-x86_64.apk" || { rm -f "$SALE/apk/firefox.apk"; echo "FALTA Firefox $FIREFOX"; }; }
# lo que se le mete al móvil: el que cambia el idioma y el «visor de otra app»
H=$(ls -d "$SDK"/build-tools/3* | sort -V | tail -1); J=$(ls -d "$SDK"/platforms/android-3[4-9]* | sort -V | tail -1)/android.jar; cd "$SALE/apk"; O=$OLDPWD
javac -nowarn --release 11 -d idioma "$O/Idioma.java" && "$H/d8" --min-api 26 --output . idioma/Idioma.class && mv classes.dex idioma.dex || echo "FALTA lo que cambia el idioma"
javac -nowarn --release 11 -cp "$J" -d visor "$O/visor/Visor.java" && "$H/d8" --min-api 26 --lib "$J" --output . visor/es/prueba/visor/*.class && "$H/aapt2" link -I "$J" --manifest "$O/visor/AndroidManifest.xml" -o visor.apk && zip -q visor.apk classes.dex && "$H/zipalign" -f 4 visor.apk visor-a.apk &&
  keytool -genkeypair -keystore k.jks -storepass prueba1 -keypass prueba1 -alias a -keyalg RSA -keysize 2048 -validity 30 -dname CN=prueba 2>/dev/null && "$H/apksigner" sign --ks k.jks --ks-pass pass:prueba1 visor-a.apk || echo "FALTA el visor de otra app"
wait $M; "$SDK/emulator/emulator" -version 2>/dev/null | head -1; ls -l /dev/kvm "$SALE/apk"; df -h / | tail -1; ls "$SDK/system-images/android-$1/$2/x86_64" | head -30; [ -f "$SDK/system-images/android-$1/$2/x86_64/system.img" ]
