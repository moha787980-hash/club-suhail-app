/* Recorrido entero en un navegador de verdad: las dos apps, la caja y la gestión, contra la base de pruebas.
   Uso:  sh tests/reset_db.sh && psql -h /tmp -p 5499 -U postgres -d club -q -f tests/demo.sql
         python3 tests/mock_supabase.py &        (deja el servidor en http://localhost:8787)
         node tests/test_apps.js                 (necesita Playwright)
   Con BD=otra y PUERTO=otro en los tres pasos caben varias a la vez.                                             */
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const BD = process.env.BD || 'club', W = `http://localhost:${process.env.PUERTO || 8787}/`;
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', BD, '-Atqc', q]).toString().trim();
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
  await alta(p, 'kebab.html', 'Ana', t); const cod = tarjetaDe(t, 'kebab'); check('Kebab: al apuntarse sale su tarjeta y la caja ya la lee', /Ana/.test(await texto(p, '.sheet .tj')) && (await leer(p, '.sheet .tj svg', ['QRCode'])).includes(cod));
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
  check('Cada app tiene su dirección y no pisa a la otra', new URL(p.url()).pathname === '/index.html' && await p.evaluate(async () => (await (await fetch('manifest.webmanifest')).json()).scope === './index.html' && (await (await fetch('kebab.webmanifest')).json()).scope === './kebab.html')); await p.click('.psup'); check('Súper: lo primero es crear la cuenta', await ve(p, 'text=Crea tu cuenta') && await p.locator('#aN').isVisible() && await p.locator('.nav').isHidden()); await p.fill('#aN', 'Nadia'); check('Súper: el nombre sale en la tarjeta mientras se escribe', /Nadia/.test(await texto(p, '.tj')));
  await p.click('.ahorano'); check('Súper: con «Ahora no» se ve todo sin cuenta', await ve(p, 'text=Crear mi cuenta') && await p.locator('.nav').isVisible()); await p.goto(W); check('Los carteles: clubsuhail.com/#super entra directo', await (async () => { const x = await movil(); await x.goto(W + '#super'); return await ve(x, 'text=Crea tu cuenta') && x.locator('#elige').isHidden(); })()); check('Súper: la próxima vez abre directamente', await p.locator('#elige').isHidden());
  await alta(p, '', 'Fátima', t); const cod = tarjetaDe(t, 'supermercado'); check('Súper: al apuntarse sale su tarjeta y la caja ya la lee', /Fátima/.test(await texto(p, '.sheet .tj')) && (await leer(p, '.sheet .tj svg', ['QRCode'])).includes(cod)); await p.click('text=Ver mi código'); await p.waitForSelector('#codigo .bar svg');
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

// ---- 2b. Los tickets del súper, con sus productos, y las ofertas que manda la caja ----
const detalle = { n: '001-004793', codigo: '9800000047934', l: [{ n: 'Leche entera 1 L', q: 6, p: 95, i: 570 }, { n: 'Ternera de primera', q: 0.634, kg: true, p: 1190, i: 754 }, { n: 'Knor de pollo', q: 3, p: 60, i: 180, o: 80 }, { n: 'Perfume Yara 100 ml', q: 1, p: 3626, i: 3626 }],
  cupon: 50, total: 5000, ahorro: 130, pago: 'efectivo', entrega: 10000, cambio: 5000, iva: [{ t: 4, b: 548, c: 22 }, { t: 21, b: 3661, c: 769 }] };
