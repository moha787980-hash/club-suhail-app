"""El catálogo de las dos apps: la carta del Kebab (con sus opciones y sus fotos) y las familias del Supermercado.
Sale de la web, que es privada. Uso:  python3 herramientas/catalogo.py <carpeta kebabsuhail> <carpeta de suhail-web con la rama de los paquetes>      (necesita Pillow)
Escribe supabase/migrations/012_catalogo.sql y las fotos: web/img/k/<foto>.webp (grande) y <foto>-t.webp (para las listas), y web/img/ideas/.
La 012 solo pone lo que falta: lo que el encargado cambie después en Gestión no se toca."""
import json, re, subprocess, sys
from multiprocessing import Pool
from pathlib import Path
from PIL import Image

KEBAB, SUPER = Path(sys.argv[1]), Path(sys.argv[2])
RAIZ = Path(__file__).resolve().parent.parent; WEB = RAIZ / 'web'; K = WEB / 'img/k'; IDEAS = WEB / 'img/ideas'
RAMA = 'origin/claude/supermercado-paquetes-17981932436176'
C = json.loads((KEBAB / 'datos/carta.json').read_text()); CARTA = {p['nombre']: p for s in C['carta'] for p in s['productos']}; PACKS = {p['nombre']: p for p in C['packs']}
foto = lambda n: f'img/k/{n}.webp'

# ---------- Lo que se elige igual en muchos platos ----------
SABOR = {n.lower(): t for n, _, t in C['sabores']}
salsa = lambda i, n, f, s: {'id': i, 'nombre': n, 'suma': s, 'foto': foto(f), 'nota': SABOR.get(n.lower())}
BASICAS = [('ketchup', 'Kétchup', 'ketchup'), ('mayonesa', 'Mayonesa', 'mayonesa'), ('salsa-blanca', 'Salsa blanca', 'salsa-blanca'), ('salsa-picante', 'Salsa picante', 'salsa-picante')]
OTRAS = [('alioli', 'Alioli', 's-alioli'), ('barbacoa', 'Barbacoa', 's-barbacoa'), ('argelina', 'Argelina', 's-argelina'), ('samurai', 'Samurái', 's-samurai'), ('andalouse', 'Andalouse', 's-andalouse')]
GRUPOS = [
    ('pan', '¿Cómo lo quieres?', 'elige', 1, 1, False, [{'id': 'pita', 'nombre': 'Pita', 'foto': foto('i-pan')}, {'id': 'rollo', 'nombre': 'Rollo', 'foto': foto('i-tortilla')}]),
    ('bebida', 'Tu bebida', 'elige', 1, 1, False, [{'id': i, 'nombre': n, 'foto': foto(f)} for i, n, f in
        [('coca-cola', 'Coca-Cola', 'lata-coca'), ('fanta', 'Fanta', 'lata-fanta'), ('sprite', 'Sprite', 'lata-sprite'), ('seven-up', 'Seven Up', 'lata-sieteup'), ('nestea', 'Nestea', 'lata-nestea')]]),
    ('sin', '¿Le quitamos algo?', 'quita', 0, 8, False, [{'id': i, 'nombre': n} for i, n in
        [('lechuga', 'Lechuga'), ('tomate', 'Tomate'), ('cebolla', 'Cebolla'), ('lombarda', 'Lombarda'), ('ensalada', 'Ensalada'), ('salsa-blanca', 'Salsa blanca'), ('ketchup', 'Kétchup'), ('salsa-picante', 'Salsa picante')]]),
    ('extras', 'Ponle más', 'extra', 0, 6, True, [{'id': 'queso', 'nombre': 'Queso extra', 'suma': 100, 'foto': foto('queso-extra')}, {'id': 'carne', 'nombre': 'Carne extra', 'suma': 200, 'foto': foto('carne-extra')}]),
    ('salsas', 'Más salsa', 'extra', 0, 6, True, [salsa(*x, 50) for x in BASICAS] + [salsa(*x, 100) for x in OTRAS]),
]
SIN = lambda *solo: {'de': 'sin', 'solo': list(solo)}
TODO = SIN('lechuga', 'tomate', 'cebolla', 'lombarda', 'salsa-blanca', 'ketchup', 'salsa-picante'); VERDE = SIN('lechuga', 'tomate', 'lombarda')
QUESO = {'de': 'extras', 'solo': ['queso']}
def carne(**k):   # ternera=100: un euro más
    n = {'pollo': 'Pollo', 'ternera': 'Ternera', 'kebda': 'Kebda', 'mixto': 'Mixto'}; f = {'pollo': 'i-pollo', 'ternera': 'i-ternera', 'kebda': 'i-kebda', 'mixto': 'carne-extra'}; t = {'kebda': 'Hígado salteado con especias', 'mixto': 'Pollo y ternera'}
    return {'ref': 'carne', 'nombre': '¿De qué?', 'opciones': [{'id': i, 'nombre': n[i], 'suma': s, 'foto': foto(f[i]), **({'nota': t[i]} if i in t else {})} for i, s in k.items()]}
