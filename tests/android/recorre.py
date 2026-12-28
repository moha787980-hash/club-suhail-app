"""Recorre las dos apps en un Android como un cliente: con el dedo, el teclado del móvil, el botón de atrás y los iconos. Lo lanza pasa.sh.
Uso: SALE=/tmp/android python3 tests/android/recorre.py «nombre del móvil» [partes, por ejemplo verdad,alta]
Cada comprobación sale en una línea con BIEN o MAL, y al final el resumen. Si una parte se para, saca la captura y lo que había en la pantalla y la repite una vez: en un móvil recién encendido, la Play Store cierra Chrome para ponerlo al día. Sale con 99 si se ha caído el móvil entero."""
import json, os, re, subprocess, sys, time, traceback, urllib.request
from PIL import Image, ImageStat
from movil import Movil, Falla, SALE, NO, MIRA, adb, sh, limpio

WEB = 'https://clubsuhail.com/'; P = os.environ.get('PUERTO') or '8899'; B = f'http://localhost:{P}/'; otro = lambda x: f'http://{x}.localhost:{P}/' # la misma tienda con otro nombre: para Chrome es otra web, así que sirve de móvil recién comprado o de otra persona
P2 = os.environ.get('PUERTO2') or '8898'; vez = 1; nuevo = lambda x: otro(x + '2' * (vez == 2)); tel = lambda t: t[:-1] + '9' if vez == 2 else t # al repetir una parte, otra persona en otro móvil
BD = os.environ.get('BD') or 'android'; TEL, TELK = '600111222', '600333444'
CHROME = 'com.android.chrome'; m = Movil(sys.argv[1] if len(sys.argv) > 1 else 'movil'); hecho = {}

def sql(q): r = subprocess.run(['psql', '-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', BD, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q], capture_output=True, text=True); return r.stdout.strip() if not r.returncode else m.di('la base dice', r.stderr.strip()[:200]) or ''
corto = lambda f, r=os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../web/'): json.loads((urllib.request.urlopen(r + f, timeout=30).read() if '://' in r else open(r + f, 'rb').read()).decode())['short_name'] # lo que pone debajo del icono
SUPER, KEBAB = corto('manifest.webmanifest'), corto('kebab.webmanifest')
m.chrome = int((re.findall(r'versionName=(\d+)', sh(f'dumpsys package {CHROME}')) or [999])[0])
def tarjeta(tel, club): return sql(f"select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='{tel}' and c.club='{club}' and c.baja is null and t.estado='activa' order by t.asignada desc limit 1")
caja = lambda q: sql(f"begin; set local request.jwt.claim.role='service_role'; select {q}; commit")
esta = lambda s: f"!!document.querySelector({s!r})"
MODO = "(matchMedia('(display-mode:standalone)').matches?'a pantalla completa':'en el navegador')+(Club.instalar?', y ofrece poner la app':', y no ofrece poner la app')"
OSCURO = "matchMedia('(prefers-color-scheme:dark)').matches"
dice = lambda s: f"((e)=>e?e.innerText.replace(/[\\s\\u00a0]+/g,' ').trim():'')(document.querySelector({s!r}))"

def abre(url, cond='', s=40, foto='', app=''):
    """abre la dirección como la cámara y espera a que se vea eso. Dice cuánto ha tardado"""
    m.vieja(); t = time.time(); m.abre(url, app); fin = t + s; vez = 0
    while time.time() < fin:
        if m.hasta("document.readyState==='complete' && typeof Club!=='undefined'" + ' && !window.__vieja' * (time.time() < t + 5) + (f' && {cond}' if cond else ''), 6): return round(time.time() - t, 1)
        vez += 1; vez < 5 and m.despeja(foto)
    raise Falla(f'{url} no llega a enseñar lo que toca. En la pantalla: {m.encima()} {m.dicen()[:14]}')
def opciones(mas=''): cierra(); sh(f"echo '_ --disable-fre --no-first-run --no-default-browser-check --disable-search-engine-choice-screen {mas}' >/data/local/tmp/chrome-command-line")
def cierra(): m.cierra_pestanas(); sh(f'am force-stop {CHROME}'); time.sleep(1.2)

# ---- 0. qué móvil es, y dejarlo como el de un cliente ----
def prepara():
    v = lambda p: (re.findall(r'versionName=(\S+)', sh(f'dumpsys package {p}')) or ['no está'])[0]
    m.dato('Android', f"{sh('getprop ro.build.version.release')} (API {m.api}), {sh('getprop ro.product.model')}, {sh('getprop ro.build.type')}, {m.ancho}x{m.alto} a {round(m.dens * 160)}, {sh('getprop ro.build.fingerprint')}")
    m.dato('Chrome', m.version()); m.dato('WebView', sh("dumpsys webviewupdate | grep -m1 'Current WebView package'")); m.dato('Servicios de Google', v('com.google.android.gms')); m.dato('Play Store', v('com.android.vending')); m.dato('cuentas de Google', sh("dumpsys account | grep -m1 -E 'Accounts: [0-9]+'"))
    m.dato('pantalla de inicio', sh('cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN | tail -1')); m.dato('abre los enlaces', sh(f"cmd package resolve-activity --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d {WEB} | tail -1")); m.dato('idioma', f"{sh('getprop persist.sys.locale')} / {sh('settings get system system_locales')} / {sh('getprop ro.product.locale')}")
    m.dato('otros que abren webs', sh("pm list packages | grep -i -E 'webview|browser|firefox|visor'").replace('\n', ' ')); m.dato('hora', sh('date')); m.dato('teclado', sh('settings get secure default_input_method'))
    m.casa(); m.foto('00-inicio-del-movil'); m.di('se ve', m.dicen()[:30])

# ---- 1. la web de verdad, solo mirando ----
def viejisimo():
    """un Chrome de antes del 73, el de fábrica de un Android 9, no trae Object.fromEntries, y la app lo usa al pintar cada pantalla: se apunta qué sale, y lo demás se prueba en la web con el arreglo puesto"""
    global B, P; bien = {}
    if m.chrome >= 73 or P == P2: return False
    for k, u in (('14-verdad', WEB), ('14-pruebas', B)):
        cierra(); m.abre(u + '#super'); time.sleep(16); m.despeja('14'); m.foto(f'{k}-cartel'); m.dato(f'{u} se ve', m.web("document.body.innerText.replace(/\\s+/g,' ').trim().slice(0,240)")); m.dato('el menú de abajo', m.web("document.querySelector('.nav').innerText.replace(/\\s+/g,' ').trim()||'vacío'")); bien[k] = m.fallos(f'el cartel con un Chrome {m.chrome}, en {u}')
    hecho['rota'] = not bien['14-verdad']
    if bien['14-pruebas']: return hecho['rota'] # ya está arreglado en la app, aunque quizá sin publicar
    P = P2; B = f'http://localhost:{P}/'; adb('reverse', f'tcp:{P}', f'tcp:{P}'); m.di('OJO   lo que sigue, con el arreglo puesto'); return True
