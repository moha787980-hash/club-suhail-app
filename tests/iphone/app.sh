#!/bin/bash
# En un Mac con Xcode, después de «node preparar.mjs <tienda> ios»: compila la app como la quiere Apple (sin firmar) y luego la instala en un iPhone simulado y la recorre por dentro con el servidor de pruebas.
# Uso: bash tests/iphone/app.sh supermercado es.suhail.club      Las capturas «ficha-…» salen con la medida que pide la App Store para el iPhone grande (1320 × 2868)
set -u; T=$1 ID=$2; cd "$(dirname "$0")/../.."; . tests/iphone/comun.sh; I=$PWD/app-movil/salida/$T/ios/App; xcodebuild -version | head -1
hace(){ (cd "$I" && xcodebuild -project App.xcodeproj -scheme App -configuration $1 -sdk $2 -destination "generic/platform=$3" -derivedDataPath $SALE/$2 CODE_SIGNING_ALLOWED=NO -quiet build) >$SALE/$2.log 2>&1; R=$?; grep -E "error:|warning: .*(deprecated|privacy)" $SALE/$2.log | sort -u | head -20; echo "COMPILA $T $3: $([ $R = 0 ] && echo bien || echo "MAL ($R)")"; [ $R = 0 ] || tail -30 $SALE/$2.log; return $R; }
hace Release iphoneos iOS || exit 1
A=$SALE/iphoneos/Build/Products/Release-iphoneos/App.app; echo "PESA $(du -sh "$A" | cut -f1)"; plutil -p "$A/Info.plist" | grep -E -A4 "CFBundle(Identifier|DisplayName|ShortVersion|Version|Locali|DevelopmentR)|UIDeviceFamily|MinimumOS|UsageDescription|ITSApp|Orientation"; ls "$A" | tr '\n' ' '; echo
find "$A" -name PrivacyInfo.xcprivacy | sed "s|$A/||"
# la de probar es la misma, pero habla con el servidor de pruebas y lleva el espía dentro
W=$I/App/public; printf "window.CLUB_CONFIG={url:'http://localhost:$PUERTO',anonKey:'anon',app:window.CLUB_CONFIG_APP||'cliente'};" >"$W/js/config.js"; (printf "window.ESPIA='http://localhost:$PUERTO';"; cat tests/iphone/espia.js) >"$W/js/espia.js"
perl -0pi -e 's|<head>|<head><script src="js/espia.js"></script>|' "$W/index.html"; /usr/libexec/PlistBuddy -c 'Add :NSAppTransportSecurity dict' -c 'Add :NSAppTransportSecurity:NSAllowsArbitraryLoads bool true' "$I/App/Info.plist"
hace Debug iphonesimulator 'iOS Simulator' || exit 1
servidor; $Q -d $BD -f supabase/publicar/4_ofertas.sql; iphone "iPhone 17 Pro Max" 26.5
xcrun simctl install "$U" $SALE/iphonesimulator/Build/Products/Debug-iphonesimulator/App.app && echo "INSTALADA $(xcrun simctl listapps "$U" | grep -c "$ID")"
if [ $T = supermercado ]; then
  pasa app-super-alta 600; C=$(tarjeta 600111222 supermercado); echo "TARJETA súper $C"; [ -n "$C" ] && . tests/iphone/compra.sh && pasa app-super-socio 420 && echo "CUENTA BORRADA: $($Q -d $BD -c "select count(*) filter (where baja is not null) || ' de ' || count(*) from clientes where club='supermercado' and (telefono='600111222' or nombre is null or nombre='' or nombre ilike '%borrad%')")"
else pasa app-kebab 600; echo "TARJETA kebab $(tarjeta 600333444 kebab)"; fi
echo "::group::Consola"; xcrun simctl spawn "$U" log show --last 15m --style compact --predicate 'process == "App" AND (messageType == error OR messageType == fault)' 2>/dev/null | cut -c1-260 | awk '{k=$0; sub(/^[^ ]+ [^ ]+ /,"",k)} !v[k]++' | tail -40; ls "$HOME/Library/Logs/DiagnosticReports" 2>/dev/null | grep -i "^App" | head; echo "::endgroup::"
acaba