MENU = lambda ref, c=None: {'ref': ref, **({'op': {'carne': [c]}} if c else {})}

# ---------- Secciones: ref, nombre, corto, nota, foto, lo que se ofrece al añadir algo ----------
SECCIONES = [
    ('packs', 'Packs Suhail', 'Packs', 'Kebab, hamburguesa, alitas y bebida, todo junto', 'pack-mix', 'dulces batido-zaza patatas-fritas'),
    ('menus', 'Menús', None, 'Con patatas y bebida', 'menu-kebab-ternera', 'alitas-5 dulces batido-zaza'),
    ('kebabs', 'Kebabs', None, 'En pita o en rollo', 'kebabs', 'patatas-fritas lata alitas-5 dulces'),
    ('box', 'Kebab Box', 'Box', 'La carne sobre patatas, con su bebida', 'box-pollo', 'alitas-5 dulces batido-zaza'),
    ('tacos', 'Tacos franceses', 'Tacos', 'M, L o XL', 'tacos-ll', 'alitas-5 dulces'),
    ('hamburguesas', 'Hamburguesas', None, 'De pollo o de ternera, sencilla o doble', 'hamburguesa-ternera-doble', 'patatas-fritas lata alitas-5 batido-zaza'),
    ('alitas', 'Alitas de pollo', 'Alitas', 'Crujientes, en su cubo', 'alitas-5', 'patatas-fritas lata dulces'),
    ('barbacoa', 'Barbacoa', None, 'Hecho a la parrilla', 'pinchitos-pollo', 'patatas-fritas lata dulces'),
    ('marroqui', 'Especialidad marroquí', 'Marroquí', 'Como en Marruecos', 'harira', 'dulces batido-zaza harira'),
    ('extras', 'Patatas y extras', 'Patatas', None, 'patatas-fritas', ''),
    ('bebidas', 'Bebidas', None, None, 'latas', ''),
]
# destacado = sale en la portada; recomendado = en «Te recomendamos»; novedad = en «Novedades». Todo se cambia en Gestión.
# ---------- Platos: sección, ref, nombre en la carta de la web, opciones y lo demás ----------
P = [
    ('packs', 'pack-pollo', 'Pack Suhail Pollo', [{'de': 'pan', 'nombre': 'El kebab, ¿cómo lo quieres?'}, TODO, 'bebida'], {'usa': ['pollo', 'alitas'], 'etiquetas': ['recomendado']}),
    ('packs', 'pack-ternera', 'Pack Suhail Ternera', [{'de': 'pan', 'nombre': 'El kebab, ¿cómo lo quieres?'}, TODO, {'de': 'bebida', 'nombre': 'Las 2 latas', 'min': 2, 'max': 2, 'repite': True}], {'usa': ['ternera', 'alitas']}),
    ('packs', 'pack-mix', 'Pack Suhail Mix', [{'de': 'pan', 'nombre': 'Los 2 kebabs, ¿cómo los quieres?', 'min': 2, 'max': 2, 'repite': True}, TODO, {'de': 'bebida', 'nombre': 'Las 3 latas', 'min': 3, 'max': 3, 'repite': True}], {'usa': ['pollo', 'patatas', 'alitas'], 'etiquetas': ['destacado']}),
    ('menus', 'menu-kebab', 'Menú kebab', [carne(pollo=0, ternera=100, kebda=0, mixto=100), 'pan', 'bebida', TODO, 'extras', 'salsas'], {'usa': ['patatas'], 'etiquetas': ['destacado'], 'foto': 'menu-kebab-pollo-rollo',
        'fotos': {'carne:pollo': 'menu-kebab-pollo', 'carne:pollo+pan:rollo': 'menu-kebab-pollo-rollo', 'carne:ternera': 'menu-kebab-ternera', 'carne:ternera+pan:pita': 'menu-kebab-ternera-pita', 'carne:kebda': 'menu-kebab-kebda', 'carne:mixto': 'menu-kebab-mixto'}}),
    ('menus', 'menu-plato', 'Menú plato kebab', [carne(pollo=0, ternera=100, kebda=0, mixto=100), 'bebida', SIN('ensalada'), 'extras', 'salsas'], {'usa': ['patatas']}),
    ('menus', 'menu-box', 'Menú kebab box', [carne(pollo=0, ternera=100), 'bebida', SIN('ensalada', 'salsa-blanca', 'ketchup', 'salsa-picante'), 'extras', 'salsas'], {'usa': ['patatas'], 'foto': 'menu-box'}),
    ('menus', 'menu-hamburguesa', 'Menú hamburguesa', [carne(pollo=0, ternera=100), 'bebida', QUESO, 'salsas'], {'usa': ['patatas'], 'foto': 'menu-hamburguesa-ternera', 'fotos': {'carne:pollo': 'menu-hamburguesa-pollo', 'carne:ternera': 'menu-hamburguesa-ternera'}}),
    ('menus', 'menu-hamburguesa-doble', 'Menú hamburguesa doble', [carne(pollo=0, ternera=200), 'bebida', QUESO, 'salsas'], {'usa': ['patatas'], 'foto': 'menu-doble-ternera', 'fotos': {'carne:pollo': 'menu-doble-pollo', 'carne:ternera': 'menu-doble-ternera'}}),
    ('menus', 'menu-alitas', 'Menú alitas de pollo (5 und.)', ['bebida', 'salsas'], {'usa': ['patatas', 'alitas'], 'etiquetas': ['recomendado']}),
    ('menus', 'menu-falafel', 'Menú falafel', ['pan', 'bebida', VERDE, QUESO, 'salsas'], {'usa': ['patatas', 'falafel']}),
    ('menus', 'menu-salchicha', 'Menú salchicha (3 und.)', [carne(pollo=0, ternera=100), 'bebida', 'salsas'], {'usa': ['patatas'], 'foto': 'menu-salchicha-ternera', 'fotos': {'carne:pollo': 'menu-salchicha-pollo', 'carne:ternera': 'menu-salchicha-ternera'}}),
    ('menus', 'menu-pinchito', 'Menú pinchito', [carne(pollo=0, ternera=100), 'bebida', 'salsas'], {'usa': ['patatas'], 'foto': 'menu-pinchito-pollo', 'fotos': {'carne:pollo': 'menu-pinchito-pollo', 'carne:ternera': 'menu-pinchito-ternera'}}),
    ('menus', 'menu-chuletas', 'Menú chuletas de cordero (3 und.)', ['bebida', 'salsas'], {'usa': ['patatas', 'cordero']}),
    ('kebabs', 'kebab-pollo', 'Kebab pollo', ['pan', TODO, 'extras', 'salsas'], {'usa': ['pollo'], 'menu': MENU('menu-kebab', 'pollo'), 'foto': 'kebab-pollo', 'fotos': {'pan:rollo': 'kebab-pollo-rollo'}}),
    ('kebabs', 'kebab-ternera', 'Kebab ternera', ['pan', 'bebida', TODO, 'extras', 'salsas'], {'usa': ['ternera'], 'menu': MENU('menu-kebab', 'ternera'), 'foto': 'kebab-ternera', 'fotos': {'pan:pita': 'kebab-ternera-pita'}}),
    ('kebabs', 'kebab-mixto', 'Kebab mixto', ['pan', 'bebida', TODO, 'extras', 'salsas'], {'usa': ['pollo', 'ternera'], 'menu': MENU('menu-kebab', 'mixto'), 'etiquetas': ['recomendado']}),
    ('kebabs', 'kebab-kebda', 'Kebab kebda', ['pan', 'bebida', VERDE, 'extras', 'salsas'], {'usa': ['kebda'], 'menu': MENU('menu-kebab', 'kebda')}),
    ('kebabs', 'kebab-solo-pollo', 'Pollo solo carne', ['pan', 'extras', 'salsas'], {'usa': ['pollo']}),
    ('kebabs', 'kebab-solo-ternera', 'Ternera solo carne', ['pan', 'bebida', 'extras', 'salsas'], {'usa': ['ternera']}),
    ('kebabs', 'kebab-falafel', 'Falafel', ['pan', 'bebida', VERDE, QUESO, 'salsas'], {'usa': ['falafel'], 'menu': MENU('menu-falafel')}),
    ('box', 'box-pollo', 'Box kebab pollo', ['bebida', SIN('ensalada', 'salsa-blanca', 'ketchup', 'salsa-picante'), 'extras', 'salsas'], {'usa': ['pollo', 'patatas'], 'menu': MENU('menu-box', 'pollo'), 'etiquetas': ['novedad', 'destacado']}),
    ('box', 'box-ternera', 'Box kebab ternera', ['bebida', SIN('ensalada', 'salsa-blanca', 'ketchup'), 'extras', 'salsas'], {'usa': ['ternera', 'patatas'], 'menu': MENU('menu-box', 'ternera'), 'etiquetas': ['novedad']}),
    ('box', 'box-mixto', 'Box kebab mixto', ['bebida', SIN('ensalada', 'salsa-blanca', 'ketchup'), 'extras', 'salsas'], {'usa': ['pollo', 'ternera', 'patatas'], 'etiquetas': ['novedad']}),
    ('box', 'box-kebda', 'Box kebab kebda', ['bebida', SIN('ensalada'), 'extras', 'salsas'], {'usa': ['kebda', 'patatas'], 'etiquetas': ['novedad']}),
    # En la carta de la app desde el principio; en la carta impresa no están. M lleva bebida y L lleva patatas; en menú, las dos cosas
    ('tacos', 'taco-frances', None, [carne(pollo=0, ternera=100),
        {'ref': 'tamano', 'nombre': '¿Qué tamaño?', 'opciones': [{'id': 'm', 'nombre': 'M', 'nota': 'Con bebida'}, {'id': 'l', 'nombre': 'L', 'suma': 100, 'nota': 'Con patatas'}, {'id': 'xl', 'nombre': 'XL', 'suma': 300, 'segun': {'carne:ternera': 400}}]},
        {'ref': 'en-menu', 'nombre': '¿Lo hacemos menú?', 'opciones': [{'id': 'solo', 'nombre': 'Así está bien'}, {'id': 'menu', 'nombre': 'En menú', 'suma': 100, 'segun': {'tamano:xl': 200}, 'nota': 'Con patatas y bebida'}]}],
        {'nombre': 'Taco francés', 'precio': 5, 'foto': 'tacos-ll', 'texto': 'De pollo o de ternera, en tres tamaños. De M a L, por solo 1 € más. Si lleva bebida, la eliges en el mostrador.'}),
    ('hamburguesas', 'hamburguesa-pollo', 'Hamburguesa pollo', [QUESO, 'salsas'], {'usa': ['pollo'], 'menu': MENU('menu-hamburguesa', 'pollo')}),
    ('hamburguesas', 'hamburguesa-pollo-doble', 'Hamburguesa pollo doble', [QUESO, 'salsas'], {'usa': ['pollo'], 'menu': MENU('menu-hamburguesa-doble', 'pollo')}),
    ('hamburguesas', 'hamburguesa-ternera', 'Hamburguesa ternera', [QUESO, 'salsas'], {'usa': ['ternera'], 'menu': MENU('menu-hamburguesa', 'ternera')}),
    ('hamburguesas', 'hamburguesa-ternera-doble', 'Hamburguesa ternera doble', [QUESO, 'salsas'], {'usa': ['ternera'], 'menu': MENU('menu-hamburguesa-doble', 'ternera'), 'etiquetas': ['destacado']}),
    ('alitas', 'alitas-5', 'Alitas, 5 und.', ['salsas'], {'usa': ['alitas'], 'menu': MENU('menu-alitas')}),
    ('alitas', 'alitas-15', 'Alitas, 15 und. con bebida', ['bebida', 'salsas'], {'usa': ['alitas']}),
    ('barbacoa', 'pinchitos-pollo', 'Pinchitos de pollo', ['salsas'], {'usa': ['pollo'], 'etiquetas': ['recomendado']}),
    ('barbacoa', 'pinchitos-ternera', 'Pinchitos de ternera', ['salsas'], {'usa': ['ternera']}),
    ('barbacoa', 'salchichas-pollo', 'Salchicha pollo (3 und.)', ['salsas'], {'usa': ['pollo'], 'menu': MENU('menu-salchicha', 'pollo')}),
    ('barbacoa', 'salchichas-ternera', 'Salchicha ternera (3 und.)', ['salsas'], {'usa': ['ternera'], 'menu': MENU('menu-salchicha', 'ternera')}),
    ('barbacoa', 'chuletas', 'Chuletas de cordero (3 und.)', ['salsas'], {'usa': ['cordero'], 'menu': MENU('menu-chuletas')}),
    ('barbacoa', 'perrito', 'Perrito caliente', [{'ref': 'salsa', 'nombre': '¿Qué salsa le ponemos?', 'opciones': [{'id': i, 'nombre': n, 'foto': foto(f)} for i, n, f in BASICAS] + [{'id': 'ninguna', 'nombre': 'Sin salsa'}]}, QUESO], {}),
    ('marroqui', 'harira', 'Harira', [], {'etiquetas': ['recomendado']}), ('marroqui', 'bisara', 'Bisara', [], {}), ('marroqui', 'pastela', 'Pastela', [], {}), ('marroqui', 'dulces', 'Dulces', [], {}), ('marroqui', 'batido-zaza', 'Batido zaza', [], {}),
    ('extras', 'patatas-fritas', 'Patatas fritas', ['salsas'], {'usa': ['patatas']}), ('extras', 'patatas-deluxe', 'Patatas deluxe', ['salsas'], {}), ('extras', 'aceitunas', 'Aceitunas', [], {}),
    ('extras', 'salsa', None, [{'ref': 'cual', 'nombre': '¿Cuál quieres?', 'opciones': [salsa(*x, 0) for x in BASICAS] + [salsa(*x, 50) for x in OTRAS]}],
        {'nombre': 'Salsa aparte', 'precio': .5, 'foto': 'otras-salsas', 'texto': 'La que más te guste, en su tarrina.', 'fotos': {f'cual:{i}': f for i, _, f in BASICAS + OTRAS}}),
    ('bebidas', 'lata', 'Lata de 330 ml', [{'de': 'bebida', 'nombre': '¿Cuál quieres?'}], {'foto': 'latas', 'fotos': {'bebida:coca-cola': 'lata-coca', 'bebida:fanta': 'lata-fanta', 'bebida:sprite': 'lata-sprite', 'bebida:seven-up': 'lata-sieteup', 'bebida:nestea': 'lata-nestea'}}),
    ('bebidas', 'rostoy', 'Rostoy 330 ml', [], {}), ('bebidas', 'agua-pequena', 'Agua pequeña', [], {}), ('bebidas', 'agua-grande', 'Agua grande, 1,5 l', [], {}), ('bebidas', 'agua-gas', 'Agua con gas', [], {}), ('bebidas', 'monster', 'Monster', [], {}), ('bebidas', 'red-bull', 'Red Bull 250 ml', [], {}),
]

