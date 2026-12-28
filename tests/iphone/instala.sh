#!/bin/bash
# Lo que le falta al Mac de GitHub para estas pruebas, todo gratuito: la base de datos, el programa que toca la pantalla del iPhone (Maestro), lo que usa el servidor de pruebas y el lector de códigos. Si falta algo sin lo que no se puede seguir, acaba mal aquí y lo dice
HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 brew install -q postgresql@17 >/tmp/brew.log 2>&1 & B=$!
(curl -fsSL --retry 4 --retry-all-errors https://github.com/mobile-dev-inc/maestro/releases/download/cli-2.14.0/maestro.zip -o /tmp/maestro.zip && mkdir -p "$HOME/.maestro" && unzip -qo /tmp/maestro.zip -d "$HOME/.maestro") & M=$!
python3 -m pip install -q psycopg2-binary; python3 -m pip install -q zxing-cpp pillow; wait $B; wait $M; F=
"$(brew --prefix postgresql@17)/bin/initdb" --version || { tail -20 /tmp/brew.log; F="$F postgresql"; }
MAESTRO_CLI_NO_ANALYTICS=1 "$HOME/.maestro/maestro/bin/maestro" --version || F="$F maestro"
python3 -c 'import psycopg2; print("psycopg2", psycopg2.__version__.split()[0])' || F="$F psycopg2"
python3 -c 'import zxingcpp, PIL; print("lector de códigos, puesto")' || echo "AVISO: sin lector de códigos. La foto de la tarjeta sale en el registro, pero sin comprobar"
[ -z "$F" ] || { echo "FALTA:$F"; exit 1; }
