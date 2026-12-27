// La app del súper: el cliente, sus puntos, sus tickets y las ofertas que manda la caja.
const { W, sql, caja, check, tel, movil, texto, ve, foto, leer, alta, tarjetaDe, entra, puntos, detalle } = require('./comun');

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

module.exports = { supermercado, tickets };
