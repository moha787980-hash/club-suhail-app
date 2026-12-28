"""Pruebas de lo que se manda a la App Store: los textos de app-movil/APP-STORE.md dentro de los límites de Apple, las capturas y los iconos, que los datos declarados sean los mismos en todas partes,
y la subida (apple.mjs y subir.sh) contra un App Store Connect y un Xcode de mentira. No usa la base ni habla con Apple.
Uso: python3 tests/test_appstore.py"""
import json, os, plistlib, re, struct, subprocess, sys, tempfile
from pathlib import Path
RAIZ = Path(__file__).resolve().parents[1]; APP = RAIZ / 'app-movil'; ok = fails = 0; TIENDAS = {'supermercado': 'es.suhail.club', 'kebab': 'es.suhail.kebab'}
def check(n, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)
lee = lambda f: (RAIZ / f).read_text(encoding='utf-8')
GUIA, PREPARA, APPLE, SUBE, TRABAJO = map(lee, ('app-movil/APP-STORE.md', 'app-movil/preparar.mjs', 'app-movil/apple.mjs', 'app-movil/subir.sh', '.github/workflows/app-store.yml'))

print('== Los textos de la ficha')
fichas = {t: dict(re.findall(r'\*\*([^*\n]+)\*\*\n\n```text\n(.*?)\n```', re.split(r'\n## ', GUIA.split(f'\n## Textos del {n}\n')[1])[0], re.S)) for t, n in (('supermercado', 'Supermercado'), ('kebab', 'Kebab'))}
LIMITES = {'Name': 30, 'Subtitle': 30, 'Promotional Text': 170, 'Description': 4000}   # en letras; las palabras clave y las notas Apple las cuenta en bytes
WEB = lee('web/js/club.js') + lee('web/js/pedir.js'); PAGINA = {'supermercado': lee('web/index.html'), 'kebab': lee('web/kebab.html')}
for t, F in fichas.items():
    check(f'{t}: están todos', not (falta := {*LIMITES, 'Keywords', 'Support URL', 'Privacy Policy URL', 'Notes'} - set(F)), falta)
    for k, n in LIMITES.items(): check(f'{t}: {k}, {len(F[k])} de {n}', 2 <= len(F[k]) <= n)
    K = F['Keywords'].split(','); b = len(F['Keywords'].encode()); dichas = set(re.findall(r'\w+', (F['Name'] + ' ' + F['Subtitle']).lower()))
    check(f'{t}: Keywords, {b} bytes de 100', b <= 100 and all(len(x) > 2 and x == x.strip() for x in K), K); check(f'{t}: ninguna palabra clave repetida, ni que ya esté en el nombre', len(set(K)) == len(K) and not dichas & set(K), dichas & set(K))
    b = len(F['Notes'].encode()); check(f'{t}: Notes, {b} bytes de 4000', b <= 4000)
    visto = ' '.join(F[k] for k in (*LIMITES, 'Keywords')); check(f'{t}: sin «halal», «gratis», Android ni dibujitos', not re.search(r'halal|gratis|android|google|[\u2600-\u27bf\U0001f000-\U0001faff]', visto, re.I))
    for k, p in (('Support URL', 'ayuda'), ('Privacy Policy URL', 'privacidad')): check(f'{t}: {k} es una página que existe', F[k] == f'https://clubsuhail.com/{p}-{t}.html' and (RAIZ / f'web/{p}-{t}.html').exists(), F[k])
    # quien revisa sigue las notas al pie de la letra: cada botón entre comillas tiene que llamarse así en la app
    años = re.search(r'edad:(\d+)', PAGINA[t])[1]; nombra = set(re.findall(r'"([^"]+)"', F['Notes'])); raros = [x for x in nombra if x not in WEB + PAGINA[t] and not re.match(rf'Tengo {años} años o más y acepto las condiciones', x)]
    check(f'{t}: los {len(nombra)} botones de las notas se llaman así en la app', nombra and not raros, raros)
