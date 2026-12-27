"""Hace imagenes.ts: el logo y el icono de las dos tiendas para el pase de Apple, metidos en un módulo porque una función de Supabase se despliega sin archivos sueltos.
Solo se repite si cambia el logo. Uso, desde la raíz del proyecto y con Pillow: python3 supabase/functions/cartera/imagenes.py
El logo es el mismo de web/img, sacado de los iconos grandes de app-movil: tienen más resolución y el borde limpio, y en la tarjeta se nota."""
import base64, io
from pathlib import Path
from PIL import Image, ImageChops

AQUI = Path(__file__).resolve().parent; ICONOS = AQUI.parents[2] / 'app-movil/iconos'
LOGO, ICONO = 50, 38   # puntos de alto. Apple da al logo 160 × 50 como mucho y al icono 38 × 38; cada uno va en tres tamaños: a 1, 2 y 3 píxeles por punto
HUELLA = lambda i: i.point(lambda v: 255 if v > 8 else 0).getbbox()


def png(i, colores):   # con 256 colores pesa la cuarta parte, y a este tamaño no se distingue
    o = io.BytesIO(); i.quantize(256, colores, kmeans=4, dither=Image.Dither.NONE).save(o, 'PNG', optimize=True); return base64.b64encode(o.getvalue()).decode()


def tienda(carpeta):
    logo = Image.open(ICONOS / carpeta / 'icon-foreground.png').convert('RGBA'); logo = logo.crop(HUELLA(logo.getchannel('A')))
    # el icono sale muy pequeño: se recorta el fondo que sobra, para que el logo ocupe casi todo el ancho
    icono = Image.open(ICONOS / carpeta / 'icon-only.png').convert('RGB'); a, b, c, d = HUELLA(ImageChops.difference(icono, Image.new('RGB', icono.size, icono.getpixel((0, 0)))).convert('L'))
    lado = round((c - a) / .9); x, y = (a + c - lado) // 2, (b + d - lado) // 2; icono = icono.crop((x, y, x + lado, y + lado)); r = {}
    for p, cola in ((1, ''), (2, '@2x'), (3, '@3x')):
        r[f'icon{cola}.png'] = png(icono.resize((ICONO * p, ICONO * p), Image.Resampling.LANCZOS), Image.Quantize.MEDIANCUT)
        r[f'logo{cola}.png'] = png(logo.resize((round(logo.width * LOGO * p / logo.height), LOGO * p), Image.Resampling.LANCZOS), Image.Quantize.FASTOCTREE)
    return r


if __name__ == '__main__':
    t = '// Hecho por imagenes.py: no se cambia a mano. El logo y el icono de cada tienda en los tamaños que pide Apple, en base64\nexport const IMAGENES: Record<"kebab" | "super", Record<string, string>> = {\n'
    for ref, carpeta in (('kebab', 'kebab'), ('super', 'supermercado')): t += f'  {ref}: {{\n' + ''.join(f'    "{n}": "{b}",\n' for n, b in tienda(carpeta).items()) + '  },\n'
    (AQUI / 'imagenes.ts').write_text(t + '};\n'); print(f'imagenes.ts: {len(t) // 1024} KB')
