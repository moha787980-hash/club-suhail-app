# Saca los iconos y el logo de la entrada de los dibujos grandes de app-movil/iconos. Uso: python3 iconos.py   (pide Pillow)
from pathlib import Path
from PIL import Image
AQUI = Path(__file__).resolve().parent; ALTO = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for tienda in ('supermercado', 'kebab'):
    de = AQUI.parent / 'iconos' / tienda; res = AQUI / 'app/src' / tienda / 'res'
    logo, fondo, junto = (Image.open(de / f'icon-{x}.png') for x in ('foreground', 'background', 'only'))
    solo = logo.crop(logo.getbbox())
    for d, n in ALTO.items():
        for c in ('mipmap', 'drawable'): (res / f'{c}-{d}').mkdir(parents=True, exist_ok=True)
        logo.resize((round(108 * n),) * 2, Image.LANCZOS).save(res / f'mipmap-{d}/ic_logo.webp', lossless=True)   # Android 8 en adelante: él pone la forma
        junto.resize((round(48 * n),) * 2, Image.LANCZOS).save(res / f'mipmap-{d}/ic_launcher.webp', lossless=True)
        ancho = round(232 * n); solo.resize((ancho, round(solo.height * ancho / solo.width)), Image.LANCZOS).save(res / f'drawable-{d}/logo.webp', lossless=True)
    (res / 'values').mkdir(exist_ok=True); (res / 'values/icono.xml').write_text('<resources><color name="icono">#%02X%02X%02X</color></resources>\n' % fondo.convert('RGB').getpixel((9, 9)))