check('en el Kebab nadie cobra: ni mostrador ni caja', not re.search(r'mostrador|\bcaja\b|cajer|cashier', ' '.join(fichas['kebab'].values()), re.I))

print('== Lo mismo en todas partes')
for t, i in TIENDAS.items(): check(f'{t}: {i} en la guía, en preparar.mjs y en apple.mjs', all(re.search(rf"{t}[^\n]*'{re.escape(i)}'", x) for x in (PREPARA, APPLE)) and f'`{i}`' in GUIA)
APPLE_DICE = {'Name': 'Name', 'PhoneNumber': 'Phone Number', 'UserID': 'User ID', 'PurchaseHistory': 'Purchase History', 'OtherDataTypes': 'Other Data Types', 'DeviceID': 'Device ID', 'ProductInteraction': 'Product Interaction',
  'AppFunctionality': 'App Functionality', 'DeveloperAdvertising': 'Developer’s Advertising or Marketing', 'ProductPersonalization': 'Product Personalization', 'Analytics': 'Analytics'}
van = {(APPLE_DICE.get(d, d), 'Sí' if s == 'true' else 'No', frozenset(APPLE_DICE.get(x, x) for x in re.findall(r"'(\w+)'", p))) for d, s, p in re.findall(r"\['(\w+)', (true|false), ('[^\]]+)\]", PREPARA)}
dice = {(d, s, frozenset(p.split(', '))) for d, p, s in re.findall(r'^\| [\w ]+ \| ([\w ]+) \| ([^|]+) \| (Sí|No) \| (?:Las dos|Solo el Supermercado) \|$', GUIA, re.M)}
check('los datos de App Privacy son los del manifiesto de la app', len(van) == 7 and van == dice, van ^ dice); check('las compras, solo en el Supermercado', '| Purchase History | App Functionality, Product Personalization | Sí | Solo el Supermercado |' in GUIA and "d !== 'PurchaseHistory' || a.compras" in PREPARA)
IPHONE = lee('app-movil/iphone.js'); check('la zona de la hora: solo en la app de iPhone, y la entiende un iPhone viejo', "overlaysWebView: sistema === 'ios'" in PREPARA and "if (sistema === 'android') cambia('www/index.html'" in PREPARA and '\nelse { fs.copyFileSync(path.join(aqui, \'iphone.js\')' in PREPARA and not re.search(r'\?\.|\?\?', IPHONE))
check('en la app de iPhone, dejar el dedo en una foto no saca el menú de Safari: «Guardar en Fotos» la cerraría', "documentElement.style.webkitTouchCallout = 'none'" in IPHONE)
COLORES = sorted({c for x in PAGINA.values() for l in re.findall(r'theme-color[^;]+;', x) for c in re.findall(r"'(#\w+)'", l)})   # los que ponen arriba las dos páginas: blanco, el rojo de cada una y el dorado de la tarjeta
IMITA = "const nada = () => {}, puesto = [], color = { content: '' }, e = { style: {}, append: nada }; document = { querySelector: (q) => /theme/.test(q) ? color : null, createElement: () => e, body: e, documentElement: e }; window = { Capacitor: { Plugins: { StatusBar: { setStyle: (x) => puesto.push(x.style) } } } }; MutationObserver = class { constructor(f) { window.mira = f; } observe() {} }; addEventListener = setTimeout = nada; scrollY = 0; color.content = '#FFFFFF';\n"
r = subprocess.run(['node', '-e', IMITA + IPHONE + f"\nfor (const c of {json.dumps(COLORES)}) {{ color.content = '#FFFFFF'; window.mira(); const n = puesto.length; color.content = c; window.mira(); console.log(c, puesto.length > n ? puesto[puesto.length - 1] : 'LIGHT'); }}"], capture_output=True, text=True); HORA = dict(l.split() for l in r.stdout.splitlines())
check(f'la hora: en blanco sobre el rojo y en negro sobre el blanco y el dorado ({", ".join(COLORES)})', len(COLORES) >= 3 and all(re.fullmatch(r'#\w{6}', c) and HORA.get(c) == ('DARK' if c.upper() == '#DC121A' else 'LIGHT') for c in COLORES), f'{HORA} {r.stderr[-300:]}')
S3 = ['APPLE_KEY_P8', 'APPLE_KEY_ID', 'APPLE_ISSUER_ID']; P = re.findall(r"(\w+): '\$\{\{ secrets\.(\w+) \}\}'", TRABAJO)   # cómo lo recibe el paso y cómo se llama en GitHub
check('los secretos se llaman igual en la guía, en el trabajo y en apple.mjs', {s for _, s in P} == {*S3, 'APPLE_TEAM_ID'} and all(a == b for a, b in P) and len(P) == TRABAJO.count('secrets.') and all(f'| `{s}` |' in GUIA and s in APPLE for s in S3), P)
check('el trabajo solo se enciende a mano y sin permisos de más', re.search(r'\non:\n  workflow_dispatch:\n', TRABAJO) and not re.search(r'^  (push|pull_request|schedule)', TRABAJO, re.M) and 'permissions: { contents: read }' in TRABAJO)
USA = re.findall(r'uses: (\S+)', TRABAJO); check('lo de fuera va con su número exacto: con «v7» lo podrían cambiar por otro', USA and all(re.fullmatch(r'actions/[\w-]+@[0-9a-f]{40}', u) for u in USA), USA)
npm = re.search(r'- name: Preparar y compilar\n.*?(?=\n      - name:)', TRABAJO, re.S)[0]; check('ni npm ni la compilación ven la llave', 'npm ci' in npm and 'secrets.' not in npm and 'secrets.' not in TRABAJO.split('steps:')[0])