def plato(sec, ref, de, ops, x):
    w = CARTA.get(de) or PACKS.get(de) or {}
    if de and not w: raise SystemExit(f'no está en la carta: {de}')
    precio = x.get('precio', w.get('precio', min((p for _, p in w['op']), default=0) if 'op' in w else None))
    img = x.get('foto') or (w['img'] if isinstance(w.get('img'), str) else None) or w.get('cara')
    for g in ops:   # los precios de la carta y los de las opciones tienen que decir lo mismo
        if isinstance(g, dict) and g.get('ref') == 'carne' and 'op' in w:
            carta = {n.lower(): round(p * 100) for n, p in w['op']}; mios = {o['id']: round(precio * 100) + o['suma'] for o in g['opciones']}
            if carta != mios: raise SystemExit(f'{de}: {carta} no es {mios}')
    lleva = w.get('lleva') if de in PACKS else None
    texto = x.get('texto') or w.get('texto')
    return {'seccion': sec, 'ref': ref, 'nombre': x.get('nombre') or w['nombre'], 'detalle': w.get('que'), 'descripcion': texto, 'foto_url': foto(img), 'fotos': {k: foto(v) for k, v in x.get('fotos', {}).items()},
            'precio_cent': round(precio * 100), 'opciones': ops, 'lleva': lleva or [], 'usa': x.get('usa', []), 'saber': {'t': w['es'][0], 'x': w['es'][1]} if 'es' in w else None, 'etiquetas': x.get('etiquetas', []), 'menu': x.get('menu')}

