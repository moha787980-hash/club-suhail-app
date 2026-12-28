"""Recorre las dos apps en un Android como un cliente: con el dedo, el teclado del móvil, el botón de atrás y los iconos. Lo lanza pasa.sh.
Uso: SALE=/tmp/android python3 tests/android/recorre.py «nombre del móvil» [partes, por ejemplo verdad,alta]
Cada comprobación sale en una línea con BIEN o MAL, y al final el resumen. Si una parte falla, saca la captura y lo que había en la pantalla, y sigue con la siguiente."""
import os, re, subprocess, sys, time, traceback
from PIL import Image
from movil import Movil, Falla, SALE, adb, sh, limpio

WEB = 'https://clubsuhail.com/'; P = os.environ.get('PUERTO') or '8899'; B = f'http://localhost:{P}/'; OTRO = f'http://127.0.0.1:{P}/' # la misma tienda con otro nombre: para Chrome es otra web, así que sirve de «móvil de otra persona»
BD = os.environ.get('BD') or 'android'; SUPER, KEBAB = 'Súper Suhail', 'Kebab Suhail'; TEL, TELK = '600111222', '600333444'
CHROME = 'com.android.chrome'; m = Movil(sys.argv[1] if len(sys.argv) > 1 else 'movil'); hecho = {}

