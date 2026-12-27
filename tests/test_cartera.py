"""Pruebas de la función que mete la tarjeta en Apple Wallet y en Google Wallet (supabase/functions/cartera). La pone en marcha de verdad, con Deno y sin permiso para leer archivos ni llamar a nadie,
y con certificados y claves hechos al momento con openssl, como los de Apple y Google, que se borran al acabar. No usa la base.
Uso: python3 tests/test_cartera.py     Si Deno no está a mano: DENO=/donde/esté/deno python3 tests/test_cartera.py"""
import base64, hashlib, http.client, io, json, os, re, shutil, signal, struct, subprocess, sys, tempfile, time, zipfile, zlib
from pathlib import Path
from urllib.parse import quote, urlencode, urlparse
RAIZ = Path(__file__).resolve().parents[1]; FUNCION = RAIZ / 'supabase/functions/cartera'; PUERTO = int(os.environ.get('PUERTO', 8791))
DENO = os.environ.get('DENO') or shutil.which('deno') or next((str(d) for d in (c / 'deno/node_modules/.bin/deno' for c in RAIZ.parents) if d.exists()), None)
T = Path(tempfile.mkdtemp(prefix='cartera-')); ok = fails = 0
def check(n, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)

def openssl(*a, entra=None, vale=True):
    r = subprocess.run(['openssl', *map(str, a)], input=entra, capture_output=True, cwd=T)
    if vale and r.returncode: raise RuntimeError(f"openssl {' '.join(map(str, a))}: {r.stderr.decode()}")
    return r if not vale else r.stdout
con_control = lambda d: d + str(-sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(d)) % 10)
KEBAB, SUPER, PLASTICO = map(con_control, ('963700000001', '962500000001', '962000000001')); TIPO, EQUIPO, EMISOR, CORREO = 'pass.com.clubsuhail.prueba', 'ABCDE12345', '3388000000000000001', 'tarjetas@suhail-prueba-123456.iam.gserviceaccount.com'
SECRETOS = ('APPLE_PASS_TIPO', 'APPLE_EQUIPO', 'APPLE_CERTIFICADO', 'APPLE_CLAVE', 'APPLE_WWDR', 'GOOGLE_EMISOR', 'GOOGLE_CORREO', 'GOOGLE_CLAVE')
CABEZA = 'BEGIN ' + 'PRIVATE KEY'   # partido: así nadie confunde esta prueba con una clave

class Funcion:   # la función en marcha, con esos secretos y nada más
    def __init__(s, desde=FUNCION, **secretos): s.desde, s.secretos = desde, secretos
    def __enter__(s):
        s.salida = open(T / 'registro.txt', 'w+'); ambiente = {k: os.environ[k] for k in ('PATH', 'HOME') if k in os.environ}
        ambiente.update(DENO_DIR=str(T / 'deno'), DENO_NO_UPDATE_CHECK='1', NO_COLOR='1', DENO_SERVE_ADDRESS=f'tcp:127.0.0.1:{PUERTO}', **s.secretos)
        s.p = subprocess.Popen([DENO, 'run', '--no-remote', '--no-npm', '--no-lock', '--no-config', f'--allow-net=127.0.0.1:{PUERTO}', '--allow-env=' + ','.join(SECRETOS), s.desde / 'index.ts'], env=ambiente, cwd=T, stdout=s.salida, stderr=subprocess.STDOUT, start_new_session=True)
        for _ in range(300):
            if 'Listening' in s.registro: return s
            if s.p.poll() is not None: break
            time.sleep(.1)
        raise RuntimeError('la función no arranca: ' + s.registro)
    def __exit__(s, *_):
        os.killpg(s.p.pid, signal.SIGTERM); s.p.wait(); s.salida.close()
    @property
    def registro(s): return (T / 'registro.txt').read_text()
    def pide(s, consulta, como='GET'):
        c = http.client.HTTPConnection('127.0.0.1', PUERTO, timeout=30); c.request(como, '/cartera?' + (consulta if isinstance(consulta, str) else urlencode(consulta))); r = c.getresponse(); r.cuerpo = r.read(); c.close(); return r