def verdad():
    if viejisimo(): return
    s = abre(WEB, "!document.querySelector('#portada').hidden", foto='10'); m.lista(); m.quieta('10-verdad-portada', 2.5); m.dato('la portada de verdad, desde que se abre el enlace', f'{s} s'); m.dato('versión publicada', m.web('caches.keys().then(k=>k.join())'))
    m.mira('la portada roja sale con sus tres botones', m.web("[...document.querySelectorAll('.bot a')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()).join('|')").startswith('Crear mi cuenta|Ya soy socio|Ver las ofertas'), m.web("[...document.querySelectorAll('.bot a')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()).join('|')")); m.dato('barra de Chrome', m.dicen()[:10]); m.fallos('la portada de verdad')
    m.pulsa('=Ver las ofertas'); m.mira('«Ver las ofertas» lleva a las ofertas', m.hasta("Club.en==='ofertas' && document.querySelectorAll('.of2').length>0", 25), m.web('Club.en')); m.quieta('11-verdad-ofertas', 2.5); fin()
    m.mira('las ofertas de verdad salen todas con su foto', m.web("(l=>l.length>0&&l.every(b=>{const i=b.querySelector('img');return i&&i.complete&&i.naturalWidth>50}))([...document.querySelectorAll('.of2')])"), m.web("[...document.querySelectorAll('.of2')].map(b=>b.innerText.replace(/[\\s\\u00a0]+/g,' ').trim()+' ('+((b.querySelector('img')||{}).naturalWidth||0)+')').join(' · ')")); m.quieta('12-verdad-ofertas-abajo')
    m.pulsa('.of2'); m.hasta(esta('#mod.on'), 6); m.quieta('13-verdad-oferta'); m.atras(); m.mira('atrás cierra la oferta y sigue en la app', m.web(f"!document.querySelector('#mod.on')&&Club.en==='ofertas'")); m.fallos('las ofertas de verdad')
    # el cartel: con Chrome cerrado del todo, como quien apunta con la cámara
    cierra(); s = abre(WEB + '#super', esta('#fEntrar'), foto='14'); m.quieta('14-verdad-cartel', 2); m.mira('el QR del cartel abre «Crea tu cuenta»', 'Crea tu cuenta' in m.web(dice('#pantalla')), m.web('location.href')); m.dato('del QR al formulario, con Chrome cerrado', f'{s} s'); m.fallos('el cartel de verdad')
def fin():
    """baja hasta el final de la página con el dedo, para que carguen todas las fotos"""
    for _ in range(14):
        if m.web('innerHeight+scrollY>=document.documentElement.scrollHeight-4'): break
        m.desliza(m.alto * .45)
    time.sleep(1)

# ---- 3. poner la app en el móvil ----
SI = r'instalar|install|añadir|add|agregar|añadir automáticamente|add automatically|añadir a (la )?pantalla de inicio|add to home screen'
def puestas(): return sh("pm list packages | grep -i webapk").replace('package:', '').split()
def atajos(): return re.findall(r'shortLabel=([^,]*Suhail)', sh('dumpsys shortcut'))
def quita_iconos(): sh(f'cmd shortcut clear {CHROME}; pm clear $(cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN | tail -1 | cut -d/ -f1)'); time.sleep(4); m.casa(); m.di('iconos quitados, quedan', atajos()) # la pantalla de inicio, como recién comprado
def espera_boton(s=90):
    """Chrome lo ofrece cuando quiere: hace falta haber tocado algo y llevar un rato. Dice cuántos segundos ha tardado desde que se abrió la página"""
    fin = time.time() + s; n = 0
    while time.time() < fin:
        try:
            if m.web('!!Club.instalar'): return max(1, m.web('Math.round(performance.now()/1000)'))
        except Falla: pass
        n += 1; time.sleep(1); n % 6 or m.desliza(m.alto * (.2 if n % 12 else -.2)) # como quien mira la página: Chrome cuenta lo que se toca y se mueve
    return 0
def porque():
    """lo que dice Chrome por dentro de si la app se puede poner, y con qué nombre y direcciones"""
    try: p = m.pagina(); e = p.pide('Page.getInstallabilityErrors'); a = p.pide('Page.getAppManifest'); return f"pegas: {[x['errorId'] for x in e.get('installabilityErrors', [])] or 'ninguna'} · manifiesto: {a.get('url')} {[x['message'] for x in a.get('errors', [])] or 'sin errores'}"
    except Exception as e: return f'no lo dice: {str(e)[:120]}'
DICHO = "[...document.querySelectorAll('.hecho')].map(e=>e.innerText).join('|')"
def pon(nombre, foto, no=False):
    """toca «Poner la app en mi móvil» y contesta a las ventanas que salgan. Dice qué ha quedado: una app de verdad (WebAPK), un acceso directo o nada"""
    antes, habia = puestas(), atajos().count(nombre); m.pulsa('[data-instala]'); time.sleep(3)
    boton = lambda N: next((x for x in N if re.fullmatch(SI, x.t, re.I) and re.search('Button|TextView', x.clase) and not re.search('title|name', x.id, re.I)), None)
    for i in range(4):
        m.foto(f'{foto}-ventana-{i + 1}'); L = m.arbol(); N = m.nativo(L); m.di('la ventana de poner la app dice', m.dicen(L)[:16], m.encima())
        if no: m.atras(1.5); m.foto(f'{foto}-ha-dicho-que-no'); return 'no'
        b = boton(N)
        if not b: break
        m.di('toca', b.t, b.id); m.toca(b); time.sleep(4)
    m.di('por dentro:', ' | '.join([x[33:220] for x in adb('logcat', '-d', '-v', 'time', t=40).split('\n') if re.search('webapk|WebApk|PlayInstall|Finsky.*[Ii]nstall', x)][-14:]))
    t = time.time()
    for i in range(75):
        if i % 6 == 5: # la segunda ventana, la de Android, puede tardar más de un minuto si la Play Store está ocupada
            b = boton(m.nativo())
            if b: m.foto(f'{foto}-ventana-tarde'); m.dato('la segunda ventana ha tardado', f"{time.time() - t:.0f} s más · mientras, la app decía: {m.web(DICHO)}"); m.toca(b); time.sleep(3)
        nuevas = [x for x in puestas() if x not in antes]
        if nuevas: return 'app de verdad (WebAPK) ' + ' '.join(nuevas)
        if atajos().count(nombre) > habia: return 'acceso directo'
        time.sleep(2)
    return 'nada'
def icono(nombre, foto):
    """busca el icono en la pantalla de inicio y, si no está, en el cajón de las aplicaciones. Lo recorta para verlo bien"""
    for i, va in enumerate(['inicio', 'inicio-2', 'inicio-3', 'cajon']):
        if va == 'inicio': m.casa()
        elif va == 'cajon': m.casa(); sh(f'input swipe {m.ancho // 2} {int(m.alto * .75)} {m.ancho // 2} {int(m.alto * .15)} 250'); time.sleep(2)
        else: sh(f'input swipe {int(m.ancho * .85)} {m.alto // 2} {int(m.ancho * .15)} {m.alto // 2} 250'); time.sleep(1.2)
        L = m.arbol(); n = next((x for x in L if x.t == nombre and x.X > x.x and 'launcher' in x.paq), None)
        if n: f = m.foto(f'{foto}-{va}'); r = f'{SALE}/entera-{foto}-icono.png'; Image.open(f).crop((max(0, n.x - 8), max(0, n.y - 8), n.X + 8, n.Y + 8)).save(r); m.fotos.append(r); m.di('el icono está en', va, n); return n
        if va in ('inicio', 'cajon'): m.foto(f'{foto}-{va}-sin-icono')
    return None
def desde_icono(nombre, foto, cond, que):
    n = icono(nombre, foto)
    if not m.mira(f'queda el icono «{nombre}»', n): return False
    t = time.time(); m.toca(n); ok = m.elige("matchMedia('(display-mode:standalone)').matches", 40) and m.hasta(f"document.readyState==='complete' && typeof Club!=='undefined' && ({cond})", 25); m.dato('desde que se toca el icono hasta que se ve', f'{time.time() - t:.1f} s'); time.sleep(2); L = m.arbol(); f = m.quieta(f'{foto}-abierta', .2); a = m.encima()
    m.mira(que, ok, a); m.mira(f'«{nombre}» se abre a pantalla completa, sin la barra de Chrome', m.web("matchMedia('(display-mode:standalone)').matches") and not [x for x in L if x.id.endswith(('url_bar', '/toolbar'))], f"{a} {m.dicen(L)[:6]}"); return ok
