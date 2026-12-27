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
  if (!pag) { // quien ya era socio en la app de antes: su sesión vale, pero esta no tiene aún sus datos
    let llega; const datos = new Promise((ok) => { llega = ok; }); await p.goto(W + 'js/config.js'); await p.evaluate(() => localStorage.removeItem('clubSuhail.datos.supermercado')); await p.route('**/rest/v1/**', async (r) => { await datos; await r.continue(); }); await p.goto(W + '#inicio'); const pide = []; for (const x of ['inicio', 'premios', 'tickets', 'cuenta']) { await p.evaluate((x) => Club.ve(x), x); if (!await ve(p, 'text=Cargando…') || /Crear mi cuenta|Entrar/.test(await texto(p))) pide.push(x); }
    await p.evaluate(() => Club.ve('inicio')); llega(); check(`${nombre}: al socio de la app de antes no se le pide que se haga una cuenta mientras llegan sus datos`, !pide.length && await ve(p, 'text=Hola, Corte'), pide); }
  const q = await movil(), t0 = Date.now(); await q.route('**/rest/v1/**', (r) => (Date.now() - t0 < 2500 ? r.fulfill({ status: 503, body: '{}' }) : r.continue())); await q.goto(W + pag + '#inicio'); if (!pag) await q.click('.ahorano');
  check(`${nombre}: si el servidor falla al abrir, lo dice y se arregla solo`, await ve(q, 'text=Sin internet') && await ve(q, pag ? 'text=Hazte socio gratis' : 'text=Crear mi cuenta') && await q.waitForFunction(() => !/Sin internet/.test(document.body.innerText), null, { timeout: 9000 }).then(() => true).catch(() => false));
}

