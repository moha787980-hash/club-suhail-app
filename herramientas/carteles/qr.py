"""Hace el QR de cada cartel (qr-kebab.svg y qr-super.svg) o lee los que salen en un PDF ya hecho.
Uso:  python3 herramientas/carteles/qr.py hace        (pide segno: pip install segno)
      python3 herramientas/carteles/qr.py lee x.pdf   (pide zxing-cpp, Pillow y pdftoppm)"""
import subprocess, sys, tempfile
from pathlib import Path

AQUI = Path(__file__).resolve().parent
QR = {'kebab': 'https://clubsuhail.com/kebab.html#tarjeta', 'super': 'https://clubsuhail.com/#super'}


def contorno(m):
    """Un solo trazado con el borde de cada mancha. Cuadro a cuadro, al ampliar el PDF se verían rayitas blancas entre uno y otro."""
    n = len(m); negro = lambda x, y: 0 <= x < n and 0 <= y < n and m[y][x]; sale = {}
    for y in range(n):
        for x in range(n):
            if not m[y][x]: continue
            for fuera, a, b in ((not negro(x, y - 1), (x, y), (x + 1, y)), (not negro(x + 1, y), (x + 1, y), (x + 1, y + 1)), (not negro(x, y + 1), (x + 1, y + 1), (x, y + 1)), (not negro(x - 1, y), (x, y + 1), (x, y))):
                if fuera: sale.setdefault(a, []).append(b)
    d = ''
    while sale:
        a = ini = next(iter(sale)); antes = None; t = [a]
        while True:
            v = sale[a]; k = 0
            if len(v) > 1 and antes: k = next(i for i, b in enumerate(v) if (antes[0] * (b[1] - a[1]) - antes[1] * (b[0] - a[0])) > 0)   # donde se tocan dos por la esquina, cada uno sigue por su lado
            b = v.pop(k); antes = (b[0] - a[0], b[1] - a[1]); a = b
            if not v: del sale[t[-1]]
            if a == ini: break
            t.append(a)
        g = [p for i, p in enumerate(t) if (p[0] - t[i - 1][0]) * (t[(i + 1) % len(t)][1] - p[1]) != (p[1] - t[i - 1][1]) * (t[(i + 1) % len(t)][0] - p[0])]   # solo las esquinas
        d += 'M' + 'L'.join(f'{x + 4} {y + 4}' for x, y in g) + 'z'
    return d


def hace():
    import segno
    for n, url in QR.items():
        m = [list(map(bool, f)) for f in segno.make(url, error='h', micro=False, boost_error=False).matrix]; t = len(m) + 8   # 4 cuadros de blanco por cada lado, que es lo que pide la norma
        (AQUI / f'qr-{n}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {t} {t}"><title>{url}</title><path fill="#fff" d="M0 0h{t}v{t}H0z"/><path d="{contorno(m)}"/></svg>\n'); print(f'qr-{n}.svg: {url} ({len(m)} × {len(m)} cuadros)')


def lee(pdf):
    import zxingcpp
    from PIL import Image
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(['pdftoppm', '-r', '150', '-png', pdf, f'{t}/p'], check=True)
        for f in sorted(Path(t).iterdir()):
            for q in zxingcpp.read_barcodes(Image.open(f)): print(q.text)


if __name__ == '__main__': lee(sys.argv[2]) if sys.argv[1:2] == ['lee'] and len(sys.argv) == 3 else hace() if sys.argv[1:] == ['hace'] else sys.exit(__doc__)
