"""Prueba de la app con el supermercado y el Kebab separados: la entrada, el Kebab (kebab.html), el supermercado (index.html), móviles pequeños, sin internet y la cámara.
Necesita la base 'club' recién creada (tests/reset_db.sh) y: pip install playwright psycopg2-binary pillow zxing-cpp. Arranca su propio servidor de pruebas.
Uso: python3 tests/test_app_kebab.py [entrada kebab super moviles sininternet camara]   (CHROME=/ruta/al/navegador si no está el de playwright)"""
import io, json, os, re, sys, tempfile, threading, uuid, psycopg2, zxingcpp
from http.server import ThreadingHTTPServer
from PIL import Image
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mock_supabase import H, DSN

ok = fallos = 0
def check(n, bien, extra=''):
    global ok, fallos
    if bien: ok += 1; print('  OK   ', n)
    else: fallos += 1; print('  FALLO', n, extra)
def con_control(n): return n + str(-sum(int(c) * (3 if i % 2 else 1) for i, c in enumerate(n)) % 10)
KEBAB, OTRA, SUPER, TEL = con_control('963123456789'), con_control('963000000001'), '0000000000050', '600114521'
bonito = lambda n: f'{n[0]} {n[1:7]} {n[7:]}'

su = psycopg2.connect(DSN); su.autocommit = True; c = su.cursor(); cli = str(uuid.uuid4())
c.execute("select pg_advisory_lock(1)"); c.execute("select cliente_id from tarjetas where codigo=%s", (SUPER,))
if not c.fetchone()[0]:
    c.execute("insert into clientes(id,nombre,telefono,acepta_datos,puntos) values (%s,'Fátima',%s,true,34)", (cli, TEL))
    c.execute("update tarjetas set estado='activa',cliente_id=%s,asignada=now() where codigo=%s", (cli, SUPER))
c.execute("select pg_advisory_unlock(1)"); c.execute("select menu from negocios where id='kebab'"); CARTA = c.fetchone()[0]

def servidor(puerto=0):
    s = ThreadingHTTPServer(('127.0.0.1', puerto), H); threading.Thread(target=s.serve_forever, daemon=True).start(); return s
