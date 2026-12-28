"""La app de Google Play (app-movil/play) puesta en un Android y usada como un cliente, contra la web de verdad y solo mirando: aquí no se crea ninguna cuenta. Lo lanza play.sh.
Uso: SALE=/tmp/android APPS=carpeta-con-los-apk python3 tests/android/play.py «nombre del móvil» [partes]
Lo que más importa: que Chrome dé por buena la app y la abra a pantalla completa. Si la firma no es la que dice clubsuhail.com/.well-known/assetlinks.json, sale con la barra de la dirección; la última parte lo provoca a propósito para saber que se notaría."""
import os, re, sys, time, traceback
from movil import Movil, Falla, SALE, NO, adb, sh, limpio

WEB = 'https://clubsuhail.com/'; APPS = os.environ.get('APPS') or 'app-movil/play/salida'; CHROME = 'com.android.chrome'; SUPER, KEBAB = 'es.suhail.club', 'es.suhail.kebab'; ROTULO = {SUPER: 'Club Suhail', KEBAB: 'Kebab Suhail'}
m = Movil(sys.argv[1] if len(sys.argv) > 1 else 'movil'); esta = lambda s: f"!!document.querySelector({s!r})"; lista = "document.readyState==='complete' && typeof Club!=='undefined'"; portada = "document.querySelector('#portada')&&!document.querySelector('#portada').hidden"
SOLA = "(matchMedia('(display-mode:standalone)').matches||document.referrer.indexOf('android-app://es.suhail')===0)"; DE_CHROME = ('/url_bar', '/toolbar', '/title_bar', '/title_url_container', '/close_button', '/custom_tabs_handle_view', '/control_container', '/location_bar')

def banderas(t): sh(f"am force-stop {CHROME}"); sh(f"echo '_ {t}' >/data/local/tmp/chrome-command-line"); m.p = None; m.pag.clear(); m.marcos.clear(); m.sordas.clear(); time.sleep(1)
def cierra(*q): [sh(f'am force-stop {x}') for x in (*q, CHROME)]; m.p = None; m.pag.clear(); m.marcos.clear(); m.sordas.clear(); time.sleep(1.2)
def toca_icono(p): return sh(f'am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000 -n {p}/es.suhail.tienda.Entrada') # lo mismo que hace la pantalla de inicio al tocar el icono
def de_chrome(L=None): return sorted({f"{x.id.split('/')[-1]}{' «' + x.t[:60] + '»' if x.t else ''}" for x in (m.arbol() if L is None else L) if x.paq == CHROME and ':id/' in x.id and x.Y > x.y and x.X > x.x})
def barra(L=None): return [x for x in de_chrome(L) if ('/' + x.split(' ')[0]) in DE_CHROME]
def paginas(): return [f"{x['url'][:60]} {(lambda p: p.js('document.visibilityState', 4))(m.pag.get(x['id']) or __import__('movil').Pagina(x)) if x['url'].startswith('http') else ''}" for x in m.paginas()]
def tarea(): return ' | '.join(limpio(x)[:150] for x in sh("dumpsys activity activities | grep -E '(Hist|\\* Hist) ?#|ActivityRecord\\{' | grep -E 'suhail|chrome' | head -8").split('\n'))
def abierta(que, cond=lista, s=45, foto=''):
    """espera a que la app enseñe eso y mira que no se vea nada de Chrome"""
    ok = m.elige(SOLA, s) and m.hasta(f'{lista} && ({cond})', 25); m.mira(f'{que}: se abre la tienda', ok, m.encima() if ok else f'{m.encima()} {m.dicen()[:14]}'); ok or rota(); time.sleep(1.5); L = m.arbol(); b = barra(L); w = next((x for x in L if x.clase.endswith('WebView')), None)
    m.mira(f'{que}: a pantalla completa, sin la barra de la dirección', ok and not b, f"{b} de Chrome se ve {de_chrome(L)[:12]} · la página va de {w and (w.x, w.y, w.X, w.Y)} en {m.ancho}x{m.alto}"); foto and m.quieta(foto, .3); return ok

def rota():
    """por qué se ha cerrado la app, si se ha cerrado ella sola"""
    v = sh("logcat -b crash -d -v brief | grep -v '^-' | grep -E 'Process|PID|FATAL|Exception|Error|Cmdline|name:|signal|Abort' | head -12"); v and m.di('SE HA CERRADO SOLA:', limpio(v)[:900]); sh('logcat -b crash -c')