def instala_verdad():
    """la web de verdad, sin cuenta: ponerla en el móvil no escribe nada en ella"""
    if hecho.get('rota'): return m.di('la de verdad no arranca en este Chrome: ya lo ha dicho «verdad»')
    quita_iconos(); cierra(); abre(WEB + '#ofertas', esta('.of2')); m.pulsa('.nav [data-ve=inicio]'); t = espera_boton(); m.mira('la web de verdad: Chrome ofrece poner la app', t, f'a los {t} s de abrir la página'); m.dato('ya puestas', f'{puestas()} {atajos()}'); m.dato('Chrome', porque())
    if not t: return
    S = corto('manifest.webmanifest', WEB); q = pon(S, '15-verdad'); m.dato('LO QUE QUEDA al poner la app desde la web de verdad', q); m.foto('15-verdad-despues'); m.dato('lo que dice la app', m.web("[...document.querySelectorAll('.hecho,#toast.on')].map(e=>e.innerText).join('|')")); hecho['verdad'] = q
    if q == 'nada': return m.mira('la app de verdad se pone en el móvil', False, m.dicen()[:12])
    desde_icono(S, '16-verdad', "document.querySelector('#portada')&&!document.querySelector('#portada').hidden", 'desde el icono, sin cuenta, sale la portada roja')
    m.casa(); abre(WEB + '#super', esta('#fEntrar')); m.quieta('17-verdad-cartel-con-la-app-puesta', 2.5); m.dato('con la app puesta, el QR del cartel se abre en', f"{m.encima()} {m.web(MODO)} {m.dicen()[:6]}")

# ---- 2. la cuenta, con el teclado del móvil ----
def alta():
    global TEL
    if vez == 2 and tarjeta(TEL, 'supermercado'): TEL = tel(TEL) # la primera vez llegó a hacerse la cuenta: ahora, otra persona
    adb('reverse', f'tcp:{P}', f'tcp:{P}'); abre(otro('teclado') + '#super', esta('#fEntrar')); m.pulsa('#aN'); time.sleep(1.5); m.escribe('a'); m.foto('19-teclado-estrenado'); m.pulsa('#aT'); time.sleep(1) # el teclado de Google enseña una vez su bienvenida encima de las teclas: se gasta aquí
    cierra(); s = abre(B + '#super', f"({esta('#fEntrar')}||!!Club.yo)", foto='20'); m.dato('del QR al formulario, en la de pruebas', f'{s} s')
    if not m.web('!!Club.yo'): rellena()
    C = hecho['super'] = tarjeta(TEL, 'supermercado'); m.quieta('25-inicio-con-cuenta')
    m.pulsa('.nav .cod'); m.hasta("!document.querySelector('#codigo').hidden", 6); f = m.quieta('26-mi-codigo', 1.5); m.mira('«Mi código» se lee en la pantalla', C and C in m.lee(f), f'{m.lee(f)} {C}'); m.atras(); m.mira('atrás cierra «Mi código» y no se sale', m.web("document.querySelector('#codigo').hidden&&Club.en==='inicio'"), m.encima())
    m.pulsa('.nav [data-ve=ofertas]'); m.hasta(esta('.of2'), 10); m.pulsa('.of2'); m.hasta(esta('#mod.on'), 6); m.atras(); m.mira('atrás cierra una oferta y no se sale', m.web("!document.querySelector('#mod.on')&&Club.en==='ofertas'"), m.encima()); m.atras(); m.mira('atrás desde Ofertas vuelve al inicio', m.web("Club.en") == 'inicio', m.encima()); m.fallos('el alta')
def rellena():
    m.quieta('20-alta', 1.5)
    m.pulsa('#aN'); time.sleep(1.5); m.mira('al tocar «Nombre» sale el teclado', m.teclado()); m.escribe('Francisco'); m.mira('el teclado no tapa el nombre', ve('#aN'), m.web('innerHeight+" "+visualViewport.height')); m.quieta('21-teclado-nombre')
    m.pulsa('#aT'); time.sleep(1); m.escribe(TEL); time.sleep(.5); m.mira('el teclado no tapa el teléfono', ve('#aT')); m.quieta('22-teclado-telefono'); m.mira('lo escrito está donde toca', m.web("document.querySelector('#aN').value+'|'+document.querySelector('#aT').value") == f'Francisco|{TEL}', m.web("document.querySelector('#aN').value+'|'+document.querySelector('#aT').value"))
    m.dato('con el teclado abierto se ve', m.web("[...document.querySelectorAll('#fEntrar input,#fEntrar .cta')].map(e=>{const r=e.getBoundingClientRect();return (e.id||'botón')+' '+(r.bottom<=visualViewport.offsetTop+visualViewport.height&&r.top>=visualViewport.offsetTop?'se ve':'no se ve')}).join(' · ')"))
    m.pulsa('#aC'); m.mira('con el teclado abierto se llega a la casilla y se marca', m.web("document.querySelector('#aC').checked")); m.quieta('23-casilla', .3)
    m.pulsa('#fEntrar .cta'); m.mira('la cuenta se crea y sale «Ya eres socio»', m.hasta("(document.querySelector('#mod.on h3')||{}).innerText==='Ya eres socio'", 25), m.web(dice('#aE')) or m.web(dice('#mod h3'))); m.dato('al salir «Ya eres socio», Chrome ya ofrece poner la app', m.web('!!Club.instalar')); f = m.quieta('24-ya-eres-socio', 1.5); C = hecho['super'] = tarjeta(TEL, 'supermercado'); m.mira('el código de la ventana se lee, y es el suyo', C and C in m.lee(f), f'{m.lee(f)} {C}'); m.dato('los botones de la ventana', m.web("[...document.querySelectorAll('#mod .cta')].map(b=>b.innerText).join('|')"))
    m.atras(); m.mira('atrás cierra «Ya eres socio» y no se sale', m.web(f"!document.querySelector('#mod.on')&&Club.en==='inicio'"), m.encima())
def ve(q):
    r = m.donde(q); return not r.get('nada') and not r['tapa'] and r['y'] - r['h'] / 2 >= -2 and r['y'] + r['h'] / 2 <= r['vh'] + 2

def compra(C): # la de 50,42 € de la caja, con su ticket. Si ya está, no la repite
    caja(f"caja_compra('{C}',5042,'IP-1')"); caja("""caja_ticket('IP-1','{"n":"001-004793","codigo":"9800000047934","l":[{"n":"Dátiles Goul-Ih 1 kg","q":2,"p":399,"i":798},{"n":"Yerba Mate Playadito 1 kg","q":2,"p":650,"i":1300},{"n":"Dátil a granel 500 g","q":1,"p":250,"i":250},{"n":"Caja Roja Nestlé 21 bombones","q":1,"p":695,"i":695},{"n":"Asad negro 100 ml","q":1,"p":1999,"i":1999}],"total":5042,"pago":"tarjeta"}')""")
def cuenta_de(): # si el alta no llegó al final, la hace la caja: lo demás se prueba igual
    C = hecho.get('super') or tarjeta(TEL, 'supermercado')
    if not C: caja(f"caja_alta('','Francisco','','{TEL}',true,true,'supermercado')"); C = tarjeta(TEL, 'supermercado'); m.di('OJO   la cuenta la ha hecho la caja', C)
    hecho['super'] = C; return C
def entra_en(base, con=''):
    """deja abierta la cuenta de Francisco en esa dirección, entrando con su teléfono y sus 4 cifras si hace falta"""
    C = cuenta_de(); abre(base + '#cuenta', "Club.D.negocio", 40, app=con); time.sleep(1); return entra('entrar', TEL, C)