def lee(png): return [r.text for r in zxingcpp.read_barcodes(Image.open(io.BytesIO(png)).convert('RGB'))]
def video(png):
    """Un vídeo de un solo fotograma para hacer de cámara."""
    im = Image.open(io.BytesIO(png)).convert('YCbCr'); w, h = im.size; y, cb, cr = im.split(); f = tempfile.NamedTemporaryFile(suffix='.y4m', delete=False)
    cuadro = b'FRAME\n' + y.tobytes() + cb.resize((w // 2, h // 2)).tobytes() + cr.resize((w // 2, h // 2)).tobytes()
    f.write(f'YUV4MPEG2 W{w} H{h} F10:1 Ip A1:1 C420mpeg2\n'.encode() + cuadro * 3); f.close(); return f.name

with sync_playwright() as p:
    abre = lambda *a: p.chromium.launch(executable_path=os.environ.get('CHROME'), args=['--no-sandbox', *a])
    srv = servidor(); B = f'http://127.0.0.1:{srv.server_port}'; nav = abre(); errores, enviado = [], []
    def movil(n=nav, w=390, h=664, **k):
        g = n.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, **k).new_page()
        g.on('pageerror', lambda e: errores.append(str(e))); g.on('request', lambda r: enviado.append(r.url + ' ' + (r.post_data or ''))); return g
    def ve(g, ruta, s=None):
        g.goto('about:blank'); g.goto(B + '/' + ruta)
        if s: g.wait_for_selector(s)
        return g
    visible = lambda g, s: g.locator(s).first.is_visible()
    aviso = lambda g, t: (g.wait_for_function("t=>{const e=document.querySelector('#toast');return e&&e.classList.contains('on')&&e.textContent.includes(t)}", arg=t), True)[1]
    ENTRADA, LOGIN, APP, QR = '#vElige:not([hidden])', '#vLogin:not([hidden])', '#vApp:not([hidden])', '.qr svg'
    def guarda(g, n=KEBAB): g.fill('[data-kbn]', n); g.click('[data-kb=guardar]'); g.wait_for_selector(QR)
    def entra(g, ruta='index.html#super'): ve(g, ruta, LOGIN); g.fill('#lTel', TEL); g.fill('#lUlt', SUPER[-4:]); g.click('#bEntrar'); g.wait_for_selector(APP)

    def entrada():
        print('La entrada'); g = ve(movil(), 'index.html', ENTRADA)
        check('la primera vez deja elegir y no pide nada', visible(g, '.psup') and visible(g, '.pkeb') and not visible(g, '#lTel'))
        g.click('.pkeb'); g.wait_for_selector('.alta'); check('Kebab abre su propia página', g.url.split('#')[0].endswith('/kebab.html') and g.title() == 'Kebab Suhail')
        ve(g, 'index.html', '.alta'); check('la próxima vez abre directamente el Kebab', 'kebab.html' in g.url)
        g.click('.nav [data-go=local]'); g.click('a.txt'); g.wait_for_selector(ENTRADA); check('desde el Kebab se puede volver a la entrada', True)
        g.click('.psup'); g.wait_for_selector(LOGIN); check('Supermercado pide el teléfono y la tarjeta', visible(g, '#lTel') and not visible(g, '.pkeb'))
        ve(g, 'index.html', LOGIN); check('la próxima vez abre directamente el súper', not visible(g, '#vElige'))
        g.click('.volver'); g.wait_for_selector(ENTRADA); check('desde el súper se puede volver a la entrada', visible(g, '.pkeb'))
        check('el enlace #super entra directo', visible(ve(movil(), 'index.html#super', LOGIN), '#lTel')); check('el enlace del Kebab entra directo', visible(ve(movil(), 'kebab.html', '.alta'), '[data-kb=camara]'))
        entra(g); g.click('#meIni'); g.click('#s-perfil a[href="#elige"]'); g.wait_for_selector(ENTRADA); g.click('.pkeb'); g.wait_for_selector('.alta')
        ve(g, 'index.html', '.alta'); check('con cuenta del súper, si lo último fue el Kebab, abre el Kebab', 'kebab.html' in g.url)
        ve(g, 'index.html#ofertas', APP); check('un aviso del súper abre el súper', visible(g, '#s-ofertas'))
        ve(g, 'kebab.html', '.alta'); g.click('.nav [data-go=local]'); g.click('a.txt'); g.click('.psup'); g.wait_for_selector(APP); check('y al volver al súper no pide entrar otra vez', visible(g, '#s-inicio'))
        s = nav.new_context(viewport={'width': 390, 'height': 664}); s.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new Error('no')}})"); q = s.new_page(); q.on('pageerror', lambda e: errores.append(str(e)))
        ve(q, 'index.html', ENTRADA); q.click('.psup'); q.wait_for_selector(LOGIN); q.click('.volver'); q.click('.pkeb'); q.wait_for_selector('.alta'); guarda(q); check('si el móvil no deja guardar nada, también funciona', visible(q, QR))

    def kebab():
        print('El Kebab'); g = ve(movil(), 'kebab.html', '.alta'); regla = lambda s: 'Cada 10 €, 1 € para ti' in ' '.join(g.inner_text(s).split())
        check('antes de guardar la tarjeta dice lo que se gana', regla('.alta'))
        for nombre, n in [('vacío', ''), ('una cifra mal', KEBAB[:-1] + str((int(KEBAB[-1]) + 1) % 10)), ('le falta una cifra', KEBAB[:-1]), ('tarjeta roja del súper', con_control('962000000051')), ('tarjeta antigua del súper', SUPER)]:
            g.fill('[data-kbn]', n); g.click('[data-kb=guardar]'); check('no guarda: ' + nombre, aviso(g, 'no es de una tarjeta del Kebab') and visible(g, '.alta')); g.evaluate("document.querySelector('#toast').className=''")
        g.fill('[data-kbn]', bonito(KEBAB)); g.press('[data-kbn]', 'Enter'); g.wait_for_selector(QR); check('guarda el número escrito con espacios', bonito(KEBAB) in g.inner_text('.qr') and aviso(g, 'Tarjeta guardada'))
        check('con la tarjeta guardada también lo dice', regla('.como')); check('el QR lleva el número de la tarjeta', lee(g.locator('.qr').screenshot()) == [KEBAB]); check('el número no se manda a ningún sitio', not any(KEBAB in x for x in enviado))
        ve(g, 'index.html', QR); check('al volver a abrir sale el QR', lee(g.locator('.qr').screenshot()) == [KEBAB])
        g.click('.nav [data-go=ofertas]'); g.wait_for_selector('.of'); t = g.inner_text('#ofs'); check('ofertas: solo las suyas', 'Tacos franceses' in t and 'Kebab Box' in t and g.locator('.of').count() == 2, t)
        g.click('.nav [data-go=carta]'); limpio = lambda x: re.sub(r'\s+', '', x).lower()
        t = limpio(g.inner_text('#carta')); faltan = [f['nombre'] for m in CARTA for f in m['filas'] + m.get('sueltos', []) if limpio(f['nombre'] + f.get('detalle', '') + ''.join(f['precios'])) not in t]
        check(f'carta: los {sum(len(m["filas"]) + len(m.get("sueltos", [])) for m in CARTA)} productos con su precio', len(CARTA) == 11 and not faltan, faltan)
        g.click('.ir [data-ir="10"]'); g.wait_for_timeout(900); r = g.evaluate("document.querySelector('#c10').getBoundingClientRect().top"); check('los botones de arriba llevan a cada parte', r < 400, r)
        g.click('.nav [data-go=local]'); t = g.inner_text('#local'); check('dirección, teléfono, llamar y cómo llegar', 'Jacinto Benavente, 10' in t and '952 198 304' in t and g.get_attribute('#local a[href^=tel]', 'href') == 'tel:+34952198304' and 'Kebab%20Suhail' in g.get_attribute('#local a[href*=maps]', 'href'), t)
        malas = [x for x in ('supermercado', 'san isidro', '952 58', 'yerba', 'carnicer', 'logo-super') if x in g.evaluate("document.querySelector('.app').outerHTML").lower()]; check('no sale nada del súper', not malas, malas)
        g.click('.nav [data-go=tarjeta]'); g.click('[data-kb=quitar]'); g.click('.sheet .ghost'); check('quitar y cancelar: no se quita', visible(g, QR))
        g.click('[data-kb=quitar]'); g.click('.sheet #ok'); check('quitar: se quita', visible(g, '[data-kb=camara]') and g.evaluate("localStorage.getItem('clubSuhail.kebab')") is None)
        guarda(g, OTRA); check('se puede guardar otra', lee(g.locator('.qr').screenshot()) == [OTRA])
        m = json.loads(g.evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(r=>r.text())")); check('en la pantalla de inicio sale como «Kebab Suhail», con su icono', m['name'] == 'Kebab Suhail' and m['start_url'] == './kebab.html' and all(g.evaluate("u=>fetch(u).then(r=>r.ok)", i['src']) for i in m['icons']))

    def supermercado():
        print('El supermercado'); g = ve(movil(), 'index.html#super', LOGIN)
        g.fill('#lTel', TEL); g.fill('#lUlt', '1234'); g.click('#bEntrar'); check('número equivocado: no entra', aviso(g, 'no coinciden')); ve(g, 'index.html', LOGIN); check('después de equivocarse se puede volver a entrar', visible(g, '#lTel'))
        entra(g, 'index.html'); check('entra y sale el inicio', visible(g, '#s-inicio') and 'Fátima' in g.inner_text('#hiName'))
        g.click('#miniCard'); check('su tarjeta sigue con el código de barras', lee(g.locator('#barcode').screenshot()) == [SUPER] and g.locator('.qr').count() == 0)
        h = g.evaluate("document.querySelector('#vApp').outerHTML+document.querySelector('#vLogin').outerHTML").lower(); malas = [x for x in ('kebab', 'tacos', 'benavente', '952 198') if x in h]; check('no sale nada del Kebab', not malas, malas)
        check('siguen el súper y la carnicería, sus ofertas y sus premios', 'Supermercado Suhail' in g.evaluate("document.querySelector('#biz').textContent") and 'CARNICERÍA' in g.evaluate("document.querySelector('#biz').textContent") and g.locator('#ofs .hero').count() == 2 and g.locator('#rws .rw').count() > 5)
        g.click('#meIni'); g.click('[data-salir]'); g.wait_for_selector(LOGIN); check('cerrar sesión vuelve a pedir la tarjeta', visible(g, '#lTel'))

    def moviles():
        print('Móviles pequeños')
        for w, h in [(320, 568), (375, 553), (360, 640), (390, 664), (430, 780)]:
            q = movil(w=w, h=h); ve(q, 'index.html', ENTRADA); r = {}
            ancho = "document.documentElement.scrollWidth<=innerWidth"; sep = "(a,b)=>{const t=document.createRange();t.selectNodeContents(document.querySelector(a));return t.getBoundingClientRect().right+4<document.querySelector(b).getBoundingClientRect().left}"
            r['entrada'] = q.evaluate("[...document.querySelectorAll('.puerta')].every(e=>{const l=e.querySelector('.lg').getBoundingClientRect(),f=e.querySelector('.fo').getBoundingClientRect(),x=e.getBoundingClientRect();return l.top>=x.top+8&&f.top>=l.bottom+8&&x.bottom<=innerHeight+1&&f.width>120})") and q.evaluate(ancho)
            entra(q); r['login'] = True; q.click('.nav [data-go=tarjeta]')
            r['barras'] = q.evaluate("()=>{const a=document.querySelector('#barcode svg').getBoundingClientRect();return a.top>0&&a.bottom<=document.querySelector('.nav').getBoundingClientRect().top+2}") and q.evaluate("([a,b])=>(%s)(a,b)" % sep, ['#card .club', '#card img']) and q.evaluate(ancho)
            ve(q, 'kebab.html', '.alta'); r['regla'] = q.evaluate("()=>{const p=document.querySelector('.alta .f p').getBoundingClientRect(),i=document.querySelector('.alta .f img').getBoundingClientRect(),f=document.querySelector('.alta .f').getBoundingClientRect();return p.width>90&&p.top>=f.top+6&&p.bottom<=f.bottom&&p.right<=f.right-12&&(!i.width||p.right<=i.left+12)}")
            guarda(q); nv = "document.querySelector('.nav').getBoundingClientRect().top"
            r['qr'] = q.evaluate("document.querySelector('.qr').getBoundingClientRect().bottom<" + nv) and q.evaluate("document.querySelector('.qr path:last-child').getBoundingClientRect().width") >= 190 and q.evaluate("([a,b])=>(%s)(a,b)" % sep, ['.cab .club', '.cab img']) and q.evaluate(ancho)
            q.click('.nav [data-go=carta]'); q.wait_for_selector('.sec')
            r['carta'] = q.evaluate("[...document.querySelectorAll('.t:not(.cols),.l')].filter(f=>{const t=document.createRange();t.selectNodeContents(f.firstElementChild);const a=t.getBoundingClientRect(),p=f.closest('.panel').getBoundingClientRect();return [...f.querySelectorAll('b')].some(b=>{const c=b.getBoundingClientRect();return c.right>p.right-8||(a.right>c.left&&a.bottom>c.top+2&&a.top<c.bottom)})}).map(f=>f.textContent)") == [] and q.evaluate(ancho)
            check(f'{w} × {h}: todo entero, sin pisarse y sin tocar el logo', all(r.values()), r); q.context.close()

    def sininternet():
        global srv; print('Sin internet'); g = ve(movil(), 'kebab.html', '.alta'); guarda(g, OTRA); g.wait_for_function("localStorage.getItem('clubSuhail.kebabInfo')"); g.evaluate("navigator.serviceWorker.ready.then(()=>true)"); ve(g, 'kebab.html', QR); g.wait_for_timeout(400)
        m = movil(); entra(m); m.evaluate("navigator.serviceWorker.ready.then(()=>true)"); ve(m, 'index.html', APP); m.wait_for_timeout(400)
        puerto = srv.server_port; srv.shutdown(); srv.server_close()
        ve(g, 'index.html', QR); check('Kebab: el QR sale igual', lee(g.locator('.qr').screenshot()) == [OTRA]); g.click('.nav [data-go=carta]'); check('Kebab: la carta también', g.locator('.sec').count() == 11)
        ve(m, 'index.html', '#vRed:not([hidden])'); check('súper: avisa y deja probar otra vez', aviso(m, 'No hay internet') and visible(m, '#bOtra'))
        srv = servidor(puerto); m.click('#bOtra'); m.wait_for_selector(APP); check('vuelve internet: entra sin pedir nada', visible(m, '#s-inicio'))

    def camara():
        print('Cámara'); g = ve(movil(), 'kebab.html', '.alta'); g.click('[data-kb=camara]'); check('sin cámara: dice que escriba el número', aviso(g, 'No se ha podido abrir la cámara') and not visible(g, '#cam'))
        b = abre('--use-fake-device-for-media-stream'); q = ve(movil(b), 'kebab.html', '.alta'); q.click('[data-kb=camara]'); check('sin permiso de cámara: lo dice', aviso(q, 'Falta dar permiso') and not visible(q, '#cam')); b.close()
        dibuja = nav.new_page(viewport={'width': 1280, 'height': 720}); dibuja.goto(B + '/kebab.html'); QRS = {n: dibuja.evaluate('n=>codigoQRSVG(n)', n) for n in (KEBAB, '9620000000513')}
        for nombre, n, bien in [('QR de una tarjeta del Kebab, un poco torcida', KEBAB, True), ('QR que no es del Kebab', '9620000000513', False)]:
            dibuja.set_content("<body style='margin:0;background:#776f63;height:720px;display:grid;place-items:center'><div style='background:#fff;padding:40px 150px;border-radius:20px;transform:rotate(6deg);width:200px'>%s</div>" % QRS[n]); f = video(dibuja.screenshot())
            b = abre('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + f); q = ve(movil(b), 'kebab.html', '.alta'); q.click('[data-kb=camara]')
            if bien: q.wait_for_selector(QR); check(nombre + ': la guarda sola', bonito(n) in q.inner_text('.qr') and not visible(q, '#cam'))
            else:
                q.wait_for_function("document.querySelector('#cam [role=status]').textContent.includes('no es de una tarjeta')"); check(nombre + ': avisa y sigue mirando', visible(q, '#cam')); q.click('#cam .cta')
                check('se puede cerrar la cámara', not visible(q, '#cam') and q.evaluate('Kebab.cam') is None and visible(q, '.alta'))
            b.close(); os.unlink(f)

    partes = {'entrada': entrada, 'kebab': kebab, 'super': supermercado, 'moviles': moviles, 'sininternet': sininternet, 'camara': camara}
    for k in sys.argv[1:] or partes: partes[k]()
    check('sin errores en la página', not errores, errores); nav.close(); srv.shutdown()
print(f'\n{ok} correctas, {fallos} fallos'); sys.exit(1 if fallos else 0)