def pon_apps():
    m.dato('Android', f"{sh('getprop ro.build.version.release')} (API {m.api}), {m.ancho}x{m.alto} a {round(m.dens * 160)}"); m.dato('Chrome', m.version()); m.dato('Servicios de Google', m.version('com.google.android.gms'))
    r = adb('install', '-r', f'{APPS}/supermercado.apk', t=180); m.mira('la app del súper se instala', 'Success' in r, r[-200:]); m.dato('versión', re.findall(r'(?:versionName=\S+|versionCode=\d+|targetSdk=\d+|minSdk=\d+)', sh(f'dumpsys package {SUPER}'))[:4]); m.dato('permisos que pide', re.findall(r'(android\.permission\.\w+|es\.suhail\S+)(?:: granted=(\w+))?', sh(f"dumpsys package {SUPER} | grep -A14 'requested permissions'"))[:8]); enlaces(SUPER, 90)
def enlaces(p, s=0):
    """lo que Android sabe de los enlaces de la app: si está comprobado, el QR del cartel abre la app sin preguntar nada"""
    if m.api < 31: v = sh(f"dumpsys package domain-preferred-apps | grep -A3 {p}") or sh(f"dumpsys package {p} | grep -A6 -i 'verif'"); m.dato('enlaces de la app', limpio(v)[:300]); return 'always' in v or 'verified' in v.lower()
    if s: sh(f'pm verify-app-links --re-verify {p}')
    fin = time.time() + s
    while True:
        v = limpio(sh(f'pm get-app-links {p}')); ok = 'clubsuhail.com: verified' in v
        if ok or time.time() > fin: break
        time.sleep(5)
    m.mira(f'Android da por buenos los enlaces de «{ROTULO[p]}»', ok, v[:300]); return ok

def primera():
    """el que estrena el móvil: no ha abierto Chrome nunca. Lo que le sale la primera vez que toca la app, sin quitarle a Chrome ninguna de sus ventanas"""
    cierra(SUPER); sh(f'pm clear {CHROME}'); banderas(''); m.casa(); t = time.time(); r = toca_icono(SUPER); m.dato('al tocar el icono', limpio(r)[:220]); [(m.foto(f'P0-estreno-{i}'), time.sleep(.5)) for i in range(4)]
    for i in range(6):
        L = m.arbol(); m.di('en la pantalla', m.encima(), m.dicen(L)[:16]); m.foto(f'P0-estreno-ventana-{i}')
        if m.elige(SOLA, 3): break
        b = m.busca(r'(aceptar|accept)( (y|&|and) continu.*)?|continuar.*|continue.*|entendido|got it|usar sin (una )?cuenta|use without an account|seguir sin.*|no,? (gracias|thanks).*|más tarde|not now|ahora no', m.nativo(L), clase='Button|TextView')
        if b: m.di('toca', b.t); m.toca(b); time.sleep(3)
    m.dato('del icono a la tienda, estrenando Chrome', f'{time.time() - t:.0f} s'); abierta('la primera vez, con Chrome sin estrenar', portada, 40, 'P1-estreno-portada'); m.dato('avisos y ventanas que quedan', m.dicen()[:14]); m.fallos('la primera vez')

def portada_():
    """con Chrome ya usado: el arranque, la portada roja, las ofertas y el botón de atrás"""
    banderas('--disable-fre --no-first-run --no-default-browser-check --disable-search-engine-choice-screen'); cierra(SUPER); m.casa(); t = time.time(); r = toca_icono(SUPER); m.foto('P2-arranque-0'); m.foto('P2-arranque-1'); m.foto('P2-arranque-2'); m.dato('Android dice', limpio(r)[:200]); ok = abierta('desde el icono', portada, 45, 'P2-portada'); m.dato('del icono a la portada', f'{time.time() - t:.1f} s, con las capturas de por medio'); m.dato('actividades', tarea())
    if not ok: return
    m.dato('la web sabe que está puesta', m.web("location.href+' · '+document.referrer+' · guardar '+(typeof Cartera!=='undefined'?!Cartera.puesta:'?')")); m.mira('los tres botones de la portada', m.web("[...document.querySelectorAll('.bot a')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()).join('|')").startswith('Crear mi cuenta|Ya soy socio|Ver las ofertas'), m.web("[...document.querySelectorAll('.bot a')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()).join('|')"))
    m.mira('al dejar pulsado el icono no sale nada en inglés', 'SITE_SETTINGS' not in sh(f'dumpsys shortcut {SUPER}'), sh(f'dumpsys shortcut {SUPER} | grep -i -A3 shortcutinfo')[:200]); m.mira('no pide permiso de avisos al entrar', not m.busca('permitir|allow', clase='Button'), sh(f"dumpsys package {SUPER} | grep POST_NOTIFICATIONS")[:160]); m.pulsa('=Ver las ofertas'); m.mira('«Ver las ofertas» enseña las ofertas', m.hasta("Club.en==='ofertas' && document.querySelectorAll('.of2').length>0", 25), m.web('Club.en')); m.quieta('P3-ofertas', 2)
    m.pulsa('.of2'); m.hasta(esta('#mod.on'), 6); m.quieta('P3-oferta'); m.atras(); m.mira('atrás cierra la oferta y sigue en la app', m.web(f"!document.querySelector('#mod.on')&&Club.en==='ofertas'"), m.encima()); m.fallos('la portada y las ofertas')