async function tickets() {
  const p = await movil({ deviceScaleFactor: 2 }), t = tel(); await alta(p, '', 'Rosa', t); const cod = tarjetaDe(t, 'supermercado');
  await p.goto(W + '#tickets'); check('Tickets: sin compras lo explica', await ve(p, 'text=Enseña tu código al pagar'));
  caja(`caja_compra('${cod}',5000,'TK-${t}')`); caja(`caja_ticket('TK-${t}','${JSON.stringify(detalle)}')`); caja(`caja_compra('${cod}',1234,'TS-${t}')`); const id = sql(`select id from movimientos where ticket='TK-${t}'`);
  await p.goto(W + '#inicio'); await p.reload(); await ve(p, '.nav [data-ve=tickets]'); check('Productos: ya no está', !/Productos/.test(await texto(p, '.nav')) && await p.evaluate(async () => (await fetch('js/productos.js')).status) === 404);
  await p.click('.nav [data-ve=tickets]'); await p.waitForSelector('.fila.va'); const l = await texto(p, '#pantalla');
  check('Tickets: sale cada compra con lo que costó, cuántos productos y sus puntos', /11 productos/.test(l) && /50,00/.test(l) && /\+10 puntos/.test(l) && /12,34/.test(l), l);
  await p.click(`[data-ve=tickets-${id}]`); await p.waitForSelector('.tk li'); const x = await texto(p, '.tk');
  check('Tickets: dentro, cada producto con su precio, el peso y lo que quitó la oferta', await p.locator('.tk li').count() === 4 && /Leche entera 1 L/.test(x) && /6 x 0,95/.test(x) && /0,634 kg x 11,90 €\/kg/.test(x) && /-0,80/.test(x) && /36,26/.test(x), x);
  check('Tickets: el total, el cupón, lo que entregó, el cambio, el IVA y lo que ahorró', /Total\s+50,00/.test(x) && /Cupón\s+-0,50/.test(x) && /Efectivo\s+100,00/.test(x) && /Cambio\s+50,00/.test(x) && /21 %\s+36,61\s+7,69/.test(x) && /Has ahorrado 1,30/.test(x), x);
  await p.waitForSelector('#fiesta', { state: 'detached' }); check('Tickets: el código de barras se lee en caja', (await leer(p, '.tk footer', ['Code128'])).includes(detalle.codigo)); await p.click('[data-vuelve]'); check('Tickets: «atrás» vuelve a la lista', await ve(p, '.fila.va') && new URL(p.url()).hash === '#tickets');
  await p.click('.fila.va:has-text("12,34")'); check('Tickets: si la caja aún no ha mandado los productos, sale el total y no falla', await ve(p, 'text=solo tenemos el total') && /12,34/.test(await texto(p, '.tk'))); await p.click('[data-vuelve]');
  caja(`caja_ticket('TS-${t}','{"l":[{"n":"Pan","q":1,"p":1234,"i":1234}],"total":1234}')`); await p.click('.fila.va:has-text("12,34")'); check('Tickets: y cuando llegan, salen sin cerrar la app', await ve(p, '.tk li:has-text("Pan")')); await p.click('[data-vuelve]');
  caja(`caja_devolucion('TK-${t}',1000,'DV-${t}')`); await p.reload(); await ve(p, '.fila.va'); check('Tickets: una devolución se ve en su compra', /devuelto 10,00/.test(await texto(p, '#pantalla')), await texto(p, '#pantalla')); await p.click(`[data-ve=tickets-${id}]`); await ve(p, '.tk li'); check('Tickets: y dentro del ticket', /Devuelto el .*-10,00/.test((await texto(p, '.tk')).replace(/\n/g, ' ')));
  const o = await movil(); await alta(o, '', 'Otra', tel()); await o.goto(W + '#tickets-' + id); check('Tickets: el de otra persona no se ve', await ve(o, 'text=Ese ticket no está en tu cuenta') && await o.evaluate((i) => Api.rpc('app_ticket', { p_id: +i }), id).then((r) => !r.detalle));
  const k = await movil(); await k.goto(W + 'kebab.html#tickets'); check('Kebab: no lleva tickets', await ve(k, 'text=Hazte socio gratis') && await k.locator('[data-ve=tickets]').count() === 0);
  // las ofertas que manda la caja
  const manda = (l) => caja(`caja_ofertas('${JSON.stringify(l)}')`), A = { ref: 'visor:t1', titulo: 'Dátil Medjoul', cantidad: '1 kg', precio_ahora: '9,99 €', precio_antes: '14 €', etiqueta: 'Oferta limitada', foto: 'aaaaaaaa' }, B = { ref: 'oferta:t2', titulo: 'Yara Pink', cantidad: '2 perfumes', precio_ahora: '40 €', solo_socios: true, foto: 'bbbbbbbb' };
  manda([A, B, { ref: 'oferta:t3', titulo: 'Sin foto todavía', precio_ahora: '1 €' }]); caja(`caja_oferta_foto('visor:t1','aaaaaaaa','img/ofertas/fr03-ll.webp')`); caja(`caja_oferta_foto('oferta:t2','bbbbbbbb','img/ofertas/p-asad-yara.webp')`);
  await o.goto(W + '#ofertas'); await o.reload(); await ve(o, '.of:has-text("Dátil Medjoul")'); const of = await texto(o, '#pantalla'); check('Ofertas: salen las de la caja con su cantidad, su precio y su etiqueta', /Dátil Medjoul\s+1 kg\s+9,99 €\s*14 €|Dátil Medjoul\s+1 kg[\s\S]*9,99 €/.test(of.replace(/\u00a0/g, ' ')) && /Oferta limitada/i.test(of) && /Con tu código/i.test(of), of);
  check('Ofertas: la que no tiene foto no sale', !/Sin foto todavía/.test(of)); await o.click('.of:has-text("Yara Pink") [data-oferta]'); check('Ofertas: la de socios dice que enseñe su código', await ve(o, '.sheet >> text=Enseña tu código al pagar')); await o.click('.sheet .cta.dos');
  manda([{ ...A, precio_ahora: '8,50 €' }]); await o.reload(); await ve(o, '.of:has-text("8,50")'); check('Ofertas: si la caja cambia el precio o quita una, la app también', !/Yara Pink/.test(await texto(o, '#pantalla')));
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
  const q = await movil(), t0 = Date.now(); await q.route('**/rest/v1/**', (r) => (Date.now() - t0 < 2500 ? r.fulfill({ status: 503, body: '{}' }) : r.continue())); await q.goto(W + pag + '#inicio'); if (!pag) await q.click('.ahorano');
  check(`${nombre}: si el servidor falla al abrir, lo dice y se arregla solo`, await ve(q, 'text=Sin internet') && await ve(q, pag ? 'text=Hazte socio gratis' : 'text=Crear mi cuenta') && await q.waitForFunction(() => !/Sin internet/.test(document.body.innerText), null, { timeout: 9000 }).then(() => true).catch(() => false));
}
async function gestion() {
  const m = await movil(); await entra(m, 'admin.html', 'bilal@x.es'); check('Gestión: un cajero no entra', await ve(m, 'text=Solo el administrador'));
  const t = tel(), t2 = tel(), cli = await movil(), a = await movil({ viewport: { width: 1200, height: 900 } }); await alta(cli, '', 'Karim', t); const cod = tarjetaDe(t, 'supermercado');
  await entra(a, 'admin.html', 'encargado@x.es'); await a.waitForSelector('.stats');
  for (const n of ['kebab', 'supermercado']) { await a.click(`[data-neg=${n}]`); for (const x of ['hoy', 'resumen', 'clientes', 'tarjetas', 'reglas', 'premios', 'ofertas', 'negocios', 'mensajes', 'personal', 'copias', 'historial']) { await a.click(`[data-t=${x}]`); await a.waitForFunction(() => !/Cargando/.test(document.querySelector('#body').innerText)); if (await a.locator('#body > .err').count()) check(`Gestión ${n}: ${x}`, false, await texto(a, '#body')); } check(`Gestión ${n}: abren las 12 partes`, true); }
  check('Gestión: resumen con nuevos, los que vuelven y premios', (await a.click('[data-t=resumen]'), await ve(a, 'text=Premios más pedidos')) && /Vuelven este mes/i.test(await texto(a)));
  await a.click('[data-t=clientes]'); await a.fill('#q', cod); await a.waitForFunction(() => document.querySelectorAll('#tab .it').length === 1); check('Gestión: busca por tarjeta', /Karim/.test(await texto(a, '#tab'))); await a.click('#tab .it'); await a.waitForSelector('.saldo');
  await a.click('[data-aj]'); await a.fill('#p', '40'); await a.click('#ok'); await ve(a, 'text=Pon un motivo'); check('Gestión: corregir puntos pide un motivo', puntos(cod) === 0); await a.fill('#m', 'Ticket sin pasar'); await a.click('#ok'); await a.waitForSelector('#mod.on', { state: 'hidden' });
  check('Gestión: queda quién lo corrigió', await ve(a, '#body >> text=Encargado') && /Ticket sin pasar/.test(await texto(a, '#body')) && puntos(cod) === 40); check('Gestión: la ficha dice sus puntos, lo que valen y si usa la app', /40\s+puntos\s+Valen 4,00 €/.test(await texto(a, '.saldo')) && /Usa la app/.test(await texto(a, '.ficha')));
  await a.click('[data-neg=kebab]'); await a.waitForSelector('#q'); await a.fill('#q', 'Karim'); check('Gestión: los clientes del súper no salen en el Kebab', await ve(a, 'text=No hay nadie'));
  // la app del encargado en su móvil: hoy, el cliente y su ticket
  const f = await movil(); caja(`caja_compra('${cod}',1048,'MOV-${t}')`); caja(`caja_ticket('MOV-${t}','{"n":"001-000077","l":[{"n":"Dátiles Goul-Ih 1 kg","q":2,"p":399,"i":798},{"n":"Dátil a granel 500 g","q":1,"p":250,"i":250}],"total":1048,"pago":"efectivo"}'::jsonb)`);
  await entra(f, 'admin.html', 'encargado@x.es'); await f.waitForSelector('.stats'); check('El encargado, en el móvil: ve quién acaba de comprar y cuánto', /Karim/.test(await texto(f, '#body')) && /10,48 €/.test(await texto(f, '#body')) && /3 productos/.test(await texto(f, '#body'))); check('El encargado, en el móvil: los apartados van abajo', await f.isVisible('#bajo') && !(await f.isVisible('#tabs')) && await f.locator('#bajo button').count() === 5);
  await f.click('[data-b=clientes]'); await f.fill('#q', t.slice(0, 3) + ' ' + t.slice(3, 6) + ' ' + t.slice(6)); await f.waitForFunction(() => document.querySelectorAll('#tab .it').length === 1); await f.click('#tab .it'); await f.waitForSelector('.saldo'); check('El encargado, en el móvil: busca un teléfono con espacios y puede llamarle o escribirle', await f.getAttribute('.dato a >> nth=0', 'href') === 'tel:+34' + t && /wa\.me\/34/.test(await f.getAttribute('.dato a >> nth=1', 'href')));
  await f.click('[data-tk]'); await f.waitForSelector('#mod.on .tk'); check('El encargado, en el móvil: ve lo que se llevó', /Dátiles Goul-Ih 1 kg/.test(await texto(f, '#mod')) && /10,48 €/.test(await texto(f, '#mod')) && /efectivo/.test(await texto(f, '#mod'))); await f.click('#mod .cta'); await f.goBack(); check('El encargado, en el móvil: el botón de volver lleva a la lista, con lo que buscaba', await ve(f, '#q') && (await f.inputValue('#q')).startsWith(t.slice(0, 3)));
  await f.click('[data-b=mas]'); await f.click('[data-ir=copias]'); await f.waitForSelector('#ya'); await f.click('#volver'); check('El encargado, en el móvil: en «Más» está lo demás, y se vuelve', await ve(f, '[data-ir=personal]')); check('El encargado, en el móvil: nada se sale de la pantalla', await f.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); sql(`delete from tickets where movimiento_id in (select id from movimientos where ticket='MOV-${t}')`); sql(`update clientes set puntos=40, ultima_compra=null where telefono='${t}'`); sql(`delete from movimientos where ticket='MOV-${t}'`);
  // premio, cupón y reglas nuevos sin tocar código
  // los premios de la semana: elegir, poner los puntos y hasta qué día
  // una foto de móvil, de varios megas, se encoge antes de subirla
  const grande = Buffer.from(await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d'); for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${i * 7 % 360} 70% 50%)`; g.fillRect(i * 37 % 4000, i * 91 % 3000, 90, 60); } return c.toDataURL('image/jpeg', .95).split(',')[1]; }), 'base64');
  await a.click('[data-neg=supermercado]'); await a.click('[data-t=premios]'); await a.click('#poner'); await a.setInputFiles('#f', { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: grande }); await a.click('text=Usar esta foto'); await a.waitForFunction(() => document.querySelector('#fU').value); const sube = await a.evaluate(async () => { const b = await (await fetch(document.querySelector('#fU').value)).blob(), i = await createImageBitmap(b); return [b.size, i.width]; });
  check('Gestión: la foto del móvil se encoge al subirla', grande.length > 1e6 && sube[0] < 3e5 && sube[1] === 800, [grande.length, sube]); await a.click('#mod .ghost');
  sql("update recompensas set activa=false where nombre like 'Polvorones%'"); await a.click('[data-neg=supermercado]'); await a.click('[data-t=premios]'); await a.click('#poner'); await a.selectOption('#q', { label: 'Polvorones Gamito surtidos' }); await a.fill('#eu', '2,95'); check('Gestión: el precio dice los puntos y cuánto hay que comprar', await a.inputValue('#p') === '30' && /150 € de compras/.test(await texto(a, '#ex')), await texto(a, '#ex'));
  await a.click('[data-dd="29"]'); await a.click('#ok'); await ve(a, 'text=Ya está en la app'); await a.waitForSelector('.ahora:has-text("Polvorones"):has([data-q])'); await cli.goto(W + '#premios'); await cli.reload();
  check('Gestión: el premio elegido sale en la app con su fecha', await ve(cli, '.pr:has-text("Polvorones")') && /Hasta el/.test(await texto(cli, '.pr:has-text("Polvorones")'))); await a.click('.ahora:has-text("Polvorones") [data-q]'); await a.waitForSelector('.ahora:has-text("Polvorones"):has([data-q])', { state: 'detached' }); check('Gestión: al quitarlo sigue guardado, para volver a ponerlo', /30 puntos.*no sale en la app/.test(await texto(a, '.ahora:has-text("Polvorones")')));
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
  // las ofertas de la caja: sin foto no salen; se le pone aquí y la caja, al volver a mandarla, no la quita
  const OFC = `caja_ofertas('[{"ref":"prueba:a","titulo":"Arroz de la caja","cantidad":"2 paquetes","precio_ahora":"5 €"}]'::jsonb)`, antesO = sql("select coalesce(string_agg(id::text,','),'0') from ofertas where caja_ref is not null and activa");
  caja(OFC); await a.click('[data-t=resumen]'); await a.waitForSelector('.stats'); await a.click('[data-t=ofertas]'); check('Gestión: avisa de la oferta de la caja que no tiene foto', await ve(a, 'text=Falta 1 foto') && /sin foto no sale/.test(await texto(a, '.ahora:has-text("Arroz de la caja")'))); await cli.goto(W + '#ofertas'); await cli.reload(); await ve(cli, '.nav'); await cli.waitForTimeout(700); check('Y en la app no sale', !/Arroz de la caja/.test(await texto(cli)));
  await a.click('.ahora:has-text("Arroz de la caja") [data-c]'); check('Gestión: a la de la caja solo se le cambia la foto', !(await a.locator('#mod #ti, #mod #pn, #mod #d2').count())); await a.setInputFiles('#f', 'web/img/polvorones.webp'); await a.click('text=Usar esta foto'); await a.waitForFunction(() => document.querySelector('#fU').value); await a.click('#ok'); await ve(a, 'text=Las de la caja: 1 en la app'); caja(OFC); await cli.reload();
  check('Gestión: con la foto ya sale en la app, y se queda aunque la caja la mande otra vez', await ve(cli, '.of:has-text("Arroz de la caja") img') && /2 paquetes/.test(await texto(cli, '.of:has-text("Arroz de la caja")'))); 
  await a.click('.ahora:has-text("Arroz de la caja") [data-no]'); await ve(a, 'text=Ya no sale en la app'); caja(OFC); await cli.reload(); await ve(cli, '.nav'); await cli.waitForTimeout(700); check('Gestión: con «Quitar» deja de salir en la app, aunque la caja la siga mandando', !/Arroz de la caja/.test(await texto(cli)) && sql("select oculta from ofertas where caja_ref='prueba:a'") === 't');
  await a.click('text=1 de la caja no sale en la app'); await a.click('.ahora:has-text("Arroz de la caja") [data-si]'); await ve(a, 'text=Ya está en la app'); await cli.reload(); check('Gestión: con «Poner en la app» vuelve a salir', await ve(cli, '.of:has-text("Arroz de la caja")'));
  sql(`update ofertas set activa=true where id in (${antesO})`);
  // copias: hacer una, perder cosas y recuperarlas; dejarlo todo como estaba; y traer la de la caja
  const dos = () => a.waitForFunction(() => /Hecho en/.test(document.querySelector('#mod').innerText), null, { timeout: 20000 }); await a.click('[data-t=copias]'); await a.click('#ya'); check('Gestión: se hace una copia y sale la primera', await ve(a, '.ahora:has-text("hecha a mano") [data-r]'));
  const pts = puntos(cod); sql("delete from ofertas where caja_ref='prueba:a'"); await a.locator('[data-r]').first().click(); await a.click('#ok'); await dos(); const dice = await texto(a, '#mod'); check('Gestión: vuelve la oferta borrada', /1 oferta/.test(dice) && sql("select count(*) from ofertas where caja_ref='prueba:a' and foto_url is not null") === '1', dice); await a.click('#mod .cta');
  sql(`update clientes set puntos=999 where id=(select cliente_id from tarjetas where codigo='${cod}')`); await a.click('[data-t=resumen]'); await a.waitForSelector('.stats'); await a.click('[data-t=copias]'); await a.click('.ahora:has-text("hecha a mano") [data-r]'); await a.check('[name=q][value="1"]'); await a.click('#ok'); check('Gestión: para dejarlo todo como estaba hay que marcarlo', await ve(a, 'text=Marca la casilla para seguir') && puntos(cod) === 999);
  await a.check('#siC'); await a.click('#ok'); await dos(); check('Gestión: todo vuelve a estar como en la copia, con los puntos de cada uno', puntos(cod) === pts && /Todo está como en esa copia/.test(await texto(a, '#mod')), [puntos(cod), pts]); await a.click('#mod .cta'); check('Gestión: y antes ha guardado lo que había', await ve(a, '.ahora:has-text("antes de recuperar")'));
  const arch = (x) => ({ name: 'copia-caja-suhail-2026-12-26.json', mimeType: 'application/json', buffer: Buffer.from(x) }); await a.setInputFiles('#ar', arch('{"state":{}}')); check('Gestión: un archivo sin la copia de la app lo dice', await ve(a, 'text=Ese archivo no lleva dentro la app'));
  await a.setInputFiles('#ar', arch(`{"state":{},"fotos":{},"club":${caja('caja_copia()')}}`)); check('Gestión: la copia que se llevó la caja se puede traer', await ve(a, '#mod >> text=Recuperar la copia del') && await ve(a, '.ahora:has-text("traída de fuera, es del")')); sql(`update clientes set puntos=1 where id=(select cliente_id from tarjetas where codigo='${cod}')`); await a.check('[name=q][value="1"]'); await a.check('#siC'); await a.click('#ok'); await dos(); check('Y se recupera con ella', puntos(cod) === pts, puntos(cod)); await a.click('#mod .cta');
  await a.click('[data-t=historial]'); check('Gestión: el historial dice que se recuperó una copia', await ve(a, 'text=Copia recuperada') && /todo como estaba/.test(await texto(a, '#body')));
  // tarjetas de plástico del Kebab: se añaden, y el cliente la usa en la app
  const plast = '963' + String(Math.floor(Math.random() * 1e10)).padStart(10, '0'); await a.click('[data-neg=kebab]'); await a.click('[data-t=tarjetas]'); await a.waitForSelector('#imp'); await a.fill('#imp', plast); await a.click('#bi'); await ve(a, 'text=Nuevas: 1');
  await a.goto(W + 'caja.html'); if (await a.locator('#lEmail').isVisible()) await entra(a, 'caja.html', 'encargado@x.es'); await a.waitForSelector('#sNeg:not([hidden])'); await a.selectOption('#sNeg', 'kebab'); await a.waitForTimeout(400);
  await a.fill('#code', plast); await a.click('#bBuscar'); await a.click('#bAlta'); await a.fill('#aN', 'Omar'); await a.fill('#aT', t2); await a.click('#aOk'); check('Caja: sin el permiso del cliente no hay alta', await ve(a, 'text=Falta el permiso')); await a.check('#aC'); await a.click('#aOk');
  check('Caja: alta de una tarjeta de plástico del Kebab', await ve(a, '#cli >> text=Omar') && tarjetaDe(t2, 'kebab') === plast);
}

// ---- 4. Sin internet, con la app ya abierta una vez ----
async function sinInternet(pag, club, nombre) {
  const p = await movil({ serviceWorkers: 'allow' }), t = tel(); await alta(p, pag, 'Nora', t); const cod = tarjetaDe(t, club);
  await p.goto(W + pag + '#inicio'); await p.waitForTimeout(3500); if (club === 'supermercado') { caja(`caja_compra('${cod}',4321,'SI-${t}')`); await p.evaluate(() => Club.trae()); await p.waitForTimeout(600); } await p.context().setOffline(true); await p.goto(W + pag + '#inicio').catch(() => {}); await p.reload();
  check(`${nombre} sin internet: abre y lo dice`, await ve(p, 'text=Sin internet') && /Hola, Nora/.test(await texto(p))); await p.click('.nav [data-codigo]'); await p.waitForSelector('#codigo .qr svg');
  check(`${nombre} sin internet: el código se ve y se lee`, (await leer(p, '#codigo .qr > svg', ['QRCode'])).includes(cod)); await p.click('[data-cierra]');
  const rotas = await p.evaluate(() => [...document.images].filter((i) => i.offsetParent && i.getBoundingClientRect().top < innerHeight && i.complete && !i.naturalWidth).map((i) => i.src)); check(`${nombre} sin internet: el logo y las fotos de arriba se ven`, !rotas.length, rotas);
  if (club === 'kebab') { await p.goto(W + 'kebab.html#carta').catch(() => {}); check('Kebab sin internet: la carta se ve', /€/.test(await texto(p, '#pantalla'))); }
  else { await p.goto(W + '#tickets').catch(() => {}); check('Súper sin internet: la lista de tickets se ve, y dentro lo explica', await ve(p, '.fila.va:has-text("43,21")') && await p.click('.fila.va').then(() => ve(p, 'text=Necesitas internet para ver este ticket'))); }
  await p.context().setOffline(false); await p.waitForFunction(() => !/Sin internet/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {}); check(`${nombre}: al volver internet sigue dentro`, /Hola, Nora/.test(await (p.goto(W + pag + '#inicio').then(() => p.waitForTimeout(500)).then(() => texto(p)))));
}

// ---- 5. Cuánto tarda en abrir con datos móviles ----
async function rapidez(pag, nombre) {
  for (const [red, bits, ida] of [['4G normal', 9e6, 85], ['4G floja', 1.6e6, 150]]) {
    const p = await movil({ serviceWorkers: 'allow' }), s = await p.context().newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: ida, downloadThroughput: bits / 8, uploadThroughput: bits / 16 }); await s.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const mide = async () => { const i = Date.now(); await p.goto(W + pag + '#inicio', { waitUntil: 'commit' }); await p.waitForFunction(() => { const x = [...document.querySelectorAll('.nav .cod, #aN')].some((e) => e.offsetHeight), l = [...document.querySelectorAll('.cab img, .tj img')].some((e) => e.offsetHeight && e.complete && e.naturalWidth); return x && l && document.querySelector('#pantalla').innerText.length > 20; }, null, { polling: 50, timeout: 20000 }); return Date.now() - i; };
    const uno = await mide(); await p.waitForTimeout(6000); await p.goto('about:blank'); const dos = await mide();
    console.log(`        ${nombre}, ${red}: primera vez ${uno} ms, después ${dos} ms`); check(`${nombre}, ${red}: abre en menos de 2 segundos${red === '4G floja' ? ' desde la segunda vez' : ''}`, dos < 2000 && (red === '4G floja' || uno < 2000)); await p.context().close();
  }
}