def recorta(im):       # sin el aire que sobra alrededor: en las listas y en la portada el plato se ve lo más grande posible
    im = im.convert('RGBA'); return im.crop(im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())

def foto_kebab(n):
    de = KEBAB / 'web/img/p'
    if n == 'tacos-ll':
        im = Image.open(WEB / 'img/tacos.jpg'); im.save(K / f'{n}.webp', quality=84, method=6); im.resize((440, round(440 * im.height / im.width)), Image.LANCZOS).save(K / f'{n}-t.webp', quality=82, method=6); return
    g = de / f'{n}-g.webp'; t = recorta(Image.open(g if g.exists() else de / f'{n}-t.webp')); chica = t.copy(); chica.thumbnail((440, 400), Image.LANCZOS)
    chica.save(K / f'{n}-t.webp', quality=80, alpha_quality=80, method=6)
    if not g.exists(): return t.save(K / f'{n}.webp', quality=88, alpha_quality=90, method=6)
    im = t.copy(); im.thumbnail((960, 800), Image.LANCZOS)
    for q in (80, 74, 68, 62, 56):      # ninguna pasa de 85 KB
        im.save(K / f'{n}.webp', quality=q, alpha_quality=80, method=6)
        if (K / f'{n}.webp').stat().st_size < 85000: break