def cuenta():
    """hasta la puerta de crear la cuenta, con el teclado, y las páginas legales. No se manda nada"""
    cierra(SUPER); toca_icono(SUPER); abierta('para crear la cuenta', portada); m.pulsa('=Crear mi cuenta'); m.mira('«Crear mi cuenta» abre el formulario', m.hasta(esta('#fEntrar'), 10)); m.quieta('P4-alta'); m.mira('dentro de la app no se ofrece ponerla ni guardar la foto', not m.web(esta('[data-instala],.guarda'))); m.pulsa('#aN'); time.sleep(1.5); m.mira('sale el teclado', m.teclado()); m.escribe('Francisco'); m.mira('el teclado no tapa lo que se escribe', m.web("(r=>r.bottom<=visualViewport.offsetTop+visualViewport.height&&r.top>=visualViewport.offsetTop)(document.querySelector('#aN').getBoundingClientRect())")); m.quieta('P4-teclado')
    m.atras(1.2); a = m.web("(a=>a?a.getAttribute('href'):'')([...document.querySelectorAll('a[href*=condiciones],a[href*=privacidad]')].find(a=>a.offsetHeight))"); m.dato('el enlace legal del formulario', a)
    if a: legal(f'a[href="{a}"]', 'P5-condiciones', 'las condiciones', "(document.querySelector('#aN')||{}).value==='Francisco'", 'al formulario, con lo escrito')
    m.web("Club.ve('cuenta')"); m.hasta(esta('a.fila[href*=privacidad]'), 8); m.quieta('P5-mi-cuenta'); legal('a.fila[href*=privacidad]', 'P5-privacidad', 'la privacidad', "Club.en==='cuenta'", 'a «Mi cuenta»')
    m.fallos('crear la cuenta')

def legal(q, foto, que, cond, donde):
    """una página legal se abre dentro de la app y se vuelve con «atrás»"""
    m.pulsa(q); time.sleep(4); L = m.arbol(); m.foto(foto); m.di(que, 'se abre en', m.encima(), 'de Chrome se ve', de_chrome(L)[:8], tarea()); m.p = None; m.dato('página', m.web('location.href+" · "+document.title')); m.atras(2); m.p = None; m.mira(f'de {que} se vuelve con «atrás» {donde}', m.hasta(f'{lista} && ({cond})', 12), m.encima()); m.foto(f'{foto}-vuelta')

def fuera():
    """lo que sale de la app: el mapa, el teléfono y WhatsApp. Se vuelve con «atrás»"""
    cierra(SUPER); toca_icono(SUPER); abierta('para salir y volver', portada); m.web("Club.ve('cuenta')"); m.hasta(esta('.tda'), 10); m.dato('enlaces que salen', m.web("[...document.querySelectorAll('a[href^=http],a[href^=tel]')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()+' → '+a.href.slice(0,60)).join(' · ')"))
    for i, (q, que) in enumerate((('a[href*="google.com/maps"]', 'el mapa'), ('a[href^="tel:"]', 'llamar'), ('a[href*="wa.me"]', 'WhatsApp'))):
        n = m.web(f"(e=>e?1:0)([...document.querySelectorAll({q!r})].find(a=>a.offsetHeight))")
        if not n: m.dato(que, 'no está en esta pantalla'); continue
        m.pulsa(q); time.sleep(5); L = m.arbol(); m.foto(f'P6-fuera-{i}'); m.di(que, 'se abre en', m.encima(), m.dicen(L)[:10]); m.mira(f'{que} sale de la app', CHROME + '/org.chromium.chrome.browser.customtabs.CustomTabActivity' not in m.encima() or barra(L), m.encima())
        for _ in range(4):
            m.p = None; m.atras(1.6)
            if m.elige(f"{SOLA} && typeof Club!=='undefined'", 3): break
        ok = m.elige(f"{SOLA} && typeof Club!=='undefined'", 25 if 'customtabs' in m.encima() else 5); L = m.arbol(); m.mira(f'de {que} se vuelve a la app, a pantalla completa', ok and not barra(L), f'{m.encima()} {barra(L)}'); m.foto(f'P6-vuelta-{i}'); m.dato(f'al volver de {que} está en', m.web('Club.en') if ok else 'nada')
        if ok and m.web('Club.en') != 'cuenta': m.web("Club.ve('cuenta')"); m.hasta(esta('.tda'), 10)