async function sinInternet(pag, club, nombre) {
  const p = await movil({ serviceWorkers: 'allow' }), t = tel(); await alta(p, pag, 'Nora', t); const cod = tarjetaDe(t, club);
  await p.goto(W + pag + '#inicio'); await p.waitForTimeout(3500); if (club === 'supermercado') { caja(`caja_compra('${cod}',4321,'SI-${t}')`); await p.evaluate(() => Club.trae()); await p.waitForTimeout(600); } await p.context().setOffline(true); await p.goto(W + pag + '#inicio').catch(() => {}); await p.reload();
  check(`${nombre} sin internet: abre y lo dice`, await ve(p, 'text=Sin internet') && /Hola, Nora/.test(await texto(p))); await p.click('[data-codigo]:visible >> nth=0'); await p.waitForSelector('#codigo .qr svg');
  check(`${nombre} sin internet: el código se ve y se lee`, (await leer(p, '#codigo .qr > svg', ['QRCode'])).includes(cod)); await p.click('[data-cierra]');
  const rotas = await p.evaluate(() => [...document.images].filter((i) => i.offsetParent && i.getBoundingClientRect().top < innerHeight && i.complete && !i.naturalWidth).map((i) => i.src)); check(`${nombre} sin internet: el logo y las fotos de arriba se ven`, !rotas.length, rotas);
  if (club === 'kebab') { await p.goto(W + 'kebab.html#carta').catch(() => {}); check('Kebab sin internet: la carta se ve', /€/.test(await texto(p, '#pantalla'))); }
  else { await p.goto(W + '#ofertas').catch(() => {}); check('Súper sin internet: las ofertas se ven con su precio', /€/.test(await texto(p, '#pantalla [data-oferta] >> nth=0'))); await p.goto(W + '#tickets').catch(() => {}); check('Súper sin internet: la lista de tickets se ve, y dentro lo explica', await ve(p, '.fila.va:has-text("43,21")') && await p.click('.fila.va').then(() => ve(p, 'text=Necesitas internet para ver este ticket'))); }
  await p.context().setOffline(false); await p.waitForFunction(() => !/Sin internet/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {}); check(`${nombre}: al volver internet sigue dentro`, /Hola, Nora/.test(await (p.goto(W + pag + '#inicio').then(() => p.waitForTimeout(500)).then(() => texto(p)))));
  { const donde = () => p.evaluate(() => Math.round(document.querySelector('.vitr,.hero').scrollLeft)), hay = (si) => p.waitForFunction((si) => /Sin internet/.test(document.body.innerText) === si, si, { timeout: 8000 }).catch(() => {}); await p.evaluate(() => { document.querySelector('.vitr,.hero').scrollLeft = 300; }); await p.waitForTimeout(400); const a = await donde(); await p.context().setOffline(true); await hay(true); const b = await donde(); await p.context().setOffline(false); await hay(false); check(`${nombre}: si se va y vuelve internet, las ofertas de arriba se quedan donde las dejó el dedo`, a > 100 && b === a && await donde() === a, [a, b, await donde()]); }
  // lo que se queda en el móvil es solo lo de esta app, y si lo guardado es de una versión vieja, se abre y se cambia solo
  const hay = await p.evaluate(async () => { const l = []; for (const c of await caches.keys()) for (const r of await (await caches.open(c)).keys()) l.push(r.url.slice(location.origin.length + 1)); return l; }), ajeno = hay.filter((u) => (pag ? /^$|index\.html|compra\.js|mont\.|super|img\/(icon-\d|tienda|ofertas|productos|ideas)/ : /kebab|pedir\.|catalogo|rubik|img\/k\//).test(u)); check(`${nombre}: no guarda en el móvil nada de la otra app`, hay.length > 9 && !ajeno.length, [hay.length, ajeno]);
  await p.evaluate(async (pag) => { for (const n of await caches.keys()) { const c = await caches.open(n); for (const r of await c.keys()) if (r.url === location.origin + '/' + pag) await c.put(r, new Response('<title>vieja</title>', { headers: { 'Content-Type': 'text/html' } })); } }, pag); await p.reload(); const vieja = await p.title(); await p.waitForTimeout(4000); await p.reload(); check(`${nombre}: si lo guardado es de una versión vieja, se cambia solo por la nueva`, vieja === 'vieja' && await ve(p, 'text=Hola, Nora'), vieja);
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

// ---- De los móviles más pequeños a los más grandes, y tumbados: nada se corta, nada se sale y lo que va fijo abajo no tapa nada ----
const mide = () => { // con la pantalla abajo del todo
  scrollTo(0, 1e6); const caja = (e) => e.getBoundingClientRect(), hay = (s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })), fijo = hay('.nav,.nav .cod,.pie,#barra'), ultimo = hay('#pantalla *').filter((e) => !e.children.length && !e.closest('.pie'));
  return { ancho: document.documentElement.scrollWidth <= innerWidth, fijo: fijo.length > 0 && fijo.every((e) => caja(e).bottom <= innerHeight + 1 && caja(e).left >= -1 && caja(e).right <= innerWidth + 1), nadaTapado: Math.max(...ultimo.map((e) => caja(e).bottom)) <= Math.min(...fijo.map((e) => caja(e).top)) + 1,
    toque: hay('.nav button,.pie button,#barra').every((b) => b.offsetHeight >= 44 && b.offsetWidth >= 44), entero: hay('.nav button:not(.cod),.filtros button,.tk li b,.tk p span,h1:not(.solo-voz),.pie .cta,.pie .cta>*,#barra>*').every((b) => b.scrollWidth <= b.clientWidth + 1) };
};
async function tamanos(pag, nombre) {
  const neg = pag ? 'kebab' : 'supermercado', era = sql("select pedidos from negocios where id='kebab'"); if (pag) sql("update negocios set pedidos='llegar' where id='kebab'");
  const t = tel(), p = await movil(); await alta(p, pag, 'Nora', t); caja(`caja_compra('${tarjetaDe(t, neg)}',40000,'M-${t}',0,'${neg}')`);
  let tk = 0; if (!pag) { const c = tarjetaDe(t, 'supermercado'); caja(`caja_compra('${c}',5000,'MT-${t}')`); caja(`caja_ticket('MT-${t}','${JSON.stringify({ ...detalle, l: detalle.l.map((x, i) => (i ? x : { ...x, n: 'Leche entera de vaca con un nombre muy largo que no cabe en una línea' })) })}')`); tk = sql(`select id from movimientos where ticket='MT-${t}'`); }
  // al carrito, los dos platos que más hacen elegir, con todo puesto; en la lista, todas las ofertas y algo escrito a mano
  await p.evaluate((kebab) => kebab ? [...Carta.D.productos].filter((x) => x.precio != null && !Carta.agotado(x)).sort((a, b) => Carta.grupos(b).length - Carta.grupos(a).length).slice(0, 2).forEach((x) => Cesta.pon({ ref: x.ref, n: 12, op: Object.fromEntries(Carta.grupos(x).map((g) => [g.ref, Array.from({ length: g.repite ? g.max : Math.min(g.max, g.opciones.length) }, (_, i) => g.opciones[g.repite ? i % g.opciones.length : i].id)])) }))
    : (Club.D.ofertas.filter((o) => !o.cupon).forEach((o) => Lista.pon({ i: 'o' + o.id, t: o.titulo, d: o.cantidad || '', f: o.foto_url })), Lista.pon({ i: 'mano', t: 'Pan de molde sin corteza y leche para el desayuno' }), Lista.guarda()), !!pag);
  const malas = [], pantallas = ['inicio', 'premios', 'ofertas', 'cuenta', ...(pag ? ['carta', 'plato-kebab-ternera', 'plato-pack-mix', 'pedido'] : ['tickets', 'tickets-' + tk, 'lista'])];
  for (const [w, h] of [[320, 568], [360, 640], [390, 664], [430, 932], [844, 390]]) { await p.setViewportSize({ width: w, height: h });
    for (const x of pantallas) { await p.goto(W + pag + '#' + x); if (/^tickets-/.test(x)) await p.waitForSelector('.tk li'); await p.waitForFunction((x) => Club.en === x, x); await p.waitForTimeout(80); let r = await p.evaluate(mide); if (!Object.values(r).every(Boolean)) { await p.waitForTimeout(400); r = await p.evaluate(mide); } /* con el ordenador cargado tarda un poco más en pintarse */ if (!Object.values(r).every(Boolean)) malas.push([w, h, x, r]); }
    if (w > h) continue; // tumbado, las hojas y el código se bajan con el dedo
    await p.goto(W + pag + '#ofertas'); await p.click(pag ? '[data-oferta] >> nth=0' : '.of2 >> nth=0'); await p.waitForTimeout(80); const f = await p.evaluate(() => { const s = document.querySelector('.sheet'); return { cabe: s.scrollHeight <= s.clientHeight + 1, arriba: s.getBoundingClientRect().top >= 0, boton: s.querySelector('.cta').getBoundingClientRect().bottom <= innerHeight }; }); if (!f.arriba || !f.boton || !(f.cabe || pag)) malas.push([w, h, 'una oferta abierta', f]); await p.click('.sheet .cta.dos');
    await p.goto(W + pag + '#inicio'); await p.click('[data-codigo]:visible >> nth=0'); await p.waitForTimeout(80); const c = await p.evaluate(() => { const o = document.querySelector('#codigo'), q = o.querySelector('.qr > svg').getBoundingClientRect(); return { cabe: o.scrollHeight <= innerHeight + 1, qr: q.width >= 170 && q.bottom <= innerHeight, ancho: Math.round(q.width) }; }); if (!c.cabe || !c.qr) malas.push([w, h, 'código', c]); await p.click('[data-cierra]');
    await p.goto(W + pag + '#premios'); await p.click(".pr >> nth=1 >> .boton"); await p.waitForSelector('#reloj'); const k = await p.evaluate(() => { const o = document.querySelector('#codigo'); return { alto: o.scrollHeight, cabe: o.scrollHeight <= innerHeight + 1, qr: o.querySelector('.qr > svg').getBoundingClientRect().width >= 120 }; }); if (!k.cabe || !k.qr) malas.push([w, h, 'premio', k]); await p.click('[data-cierra]'); }
  if (pag) sql(`update negocios set pedidos='${era}' where id='kebab'`);
  check(`${nombre}: en cinco tamaños de móvil todo cabe, nada tapa a nada y el código entra entero`, !malas.length, JSON.stringify(malas));
  // con la letra al doble, como la pone el menú «aA» del iPhone (se la cambia al body): lo de dentro crece y la barra de abajo se sigue leyendo
  const g = await movil({ isMobile: true, hasTouch: true }), alto = () => g.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#pantalla h1,#pantalla h2')); return r.getClientRects()[0].height; }); await g.goto(W + pag + '#inicio'); if (!pag) await g.click('.ahorano'); await ve(g, '.nav button'); const antes = await alto(); await g.addStyleTag({ content: 'body{-webkit-text-size-adjust:200%}' });
  const L = await g.evaluate(() => [...document.querySelectorAll('.nav button')].map((b) => [b.innerText.trim(), b.scrollWidth - b.clientWidth])); check(`${nombre}: con la letra del móvil al doble, la barra de abajo se sigue leyendo`, await alto() > antes * 1.5 && L.length === 5 && L.every(([, x]) => x <= 1), [antes, await alto(), L]);
}

const K = ['kebab.html', 'kebab', 'Kebab'], S = ['', 'supermercado', 'Súper'];
// El botón de atrás del móvil cierra lo que hay encima y nada más: ni cambia de pantalla ni echa de la app. Y lo que se cierra con su botón no deja un «atrás» de más
async function atras() {
  const donde = (p) => p.evaluate(() => `${Club.en}${$('#mod.on') ? ' ventana' : ''}${$('#codigo').hidden ? '' : ' código'}`), espera = (p, x) => p.waitForFunction((x) => `${Club.en}${$('#mod.on') ? ' ventana' : ''}${$('#codigo').hidden ? '' : ' código'}` === x, x, { timeout: 5000 }).then(() => true, () => false);
  const vuelve = async (p, x) => { await p.waitForTimeout(80); await p.evaluate(() => history.back()); const ok = await espera(p, x); await p.waitForTimeout(150); return ok && await donde(p) === x; }; // y se queda ahí
  const p = await movil(); await alta(p, 'index.html', 'Vera', tel()); await p.evaluate(() => cerrarModal()); await espera(p, 'inicio'); await p.click('.nav [data-ve=ofertas]'); await p.click('.of2 >> nth=0'); check('Atrás: cierra la oferta y sigue en las ofertas', await espera(p, 'ofertas ventana') && await vuelve(p, 'ofertas'));
  await p.click('.nav [data-codigo]'); check('Atrás: cierra el código y sigue en la misma pantalla', await espera(p, 'ofertas código') && await vuelve(p, 'ofertas'));
  await p.click('.of2 >> nth=0'); await espera(p, 'ofertas ventana'); await p.click('#mod .cta:has-text("Cerrar")'); await espera(p, 'ofertas'); await p.waitForTimeout(420); /* antes, sería el segundo toque de quien toca dos veces «Cerrar» */ await p.click('.nav [data-codigo]'); await espera(p, 'ofertas código'); await p.click('[data-cierra]'); await espera(p, 'ofertas'); check('Atrás: lo que se cierra con su botón no cuenta, y vuelve al inicio a la primera', await vuelve(p, 'inicio'));
  await p.click('.tar [data-codigo] >> nth=0'); await espera(p, 'inicio código'); await p.reload(); await p.waitForSelector('.tar'); await p.click('.nav [data-ve=tickets]'); await espera(p, 'tickets'); check('Atrás: si se recarga con el código abierto, sigue bien', await vuelve(p, 'inicio'));
  const q = await movil(); await q.goto(W + 'kebab.html'); await q.waitForSelector('.nav [data-ve=carta]'); await q.click('.nav [data-ve=carta]'); await espera(q, 'carta'); await q.evaluate(() => modal('<h3>Prueba</h3><button class="cta" onclick="cerrarModal()" data-ve="ofertas">Ver las ofertas</button>')); await q.click('#mod .cta'); check('Atrás en el Kebab: de una ventana a otra pantalla, y vuelve a la de antes', await espera(q, 'ofertas') && await vuelve(q, 'carta'));
}

module.exports = {
  corteK: () => corte(...K), corteS: () => corte(...S), sinK: () => sinInternet(...K), sinS: () => sinInternet(...S), tamK: () => tamanos(K[0], K[2]), tamS: () => tamanos(S[0], S[2]),
  atras, rapidez: async () => { await rapidez(K[0], K[2]); await rapidez(S[0], S[2]); },
};
