# Lo que comparten las dos pruebas en iPhones simulados, pasa.sh (Safari) y app.sh (la app instalada). Se carga desde la raíz del repositorio: . tests/iphone/comun.sh
# Ojo: el Mac trae bash 3.2 y los sed, grep, awk… de BSD. Nada de ${x^^}, mapfile, «sed -i» a secas ni «stat -c»
SALE=${SALE:-/tmp/iphone}; rm -rf "$SALE"; mkdir -p "$SALE"; : >"$SALE/resumen.txt"; : >"$SALE/servidor.log"
TOPE=${TOPE:-3000}   # segundos desde que empieza el guion: después ya no se empieza ningún recorrido, para que el resumen salga siempre antes de que GitHub corte la tarea
export PATH="$(brew --prefix postgresql@17)/bin:$HOME/.maestro/maestro/bin:$PATH" BD=iphone PUERTO=8899 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
Q="psql -h /tmp -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -At"; caja(){ $Q -d $BD -c "begin; set local request.jwt.claim.role='service_role'; select $1; commit"; }
dura(){ perl -e 'alarm shift; exec @ARGV' "$@"; }   # el Mac no trae «timeout»
TEL=600111222 CUATRO=0000   # la clienta de las pruebas del súper, y las 4 últimas cifras de su tarjeta en cuanto se saben
tarjeta(){ $Q -d $BD -c "select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='$1' and c.club='$2' and c.baja is null and t.estado='activa' order by t.asignada desc limit 1"; }
borrada(){ apunta "cuenta borrada ($1)" "$([ "$($Q -d $BD -c "select count(*) from clientes where club='$1' and baja is not null")" -gt 0 ] && [ -z "$(tarjeta $2 $1)" ] && echo "BIEN: ya no está en el servidor" || echo "MAL: en el servidor sigue de alta")"; }

apunta(){ echo "$1: $2" >>"$SALE/resumen.txt"; echo "RECORRIDO $1: $2"; }   # apunta «nombre» «BIEN…», «MAL: dónde» u «OJO: …»
para(){ echo "::endgroup::"; apunta "$1" "MAL: $2, y sin eso no se puede seguir"; acaba; }

sintaxis(){ echo "::group::Los recorridos, bien escritos"; maestro check-syntax tests/iphone/*.yaml && echo "::endgroup::" || { echo "::endgroup::"; apunta "los recorridos" "MAL: Maestro no entiende alguno, mira «bien escritos»"; }; }

servidor(){ echo "::group::Servidor de pruebas"
  initdb -D "$SALE/pg" -U postgres --auth=trust -E UTF8 --locale=en_US.UTF-8 >/dev/null && pg_ctl -D "$SALE/pg" -o "-p 5499 -k /tmp" -l "$SALE/pg.log" -w start >/dev/null || { cat "$SALE/pg.log"; para "el servidor de pruebas" "no arranca la base de datos"; }
  sh tests/reset_db.sh || para "el servidor de pruebas" "no se monta la base de datos"; for f in tests/demo supabase/publicar/4_ofertas tests/iphone/lunes; do $Q -d $BD -f $f.sql >/dev/null || para "el servidor de pruebas" "falla $f.sql"; done
  python3 tests/iphone/servidor.py >"$SALE/servidor.log" 2>&1 & SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT; for i in 1 2 3 4 5 6 7 8 9; do sleep 1; curl -sf -o /dev/null http://localhost:$PUERTO/index.html && { echo "SERVIDOR en marcha"; echo "::endgroup::"; return; }; done; cat "$SALE/servidor.log"; para "el servidor de pruebas" "no contesta"; }

iphone(){ echo "::group::iPhone"   # iphone "iPhone 17" 26.5 → deja en U el móvil, ya encendido y en español
  xcrun simctl list runtimes | grep -i ios; U=$(xcrun simctl create prueba "$1" "com.apple.CoreSimulator.SimRuntime.iOS-${2//./-}") || para "el iPhone" "este Mac no tiene «$1» con iOS $2"; echo "$1 con iOS $2: $U"
  xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1
  xcrun simctl spawn "$U" defaults write -g AppleLanguages -array es-ES; xcrun simctl spawn "$U" defaults write -g AppleLocale -string es_ES
  xcrun simctl spawn "$U" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true   # sin el cartel que enseña a escribir deslizando
  xcrun simctl shutdown "$U"; xcrun simctl boot "$U"; xcrun simctl bootstatus "$U" -b | tail -1
  xcrun simctl status_bar "$U" override --time 9:41 --batteryState charged --batteryLevel 100 --wifiBars 3 --cellularMode active --cellularBars 4; echo "ENCENDIDO a los $SECONDS s"; echo "::endgroup::"; }

# Una foto por el registro, en líneas «FOTO nombre|…» (base64): así se ve sin bajar nada
pon(){ echo "FOTO $1|INICIO"; base64 <"$2" | tr -d '\n' | fold -w 1000 | sed "s/^/FOTO $1|/"; echo; echo "FOTO $1|FIN"; }
limpio(){ basename "$1" "${2:-}" | tr '\n' ' ' | LC_ALL=C tr -c 'A-Za-z0-9._-' '_' | sed -E 's/_+/_/g; s/_$//'; }
# Las capturas de un recorrido. Las que empiezan por «ficha-» son para la App Store: enteras; las demás, pequeñas. Las «step-…» las hace Maestro donde algo falla: solo si ha ido mal, y con el nombre del recorrido delante, que si no se pisan
capturas(){ echo "::group::Capturas de $1"; find "$SALE/$1" -name '*.png' -size +2k | sort | while read -r f; do n=$(limpio "$f" .png)
    if [ "${f#*/screenshots/}" != "$f" ]; then [ "$2" = 0 ] && continue; n=$1-$n; fi
    if [ "${n#ficha-}" != "$n" ]; then sips -s format jpeg -s formatOptions 88 "$f" --out "$SALE/x.jpg"; else sips -Z 1300 -s format jpeg -s formatOptions 60 "$f" --out "$SALE/x.jpg"; fi >/dev/null 2>&1 && pon "$n.jpg" "$SALE/x.jpg"; done; echo "::endgroup::"; }