def cartel():
    """el QR del cartel con la app ya puesta: cerrada del todo, y abierta en otra pantalla"""
    ok = enlaces(SUPER); cierra(SUPER); m.casa(); m.abre(WEB + '#super'); time.sleep(3); L = m.arbol(); m.foto('P7-cartel'); m.di('el cartel abre', m.encima(), m.dicen(L)[:8]); abierta('el QR del cartel, con la app cerrada', esta('#fEntrar'), 40, 'P7-cartel-alta'); m.dato('dirección', m.web('location.href'))
    m.casa(); toca_icono(SUPER); time.sleep(2); m.elige(SOLA, 10); m.dato('al volver por el icono sigue en', m.web('Club.en') if m.p else m.encima()); m.casa(); m.abre(WEB + '#super'); time.sleep(6); m.foto('P7-cartel-abierta'); m.dato('páginas', paginas()); m.dato('tareas', limpio(sh("dumpsys activity activities | grep -E '^ *(\\* )?(Task\\{|TaskRecord|Hist)' | grep -E 'suhail|chrome' | head -12"))[:900]); abierta('el QR del cartel, con la app abierta', esta('#fEntrar'), 40, 'P7-cartel-abierta-2'); m.dato('dirección', m.web('location.href')); m.dato('actividades', tarea()); m.atras(1.5); m.dato('atrás desde ahí', m.encima()); m.atras(1.5); m.dato('y otra vez', m.encima()); m.foto('P7-cartel-atras')
    m.casa(); m.abre(WEB + 'kebab.html'); time.sleep(5); m.foto('P7-enlace-del-kebab'); m.p = None; m.dato('el enlace del Kebab, sin su app puesta, se abre en', f"{m.encima()} {m.dicen()[:6]}")

def misma_cuenta():
    """quien ya tenía la cuenta en Chrome la encuentra en la app: comparten lo guardado"""
    cierra(SUPER); m.abre(WEB, '-p ' + CHROME); ok = m.hasta(lista, 40); m.dato('en Chrome', f"{m.encima()} {m.web('location.href') if ok else ''}"); m.web("localStorage.setItem('prueba-app','hola')"); m.casa(); toca_icono(SUPER); abierta('después de haber usado Chrome', portada); m.mira('la app ve lo mismo que Chrome: quien ya tenía cuenta sigue dentro', m.web("localStorage.getItem('prueba-app')") == 'hola', m.web("localStorage.getItem('prueba-app')")); m.web("localStorage.removeItem('prueba-app')")

def sin_red():
    """modo avión, todo cerrado, y a la app desde el icono"""
    cierra(SUPER); r = sh('cmd connectivity airplane-mode enable'); re.search('unknown|error|usage', r, re.I) and sh('svc wifi disable; svc data disable'); time.sleep(4)
    try: toca_icono(SUPER); time.sleep(3); m.foto('P8-sin-internet-0'); abierta('sin internet', 'true', 40, 'P8-sin-internet'); m.dato('sin internet enseña', m.web("(document.querySelector('.bot')||document.body).innerText.replace(/\\s+/g,' ').slice(0,160)"))
    finally: sh('cmd connectivity airplane-mode disable; svc wifi enable; svc data enable'); time.sleep(8)

def gira():
    """de lado y de noche: la app se queda de pie y con sus colores"""
    cierra(SUPER); toca_icono(SUPER); abierta('para girar', portada); sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); time.sleep(3); f = m.foto('P9-de-lado'); from PIL import Image; w, h = Image.open(f).size; m.mira('con el móvil de lado, la app sigue de pie', h > w, f'{w}x{h}'); sh('settings put system user_rotation 0'); time.sleep(2)
    if m.api >= 29: cierra(SUPER); sh('cmd uimode night yes'); toca_icono(SUPER); m.foto('P9-noche-arranque'); abierta('de noche', portada, 45, 'P9-noche'); m.pulsa('=Ver las ofertas'); time.sleep(3); m.quieta('P9-noche-ofertas'); sh('cmd uimode night no'); time.sleep(2)

