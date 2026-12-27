"""Números de tarjeta del Kebab para dar en el móvil: 963 + 9 cifras al azar + la de control, como un código EAN-13.
Se cargan los mismos en dos sitios: en el kiosco (lo hace la empresa que lo lleva) y en Gestión, Tarjetas. La app reparte de esos y nunca se inventa uno: el kiosco no lo conocería.
Uso:  python3 herramientas/numeros.py <cuántos> <carpeta de salida> [lista de las que ya hay: .csv, .txt o .xlsx]
Escribe Numeros-tarjetas-movil.csv y Numeros-tarjetas-movil.xlsx. Esos dos archivos no se suben nunca: este repositorio lo puede ver cualquiera."""
import csv, re, secrets, sys, zipfile
from pathlib import Path

NOMBRE = 'Numeros-tarjetas-movil'
miles = lambda n: f'{n:,}'.replace(',', '.')


def control(doce):
    """La última cifra de un EAN-13: las de los sitios pares pesan 3, y la suma de todo acaba en cero."""
    return str(-sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(doce)) % 10)


def hechas(ruta):
    """Los números que ya hay. Vale con espacios («9 635376 751822»), con más columnas y en Excel."""
    if not Path(ruta).is_file(): sys.exit(f'No encuentro la lista {ruta}')
    if zipfile.is_zipfile(ruta):
        with zipfile.ZipFile(ruta) as z: t = '\n'.join(re.sub(r'<[^>]+>', '\n', z.read(n).decode('utf-8', 'replace')) for n in z.namelist() if re.match(r'xl/(sharedStrings|worksheets/[^/]+)\.xml$', n))
    else: t = Path(ruta).read_bytes().decode('utf-8', 'replace').replace('\0', '')
    if re.search(r'9[.,]63\d*\s*E\+?12', t, re.I): sys.exit(f'{ruta}: Excel ha estropeado los números de esa lista (los ha escrito como 9,63E+12). Hace falta la original.')
    n = {re.sub(r'\D', '', x) for x in re.findall(r'(?<!\d)9[ .-]?6[ .-]?3(?:[ .-]?\d){10}(?!\d)', t)}
    return n or sys.exit(f'{ruta}: ahí no hay ningún número de tarjeta del Kebab (13 cifras que empiezan por 963).')


def nuevos(cuantos, ya=()):
    """secrets y no random: quien sepa un número puede copiar esa tarjeta, así que no se tienen que poder adivinar."""
    n = set()
    while len(n) < cuantos:
        d = f'963{secrets.randbelow(10 ** 9):09d}'; x = d + control(d)
        if x not in ya: n.add(x)
    return sorted(n)


def excel(ruta, numeros):
    """Un .xlsx mínimo, con los números escritos como texto y las casillas en formato «Texto»: como número, Excel enseña 9,63E+12 y al guardarlo los pierde.
    Los textos van en su tabla aparte, como los guarda el propio Excel: dentro de la casilla (inlineStr) hay visores de móvil que no los enseñan."""
    S = 'http://schemas.openxmlformats.org/'; M = f'xmlns="{S}spreadsheetml/2006/main"'; R = f'{S}officeDocument/2006/relationships'; P = f'{S}package/2006/'; T = 'application/vnd.openxmlformats-'
    rel = lambda l: f'<Relationships xmlns="{P}relationships">' + ''.join(f'<Relationship Id="rId{i}" Type="{R}/{t}" Target="{d}"/>' for i, (t, d) in enumerate(l, 1)) + '</Relationships>'
    textos = ['Número', *numeros]; fin = len(textos)
    partes = {
        '[Content_Types].xml': f'<Types xmlns="{P}content-types"><Default Extension="rels" ContentType="{T}package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
            + ''.join(f'<Override PartName="/xl/{p}.xml" ContentType="{T}officedocument.spreadsheetml.{t}+xml"/>' for p, t in [('workbook', 'sheet.main'), ('worksheets/sheet1', 'worksheet'), ('styles', 'styles'), ('sharedStrings', 'sharedStrings')]) + '</Types>',
        '_rels/.rels': rel([('officeDocument', 'xl/workbook.xml')]),
        'xl/workbook.xml': f'<workbook {M} xmlns:r="{R}"><sheets><sheet name="Tarjetas" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels': rel([('worksheet', 'worksheets/sheet1.xml'), ('styles', 'styles.xml'), ('sharedStrings', 'sharedStrings.xml')]),
        # 49 es el formato «Texto» de Excel. El segundo estilo es el mismo, en negrita, para el título
        'xl/styles.xml': f'<styleSheet {M}><fonts count="2"><font><sz val="12"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="12"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
            '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        'xl/sharedStrings.xml': f'<sst {M} count="{fin}" uniqueCount="{fin}">' + ''.join(f'<si><t>{x}</t></si>' for x in textos) + '</sst>',
        # ignoredErrors: sin eso, Excel pone un aviso en cada casilla y ofrece «Convertir en número», que es lo que los estropea
        'xl/worksheets/sheet1.xml': f'<worksheet {M}><dimension ref="A1:A{fin}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="20" style="1" customWidth="1"/></cols><sheetData>'
            + ''.join(f'<row r="{i}"><c r="A{i}" s="{1 if i > 1 else 2}" t="s"><v>{i - 1}</v></c></row>' for i in range(1, fin + 1)) + f'</sheetData><ignoredErrors><ignoredError sqref="A1:A{fin}" numberStoredAsText="1"/></ignoredErrors></worksheet>'}
    with zipfile.ZipFile(ruta, 'x', zipfile.ZIP_DEFLATED) as z:
        for n, t in partes.items(): z.writestr(n, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + t)


def main(cuantos=None, carpeta=None, lista=None):
    if not carpeta or not re.fullmatch(r'[1-9]\d{0,4}|100000', cuantos): sys.exit(__doc__)
    d = Path(carpeta).resolve(); csv_, xlsx = d / f'{NOMBRE}.csv', d / f'{NOMBRE}.xlsx'
    if any((p / '.git').exists() for p in (d, *d.parents)): sys.exit(f'{d} está dentro de un repositorio, y estos números no se pueden subir. Elige otra carpeta.')
    if csv_.exists() or xlsx.exists(): sys.exit(f'En {d} ya hay números hechos. No los piso: puede que ya estén cargados en el kiosco. Elige otra carpeta.')
    ya = hechas(lista) if lista else set(); n = nuevos(int(cuantos), ya); d.mkdir(parents=True, exist_ok=True)
    # Con título: si el programa que los carga se salta la primera línea, que no se pierda una tarjeta. Gestión también se lo salta
    with open(csv_, 'x', newline='', encoding='ascii') as f: csv.writer(f).writerows([['Numero'], *([x] for x in n)])
    excel(xlsx, n)
    print(f'{miles(len(n))} números nuevos, todos distintos' + (f' y ninguno de los {miles(len(ya))} que ya había.' if ya else '. Sin lista de las que ya hay: no se han comparado con ninguna.') + f'\n  {csv_}\n  {xlsx}'
          '\nCarga los mismos en el kiosco y en Gestión, Tarjetas.\nNO los subas al repositorio, que lo puede ver cualquiera: quien sepa un número puede copiar esa tarjeta.')


if __name__ == '__main__': main(*sys.argv[1:4])