print('== Las capturas y los iconos')
def png(f):   # ancho, alto y si lleva transparencia (por color o apuntada aparte)
    b = f.read_bytes(); return (*struct.unpack('>II', b[16:24]), bool(b[25] & 4) or b'tRNS' in b[:b.index(b'IDAT')])
for t in TIENDAS:
    for sub, m in (('', (1320, 2868)), ('mediano', (1206, 2622))): L = [APP / 'capturas' / t / sub / f'{i}.png' for i in range(1, 6)]; check(f'{t}: cinco de {m[0]} × {m[1]}, sin transparencia', all(f.exists() and png(f) == (*m, False) for f in L), [f.name for f in L if not f.exists() or png(f) != (*m, False)])
    n = {'supermercado': 1, 'kebab': 3}[t]; R = {APP / 'capturas' / t / 'sin-euros' / s / f'{n}.png': m for s, m in (('', (1320, 2868)), ('mediano', (1206, 2622)))}; check(f'{t}: la {n} de repuesto, sin euros, en las dos medidas', all(f.exists() and png(f) == (*m, False) for f, m in R.items()))
    check(f'{t}: icono de 1024 sin transparencia', png(APP / 'iconos' / t / 'icon-only.png') == (1024, 1024, False))

print('== Preguntar a Apple'); r = subprocess.run(['node', RAIZ / 'tests/appstore/apple.cjs'], capture_output=True, text=True, env={**os.environ, 'NO_PROXY': '127.0.0.1,localhost'}); print(r.stdout, end=''); ok += r.stdout.count('  OK  '); fails += r.stdout.count('  FALLO'); check('acaba bien', r.returncode == 0, r.stderr[-800:])