// ---- 6. Móviles pequeños: nada se corta ni se sale ----
async function tamanos(pag, nombre) {
  const t = tel(), p = await movil(); await alta(p, pag, 'Nora', t); caja(`caja_compra('${tarjetaDe(t, pag ? 'kebab' : 'supermercado')}',40000,'M-${t}',0,'${pag ? 'kebab' : 'supermercado'}')`);
  let tk = 0; if (!pag) { const c = tarjetaDe(t, 'supermercado'); caja(`caja_compra('${c}',5000,'MT-${t}')`); caja(`caja_ticket('MT-${t}','${JSON.stringify({ ...detalle, l: detalle.l.map((x, i) => (i ? x : { ...x, n: 'Leche entera de vaca con un nombre muy largo que no cabe en una línea' })) })}')`); tk = sql(`select id from movimientos where ticket='MT-${t}'`); }
  const malas = []; for (const [w, h] of [[320, 568], [360, 640], [390, 664], [430, 932]]) { await p.setViewportSize({ width: w, height: h });
    for (const x of ['inicio', 'premios', 'ofertas', 'cuenta', ...(pag ? ['carta'] : ['tickets', 'tickets-' + tk])]) { await p.goto(W + pag + '#' + x); if (/^tickets-/.test(x)) await p.waitForSelector('.tk li'); await p.waitForTimeout(80); const r = await p.evaluate(() => { const n = document.querySelector('.nav').getBoundingClientRect(); return { ancho: document.documentElement.scrollWidth <= innerWidth, nav: n.bottom <= innerHeight + 1 && n.right <= innerWidth + 1, toque: [...document.querySelectorAll('.nav button')].every((b) => b.offsetHeight >= 44), entero: [...document.querySelectorAll('.nav button:not(.cod),.filtros button,.tk li b,.tk p span,h1')].every((b) => b.scrollWidth <= b.clientWidth + 1) }; }); if (!Object.values(r).every(Boolean)) malas.push([w, h, x, r]); }
    if (!pag) { await p.goto(W + '#ofertas'); await p.click('.of:not(.cu) [data-oferta] >> nth=0'); await p.waitForTimeout(80); const f = await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight <= s.clientHeight + 1 && s.getBoundingClientRect().top >= 0; }); if (!f) malas.push([w, h, 'una oferta abierta']); await p.click('.sheet .cta.dos'); }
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
  const partes = { kebab, supermercado, tickets, gestion, corteK: () => corte('kebab.html', 'kebab', 'Kebab'), corteS: () => corte('', 'supermercado', 'Súper'), sinK: () => sinInternet('kebab.html', 'kebab', 'Kebab'), sinS: () => sinInternet('', 'supermercado', 'Súper'), tamK: () => tamanos('kebab.html', 'Kebab'), tamS: () => tamanos('', 'Súper') }, solo = process.argv.slice(2);
  const corre = (n, f) => (solo.length && !solo.includes(n) ? null : f().catch((e) => check(n + ': el recorrido llega al final', false, String(e.stack || e).slice(0, 700))));
  await Promise.all(Object.entries(partes).map(([n, f]) => corre(n, f))); // no dependen unas de otras
  await corre('apagado', apagado); // cambia el Kebab para todos: va sola
  await corre('rapidez', async () => { await rapidez('kebab.html', 'Kebab'); await rapidez('', 'Súper'); }); // sin nada más en marcha, para medir bien
  check('Sin errores de JavaScript', !errores.length, errores); await nav.close();
  console.log(`\n${bien} correctas, ${mal} fallos`); process.exit(mal ? 1 : 0);
})();