def pagina(r, estado):   # una página corta, en español y sin nada de dentro
    t = r.cuerpo.decode(errors='replace'); return r.status == estado and r.getheader('content-type') == 'text/plain; charset=utf-8' and r.getheader('cache-control') == 'no-store' and 20 < len(t) < 220 and not re.search(r'[<>{}\[\]]|APPLE|GOOGLE|rror|undefined|null|\.ts|secreto|certificado|clave', t)
def abre(r): z = zipfile.ZipFile(io.BytesIO(r.cuerpo)); return z, json.loads(z.read('pass.json'))
def jwt(r):
    trozos = r.getheader('location').rsplit('/', 1)[1].split('.'); d = [base64.urlsafe_b64decode(x + '=' * (-len(x) % 4)) for x in trozos]; return trozos, json.loads(d[0]), json.loads(d[1]), d[2]
def medidas(png):   # y de paso, que la imagen no esté cortada
    i, datos = 8, b''
    while i < len(png): largo, que = struct.unpack('>I4s', png[i:i + 8]); datos += png[i + 8:i + 8 + largo] if que == b'IDAT' else b''; i += 12 + largo
    zlib.decompress(datos); return struct.unpack('>II', png[16:24]) if png[:8] == b'\x89PNG\r\n\x1a\n' else None
def luz(rgb): a, b, c = (x / 255 / 12.92 if x <= 10 else ((x / 255 + .055) / 1.055) ** 2.4 for x in map(int, re.findall(r'\d+', rgb))); return .2126 * a + .7152 * b + .0722 * c
def css(archivo, que): h = re.search(rf'--{que}:#(\w{{6}})', (RAIZ / 'web' / archivo).read_text())[1]; return f'rgb({int(h[:2], 16)}, {int(h[2:4], 16)}, {int(h[4:], 16)})'

