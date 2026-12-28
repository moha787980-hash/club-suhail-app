#!/bin/bash
# Lo que le falta al Mac de GitHub para estas pruebas, todo gratuito: la base de datos, el programa que toca la pantalla del iPhone (Maestro) y lo que usa el servidor de pruebas
(HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 brew install -q postgresql@17 >/tmp/brew.log 2>&1 || tail -20 /tmp/brew.log) &
(curl -fsSL --retry 3 https://github.com/mobile-dev-inc/maestro/releases/download/cli-2.14.0/maestro.zip -o /tmp/maestro.zip && mkdir -p "$HOME/.maestro" && unzip -q /tmp/maestro.zip -d "$HOME/.maestro" && ls "$HOME/.maestro") &
pip install -q psycopg2-binary; wait
