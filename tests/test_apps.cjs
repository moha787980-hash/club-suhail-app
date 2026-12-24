/* Prueba las dos apps, la caja y el panel de punta a punta, en un móvil y con la base local.
   Antes: sh tests/reset_db.sh y python3 tests/mock_supabase.py &   Uso: node tests/test_apps.cjs [carpeta para fotos] */
const { chromium, devices } = require('playwright'), { execFileSync } = require('child_process');
const U = 'http://localhost:8787/', FOTOS = process.argv[2]; let ok = 0, mal = 0;
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', 'club', '-Atc', q]).toString().trim();
const bien = (n, c, x) => { c ? ok++ : mal++; console.log(c ? '  OK  ' : '  FALLO', n, c ? '' : x ?? ''); };
(async () => {
  sql(`delete from staff; delete from auth.users where email is not null;
    insert into auth.users values ('00000000-0000-0000-0000-00000000000a','jefe@x.es'),('00000000-0000-0000-0000-00000000000c','caja@x.es');
    insert into staff values ('00000000-0000-0000-0000-00000000000a','Encargado','admin','supermercado',true,now()),('00000000-0000-0000-0000-00000000000c','Caja Kebab','cajero','kebab',true,now());
    update reglas set empieza=null,puntos_bienvenida=5 where negocio='kebab';
    insert into recompensas(negocio,nombre,puntos,stock,foto_url) values ('kebab','Patatas fritas',15,9,'img/patatas-corte.webp'),('kebab','Hamburguesa de pollo',40,9,'img/hamburguesa-corte.webp');
    insert into tarjetas(codigo,serie) values ('9630000000017','kebab') on conflict do nothing`);
  const b = await chromium.launch(), errores = [], t0 = Date.now();
  const movil = async (o) => { const c = await b.newContext({ ...devices['iPhone 13'], defaultBrowserType: undefined, locale: 'es-ES', ...o }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errores.push(e.message)); return p; };
  const foto = (p, n) => FOTOS && p.screenshot({ path: `${FOTOS}/${n}.png` });
  const espera = async (p, sel, t = 9000) => { try { await p.waitForSelector(sel, { timeout: t }); return true; } catch (e) { return false; } };
  const alta = async (p, n, t, mas) => { await p.click('main [data-do=alta]'); await p.fill('[name=n]', n); await p.fill('[name=t]', t); await p.check('[name=d]'); if (mas) await mas(); await p.click('.hoja [type=submit]'); };

  console.log('Registro');
  const k = await movil(); await k.goto(U + 'kebab.html'); await k.waitForSelector('.lema');
  bien('sin cuenta se ve lo que se gana y las ofertas', (await k.innerText('.lema')) === 'Cada 10 €, 1 € para ti' && await k.locator('.of').count() > 0, await k.innerText('.lema'));
  await k.click('.qr-b'); bien('«Mi código» sin cuenta lleva a crearla', await espera(k, '.hoja [name=n]')); await k.click('.hoja .x');
  await k.click('main [data-do=alta]'); await k.fill('[name=n]', 'Ana'); await k.fill('[name=t]', '612 34 56 78'); await k.click('.hoja [type=submit]');
  bien('sin aceptar los datos no deja', /Marca/.test(await k.innerText('.er'))); await k.click('.hoja .x');
  await alta(k, 'Ana', '612 34 56 78'); bien('cuenta creada con regalo', await espera(k, '.fiesta') && /Te regalamos 5 puntos/.test(await k.innerText('.fiesta')));
  await k.click('.fiesta'); bien('inicio: saluda y dice lo que falta', /Hola, Ana/.test(await k.innerText('main')) && /Te faltan 10 puntos para Patatas fritas/.test(await k.innerText('main')));
  const s = await movil(); await s.goto(U + 'index.html'); await s.waitForSelector('.lema'); await alta(s, 'Ana', '612345678'); await s.waitForSelector('.fiesta'); await s.click('.fiesta');
  bien('el mismo teléfono en el Supermercado es otra cuenta', /Hola, Ana/.test(await s.innerText('main')) && (await s.innerText('.saldo .n b')) === '2');
  const pl = await movil(); await pl.goto(U + 'kebab.html'); await pl.waitForSelector('.lema'); await alta(pl, 'Eva', '622000000', () => pl.fill('[name=p]', '9 630000 000017')); await espera(pl, '.fiesta'); await pl.click('.fiesta'); await pl.click('.qr-b');
  bien('con la tarjeta de plástico, el código es el suyo', (await pl.innerText('.cod .num')) === '9 630000 000017'); await pl.context().close();

  console.log('Sumar puntos');
  const num = (p) => p.innerText('.cod .num').then((t) => t.replace(/\s/g, ''));
  await k.click('.qr-b'); const nk = await num(k); bien('código a pantalla completa, con QR y barras', /^963\d{10}$/.test(nk) && await k.locator('.cod svg').count() >= 3);
  const caben = await k.evaluate(() => { const c = document.querySelector('.cod'); return c.scrollHeight <= c.clientHeight + 1; }); bien('cabe entero sin bajar', caben); await foto(k, 'kebab-codigo');
  const cj = await (await b.newContext({ locale: 'es-ES' })).newPage(); cj.on('pageerror', (e) => errores.push(e.message));
  await cj.goto(U + 'caja.html'); await cj.fill('#lEmail', 'caja@x.es'); await cj.fill('#lPass', 'clave1234'); await cj.click('#bLogin'); await cj.waitForSelector('#code:visible');
  const pasa = async (c) => { await cj.fill('#code', c); await cj.press('#code', 'Enter'); };
  await pasa(nk); bien('la caja reconoce al cliente', await espera(cj, '.cli') && /Ana/.test(await cj.innerText('#cli')));
  await cj.fill('#amt', '12.50'); await cj.fill('#tk', 'K100'); await cj.click('#bCobrar'); await cj.waitForFunction(() => /conseguido/.test(document.querySelector('#ticket').textContent));
  bien('el cliente ve los puntos al momento, con animación', await espera(k, '.fiesta') && /\+12/.test(await k.innerText('.fiesta')) && /Patatas fritas/.test(await k.innerText('.fiesta')), await k.innerText('body')); await foto(k, 'kebab-suma');
  await k.click('.fiesta'); bien('y el saldo nuevo', (await k.innerText('.cod .sal')) === '17 puntos'); await k.click('.cod .x');
  await pasa(nk); await espera(cj, '#cli .cli'); await cj.fill('#amt', '12.50'); await cj.fill('#tk', 'K100'); await cj.click('#bCobrar'); await cj.waitForTimeout(500);
  bien('el mismo ticket no suma dos veces', /ya estaba registrado/.test(await cj.innerText('#toast')) && sql(`select puntos from clientes c join tarjetas t on t.cliente_id=c.id where codigo='${nk}'`) === '17');
  // internet se corta después de cobrar: la caja no se entera y se vuelve a pulsar
  await pasa(nk); await espera(cj, '#cli .cli'); await cj.fill('#amt', '1'); let corta = true;
  await cj.route('**/rpc/caja_compra', async (r) => { if (corta) { corta = false; await r.fetch(); return r.abort(); } return r.continue(); });
  await cj.click('#bCobrar'); await cj.waitForTimeout(400); await cj.click('#bCobrar'); await cj.waitForTimeout(500);
  bien('si se corta internet al cobrar y se repite, suma una vez', sql(`select puntos from clientes c join tarjetas t on t.cliente_id=c.id where codigo='${nk}'`) === '18');
  await pasa(await (async () => { await s.click('.qr-b'); const n = await num(s); await foto(s, 'super-codigo'); await s.click('.cod .x'); return n; })()); await cj.waitForTimeout(400);
  bien('la caja del Kebab no acepta la del Supermercado', /otra tienda/.test(await cj.innerText('#cErr')));

  console.log('Ofertas y premios');
  await k.reload(); await k.waitForSelector('.saldo'); await k.click('.nav [data-go=ofertas]'); await k.click('.of [data-cupon] >> nth=0'); await k.waitForSelector('.puesta');
  await pasa(nk); await espera(cj, '#cli .cli >> nth=1'); bien('oferta activada con un toque y la caja la ve', /Oferta activada/.test(await cj.innerText('#cli')));
  await cj.click('#cli .cli:nth-child(2) button'); await cj.waitForTimeout(400); await k.reload(); await k.waitForTimeout(700); bien('una vez usada, ya no se puede', /Ya la has usado/.test(await k.innerText('main')));
  await k.click('.nav [data-go=premios]'); bien('premios que no llegan, en gris y con lo que falta', await k.locator('.pr:disabled').count() === 1 && /Te faltan 22 puntos/.test(await k.innerText('.pr:disabled'))); await foto(k, 'kebab-premios');
  await k.click('.pr:not(:disabled)'); await k.click('.hoja [type=submit]'); await k.waitForSelector('.cod .let'); const c1 = await k.innerText('.cod .let');
  bien('código de premio con cuenta atrás', /^[A-HJ-NP-Z2-9]{6}$/.test(c1) && /^(10:00|9:5\d)$/.test(await k.innerText('.reloj')), c1); await foto(k, 'kebab-premio');
  bien('todavía no se han quitado puntos', sql(`select puntos from clientes c join tarjetas t on t.cliente_id=c.id where codigo='${nk}'`) === '18');
  await pasa(c1); await cj.click('#bEnt'); bien('al entregarlo, el cliente lo ve', await espera(k, '.fiesta') && /¡Tuyo!/.test(await k.innerText('.fiesta'))); await k.click('.fiesta');
  bien('se han quitado 15 puntos', (await k.innerText('.pts')) === '3 puntos', await k.innerText('.pts'));
  await pasa(c1); await cj.waitForTimeout(400); bien('no se entrega dos veces', /YA se entregó/.test(await cj.innerText('#cErr')));

  console.log('Devolución');
  await cj.fill('#dT', 'K100'); await cj.click('#bDev'); await cj.waitForSelector('.sheet .cta'); const dv = await cj.innerText('.sheet');
  bien('resta lo que tiene y apunta lo que falta', /3 puntos menos/.test(dv) && /faltaban 9/.test(dv), dv); await cj.click('.sheet .cta');
  await k.reload(); await k.waitForTimeout(700); await k.click('.nav [data-go=inicio]'); bien('el cliente lo ve explicado', /Debes 9 puntos/.test(await k.innerText('main')));
  await k.click('.nav [data-go=cuenta]'); const ct = await k.innerText('main'); bien('Mi cuenta: historial y premios usados', /Devolución de 12,50 €/.test(ct) && /Compra de 12,50 €/.test(ct) && /Premios usados/.test(ct), ct); await foto(k, 'kebab-cuenta');

  console.log('Sin internet');
  await k.evaluate(() => navigator.serviceWorker.ready); await k.waitForTimeout(500); await k.context().setOffline(true); await k.reload(); await k.waitForTimeout(600);
  bien('la app abre', /Sin internet/.test(await k.innerText('.aviso'))); await k.click('.qr-b'); bien('y el código se ve', (await num(k)) === nk); await foto(k, 'kebab-sin-internet'); await k.click('.cod .x');
  await k.click('.nav [data-go=inicio]'); await k.click('.foto.carta'); bien('la carta también', /Kebab Box/.test(await k.innerText('main')));
  await k.context().setOffline(false); await k.waitForTimeout(600); bien('al volver internet se quita el aviso', await k.isHidden('.aviso'));

  console.log('Sesión');
  const caduca = (p) => p.evaluate(() => { const c = 'clubSuhail.sesion.' + CFG.app, x = JSON.parse(localStorage.getItem(c)); x.expires_at = 1; localStorage.setItem(c, JSON.stringify(x)); });
  await caduca(k); await k.route('**/auth/v1/token*', (r) => r.fulfill({ status: 503, body: '{}' })); await k.reload(); await k.waitForTimeout(700); bien('un fallo del servidor no cierra la sesión', await k.evaluate(() => !!Api.ses));
  await k.unroute('**/auth/v1/token*'); await k.route('**/auth/v1/token*', (r) => r.fulfill({ status: 400, body: '{}' })); await k.click('.nav [data-go=inicio]'); await k.reload(); await k.waitForSelector('.lema'); bien('si ya no vale, pide entrar', !(await k.evaluate(() => !!Api.ses))); await k.unroute('**/auth/v1/token*');
  await cj.fill('#mT', '612345678'); await cj.click('#bMov'); await cj.waitForSelector('#mR .code'); const ce = await cj.innerText('#mR .code');
  await k.click('main [data-do=entrar]'); await k.fill('[name=t]', '612345678'); await k.fill('[name=u]', '0000'); await k.click('.hoja [type=submit]'); await k.waitForTimeout(400); bien('con números equivocados no entra', /no coinciden/.test(await k.innerText('.er')));
  await k.fill('[name=u]', ce); await k.click('.hoja [type=submit]'); bien('móvil nuevo: entra con el código de la caja', await espera(k, '.saldo'));

  console.log('Panel del jefe');
  const j = await (await b.newContext({ locale: 'es-ES', viewport: { width: 1280, height: 900 } })).newPage(); j.on('pageerror', (e) => errores.push(e.message)); j.on('dialog', (d) => d.accept());
  await j.goto(U + 'admin.html'); await j.fill('#lEmail', 'jefe@x.es'); await j.fill('#lPass', 'clave1234'); await j.click('#bLogin'); await j.waitForSelector('#tienda button');
  await j.click('#tienda [data-n=kebab]'); await j.waitForTimeout(500);
  for (const t of await j.locator('#tabs [data-t]').evaluateAll((x) => x.map((y) => y.dataset.t))) { await j.click(`#tabs [data-t=${t}]`); await j.waitForTimeout(300); bien('pestaña ' + t, !await j.locator('#body > .err').count(), await j.innerText('#body')); }
  await j.click('#tabs [data-t=resumen]'); await j.waitForTimeout(300); const rs = await j.innerText('#body'); bien('clientes nuevos, los que vuelven y premios más pedidos', /CLIENTES NUEVOS/i.test(rs) && /VUELVEN/i.test(rs) && /Patatas fritas/.test(rs)); if (FOTOS) await foto(j, 'panel');
  await j.click('#tabs [data-t=clientes]'); await j.waitForSelector('[data-aj]'); await j.fill('#q', 'ana'); await j.waitForTimeout(600); bien('buscar: solo los de esta tienda', await j.locator('[data-aj]').count() === 1);
  await j.click('[data-aj]'); await j.fill('.sheet #p', '20'); await j.fill('.sheet #m', 'Error en caja'); await j.click('.sheet #ok'); await j.waitForTimeout(400); await j.click('[data-mv]'); await j.waitForTimeout(400);
  bien('corregir puntos queda con el nombre de quien lo hizo', /Error en caja\s+Encargado/.test(await j.innerText('.sheet')), await j.innerText('.sheet')); await j.mouse.click(5, 5);
  await j.click('#tabs [data-t=reglas]'); await j.waitForSelector('#r1'); const hoy = sql('select hoy()'); await j.fill('#fd', hoy); await j.click('#fdA'); await j.fill('#r10', '25'); await j.click('#ok'); await j.waitForTimeout(400);
  bien('reglas del Kebab guardadas, las del Supermercado igual', sql("select puntos_cumple||':'||(fechas_dobles->>hoy()::text) from reglas where negocio='kebab'") === '25:2' && sql("select puntos_cumple||centimos_por_tramo::text from reglas where negocio='supermercado'") === '0500');
  await k.reload(); await k.waitForTimeout(700); bien('la app dice que hoy es doble', /Hoy, puntos dobles/.test(await k.innerText('main')));
  await j.click('#tabs [data-t=premios]'); await j.click('#nuevo'); await j.fill('.sheet #n', 'Batido'); await j.fill('.sheet #p', '30'); await j.click('.sheet #ok'); await j.waitForTimeout(400); bien('premio nuevo en su tienda', sql("select negocio from recompensas where nombre='Batido'") === 'kebab');
  await j.click('#tabs [data-t=ofertas]'); await j.click('#nuevo'); await j.fill('.sheet #ti', 'Oferta de prueba'); await j.fill('.sheet #co', 'Una por persona'); await j.click('.sheet #ok'); await j.waitForTimeout(400); bien('oferta nueva con condiciones', sql("select negocio||condiciones from ofertas where titulo='Oferta de prueba'") === 'kebabUna por persona');

  console.log('Borrar la cuenta');
  await s.click('.nav [data-go=cuenta]'); await s.click('[data-do=datos]'); await s.click('[data-do=borrar]'); await s.click('.hoja [type=submit]'); await s.waitForSelector('.lema'); bien('borrada, y la del Kebab sigue', sql("select string_agg(negocio,',') from clientes where telefono='612345678'") === 'kebab');

  console.log('Rapidez (4G normal: 9 Mb/s, 150 ms de espera, móvil 4 veces más lento)');
  for (const f of ['index.html', 'kebab.html']) for (const v of ['primera vez', 'siguientes']) {
    const p = globalThis.pr && v !== 'primera vez' ? globalThis.pr : (globalThis.pr = await movil());
    const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 9e6 / 8, uploadThroughput: 4e6 / 8 }); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t = Date.now(); await p.goto(U + f, { waitUntil: 'commit' }); await p.waitForSelector('main section'); const ms = Date.now() - t; bien(`${f}, ${v}: ${ms} ms`, ms < 2000); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(1500);
  }
  bien('ningún error de la página', !errores.length, errores);
  await b.close(); console.log(`\n${ok} bien, ${mal} fallos en ${Math.round((Date.now() - t0) / 1000)} s`); process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