# pasa <recorrido> [segundos] [el recorrido del que depende] → lo pasa, saca sus capturas al momento, vaya como vaya, y apunta «BIEN» o «MAL: dónde»
pasa(){ local n=$1 d="$SALE/$1" q=$((TOPE-SECONDS)) t=$SECONDS v r w; mkdir -p "$d"; v=$(wc -l <"$SALE/servidor.log")
  if [ $q -lt 100 ]; then apunta "$n" "MAL: no ha dado tiempo a pasarlo"; return 1; fi; [ $q -gt ${2:-420} ] && q=${2:-420}
  echo "::group::$n"; dura $q maestro test -e BASE="http://localhost:$PUERTO" -e TEL=$TEL -e CUATRO=$CUATRO --test-output-dir "$d" "tests/iphone/$n.yaml" 2>&1 | grep --line-buffered -v '^ *$' | tee "$SALE/$n.txt"; r=${PIPESTATUS[0]}
  xcrun simctl io "$U" screenshot "$d/$n-$([ $r = 0 ] && echo al-acabar || echo donde-se-paro).png" >/dev/null 2>&1
  echo "· Dónde ha tocado:"; find "$d" -name maestro.log | sort | tail -1 | while read -r f; do grep -oE 'Tapping (on|at) .*' "$f" | cut -c1-160 | tail -60; done
  echo "· Lo que cuenta la página:"; tail -n +$((v+1)) "$SALE/servidor.log" | grep -E 'COMPART|ERROR| MAL |RESPUESTA' | awk '!x[$0]++' | cut -c1-300 | head -40; echo "::endgroup::"
  if [ $r = 0 ]; then w="BIEN ($((SECONDS-t)) s)"; else w="MAL: $(python3 tests/iphone/mira.py donde "$SALE/$n.txt" "$d" $r) ($((SECONDS-t)) s)"; fi
  [ $r = 0 ] || [ -z "${3:-}" ] || ! grep -q "^$3: MAL" "$SALE/resumen.txt" || w="$w · ojo, depende de «$3», que también ha fallado"
  capturas "$n" $r; apunta "$n" "$w"; [ $r = 0 ]; }

# ¿Se ha guardado la tarjeta en las fotos del iPhone? «antes» cuenta las que hay; «guardada <qué> <número>» busca la nueva, la saca por el registro y mira que sus códigos sean los de esa tarjeta
dcim(){ find "$HOME/Library/Developer/CoreSimulator/Devices/$U/data/Media/DCIM" -type f \( -iname '*.png' -o -iname '*.jp*g' -o -iname '*.heic' \) 2>/dev/null | LC_ALL=C sort; }
antes(){ dcim >"$SALE/fotos-antes.txt"; }
guardada(){ local i f p n
  for i in 1 2 3 4 5 6; do dcim >"$SALE/fotos-ahora.txt"; LC_ALL=C comm -13 "$SALE/fotos-antes.txt" "$SALE/fotos-ahora.txt" >"$SALE/fotos-nuevas.txt"; [ -s "$SALE/fotos-nuevas.txt" ] && break; sleep 2; done
  n=$(wc -l <"$SALE/fotos-antes.txt" | tr -d ' '); echo "FOTOS EN EL IPHONE: antes $n, ahora $(wc -l <"$SALE/fotos-ahora.txt" | tr -d ' ')"
  [ -s "$SALE/fotos-nuevas.txt" ] || { apunta "la foto de la tarjeta ($1)" "MAL: no hay ninguna foto nueva, siguen las $n de antes"; return 1; }
  f=$(tail -1 "$SALE/fotos-nuevas.txt"); echo "::group::La foto guardada ($1)"; pon "guardada-$1-$(limpio "$f")" "$f"; echo "::endgroup::"
  p="$SALE/guardada-$1.png"; sips -s format png "$f" --out "$p" >/dev/null 2>&1 || p=$f; apunta "la foto de la tarjeta ($1)" "$(python3 tests/iphone/mira.py foto "$p" "$2")"; }

acaba(){   # TITULO lo pone cada guion. Lo que ha contado el espía y el resumen, en una línea por recorrido
  echo "::group::Todo lo que cuenta la página"; grep -E "^(IPHONE|RESPUESTA)" "$SALE/servidor.log" | awk '!v[$0]++' | cut -c1-600 | head -400; echo "::endgroup::"
  echo "ERRORES DE LA PÁGINA: $(grep -cE '^IPHONE.* (ERROR|MAL) ' "$SALE/servidor.log")"; grep -E '^IPHONE.* (ERROR|MAL) ' "$SALE/servidor.log" | sort | uniq -c | cut -c1-500 | head -40
  echo; echo "==== RESUMEN: $TITULO ===="; cat "$SALE/resumen.txt"; if grep -q ": MAL" "$SALE/resumen.txt"; then echo "HAN FALLADO: $(grep ": MAL" "$SALE/resumen.txt" | sed 's/: MAL.*//' | tr '\n' ',' | sed 's/,$//')"; exit 1; fi; echo "TODO BIEN"; }