def entra(donde, tl, C):
    m.hasta("typeof Club!=='undefined'&&Club.D.negocio", 15)
    if m.web('!!Club.yo'): return C
    m.web(f"Club.ve('{donde}')"); m.pulsa('[data-alta=ya]'); m.pulsa('#aT'); m.escribe(tl); m.pulsa('#aU'); m.escribe(C[-4:]); m.pulsa('#fEntrar .cta')
    if not m.hasta('!!Club.yo', 25): raise Falla('no puede entrar con sus 4 cifras: ' + str(m.web(dice('#aE'))))
    time.sleep(1.5); m.web("cerrarModal();Club.ve('cuenta')"); return C # al entrar, la app lleva al inicio

def otra():
    """otra persona, en otro móvil: ni con el mismo teléfono ni con cifras inventadas entra en la cuenta de Francisco. Con las de verdad, sí"""
    C = cuenta_de(); cierra(); abre(nuevo('otra') + '#super', esta('#fEntrar')); m.pulsa('#aN'); m.escribe('Rosa'); m.pulsa('#aT'); m.escribe(TEL); m.pulsa('#aC'); m.pulsa('#fEntrar .cta')
    m.mira('con el teléfono de otra persona no se hace otra cuenta: pide las 4 cifras', m.hasta("/ya tiene cuenta/.test((document.querySelector('#aE')||{}).innerText)", 20), m.web(dice('#aE'))); m.quieta('27-ese-telefono-ya-tiene-cuenta')
    m.pulsa('#aU'); m.escribe('0000' if C[-4:] != '0000' else '1111'); m.pulsa('#fEntrar .cta'); time.sleep(3); m.mira('con 4 cifras inventadas no entra', not m.web('!!Club.yo') and m.web(dice('#aE')), m.web(dice('#aE'))); m.quieta('28-cifras-inventadas')
    m.pulsa('#aU'); m.borra(); m.escribe(C[-4:]); m.pulsa('#fEntrar .cta'); m.mira('con sus 4 cifras, Francisco entra desde otro móvil', m.hasta("!!Club.yo&&Club.yo.nombre==='Francisco'", 20), m.web(dice('#aE'))); m.quieta('29-entra-desde-otro-movil', 1.5); m.fallos('entrar desde otro móvil')

def instala():
    """el botón «Poner la app en mi móvil», con la cuenta ya hecha: primero dice que no, después que sí, y se abre desde el icono"""
    C = entra_en(B); t = espera_boton(); m.mira('Chrome ofrece poner la app, y sale el botón', t and m.web(esta('[data-instala]')), f'a los {t} s de abrir la página'); m.quieta('30-boton')
    if not t: return
    pon(SUPER, '31-dice-que-no', no=True); m.dato('si dice que no, la app enseña', m.web("[...document.querySelectorAll('.guarda .cta,.guarda .hecho')].map(b=>b.innerText).join('|')")); t = time.time(); v = espera_boton(45); m.dato('si dice que no, Chrome lo vuelve a ofrecer', f'a los {time.time() - t:.0f} s' if v else 'no, en 45 s')
    if not v: m.web('location.reload()'); time.sleep(2); m.pulsa('h1'); v = espera_boton(90); m.dato('después de cargar la página otra vez, lo ofrece', f'a los {v} s' if v else 'no, en 90 s')
    if not m.mira('después de decir que no se puede poner', v): return
    q = pon(SUPER, '32-dice-que-si'); hecho['instala'] = q; m.mira('la app queda puesta en el móvil', q != 'nada', q); m.quieta('33-despues-de-ponerla'); m.dato('lo que dice la app', m.web("[...document.querySelectorAll('.hecho,#toast.on')].map(e=>e.innerText).join('|')"))
    if q == 'nada' or not desde_icono(SUPER, '34', "!!Club.yo&&Club.yo.nombre==='Francisco'", 'desde el icono sale ya con su cuenta'): return
    m.pulsa('.nav .cod'); f = m.quieta('35-codigo-desde-el-icono', 1.5); m.mira('desde el icono, el código se lee', C in m.lee(f), m.lee(f)); m.mira('puesta como app, ya no pide que se guarde', not m.web(esta('.guarda'))); m.atras(); m.mira('desde el icono, atrás cierra el código y no se sale', m.web("document.querySelector('#codigo').hidden"), m.encima()); m.atras(1.5); m.dato('desde el icono, atrás en el inicio lleva a', m.encima())
    # el cliente vuelve a apuntar al cartel con la app ya puesta
    m.casa(); abre(B + '#super', '!!Club.yo'); time.sleep(3); m.foto('36-cartel-con-la-app-puesta'); m.dato('con la app puesta, el QR del cartel se abre en', f'{m.encima()} {m.web(MODO)} {m.web("location.hash")} {m.dicen()[:6]}'); m.fallos('poner la app')
    m.web("Club.ve('cuenta')") # y si la vuelve a poner
    if espera_boton(45): m.dato('si ya la tiene y la vuelve a poner, queda', pon(SUPER, '37-otra-vez')); m.casa(); m.foto('38-inicio-con-la-app-puesta-dos-veces'); m.dato('iconos del súper', [x for x in m.dicen() if SUPER in x])
    else: m.dato('si ya la tiene', 'Chrome no la vuelve a ofrecer en 45 s, y en Mi cuenta sale ' + m.web("[...document.querySelectorAll('.guarda .cta')].map(b=>b.innerText).join('|')"))

PERMISO = r'permitir.*|allow.*|continuar|continue|descargar.*|download.*|aceptar|ok|guardar|save'
def la_foto(): return [x for x in sh("find /sdcard/ -name 'tarjeta-*' 2>/dev/null").split('\n') if x.endswith('.png')]
def guarda_foto():
    """«Guardar una foto de la tarjeta»: el archivo queda en Descargas y su código se lee"""
    C = entra_en(B); sh('rm -f $(find /sdcard/ -name "tarjeta-*" 2>/dev/null)'); m.dato('los botones de Mi cuenta', m.web("[...document.querySelectorAll('.guarda .cta')].map(b=>b.innerText).join('|')")); m.pulsa('[data-cartera]'); time.sleep(2.5); f = m.foto('40-guardar-foto'); m.dato('nada más tocar, la app dice', m.web("[...document.querySelectorAll('.hecho,#toast.on')].map(e=>e.innerText).join('|')"))
    for i in range(5):
        if la_foto(): break
        L = m.arbol(); b = next((x for x in m.nativo(L) if re.fullmatch(PERMISO, x.t, re.I) and 'Button' in x.clase), None); m.di('para guardar la foto, sale', m.dicen(L)[:12])
        if b: m.di('toca', b.t); m.toca(b); time.sleep(2); m.foto(f'40-guardar-foto-ventana-{i}')
        time.sleep(1.5)
    x = la_foto(); m.mira('la foto de la tarjeta queda en Descargas', any('/Download/tarjeta-' in y and '/Android/' not in y for y in x), x or sh('ls -la /sdcard/Download/')); m.quieta('41-foto-guardada'); m.dato('la app dice', m.web("[...document.querySelectorAll('.hecho,#toast.on')].map(e=>e.innerText).join('|')"))
    if x: g = f'{SALE}/entera-42-la-foto-de-la-tarjeta.png'; adb('pull', x[0], g); m.fotos.append(g); c = m.lee(g); m.mira('el código de la foto guardada se lee, y es el suyo', C in c, f'{c} {Image.open(g).size}'); sh('am start -a android.intent.action.VIEW_DOWNLOADS'); time.sleep(3); m.foto('43-descargas'); m.dato('en Descargas se ve', m.dicen()[:14]); m.casa()

