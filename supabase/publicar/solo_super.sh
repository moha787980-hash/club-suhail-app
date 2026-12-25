#!/bin/sh
# Deja en la carpeta que se publica solo el Supermercado. Lo ejecuta web.yml si existe el archivo SOLO_SUPER en la raíz. No toca el repositorio.
# Uso: sh supabase/publicar/solo_super.sh <carpeta>
set -e
D=$1; [ -f "$D/index.html" ] && [ -f "$D/kebab.html" ]
rm -f "$D"/*-kebab.html "$D/kebab.webmanifest"
python3 - "$D/index.html" <<'P'
import sys
f = sys.argv[1]; s = open(f, encoding='utf-8').read()
i = s.index("<script>try{if(!location.hash&&/kebab/"); j = s.index("</script>", i) + 9; s = s[:i] + s[j:]          # no manda al Kebab
i = s.index('<section id="elige"'); j = s.index("</section>", i) + 10; s = s[:i] + '<section id="elige" hidden><button class="psup"></button></section>' + s[j:]  # no pregunta cuál
v = "(h==='elige'||(!h&&!lado&&!Api.ses))"; assert s.count(v) == 1; s = s.replace(v, "false")
open(f, 'w', encoding='utf-8').write(s)
P
# los carteles llevan a kebab.html: mientras, dice que llega pronto
cat > "$D/kebab.html" <<'H'
<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Kebab Suhail</title>
<style>@font-face{font-family:Anton;src:url(img/anton.woff2)}body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;box-sizing:border-box;background:#D4201A;color:#fff;text-align:center;font:18px/1.4 system-ui,sans-serif}img{width:200px;max-width:60vw}h1{font:400 34px/1.15 Anton,sans-serif;margin:0}p{margin:0}a{background:#F5B81C;color:#2a1a00;font-weight:700;text-decoration:none;padding:16px 28px;border-radius:14px}</style></head>
<body><img src="img/logo-kebab.webp" alt="Kebab Suhail"><h1>La app del Kebab llega pronto</h1><p>Mientras, puedes pedir por Glovo.</p><a href="https://glovoapp.com/es/es/fuengirola/stores/kebab-suhail-fuengirola">Pedir por Glovo</a></body></html>
H
echo 'Solo el Supermercado.'
