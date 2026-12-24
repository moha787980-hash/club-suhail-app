"""Prueba de la tarjeta del Kebab en la app: guardarla (a mano y con la cámara), enseñar su QR sin cuenta y sin internet, y que la del supermercado siga igual.
Necesita la base 'club' recién creada (tests/reset_db.sh) y: pip install playwright psycopg2-binary pillow zxing-cpp. Arranca su propio servidor de pruebas.
Uso: python3 tests/test_app_kebab.py   (CHROME=/ruta/al/navegador si no está el de playwright)"""
import io, os, sys, tempfile, threading, uuid, psycopg2, zxingcpp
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
c.execute("select cliente_id from tarjetas where codigo=%s", (SUPER,))
if not c.fetchone()[0]:
    c.execute("insert into clientes(id,nombre,telefono,acepta_datos,puntos) values (%s,'Fátima',%s,true,34)", (cli, TEL))
    c.execute("update tarjetas set estado='activa',cliente_id=%s,asignada=now() where codigo=%s", (cli, SUPER))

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
    visible = lambda g, s: g.locator(s).first.is_visible()
    aviso = lambda g, t: (g.wait_for_function("t=>{const e=document.querySelector('#toast');return e&&e.classList.contains('on')&&e.textContent.includes(t)}", arg=t), True)[1]

    print('Entrar'); g = movil(); g.goto(B + '/index.html'); g.wait_for_selector('#vLogin:not([hidden])')
    check('sale primero el supermercado', visible(g, '#lTel') and g.get_attribute('#vLogin [data-lado=super]', 'aria-pressed') == 'true')
    g.click('#vLogin [data-lado=kebab]'); check('al tocar Kebab cambia', not visible(g, '#lTel') and visible(g, '#vLogin [data-kb=camara]') and g.get_attribute('#lLogo', 'src').endswith('logo-kebab.webp'))
    for nombre, n, t in [('vacío', '', 'no es de una tarjeta del Kebab'), ('una cifra mal', KEBAB[:-1] + str((int(KEBAB[-1]) + 1) % 10), 'no es de una tarjeta del Kebab'), ('le falta una cifra', KEBAB[:-1], 'no es de una tarjeta del Kebab'),
                         ('tarjeta azul o roja del súper', con_control('962000000051'), 'tarjeta del supermercado'), ('tarjeta antigua del súper', SUPER, 'tarjeta del supermercado')]:
        g.fill('#vLogin [data-kbn]', n); g.click('#vLogin [data-kb=guardar]'); check('no guarda: ' + nombre, aviso(g, t) and visible(g, '#vLogin'))
        g.evaluate("document.querySelector('#toast').className=''")
    g.fill('#vLogin [data-kbn]', bonito(KEBAB)); g.press('#vLogin [data-kbn]', 'Enter'); g.wait_for_selector('#vKebab:not([hidden])')
    check('guarda el número escrito con espacios', bonito(KEBAB) in g.inner_text('#vKebab .kbc')); check('avisa de que está guardada', aviso(g, 'Tarjeta guardada'))
    check('el QR lleva el número de la tarjeta', lee(g.locator('#vKebab .kbq').screenshot()) == [KEBAB])
    g.wait_for_selector('#kInfo .biz'); t = g.inner_text('#kInfo'); check('sin cuenta: ofertas, dirección, teléfono y carta del Kebab', 'Tacos franceses' in t and 'Jacinto Benavente' in t and '952 198 304' in t and 'Pollo' in t and 'Supermercado' not in t, t[:200])
    check('el número no se manda a ningún sitio', not any(KEBAB in x for x in enviado))

    print('Volver a abrir'); g.goto('about:blank'); g.goto(B + '/index.html'); g.wait_for_selector('#vKebab:not([hidden])'); check('abre directamente en el QR', visible(g, '#vKebab .kbq svg'))
    g.click('#vKebab [data-lado=super]'); check('desde ahí se puede entrar en el súper', visible(g, '#lTel')); g.click('#vLogin [data-lado=kebab]'); check('y volver al QR', visible(g, '#vKebab .kbq svg'))

    print('Con cuenta del supermercado'); g.click('#vKebab [data-lado=super]')
    g.fill('#lTel', TEL); g.fill('#lUlt', '1234'); g.click('#bEntrar'); check('número equivocado: no entra', aviso(g, 'no coinciden'))
    g.goto('about:blank'); g.goto(B + '/index.html'); g.wait_for_selector('#vKebab:not([hidden])'); g.click('#vKebab [data-lado=super]'); check('después de equivocarse se puede volver a entrar', visible(g, '#lTel'))
    g.fill('#lTel', TEL); g.fill('#lUlt', SUPER[-4:]); g.click('#bEntrar'); g.wait_for_selector('#vApp:not([hidden])'); check('entra y sale el inicio', visible(g, '#s-inicio') and 'Fátima' in g.inner_text('#hiName'))
    g.click('#miniCard'); check('la tarjeta del súper sigue con su código de barras', lee(g.locator('#barcode').screenshot()) == [SUPER] and not visible(g, '#s-tarjeta .kbq'))
    g.click('.nav [data-go=inicio]'); check('en el inicio está la del Kebab', 'ver tu QR' in g.inner_text('.kbrow')); g.click('.kbrow'); check('y abre su QR', lee(g.locator('#s-tarjeta .kbq').screenshot()) == [KEBAB] and not visible(g, '#barcode'))
    g.click('#s-tarjeta [data-lado=super]'); check('se cambia de una a otra', visible(g, '#barcode') and not visible(g, '#s-tarjeta .kbq'))
    g.goto('about:blank'); g.goto(B + '/index.html#kebab'); g.wait_for_selector('#s-tarjeta.on'); check('el enlace clubsuhail.com/#kebab abre su QR', visible(g, '#s-tarjeta .kbq svg'))
    g.click('#s-tarjeta [data-kb=quitar]'); g.click('.sheet .ghost'); check('quitar y cancelar: no se quita', visible(g, '#s-tarjeta .kbq svg'))
    g.click('#s-tarjeta [data-kb=quitar]'); g.click('.sheet #ok'); check('quitar: se quita', visible(g, '#s-tarjeta [data-kb=camara]') and g.evaluate("localStorage.getItem('clubSuhail.kebab')") is None)
    g.fill('#s-tarjeta [data-kbn]', OTRA); g.click('#s-tarjeta [data-kb=guardar]'); check('se puede guardar otra', lee(g.locator('#s-tarjeta .kbq').screenshot()) == [OTRA])
    g.click('#meIni'); g.click('[data-salir]'); g.wait_for_selector('#vKebab:not([hidden])'); check('al cerrar la sesión del súper queda la del Kebab', bonito(OTRA) in g.inner_text('#vKebab .kbc'))

    print('Móviles pequeños')
    for w, h in [(320, 568), (375, 553), (360, 640), (390, 664), (430, 780)]:
        q = movil(w=w, h=h); q.goto(B + '/index.html'); q.fill('#lTel', TEL); q.fill('#lUlt', SUPER[-4:]); q.click('#bEntrar'); q.wait_for_selector('#vApp:not([hidden])'); q.evaluate('n=>Kebab.guarda(n)', KEBAB)
        r = {}
        for lado, s in [('super', '#barcode svg'), ('kebab', '#s-tarjeta .kbq svg')]:
            q.click('.nav [data-go=tarjeta]'); q.click(f'#s-tarjeta [data-lado={lado}]')
            r[lado] = q.evaluate("s=>{const a=document.querySelector(s).getBoundingClientRect(),n=document.querySelector('.nav').getBoundingClientRect(),k=[...document.querySelectorAll('#s-tarjeta .card')].find(x=>x.offsetParent),t=document.createRange();t.selectNodeContents(k.querySelector('.club'));return a.top>0&&a.bottom<=n.top+2&&t.getBoundingClientRect().right<k.querySelector('img').getBoundingClientRect().left&&document.documentElement.scrollWidth<=innerWidth}", s)
        check(f'{w} × {h}: los dos códigos se ven enteros sin bajar y nada toca el logo', all(r.values()), r); q.context.close()

    print('Sin internet'); g.wait_for_function("navigator.serviceWorker.controller||navigator.serviceWorker.ready.then(()=>true)"); g.goto('about:blank'); g.goto(B + '/index.html'); g.wait_for_selector('#vKebab:not([hidden])'); g.wait_for_timeout(500)
    m = movil(); m.goto(B + '/index.html'); m.fill('#lTel', TEL); m.fill('#lUlt', SUPER[-4:]); m.click('#bEntrar'); m.wait_for_selector('#vApp:not([hidden])'); m.evaluate('n=>Kebab.guarda(n)', KEBAB); m.evaluate("navigator.serviceWorker.ready.then(()=>true)"); m.reload(); m.wait_for_selector('#vApp:not([hidden])'); m.wait_for_timeout(500)
    puerto = srv.server_port; srv.shutdown(); srv.server_close(); g.goto('about:blank'); g.goto(B + '/index.html'); g.wait_for_selector('#vKebab:not([hidden])'); check('sin cuenta: el QR sale igual', lee(g.locator('#vKebab .kbq').screenshot()) == [OTRA])
    m.goto('about:blank'); m.goto(B + '/index.html'); m.wait_for_selector('#vKebab:not([hidden])'); check('con cuenta: sale el QR y avisa', aviso(m, 'No hay internet') and lee(m.locator('#vKebab .kbq').screenshot()) == [KEBAB])
    m.click('#vKebab [data-lado=super]'); m.wait_for_timeout(400); check('sigue sin internet: no se queda en blanco', visible(m, '#vKebab'))
    srv = servidor(puerto); m.click('#vKebab [data-lado=super]'); m.wait_for_selector('#vApp:not([hidden])'); check('vuelve internet: entra en el súper sin pedir nada', visible(m, '#vApp'))

    print('Cámara'); g = movil(); g.goto(B + '/index.html#kebab'); check('el enlace #kebab sin cuenta abre su lado', visible(g, '#vLogin [data-kb=camara]')); g.click('#vLogin [data-kb=camara]'); check('sin cámara: dice que escriba el número', aviso(g, 'No se ha podido abrir la cámara') and not visible(g, '#cam'))
    b = abre('--use-fake-device-for-media-stream'); q = movil(b); q.goto(B + '/index.html#kebab'); q.click('#vLogin [data-kb=camara]'); check('sin permiso de cámara: lo dice', aviso(q, 'Falta dar permiso') and not visible(q, '#cam')); b.close()
    dibuja = nav.new_page(viewport={'width': 1280, 'height': 720}); dibuja.goto(B + '/index.html')
    def tarjeta(n):
        dibuja.set_content("<body style='margin:0;background:#776f63;height:720px;display:grid;place-items:center'><div style='background:#fff;padding:40px 150px;border-radius:20px;transform:rotate(6deg);width:200px'>%s</div>" % QR[n]); return video(dibuja.screenshot())
    QR = {n: dibuja.evaluate('n=>codigoQRSVG(n)', n) for n in (KEBAB, '9620000000513')}
    for nombre, n, bien in [('QR de una tarjeta del Kebab, un poco torcida', KEBAB, True), ('QR que no es del Kebab', '9620000000513', False)]:
        f = tarjeta(n); b = abre('--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + f); q = movil(b); q.goto(B + '/index.html#kebab'); q.click('#vLogin [data-kb=camara]')
        if bien: q.wait_for_selector('#vKebab:not([hidden])'); check(nombre + ': la guarda sola', bonito(n) in q.inner_text('#vKebab .kbc') and not visible(q, '#cam'))
        else:
            q.wait_for_function("document.querySelector('#cam [role=status]').textContent.includes('no es de una tarjeta')"); check(nombre + ': avisa y sigue mirando', visible(q, '#cam')); q.click('#cam .cta')
            check('se puede cerrar la cámara', not visible(q, '#cam') and q.evaluate('Kebab.cam') is None and visible(q, '#vLogin'))
        b.close(); os.unlink(f)
    check('sin errores en la página', not errores, errores); nav.close(); srv.shutdown()
print(f'\n{ok} correctas, {fallos} fallos'); sys.exit(1 if fallos else 0)
