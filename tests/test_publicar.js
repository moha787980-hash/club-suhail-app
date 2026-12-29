/* El día de publicar: se quita la web que está puesta (la de la rama main) y se pone esta. Aquí se comprueba lo que ve quien ya tenía la app en el móvil,
   quien la estaba abriendo en ese momento y quien entra por primera vez, y que se puede volver atrás.
   1) con la de ANTES, una clienta se hace socia y compra   2) se pone la NUEVA y sigue dentro, con sus puntos   3) se vuelve a la de antes y también
   Uso: sh tests/test_publicar.sh [solo] */
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const BD = process.env.BD || 'club', W = `http://localhost:${process.env.PUERTO || 8788}/`, [ANTES, NUEVA, SITIO] = process.argv.slice(2), SOLO = process.env.SOLO === 'solo';
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', BD, '-Atqc', q]).toString().trim();
const caja = (q) => sql(`begin;set local request.jwt.claim.role='service_role';select ${q};commit`);
const pon = (d) => { fs.rmSync(SITIO, { force: true }); fs.symlinkSync(d, SITIO); };
let mal = 0; const check = (n, ok, x) => { console.log(ok ? '  OK  ' : '  FALLO', n, ok ? '' : x ?? ''); if (!ok) mal++; };
const TEL = '600123123', puntos = () => sql(`select puntos from clientes where telefono='${TEL}' and club='supermercado'`);
(async () => {
  pon(ANTES); const nav = await chromium.launch(), err = [];
  const movil = async (op = {}) => { const c = await nav.newContext({ viewport: { width: 390, height: 760 }, ...op }), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => err.push(p.url() + ' ' + e.message)); return p; };
  const cual = (p) => p.evaluate(() => (document.querySelector('meta[name=prueba]') || {}).content), va = async (p, dir = '', t = 1500) => { await p.goto('about:blank'); await p.goto(W + dir); await p.waitForTimeout(t); };
  const hola = (p) => p.evaluate(() => (/Hola, Lucía/.test(document.body.innerText) ? document.querySelector('.puntos .n b').innerText.trim() : document.body.innerText.slice(0, 200)));
  // ---- con la que está puesta ----
  const p = await movil(); await p.goto(W + '#super'); await p.fill('#aN', 'Lucía'); await p.fill('#aT', TEL); await p.check('#aC'); await p.click('#fEntrar .cta'); await p.waitForSelector('text=Ya eres socio');
  const cod = sql(`select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='${TEL}'`); caja(`caja_compra('${cod}',40000,'V1')`); await p.evaluate(() => navigator.serviceWorker.ready); await va(p, '', 3500);
  check('con la web que está puesta, una clienta se hace socia y ve sus puntos', await cual(p) === 'antes' && await hola(p) === puntos() && +puntos() > 0, [await cual(p), await hola(p), puntos()]);
  // dos que la tienen abierta sin cuenta: en el navegador de siempre y en el que abre WhatsApp en el iPhone, que no guarda la app
  const abiertas = []; for (const op of [{}, { serviceWorkers: 'block' }]) { const o = await movil(op); await o.goto(W); await o.waitForTimeout(800); abiertas.push(o); }
  const kb = await movil(); await kb.goto(W + 'kebab.html'); await kb.waitForTimeout(1500); const pronto = /llega pronto/.test(await kb.innerText('body'));
  // ---- se publica la nueva ----
  pon(NUEVA);
  // recargan en ese momento: el navegador guarda aún el código de antes, y con él la página nueva no arranca
  const van = []; for (const o of abiertas) { await o.reload(); await o.waitForTimeout(1200); for (const s of ['.bot .cta >> nth=0', '.ahorano', '.nav [data-ve=ofertas]']) if (await o.locator(s).filter({ visible: true }).count()) { await o.locator(s).first().click(); await o.waitForTimeout(500); } van.push([await cual(o), await o.locator('.nav [data-ve=ofertas][aria-current=page]').count()]); await o.context().close(); }
  check('a quien la recarga justo al publicarla le funcionan los botones', van.every(([, n]) => n === 1), van); console.log('        ven la de:', van.map(([v]) => v).join(' y '));
  let veces = 0; while (veces < 3 && await cual(p) !== 'nueva') { veces++; await va(p, '', 3500); }
  check('quien ya la tenía ve la nueva sin volver a entrar, con sus mismos puntos', await cual(p) === 'nueva' && await hola(p) === puntos(), [await cual(p), await hola(p), puntos()]); console.log(`        la ve a la ${veces}ª vez que la abre`);
  caja(`caja_compra('${cod}',5000,'V2')`); await va(p); check('y en la nueva le siguen sumando las compras', await hola(p) === puntos(), [await hola(p), puntos()]);
  // ---- quien entra por primera vez, y quien un día usó la del Kebab ----
  const entra = async (lado, dir = '') => { const o = await movil({ serviceWorkers: 'block' }); if (lado) await o.addInitScript((l) => localStorage.getItem('clubSuhail.lado') || localStorage.setItem('clubSuhail.lado', l), lado); const r = await o.goto(W + dir); await o.waitForTimeout(1200);
    const v = { http: r.status(), url: o.url().replace(W, ''), portada: await o.locator('#portada').filter({ visible: true }).count(), kebab: await o.locator('a[href*=kebab]').count(), texto: (await o.innerText('body')).replace(/\s+/g, ' ').slice(0, 300) }; await o.context().close(); return v; };
  const a = await entra(), b = await entra('kebab'), c = await entra('', '#super'), k = await entra('', 'kebab.html'), pr = await entra('', 'privacidad-kebab.html');
  check('quien entra por primera vez ve la portada, y el que viene del cartel, «Crea tu cuenta»', a.portada === 1 && c.portada === 0 && /Crea tu cuenta/.test(c.texto), [a, c]);
  if (SOLO) { check('solo el súper: nada lleva a la app del Kebab, y a quien un día la usó le sale la portada', !a.kebab && !b.kebab && !c.kebab && b.portada === 1 && !/kebab/.test(b.url), [a, b, c]);
    check('la dirección del Kebab abre la carta, y sus páginas legales, sin datos, no están', /¿Qué te apetece\?/.test(k.texto) && !/llega pronto|FALTA/.test(k.texto) && pr.http === 404, [k, pr.http]);
    // la tarjeta es la de HioPOS: su botón sale al poner el enlace en Gestión, y sin él no se nombra
    const T = 'https://hiopos.example/alta?data=%3D%3DwM9', o = await movil({ serviceWorkers: 'block' }), lee = async () => { const r = []; for (const h of ['inicio', 'tarjeta', 'cuenta']) { await o.goto('about:blank'); await o.goto(W + 'kebab.html#' + h); await o.waitForSelector('#pantalla h1'); await o.waitForTimeout(900); r.push([await o.locator('#pantalla a:has-text("Hacerme la tarjeta")').evaluateAll((l) => l.map((x) => x.href).join()), /tarjeta/i.test(await o.innerText('body'))]); } return r; };
    sql("update negocios set pedidos='kiosco', suma_puntos=false, enlaces=enlaces-'tarjeta' where id='kebab'"); const sin = await lee(); sql(`update negocios set enlaces=enlaces||'{"tarjeta":"${T}"}' where id='kebab'`); const con = await lee();
    check('la tarjeta del Kebab: sin enlace no se nombra, y con él, su botón lleva allí', sin.every(([u, t]) => !u && !t) && con[0][0] === T && con[1][0] === T && con[2][1], [sin, con]); await o.context().close(); }
  else { check('las dos: desde la portada se va a la del Kebab, y quien usaba esa vuelve a ella', a.kebab === 1 && /^kebab\.html/.test(b.url) && !/llega pronto/.test(k.texto) && pr.http === 200, [a, b, k, pr.http]);
    let n = 0, ya = false; while (n < 3 && !ya) { n++; await va(kb, 'kebab.html', 3500); ya = await cual(kb) === 'nueva' && !/llega pronto/.test(await kb.innerText('body')) && await kb.locator('.nav [data-ve=carta]').filter({ visible: true }).count() === 1; } check(`quien miró la del Kebab${pronto ? ' cuando ponía «llega pronto»' : ' antes'} ve la nueva`, ya, (await kb.innerText('body')).slice(0, 200)); }
  // ---- marcha atrás ----
  await p.waitForTimeout(2500); pon(ANTES); veces = 0; while (veces < 4 && await cual(p) !== 'antes') { veces++; await p.goto('about:blank'); await p.waitForTimeout(3000); await p.goto(W); await p.waitForTimeout(1500); }   // entre una vez y otra la cierra un rato: la versión que está abierta termina lo que hace antes de dejar paso a la otra
  check('si se vuelve a la web de antes, sigue dentro y con sus puntos', await cual(p) === 'antes' && await hola(p) === puntos(), [await cual(p), await hola(p), puntos()]); console.log(`        vuelve a la ${veces}ª vez que la abre`);
  check('sin errores', !err.length, err); await nav.close(); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('  FALLO', e.message); process.exit(1); });
