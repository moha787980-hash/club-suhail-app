#!/bin/sh
# Deja en la carpeta que se publica el Supermercado entero y, del Kebab, solo la carta. Lo ejecuta web.yml si existe el archivo SOLO_SUPER en la raíz. No toca el repositorio.
# De la portada quita el enlace a la app del Kebab. Aguanta que cambie su texto; si después de quitarlo todavía queda algo, se para, dice dónde y no se publica.
# Uso: sh supabase/publicar/solo_super.sh <carpeta>
D=$1; [ -f "$D/index.html" ] && [ -f "$D/kebab.html" ] || { echo "NO: en la carpeta «$D» tienen que estar index.html y kebab.html."; exit 1; }
rm -f "$D"/*-kebab.html   # las páginas legales del Kebab, con datos sin poner
python3 - "$D" <<'P' || exit 1
import glob, os, re, sys
D = sys.argv[1]; f = os.path.join(D, 'index.html'); s = open(f, encoding='utf-8').read(); mal = []
hasta = lambda t, n='*': rf'(?:(?!</{t}>).){n}'                 # lo que haya hasta que se cierra, sin pasarse
# 1. El móvil que un día entró en el Kebab ya no salta allí (es un guion corto, al principio de la página)
s = re.sub(rf"<script>{hasta('script', '{0,600}')}kebab\.html{hasta('script', '{0,600}')}</script>", "<script>try{localStorage.setItem('clubSuhail.lado','super')}catch(e){}</script>", s, flags=re.S)
# 2. En la portada no sale el enlace a la app del Kebab
s, n = re.subn(rf"\s*<a\b[^>]*\bclass=[\"']?pkeb\b{hasta('a')}</a>", '', s, flags=re.S)
if n != 1: mal.append(f'index.html: en la portada, el enlace a la app del Kebab (class="pkeb") tenía que estar una vez, y está {n}')
open(f, 'w', encoding='utf-8').write(s)
# 3. ¿Queda algo que lleve al Kebab en lo que ve el cliente? La caja y la gestión sí lo tienen: el encargado puede ir preparándolo
for g in sorted(glob.glob(D + '/*.html') + glob.glob(D + '/*.webmanifest') + [D + '/js/' + x for x in ('api.js', 'club.js', 'compra.js')]):
    if not os.path.exists(g) or os.path.basename(g) in ('kebab.html', 'kebab.webmanifest', 'caja.html', 'admin.html'): continue
    for k, l in enumerate(open(g, encoding='utf-8'), 1):
        for m in re.finditer(r'[\w./-]*kebab\.(?:html|webmanifest)', l): mal.append(f'{os.path.relpath(g, D)}, línea {k}: …{l[max(0, m.start() - 50):m.end() + 20].strip()}…')
if mal:
    print('NO: queda algo del Kebab en la app del Supermercado y este guion no sabe quitarlo. No se publica nada.', *mal, 'Arréglalo ahí o en supabase/publicar/solo_super.sh.', sep='\n  '); sys.exit(1)
P
# De la app del Kebab, solo la carta: sin tarjeta ni cuenta, que esperan al enlace de HioPOS y a los datos del titular
python3 - "$D/kebab.html" <<'P' || exit 1
import sys
f = sys.argv[1]; s = open(f, encoding='utf-8').read()
for a, b in (('soloCarta:false', 'soloCarta:true'), ("titular:'[FALTA: titular]'", "titular:''"), (', tu lista para pedir en el kiosco y tu tarjeta.', ' y tu lista para pedir en el kiosco.'), ('La carta con fotos y precios, y tu tarjeta en el móvil. ', 'La carta con fotos y precios. ')):
    n = s.count(a)
    if n != 1: sys.exit(f'NO: en kebab.html, «{a}» tenía que estar una vez, y está {n}. No se publica nada.')
    s = s.replace(a, b)
open(f, 'w', encoding='utf-8').write(s)
P
echo 'El Supermercado y la carta del Kebab.'