def sql(q): r = subprocess.run(['psql', '-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', BD, '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q], capture_output=True, text=True); return r.stdout.strip() if not r.returncode else m.di('la base dice', r.stderr.strip()[:200]) or ''
def tarjeta(tel, club): return sql(f"select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='{tel}' and c.club='{club}' and c.baja is null and t.estado='activa' order by t.asignada desc limit 1")
caja = lambda q: sql(f"begin; set local request.jwt.claim.role='service_role'; select {q}; commit")
esta = lambda s: f"!!document.querySelector({s!r})"
MODO = "(matchMedia('(display-mode:standalone)').matches?'a pantalla completa':'en el navegador')+(Club.instalar?', y ofrece poner la app':', y no ofrece poner la app')"
dice = lambda s: f"((e)=>e?e.innerText.replace(/[\\s\\u00a0]+/g,' ').trim():'')(document.querySelector({s!r}))"

# ---- lo que saca Chrome o Android por su cuenta ----
NO = r"no,? (gracias|thanks).*|ahora no|not now|más tarde|later|entendido|got it|usar sin (una )?cuenta|use without an account|(aceptar|accept) (y|&|and) continu.*|seguir sin.*|continue without.*|descartar|dismiss|esperar|wait|cerrar|close|bloquear|block|omitir|skip|no permitir|don.t allow"
def despeja(foto='', veces=4):
    """le dice que no a lo que se ponga delante, y apunta qué era: también lo ve el cliente"""
    for i in range(veces):
        L = m.arbol(); N = m.nativo(L); n = next((x for x in N if re.fullmatch(NO, x.t, re.I) and re.search('Button|TextView', x.clase)), None); abrir = m.busca('abrir con.*|open with.*', N)
        if abrir: # «Abrir con»: Android pregunta con qué navegador
            m.di('OJO   Android pregunta con qué abrir el enlace:', m.dicen(L)[:12]); c = m.busca('chrome', N); c and m.toca(c); time.sleep(.6); s = m.busca('siempre|always'); s and m.toca(s); time.sleep(1.5); continue
        if not n: return i
        m.di('OJO   sale una ventana que no es de la app:', m.dicen(L)[:14]); foto and m.foto(f'{foto}-ventana-{i}'); m.toca(n); time.sleep(1.2)
def abre(url, cond='', s=40, foto='', app=''):
    """abre la dirección como la cámara y espera a que se vea eso. Dice cuánto ha tardado"""
    t = time.time(); m.abre(url, app); fin = t + s; vez = 0
    while time.time() < fin:
        if m.hasta("document.readyState==='complete' && typeof Club!=='undefined'" + (f' && {cond}' if cond else ''), 6): return round(time.time() - t, 1)
        vez += 1; vez < 5 and despeja(foto)
    raise Falla(f'{url} no llega a enseñar lo que toca. En la pantalla: {m.encima()} {m.dicen()[:14]}')
def cierra(): sh(f'am force-stop {CHROME}'); m.p = None; m.pag.clear(); m.marcos.clear(); time.sleep(1.2)

# ---- 0. qué móvil es, y dejarlo como el de un cliente ----
def prepara():
    v = lambda p: (re.findall(r'versionName=(\S+)', sh(f'dumpsys package {p}')) or ['no está'])[0]
    m.dato('Android', f"{sh('getprop ro.build.version.release')} (API {m.api}), {sh('getprop ro.product.model')}, {sh('getprop ro.build.type')}, {m.ancho}x{m.alto} a {round(m.dens * 160)}, {sh('getprop ro.build.fingerprint')}")
    m.dato('Chrome', v(CHROME)); m.dato('WebView', sh("dumpsys webviewupdate | grep -m1 'Current WebView package'")); m.dato('Servicios de Google', v('com.google.android.gms')); m.dato('Play Store', v('com.android.vending')); m.dato('cuentas de Google', sh("dumpsys account | grep -m1 -E 'Accounts: [0-9]+'"))
    m.dato('pantalla de inicio', sh('cmd package resolve-activity --brief -c android.intent.category.HOME -a android.intent.action.MAIN | tail -1')); m.dato('abre los enlaces', sh(f"cmd package resolve-activity --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d {WEB} | tail -1")); m.dato('idioma', f"{sh('getprop persist.sys.locale')} / {sh('settings get system system_locales')} / {sh('getprop ro.product.locale')}")
    m.dato('otros que abren webs', sh("pm list packages | grep -i -E 'webview|browser|firefox|visor'").replace('\n', ' ')); m.dato('hora', sh('date')); m.dato('teclado', sh('settings get secure default_input_method'))
    m.casa(); m.foto('00-inicio-del-movil'); m.di('se ve', m.dicen()[:30])

# ---- 1. la web de verdad, solo mirando ----
def verdad():
    s = abre(WEB, "!document.querySelector('#portada').hidden", foto='10'); m.lista(); m.quieta('10-verdad-portada', 2.5); m.dato('la portada de verdad, desde que se abre el enlace', f'{s} s'); m.dato('versión publicada', m.web('caches.keys().then(k=>k.join())'))
    m.mira('la portada roja sale con sus tres botones', m.web("[...document.querySelectorAll('.bot a')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()).join('|')").startswith('Crear mi cuenta|Ya soy socio|Ver las ofertas'), m.web("[...document.querySelectorAll('.bot a')].filter(a=>a.offsetHeight).map(a=>a.innerText.trim()).join('|')")); m.dato('barra de Chrome', m.dicen()[:10]); m.fallos('la portada de verdad')
    m.pulsa('=Ver las ofertas'); m.mira('«Ver las ofertas» lleva a las ofertas', m.hasta("Club.en==='ofertas' && document.querySelectorAll('.of2').length>0", 25), m.web('Club.en')); m.quieta('11-verdad-ofertas', 2.5); fin()
    m.mira('las ofertas de verdad salen todas con su foto', m.web("(l=>l.length>0&&l.every(b=>{const i=b.querySelector('img');return i&&i.complete&&i.naturalWidth>50}))([...document.querySelectorAll('.of2')])"), m.web("[...document.querySelectorAll('.of2')].map(b=>b.innerText.replace(/[\\s\\u00a0]+/g,' ').trim()+' ('+((b.querySelector('img')||{}).naturalWidth||0)+')').join(' · ')")); m.quieta('12-verdad-ofertas-abajo')
    m.pulsa('.of2'); m.hasta(esta('#mod.on'), 6); m.quieta('13-verdad-oferta'); m.atras(); m.mira('atrás cierra la oferta y sigue en la app', m.web(f"!document.querySelector('#mod.on')&&Club.en==='ofertas'")); m.fallos('las ofertas de verdad')
    # el cartel: con Chrome cerrado del todo, como quien apunta con la cámara
    cierra(); s = abre(WEB + '#super', esta('#fEntrar'), foto='14'); m.quieta('14-verdad-cartel', 2); m.mira('el QR del cartel abre «Crea tu cuenta»', 'Crea tu cuenta' in m.web(dice('h1:not(#portada h1)')) or 'Crea tu cuenta' in m.web(dice('#pantalla')), m.web('location.href')); m.dato('del QR al formulario, con Chrome cerrado', f'{s} s'); m.fallos('el cartel de verdad')
def fin():
    """baja hasta el final de la página con el dedo, para que carguen todas las fotos"""
    for _ in range(14):
        if m.web('innerHeight+scrollY>=document.documentElement.scrollHeight-4'): break
        m.desliza(m.alto * .45)
    time.sleep(1)

# ---- 3. poner la app en el móvil ----
SI = r'instalar|install|añadir|add|agregar|añadir automáticamente|add automatically|añadir a (la )?pantalla de inicio|add to home screen'
def puestas(): return sh("pm list packages | grep -i webapk").replace('package:', '').split()
def atajos(): return sh("dumpsys shortcut | grep -i -E 'pinned|pnd|label' | grep -i suhail")
def espera_boton(s=90):
    """Chrome lo ofrece cuando quiere: hace falta haber tocado algo y llevar un rato. Dice cuántos segundos ha tardado desde que se abrió la página"""
    fin = time.time() + s
    while time.time() < fin:
        try:
            if m.web('!!Club.instalar'): return m.web('Math.round(performance.now()/1000)')
        except Falla: pass
        time.sleep(1)
    return 0
def pon(nombre, foto, no=False):
    """toca «Poner la app en mi móvil» y contesta a las ventanas que salgan. Dice qué ha quedado: una app de verdad (WebAPK), un acceso directo o nada"""
    antes = puestas(); m.pulsa('[data-instala]'); time.sleep(3)
    for i in range(4):
        m.foto(f'{foto}-ventana-{i + 1}'); L = m.arbol(); N = m.nativo(L); m.di('la ventana de poner la app dice', m.dicen(L)[:16], m.encima())
        if no: m.atras(1.5); m.foto(f'{foto}-ha-dicho-que-no'); return 'no'
        b = next((x for x in N if re.fullmatch(SI, x.t, re.I) and re.search('Button|TextView', x.clase) and 'title' not in x.id), None)
        if not b: break
        m.di('toca', b.t, b.id); m.toca(b); time.sleep(4)
    for _ in range(30):
        nuevas = [x for x in puestas() if x not in antes]
        if nuevas: return 'app de verdad (WebAPK) ' + ' '.join(nuevas)
        if nombre in atajos(): return 'acceso directo'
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
    m.p = None; m.toca(n); ok = m.hasta(f"document.readyState==='complete' && typeof Club!=='undefined' && ({cond})", 40); time.sleep(1.5); L = m.arbol(); f = m.foto(f'{foto}-abierta'); a = m.encima()
    m.mira(que, ok, a); m.mira(f'«{nombre}» se abre a pantalla completa, sin la barra de Chrome', m.web("matchMedia('(display-mode:standalone)').matches") and not [x for x in L if x.id.endswith(('url_bar', '/toolbar'))], f"{a} {m.dicen(L)[:6]}"); return ok
def instala_verdad():
    """la web de verdad, sin cuenta: ponerla en el móvil no escribe nada en ella"""
    cierra(); abre(WEB + '#ofertas', esta('.of2')); m.pulsa('.nav [data-ve=inicio]'); t = espera_boton(); m.mira('la web de verdad: Chrome ofrece poner la app', t, f'a los {t} s de abrir la página'); m.dato('ya puestas', f'{puestas()} {atajos()}')
    if not t: return
    q = pon(SUPER, '15-verdad'); m.dato('LO QUE QUEDA al poner la app desde la web de verdad', q); m.foto('15-verdad-despues'); m.dato('lo que dice la app', m.web("[...document.querySelectorAll('.hecho,#toast.on')].map(e=>e.innerText).join('|')")); hecho['verdad'] = q
    if q == 'nada': return m.mira('la app de verdad se pone en el móvil', False, m.dicen()[:12])
    desde_icono(SUPER, '16-verdad', "document.querySelector('#portada')&&!document.querySelector('#portada').hidden", 'desde el icono, sin cuenta, sale la portada roja')
    abre(WEB + '#super', esta('#fEntrar')); m.foto('17-verdad-cartel-con-la-app-puesta'); m.dato('con la app puesta, el QR del cartel se abre en', f"{m.encima()} {m.web(MODO)} {m.dicen()[:6]}")

# ---- 2. la cuenta, con el teclado del móvil ----
def alta():
    adb('reverse', f'tcp:{P}', f'tcp:{P}'); cierra(); s = abre(B + '#super', esta('#fEntrar'), foto='20'); m.dato('del QR al formulario, en la de pruebas', f'{s} s'); m.quieta('20-alta', 1.5)
    m.pulsa('#aN'); time.sleep(1.5); m.mira('al tocar «Nombre» sale el teclado', m.teclado()); m.escribe('Carmen'); m.mira('el teclado no tapa el nombre', ve('#aN'), m.web('innerHeight+" "+visualViewport.height')); m.quieta('21-teclado-nombre')
    m.pulsa('#aT'); time.sleep(1); m.escribe(TEL); time.sleep(.5); m.mira('el teclado no tapa el teléfono', ve('#aT')); m.quieta('22-teclado-telefono'); m.mira('lo escrito está donde toca', m.web("document.querySelector('#aN').value+'|'+document.querySelector('#aT').value") == f'Carmen|{TEL}', m.web("document.querySelector('#aN').value+'|'+document.querySelector('#aT').value"))
    m.dato('con el teclado abierto se ve', m.web("[...document.querySelectorAll('#fEntrar input,#fEntrar .cta')].map(e=>{const r=e.getBoundingClientRect();return (e.id||'botón')+' '+(r.bottom<=visualViewport.offsetTop+visualViewport.height&&r.top>=visualViewport.offsetTop?'se ve':'no se ve')}).join(' · ')"))
    m.pulsa('#aC'); m.mira('con el teclado abierto se llega a la casilla y se marca', m.web("document.querySelector('#aC').checked")); m.foto('23-casilla')
    m.pulsa('#fEntrar .cta'); m.mira('la cuenta se crea y sale «Ya eres socio»', m.hasta("(document.querySelector('#mod.on h3')||{}).innerText==='Ya eres socio'", 25), m.web(dice('#aE')) or m.web(dice('#mod h3'))); m.dato('al salir «Ya eres socio», Chrome ya ofrece poner la app', m.web('!!Club.instalar')); f = m.quieta('24-ya-eres-socio', 1.5); C = hecho['super'] = tarjeta(TEL, 'supermercado'); m.mira('el código de la ventana se lee, y es el suyo', C and C in m.lee(f), f'{m.lee(f)} {C}'); m.dato('los botones de la ventana', m.web("[...document.querySelectorAll('#mod .cta')].map(b=>b.innerText).join('|')"))
    m.atras(); m.mira('atrás cierra «Ya eres socio» y no se sale', m.web(f"!document.querySelector('#mod.on')&&Club.en==='inicio'"), m.encima()); m.quieta('25-inicio-con-cuenta')
    m.pulsa('.nav .cod'); m.hasta("!document.querySelector('#codigo').hidden", 6); f = m.quieta('26-mi-codigo', 1.5); m.mira('«Mi código» se lee en la pantalla', C and C in m.lee(f), f'{m.lee(f)} {C}'); m.atras(); m.mira('atrás cierra «Mi código» y no se sale', m.web("document.querySelector('#codigo').hidden&&Club.en==='inicio'"), m.encima())
    m.pulsa('.nav [data-ve=ofertas]'); m.hasta(esta('.of2'), 10); m.pulsa('.of2'); m.hasta(esta('#mod.on'), 6); m.atras(); m.mira('atrás cierra una oferta y no se sale', m.web("!document.querySelector('#mod.on')&&Club.en==='ofertas'"), m.encima()); m.atras(); m.mira('atrás desde Ofertas vuelve al inicio', m.web("Club.en") == 'inicio', m.encima()); m.fallos('el alta')
def ve(q):
    r = m.donde(q); return not r.get('nada') and not r['tapa'] and r['y'] - r['h'] / 2 >= -2 and r['y'] + r['h'] / 2 <= r['vh'] + 2

PARTES = {'prepara': prepara, 'verdad': verdad, 'alta': alta, 'instala_verdad': instala_verdad}
for x in (sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] else PARTES):
    print(f'::group::{x}', flush=True); t = time.time()
    try: PARTES[x]()
    except Exception as e:
        m.mira(f'«{x}» llega hasta el final', False, f'{type(e).__name__}: {str(e)[:400]}'); print(''.join(traceback.format_tb(e.__traceback__)[-3:]), flush=True)
        try: m.foto(f'{x}-donde-se-paro'); m.di('en la pantalla', m.encima(), m.dicen()[:30]); m.di('errores', m.fallos(x))
        except Exception as e2: m.di('ni la captura', e2)
    m.di(f'{x}: {time.time() - t:.0f} s'); print('::endgroup::', flush=True); m.revela()
print(f'\n==== RESUMEN de {m.nombre}: {m.bien} bien y {len(m.mal)} mal ===='); [print('MAL  ', x) for x in m.mal]; sys.exit(1 if m.mal else 0)