def prueba():
    print('Los papeles, como si los diera Apple')
    (T / 'c.cnf').write_text('[req]\ndistinguished_name=n\nx509_extensions=ca\n[n]\n[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\n[hoja]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\n')
    APPLE = '/C=US/O=Apple Inc./OU=G4/CN=Apple Worldwide Developer Relations Certification Authority'; NUESTRO = lambda tipo=TIPO: f'/UID={tipo}/CN=Pass Type ID: {tipo}/OU={EQUIPO}/O=Prueba/C=US'
    openssl('req', '-x509', '-config', 'c.cnf', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'raiz.key', '-out', 'raiz.pem', '-days', 30, '-subj', '/C=US/O=Prueba/CN=Raiz de prueba')
    def intermedio(sale, letra):   # el mismo nombre se puede guardar por dentro con dos tipos de letra
        (T / 'l.cnf').write_text(f'[req]\ndistinguished_name=n\nstring_mask={letra}\n[n]\n'); openssl('req', '-new', '-config', 'l.cnf', *(('-key', 'wwdr.key') if (T / 'wwdr.key').exists() else ('-newkey', 'rsa:2048', '-nodes', '-keyout', 'wwdr.key')), '-out', 'wwdr.csr', '-subj', APPLE)
        openssl('x509', '-req', '-in', 'wwdr.csr', '-CA', 'raiz.pem', '-CAkey', 'raiz.key', '-CAcreateserial', '-days', 30, '-extfile', 'c.cnf', '-extensions', 'ca', '-out', sale)
    intermedio('wwdr.pem', 'utf8only'); intermedio('wwdr2.pem', 'nombstr')
    # la solicitud, con la misma orden que dice LEEME.md. Apple no hace caso del nombre que lleva: pone el suyo
    orden = re.search(r'^openssl req -new .*$', (FUNCION / 'LEEME.md').read_text(), re.M)[0]; subprocess.run(orden, shell=True, cwd=T, check=True, capture_output=True)
    def certificado(sale, dias=30, tipo=TIPO): openssl('x509', '-req', '-in', 'suhail.certSigningRequest', '-CA', 'wwdr.pem', '-CAkey', 'wwdr.key', '-CAcreateserial', '-days', dias, '-subj', NUESTRO(tipo), '-extfile', 'c.cnf', '-extensions', 'hoja', '-outform', 'DER', '-out', sale)
    certificado('pass.cer'); certificado('caducado.cer', -1); certificado('otro.cer', 30, 'pass.com.otra.tienda')
    pem = lambda cer: openssl('x509', '-inform', 'DER', '-in', cer).decode(); lee = lambda f: (T / f).read_text()
    for f in ('otra.key', 'google.key'): openssl('genpkey', '-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:2048', '-out', f)
    (T / 'google.pub').write_bytes(openssl('pkey', '-in', 'google.key', '-pubout')); (T / 'hoja.pem').write_text(pem('pass.cer'))
    check('la solicitud de LEEME.md sale bien y la clave se queda sin contraseña', CABEZA in lee('suhail.key') and b'verify OK' in openssl('req', '-verify', '-noout', '-in', 'suhail.certSigningRequest', vale=False).stderr)
    MANZANA = dict(APPLE_PASS_TIPO=TIPO, APPLE_EQUIPO=EQUIPO, APPLE_CERTIFICADO=pem('pass.cer'), APPLE_CLAVE=lee('suhail.key'), APPLE_WWDR=lee('wwdr.pem')); JSON = json.dumps({'type': 'service_account', 'private_key': lee('google.key'), 'client_email': CORREO, 'client_id': '1'}, indent=2)
    tipos = subprocess.run([DENO, 'check', '--no-remote', '--no-npm', '--no-lock', '--no-config', FUNCION / 'index.ts'], env={**os.environ, 'DENO_DIR': str(T / 'deno'), 'NO_COLOR': '1'}, cwd=T, capture_output=True, text=True); check('el código pasa la revisión de Deno, sin bajar nada', tipos.returncode == 0, tipos.stderr[-600:])

    print('Apagada: sin sus secretos')
    with Funcion() as f:
        a, g = (f.pide(dict(en=en, n=KEBAB, de='Ana')) for en in ('apple', 'google'))
        check('sin secretos dice que todavía no se puede y que la tarjeta sigue en la app', pagina(a, 503) and pagina(g, 503) and all('Todavía no se puede' in x.cuerpo.decode() and 'está allí y vale igual' in x.cuerpo.decode() for x in (a, g)), a.cuerpo.decode())
        check('y a los 8 segundos lo devuelve a su tarjeta, en la app de su tienda', a.getheader('refresh') == '8; url=https://clubsuhail.com/kebab.html#tarjeta' and f.pide(dict(en='google', n=SUPER)).getheader('refresh') == '8; url=https://clubsuhail.com/#super', a.getheaders())
        check('y en el registro queda cuál falta, sin el número ni el nombre', 'falta APPLE_PASS_TIPO' in f.registro and 'falta GOOGLE_EMISOR' in f.registro and KEBAB not in f.registro and 'Ana' not in f.registro, f.registro)
    with Funcion(**{**MANZANA, 'APPLE_CLAVE': ''}, GOOGLE_EMISOR=EMISOR) as f: check('con uno solo que falte, tampoco', pagina(f.pide(dict(en='apple', n=KEBAB)), 503) and pagina(f.pide(dict(en='google', n=KEBAB)), 503) and 'falta APPLE_CLAVE' in f.registro and 'falta GOOGLE_CLAVE' in f.registro, f.registro)

    print('Apple Wallet')
    with Funcion(**MANZANA, GOOGLE_EMISOR=EMISOR, GOOGLE_CLAVE=JSON) as f:
        r = f.pide(dict(en='apple', n=KEBAB, de='Ana María')); z, p = abre(r); s = f.pide(dict(en='apple', n=SUPER, de='Luis')); zs, ps = abre(s)
        check('contesta el pase con su tipo, para que Safari abra «Añadir»', r.status == 200 and r.getheader('content-type') == 'application/vnd.apple.pkpass' and r.getheader('content-disposition') == 'attachment; filename="tarjeta-kebab.pkpass"' and r.getheader('cache-control') == 'private, no-cache', r.getheaders())
        (T / 'p.pkpass').write_bytes(r.cuerpo); check('el zip está bien, también para «unzip», y pesa poco', z.testzip() is None and (not shutil.which('unzip') or subprocess.run(['unzip', '-tq', T / 'p.pkpass'], capture_output=True).returncode == 0) and len(r.cuerpo) < 80000, len(r.cuerpo))
        imagenes = {f'{q}{c}.png' for q in ('icon', 'logo') for c in ('', '@2x', '@3x')}; check('lleva la tarjeta, las seis imágenes, las huellas y la firma, y nada más', z.namelist()[0] == 'pass.json' and sorted(z.namelist()) == sorted(imagenes | {'pass.json', 'manifest.json', 'signature'}), z.namelist())
        for x in (z, zs): m = json.loads(x.read('manifest.json')); check('manifest.json lleva la huella SHA-1 de cada archivo', m == {k: hashlib.sha1(x.read(k)).hexdigest() for k in x.namelist() if k not in ('manifest.json', 'signature')}, m)
        (T / 'manifest.json').write_bytes(z.read('manifest.json')); (T / 'firma').write_bytes(z.read('signature')); (T / 'malo.json').write_bytes(z.read('manifest.json').replace(b'"icon.png":"', b'"icon.png":"0'))
        mira = lambda q: openssl('smime', '-verify', '-binary', '-inform', 'DER', '-in', 'firma', '-content', q, '-CAfile', 'raiz.pem', '-purpose', 'any', vale=False)
        v = mira('manifest.json'); check('openssl da por buena la firma, hasta la raíz', v.returncode == 0 and v.stdout == z.read('manifest.json'), v.stderr); check('y si se cambia una huella, ya no', mira('malo.json').returncode != 0)
        dentro = openssl('pkcs7', '-inform', 'DER', '-in', 'firma', '-print_certs', '-noout').decode(); partes = openssl('asn1parse', '-inform', 'DER', '-in', 'firma').decode()
        check('va separada, con SHA-256, la hora y los dos certificados: el del pase y el intermedio', dentro.count('subject=') == 2 and TIPO in dentro and 'OU = G4' in dentro and ':sha256' in partes and ':signingTime' in partes and 'icon.png' not in partes, dentro)
        def igual():   # la hora va firmada: se compara con lo que hace openssl en el mismo segundo
            y = abre(f.pide(dict(en='apple', n=KEBAB, de='Ana María')))[0]; (T / 'manifest.json').write_bytes(y.read('manifest.json')); return y.read('signature') == openssl('smime', '-sign', '-binary', '-nosmimecap', '-md', 'sha256', '-signer', 'hoja.pem', '-inkey', 'suhail.key', '-certfile', 'wwdr.pem', '-outform', 'DER', '-in', 'manifest.json')
        check('es, byte a byte, la misma firma que hace openssl', any(igual() for _ in range(8)))
        check('pass.json trae lo que Apple obliga, con el número como serie', p['formatVersion'] == 1 and (p['passTypeIdentifier'], p['teamIdentifier'], p['serialNumber']) == (TIPO, EQUIPO, KEBAB) and p['organizationName'] == 'Kebab Suhail' and p['description'] and [k for k in ('boardingPass', 'coupon', 'eventTicket', 'generic', 'storeCard') if k in p] == ['storeCard'], p)
        check('el QR lleva solo el número, y debajo se lee partido como en la app', p['barcodes'] == [{'format': 'PKBarcodeFormatQR', 'message': KEBAB, 'messageEncoding': 'iso-8859-1', 'altText': f'{KEBAB[0]} {KEBAB[1:7]} {KEBAB[7:]}'}] and ps['barcodes'][0]['message'] == SUPER, p['barcodes'])
        cara = lambda x: [c['value'] for c in x['storeCard']['primaryFields'] + x['storeCard']['secondaryFields']]
        check('se ve el nombre y qué hacer con ella: en el Kebab, el lector del kiosco; en el súper, enseñarla al pagar', cara(p) == ['Ana María', 'Pásala por el lector del kiosco'] and cara(ps) == ['Luis', 'Enséñala al pagar'], (cara(p), cara(ps)))
        check('cada tienda con sus colores de la app, y se lee bien', (p['backgroundColor'], p['foregroundColor'], ps['backgroundColor']) == (css('kebab.html', 'oro'), css('kebab.html', 'tinta'), css('index.html', 'blue')) and all((max(a, b) + .05) / (min(a, b) + .05) > 7 for a, b in ((luz(x['backgroundColor']), luz(x[y])) for x in (p, ps) for y in ('foregroundColor', 'labelColor'))), (p['backgroundColor'], ps['backgroundColor']))
        todo = json.dumps(p, ensure_ascii=False) + json.dumps(ps, ensure_ascii=False); check('sin puntos, precios ni promesas, y en el Kebab nadie cobra', not re.search(r'punto|regalo|gratis|premio|oferta|descuento|€|[Hh]alal|HioPOS|Mosaico', todo) and not re.search(r'pagar|en caja|mostrador|[Pp]edir|Supermercado', json.dumps(p, ensure_ascii=False)) and 'Kebab' not in json.dumps(ps), todo)
        enlaces = re.findall(r'https://[^\s"\\]+', todo); check('por detrás, la app, las condiciones y la privacidad de su tienda, que existen', len(enlaces) == 6 and all(e.startswith('https://clubsuhail.com/') and (RAIZ / 'web' / (urlparse(e).path[1:] or 'index.html')).exists() for e in enlaces), enlaces)
        check('y cómo volver a entrar: con las 4 cifras quien puede, y si no, con un código', all(f'estas 4 cifras, {x["serialNumber"][-4:]}.' in json.dumps(x, ensure_ascii=False) for x in (p, ps)) and 'Pide un código en caja' in json.dumps(abre(f.pide(dict(en='apple', n=PLASTICO)))[1], ensure_ascii=False))
        tam = {(t, k): medidas(x.read(k)) for t, x in (('kebab', z), ('super', zs)) for k in imagenes}; check('las imágenes miden lo que pide Apple, a 1, 2 y 3 píxeles por punto', all(tam[t, 'icon' + c] == (38 * e, 38 * e) and tam[t, 'logo' + c][1] == 50 * e and tam[t, 'logo' + c][0] <= 160 * e for t in ('kebab', 'super') for e, c in ((1, '.png'), (2, '@2x.png'), (3, '@3x.png'))), tam)
        check('y son las de cada tienda', all(z.read(k) != zs.read(k) for k in imagenes)); v = f.pide(dict(en='apple', n=KEBAB)); check('la de plástico, sin nombre, también se guarda', v.status == 200 and cara(abre(v)[1])[0] == 'Tu tarjeta', v.cuerpo[:200])
        v = f.pide(dict(en='apple', n=KEBAB, de='Ana'), 'HEAD'); check('si solo preguntan qué es, lo dice sin mandarlo', v.status == 200 and v.getheader('content-type') == 'application/vnd.apple.pkpass' and v.cuerpo == b'')

        print('Google Wallet')
        def bueno(r):   # la firma, con la clave pública
            trozos, cabeza, carta, firma = jwt(r); (T / 'j.firma').write_bytes(firma); return cabeza == {'alg': 'RS256', 'typ': 'JWT'} and openssl('dgst', '-sha256', '-verify', 'google.pub', '-signature', 'j.firma', entra='.'.join(trozos[:2]).encode(), vale=False).returncode == 0
        r = f.pide(dict(en='google', n=KEBAB, de='Ana María')); s = f.pide(dict(en='google', n=SUPER, de='Luis')); carta, del_super = jwt(r)[2], jwt(s)[2]
        check('lleva a guardarla en Google, y no se queda guardado por el camino', r.status == 302 and re.fullmatch(r'https://pay\.google\.com/gp/v/save/[\w-]+\.[\w-]+\.[\w-]+', r.getheader('location')) and r.getheader('cache-control') == 'no-store', r.getheader('location'))
        check('va firmado, y la firma vale con la clave pública', bueno(r) and bueno(s)); check('lo firma la cuenta de Google, ahora mismo', (carta['iss'], carta['aud'], carta['typ']) == (CORREO, 'google', 'savetowallet') and abs(carta['iat'] - time.time()) < 60, carta)
        c, o = carta['payload']['loyaltyClasses'][0], carta['payload']['loyaltyObjects'][0]; cs, os_ = del_super['payload']['loyaltyClasses'][0], del_super['payload']['loyaltyObjects'][0]
        check('el modelo trae lo que Google obliga y en lo que cabe', all(re.fullmatch(EMISOR + r'\.[\w.-]+', x['id']) and 0 < len(x['issuerName']) <= 20 and 0 < len(x['programName']) <= 20 and x['reviewStatus'] == 'UNDER_REVIEW' and re.fullmatch(r'#[0-9a-f]{6}', x['hexBackgroundColor']) for x in (c, cs)) and c['id'] != cs['id'], c)
        check('su logo está en la web', all((RAIZ / 'web' / x['programLogo']['sourceUri']['uri'].removeprefix('https://clubsuhail.com/')).exists() for x in (c, cs)), c['programLogo'])
        check('la tarjeta, también: activa, con su nombre y el QR con el número debajo', o['classId'] == c['id'] and os_['classId'] == cs['id'] and o['state'] == 'ACTIVE' and o['accountName'] == 'Ana María' and re.fullmatch(EMISOR + r'\.[\w.-]+', o['id']) and o['barcode'] == {'type': 'QR_CODE', 'value': KEBAB, 'alternateText': f'{KEBAB[0]} {KEBAB[1:7]} {KEBAB[7:]}'}, o)
        filas = json.dumps(c['classTemplateInfo']); check('por delante, el nombre y qué hacer con ella', c['textModulesData'][0]['body'] == 'Pásala por el lector del kiosco' and cs['textModulesData'][0]['body'] == 'Enséñala al pagar' and 'object.accountName' in filas and f"class.textModulesData['{c['textModulesData'][0]['id']}']" in filas, filas)
        otra = lambda **k: jwt(f.pide(dict(en='google', n=KEBAB, **k)))[2]['payload']['loyaltyObjects'][0]; check('guardarla dos veces es la misma; con el nombre corregido, otra', otra(de='Ana María')['id'] == o['id'] != otra(de='Ana Maria')['id'] and 'accountName' not in otra())
        largos = [len('.'.join(jwt(f.pide(dict(en='google', n=n, de=letra * 60)))[0])) for n in (KEBAB, SUPER) for letra in ('a', 'ñ', 'م')]; check('cabe en el enlace hasta con el nombre más largo (Google da por seguras 1.800 letras)', max(largos) < 1800, largos)
        check('para eso, un nombre largo se corta por palabras enteras', [otra(de=x)['accountName'] for x in ('María del Carmen Fernández', 'Juan Francisco Pérez', 'محمد العربي', 'a' * 60)] == ['María del Carmen', 'Juan Francisco Pérez', 'محمد العربي', 'a' * 20])

        print('Los datos malos no pasan')
        base = dict(en='apple', n=KEBAB, de='Ana'); malo = lambda **k: [en for en in ('apple', 'google') if not pagina(f.pide({**base, 'en': en, **k}), 400)]
        numeros = [KEBAB[:12] + str((int(KEBAB[12]) + 1) % 10), KEBAB[:12], KEBAB + '0', KEBAB[:5] + 'a' + KEBAB[6:], con_control('961700000001'), con_control('843700000001'), '0000000000050', '', ' ', '-' + KEBAB[1:], KEBAB.translate({48 + i: 0xff10 + i for i in range(10)}), f'{KEBAB}\n{SUPER}', "963' or 1=1 --"]
        m = [n for n in numeros if malo(n=n)]; check(f'{len(numeros)} números malos: la cifra de control, uno de menos, uno de más, letras, otra serie, vacío…', not m, m)
        m = [KEBAB[:i] + str((int(KEBAB[i]) + d) % 10) + KEBAB[i + 1:] for i in range(3, 13) for d in (1, 5)]; m = [n for n in m if f.pide({**base, 'n': n}).status != 400]; check('con cualquier cifra cambiada se da cuenta', not m, m)
        nombres = ['<b>Ana</b>', '<script>x</script>', '&lt;b&gt;', 'Ana"', 'a' * 61, 'a' * 5000, 'Ana 2', '600111222', 'clubsuhail.com', 'https://x.es', 'Ana, gana 100 €', 'Ana\u202eLuis', 'Ana\u200bLuis', 'Ana\x00', '{{nombre}}', '%n', '-', '...', '\U0001F600']
        m = [n for n in nombres if malo(de=n)]; check(f'{len(nombres)} nombres malos: con etiquetas, larguísimos, con cifras, direcciones de internet o letras invisibles', not m, m)
        m = [x for x in '<>"&/\\{}[]()%;:@#=+*?!$€|~^,_0123456789\x00\x1b\u200b\u200d\u202e\u2066' if f.pide({**base, 'de': f'An{x}a'}).status != 400]; check('ni uno solo de los signos que no van en un nombre', not m, m)
        repe = [f'en=apple&n={KEBAB}&n={KEBAB}', f'en=apple&n={KEBAB}&n={SUPER}', f'en=apple&en=google&n={KEBAB}', f'en=google&n={KEBAB}&de=Ana&de=Luis', f'n={KEBAB}', f'en=&n={KEBAB}', f'en=samsung&n={KEBAB}', f'EN=apple&n={KEBAB}', 'en=apple', '']
        m = [c for c in repe if not pagina(f.pide(c), 400)]; check('lo repetido, lo que falta y otra cartera, tampoco', not m, m)
        m = [n for n in ('José Núñez-Pérez', "D'Angelo", 'O’Brien', 'Fco. Javier', 'M.ª Carmen', 'محمد العربي', 'Öztürk Çelik', 'Ñ', 'Нина', 'a' * 60, 'e\u0301lise', '  Ana   Luz  ') if cara(abre(f.pide({**base, 'de': n}))[1])[0] != re.sub(r'\s+', ' ', n).strip().replace('e\u0301', 'é')]; check('y los nombres de verdad entran como son: tildes, ñ, guiones, apóstrofos, «Fco.», en árabe…', not m, m)
        v = [f.pide(base, k) for k in ('POST', 'PUT', 'DELETE', 'OPTIONS')]; check('solo se puede mirar: ni mandar ni borrar', all(pagina(x, 405) and x.getheader('allow') == 'GET, HEAD' for x in v))
        check('nada de esto deja escrito un número, un nombre ni una clave', not re.search(rf'{KEBAB}|{SUPER}|Ana|Luis|MII', f.registro), f.registro)

    shutil.copytree(FUNCION, T / 'barras'); c = T / 'barras/comun.ts'; c.write_text(re.sub(r'(962: \{[^\n]*codigo: )"qr"', r'\1"barras"', c.read_text()))
    with Funcion(T / 'barras', **MANZANA, GOOGLE_EMISOR=EMISOR, GOOGLE_CLAVE=JSON) as f:
        formas = [([b['format'][15:] for b in abre(f.pide(dict(en='apple', n=n)))[1]['barcodes']], jwt(f.pide(dict(en='google', n=n)))[2]['payload']['loyaltyObjects'][0]['barcode']['type']) for n in (SUPER, KEBAB)]
        check('si el lector del súper no lee el QR, con cambiar una palabra lleva las barras del plástico, y el Kebab no cambia', formas == [(['Code128', 'QR'], 'CODE_128'), (['QR'], 'QR_CODE')], formas)

    print('Los secretos, pegados de cualquier manera')
    junto = lambda t: t.replace('\n', '\\n'); solo = lambda t: ''.join(x for x in t.splitlines() if '---' not in x)
    for que, a, g in (('en una línea, con \\n', junto, dict(GOOGLE_CLAVE=JSON.replace('\n', ' '))), ('sin cabecera ni líneas', solo, dict(GOOGLE_CLAVE=solo(lee('google.key')), GOOGLE_CORREO=CORREO)), ('con lo que openssl escribe delante, y el intermedio con otro tipo de letra', lambda t: 'Bag Attributes\n    friendlyName: x\n' + t, dict(GOOGLE_CLAVE=lee('google.key'), GOOGLE_CORREO=CORREO))):
        with Funcion(APPLE_PASS_TIPO=TIPO, APPLE_EQUIPO=f' {EQUIPO}\n', **{k: a(MANZANA[k]) for k in ('APPLE_CERTIFICADO', 'APPLE_CLAVE')}, APPLE_WWDR=a(lee('wwdr2.pem' if 'letra' in que else 'wwdr.pem')), GOOGLE_EMISOR=EMISOR, **g) as f:
            r = f.pide(dict(en='apple', n=KEBAB, de='Ana')); z = abre(r)[0] if r.status == 200 else None
            if z: (T / 'manifest.json').write_bytes(z.read('manifest.json')); (T / 'firma').write_bytes(z.read('signature'))
            r = f.pide(dict(en='google', n=KEBAB, de='Ana')); check(que, z and mira('manifest.json').returncode == 0 and r.status == 302 and bueno(r) and jwt(r)[2]['iss'] == CORREO, f.registro)

    print('Si algo está mal puesto, el cliente no ve nada raro y el registro dice qué es')
    cifrada = openssl('pkcs8', '-topk8', '-in', 'suhail.key', '-passout', 'pass:prueba').decode()
    for que, cambia, dice in (('el certificado, caducado', dict(APPLE_CERTIFICADO=pem('caducado.cer')), 'caducó el 20'), ('la clave de otro', dict(APPLE_CLAVE=lee('otra.key')), 'APPLE_CLAVE no es la de APPLE_CERTIFICADO'), ('una clave con contraseña', dict(APPLE_CLAVE=cifrada), 'APPLE_CLAVE no es una clave RSA sin contraseña'),
        ('el intermedio equivocado', dict(APPLE_WWDR=lee('raiz.pem')), 'Hace falta el de «US, Apple Inc., G4, Apple Worldwide Developer Relations Certification Authority»'), ('el certificado de otro pase', dict(APPLE_CERTIFICADO=pem('otro.cer')), 'APPLE_CERTIFICADO es de otro pase'), ('cualquier cosa en vez del certificado', dict(APPLE_CERTIFICADO='hola'), 'APPLE_CERTIFICADO no'), ('en vez del intermedio', dict(APPLE_WWDR='aG9sYQ=='), 'APPLE_WWDR no es'), ('y en vez de la clave', dict(APPLE_CLAVE='¿qué pongo aquí?'), 'APPLE_CLAVE no está bien pegado')):
        with Funcion(**{**MANZANA, **cambia}) as f: r = f.pide(dict(en='apple', n=KEBAB, de='Ana')); check(que, pagina(r, 500) and dice in f.registro and not re.search(rf'{KEBAB}|Ana|MII|qué pongo', f.registro), (r.status, r.cuerpo[:200], f.registro))
    with Funcion(GOOGLE_EMISOR=EMISOR, GOOGLE_CLAVE=JSON[:900]) as f: r = f.pide(dict(en='google', n=KEBAB)); check('la clave de Google a medias', r.status in (500, 503) and pagina(r, r.status) and 'GOOGLE_' in f.registro and 'MII' not in f.registro, (r.status, f.registro))

    print('En el proyecto')
    malos = subprocess.run(['git', 'grep', '-lE', CABEZA.replace(' ', '[A-Z ]* ')], cwd=RAIZ, capture_output=True, text=True).stdout.split(); check('no hay ninguna clave guardada', not malos, malos)
    check('la función se despliega sin «Verify JWT», porque se abre con un enlace', re.search(r'\[functions\.cartera\]\s*verify_jwt = false', (RAIZ / 'supabase/config.toml').read_text()))
    fuera = [x for a in FUNCION.glob('*.ts') for x in re.findall(r'(?:from|import) *\(?"([^"]+)"', a.read_text()) if not x.startswith('./')]; check('y no usa nada de fuera', not fuera, fuera)

if not DENO: check('hace falta Deno: ponlo en el PATH o di dónde está con DENO=/donde/esté/deno', False)
else:
    try: prueba()
    except Exception as e: check(f'la prueba se ha parado: {type(e).__name__}', False, e)
    finally: shutil.rmtree(T, ignore_errors=True)
check('no queda ninguna clave de prueba', not T.exists() or not any(T.iterdir())); shutil.rmtree(T, ignore_errors=True)
print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