def recientes():
    """en la lista de apps abiertas sale con su nombre, no como Chrome"""
    cierra(SUPER); m.casa(); toca_icono(SUPER); abierta('para ver las apps abiertas', portada); m.tecla(187); time.sleep(3); m.foto('P10-recientes'); L = [x.t for x in m.arbol() if x.t]; r = re.findall(r'label="([^"]*)"', sh('dumpsys activity activities')); m.mira(f'en las apps abiertas sale «{ROTULO[SUPER]}»', any(ROTULO[SUPER] in x for x in L + r), f'{L[:14]} {r[:6]}'); m.casa()
    sh(f'input swipe {m.ancho // 2} {int(m.alto * .75)} {m.ancho // 2} {int(m.alto * .15)} 250'); time.sleep(2); L = m.arbol(); n = next((x for x in L if x.t == ROTULO[SUPER]), None); m.foto('P10-cajon'); m.mira('el icono sale con las demás apps', n, [x.t for x in L if x.t][:30])

def kebab():
    """la del Kebab, que hoy solo enseña «llega pronto», y las dos juntas: cada enlace abre la suya"""
    if not os.path.exists(f'{APPS}/kebab.apk'): return m.di('sin la app del Kebab')
    r = adb('install', '-r', f'{APPS}/kebab.apk', t=180); m.mira('la app del Kebab se instala al lado', 'Success' in r, r[-160:]); enlaces(KEBAB, 90); cierra(SUPER, KEBAB); m.casa(); toca_icono(KEBAB); time.sleep(4); ok = m.elige(SOLA, 40); time.sleep(2); L = m.arbol(); m.foto('P11-kebab'); m.mira('la del Kebab se abre a pantalla completa', ok and not barra(L), f'{barra(L)} {m.encima()}'); m.dato('enseña', m.web("location.href+' · '+document.body.innerText.replace(/\\s+/g,' ').slice(0,160)") if ok else m.dicen()[:10])
    cierra(SUPER, KEBAB); m.casa(); m.abre(WEB + '#super'); abierta('con las dos puestas, el cartel del súper', esta('#fEntrar')); m.dato('abre', tarea()); cierra(SUPER, KEBAB); m.casa(); m.abre(WEB + 'kebab.html#tarjeta'); time.sleep(6); m.p = None; m.foto('P11-cartel-kebab'); m.dato('con las dos puestas, el cartel del Kebab abre', tarea())

def otra_firma():
    """la misma app firmada por otro: tiene que salir la barra de la dirección. Es lo que verían los clientes si faltara la firma de Google en assetlinks.json"""
    f = f'{SALE}/apk/otra-firma.apk'
    if not os.path.exists(f): return m.di('sin la app de otra firma')
    adb('uninstall', KEBAB); adb('uninstall', SUPER); r = adb('install', f, t=180); m.dato('instalada', r[-80:]); cierra(SUPER); m.casa(); toca_icono(SUPER); time.sleep(12); L = m.arbol(); m.foto('P12-otra-firma'); m.mira('con otra firma sí sale la barra: la prueba distingue', bool(barra(L)), f'{barra(L)} {m.encima()} {de_chrome(L)[:10]}'); adb('uninstall', SUPER)

PARTES = {'pon_apps': pon_apps, 'primera': primera, 'portada': portada_, 'cuenta': cuenta, 'fuera': fuera, 'cartel': cartel, 'misma_cuenta': misma_cuenta, 'sin_red': sin_red, 'gira': gira, 'recientes': recientes, 'kebab': kebab, 'otra_firma': otra_firma}
L = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] else list(PARTES)
for x in L:
    print(f'::group::{x}', flush=True); t = time.time()
    try: PARTES[x]()
    except Exception as e:
        print(''.join(traceback.format_tb(e.__traceback__)[-3:]), flush=True); m.mira(f'«{x}» llega hasta el final', False, f'{type(e).__name__}: {str(e)[:400]}')
        try: m.foto(f'{x}-donde-se-paro'); m.di('en la pantalla', m.encima(), m.dicen()[:30])
        except Exception as e2: m.di('ni la captura', e2)
        if not m.vivo(): m.di('EL MÓVIL SE HA CAÍDO en', x); print('::endgroup::', flush=True); m.revela(); break
    m.di(f'{x}: {time.time() - t:.0f} s'); print('::endgroup::', flush=True); m.revela()
print(f'\n==== RESUMEN de {m.nombre}: {m.bien} bien y {len(m.mal)} mal, con Chrome {m.version()} ===='); [print('MAL  ', x) for x in m.mal]; sys.exit(1 if m.mal else 0)
