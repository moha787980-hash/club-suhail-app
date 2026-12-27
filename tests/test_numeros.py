"""Prueba de herramientas/numeros.py: los números de tarjeta para dar en el móvil (Kebab), su .csv, su Excel, y que la base los carga y la app los da.
Trabaja en una carpeta de usar y tirar: dentro del repositorio no queda nada. Uso: sh tests/reset_db.sh && python3 tests/test_numeros.py"""
import csv, importlib.util, os, re, subprocess, sys, tempfile, uuid, zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
import psycopg2
sys.dont_write_bytecode = True
RAIZ = Path(__file__).resolve().parent.parent; GUION = RAIZ / 'herramientas/numeros.py'; NOMBRE = 'Numeros-tarjetas-movil'; DSN = "host=/tmp port=5499 user=postgres dbname=" + os.environ.get("BD", "club")
ok = fails = 0
def check(n, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)
def corre(*a): r = subprocess.run([sys.executable, '-B', str(GUION), *map(str, a)], capture_output=True, text=True); return r.returncode, r.stdout + r.stderr
def restos(): return [x for x in subprocess.run(['git', '-C', str(RAIZ), 'status', '--porcelain', '--ignored'], capture_output=True, text=True).stdout.splitlines() if re.search('umeros|herramientas/__pycache__', x)]
# La cifra de control, contada de otra manera que en el guion: con ella incluida, las de los sitios impares más tres veces las de los pares acaba en cero
bueno = lambda n: bool(re.fullmatch(r'963[0-9]{10}', n)) and (sum(map(int, n[0::2])) + 3 * sum(map(int, n[1::2]))) % 10 == 0
lee = lambda d: [x[0] for x in csv.reader((d / f'{NOMBRE}.csv').read_text().splitlines())]
def excel(d):   # lo que hay en cada casilla, si es texto y con qué formato
    N = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    with zipfile.ZipFile(d / f'{NOMBRE}.xlsx') as z: textos, hoja, estilos = (ET.fromstring(z.read(f'xl/{x}.xml')) for x in ('sharedStrings', 'worksheets/sheet1', 'styles'))
    t = [x.findtext(N + 't') for x in textos]; f = [x.get('numFmtId') for x in estilos.find(N + 'cellXfs')]
    return [(t[int(c.findtext(N + 'v'))] if c.get('t') == 's' else None, f[int(c.get('s'))]) for c in hoja.iter(N + 'c')]

antes = restos()
with tempfile.TemporaryDirectory() as T:
    T = Path(T); A = T / 'a'; r, sale = corre(300, A); titulo, *n = lee(A)
    check('300 números: 963, 9 cifras y la de control buena, ninguno repetido', r == 0 and titulo == 'Numero' and len(n) == len(set(n)) == 300 and all(map(bueno, n)), sale)
    x = excel(A); check('en el Excel son los mismos, escritos como texto', [c[0] for c in x[1:]] == n and all(c[1] == '49' for c in x), x[:2])
    check('avisa de que no se suben al repositorio', 'NO los subas al repositorio' in sale, sale)
    copia = (A / f'{NOMBRE}.csv').read_bytes(); r, sale = corre(5, A); check('si ya hay números hechos, no los pisa', r and copia == (A / f'{NOMBRE}.csv').read_bytes(), sale)
    r, sale = corre(5, RAIZ / 'web/numeros'); check('dentro del repositorio no escribe', r and not (RAIZ / 'web/numeros').exists(), sale)

    # No chocar con las que ya hay no se deja a la suerte: se le dan «al azar» dos que ya están y una repetida, y se las tiene que saltar
    s = importlib.util.spec_from_file_location('numeros', GUION); m = importlib.util.module_from_spec(s); s.loader.exec_module(m)
    (T / 'suelta.txt').write_text(f'9 {n[0][1:7]} {n[0][7:]};roja\nla otra: {n[1]}.\n')
    check('entiende la lista de las que ya hay: .csv, Excel, y con espacios u otras cosas en la línea', m.hechas(A / f'{NOMBRE}.csv') == m.hechas(A / f'{NOMBRE}.xlsx') == set(n) and m.hechas(T / 'suelta.txt') == set(n[:2]))
    a, b = [i for i in range(10) if not any(int(y[3:12]) == i for y in n)][:2]; tira = iter([int(n[0][3:12]), a, a, int(n[1][3:12]), b]); azar, m.secrets.randbelow = m.secrets.randbelow, lambda tope: next(tira)
    k = m.nuevos(2, set(n)); m.secrets.randbelow = azar; check('se salta las que ya hay y las repetidas', [int(y[3:12]) for y in k] == [a, b] and all(map(bueno, k)), k)
    r, sale = corre(50, T / 'b', A / f'{NOMBRE}.xlsx'); check('con la lista, las 50 nuevas son otras', r == 0 and not set(lee(T / 'b')) & set(n) and 'ninguno de los 300' in sale, sale)
    (T / 'mala.csv').write_text('9,63538E+12\n'); (T / 'vacia.csv').write_text('hola\n')
    for f, q in ('mala.csv', 'estropeada por Excel'), ('vacia.csv', 'sin números'), ('nada.csv', 'que no está'): r, sale = corre(5, T / 'c', T / f); check(f'con una lista {q} se para y lo dice', r and not (T / 'c').exists() and 'Traceback' not in sale, sale)

    # Y en la base: el encargado los carga, y a cada cliente se le da uno de esos
    su = psycopg2.connect(DSN); su.autocommit = True
    def q(c, sql, *a): cur = c.cursor(); cur.execute(sql, a); return cur.fetchone()[0] if cur.description else None
    def conn(uid): c = psycopg2.connect(DSN); c.autocommit = True; c.cursor().execute("set role authenticated"); q(c, "select set_config('request.jwt.claim.sub', %s, false)", uid); q(c, "select set_config('request.jwt.claim.role', 'authenticated', false)"); return c
    jefe, ana = str(uuid.uuid4()), str(uuid.uuid4()); q(su, "insert into auth.users(id) values (%s), (%s)", jefe, ana); q(su, "insert into staff(user_id, nombre, rol) values (%s, 'Encargado', 'admin')", jefe)
    carga = lambda: q(conn(jefe), "select admin_importar_tarjetas(%s, 'kebab-movil')", n); r = carga(); check('la base los carga todos', r == {'nuevas': 300, 'repetidas': 0, 'revisar': []}, r)
    r = carga(); check('y cargarlos dos veces no los repite', r == {'nuevas': 0, 'repetidas': 300, 'revisar': []}, r)
    q(su, "update negocios set tarjeta_movil = true where id = 'kebab'"); r = q(conn(ana), "select app_alta('Ana', '600111222', true, false, null, 'kebab', null)"); check('quien se hace la tarjeta en la app recibe uno de esos', r.get('tarjeta') in n, r)
check('en el repositorio no queda nada', restos() == antes, restos())
print(f'\n{ok} bien, {fails} mal'); sys.exit(1 if fails else 0)
