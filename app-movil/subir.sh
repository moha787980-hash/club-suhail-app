#!/bin/bash
# En un Mac con Xcode 26, después de «node preparar.mjs <tienda> ios»:
#   bash subir.sh archiva supermercado|kebab     compila la app como la quiere la App Store y la repasa. No habla con Apple ni necesita llave
#   bash subir.sh sube supermercado|kebab        la firma con la nube de Apple y la manda a App Store Connect. Necesita los tres secretos y EQUIPO
# Se archiva SIN firmar y se firma al mandarla: para firmar antes, Apple pide un iPhone apuntado en la cuenta (una cuenta nueva no lo tiene) y gasta un certificado cada vez. Tauri también lo hace así.
# A cambio se pierden los permisos especiales de Apple (.entitlements: avisos al móvil, enlaces que abren la app…). Hoy no hay ninguno; si un día lo hay, se para y lo dice: habrá que firmarla antes con un certificado de mentira que los lleve
set -uo pipefail; cd "$(dirname "$0")"; T=${2:-} D=${RUNNER_TEMP:-/tmp}/app-store; A=$D/App.xcarchive; mkdir -p "$D"
di(){ echo "$1"; [ -z "${GITHUB_STEP_SUMMARY:-}" ] || printf '%s\n\n' "$1" >>"$GITHUB_STEP_SUMMARY"; }
para(){ echo "::error::$1"; [ -z "${GITHUB_STEP_SUMMARY:-}" ] || printf '**No se ha subido.** %s\n\n' "$1" >>"$GITHUB_STEP_SUMMARY"; exit 1; }
# Este registro lo lee cualquiera y Xcode escribe el nombre del dueño de la cuenta: solo salen los errores, y sin nombres ni correos
limpia(){ LC_ALL=C sed -E 's/(Apple (Distribution|Development)|iPhone (Distribution|Developer)): [^"(]*/\1: … /g; s/([Tt]eam|[Aa]ccount) ("[^"]*"|'"'"'[^'"'"']*'"'"')/\1 …/g; s/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]+/…/g'; }
falla(){
  echo "::group::Lo que dice Xcode"; { grep -iE 'error|ITMS-|invalid' "$D/$1.txt" || tail -40 "$D/$1.txt"; } | awk '!v[$0]++' | head -40 | limpia | cut -c1-600; echo "::endgroup::"
  while read -r R; do grep -qiE "${R%% => *}" "$D/$1.txt" && para "${R##* => }"; done <<'X'
Cloud signing permission error|cloud-managed => La llave no puede firmar. Tiene que ser de equipo («Team Keys») y con Access: Admin. Haz una nueva así y pega los tres datos otra vez.
PLA Update|License Agreement|required agreement => Hay un contrato de Apple por aceptar. Entra en App Store Connect → Business, y en developer.apple.com/account, y acéptalo.
credentials are missing or invalid|NOT_AUTHORIZED|unable to authenticate|session has expired => Apple no reconoce la llave. Los tres datos tienen que ser de la misma. Haz una nueva y pega los tres otra vez.
maximum number of certificates => La cuenta tiene ya todos los certificados que deja Apple. Quita uno viejo en developer.apple.com/account → Certificates.
No suitable application records|Error Downloading App Information => Apple no encuentra la ficha de esta app. Mira que esté hecha y que su «Bundle ID» sea el que dice la guía.
is closed for new build|previously approved version => Esa versión ya está publicada. En la ficha, haz una nueva con un número más alto y vuelve a tocar «Run workflow».
Redundant Binary|previously uploaded|already been used => Ese número de subida ya se usó. Vuelve a tocar «Run workflow».
SDK version issue|must be built with => Apple pide ya un Xcode más nuevo. Hay que cambiar «runs-on» en .github/workflows/app-store.yml.
timed out|connection was lost|offline|Service Unavailable|Internal Server Error => Apple no ha contestado bien. Prueba otra vez dentro de un rato.
X
  para "Xcode ha fallado al $2. Arriba, en «Lo que dice Xcode», está el motivo."
}
archiva(){
  X=$(xcodebuild -version); X=${X%%$'\n'*}; echo "$X"; N=${X#Xcode }; [ "${N%%.*}" -ge 26 ] || para "Apple pide Xcode 26 o más nuevo, y este Mac tiene $X."
  ! grep -qs CODE_SIGN_ENTITLEMENTS "salida/$T/ios/App/App.xcodeproj/project.pbxproj" || para 'La app lleva ahora permisos especiales de Apple (.entitlements) y así se perderían al firmarla. Lo explica el principio de subir.sh.'
  rm -rf "$A"; (cd "salida/$T/ios/App" && xcodebuild archive -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath "$A" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=) >"$D/archiva.txt" 2>&1 || falla archiva compilar
  python3 revisa.py "$A/Products/Applications/App.app" "$T" || para 'La app compilada no pasa el repaso. Arriba pone qué le falta.'
  di "Compilada y repasada: $(python3 revisa.py "$A/Products/Applications/App.app" "$T" nombre)."; [ "${ENSAYO:-}" != true ] || di 'Era un ensayo: no se ha firmado ni subido nada.'
}
sube(){
  [ -n "${EQUIPO:-}" ] || para 'Falta saber el equipo de Apple (EQUIPO).'
  L=$D/llave.p8; trap 'rm -f "$L"' EXIT; node apple.mjs llave "$L" || exit 1; unset APPLE_KEY_P8; K=$(tr -d '[:space:]' <<<"$APPLE_KEY_ID") I=$(tr -d '[:space:]' <<<"$APPLE_ISSUER_ID")
  cat >"$D/opciones.plist" <<X
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key><string>app-store-connect</string>
	<key>destination</key><string>upload</string>
	<key>signingStyle</key><string>automatic</string>
	<key>teamID</key><string>$EQUIPO</string>
	<key>manageAppVersionAndBuildNumber</key><false/>
</dict>
</plist>
X
  xcodebuild -exportArchive -archivePath "$A" -exportPath "$D/salida" -exportOptionsPlist "$D/opciones.plist" -allowProvisioningUpdates -authenticationKeyPath "$L" -authenticationKeyID "$K" -authenticationKeyIssuerID "$I" >"$D/sube.txt" 2>&1 || falla sube 'firmar y subir'
  di "**Subida a Apple: $(python3 revisa.py "$A/Products/Applications/App.app" "$T" nombre).** Apple tarda un rato en repasarla: en App Store Connect → Apps → la app → TestFlight → «Build Uploads», cuando ponga Complete, ya está. Después, en la ficha, elígela en «Build» con el botón (+)."
}
case "${1:-} $T" in 'archiva supermercado'|'archiva kebab'|'sube supermercado'|'sube kebab') "$1" ;; *) echo 'Uso: bash subir.sh archiva|sube supermercado|kebab'; exit 2 ;; esac