def sin_permiso():
    """hasta Android 9, Chrome pide permiso para guardar archivos: si el cliente dice que no, la foto no queda en ningún sitio, y la app no puede decir que sí"""
    if m.api > 28: return m.di('en este Android, Chrome guarda sin pedir permiso')
    [sh(f'pm revoke {CHROME} android.permission.{x}_EXTERNAL_STORAGE') for x in ('WRITE', 'READ')]; cierra(); entra_en(B); sh('rm -f $(find /sdcard/ -name "tarjeta-*" 2>/dev/null)'); m.pulsa('[data-cartera]'); time.sleep(2.5); no = False
    for i in range(5):
        L = m.arbol(); m.di('para guardar la foto, sale', m.dicen(L)[:12]); m.foto(f'44-permiso-{i}'); b = m.busca('denegar|deny|no permitir|don.t allow', m.nativo(L), clase='Button'); no = no or b; b = b or m.busca('continuar|continue|actualizar permisos|update permissions', m.nativo(L), clase='Button')
        if m.encima().startswith('com.android.settings'): m.atras(1.5); no = True; break # «Continuar» lleva a los ajustes: se vuelve sin darlo
        if b: m.di('toca', b.t); m.toca(b); time.sleep(2)
        elif no: break
    x = la_foto(); d = m.web("[...document.querySelectorAll('.hecho,#toast.on')].map(e=>e.innerText).join('|')"); m.quieta('44-dice-que-no'); m.dato('si dice que no al permiso', f'{"sale la ventana y se toca que no" if no else "no sale ninguna ventana"} · archivos: {x} · la app dice: {d}'); m.mira('sin permiso, la app no dice que la foto está guardada', x or 'guardada' not in d.lower(), d)
    [sh(f'pm grant {CHROME} android.permission.{x}_EXTERNAL_STORAGE') for x in ('WRITE', 'READ')]

def avion(si):
    r = sh(f"cmd connectivity airplane-mode {'enable' if si else 'disable'}")
    if re.search('unknown|error|usage', r, re.I): sh(f"svc wifi {'disable' if si else 'enable'}; svc data {'disable' if si else 'enable'}")
    adb('reverse', *(('--remove', f'tcp:{P}') if si else (f'tcp:{P}', f'tcp:{P}'))); time.sleep(4) # el cable de pruebas llega hasta el servidor también en modo avión: se quita
def sin_red():
    """modo avión, Chrome cerrado, y a la app desde el icono: se abre y enseña el código"""
    C = entra_en(B); time.sleep(6); cierra(); avion(True); m.dato('modo avión', f"{sh('settings get global airplane_mode_on')} · {sh('ping -c1 -W2 1.1.1.1 2>&1 | tail -1')}")
    try:
        if not (hecho.get('instala') or SUPER in atajos()) or not desde_icono(SUPER, '50-avion', '!!Club.yo', 'sin internet, desde el icono, se abre con su cuenta'): abre(B + '#inicio', '!!Club.yo')
        m.quieta('51-sin-internet', 1.5); m.mira('lo dice: «Sin internet. Tu código funciona igual.»', 'Sin internet. Tu código funciona igual.' in m.web(dice('#pantalla'))); m.pulsa('.nav .cod'); f = m.quieta('52-codigo-sin-internet', 1.5); m.mira('sin internet el código sale y se lee', C in m.lee(f), m.lee(f)); m.atras()
        for x in ('ofertas', 'tickets', 'premios'): m.pulsa(f'.nav [data-ve={x}]'); m.quieta(f'53-{x}-sin-internet')
    finally: avion(False)
    time.sleep(4); m.mira('al volver internet se quita el aviso solo', m.hasta("!/Sin internet/.test(document.querySelector('#pantalla').innerText)", 25))

def codigo(): m.web("Club.ve('inicio');scrollTo(0,0)"); time.sleep(.7); m.pulsa('.nav [data-codigo]'); m.hasta("!document.querySelector('#codigo').hidden", 6)
def pantallas(n, C, L):
    for x in L.split():
        if x == 'codigo': codigo()
        elif x == 'oferta': m.web("Club.ve('ofertas')"); m.hasta(esta('.of2'), 8); m.pulsa('.of2')
        elif x == 'ticket': m.web("Club.ve('tickets')"); m.pulsa('[data-ve^=\"tickets-\"]')
        else: m.web(f"Club.ve('{x}')")
        f = m.quieta(f'{n}-{x}', 1.2)
        if x == 'codigo': c = m.lee(f); m.mira(f'{n}: el código se lee', C in c, c); m.atras(); m.mira(f'{n}: atrás cierra el código', m.web("document.querySelector('#codigo').hidden"), m.encima())
        elif x == 'oferta': m.atras()
        elif x in ('inicio', 'cuenta', 'premios', 'ofertas', 'carta', 'tarjeta', 'kiosco'): m.desliza(m.alto * .5); m.desliza(m.alto * .5); m.quieta(f'{n}-{x}-abajo', .6); m.web('scrollTo(0,0)')
def letra():
    """la letra del móvil al 130 % y el modo oscuro puesto: no se corta ni se tapa nada, y sigue en claro"""
    C = cuenta_de(); compra(C); sh('settings put system font_scale 1.3; cmd uimode night yes'); cierra(); entra_en(B); m.dato('letra y oscuro', f"{sh('settings get system font_scale')} · {sh('cmd uimode night')} · la página ve oscuro {m.web(OSCURO)} y {m.web('innerWidth')} de ancho")
    try:
        pantallas('60', C, 'inicio codigo ofertas oferta tickets ticket premios cuenta')
        codigo(); time.sleep(1); i = Image.open(m.foto('61-oscuro-codigo')).convert('L'); m.mira('en oscuro, el código sigue en negro sobre blanco', ImageStat.Stat(i).median[0] > 200); m.atras()
        abre(nuevo('letra'), "!document.querySelector('#portada').hidden"); m.quieta('62-portada', 1.5); m.pulsa('=Crear mi cuenta'); m.hasta(esta('#fEntrar'), 8); m.quieta('63-alta'); m.pulsa('#aN'); m.escribe('Fatima Zahra'); m.pulsa('#aT'); m.escribe(tel('600555666')); m.quieta('64-alta-con-teclado'); m.pulsa('#aC'); m.pulsa('#aO'); m.quieta('65-alta-rellena'); m.pulsa('#fEntrar .cta')
        m.mira('con la letra grande la cuenta también se crea', m.hasta("(document.querySelector('#mod.on h3')||{}).innerText==='Ya eres socio'", 25), m.web(dice('#aE'))); f = m.quieta('66-ya-eres-socio', 1.5); c = tarjeta(tel('600555666'), 'supermercado'); m.mira('con la letra grande el código de la ventana se lee', c in m.lee(f), m.lee(f)); m.fallos('letra grande y oscuro')
    finally: sh('settings put system font_scale 1.0; cmd uimode night no'); time.sleep(2)

def oscuro_forzado():
    """hay navegadores que oscurecen las webs a la fuerza con el modo oscuro del móvil (Chrome lo trae apagado; el de Samsung, no): el código tiene que seguir en negro sobre blanco"""
    if m.chrome < 96: return m.di('este Chrome no lo trae')
    C = cuenta_de(); sh('cmd uimode night yes'); opciones('--enable-features=WebContentsForceDark')
    try:
        entra_en(B); m.web("Club.ve('inicio')"); m.quieta('67-oscuro-a-la-fuerza-inicio', 1.2); codigo(); f = m.quieta('68-oscuro-a-la-fuerza-codigo', 1.2); m.mira('oscureciendo a la fuerza, el código sigue en negro sobre blanco y se lee', ImageStat.Stat(Image.open(f).convert('L')).median[0] > 200 and C in m.lee(f), m.lee(f)); m.atras()
    finally: sh('cmd uimode night no'); opciones()