print('== Firmar y subir')
XCODE = '''#!/usr/bin/env python3
import json, os, plistlib, sys
a = sys.argv[1:]; k = a[a.index('-authenticationKeyPath') + 1]; json.dump({'orden': a, 'opciones': plistlib.load(open(a[a.index('-exportOptionsPlist') + 1], 'rb')), 'modo': os.stat(k).st_mode & 0o777, 'entorno': 'APPLE_KEY_P8' in os.environ}, open(os.environ['VISTO'], 'w'))
print(os.environ.get('DICE', 'Upload succeeded.')); sys.exit(70 if 'DICE' in os.environ else 0)'''
with tempfile.TemporaryDirectory() as d:
    d = Path(d); a = d / 'app-store/App.xcarchive/Products/Applications/App.app'; a.mkdir(parents=True); (d / 'xcodebuild').write_text(XCODE); (d / 'xcodebuild').chmod(0o755); plistlib.dump({'CFBundleDisplayName': 'Kebab Suhail', 'CFBundleShortVersionString': '1.0', 'CFBundleVersion': '101'}, open(a / 'Info.plist', 'wb'))
    llave = subprocess.run(['openssl', 'genpkey', '-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:P-256'], capture_output=True, text=True).stdout
    def sube(**mas):
        r = subprocess.run(['bash', APP / 'subir.sh', 'sube', 'kebab'], capture_output=True, text=True, env={**os.environ, 'PATH': f"{d}:{os.environ['PATH']}", 'RUNNER_TEMP': str(d), 'VISTO': str(d / 'visto'), 'GITHUB_STEP_SUMMARY': str(d / 'resumen'), 'EQUIPO': 'TEAM123456', 'APPLE_KEY_P8': llave, 'APPLE_KEY_ID': ' ABCDE12345 ', 'APPLE_ISSUER_ID': '57246542-96fe-1a63-e053-0824d011072a', **mas})
        t = r.stdout + r.stderr + (d / 'resumen').read_text(); check('   la llave no se queda en el disco ni sale en el registro', not (d / 'app-store/llave.p8').exists() and llave.split('\n')[1][:20] not in t); return r.returncode, t
    c, t = sube(); v = json.loads((d / 'visto').read_text()); check('sube y dice cuál', c == 0 and 'Subida a Apple: Kebab Suhail 1.0 (101)' in t, t)
    check('como pide Apple: subida directa, firma automática y el número de la app sin tocar', v['opciones'] == {'method': 'app-store-connect', 'destination': 'upload', 'signingStyle': 'automatic', 'teamID': 'TEAM123456', 'manageAppVersionAndBuildNumber': False} and {'-allowProvisioningUpdates', 'ABCDE12345'} <= set(v['orden']), v)
    check('la llave solo la lee su dueño, y Xcode no la recibe en su entorno', v['modo'] == 0o600 and not v['entorno'], v)
    c, t = sube(DICE='error: exportArchive Team "Pepa Inventada" does not have permission\nerror: Signing Identity: "Apple Distribution: Pepa Inventada (TEAM123456)" pepa@inventado.es'); check('si falla, se para sin enseñar nombres ni correos', c == 1 and '::error::' in t and 'pepa' not in t.lower(), t)
    c, t = sube(DICE='error: exportArchive Cloud signing permission error'); check('llave sin permiso: lo explica', c == 1 and 'Access: Admin' in t, t)
    c, t = sube(DICE='error: exportArchive Error Downloading App Information'); check('sin ficha: lo explica', c == 1 and 'no encuentra la ficha' in t, t)
    p = d / 'salida/kebab/ios/App/App.xcodeproj'; p.mkdir(parents=True); (p / 'project.pbxproj').write_text('CODE_SIGN_ENTITLEMENTS = App/App.entitlements;'); (d / 'subir.sh').write_text(SUBE); (d / 'xcodebuild').write_text('#!/bin/sh\necho Xcode 26.6\n')
    r = subprocess.run(['bash', d / 'subir.sh', 'archiva', 'kebab'], capture_output=True, text=True, env={**os.environ, 'PATH': f"{d}:{os.environ['PATH']}", 'RUNNER_TEMP': str(d)}); check('si un día lleva permisos especiales de Apple, se para: archivando sin firmar se perderían', r.returncode == 1 and '.entitlements' in r.stdout, r.stdout + r.stderr)

print(f'\n{ok} bien, {fails} fallos'); sys.exit(1 if fails else 0)
