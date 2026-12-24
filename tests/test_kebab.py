"""Prueba de la caja del Kebab (web/kebab.html) en un navegador real contra el servidor de pruebas.
Simula el lector de código de barras (teclea muy rápido y acaba en Intro), la cámara, los cortes de internet y el QR del ticket.
Necesita: base 'club' recién creada (tests/reset_db.sh) y tests/mock_supabase.py arrancado en :8787.
Opciones: CHROME = ruta del navegador · FOTOS = carpeta donde guardar capturas · ffmpeg para la prueba de la cámara."""
import datetime, os, pathlib, shutil, subprocess, sys, tempfile, urllib.parse, uuid, psycopg2
from playwright.sync_api import sync_playwright
try: import segno
except ImportError: segno = None
B = 'http://127.0.0.1:8787'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome'); FOTOS = os.environ.get('FOTOS')
su = psycopg2.connect("host=/tmp port=5499 user=postgres dbname=club"); su.autocommit = True; c = su.cursor()
ok = fails = 0

def check(n, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)

def uno(sql, *a):
    c.execute(sql, a); r = c.fetchone(); return r if r is None or len(r) > 1 else r[0]

def control(n): return str((10 - sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(n)) % 10) % 10)

def ean(n):
    """Código EAN-13 (13 cifras) → tira de 0 y 1"""
    L = '0001101 0011001 0010011 0111101 0100011 0110001 0101111 0111011 0110111 0001011'.split()
    R = [''.join('10'[int(b)] for b in x) for x in L]; G = [x[::-1] for x in R]
    P = 'LLLLLL LLGLGG LLGGLG LLGGGL LGLLGG LGGLLG LGGGLL LGLGLG LGLGGL LGGLGL'.split()[int(n[0])]
    return '101' + ''.join((L if p == 'L' else G)[int(d)] for p, d in zip(P, n[1:7])) + '01010' + ''.join(R[int(d)] for d in n[7:]) + '101'

# --- Como la base real: 1 punto cada 10 € y tarjetas que empiezan por 962 ---
CAJERO, NADIE, ENC = (str(uuid.uuid4()) for _ in range(3))
c.execute("insert into auth.users values (%s,'kebab@suhail.es'),(%s,'nadie@suhail.es')", (CAJERO, NADIE))
c.execute("insert into staff(user_id,nombre,rol,negocio) values (%s,'Bilal','cajero','kebab')", (CAJERO,))
c.execute("update reglas set centimos_por_tramo=1000 where negocio='supermercado'")
T = [f'962{i:09d}' for i in range(51, 61)]; T = [t + control(t) for t in T]      # 9620000000513, 9620000000520…
for t in T: c.execute("insert into tarjetas(codigo,serie) values (%s,'supermercado')", (t,))
SQL = (pathlib.Path(__file__).parent / '../supabase/activar-kebab.sql').read_text()

def socio(codigo, nombre, puntos=0, resto=0):
    i = uno("insert into clientes(nombre,telefono,acepta_datos,puntos,resto_cent) values (%s,%s,true,%s,%s) returning id", nombre, str(600000000 + int(codigo[-7:])), puntos, resto)
    c.execute("update tarjetas set estado='activa',cliente_id=%s,asignada=now() where codigo=%s", (i, codigo)); return i
