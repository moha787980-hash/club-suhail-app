/* Recorrido entero en un navegador de verdad: las dos apps, la caja y la gestión, contra la base de pruebas.
   Uso:  sh tests/reset_db.sh && psql -h /tmp -p 5499 -U postgres -d club -q -f tests/demo.sql
         python3 tests/mock_supabase.py &        (deja el servidor en http://localhost:8787)
         node tests/test_apps.js                 (necesita Playwright)                                              */
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const W = 'http://localhost:8787/';
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', 'club', '-Atqc', q]).toString().trim();
const caja = (q) => sql(`begin;set local request.jwt.claim.role='service_role';select ${q};commit`);
let bien = 0, mal = 0; const errores = [];
const check = (n, ok, extra) => { if (ok) { bien++; console.log('  OK  ', n); } else { mal++; console.log('  FALLO', n, extra ?? ''); } };
const tel = () => '6' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
let nav, lector;

async function movil(op = {}) {
  const c = await nav.newContext({ viewport: { width: 390, height: 760 }, serviceWorkers: 'block', ...op }), p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errores.push(p.url() + ' ' + e.message)); return p;
}
const texto = (p, s = 'body') => p.innerText(s);
const ve = async (p, s) => { try { await p.waitForSelector(s, { timeout: 7000 }); return true; } catch (e) { return false; } };
const foto = async (p, s) => (await p.locator(s).screenshot()).toString('base64');
// Lee los códigos de una captura con el mismo lector que lleva la app
const leer = async (p, s, tipos) => lector.evaluate(async ([b, formats]) => {
  const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0);
  return (await ZXingWASM.readBarcodes(g.getImageData(0, 0, i.width, i.height), { formats, tryHarder: true })).map((x) => x.text);
}, [await foto(p, s), tipos]);

async function alta(p, pag, nombre, t) {
  await p.goto(W + pag + '#entrar'); await p.fill('#aN', nombre); await p.fill('#aT', t); await p.check('#aC'); await p.evaluate(() => Club.trae()); await p.click('text=Crear mi cuenta'); // aunque lleguen datos a mitad, no se borra lo escrito
  if (!await ve(p, 'text=Ya eres socio')) throw new Error('no se ha podido dar de alta: ' + await texto(p, '#aE'));
}
const tarjetaDe = (t, club) => sql(`select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='${t}' and c.club='${club}'`);
const entra = async (p, pag, correo) => { await p.goto(W + pag); await p.fill('#lEmail', correo); await p.fill('#lPass', 'clave1234'); await p.click('#bLogin'); };
const puntos = (cod) => +sql(`select puntos from clientes c join tarjetas t on t.cliente_id=c.id where t.codigo='${cod}'`);

