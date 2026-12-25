"""Familias y fotos de los productos de la app del Supermercado. Salen de la web (suhail-web, que es privada): data/supermercado.json y public/img/super/envases.
Uso: python3 herramientas/productos.py <carpeta de suhail-web>      (necesita Pillow)
Escribe web/js/productos.js, copia las fotos a web/img/productos/<código>.webp y hace la portada de cada familia, f-<id>.webp, con algunos de sus paquetes."""
import json, shutil, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

WEB, APP = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / 'web'
FOTOS, SALE = WEB / 'public/img/super/envases', APP / 'img/productos'

# Las familias, en el orden de la app: apartado de la web, nombre (vacío: el de la web) y los paquetes de su portada, de izquierda a derecha
FAMILIAS = [
    ('te', '', '8050880510283 6217000144021 022644006354'),
    ('datiles', '', '8410564018007 6009880127726 6213088525042'),
    ('especias', '', '6251136006976 6194055500272 8423792021084 011210115644'),
    ('cuscus', '', '6111012201027 6111094000013 6111094000273'),
    ('frutos-secos', '', '8410564004079 8410564023933 8410199013026 8410564008251'),
    ('aceitunas', '', 'aceitunas-morunas 8411578270115 aceitunas-negras'),
    ('dulces', '', '8425197712024 8414606865840 80310891'),
    ('hummus', '', '5285001400096 6210241395139 6251136006945'),
    ('arroz', '', '8697449904444 8410324223412 8410693116223'),
    ('conservas', '', '8420309600244 8410000814941 6111021090100 8410066000074'),
    ('pan', '', '6111184000213 8436579820053 8715000998630'),
    ('reposteria', '', '6111180006059 8711100080060 5410350310240 84100559'),
    ('lacteos', '', '8437005045545 8410259102158 5760466923743'),
    ('refrescos', '', '5061013946360 3124480184344 8410494300050 5449000000088 8435068852445'),
    ('zumos', '', '8410128891169 4000177155417 8410261775081 84117205 8410810009865'),
    ('agua', '', '8437002460044 8410728180120 8414493960031 8429359001452'),
    ('aceite', '', '8415001321030 8437009817018 8424536936862 6111184001661'),
    ('hierbas', 'Semillas', 'sesamo-dorado hinojo-en-grano sesamo'),
    ('casa', '', '8014002000748 8410436463836 4015400917304 8433295058753 8413329070098'),
]
# No están en las listas de la tienda: se ponen cuando el encargado diga que los vende (y entonces «Semillas» vuelve a ser «Hierbas y semillas»)
FUERA = {'hierbabuena', 'cilantro', 'perejil', 'aceitunas-verdes'}
# En la web, las neveras y la estantería de refrescos son dos apartados con casi lo mismo; aquí van juntos. Y las aceitunas de lata, con las aceitunas
JUNTA = {'refrescos': ['refrescos', 'frias'], 'aceitunas': ['aceitunas', 'aceite']}
SOLO = {'refrescos': lambda c, d: c not in d['zumos'], 'aceitunas': lambda c, d: c in d['aceitunas'] or c == '8411578270115', 'aceite': lambda c, d: c != '8411578270115'}

def portada(codigos, ancho=600, alto=384):
    """Los paquetes de pie, uno al lado de otro y el del centro delante, sobre fondo transparente."""
    suelo, centro, piezas = round(alto * .94), (len(codigos) - 1) // 2, []
    for i, c in enumerate(codigos):
        im = Image.open(FOTOS / f'{c}.webp').convert('RGBA'); im = im.crop(im.getbbox()); a = im.width / im.height
        h = alto * .86 * (1 if i == centro else .86) * (1 if a < .9 else .82 if a < 1.15 else .6); piezas.append((im, h * a, h))
    solape = alto * .01; total = sum(w for _, w, _ in piezas) - solape * (len(piezas) - 1); k = min(1, ancho * .93 / total); x = (ancho - total * k) / 2; sitio = []
    for im, w, h in piezas: sitio.append((im, x, w * k, h * k)); x += (w - solape) * k
    fondo = Image.new('RGBA', (ancho, alto), (0, 0, 0, 0)); sombra = Image.new('L', (ancho, alto), 0); d = ImageDraw.Draw(sombra)
    for _, x, w, _ in sitio: d.ellipse((x + w * .04, suelo - alto * .02, x + w * .96, suelo + alto * .012), fill=120)
    fondo.paste((27, 35, 51, 255), (0, 0), sombra.filter(ImageFilter.GaussianBlur(alto * .01)))
    for i in sorted(range(len(sitio)), key=lambda i: -abs(i - centro)):
        im, x, w, h = sitio[i]; fondo.alpha_composite(im.resize((round(w), round(h)), Image.LANCZOS), (round(x), round(suelo - h)))
    return fondo

def main():
    web = json.loads((WEB / 'data/supermercado.json').read_text())['pasillos']; de = {p['id']: p for p in web}; codigos = {k: {x[0] for x in p['paquetes']} for k, p in de.items()}
    SALE.mkdir(parents=True, exist_ok=True); lineas, puestos = [], set()
    for id_, nombre, delante in FAMILIAS:
        lista = {}
        for origen in JUNTA.get(id_, [id_]):
            for c, n, t, *_ in de[origen]['paquetes']:
                if c not in FUERA and SOLO.get(id_, lambda *_: True)(c, codigos): lista.setdefault(c, [c, n, t])
        for c in lista:
            if c not in puestos: shutil.copyfile(FOTOS / f'{c}.webp', SALE / f'{c}.webp'); puestos.add(c)
        assert all(c in lista for c in delante.split()), f'la portada de {id_} lleva algo que no está en su familia'
        portada(delante.split()).save(SALE / f'f-{id_}.webp', quality=84, alpha_quality=90, method=6)
        lineas.append('  ' + json.dumps({'id': id_, 'nombre': nombre or de[id_]['nombre'], 'corto': nombre or de[id_]['corto'], 'productos': list(lista.values())}, ensure_ascii=False, separators=(',', ':')))
    sobran = set(de) - {f[0] for f in FAMILIAS} - {o for l in JUNTA.values() for o in l}; assert not sobran, f'apartados de la web sin poner: {sobran}'
    (APP / 'js/productos.js').write_text('/* Los productos del Supermercado por familias: [código, nombre, tamaño]. Fotos: img/productos/<código>.webp; portada de la familia: f-<id>.webp.\n'
        '   Lo escribe herramientas/productos.py con la lista de la web. Sin precios: el encargado no los ha dado. */\nconst FAMILIAS = [\n' + ',\n'.join(lineas) + '\n];\n')
    print(len(lineas), 'familias,', len(puestos), 'productos')
    de_mas = sorted(x.name for x in SALE.iterdir() if x.stem not in puestos | {f'f-{f[0]}' for f in FAMILIAS})
    if de_mas: print('Fotos que ya no se usan (no las borra este programa):', *de_mas)

main()
