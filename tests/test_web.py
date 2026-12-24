"""Prueba de punta a punta: gestión, caja y app del cliente en un navegador real contra el servidor de pruebas.
Necesita: base 'club' recién creada y tests/mock_supabase.py arrancado en :8787."""
import asyncio, uuid, psycopg2, sys
from playwright.async_api import async_playwright
B = 'http://127.0.0.1:8787'
su = psycopg2.connect("host=/tmp port=5499 user=postgres dbname=club"); su.autocommit = True; c = su.cursor()
A, K = str(uuid.uuid4()), str(uuid.uuid4())
c.execute("insert into auth.users values (%s,'encargado@suhail.es'),(%s,'hakim@suhail.es')", (A, K))
c.execute("insert into staff(user_id,nombre,rol) values (%s,'Encargado','admin'),(%s,'Hakim','cajero')", (A, K))
ok = fails = 0
def check(n, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        errs = []
        async def page(w=1200, h=900):
            pg = await (await br.new_context(viewport={'width': w, 'height': h})).new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('dialog', lambda d: errs.append('dialog ' + d.message))
            return pg
        # ---------- CAJA (cajero) ----------
        print('Caja')
        cj = await page()
        await cj.goto(B + '/caja.html'); await cj.fill('#lEmail', 'hakim@suhail.es'); await cj.fill('#lPass', 'clave1234'); await cj.click('#bLogin')
        await cj.wait_for_selector('#vCaja:not([hidden])'); check('cajero entra en la caja', 'cajero' in await cj.inner_text('#who'))
        await cj.fill('#code', '0000000000050'); await cj.press('#code', 'Enter'); await cj.wait_for_selector('#bAlta')
        check('tarjeta nueva detectada', 'Tarjeta nueva' in await cj.inner_text('#cli'))
        await cj.click('#bAlta'); await cj.fill('#aN', 'Fátima'); await cj.fill('#aA', 'El Amrani'); await cj.fill('#aT', '600114521')
        await cj.click('#aOk'); check('sin consentimiento no deja', 'permiso' in await cj.inner_text('#aE'))
        await cj.check('#aC'); await cj.check('#aO'); await cj.click('#aOk'); await cj.wait_for_function("document.querySelector('#cli').textContent.includes('Fátima')")
        check('socio creado y seleccionado', 'Fátima' in await cj.inner_text('#cli'))
        await cj.fill('#amt', '40'); await cj.fill('#tk', 'T-0001'); await cj.click('#bCobrar'); await cj.wait_for_function("document.querySelector('#ticket').textContent.includes('puntos')")
        t = await cj.inner_text('#ticket'); check('ticket: 40 € → 8 puntos', '¡Has conseguido 8 puntos!' in t and 'equivale a 0,80 €' in t, t)
        await cj.fill('#code', '0000000000050'); await cj.press('#code', 'Enter'); await cj.wait_for_function("document.querySelector('#cli').textContent.includes('Fátima')")
        await cj.fill('#amt', '40'); await cj.fill('#tk', 'T-0001'); await cj.click('#bCobrar'); await cj.wait_for_timeout(500)
        check('repetir el mismo ticket no suma', 'ya estaba registrado' in await cj.inner_text('#toast'))
        # ---------- GESTIÓN (encargado) ----------
        print('Gestión')
        ad = await page()
        await ad.goto(B + '/admin.html'); await ad.fill('#lEmail', 'hakim@suhail.es'); await ad.fill('#lPass', 'clave1234'); await ad.click('#bLogin')
        await ad.wait_for_timeout(600); check('un cajero NO entra en la gestión', 'Solo el administrador' in await ad.inner_text('#lErr'))
        await ad.fill('#lEmail', 'encargado@suhail.es'); await ad.fill('#lPass', 'clave1234'); await ad.click('#bLogin')
        await ad.wait_for_selector('.stat'); check('resumen con 1 socio', '1' in await ad.inner_text('.stats .stat:first-child'))
        for t in ['clientes', 'tarjetas', 'reglas', 'premios', 'ofertas', 'negocios', 'mensajes', 'personal', 'historial']:
            await ad.click(f'#tabs [data-t={t}]'); await ad.wait_for_timeout(350)
            check(f'pestaña {t} carga', 'err' not in (await ad.inner_html('#body'))[:40], await ad.inner_text('#body'))
        await ad.click('#tabs [data-t=clientes]'); await ad.wait_for_selector('[data-aj]')
        await ad.click('[data-aj]'); await ad.fill('.sheet #p', '100'); await ad.fill('.sheet #m', 'Regalo apertura'); await ad.click('.sheet #ok'); await ad.wait_for_timeout(500)
        check('ajuste de puntos +100', '108' in await ad.inner_text('#tab'))
        await ad.click('#tabs [data-t=ofertas]'); await ad.wait_for_selector('#nuevo'); await ad.click('#nuevo')
        await ad.fill('.sheet #ti', 'Aceite de oliva 5 L'); await ad.fill('.sheet #pn', '24,99 €'); await ad.fill('.sheet #pa', '29,99 €'); await ad.check('.sheet #ds')
        await ad.set_input_files('.sheet #f', '/home/claude/club-suhail/web/img/tacos.jpg'); await ad.wait_for_timeout(500)
        await ad.click('.sheet #ok'); await ad.wait_for_timeout(600)
        check('oferta destacada nueva con foto', 'Aceite de oliva 5 L' in await ad.inner_text('#body') and (await ad.inner_text('#body')).count('DESTACADA') == 1)
        await ad.click('#tabs [data-t=reglas]'); await ad.wait_for_selector('#r1'); await ad.select_option('[data-d="5"]', '2'); await ad.click('#ok'); await ad.wait_for_timeout(400)
        check('reglas guardadas (viernes x2)', 'guardadas' in await ad.inner_text('#toast'))
        await ad.click('#tabs [data-t=mensajes]'); await ad.wait_for_selector('#ti'); await ad.fill('#ti', 'Viernes de cuscús'); await ad.fill('#tx', 'Este viernes, cuscús recién hecho.'); await ad.click('#ok'); await ad.wait_for_timeout(400)
        await ad.click('#tabs [data-t=personal]'); await ad.wait_for_selector('#n'); await ad.fill('#n', 'Bilal'); await ad.fill('#e', 'bilal@suhail.es'); await ad.fill('#p', 'clave1234'); await ad.click('#ok'); await ad.wait_for_timeout(500)
        check('nuevo cajero creado', 'Bilal' in await ad.inner_text('#body'))
        await ad.click('#tabs [data-t=tarjetas]'); await ad.wait_for_selector('#q'); await ad.fill('#q', '0000000000050'); await ad.click('#bq'); await ad.wait_for_timeout(400)
        check('busca la tarjeta del cliente', 'Fátima' in await ad.inner_text('#tt'))
        # ---------- APP DEL CLIENTE (móvil) ----------
        print('App del cliente')
        ap = await page(390, 844)
        await ap.goto(B + '/index.html#super'); await ap.wait_for_selector('#vLogin:not([hidden])'); await ap.screenshot(path='/tmp/app_login.png')
        await ap.fill('#lTel', '600 11 45 21'); await ap.fill('#lUlt', '1234'); await ap.click('#bEntrar'); await ap.wait_for_timeout(500)
        check('teléfono con tarjeta equivocada rechazado', 'no coinciden' in await ap.inner_text('#toast'))
        await ap.fill('#lUlt', '0050'); await ap.click('#bEntrar'); await ap.wait_for_selector('#vApp:not([hidden])')
        check('¡Hola, Fátima!', 'Fátima' in await ap.inner_text('#hiName'))
        check('oferta destacada arriba', 'Aceite de oliva 5 L' in await ap.inner_text('#hero'))
        check('108 puntos', '108' in await ap.inner_text('#topPts'))
        check('novedad visible (aceptó ofertas)', 'cuscús' in await ap.inner_text('#novedades'))
        await ap.screenshot(path='/tmp/app_inicio.png')
        await ap.click('.nav [data-go=tarjeta]'); await ap.wait_for_timeout(200); await ap.screenshot(path='/tmp/app_tarjeta.png')
        await ap.click('.nav [data-go=premios]'); await ap.wait_for_timeout(200)
        btn = ap.locator('#rws button:not([disabled])').first; await btn.click(); await ap.click('.sheet #ok'); await ap.wait_for_selector('.code')
        code = (await ap.inner_text('.code')).strip(); check('canje con código de 6', len(code) == 6, code)
        await ap.click('.sheet .cta'); await ap.screenshot(path='/tmp/app_premios.png')
        await ap.click('.ptsbtn'); await ap.wait_for_timeout(300); check('premio pendiente en Mis puntos', code in await ap.inner_text('#pend'))
        await ap.click('.nav [data-go=negocios]'); await ap.wait_for_timeout(200); n = await ap.inner_text('#biz')
        check('negocios: súper y carnicería próximamente, y nada del Kebab (va en kebab.html)', 'PRÓXIMAMENTE' in n and 'Tacos franceses' not in n and 'Kebab' not in n)
        await ap.screenshot(path='/tmp/app_negocios.png', full_page=True)
        # ---------- entregar el premio en caja ----------
        await cj.fill('#code', code); await cj.press('#code', 'Enter'); await cj.wait_for_selector('#bEnt'); await cj.click('#bEnt'); await cj.wait_for_timeout(400)
        await cj.fill('#code', code); await cj.press('#code', 'Enter'); await cj.wait_for_timeout(400)
        check('premio no se entrega dos veces', 'YA se entregó' in await cj.inner_text('#cErr'))
        await cj.screenshot(path='/tmp/caja.png'); await ad.click('#tabs [data-t=resumen]'); await ad.wait_for_selector('.stat'); await ad.screenshot(path='/tmp/admin.png', full_page=True)
        check('sin errores de JavaScript', not errs, errs)
        await br.close()
asyncio.run(main())
print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