// ---- 1. Un cliente y un cajero del Kebab, de principio a fin ----
async function kebab() {
  const p = await movil(), c = await movil({ viewport: { width: 1000, height: 900 } }), t = tel();
  await p.goto(W + 'kebab.html'); check('Kebab: sin cuenta se ve la carta y las ofertas', /Hazte socio gratis/.test(await texto(p)) && await p.locator('.nav button').count() === 5);
  await p.click('.nav [data-codigo]'); check('Kebab: sin cuenta, el botón del código lleva a darse de alta', await ve(p, '#fEntrar'));
  await p.fill('#aN', 'Ana'); await p.fill('#aT', t); await p.click('text=Crear mi cuenta'); check('Kebab: sin aceptar los datos no se crea', !!(await texto(p, '#aE')) && !tarjetaDe(t, 'kebab'));
  await alta(p, 'kebab.html', 'Ana', t); const cod = tarjetaDe(t, 'kebab');
  await p.click('text=Ver mi código'); await p.waitForSelector('#codigo .qr svg');
  check('Kebab: el QR se lee y lleva su número', (await leer(p, '#codigo .qr', ['QRCode'])).includes(cod), cod); check('Kebab: sin código de barras', await p.locator('#codigo .bar').count() === 0);
  // la caja del Kebab
  await entra(c, 'caja.html', 'bilal@x.es'); await c.waitForSelector('#vCaja:not([hidden])');
  check('Caja: el cajero del Kebab entra en el Kebab y no puede cambiar', await c.locator('#sNeg').isHidden() && /kebab/.test(await c.getAttribute('#logo', 'src')));
  await c.fill('#code', cod); await c.click('#bBuscar'); await ve(c, 'text=Ana'); await c.fill('#amt', '34,00');
  // se corta internet justo al cobrar: el servidor lo apunta, la caja no se entera y repite
  await c.route('**/rpc/caja_compra', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
  await c.click('#bCobrar'); await ve(c, '#toast.mal'); await c.waitForSelector('#bCobrar:not([disabled])'); await c.click('#bCobrar'); await ve(c, 'text=ya estaba apuntado');
  check('Caja: si falla internet y repite, el ticket no suma dos veces', puntos(cod) === 34, puntos(cod));
  check('Kebab: el cliente ve los puntos al momento, con el código abierto', await ve(p, '#fiesta') && /\+34/.test(await texto(p, '#fiesta')), await texto(p));
  await p.waitForSelector('#fiesta', { state: 'detached' }); await p.click('[data-cierra]');
  await p.click('.nav [data-ve=premios]'); const pr = await texto(p, '#pantalla');
  check('Kebab: premios por niveles, lo que falta en gris', /Te faltan 16 puntos/.test(pr) && await p.locator('.pr.no').count() >= 2 && await p.locator('.pr:has-text("Patatas") .boton').count() === 1, pr);
  await p.click('.pr:has-text("Patatas") .boton'); await p.waitForSelector('#reloj'); const k = (await texto(p, '#codigo .num')).trim();
  check('Kebab: el premio da un código de 6 con cuenta atrás', /^[A-HJ-NP-Z2-9]{6}$/.test(k) && /Caduca en (10|9):/.test(await texto(p, '#reloj')), k); check('Kebab: el QR del premio se lee', (await leer(p, '#codigo .qr', ['QRCode'])).includes(k));
  check('Kebab: pedir el premio aún no quita puntos', puntos(cod) === 34);
  await c.fill('#code', k); await c.click('#bBuscar'); await c.click('#bEnt'); await ve(c, 'text=Premio entregado'); check('Caja: entregar el premio resta los puntos', puntos(cod) === 14, puntos(cod));
  // sin respuesta y sin saber si se apuntó: la compra queda a la vista y no se pierde aunque se recargue o se pase otra vez la tarjeta
  const pasa = async (imp) => { await c.fill('#code', cod); await c.click('#bBuscar'); await c.waitForSelector('#bCobrar:not([disabled])'); await c.fill('#amt', imp); };
  await pasa('12,5,0'); await c.click('#bCobrar'); check('Caja: un importe mal escrito no se cobra', await ve(c, 'text=Escribe bien el total'));
  await c.route('**/rpc/caja_compra', (r) => r.abort(), { times: 1 }); await c.fill('#amt', '1.250,50'); await c.click('#bCobrar'); check('Caja: con un total muy alto pregunta antes', await ve(c, 'text=¿Está bien el total?') && /1250,50|1\.250,50/.test(await texto(c, '#mod'))); await c.click('#mod #ok');
  check('Caja: «1.250,50» son mil doscientos cincuenta', await ve(c, '#pend') && /1250,50/.test(await texto(c, '#pend')), await texto(c, '#pend')); await c.click('#pQ'); await c.click('#mod #ok');
  await c.route('**/rpc/caja_compra', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 }); await pasa('0,50'); await c.click('#bCobrar'); await ve(c, '#pend'); await c.reload(); await c.waitForSelector('#vCaja:not([hidden])');
  await pasa('0,50'); await c.waitForSelector('#pend:not([hidden])'); await c.click('#pR'); await ve(c, 'text=ya estaba apuntado');
  check('Caja: se cortó, se recargó y se repite: apuntada una vez', sql(`select count(*) from movimientos m join tarjetas t on t.cliente_id=m.cliente_id where t.codigo='${cod}' and m.importe_cent=50`) === '1' && await c.locator('#pend').isHidden());
  await pasa('20'); await c.selectOption('#usar', '10'); await c.click('#bCobrar'); check('Caja: para gastar puntos hay que preguntar el nombre', await ve(c, 'text=Pregunta el nombre') && /Ana/.test(await texto(c, '#mod'))); await c.click('#no'); check('Caja: si no coincide, no se gastan', puntos(cod) === 14, puntos(cod));
  check('Kebab: el móvil avisa de que está entregado', await ve(p, 'text=¡Que lo disfrutes!'));
  await c.fill('#code', k); await c.click('#bBuscar'); check('Caja: el mismo código no vale dos veces', await ve(c, 'text=No vale dos veces'));
  // la carta de papel: dos caras, se le da la vuelta y cada apartado se abre en grande
  await p.goto(W + 'kebab.html#carta'); await p.waitForSelector('.h0 [data-apartado]'); await p.waitForFunction(() => [...document.querySelectorAll('.hoja img')].every((i) => i.naturalWidth));
  await p.click('.h0 [aria-label="Ver Packs Suhail"]'); check('Carta: por delante, se toca un apartado y sale en grande', /Pack Mix[\s\S]*19,99/.test(await texto(p, '#mod'))); await p.click('#mod .cta');
  await p.click('[role=tab][data-cara="1"]'); await p.waitForTimeout(650); await p.click('.h1 [aria-label="Ver Especialidad marroquí"]');
  check('Carta: por detrás también, con sus fotos', /Harira[\s\S]*3 €/.test(await texto(p, '#mod')) && await p.locator('#mod img.pl').count() === 4); await p.click('#mod .cta');
  check('Carta: la dirección abre el mapa y Glovo abre Glovo', /maps/.test(await p.getAttribute('.h1 [aria-label="Cómo llegar"]', 'href')) && /glovoapp/.test(await p.getAttribute('.h1 [aria-label="Pedir por Glovo"]', 'href')));
  await p.evaluate(() => { const e = document.querySelector('#papel'), t = (n, x) => e.dispatchEvent(Object.assign(new Event(n, { bubbles: true }), { touches: n === 'touchend' ? [] : [{ clientX: x, clientY: 9 }], changedTouches: [{ clientX: x, clientY: 9 }] })); t('touchstart', 80); t('touchend', 260); });
  check('Carta: con el dedo se le da la vuelta', await p.getAttribute('#papel', 'data-cara') === '0');
  await p.goto(W + 'kebab.html#ofertas'); await p.click('text=Activar'); await ve(p, 'text=Cupón activado');
  await c.fill('#code', cod); await c.click('#bBuscar'); check('Caja: al pasar la tarjeta sale su cupón', await ve(c, '.listo')); await c.click('[data-listo]'); await ve(c, 'text=Cupón usado');
  check('Kebab: el cupón usado no se puede activar otra vez', await ve(p, '.of button[disabled]:has-text("Usado")') || (await p.reload(), await ve(p, '.of button[disabled]:has-text("Usado")')));
  await c.fill('#code', cod); await c.click('#bBuscar'); await c.click('#bApp'); await c.waitForSelector('#cApp'); const cap = await texto(c, '#cApp'); await c.click('#mod .cta'); const o = await movil(); await o.goto(W + 'kebab.html#entrar'); await o.click('[data-alta=ya]'); await o.fill('#aT', t); await o.fill('#aU', cap.trim()); await o.click('#fEntrar .cta:has-text("Entrar")');
  check('Caja: con el código que da se entra en otro móvil', /^\d{6}$/.test(cap.trim()) && await ve(o, 'text=Hola, Ana')); await o.close();
  await c.click('[data-dev][data-q="3400"]'); await c.fill('#dI', '10'); await c.click('#ok'); await ve(c, 'text=Devuelto'); check('Caja: devolver 10 € resta 10 puntos', puntos(cod) === 4, puntos(cod));
  await c.click('[data-dev][data-q="2400"]'); await c.click('#ok'); await c.waitForSelector('text=Devuelta'); check('Caja: devolver el resto no deja puntos negativos', puntos(cod) === 0, puntos(cod));
  await p.goto(W + 'kebab.html#cuenta'); await p.reload(); check('Kebab: la devolución sale en su historial', await ve(p, 'text=Devolución')); const cta = await texto(p); check('Kebab: sin botón de llamar (se pide solo por Glovo)', !/Llamar/.test(cta) && await p.locator('a[href^="tel:"]').count() === 0);
  await c.fill('#code', sql("select codigo from tarjetas where serie='supermercado' limit 1")); await c.click('#bBuscar'); check('Caja: una tarjeta del súper no vale en el Kebab', await ve(c, 'text=no reconocido en esta tienda'));
}