def kebab():
    """la app del Kebab como estará cuando se publique: la carta, un pedido preparado para el kiosco, la tarjeta en el móvil y ponerla como app"""
    K = B + 'kebab.html'; cierra(); pedido(K, '7'); abre(K + '#tarjeta', f"({esta('#fEntrar')}||!!Club.yo)") # el cartel del Kebab
    if not m.web('!!Club.yo'): rellena_kebab()
    C = hecho['kebab'] = tarjeta(TELK, 'kebab'); codigo(); f = m.quieta('79-mi-tarjeta', 1.5); m.mira('Kebab: el QR de «Mi tarjeta» se lee', C and C in m.lee(f), f'{m.lee(f)} {C}'); m.atras(); m.mira('Kebab: atrás cierra «Mi tarjeta» y no se sale', m.web("document.querySelector('#codigo').hidden"), m.encima())
    m.web("Club.ve('kiosco')"); m.hasta(esta('.kl'), 8); f = m.quieta('80-en-el-kiosco-con-tarjeta', 1.5); m.pulsa('.kl'); m.mira('Kebab: al tocar un plato en la lista queda marcado', m.hasta("document.querySelector('.kl').getAttribute('aria-checked')==='true'", 5)); m.quieta('81-marcado'); m.pulsa('#kB'); m.mira('Kebab: «Ya he pedido» vacía el pedido', m.hasta("Club.en==='pedidos'&&Cesta.n===0", 8), m.web('Club.en')); m.quieta('82-ya-he-pedido'); m.fallos('el Kebab')
    sh('rm -f $(find /sdcard/ -name "tarjeta-kebab*" 2>/dev/null)'); m.web("Club.ve('cuenta')"); m.pulsa('[data-cartera]'); time.sleep(5); g = f'{SALE}/entera-83-la-foto-de-la-tarjeta-del-kebab.png'; x = sh("find /sdcard/ -name 'tarjeta-kebab*.png' 2>/dev/null").split('\n')[0]; x and adb('pull', x, g); ok = os.path.exists(g); m.fotos += [g] * ok; m.mira('Kebab: el QR de la foto guardada se lee', ok and C in m.lee(g), f'{x} {ok and m.lee(g)}')
    t = espera_boton(); m.mira('Kebab: Chrome ofrece poner la app', t, f'a los {t} s')
    if not t: return
    q = pon(KEBAB, '84-kebab'); hecho['instalak'] = q; m.mira('la app del Kebab queda puesta', q != 'nada', q); desde_icono(KEBAB, '85-kebab', "CLUB.club==='kebab'&&!!Club.yo&&Club.yo.nombre==='Karim'", 'desde su icono se abre el Kebab, con su cuenta')
def pedido(K, n):
    """de la carta al kiosco, con el dedo"""
    s = abre(K + '#carta', esta('.pl')); m.dato('la carta, desde que se abre', f'{s} s'); m.quieta(f'{n}0-carta', 2); m.mira('cada plato de la carta sale con su foto', m.web("(l=>l.length>5&&l.every(b=>b.offsetHeight>40))([...document.querySelectorAll('.pl .pl-f')])"), m.web("[...document.querySelectorAll('.pl .pl-f')].slice(0,3).map(b=>b.offsetWidth+'x'+b.offsetHeight).join()")); m.fallos('la carta')
    abre(K + '#plato-kebab-ternera', esta('#g-pan .op')); m.quieta(f'{n}1-plato', 1.5); m.pulsa('#g-pan .op'); m.pulsa('[data-p="op:bebida:fanta"]'); m.quieta(f'{n}2-elegido'); m.pulsa('#fiC'); m.hasta(esta('#barra'), 8); m.quieta(f'{n}3-anadido'); time.sleep(2); m.foto(f'{n}3-anadido-a-los-3-s')
    m.pulsa('#barra'); m.hasta(esta('.kio'), 10); m.quieta(f'{n}4-pedido'); m.pulsa('.kio'); m.hasta(esta('.kl'), 10); m.quieta(f'{n}5-en-el-kiosco-sin-tarjeta'); m.mira('en el kiosco sale lo que hay que tocar', 'Kebab ternera' in m.web(dice('#pantalla')) and 'Fanta' in m.web(dice('#pantalla')), m.web(dice('.kl')))
def MENU(): return m.web("(e=>getComputedStyle(e).display==='none'?'no está':e.getBoundingClientRect().bottom<=visualViewport.offsetTop+visualViewport.height+2?'se queda encima de las teclas':'queda debajo de las teclas')(document.querySelector('.nav'))")
def rellena_kebab():
    m.quieta('76-alta'); m.pulsa('#aN'); m.escribe('Karim'); m.pulsa('#aT'); m.escribe(TELK); m.mira('Kebab: el teclado no tapa el teléfono', ve('#aT')); m.dato('Kebab: con el teclado abierto, el menú de abajo', MENU()); m.quieta('77-teclado'); m.pulsa('#aC'); m.pulsa('#fEntrar .cta')
    m.mira('Kebab: la tarjeta se crea y sale «Ya tienes tu tarjeta»', m.hasta("(document.querySelector('#mod.on h3')||{}).innerText==='Ya tienes tu tarjeta'", 25), m.web(dice('#aE'))); f = m.quieta('78-ya-tienes-tu-tarjeta', 1.5); m.dato('los botones de la ventana', m.web("[...document.querySelectorAll('#mod .cta')].map(b=>b.innerText).join('|')")); m.atras(); m.mira('Kebab: atrás cierra la ventana y no se sale', m.web("!document.querySelector('#mod.on')"), m.encima())
def las_dos():
    """las dos apps puestas a la vez: cada icono abre la suya, con su cuenta, y no se pisan"""
    for k in (1, 2): desde_icono(SUPER, f'9{k}-super', "CLUB.club==='supermercado'&&!!Club.yo&&Club.yo.nombre==='Francisco'", f'las dos puestas, vez {k}: el icono del súper abre el súper'); desde_icono(KEBAB, f'9{k}-kebab', "CLUB.club==='kebab'&&!!Club.yo&&Club.yo.nombre==='Karim'", f'las dos puestas, vez {k}: el icono del Kebab abre el Kebab')
    m.tecla(187); time.sleep(2); m.foto('93-recientes'); m.dato('en las recientes', m.dicen()[:12]); m.casa()

def las_cuentas():
    """con las dos cuentas abiertas en este móvil, y su compra. Se queda en la del súper"""
    compra(cuenta_de()); K = tarjeta(TELK, 'kebab')
    if K: abre(B + 'kebab.html#cuenta', 'Club.D.negocio'); entra('tarjeta', TELK, K)
    return entra_en(B), K or 'sin tarjeta'
def grande():
    """la letra al 130 % y la pantalla en lo más grande que deja Ajustes (320 puntos de ancho): así lo lleva quien no ve bien"""
    d = m.ancho // 2; antes = round(m.dens * 160)
    if d <= antes: return m.di('este móvil ya está en lo más grande')
    sh(f'settings put system font_scale 1.3; wm density {d}'); m.dens = d / 160; time.sleep(5); cierra()
    try:
        C, K = las_cuentas(); m.dato('lo más grande', f"{sh('wm density')} · letra {sh('settings get system font_scale')} · la página tiene {m.web('innerWidth')} de ancho y la letra a {m.web('getComputedStyle(document.body).fontSize')}"); pantallas('45', C, 'inicio codigo ofertas oferta tickets ticket premios cuenta lista')
        abre(nuevo('grande'), "!document.querySelector('#portada').hidden"); m.quieta('46-portada', 1.5); m.pulsa('=Crear mi cuenta'); m.hasta(esta('#fEntrar'), 8); m.quieta('46-alta'); m.pulsa('#aN'); m.escribe('Lucia'); m.quieta('46-alta-con-teclado')
        abre(B + 'kebab.html#carta', esta('.pl')); pantallas('47', K, 'inicio carta plato-kebab-ternera tarjeta codigo cuenta'); m.fallos('lo más grande')
    finally: sh('settings put system font_scale 1.0; wm density reset'); m.dens = antes / 160; time.sleep(5)
