// La app del Kebab: el cliente, la carta y el mostrador. kebab: con puntos. apagado: como está hoy, que los puntos los lleva HioPOS.
const { W, sql, caja, check, tel, movil, texto, ve, leer, alta, tarjetaDe, entra, puntos } = require('./comun');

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

module.exports = { kebab, apagado };