// ---- 2. Un cliente del súper y el encargado ----
async function supermercado() {
  const p = await movil(), t = tel();
  await p.goto(W); check('Entrada: deja elegir Supermercado o Kebab', await p.locator('.psup').isVisible() && await p.locator('.pkeb').isVisible());
  check('Cada app tiene su dirección y no pisa a la otra', new URL(p.url()).pathname === '/index.html' && await p.evaluate(async () => (await (await fetch('manifest.webmanifest')).json()).scope === './index.html' && (await (await fetch('kebab.webmanifest')).json()).scope === './kebab.html')); await p.click('.psup'); check('Súper: entra sin pedir nada', await ve(p, 'text=Hazte socio gratis')); await p.goto(W); check('Los carteles: clubsuhail.com/#super entra directo', await (async () => { const x = await movil(); await x.goto(W + '#super'); return await ve(x, 'text=Hazte socio gratis') && x.locator('#elige').isHidden(); })()); check('Súper: la próxima vez abre directamente', await p.locator('#elige').isHidden());
  await alta(p, '', 'Fátima', t); const cod = tarjetaDe(t, 'supermercado'); await p.click('text=Ver mi código'); await p.waitForSelector('#codigo .bar svg');
  check('Súper: se leen el QR y el código de barras', (await leer(p, '#codigo .qr > svg', ['QRCode'])).includes(cod) && (await leer(p, '#codigo .bar', ['Code128'])).includes(cod), cod);
  caja(`caja_compra('${cod}',13200,'T-${t}')`); check('Súper: los puntos llegan solos', await ve(p, '#fiesta')); await p.waitForSelector('#fiesta', { state: 'detached' });
  check('Súper: 132 € son 26 puntos, sin regalo de bienvenida', puntos(cod) === 26, puntos(cod)); await p.click('[data-cierra]');
  await p.goto(W + '#premios'); await p.click('.pr .vf >> nth=0'); check('Súper: el premio en grande dice lo que hace falta', await ve(p, '.sheet .req') && await p.locator('.sheet .req .si').count() === 2 && await p.locator('.sheet [data-pide]').isVisible()); await p.click('.sheet .cta.dos');
  { const n = await p.locator('.lista .pr').count(); await p.click('.filtros button >> nth=1'); const m = await p.locator('.lista .pr').count(); await p.click('.filtros button >> nth=0'); check('Súper: el filtro de premios deja solo los de esos puntos', m > 0 && m < n && await p.locator('.lista .pr').count() === n, [n, m]); }
  await p.click('.pr [data-pide] >> nth=0'); await p.waitForSelector('#reloj'); const k = (await texto(p, '#codigo .num')).trim();
  check('Súper: el código de barras del premio se lee (caja del súper)', (await leer(p, '#codigo .bar', ['Code128'])).includes(k), k);
  await p.click('text=No lo quiero'); await p.waitForSelector('#reloj', { state: 'detached' }); check('Súper: anular el premio no quita puntos', puntos(cod) === 26 && sql(`select estado from canjes where codigo='${k}'`) === 'anulado'); await p.click('[data-cierra]');
  // el mismo cliente en otro móvil, y otra persona que prueba con su teléfono
  const q = await movil(); await q.goto(W + '#entrar'); await q.click('[data-alta=ya]'); await q.fill('#aT', t); await q.fill('#aU', cod.slice(-4) === '0000' ? '1111' : '0000'); await q.click('#fEntrar .cta:has-text("Entrar")'); await q.waitForTimeout(500);
  check('Con el teléfono y otra tarjeta no se entra', !!(await texto(q, '#aE')) || !(await q.evaluate(() => Club.yo))); await q.fill('#aU', cod.slice(-4)); await q.click('#fEntrar .cta:has-text("Entrar")'); check('Con su tarjeta entra en otro móvil', await ve(q, 'text=Hola, Fátima'));
  // borrar la cuenta
  await q.goto(W + '#cuenta'); await q.click('[data-borrar]'); await q.click('.sheet .cta >> nth=0'); check('Borrar la cuenta quita sus datos', await ve(q, 'text=Cuenta borrada') && sql(`select count(*) from clientes where telefono='${t}'`) === '0');
}