def tumbado():
    """el móvil de lado, como queda a veces encima del mostrador: el código se tiene que leer igual"""
    C, K = las_cuentas(); sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1'); time.sleep(3); m.ancho, m.alto = m.alto, m.ancho
    try: pantallas('48', C, 'inicio codigo'); abre(B + 'kebab.html#inicio', 'Club.D.negocio'); pantallas('49', K, 'inicio codigo')
    finally: sh('settings put system user_rotation 0'); m.ancho, m.alto = m.alto, m.ancho; time.sleep(3)

def visor():
    """el QR abierto con el visor de otra app (un WebView) y dentro de una pestaña de Chrome de otra app (Custom Tab)"""
    m.casa(); sh(f"am start -n es.prueba.visor/.Visor -d '{nuevo('visor')}#super'"); enchufa_visor(); m.foto('95-visor')
    if m.mira('en el visor de otra app también se abre el formulario', m.hasta(f"/visor/.test(location.host)&&{esta('#fEntrar')}", 25), m.encima()):
        m.dato('el visor dice que es', m.web('navigator.userAgent')); m.pulsa('#aN'); m.escribe('Omar'); m.pulsa('#aT'); m.escribe(tel('600222333')); m.pulsa('#aC'); m.quieta('96-visor-alta'); m.pulsa('#fEntrar .cta'); m.mira('en el visor de otra app se crea la cuenta', m.hasta("(document.querySelector('#mod.on h3')||{}).innerText==='Ya eres socio'", 25), m.web(dice('#aE'))); m.quieta('97-visor-ya-eres-socio', 1.5); m.dato('sus botones', m.web("[...document.querySelectorAll('#mod .cta')].map(b=>b.innerText).join('|')"))
        m.pulsa('[data-cartera]'); m.hasta(esta('#mod .lafoto'), 10); time.sleep(1.5); f = m.quieta('98-visor-la-foto-en-grande'); c = tarjeta(tel('600222333'), 'supermercado'); m.mira('en el visor sale la foto en grande, y su código se lee', c in m.lee(f), m.lee(f)); m.atras(); m.mira('en el visor, atrás cierra la foto', not m.web(esta('#mod.on')), m.encima()); m.fallos('el visor')
        sh('am force-stop es.prueba.visor; settings put system font_scale 1.3'); m.p = None; time.sleep(2) # en el visor de otra app la letra sí crece con la del móvil; en Chrome, no
        try:
            sh(f"am start -n es.prueba.visor/.Visor -d '{nuevo('visor')}#inicio'"); enchufa_visor()
            if m.hasta("/visor/.test(location.host)&&!!Club.yo", 25): m.dato('en el visor, con la letra del móvil al 130 %, el texto sale a', m.web("(e=>e?getComputedStyle(e).fontSize+' y ocupa '+Math.round(e.getBoundingClientRect().height):'')(document.querySelector('h1'))")); pantallas('94', c, 'inicio codigo ofertas premios cuenta')
            sh(f"am start -n es.prueba.visor/.Visor -d '{nuevo('visorgrande')}#super'"); m.p = None; enchufa_visor(); m.hasta(f"/visorgrande/.test(location.host)&&{esta('#fEntrar')}", 25) and m.quieta('94-alta', 1.5)
        finally: sh('settings put system font_scale 1.0')
    sh('am force-stop es.prueba.visor'); m.p = None; m.casa(); abre(nuevo('ficha') + '#super', esta('#fEntrar'), app=f'-p {CHROME} --esn android.support.customtabs.extra.SESSION'); m.pulsa('h1'); t = espera_boton(60); m.foto('99-dentro-de-otra-app-con-chrome'); m.dato('en una pestaña de Chrome dentro de otra app', f"{m.encima()} {'ofrece poner la app a los ' + str(t) + ' s' if t else 'Chrome no ofrece poner la app en 60 s'} {m.dicen()[:8]}")
    if t: m.web("Club.ve('cuenta')"); m.dato('y si se pone desde ahí, queda', pon(SUPER, '99-dentro-de-otra-app')); m.foto('99-dentro-de-otra-app-despues')
    m.casa()
def enchufa_visor(): time.sleep(6); x = re.findall(r'webview_devtools_remote_\d+', sh('cat /proc/net/unix')); m.dato('el visor', f"{m.encima()} {x}"); x and m.enchufa(x[-1]); m.p = None

def arreglo():
    """con tests/android/arreglo.patch puesto (pasa.sh lo sirve en otro puerto): los iconos enteros, el aviso a quien no tiene cuenta y, en los Chrome viejos, todas las pantallas"""
    A = lambda x='': f"http://{x}{'.' if x else ''}localhost:{P2}/"
    try: urllib.request.urlopen(A(), timeout=5).read(9)
    except Exception as e: return m.di('no hay web con el arreglo: o no entra o ya está puesto', e)
    if P == P2: return m.di('en este móvil ya se ha probado todo con el arreglo')
    adb('reverse', f'tcp:{P2}', f'tcp:{P2}'); quita_iconos(); cierra()
    for k, (n, url, donde) in {'86': (SUPER, A() + '#ofertas', 'inicio'), '87': (KEBAB, A() + 'kebab.html#carta', 'cuenta')}.items():
        abre(url, 'Club.D.negocio'); time.sleep(2); m.web(f"Club.ve('{donde}')"); t = espera_boton()
        if not m.mira(f'arreglo, «{n}»: Chrome ofrece poner la app', t, porque()): continue
        m.dato(f'arreglo, «{n}» queda como', pon(n, f'{k}-arreglo')); m.mira(f'arreglo, «{n}»: sin cuenta también dice que ya está', m.hasta(f"/«{n}» está con las demás/.test(document.querySelector('#pantalla').innerText)", 8)); m.quieta(f'{k}-arreglo-dicho'); m.mira(f'arreglo, «{n}»: queda su icono', icono(n, f'{k}-arreglo')); m.fallos('el arreglo')
    compra(cuenta_de()); C = entra_en(A()); desde_icono(SUPER, '88-arreglo', "!!Club.yo&&Club.yo.nombre==='Francisco'", 'arreglo: desde el icono sale con su cuenta, y su nombre entero')
    abre(A() + '#ofertas', "document.querySelectorAll('.of2').length>2"); fin(); m.quieta('88-arreglo-ofertas'); r = [x for x in m.web(MIRA)['mal'] if re.search('se parte|no llena', x)]; m.mira('arreglo: en Ofertas el precio sale en una línea y cada foto llena su hueco', not r, r); m.fallos('el arreglo'); K = tarjeta(TELK, 'kebab')
    if m.chrome >= 108 or not K: return
    abre(A() + 'kebab.html#tarjeta', f"({esta('#fEntrar')}||!!Club.yo)"); m.quieta('A6-alta-kebab')
    if not m.web('!!Club.yo'): m.pulsa('#aT'); time.sleep(1.5); m.mira('arreglo: al escribir, el menú de abajo se quita', MENU() == 'no está' and ve('#aT'), MENU()); m.quieta('A6-alta-kebab-con-teclado'); m.atras(1.5); m.mira('arreglo: al cerrar el teclado, el menú vuelve', MENU() == 'queda debajo de las teclas' or m.web("getComputedStyle(document.querySelector('.nav')).display") != 'none', MENU()); entra('tarjeta', TELK, K)
    if m.chrome >= 79: return m.fallos('el arreglo')
    abre(A('nuevo'), "!document.querySelector('#portada').hidden"); m.quieta('A0-portada', 1.5); m.pulsa('=Crear mi cuenta'); m.hasta(esta('#fEntrar'), 8); m.quieta('A1-alta'); m.pulsa('#aN'); m.escribe('Lucia'); m.quieta('A1-alta-con-teclado')
    entra_en(A()); pantallas('A2', C, 'inicio codigo ofertas oferta tickets ticket premios cuenta lista'); pedido(A() + 'kebab.html', 'K'); pantallas('A8', K, 'inicio codigo carta tarjeta kiosco cuenta precios'); m.fallos('el arreglo')