def compras(cod): return uno("select count(*) from movimientos m join tarjetas t using(cliente_id) where t.codigo=%s and m.tipo='compra'", cod)
def saldo(cod): return uno("select c.puntos from clientes c join tarjetas t on t.cliente_id=c.id where t.codigo=%s", cod)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']); errs = []
    def pagina(w=1280, h=720, nav=br, **k):
        pg = nav.new_context(viewport={'width': w, 'height': h}, **k).new_page()
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.set_default_timeout(5000); return pg
    def foto(pg, n):
        if FOTOS: pg.wait_for_timeout(150); pg.screenshot(path=f'{FOTOS}/{n}.png')
    def entra(pg, correo='kebab@suhail.es', donde='/kebab.html'):
        pg.goto(B + donde); pg.fill('#lEmail', correo); pg.fill('#lPass', 'clave1234'); pg.press('#lPass', 'Enter')
    def estado(pg, e): pg.wait_for_function('e=>document.body.dataset.est===e', arg=e)
    def lector(pg, t, fin='Enter'):
        pg.keyboard.type(t, delay=4)
        if fin: pg.keyboard.press(fin)
    def lector_es(pg, t):
        """Lector configurado en inglés sobre un teclado en español: llegan otros signos"""
        t = t.translate(str.maketrans({':': 'Ñ', '/': '-', '?': '_', '=': '¡', '&': '/', '-': "'"}))
        pg.evaluate("t=>{for(const k of [...t,'Enter'])document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}))}", t)
    def teclas(pg, t):
        for k in t: pg.click(f'#teclas [data-k="{k}"]')
    def txt(pg, s): return pg.inner_text(s).replace('\xa0', ' ')

    print('Entrar')
    k = pagina(); k.goto(B + '/kebab.html'); foto(k, '1-entrar')
    entra(k, 'nadie@suhail.es'); k.wait_for_function("document.querySelector('#lErr').textContent"); check('quien no es trabajador no entra', 'no es trabajador' in txt(k, '#lErr'))
    entra(k); estado(k, 'parada'); check('sin activar, avisa y no deja sumar', 'todavía no suma puntos' in txt(k, '#pT')); foto(k, '2-sin-activar')
    lector(k, T[0]); k.wait_for_timeout(300); check('sin activar, pasar una tarjeta no hace nada', k.evaluate('document.body.dataset.est') == 'parada')
    antes = uno("select to_jsonb(r) - 'actualizado' from reglas r where negocio='supermercado'")
    c.execute(SQL); c.execute(SQL)
    check('activar (dos veces) crea una sola regla igual que la del súper', uno("select count(*) from reglas") == 2 and uno("select to_jsonb(r) - 'negocio' - 'actualizado' from reglas r where negocio='kebab'") == {x: y for x, y in antes.items() if x != 'negocio'})
    check('activar no cambia las reglas del súper', uno("select to_jsonb(r) - 'actualizado' from reglas r where negocio='supermercado'") == antes)
    k.click('#bMirar'); estado(k, 'espera'); check('al activarlo, la caja queda lista', 'Pasa la tarjeta' in txt(k, '#eT') and txt(k, '#who') == 'Bilal'); foto(k, '3-espera')

    print('Tarjeta nueva')
    lector(k, T[0]); estado(k, 'alta'); check('tarjeta sin estrenar: pide el alta', T[0] in txt(k, '#card') and '2 puntos de regalo' in txt(k, '#aP'))
    k.fill('#aN', 'Fátima'); k.fill('#aA', 'El Amrani'); k.fill('#aT', '600 11'); k.click('#aOk'); check('teléfono corto: no deja', '9 cifras' in txt(k, '#aE'))
    k.fill('#aT', ''); k.focus('#aT'); k.keyboard.type(T[0], delay=2); k.check('#aC'); k.keyboard.press('Enter'); k.wait_for_timeout(300); check('la tarjeta no puede quedar como teléfono', 'no parece correcto' in txt(k, '#aE') and uno("select estado from tarjetas where codigo=%s", T[0]) == 'disponible', txt(k, '#aE')); k.uncheck('#aC')
    k.fill('#aT', '600 11 45 21'); k.click('#aOk'); check('sin permiso del cliente: no deja', 'permiso' in txt(k, '#aE'))
    k.focus('#aA'); k.keyboard.type(T[0], delay=2); check('pasar la tarjeta con el cursor en un campo no ensucia el nombre', k.input_value('#aA') == 'El Amrani', k.input_value('#aA')); foto(k, '4-alta')
    k.fill('#aA', 'El Amrani'); k.check('#aC'); k.click('#aOk'); estado(k, 'cliente')
    check('socio creado con sus 2 puntos', 'Fátima El Amrani' in txt(k, '#card') and saldo(T[0]) == 2)

    print('Sumar puntos')
    check('sin total no se puede sumar', k.is_disabled('#bOk'))
    teclas(k, '15,50'); check('teclado de la pantalla: 15,50 €', txt(k, '#tV') == '15,50 €' and txt(k, '#bOk') == 'Sumar 1 punto', txt(k, '#tV') + txt(k, '#bOk')); foto(k, '5-cliente')
    k.click('#bOk'); estado(k, 'hecho'); check('+1 punto', txt(k, '#h2') == '+1 punto' and '3 puntos. Valen 0,30 €' in txt(k, '#h3'), txt(k, '#h3')); foto(k, '6-hecho')
    m = uno("select negocio,importe_cent,puntos,ticket,usuario::text from movimientos where tipo='compra' order by id desc limit 1")
    check('queda apuntado como Kebab y con el trabajador', m[:3] == ('kebab', 1550, 1) and m[3].startswith('KEB-') and m[4] == CAJERO, m)
    check('lo que sobra se guarda (5,50 €)', uno("select resto_cent from clientes where nombre='Fátima'") == 550)
    lector(k, T[0]); estado(k, 'cliente'); check('al pasar otra tarjeta empieza otra compra', txt(k, '#tV') == '0,00 €')
    k.keyboard.type('4,20', delay=120); check('teclado normal: 4,20 €', txt(k, '#tV') == '4,20 €'); check('avisa si no llega a un punto', 'Le faltan 0,30 €' in txt(k, '#tP') and txt(k, '#bOk') == 'Apuntar la compra', txt(k, '#tP'))
    for x in ['Backspace'] * 4 + list('15,5') + ['Backspace'] * 3 + list('2,75'): k.keyboard.press(x)
    check('borrar y corregir muy rápido no estropea el total', txt(k, '#tV') == '12,75 €', txt(k, '#tV'))
    for x in ['Backspace'] * 5 + list('4,20'): k.keyboard.press(x)
    k.keyboard.press('Enter'); estado(k, 'hecho'); check('Intro apunta la compra', txt(k, '#h2') == 'Apuntada' and saldo(T[0]) == 3)
    k.keyboard.press('Enter'); estado(k, 'espera'); check('enseña la última compra', 'Fátima, 4,20 €' in txt(k, '#ult'), txt(k, '#ult'))

    print('Lectores de distinto tipo')
    socio(T[1], 'Youssef', 23); socio('0000000000050', 'Carmen', 5)
    def lee(nombre, quien, f):
        k.keyboard.press('Escape'); estado(k, 'espera'); f()
        try: estado(k, 'cliente'); check(nombre, quien in txt(k, '#card'), txt(k, '#card'))
        except Exception as e: check(nombre, False, txt(k, '#vCaja'))
    lee('tarjeta 962 (EAN-13)', 'Youssef', lambda: lector(k, T[1]))
    lee('tarjeta 000 (Code 128)', 'Carmen', lambda: lector(k, '0000000000050'))
    lee('lector que acaba en tabulador', 'Youssef', lambda: lector(k, T[1], 'Tab'))
    lee('lector que no manda Intro', 'Youssef', lambda: lector(k, T[1], None))
    lee('lector que se come el primer 0', 'Carmen', lambda: lector(k, '000000000050'))
    lee('lector que se come la última cifra', 'Youssef', lambda: lector(k, T[1][:12]))
    lee('lector que añade un prefijo', 'Youssef', lambda: lector(k, ']E0' + T[1]))
    lee('lector que lee dos veces seguidas', 'Youssef', lambda: lector(k, T[1] + T[1]))
    lee('lector integrado (escribe el texto de golpe)', 'Youssef', lambda: k.keyboard.insert_text(T[1]))
    k.click('#teclas [data-k="7"]'); lector(k, T[1]); k.wait_for_timeout(300); check('pasar otra vez la misma tarjeta no borra el total', txt(k, '#tV') == '7 €', txt(k, '#tV'))
    lector(k, '0000000000050'); k.wait_for_function("document.querySelector('#card').textContent.includes('Carmen')"); check('pasar otra tarjeta cambia de cliente y limpia el total', txt(k, '#tV') == '0,00 €')
    k.keyboard.type('12', delay=30); lector(k, T[1]); k.wait_for_function("document.querySelector('#card').textContent.includes('Youssef')"); check('el código nunca acaba escrito en el total', txt(k, '#tV') == '0,00 €', txt(k, '#tV'))
    k.keyboard.press('Escape'); k.click('#bNum'); foto(k, '7-numero'); teclas(k, '0000000000050'); k.click('#bOk'); estado(k, 'cliente'); check('escribir el número a mano', 'Carmen' in txt(k, '#card'))
    k.keyboard.press('Escape'); lector(k, '8410000000000'); k.wait_for_function("document.querySelector('#eN').textContent.includes('no es de una tarjeta')"); check('un código de otro producto se rechaza', True); foto(k, '8-no-es')
    lector(k, 'HOLAMUNDO1'); check('un texto cualquiera se rechaza', 'no es de una tarjeta' in txt(k, '#eN'))
    c.execute("update tarjetas set estado='bloqueada' where codigo=%s", (T[9],)); lector(k, T[9]); k.wait_for_function("document.querySelector('#eN').textContent.includes('bloqueada')"); check('tarjeta bloqueada: avisa', True)
    lector(k, 'ABC2K7'); check('los premios se mandan al súper', 'Supermercado Suhail' in txt(k, '#eN'), txt(k, '#eN'))

    print('Descuento con puntos')
    lector(k, T[1]); estado(k, 'cliente'); check('dice cuánto puede descontar', 'Puede usar 2,00 €' in txt(k, '#uT'), txt(k, '#uT'))
    k.click('#uMa'); check('primero pide el total', 'Escribe primero' in txt(k, '#toast'))
    teclas(k, '1,50'); k.click('#uMa'); check('ticket de 1,50 €: no deja gastar puntos de más', 'Descuento de 1,00 €' in txt(k, '#uT') and k.is_disabled('#uMa'))
    teclas(k, '<<<<15'); check('al cambiar el total no se queda un descuento que no toca', txt(k, '#tV') == '15 €' and 'Sin descuento' in txt(k, '#uT'), txt(k, '#uT'))
    k.click('#uMa'); k.click('#uMa'); check('de 10 en 10, hasta 20 puntos', 'Descuento de 2,00 €' in txt(k, '#uT') and k.is_disabled('#uMa') and txt(k, '#bOk') == 'Descontar 2,00 € y sumar 1 punto', txt(k, '#bOk')); foto(k, '9-descuento')
    k.click('#uMe'); check('se puede quitar', 'Descuento de 1,00 €' in txt(k, '#uT')); k.click('#uMa'); k.click('#bOk'); estado(k, 'hecho')
    check('dice qué cobrar y qué descuento poner en HioPOS', txt(k, '#h2') == '13,00 €' and 'Pon en HioPOS un descuento de 2,00 €' in txt(k, '#h3'), txt(k, '#h3')); foto(k, '10-cobra')
    check('23 − 20 + 1 = 4 puntos', saldo(T[1]) == 4, saldo(T[1])); k.wait_for_timeout(9500); check('con descuento la pantalla no se va sola', k.evaluate('document.body.dataset.est') == 'hecho')

    print('Cortes de internet')
    def corta(r): r.fetch(); r.abort()                       # el servidor lo apunta, pero la respuesta se pierde
    lector(k, '0000000000050'); estado(k, 'cliente'); teclas(k, '30'); antes = compras('0000000000050')
    k.route('**/rpc/caja_compra', corta); k.click('#bOk'); k.wait_for_function("document.querySelector('#bOk').textContent==='Reintentar'")
    check('si se corta, ofrece reintentar y bloquea el total', k.is_hidden('#teclas') and 'no se suma dos veces' in txt(k, '#tC')); foto(k, '11-corte')
    lector(k, T[1]); check('con una compra a medias no deja pasar otra tarjeta', 'Carmen' in txt(k, '#card') and 'termina la compra' in txt(k, '#toast'))
    k.unroute('**/rpc/caja_compra'); k.click('#bOk'); estado(k, 'hecho'); check('al reintentar no suma dos veces', compras('0000000000050') == antes + 1 and saldo('0000000000050') == 8 and txt(k, '#h2') == '+3 puntos', (saldo('0000000000050'), txt(k, '#h2')))
    k.keyboard.press('Escape'); c.execute("update clientes set puntos=23,resto_cent=0 where nombre='Youssef'"); n = compras(T[1])
    lector(k, T[1]); estado(k, 'cliente'); teclas(k, '15'); k.click('#uMa'); k.click('#uMa'); k.route('**/rpc/caja_compra', corta); k.click('#bOk'); k.wait_for_function("document.querySelector('#bOk').textContent==='Reintentar'"); k.unroute('**/rpc/caja_compra')
    k.click('#bNo'); estado(k, 'espera'); lector(k, T[1]); estado(k, 'cliente'); teclas(k, '15'); k.click('#bOk'); estado(k, 'hecho')
    check('corte, Cancelar y repetir: una sola compra, y dice el descuento', compras(T[1]) == n + 1 and saldo(T[1]) == 4 and txt(k, '#h2') == '13,00 €' and 'descuento de 2,00 €' in txt(k, '#h3'), (compras(T[1]) - n, saldo(T[1]), txt(k, '#h2')))
    lector(k, T[1]); estado(k, 'cliente'); teclas(k, '15'); k.click('#bOk'); estado(k, 'hecho'); check('la siguiente compra igual sí cuenta', compras(T[1]) == n + 2, compras(T[1]) - n)
    def lento(r): k.wait_for_timeout(700); r.continue_()
    lector(k, T[1]); estado(k, 'cliente'); teclas(k, '8'); k.route('**/rpc/caja_compra', lento); k.click('#bOk'); k.keyboard.press('Escape'); estado(k, 'hecho'); k.unroute('**/rpc/caja_compra'); check('Escape no corta una compra que se está guardando', compras(T[1]) == n + 3)
    k.keyboard.press('Escape'); k.context.set_offline(True); lector(k, T[1]); k.wait_for_function("document.querySelector('#eN').textContent.includes('No hay internet')"); check('sin internet avisa al pasar la tarjeta', True); k.context.set_offline(False)
    k.context.set_offline(True); k.evaluate('0'); k.context.set_offline(False); k.reload(); estado(k, 'espera'); check('al volver sigue dentro, sin pedir la contraseña', k.is_visible('#eT'))

    print('Total raro')
    lector(k, T[0]); estado(k, 'cliente'); n = compras(T[0]); teclas(k, '1550'); k.click('#bOk'); k.wait_for_selector('#gS'); check('más de 300 €: pregunta antes', '1550,00 €' in txt(k, '.sheet') and compras(T[0]) == n)
    k.keyboard.press('Enter'); check('Intro no confirma sin querer', compras(T[0]) == n); k.click('#gN'); check('se corrige y sigue', txt(k, '#tV') == '0,00 €')
    teclas(k, '12,999'); check('como mucho dos decimales', txt(k, '#tV') == '12,99 €'); k.keyboard.press('Escape')

    print('QR del ticket (VeriFactu)')
    d = lambda n: (datetime.date.today() - datetime.timedelta(days=n)).strftime('%d-%m-%Y')
    def qr(num, imp, dias=0): return f'https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=B00000000&numserie={num}&fecha={d(dias)}&importe={imp}'
    lector(k, T[0]); estado(k, 'cliente'); lector(k, qr('T001%2F000123', '20.00')); check('el QR pone el total solo', txt(k, '#tV') == '20,00 €', txt(k, '#tV')); k.click('#bOk'); estado(k, 'hecho')
    check('guarda el número del ticket', uno("select ticket from movimientos where tipo='compra' order by id desc limit 1").endswith('-T001-000123'))
    p0 = saldo(T[0]); lector_es(k, qr('T001%2F000123', '20.00')); k.wait_for_function("document.querySelector('#eN').textContent.includes('Ahora pasa la tarjeta')"); check('primero el ticket y luego la tarjeta (lector con otro idioma)', '20,00 €' in txt(k, '#eN'))
    lector(k, T[0]); estado(k, 'cliente'); check('el total ya está puesto', txt(k, '#tV') == '20,00 €'); k.click('#bOk'); estado(k, 'hecho'); check('el mismo ticket no suma dos veces', txt(k, '#h2') == 'Ya estaba sumado' and saldo(T[0]) == p0, txt(k, '#h2'))
    k.keyboard.press('Escape'); lector(k, qr('T001-000050', '9.90', 5)); check('ticket de otro día: avisa', 'otro día' in txt(k, '#eN'), txt(k, '#eN')); lector(k, qr('T001-000051', '-9.90')); check('ticket de devolución: avisa', 'devolución' in txt(k, '#eN'))

    print('Sesión')
    k.evaluate("()=>{const s=JSON.parse(localStorage['clubSuhail.sesion.caja']);s.expires_at=1;localStorage['clubSuhail.sesion.caja']=JSON.stringify(s)}"); k.route('**/auth/v1/token**', lambda r: r.fulfill(status=400, body='{}')); k.reload(); k.wait_for_selector('#vLogin:not([hidden])'); check('sesión caducada: vuelve a pedir la contraseña', k.is_visible('#lEmail'))

    print('Tamaños de pantalla')
    for w, h in [(360, 640), (390, 664), (768, 1024), (1024, 700), (1366, 625)]:
        v = pagina(w, h); entra(v); estado(v, 'espera'); foto(v, f'espera-{w}'); lector(v, '0000000000050'); estado(v, 'cliente'); c.execute("update clientes set puntos=23 where nombre='Carmen'"); v.keyboard.press('Escape'); lector(v, '0000000000050'); estado(v, 'cliente'); teclas(v, '15,50')
        r = v.evaluate("()=>({ancho:document.documentElement.scrollWidth<=innerWidth,fin:Math.round(document.querySelector('#bOk').getBoundingClientRect().bottom),alto:innerHeight})")
        check(f'{w}×{h}: cabe y el botón se ve sin bajar', r['ancho'] and r['fin'] <= r['alto'], r); foto(v, f'cliente-{w}'); v.context.close()

    print('Modo cliente (tablet al lado del kiosco)')
    c.execute("update clientes set puntos=8,resto_cent=0 where nombre='Carmen'"); CARMEN = '0000000000050'
    v = pagina(1024, 700); entra(v, donde='/kebab.html?cliente'); estado(v, 'propio'); lector(v, CARMEN)
    check('primera vez: pide un ticket del Kebab', 'Prepara la tablet' in txt(v, '#oT')); foto(v, 'cliente-0-preparar')
    lector(v, qr('A-1', '12.00')); check('enseña el ticket y pide confirmarlo', 'es del Kebab' in txt(v, '#oT') and '12,00 €' in txt(v, '#oP')); v.click('#oSi')
    check('desde entonces ya está lista', 'Suma tus puntos' in txt(v, '#oT') and v.is_hidden('#oSi') and v.is_hidden('#bSalir') and v.is_hidden('#who')); foto(v, 'cliente-1-espera')
    n = compras(CARMEN); lector(v, qr('A-2', '25.00')); check('ticket leído: pide la tarjeta', 'tu tarjeta' in txt(v, '#oT') and '25,00 €' in txt(v, '#oP') and v.get_attribute('#oL1', 'class') == 'ya'); foto(v, 'cliente-2-ticket')
    lector(v, CARMEN); estado(v, 'hecho'); check('suma los puntos solo', txt(v, '#h2') == '+2 puntos' and saldo(CARMEN) == 10 and compras(CARMEN) == n + 1, (txt(v, '#h2'), saldo(CARMEN))); foto(v, 'cliente-3-hecho')
    lector(v, CARMEN); estado(v, 'propio'); check('también vale primero la tarjeta', 'tu ticket' in txt(v, '#oT')); lector_es(v, qr('A-3', '2.00')); estado(v, 'hecho'); check('ticket pequeño: queda apuntado', txt(v, '#h2') == 'Apuntado' and 'Te faltan 3,00 €' in txt(v, '#h3'), txt(v, '#h3'))
    lector(v, qr('A-2', '25.00')); lector(v, CARMEN); v.wait_for_function("document.querySelector('#h2').textContent==='Ya está sumado'"); check('el mismo ticket no suma dos veces', saldo(CARMEN) == 10 and compras(CARMEN) == n + 2)
    lector(v, T[1]); lector(v, qr('A-2', '25.00')); v.wait_for_function("document.querySelector('#h3').textContent.startsWith('Youssef')"); check('ni con la tarjeta de otra persona', txt(v, '#h2') == 'Ya está sumado')
    for nombre, codigo, aviso in [('ticket de otro negocio', qr('A-4', '30.00').replace('B00000000', 'B11111111'), 'no es del Kebab'), ('QR que no es de Hacienda', qr('A-4', '30.00').replace('agenciatributaria', 'otra'), 'no es de un ticket'), ('ticket de hace 5 días', qr('A-5', '30.00', 5), 'otro día'),
                                  ('ticket de devolución', qr('A-6', '-30.00'), 'devolución'), ('ticket de 900 €', qr('A-7', '900.00'), 'muy grande'), ('código de un producto', 'HOLAMUNDO1', 'no es de un ticket'), ('código de un premio', 'ABC2K7', 'Supermercado Suhail')]:
        lector(v, codigo); v.wait_for_timeout(150); check(nombre + ': no lo acepta', aviso in txt(v, '#oN') and 'Suma tus puntos' in txt(v, '#oT'), txt(v, '#propio'))
    for nombre, codigo, aviso in [('tarjeta sin activar: al mostrador', T[5], 'aún no está activada'), ('tarjeta bloqueada', T[9], 'bloqueada'), ('tarjeta que no existe', '8410000000000', 'no es de un ticket')]:
        lector(v, qr('A-8', '30.00')); lector(v, codigo); v.wait_for_function('a=>document.querySelector("#oN").textContent.includes(a)', arg=aviso); check(nombre, 'tu tarjeta' in txt(v, '#oT'))
    v.keyboard.type('55', delay=100); v.keyboard.press('Enter'); check('no se puede escribir un total a mano', v.evaluate('document.body.dataset.est') == 'propio' and v.is_hidden('#teclas') and v.is_hidden('#bNum'))
    v.route('**/rpc/caja_compra', corta); n = compras(CARMEN); p0 = saldo(CARMEN); lector(v, CARMEN); v.wait_for_function('document.querySelector("#oN").textContent.includes("No hay internet")'); v.unroute('**/rpc/caja_compra'); lector(v, CARMEN); estado(v, 'hecho')
    check('se corta internet y repite: suma una sola vez', compras(CARMEN) == n + 1 and saldo(CARMEN) == p0 + 3 and txt(v, '#h2') == '+3 puntos', (compras(CARMEN) - n, saldo(CARMEN) - p0, txt(v, '#h2')))
    v.clock.install(); v.reload(); estado(v, 'propio'); check('al recargar sigue lista', 'Suma tus puntos' in txt(v, '#oT')); lector(v, qr('A-9', '10.00')); v.clock.run_for(46000); check('si el cliente se va a medias, se limpia sola', 'Suma tus puntos' in txt(v, '#oT')); v.context.close()
    for w, h in [(1280, 640), (800, 1120), (962, 450), (601, 810), (390, 664)]:
        v = pagina(w, h); v.add_init_script("localStorage['clubSuhail.nifKebab']='B00000000'"); entra(v, donde='/kebab.html?cliente'); estado(v, 'propio'); r = v.evaluate("()=>({ancho:document.documentElement.scrollWidth<=innerWidth,fin:Math.round(document.querySelector('#oPie').getBoundingClientRect().bottom),alto:innerHeight})"); check(f'{w}×{h}: el cliente lo ve todo', r['ancho'] and r['fin'] <= r['alto'], r); v.context.close()

    print('Reglas en Gestión')
    c.execute("insert into auth.users values (%s,'encargado@suhail.es')", (ENC,)); c.execute("insert into staff(user_id,nombre,rol) values (%s,'Encargado','admin')", (ENC,))
    v = pagina(1200, 900); v.goto(B + '/admin.html'); v.fill('#lEmail', 'encargado@suhail.es'); v.fill('#lPass', 'clave1234'); v.click('#bLogin'); v.click('#tabs [data-t=reglas]'); v.wait_for_selector('[data-neg=kebab]')
    check('empieza por las del súper', 'Supermercado' in txt(v, '#body h3 >> nth=0') and v.input_value('#r1') == '10'); v.click('[data-neg=kebab]'); v.wait_for_function("document.querySelector('#body h3').textContent.includes('Kebab')"); foto(v, 'gestion-reglas')
    v.fill('#r1', '5'); v.select_option('[data-d="2"]', '2'); v.click('#ok'); v.wait_for_function("(document.querySelector('#toast')||{}).textContent==='Reglas guardadas'")
    check('cambiar las del Kebab no toca las del súper', uno("select centimos_por_tramo,multiplicador_dias from reglas where negocio='kebab'") == (500, {'2': 2}) and uno("select centimos_por_tramo,multiplicador_dias from reglas where negocio='supermercado'") == (1000, {})); v.context.close()
    c.execute("update reglas set multiplicador_dias='{}' where negocio='kebab'"); c.execute("update clientes set resto_cent=0 where nombre='Carmen'")
    v = pagina(); entra(v, 'encargado@suhail.es'); estado(v, 'espera'); check('el encargado sale como «Encargado»', txt(v, '#who') == 'Encargado'); lector(v, '0000000000050'); estado(v, 'cliente'); teclas(v, '20'); check('el cambio llega a la caja del Kebab (20 € = 4 puntos)', txt(v, '#bOk') == 'Sumar 4 puntos', txt(v, '#bOk')); v.context.close()

    print('Conexión segura')
    WEB = pathlib.Path(__file__).parent / '../web'
    def publicada(r):
        u = urllib.parse.urlparse(r.request.url); f = WEB / u.path.lstrip('/')
        r.fulfill(path=str(f)) if u.hostname == 'clubsuhail.com' and f.is_file() else r.abort()
    v = pagina(390, 664); v.context.route('**/*', publicada); v.goto('http://clubsuhail.com/kebab.html'); v.wait_for_url('https://clubsuhail.com/kebab.html'); v.wait_for_selector('#vLogin:not([hidden])'); check('siempre se abre con conexión segura', True); v.context.close()

    print('Cámara')
    if not shutil.which('ffmpeg'): print('  --   sin ffmpeg: no se prueba la cámara')
    else:
        tmp = tempfile.mkdtemp(); g = pagina(1280, 720); g.goto(B + '/kebab.html')
        for cod, quien, tipo in [(T[1], 'Youssef', 'EAN-13'), ('0000000000050', 'Carmen', 'Code 128')]:
            barras = f"<svg viewBox='0 0 113 50' width='520' height='200' shape-rendering='crispEdges'>" + ''.join(f"<rect x='{9 + i}' width='1' height='50'/>" for i, b in enumerate(ean(cod)) if b == '1') + '</svg>' if tipo == 'EAN-13' else g.evaluate('c=>codigoBarrasSVG(c)', cod).replace('<svg ', "<svg width='620' ")
            for n, (giro, borroso) in enumerate([(4, .8), (1, .5), (-3, .7), (-6, 1.1)]):       # en la mano se mueve, se tuerce y se desenfoca
                g.set_content(f"<body style='margin:0;background:#8a8378;height:720px;display:grid;place-items:center'><div style='background:#fff;padding:26px;border-radius:14px;transform:rotate({giro}deg) skewY(2deg);filter:blur({borroso}px) brightness(.8)'>{barras}</div>")
                g.screenshot(path=f'{tmp}/{cod}-{n}.png')
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', '4', '-stream_loop', '3', '-i', f'{tmp}/{cod}-%d.png', '-r', '12', '-pix_fmt', 'yuvj420p', '-q:v', '3', f'{tmp}/{cod}.mjpeg'], check=True)
            nb = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={tmp}/{cod}.mjpeg'])
            v = pagina(390, 664, nb, permissions=['camera']); entra(v); estado(v, 'espera'); v.click('#bCam'); v.wait_for_function("document.querySelector('#camT').textContent.includes('marco')", timeout=15000)
            try: v.wait_for_function('e=>document.body.dataset.est===e', arg='cliente', timeout=15000); check(f'la cámara lee la tarjeta ({tipo})', quien in txt(v, '#card') and v.evaluate('!document.querySelector("#camV").srcObject'), txt(v, '#card'))
            except Exception: foto(v, 'camara-mal'); check(f'la cámara lee la tarjeta ({tipo})', False, txt(v, '#cam'))
            nb.close()
        if segno:                                                                      # el cliente acerca el ticket y luego la tarjeta a la cámara de la tablet
            c.execute("update clientes set puntos=8,resto_cent=0 where nombre='Carmen'"); segno.make(qr('CAM-1', '20.00'), error='m').save(f'{tmp}/qr.svg', scale=6)
            for n, dentro in enumerate([(pathlib.Path(tmp) / 'qr.svg').read_text().split('?>')[-1], g.evaluate('c=>codigoBarrasSVG(c)', '0000000000050').replace('<svg ', "<svg width='620' ")]):
                g.set_content(f"<body style='margin:0;background:#8a8378;height:720px;display:grid;place-items:center'><div style='background:#fff;padding:26px;border-radius:14px;transform:rotate({5 - 8 * n}deg);filter:blur(.7px) brightness(.8)'>{dentro}</div>"); g.screenshot(path=f'{tmp}/propio-{n}.png')
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', '1/3', '-stream_loop', '4', '-i', f'{tmp}/propio-%d.png', '-r', '10', '-pix_fmt', 'yuvj420p', '-q:v', '3', f'{tmp}/propio.mjpeg'], check=True)
            nb = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={tmp}/propio.mjpeg'])
            v = pagina(1024, 640, nb, permissions=['camera']); v.add_init_script("localStorage['clubSuhail.nifKebab']='B00000000'"); entra(v, donde='/kebab.html?cliente'); estado(v, 'propio'); v.wait_for_selector('#ojo:not([hidden])', timeout=15000); foto(v, 'cliente-camara')
            try: v.wait_for_function("document.body.dataset.est==='hecho'", timeout=20000); a = txt(v, '#h2'); foto(v, 'cliente-camara-hecho'); v.wait_for_timeout(9000); check('modo cliente con la cámara: ticket, tarjeta y puntos sin tocar nada', a in ('+2 puntos', '+4 puntos') and uno("select count(*) from movimientos where ticket like '%%CAM-1' and tipo='compra'") == 1, a)
            except Exception: foto(v, 'cliente-camara-mal'); check('modo cliente con la cámara: ticket, tarjeta y puntos sin tocar nada', False, txt(v, '#propio'))
            nb.close()
        else: print('  --   sin segno (pip install segno): no se prueba el QR con la cámara')
        v = pagina(390, 664); entra(v); estado(v, 'espera'); v.click('#bCam'); v.wait_for_function("document.querySelector('#eN').textContent"); check('sin cámara o sin permiso: lo dice', 'cámara' in txt(v, '#eN'), txt(v, '#eN'))

    check('ningún error en la página', not errs, errs); br.close()
print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