// ---- 2b. Los productos del súper: las familias y, dentro, la foto de cada uno ----
async function productos() {
  const p = await movil(), k = await movil(), a = await movil();
  await p.goto(W + '#inicio'); check('Súper: en inicio salen las familias', await ve(p, '.tira .fa'));
  const F = await p.evaluate(() => FAMILIAS), fotos = [...new Set(F.flatMap((f) => f.productos.map((x) => x[0])))].concat(F.map((f) => 'f-' + f.id)).map((x) => x + '.webp').sort(), hay = fs.readdirSync(path.join(__dirname, '../web/img/productos')).sort();
  check('Productos: cada uno tiene su foto y no sobra ninguna', fotos.join() === hay.join(), [fotos.filter((x) => !hay.includes(x)), hay.filter((x) => !fotos.includes(x))]);
  const malas = await p.evaluate((l) => Promise.all(l.map(async (x) => { const i = new Image(); i.src = 'img/productos/' + x; try { await i.decode(); return Math.max(i.naturalWidth, i.naturalHeight) >= 400 ? '' : x; } catch (e) { return x; } })).then((r) => r.filter(Boolean)), fotos); check('Productos: todas las fotos se abren y son grandes', !malas.length, malas);
  check('Productos: todos con nombre y ninguno repetido en su familia', F.every((f) => f.nombre && f.corto && f.productos.length > 2 && f.productos.every((x) => x[1]) && new Set(f.productos.map((x) => x[0])).size === f.productos.length));
  await p.click('.nav [data-ve=productos]'); check('Productos: el menú lleva a todas las familias', await ve(p, '.fam') && await p.locator('.fam .fa img').count() === F.length && await p.getAttribute('.nav [data-ve=productos]', 'aria-current') === 'page');
  await p.evaluate(() => { scrollTo(0, 500); document.querySelector('.fam [data-ve=productos-conservas]').click(); }); const c = F.find((f) => f.id === 'conservas');
  check('Productos: dentro sale cada producto con su foto y su nombre', await ve(p, 'h1:has-text("Conservas")') && await p.locator('.pd img').count() === c.productos.length && await p.waitForFunction(() => document.querySelector('.pd img').naturalWidth > 0).then(() => true, () => false) && await p.evaluate(() => scrollY) === 0);
  check('Productos: sin precios, y la familia marcada se ve arriba', !/€/.test(await texto(p, '#pantalla')) && await p.evaluate(() => { const b = document.querySelector('.filtros [aria-pressed=true]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }));
  await p.evaluate(() => { document.querySelector('.pd').marca = 1; return Club.trae(true); }); check('Al llegar datos no se repinta lo que no ha cambiado', await p.evaluate(() => document.querySelector('.pd').marca === 1));
  await p.click('.sigue'); await p.click('.filtros [data-ve=productos-te]'); await ve(p, 'h1:has-text("Té")'); await p.goBack(); check('Productos: «atrás» vuelve a las familias, por donde iba', await ve(p, '.fam') && Math.abs(await p.evaluate(() => scrollY) - 500) < 3, await p.evaluate(() => [location.hash, scrollY]));
  await p.goto(W + '#productos-te'); await p.click('.pd >> nth=1'); const [, n, g] = F[0].productos[1], wa = decodeURIComponent(await p.getAttribute('.sheet a[href*="wa.me"]', 'href'));
  check('Productos: al tocarlo sale en grande y pregunta por WhatsApp con su nombre', (await texto(p, '.sheet')).includes(n) && wa.startsWith('https://wa.me/34624701719?text=') && wa.endsWith(`\n${n}, ${g}`), wa); await p.click('.sheet .cta.dos');
  const busca = async (q) => { await p.fill('#busca', q); return (await p.locator('#res .pd .nm').allInnerTexts()).join(' | '); };
  await p.goto(W + '#productos'); const cus = await busca('couscous'), te = await busca('TÉ'), aza = await busca('zzz'); check('Productos: el buscador encuentra lo que es, se escriba como se escriba', /Cuscús Dari/.test(cus) && /^Té /.test(te) && !/Tomate|Aceite/.test(te), [cus, te]);
  check('Productos: si no sale, se puede preguntar por WhatsApp', !aza && /zzz$/.test(await p.getAttribute('#res a[href*="wa.me"]', 'href')));
  await p.evaluate(() => document.querySelector('.nav [data-ve=premios]').click()); check('Con el teclado abierto también se cambia de pantalla', await ve(p, '.tengo')); await p.click('.nav [data-ve=productos]'); check('Productos: al volver, el buscador está vacío', await ve(p, '.fam') && await p.inputValue('#busca') === '');
  // el botón de volver de Android: de la familia a la lista, de la lista a inicio y de ahí se sale
  await a.addInitScript(() => { window.Capacitor = { Plugins: { App: { addListener: (e, f) => { window.atras = f; }, exitApp: () => { window.fuera = true; } } } }; }); await a.goto(W + '#productos-te'); await a.waitForSelector('.pd'); const pasos = []; for (let i = 0; i < 3; i++) { await a.evaluate(() => atras()); pasos.push(await a.evaluate(() => window.fuera ? 'fuera' : location.hash)); } check('Android: el botón de volver sale de la familia paso a paso', pasos.join() === '#productos,#inicio,fuera', pasos);
  await k.goto(W + 'kebab.html#productos'); await ve(k, 'text=Hazte socio gratis'); check('Kebab: no lleva los productos del súper', await k.locator('[data-ve^=productos]').count() === 0 && await k.evaluate(() => typeof FAMILIAS === 'undefined' && !performance.getEntriesByType('resource').some((x) => /productos/.test(x.name))));
}

// ---- 3. Gestión ----
// La respuesta se pierde justo después de crear la cuenta: no se queda atascado ni sale una segunda cuenta
async function corte(pag, neg, nombre) {
  const p = await movil(), t = tel(); let n = 0;
  await p.route('**/rpc/app_alta', async (r) => { if (n++) return r.continue(); await r.fetch(); await r.abort(); });
  await alta(p, pag, 'Corte', t).catch(() => {});
  check(`${nombre}: si se corta al hacerse socio, entra igual`, await ve(p, 'text=Ya eres socio'));
  { const z = await movil(); await z.goto(W + pag + '#inicio'); await z.waitForTimeout(600); await z.route('**/rpc/app_alta', (r) => r.fulfill({ status: 503, body: '{}' })); await z.route('**/rpc/app_yo', (r) => r.fulfill({ status: 503, body: '{}' })); await alta(z, pag, 'Error', tel()).catch(() => {}); await z.waitForTimeout(4500); check(`${nombre}: si el servidor falla en el alta, lo dice y no se borra`, /Ahora no funciona/.test(await texto(z, '#aE'))); }
  check(`${nombre}: y queda una sola cuenta`, sql(`select count(*) from clientes where telefono='${t}' and club='${neg}'`) === '1');
  const q = await movil(), t0 = Date.now(); await q.route('**/rest/v1/**', (r) => (Date.now() - t0 < 2500 ? r.fulfill({ status: 503, body: '{}' }) : r.continue())); await q.goto(W + pag + '#inicio');
  check(`${nombre}: si el servidor falla al abrir, lo dice y se arregla solo`, await ve(q, 'text=Sin internet') && await ve(q, 'text=Hazte socio gratis') && await q.waitForFunction(() => !/Sin internet/.test(document.body.innerText), null, { timeout: 9000 }).then(() => true).catch(() => false));
}
async function gestion() {
  const m = await movil(); await entra(m, 'admin.html', 'bilal@x.es'); check('Gestión: un cajero no entra', await ve(m, 'text=Solo el administrador'));
  const t = tel(), t2 = tel(), cli = await movil(), a = await movil({ viewport: { width: 1200, height: 900 } }); await alta(cli, '', 'Karim', t); const cod = tarjetaDe(t, 'supermercado');
  await entra(a, 'admin.html', 'encargado@x.es'); await a.waitForSelector('.stats');
  for (const n of ['kebab', 'supermercado']) { await a.click(`[data-neg=${n}]`); for (const x of ['resumen', 'clientes', 'tarjetas', 'reglas', 'premios', 'ofertas', 'negocios', 'mensajes', 'personal', 'historial']) { await a.click(`[data-t=${x}]`); await a.waitForFunction(() => !/Cargando/.test(document.querySelector('#body').innerText)); if (await a.locator('#body > .err').count()) check(`Gestión ${n}: ${x}`, false, await texto(a, '#body')); } check(`Gestión ${n}: abren las 10 partes`, true); }
  check('Gestión: resumen con nuevos, los que vuelven y premios', (await a.click('[data-t=resumen]'), await ve(a, 'text=Premios más pedidos')) && /Vuelven este mes/i.test(await texto(a)));
  await a.click('[data-t=clientes]'); await a.fill('#q', cod); await a.waitForFunction(() => document.querySelectorAll('#tab [data-aj]').length === 1); check('Gestión: busca por tarjeta', /Karim/.test(await texto(a, '#tab')));
  await a.click('[data-aj]'); await a.fill('#p', '40'); await a.click('#ok'); await ve(a, 'text=Pon un motivo'); check('Gestión: corregir puntos pide un motivo', puntos(cod) === 0); await a.fill('#m', 'Ticket sin pasar'); await a.click('#ok'); await a.waitForSelector('#mod.on', { state: 'hidden' });
  await a.click('[data-mv]'); check('Gestión: queda quién lo corrigió', await ve(a, '.sheet >> text=Encargado') && /Ticket sin pasar/.test(await texto(a, '.sheet')) && puntos(cod) === 40); await a.click('.sheet .ghost');
  await a.click('[data-neg=kebab]'); await a.waitForSelector('#q'); await a.fill('#q', 'Karim'); check('Gestión: los clientes del súper no salen en el Kebab', await ve(a, 'text=No hay nadie'));
  // premio, cupón y reglas nuevos sin tocar código
  // los premios de la semana: elegir, poner los puntos y hasta qué día
  // una foto de móvil, de varios megas, se encoge antes de subirla
  const grande = Buffer.from(await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d'); for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${i * 7 % 360} 70% 50%)`; g.fillRect(i * 37 % 4000, i * 91 % 3000, 90, 60); } return c.toDataURL('image/jpeg', .95).split(',')[1]; }), 'base64');
  await a.click('[data-neg=supermercado]'); await a.click('[data-t=premios]'); await a.click('#poner'); await a.setInputFiles('#f', { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: grande }); await a.click('text=Usar esta foto'); await a.waitForFunction(() => document.querySelector('#fU').value); const sube = await a.evaluate(async () => { const b = await (await fetch(document.querySelector('#fU').value)).blob(), i = await createImageBitmap(b); return [b.size, i.width]; });
  check('Gestión: la foto del móvil se encoge al subirla', grande.length > 1e6 && sube[0] < 3e5 && sube[1] === 800, [grande.length, sube]); await a.click('#mod .ghost');
  sql("update recompensas set activa=false where nombre like 'Polvorones%'"); await a.click('[data-neg=supermercado]'); await a.click('[data-t=premios]'); await a.click('#poner'); await a.selectOption('#q', { label: 'Polvorones Gamito surtidos' }); await a.fill('#eu', '2,95'); check('Gestión: el precio dice los puntos y cuánto hay que comprar', await a.inputValue('#p') === '30' && /150 € de compras/.test(await texto(a, '#ex')), await texto(a, '#ex'));
  await a.click('[data-dd="29"]'); await a.click('#ok'); await ve(a, 'text=Ya está en la app'); await a.waitForSelector('.ahora:has-text("Polvorones")'); await cli.goto(W + '#premios'); await cli.reload();
  check('Gestión: el premio elegido sale en la app con su fecha', await ve(cli, '.pr:has-text("Polvorones")') && /Hasta el/.test(await texto(cli, '.pr:has-text("Polvorones")'))); await a.click('.ahora:has-text("Polvorones") [data-q]'); await a.waitForSelector('.ahora:has-text("Polvorones")', { state: 'detached' });
  await a.click('[data-neg=supermercado]'); await a.click('[data-t=premios]'); await a.click('#nuevo'); await a.fill('#n', 'Miel de flores'); await a.fill('#p', '15'); await a.click('#ok'); await ve(a, 'text=Miel de flores'); await cli.goto(W + '#premios'); await cli.reload(); check('Gestión: el premio nuevo sale en la app', await ve(cli, 'text=Miel de flores'));
  await a.click('[data-t=ofertas]'); await a.click('#nuevoC'); await a.fill('#ti', 'Té de regalo'); await a.click('#ok'); check('Gestión: sin foto no se pone el cupón', await ve(a, 'text=Falta la foto')); await a.setInputFiles('#f', 'web/img/polvorones.webp'); await a.click('text=Usar esta foto'); await a.waitForFunction(() => document.querySelector('#fU').value); await a.fill('#co', 'Compra de 20 € o más'); check('Gestión: «Poner un cupón» ya viene marcado', await a.isChecked('#cu')); await a.click('#ok'); await ve(a, 'text=Té de regalo'); await cli.goto(W + '#ofertas'); await cli.reload();
  check('Sin haber comprado, el cupón espera a la primera compra', await cli.locator('.of:has-text("Té de regalo") button:has-text("Con tu primera compra")').first().isDisabled()); caja(`caja_compra('${cod}',100,'PRI-${t}')`); await cli.reload();
  await cli.click('.of:has-text("Té de regalo") [data-activa]'); check('Gestión: el cupón nuevo se activa en la app', await ve(cli, '.of:has-text("Té de regalo") .ok')); await cli.keyboard.press('Escape'); await cli.click('[data-oferta]:has-text("Té de regalo")'); check('Al tocar la foto salen las condiciones', /Compra de 20/.test(await texto(cli, '#mod')));
  await a.click('.ahora:has-text("Té de regalo") [data-e]'); await a.click('#del'); check('Gestión: un cupón ya activado se oculta, no se borra', await ve(a, 'text=se ha ocultado'));
  sql(`update canjes set estado='entregado' where oferta_id in (select id from ofertas where titulo='Té de regalo')`); sql("update ofertas set hasta=hoy()-1 where titulo='Té de regalo'"); await a.click('[data-t=ofertas]'); await a.click('.ahora:has-text("Té de regalo") [data-e]'); await a.click('#ok'); await ve(a, 'text=Ya está en la app'); await cli.goto(W + '#ofertas'); await cli.reload();
  await cli.click('.of:has-text("Té de regalo") [data-activa]'); check('Gestión: un cupón que se vuelve a poner vale otra vez para quien ya lo usó', await ve(cli, '.of:has-text("Té de regalo") .ok')); await cli.keyboard.press('Escape');
  await a.click('[data-t=reglas]'); const hoy = sql('select hoy()'); await a.fill('#fN', hoy); await a.click('#fA'); await a.fill('#r9', '5'); await a.click('#ok'); await ve(a, 'text=Reglas guardadas');
  caja(`caja_compra('${cod}',2500,'D-${t}')`); check('Gestión: día de puntos dobles (25 € son 10)', puntos(cod) === 50, puntos(cod)); await a.click('[data-f]'); await a.click('#ok'); await a.waitForTimeout(400); check('Gestión: quitar el día doble', sql("select fechas_dobles from reglas where negocio='supermercado'") === '{}');
  await a.click('[data-t=mensajes]'); await a.waitForSelector('#tx').catch(async (e) => { throw new Error('mensajes: ' + await texto(a, '#body')); }); await a.fill('#ti', 'Cerramos el 25'); await a.fill('#tx', 'Abrimos el 26 a las 10:00.'); await a.selectOption('#sg', 'todos'); await a.click('#ok'); await ve(a, 'text=Cerramos el 25'); await cli.goto(W + '#inicio'); await cli.reload(); check('Gestión: el aviso para todos sale en la app', await ve(cli, 'text=Cerramos el 25'));
  await a.fill('#ti', 'Solo publicidad'); await a.fill('#tx', 'Ofertas de la semana.'); await a.click('#ok'); await ve(a, 'text=Solo publicidad'); await cli.reload(); await ve(cli, 'text=Cerramos el 25'); check('Gestión: la publicidad no llega a quien no la ha aceptado', !/Solo publicidad/.test(await texto(cli)));
  // tarjetas de plástico del Kebab: se añaden, y el cliente la usa en la app
  const plast = '963' + String(Math.floor(Math.random() * 1e10)).padStart(10, '0'); await a.click('[data-neg=kebab]'); await a.click('[data-t=tarjetas]'); await a.waitForSelector('#imp'); await a.fill('#imp', plast); await a.click('#bi'); await ve(a, 'text=Nuevas: 1');
  await a.goto(W + 'caja.html'); if (await a.locator('#lEmail').isVisible()) await entra(a, 'caja.html', 'encargado@x.es'); await a.waitForSelector('#sNeg:not([hidden])'); await a.selectOption('#sNeg', 'kebab'); await a.waitForTimeout(400);
  await a.fill('#code', plast); await a.click('#bBuscar'); await a.click('#bAlta'); await a.fill('#aN', 'Omar'); await a.fill('#aT', t2); await a.click('#aOk'); check('Caja: sin el permiso del cliente no hay alta', await ve(a, 'text=Falta el permiso')); await a.check('#aC'); await a.click('#aOk');
  check('Caja: alta de una tarjeta de plástico del Kebab', await ve(a, '#cli >> text=Omar') && tarjetaDe(t2, 'kebab') === plast);
}

// ---- 4. Sin internet, con la app ya abierta una vez ----
async function sinInternet(pag, club, nombre) {
  const p = await movil({ serviceWorkers: 'allow' }), t = tel(); await alta(p, pag, 'Nora', t); const cod = tarjetaDe(t, club);
  await p.goto(W + pag + '#inicio'); await p.waitForTimeout(3500); if (club === 'supermercado') { await p.evaluate(() => Club.ve('productos-te')); await p.waitForTimeout(600); } await p.context().setOffline(true); await p.goto(W + pag + '#inicio').catch(() => {}); await p.reload();
  check(`${nombre} sin internet: abre y lo dice`, await ve(p, 'text=Sin internet') && /Hola, Nora/.test(await texto(p))); await p.click('.nav [data-codigo]'); await p.waitForSelector('#codigo .qr svg');
  check(`${nombre} sin internet: el código se ve y se lee`, (await leer(p, '#codigo .qr > svg', ['QRCode'])).includes(cod)); await p.click('[data-cierra]');
  const rotas = await p.evaluate(() => [...document.images].filter((i) => i.offsetParent && i.getBoundingClientRect().top < innerHeight && i.complete && !i.naturalWidth).map((i) => i.src)); check(`${nombre} sin internet: el logo y las fotos de arriba se ven`, !rotas.length, rotas);
  if (club === 'kebab') { await p.goto(W + 'kebab.html#carta').catch(() => {}); check('Kebab sin internet: la carta se ve', /€/.test(await texto(p, '#pantalla'))); }
  else { await p.goto(W + '#productos-te').catch(() => {}); await p.waitForSelector('.pd'); await p.waitForTimeout(400); check('Súper sin internet: los productos ya vistos salen con su foto', await p.evaluate(() => [...document.querySelectorAll('.pd img')].slice(0, 4).every((i) => i.naturalWidth > 0))); }
  await p.context().setOffline(false); await p.waitForFunction(() => !/Sin internet/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {}); check(`${nombre}: al volver internet sigue dentro`, /Hola, Nora/.test(await (p.goto(W + pag + '#inicio').then(() => p.waitForTimeout(500)).then(() => texto(p)))));
}

// ---- 5. Cuánto tarda en abrir con datos móviles ----
async function rapidez(pag, nombre) {
  for (const [red, bits, ida] of [['4G normal', 9e6, 85], ['4G floja', 1.6e6, 150]]) {
    const p = await movil({ serviceWorkers: 'allow' }), s = await p.context().newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: ida, downloadThroughput: bits / 8, uploadThroughput: bits / 16 }); await s.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const mide = async () => { const i = Date.now(); await p.goto(W + pag + '#inicio', { waitUntil: 'commit' }); await p.waitForFunction(() => { const x = document.querySelector('.nav .cod'), l = document.querySelector('.cab img'); return x && x.offsetHeight && l && l.complete && l.naturalWidth && document.querySelector('#pantalla').innerText.length > 20; }, null, { polling: 50, timeout: 20000 }); return Date.now() - i; };
    const uno = await mide(); await p.waitForTimeout(6000); await p.goto('about:blank'); const dos = await mide();
    console.log(`        ${nombre}, ${red}: primera vez ${uno} ms, después ${dos} ms`); check(`${nombre}, ${red}: abre en menos de 2 segundos${red === '4G floja' ? ' desde la segunda vez' : ''}`, dos < 2000 && (red === '4G floja' || uno < 2000)); await p.context().close();
  }
}

// ---- 6. Móviles pequeños: nada se corta ni se sale ----
async function tamanos(pag, nombre) {
  const t = tel(), p = await movil(); await alta(p, pag, 'Nora', t); caja(`caja_compra('${tarjetaDe(t, pag ? 'kebab' : 'supermercado')}',40000,'M-${t}',0,'${pag ? 'kebab' : 'supermercado'}')`);
  const malas = []; for (const [w, h] of [[320, 568], [360, 640], [390, 664], [430, 932]]) { await p.setViewportSize({ width: w, height: h });
    for (const x of ['inicio', 'premios', 'ofertas', 'cuenta', ...(pag ? ['carta'] : ['productos', 'productos-especias', 'productos-casa'])]) { await p.goto(W + pag + '#' + x); await p.waitForTimeout(80); const r = await p.evaluate(() => { const n = document.querySelector('.nav').getBoundingClientRect(); return { ancho: document.documentElement.scrollWidth <= innerWidth, nav: n.bottom <= innerHeight + 1 && n.right <= innerWidth + 1, toque: [...document.querySelectorAll('.nav button')].every((b) => b.offsetHeight >= 44), entero: [...document.querySelectorAll('.nav button:not(.cod),.filtros button,.fa b,.nm,h1')].every((b) => b.scrollWidth <= b.clientWidth + 1) }; }); if (!Object.values(r).every(Boolean)) malas.push([w, h, x, r]); }
    if (!pag) { await p.goto(W + '#productos-pan'); await p.click('.pd >> nth=0'); await p.waitForTimeout(80); const f = await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight <= s.clientHeight + 1 && s.getBoundingClientRect().top >= 0; }); if (!f) malas.push([w, h, 'ficha de un producto']); await p.click('.sheet .cta.dos'); }
    await p.goto(W + pag + '#inicio'); await p.click('.nav [data-codigo]'); await p.waitForTimeout(80); const c = await p.evaluate(() => { const o = document.querySelector('#codigo'), q = o.querySelector('.qr > svg').getBoundingClientRect(); return { cabe: o.scrollHeight <= innerHeight + 1, qr: q.width >= 170 && q.bottom <= innerHeight, ancho: Math.round(q.width) }; }); if (!c.cabe || !c.qr) malas.push([w, h, 'código', c]); await p.click('[data-cierra]');
    await p.goto(W + pag + '#premios'); await p.click(".pr >> nth=1 >> .boton"); await p.waitForSelector('#reloj'); const k = await p.evaluate(() => { const o = document.querySelector('#codigo'); return { alto: o.scrollHeight, cabe: o.scrollHeight <= innerHeight + 1, qr: o.querySelector('.qr > svg').getBoundingClientRect().width >= 120 }; }); if (!k.cabe || !k.qr) malas.push([w, h, 'premio', k]); await p.click('[data-cierra]'); }
  check(`${nombre}: en cuatro tamaños de móvil todo cabe y el código entra entero`, !malas.length, JSON.stringify(malas));
}

// ---- 7. Kebab con los puntos apagados (como está hoy: los lleva HioPOS) ----
async function apagado() {
  const a = await movil({ viewport: { width: 1200, height: 900 } }); await entra(a, 'admin.html', 'encargado@x.es'); await a.waitForSelector('.stats'); await a.click('[data-neg=kebab]'); await a.click('[data-t=reglas]'); await a.click('#enc'); await a.click('#si'); await ve(a, 'text=Encender');
  const num = '9631111111111', p = await movil(), mandado = []; p.on('request', (r) => { if ((r.postData() || '').includes(num) || r.url().includes(num)) mandado.push(r.url()); });
  await p.goto(W + 'kebab.html'); await p.waitForTimeout(700); check('Kebab apagado: no enseña puntos ni cupones, sí la carta', !/Hazte socio|Activar/.test(await texto(p)) && /Carta/.test(await texto(p, '.nav')));
  const ip = await movil({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' }); await ip.goto(W + 'kebab.html'); await ip.waitForSelector('#pantalla .aviso'); check('iPhone: primero dice que ponga la app en inicio y después cómo guardar', await ip.evaluate(() => document.querySelector('#pantalla .aviso').getBoundingClientRect().top < document.querySelector('[data-kb=camara]').getBoundingClientRect().top));
  // la cámara ve una tarjeta de plástico
  await p.evaluate(async (n) => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(codigoQRSVG(n).replace('<svg ', '<svg width="400" height="400" ')); await i.decode(); const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); setInterval(() => { g.fillStyle = '#fff'; g.fillRect(0, 0, 1280, 720); g.drawImage(i, 440, 160, 400, 400); }, 60); Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => c.captureStream(15) }, configurable: true }); }, num);
  const bot = p.locator('#pantalla button', { hasText: /cámara|escanea/i }).first(); await bot.click(); check('Kebab apagado: la cámara lee la tarjeta y la guarda', await ve(p, '#pantalla svg') && (await p.evaluate(() => Tarjeta.numero)) === num, await texto(p));
  await p.waitForSelector('#cam', { state: 'hidden' }).catch(() => {}); await p.click('.nav [data-codigo]'); await p.waitForSelector('#codigo .qr svg'); check('Kebab apagado: su QR se lee', (await leer(p, '#codigo .qr', ['QRCode'])).includes(num)); check('Kebab apagado: el número no sale del móvil', !mandado.length, mandado);
  const c = await movil(); await entra(c, 'caja.html', 'bilal@x.es'); check('Caja: avisa de que los puntos del Kebab están apagados', await ve(c, '#apagado:not([hidden])'));
  await a.click('#enc'); await a.click('#si'); await ve(a, 'text=Apagar'); check('Gestión: enciende y apaga los puntos del Kebab', sql("select suma_puntos from negocios where id='kebab'") === 't');
}