def fotos_kebab(usadas):
    K.mkdir(parents=True, exist_ok=True)
    with Pool() as p: p.map(foto_kebab, sorted(usadas))

def git(f): return subprocess.run(['git', '-C', str(SUPER), 'show', f'{RAMA}:{f}'], capture_output=True, check=True).stdout

def main():
    platos = [plato(*x) for x in P]; refs = {p['ref'] for p in platos}
    secs = [{'ref': r, 'nombre': n, 'corto': c, 'nota': t, 'foto_url': foto(f), 'tipo': 'familia', 'refs': [], 'combina': x.split()} for r, n, c, t, f, x in SECCIONES]
    grupos = [dict(zip(('ref', 'nombre', 'tipo', 'min', 'max', 'repite', 'opciones'), g)) for g in GRUPOS]
    for p in platos:
        if p['menu'] and p['menu']['ref'] not in refs: raise SystemExit(p)
    for s in secs:
        if not set(s['combina']) <= refs: raise SystemExit(s)
    todo = json.dumps([platos, secs, grupos], ensure_ascii=False); fotos_kebab(set(re.findall(r'img/k/([\w-]+)\.webp', todo)) | {'kebab-pollo-dos', 'i-plato', 'i-box'})
    # el súper: las familias que ya se hicieron (herramientas/productos.py) y las ideas con su foto
    js = subprocess.run(['git', '-C', str(RAIZ), 'show', 'd1cdb64:web/js/productos.js'], capture_output=True, text=True, check=True).stdout
    fam = json.loads(re.sub(r',\s*\]\s*$', ']', js[js.index('const FAMILIAS = ') + 17:js.rindex(']') + 1])); hay = {p[0] for f in fam for p in f['productos']}
    ssecs = [{'ref': f['id'], 'nombre': f['nombre'], 'corto': f['corto'] if f['corto'] != f['nombre'] else None, 'nota': None, 'foto_url': f"img/productos/f-{f['id']}.webp", 'tipo': 'familia', 'refs': [], 'combina': []} for f in fam]
    IDEAS.mkdir(parents=True, exist_ok=True)
    for j in json.loads(git('data/supermercado.json'))['juntos']:
        t = [x for x in j['paquetes'] if x in hay]; f = f"public/img/super/platos/{j['id']}"
        try: grande, chica = git(f + '-1000.webp'), git(f + '-500.webp')
        except subprocess.CalledProcessError: continue      # sin foto del plato, no sale
        if len(t) < 3: continue
        (IDEAS / f"{j['id']}-ll.webp").write_bytes(grande); (IDEAS / f"{j['id']}-ll-t.webp").write_bytes(chica)
        ssecs.append({'ref': 'idea-' + j['id'], 'nombre': j['titulo'], 'corto': None, 'nota': None, 'foto_url': f"img/ideas/{j['id']}-ll.webp", 'tipo': 'conjunto', 'refs': t, 'combina': []})
    TE = set('6111094000013 6009880127726 022644006354 6251136032067 6281016210124 6194055500272 3664887000118 8436579820053'.split())      # «Te recomendamos», de principio: cuscús, dátiles, café, hummus, maamoul, harissa, té y pan. Se cambia en Gestión
    sprods = [{'seccion': f['id'], 'ref': c, 'nombre': n, 'detalle': d or None, 'foto_url': f'img/productos/{c}.webp', 'etiquetas': ['recomendado'] if c in TE else []} for f in fam for c, n, d in f['productos']]
    if sum(1 for p in sprods if p['etiquetas']) != len(TE): raise SystemExit('Falta un recomendado')
    for n in subprocess.run(['git', '-C', str(RAIZ), 'ls-tree', '--name-only', 'd1cdb64', 'web/img/productos/'], capture_output=True, text=True, check=True).stdout.split():
        o = RAIZ / n; o.parent.mkdir(parents=True, exist_ok=True); o.write_bytes(subprocess.run(['git', '-C', str(RAIZ), 'show', f'd1cdb64:{n}'], capture_output=True, check=True).stdout)

    j = lambda filas: '[\n' + ',\n'.join('  ' + json.dumps({k: v for k, v in f.items() if v not in (None, [], {}, False) or k in ('min', 'max', 'repite')}, ensure_ascii=False) for f in filas) + '\n]'
    SEC = "insert into cat_secciones(negocio, ref, nombre, corto, nota, foto_url, tipo, refs, combina, orden)\nselect '{0}', x->>'ref', x->>'nombre', x->>'corto', x->>'nota', x->>'foto_url', coalesce(x->>'tipo', 'familia'),\n  array(select jsonb_array_elements_text(coalesce(x->'refs', '[]'))), array(select jsonb_array_elements_text(coalesce(x->'combina', '[]'))), k * 10\nfrom jsonb_array_elements($cat${1}$cat$::jsonb) with ordinality z(x, k) on conflict (negocio, ref) do nothing;\n"
    PRO = "insert into cat_productos(negocio, seccion, ref, nombre, detalle, descripcion, foto_url, fotos, precio_cent, opciones, lleva, usa, saber, etiquetas, menu, orden)\nselect '{0}', x->>'seccion', x->>'ref', x->>'nombre', x->>'detalle', x->>'descripcion', x->>'foto_url', coalesce(x->'fotos', '{{}}'), (x->>'precio_cent')::int, coalesce(x->'opciones', '[]'),\n  array(select jsonb_array_elements_text(coalesce(x->'lleva', '[]'))), array(select jsonb_array_elements_text(coalesce(x->'usa', '[]'))), x->'saber', array(select jsonb_array_elements_text(coalesce(x->'etiquetas', '[]'))), x->'menu', k * 10\nfrom jsonb_array_elements($cat${1}$cat$::jsonb) with ordinality z(x, k) on conflict (negocio, ref) do nothing;\n"
    sql = f"""-- CLUB SUHAIL - 012: el catálogo. La carta del Kebab ({len(platos)} platos, con sus opciones) y las familias del Supermercado ({len({p['ref'] for p in sprods})} productos, sin precio: el encargado no los ha dado).
-- La escribe herramientas/catalogo.py. Solo pone lo que falta: si se vuelve a aplicar, lo que el encargado haya cambiado en Gestión se queda como está.
-- Los precios son los del local (carta impresa). El kebab de pollo va sin bebida (encargado, 24-12-2026). Alérgenos: sin poner hasta que él los dé.
begin;
insert into cat_grupos(negocio, ref, nombre, tipo, min, max, repite, opciones)
select 'kebab', x->>'ref', x->>'nombre', x->>'tipo', (x->>'min')::int, (x->>'max')::int, (x->>'repite')::boolean, x->'opciones'
from jsonb_array_elements($cat${j(grupos)}$cat$::jsonb) x on conflict (negocio, ref) do nothing;
{SEC.format('kebab', j(secs))}{PRO.format('kebab', j(platos))}{SEC.format('supermercado', j(ssecs))}{PRO.format('supermercado', j(sprods))}commit;
"""
    (RAIZ / 'supabase/migrations/012_catalogo.sql').write_text(sql)
    print(len(platos), 'platos,', len(secs), 'secciones,', len(sprods), 'productos,', len(ssecs), 'familias e ideas')

main()
