"""Lo que pasa.sh y app.sh no pueden mirar solos. Lo llaman ellos:
  mira.py donde <lo que escribió Maestro> <carpeta del recorrido> <salida>   → en una línea, dónde se paró y qué había en la pantalla
  mira.py foto <imagen> <número de la tarjeta>                               → BIEN, MAL u OJO: si el QR y las barras de la foto son los de esa tarjeta"""
import json, os, re, sys


def pantalla(carpeta):   # los textos que veía Maestro donde falló: los guarda en screen-hierarchy/step-NNN-….json
    A = [os.path.join(d, f) for d, _, F in os.walk(carpeta) if os.path.basename(d) == 'screen-hierarchy' for f in F if f.endswith('.json')]
    if not A: return []
    with open(max(A, key=lambda f: int((re.search(r'step-(\d+)', os.path.basename(f)) or [0, 0])[1])), encoding='utf-8') as f: raiz = json.load(f)
    marco = lambda n: [int(x) for x in re.findall(r'-?\d+', (n.get('attributes') or {}).get('bounds') or '')]
    alto = next((b[3] for b in map(marco, [raiz] + (raiz.get('children') or [])) if len(b) == 4 and b[3] > 300), 9999); T = []
    def baja(n):
        a, b = n.get('attributes') or {}, marco(n)
        if len(b) == 4 and b[2] > b[0] and b[3] > b[1] and b[1] < alto and b[3] > 0:
            t = ' '.join((a.get('text') or a.get('accessibilityText') or a.get('title') or a.get('hintText') or '').split())
            if t and t not in T: T.append(t)
        for h in n.get('children') or []: baja(h)
    baja(raiz); return T


def ultima(carpeta):   # la última captura que hizo el recorrido: por su archivo, que en lo escrito puede poner «${P}-2-…»
    F = [os.path.join(d, f) for d, _, A in os.walk(carpeta) if os.path.basename(d) == 'takeScreenshot' for f in A if f.endswith('.png')]
    return os.path.basename(max(F, key=lambda f: (os.path.getmtime(f), f)))[:-4] if F else ''


def donde(salida, carpeta, codigo):
    with open(salida, encoding='utf-8', errors='replace') as f: L = [x.rstrip() for x in f if x.strip()]
    i = next((i for i, x in enumerate(L) if x.endswith('... FAILED')), None)   # la primera es la de más adentro: las de fuera («Run flow…») fallan después
    # las órdenes salen como están escritas («${SALE}»); el motivo, unas líneas más abajo, ya con su valor
    m = next((m for x in L[i or 0:] for m in [re.match(r'(Assertion is false|Element not found|No visible element found): (?:Text matching regex: )?(.*)', x.strip())] if m), None)
    if codigo in ('142', '14'):
        ult = [x.strip() for x in L if '...' in x]; que = 'se acabó su tiempo' + ((' en «' if ult[-1].endswith('...') else ' después de «') + ult[-1].split('...')[0] + '»' if ult else ' sin que Maestro llegara a empezar')
    elif i is None: que = 'Maestro no pudo empezar: ' + (' · '.join(x.strip() for x in L[-3:])[:300] or 'no escribió nada')
    else:
        q = re.sub(r'^"(.*)"', r'«\1»', re.sub(r' is (not )?visible$', '', m[2])) if m else ''; q = q if q.startswith('«') else f'«{q}»'
        que = (f'en «{L[i].strip()[:-len("... FAILED")]}»' if not m else f'no encuentra dónde tocar {q}' if m[1].startswith('Element') else f'baja y no llega a {q}' if m[1].startswith('No') else f'no se quita {q}' if m[2].endswith(' is not visible') else f'no sale {q}')
        if ultima(carpeta): que += f', después de la captura {ultima(carpeta)}'
    T = [] if codigo in ('142', '14') else pantalla(carpeta)   # si lo cortó el reloj, lo guardado es de antes
    if T: que += ' · en pantalla: ' + ' | '.join(t[:60] for t in T[:14])
    return ' '.join(que.split())


def foto(imagen, numero):
    if not numero: return 'OJO: hay una foto nueva, pero no se sabe qué número tiene que llevar'
    try:
        import zxingcpp; from PIL import Image
    except ImportError as e: return f'OJO: hay una foto nueva, sin comprobar sus códigos ({e})'
    with Image.open(imagen) as i: tam, C = f'{i.width}×{i.height}', zxingcpp.read_barcodes(i.convert('RGB'))
    if not C: return f'MAL: hay una foto nueva ({tam}), pero no se lee ningún código en ella'
    dice = ' y '.join(f'{str(c.format).split(".")[-1]} {c.text}' for c in C)
    return (f'BIEN: foto de {tam} con {dice}, el número de su tarjeta' if all(c.text == numero for c in C) else f'MAL: la foto lleva {dice}, y la tarjeta es {numero}')


if __name__ == '__main__': print({'donde': donde, 'foto': foto}[sys.argv[1]](*sys.argv[2:]))
