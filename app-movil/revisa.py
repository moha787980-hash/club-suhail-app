# Repasa la app de iPhone ya compilada con lo que Apple mira al recibirla. Uso: python3 revisa.py <ruta de App.app> supermercado|kebab        con «nombre» detrás, solo dice cuál es
import os, plistlib, re, sys
app, kebab = sys.argv[1], sys.argv[2] == 'kebab'; I = plistlib.load(open(app + '/Info.plist', 'rb')); mal = []
if sys.argv[3:]: print(f"{I['CFBundleDisplayName']} {I['CFBundleShortVersionString']} ({I['CFBundleVersion']})"); sys.exit()
def mira(que, bien, x=''): print(f'  OK   {que}' if bien else f'  FALLO {que}: {x}'); bien or mal.append(que)
def num(k): return int((re.findall(r'\d+', str(I.get(k))) or [0])[0])
def web(f): return open(os.path.join(app, 'public', f), encoding='utf-8').read()
mira('es la app de esta tienda', I['CFBundleIdentifier'] == ('es.suhail.kebab' if kebab else 'es.suhail.club'), I['CFBundleIdentifier'])
for k, e in (('CFBundleShortVersionString', 'FICHA'), ('CFBundleVersion', 'VERSION')):
    if os.environ.get(e): mira(f'lleva el número {os.environ[e]}', I[k] == os.environ[e], I[k])
mira('hecha con el SDK de iOS 26 o más nuevo', num('DTSDKName') >= 26, I.get('DTSDKName'))
mira('para iOS 13 o más nuevo', num('MinimumOSVersion') >= 13, I.get('MinimumOSVersion'))
mira('solo para iPhone', I.get('UIDeviceFamily') == [1], I.get('UIDeviceFamily'))
o = {k: v for k, v in I.items() if k.startswith('UISupportedInterfaceOrientations')}; mira('solo en vertical', o == {'UISupportedInterfaceOrientations': ['UIInterfaceOrientationPortrait']}, o)
p = [k for k in I if k.endswith('UsageDescription')]; mira('pide la cámara y nada más' if kebab else 'no pide ningún permiso', p == (['NSCameraUsageDescription'] if kebab else []), p)
mira('dice que no lleva cifrado propio', I.get('ITSAppUsesNonExemptEncryption') is False, I.get('ITSAppUsesNonExemptEncryption'))
mira('lleva el icono', any(f.startswith('AppIcon') for f in os.listdir(app)), os.listdir(app))
f = app + '/PrivacyInfo.xcprivacy'; P = plistlib.load(open(f, 'rb')) if os.path.exists(f) else {}; mira('lleva el manifiesto de privacidad, y sin seguimiento', P.get('NSPrivacyTracking') is False and len(P.get('NSPrivacyCollectedDataTypes', [])) > 5, P)
s = [f for f in ('admin.html', 'caja.html', 'sw.js', 'js/gestion.js', 'js/comandas.js', 'js/compra.js' if kebab else 'js/pedir.js') if os.path.exists(os.path.join(app, 'public', f))]; mira('solo lo de esta tienda, sin la caja ni la gestión', not s, s)
mira('no manda a la app del Kebab', kebab or 'kebab.html' not in web('index.html')); c = web('js/config.js'); mira('habla con el servidor de verdad', "url: 'https://" in c and 'localhost' not in c)
mira('lleva lo suyo para la zona de la hora', 'src="js/iphone.js"' in web('index.html') and os.path.exists(app + '/public/js/iphone.js'))
sys.exit(1 if mal else 0)