(async () => {
  nav = await chromium.launch();
  for (const [e, n, r, g] of [['encargado@x.es', 'Encargado', 'admin', 'null'], ['bilal@x.es', 'Bilal', 'cajero', "'kebab'"]]) if (!+sql(`select count(*) from auth.users where email='${e}'`)) { sql(`insert into auth.users values (gen_random_uuid(),'${e}')`); sql(`insert into staff(user_id,nombre,rol,negocio) select id,'${n}','${r}',${g} from auth.users where email='${e}'`); }
  sql("update negocios set suma_puntos=true where id='kebab'"); sql("update reglas set puntos_bienvenida=0, centimos_por_tramo=500, fechas_dobles='{}' where negocio='supermercado'"); sql("update reglas set centimos_por_tramo=100 where negocio='kebab'"); sql("update recompensas set activa=true, stock=greatest(stock,20)");
  lector = await (await nav.newContext({ serviceWorkers: 'block' })).newPage(); await lector.goto(W + 'js/lector/LICENCIA.txt'); await lector.addScriptTag({ url: W + 'js/lector/zxing.js' });
  await lector.evaluate((u) => ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => u + 'js/lector/' + p } }), W);
  const partes = { kebab, supermercado, productos, gestion, corteK: () => corte('kebab.html', 'kebab', 'Kebab'), corteS: () => corte('', 'supermercado', 'Súper'), sinK: () => sinInternet('kebab.html', 'kebab', 'Kebab'), sinS: () => sinInternet('', 'supermercado', 'Súper'), tamK: () => tamanos('kebab.html', 'Kebab'), tamS: () => tamanos('', 'Súper') }, solo = process.argv.slice(2);
  const corre = (n, f) => (solo.length && !solo.includes(n) ? null : f().catch((e) => check(n + ': el recorrido llega al final', false, String(e.stack || e).slice(0, 700))));
  await Promise.all(Object.entries(partes).map(([n, f]) => corre(n, f))); // no dependen unas de otras
  await corre('apagado', apagado); // cambia el Kebab para todos: va sola
  await corre('rapidez', async () => { await rapidez('kebab.html', 'Kebab'); await rapidez('', 'Súper'); }); // sin nada más en marcha, para medir bien
  check('Sin errores de JavaScript', !errores.length, errores); await nav.close();
  console.log(`\n${bien} correctas, ${mal} fallos`); process.exit(mal ? 1 : 0);
})();
