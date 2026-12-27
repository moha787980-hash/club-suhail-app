#!/bin/sh
# Deja en la carpeta que se publica solo el Supermercado. Lo ejecuta web.yml si existe el archivo SOLO_SUPER en la raíz. No toca el repositorio.
# De la portada quita lo que lleva al Kebab. Aguanta que cambien los textos y las fotos; si después de quitarlo todavía queda algo, se para, dice dónde y no se publica.
# Uso: sh supabase/publicar/solo_super.sh <carpeta>
D=$1; [ -f "$D/index.html" ] && [ -f "$D/kebab.html" ] || { echo "NO: en la carpeta «$D» tienen que estar index.html y kebab.html."; exit 1; }
rm -f "$D"/*-kebab.html "$D/kebab.webmanifest"
python3 - "$D" <<'P' || exit 1
import glob, os, re, sys
D = sys.argv[1]; f = os.path.join(D, 'index.html'); s = open(f, encoding='utf-8').read(); mal = []
hasta = lambda t, n='*': rf'(?:(?!</{t}>).){n}'                 # lo que haya hasta que se cierra, sin pasarse
# 1. El móvil que un día entró en el Kebab ya no salta allí (es un guion corto, al principio de la página)
s = re.sub(rf"<script>{hasta('script', '{0,600}')}kebab\.html{hasta('script', '{0,600}')}</script>", "<script>try{localStorage.setItem('clubSuhail.lado','super')}catch(e){}</script>", s, flags=re.S)
# 2. A nadie se le pregunta qué app quiere: la pregunta se queda vacía y no se ve
s, n = re.subn(rf"<section\b[^>]*\bid=[\"']?elige\b{hasta('section')}</section>", '<section id="elige" style="display:none" hidden><a class="psup"></a></section>', s, flags=re.S)
if n != 1 and 'elige' in s: mal.append(f'index.html: la pregunta de qué app se quiere (id="elige") tenía que estar una vez, y está {n}')
open(f, 'w', encoding='utf-8').write(s)
# 3. ¿Queda algo que lleve al Kebab en lo que ve el cliente? La caja y la gestión sí lo tienen: el encargado puede ir preparándolo
for g in sorted(glob.glob(D + '/*.html') + glob.glob(D + '/*.webmanifest') + [D + '/js/' + x for x in ('api.js', 'club.js', 'compra.js')]):
    if not os.path.exists(g) or os.path.basename(g) in ('kebab.html', 'caja.html', 'admin.html'): continue
    for k, l in enumerate(open(g, encoding='utf-8'), 1):
        for m in re.finditer(r'[\w./-]*kebab\.(?:html|webmanifest)', l): mal.append(f'{os.path.relpath(g, D)}, línea {k}: …{l[max(0, m.start() - 50):m.end() + 20].strip()}…')
if mal:
    print('NO: queda algo del Kebab en la app del Supermercado y este guion no sabe quitarlo. No se publica nada.', *mal, 'Arréglalo ahí o en supabase/publicar/solo_super.sh.', sep='\n  '); sys.exit(1)
P
# los carteles llevan a kebab.html: mientras, dice que llega pronto
cat > "$D/kebab.html" <<'H'
<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Kebab Suhail</title>
<style>@font-face{font-family:Rubik;src:url(img/rubik.woff2);font-weight:300 900}body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;box-sizing:border-box;background:#e30d19;color:#fff;text-align:center;font:18px/1.4 Rubik,system-ui,sans-serif}img{width:200px;max-width:60vw}h1{font-weight:800;font-size:32px;line-height:1.1;letter-spacing:-.03em;margin:0}p{margin:0}a{background:#fcce06;color:#16181d;font-weight:700;text-decoration:none;padding:16px 28px;border-radius:99px}</style></head>
<body><img src="img/logo-kebab.webp" alt="Kebab Suhail"><h1>La app del Kebab llega pronto</h1><p>Mientras, puedes pedir por Glovo.</p><a href="https://glovoapp.com/es/es/fuengirola/stores/kebab-suhail-fuengirola">Pedir por Glovo</a></body></html>
H
echo 'Solo el Supermercado.'