def firefox():
    """el cartel abierto con un navegador que no es de Google. Aquí no hay cable con la página: se mira y se toca como lo que hay en la pantalla"""
    F = 'org.mozilla.firefox'; H = nuevo('zorro'); caja_ = lambda i: next((x for x in m.arbol() if x.id.endswith(i)), None)
    if F not in sh('pm list packages'): return m.di('sin Firefox en este móvil')
    m.dato('Firefox', m.version(F)); m.casa(); sh(f"am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '{H}#super' -p {F}"); time.sleep(15); n = None
    for i in range(7):
        L = m.arbol(); n = next((x for x in L if x.id.endswith('aN')), None)
        if n: break
        b = next((x for x in L if re.fullmatch(NO, x.t, re.I)), None); m.foto(f'55-firefox-ventana-{i}'); m.di('Firefox enseña', [x.t for x in L if x.t][:14]); b and m.toca(b); time.sleep(4)
    m.foto('55-firefox-alta')
    if not m.mira('el cartel se abre también con Firefox', n, [x.t for x in m.arbol() if x.t][:14]): return
    m.toca(n); time.sleep(2); m.escribe('Nadia'); T = tel('600444555')
    for _ in range(3): # mientras el teclado cambia de letras a números, Firefox se come las primeras teclas: se mira lo que ha quedado escrito
        b = caja_('aT'); b and m.toca(b); time.sleep(2.5); [m.tecla(67) for _ in range(12)]; m.escribe(T); time.sleep(1); b = caja_('aT')
        if b and re.sub(r'\D', '', b.t) == T: break
    m.mira('en Firefox queda escrito el teléfono', b and T in re.sub(r'\D', '', b.t), b and b.t); m.foto('56-firefox-teclado'); CREAR = 'crear (mi )?cuenta|crear mi tarjeta'; tope = lambda: m.alto * (.6 if m.teclado() else .94)
    for _ in range(4):
        b = caja_('aC')
        if b and re.search(r'resource-id="aC"[^>]*checked="true"', m.xml): break
        if b and b.Y < tope(): m.toca(b); time.sleep(1.5)
        else: m.desliza(m.alto * .15, m.alto * .2, m.alto * .5)
    m.mira('en Firefox la casilla de las condiciones se marca', b and 'checked="true"' in (re.search(r'resource-id="aC"[^>]*', m.xml) or [''])[0])
    for _ in range(4):
        b = m.busca(CREAR, clase='Button')
        if b and b.Y < tope(): break
        m.desliza(m.alto * .15, m.alto * .2, m.alto * .5)
    m.foto('56-firefox-relleno'); b and sh(f'input tap {int((b.x + b.X) / 2)} {int(b.y + m.alto * .008)}'); time.sleep(1); # por arriba: Firefox no esconde su barra mientras se le mira la pantalla, y la mitad de abajo del botón queda fuera
    m.foto('57-firefox-al-tocar'); time.sleep(5); f = m.foto('57-firefox-ya-eres-socio'); c = tarjeta(tel('600444555'), 'supermercado'); m.mira('en Firefox la cuenta se crea y su código se lee', c and c in m.lee(f), f'{c} {m.lee(f)}'); m.dato('en Firefox la ventana dice', [x.t for x in m.arbol() if x.t][-14:])
    b = m.busca('guardar en mi móvil|poner la app en mi móvil', clase='Button')
    if b:
        m.di('toca', b.t); sh('rm -f $(find /sdcard/ -name "tarjeta-*" 2>/dev/null)'); m.toca(b); time.sleep(4); m.foto('58-firefox-guardar'); d = m.busca('descargar|download|guardar', clase='Button|TextView|View'); m.di('Firefox pregunta', [x.t for x in m.arbol() if x.t][-10:]); d and m.toca(d); time.sleep(5); m.foto('58-firefox-guardada')
        x = sh("find /sdcard/ -name 'tarjeta-*' 2>/dev/null").split('\n')[0]; g = f'{SALE}/entera-59-firefox-la-foto.png'; x and adb('pull', x, g); m.mira('en Firefox la foto se guarda y su código se lee', x and c in m.lee(g), f'{x}'); m.casa()
    try: L = [x for x in open(f'{SALE}/servidor.log', errors='replace') if 'zorro' in x and ' · ERROR ' in x]; m.mira('Firefox: sin errores de JavaScript', not L, ' | '.join(L)[:600])
    except OSError: pass
    sh(f'am force-stop {F}')

PARTES = {'prepara': prepara, 'verdad': verdad, 'alta': alta, 'otra': otra, 'instala': instala, 'foto': guarda_foto, 'sin_permiso': sin_permiso, 'sin_red': sin_red, 'letra': letra, 'oscuro_forzado': oscuro_forzado, 'kebab': kebab, 'las_dos': las_dos, 'grande': grande, 'tumbado': tumbado, 'visor': visor, 'instala_verdad': instala_verdad, 'arreglo': arreglo, 'firefox': firefox}
L = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] else list(PARTES); repes = []
for i, x in enumerate(L):
    for vez in (1, 2):
        print(f'::group::{x}{" otra vez" * (vez == 2)}', flush=True); t = time.time(); v = m.version(); marca = len(m.mal); otra_mas = False
        try: PARTES[x]()
        except Exception as e:
            por = f'{type(e).__name__}: {str(e)[:400]}'; print(por, ''.join(traceback.format_tb(e.__traceback__)[-3:]), sep='\n', flush=True); q = m.autopsia(); q and print('Chrome se ha cerrado solo. Android decía:', *q, sep='\n  ', flush=True)
            try: m.foto(f'{x}-donde-se-paro-{vez}'); m.di('en la pantalla', m.encima(), m.dicen()[:30]); m.di('errores', m.fallos(x))
            except Exception as e2: m.di('ni la captura', e2)
            if not m.vivo(): open(f'{SALE}/faltan', 'w').write(','.join(L[i:])); m.di('EL MÓVIL SE HA CAÍDO en', x); print('::endgroup::', flush=True); m.revela(); print(f'==== {m.nombre} hasta que se cayó: {m.bien} bien y {marca} mal ====', *m.mal[:marca], sep='\nMAL   '); sys.exit(99)
            if vez == 1: otra_mas = True; m.di('OJO   se repite', x, '·', por[:200], '· quién ha cerrado Chrome:', m.muertes()[-5:]); repes.append(x); del m.mal[marca:]; m.p = None; time.sleep(8)
            else: m.mira(f'«{x}» llega hasta el final', False, por)
        w = m.version(); w == v or m.di(f'OJO   la Play Store ha puesto Chrome al día sola: {v} → {w}'); m.di(f'{x}: {time.time() - t:.0f} s'); print('::endgroup::', flush=True); m.revela()
        if not otra_mas: break
print(f'\n==== RESUMEN de {m.nombre}: {m.bien} bien y {len(m.mal)} mal, con Chrome {m.version()} ====' + (f' Se han repetido: {", ".join(repes)}' if repes else '')); [print('MAL  ', x) for x in m.mal]; sys.exit(1 if m.mal else 0)
