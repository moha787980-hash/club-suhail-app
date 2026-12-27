// Lo que tienen en común las dos apps en el móvil: cortes de internet, sin conexión, tamaños de pantalla y lo que tardan en abrir.
const { W, sql, caja, check, tel, movil, texto, ve, leer, alta, tarjetaDe, entra, detalle } = require('./comun');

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

// ---- Cuánto tarda en abrir con datos móviles ----
async function rapidez(pag, nombre) {
  for (const [red, bits, ida] of [['4G normal', 9e6, 85], ['4G floja', 1.6e6, 150]]) {
    const p = await movil({ serviceWorkers: 'allow' }), s = await p.context().newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: ida, downloadThroughput: bits / 8, uploadThroughput: bits / 16 }); await s.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const mide = async () => { const i = Date.now(); await p.goto(W + pag + '#inicio', { waitUntil: 'commit' }); await p.waitForFunction(() => { const x = [...document.querySelectorAll('.nav .cod, #aN')].some((e) => e.offsetHeight), l = [...document.querySelectorAll('.cab img, .tj img')].some((e) => e.offsetHeight && e.complete && e.naturalWidth); return x && l && document.querySelector('#pantalla').innerText.length > 20; }, null, { polling: 50, timeout: 20000 }); return Date.now() - i; };
    const uno = await mide(); await p.waitForTimeout(6000); await p.goto('about:blank'); const dos = await mide();
    console.log(`        ${nombre}, ${red}: primera vez ${uno} ms, después ${dos} ms`); check(`${nombre}, ${red}: abre en menos de 2 segundos${red === '4G floja' ? ' desde la segunda vez' : ''}`, dos < 2000 && (red === '4G floja' || uno < 2000)); await p.context().close();
  }
}

// ---- Móviles pequeños: nada se corta ni se sale ----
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

const K = ['kebab.html', 'kebab', 'Kebab'], S = ['', 'supermercado', 'Súper'];
module.exports = {
  corteK: () => corte(...K), corteS: () => corte(...S), sinK: () => sinInternet(...K), sinS: () => sinInternet(...S), tamK: () => tamanos(K[0], K[2]), tamS: () => tamanos(S[0], S[2]),
  rapidez: async () => { await rapidez(K[0], K[2]); await rapidez(S[0], S[2]); },
};
