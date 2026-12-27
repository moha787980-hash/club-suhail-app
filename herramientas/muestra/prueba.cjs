/* Prueba la muestra como la va a tocar el encargado: dentro de un marco cerrado, con su política de contenido y con los botones de la guía.
     node herramientas/muestra/prueba.cjs <kebab|super> <movil|ancha|todo> [carpeta de capturas]
       movil y ancha: lo importante, de principio a fin, a 390x844 y a 1280x800. todo: pasa por todas las pantallas y mira que no falte ninguna foto
     DIAS=9 node … prueba.cjs …      como si la muestra se abriera nueve días después de montarla
   Sirve lo último que haya dejado monta.mjs (ver sitios.cjs) en los puertos 8990 y 8991. Sale con error si algo no pasa. */
const { chromium } = require('playwright'), fs = require('fs'), sirve = require('./servidor-marco.cjs'), { salida } = require('./sitios.cjs');
const cual = process.argv[2], ancha = process.argv[3] === 'ancha', todo = process.argv[3] === 'todo', SITIO = `${salida}/sitio-${cual}`, FOTOS = process.argv[4] || salida + '/capturas', PUERTO = +process.env.PUERTO || 8990;
if (!/^(kebab|super)$/.test(cual) || !/^(movil|ancha|todo)$/.test(process.argv[3])) { console.error('Uso: node prueba.cjs <kebab|super> <movil|ancha|todo> [carpeta de capturas]'); process.exit(2); }
if (!fs.existsSync(SITIO + '/index.html')) { console.error(`No está montada. Primero: node ${__dirname}/monta.mjs ${cual}`); process.exit(2); }

let mal = 0, n = 0, p, F, M, T, G; const raros = [], t0 = Date.now();
const bien = (que, ok, detalle) => { if (!ok) mal++; console.log(`${ok ? 'bien ' : 'MAL  '} ${que}${ok || detalle === undefined ? '' : ' -> ' + String(detalle).replace(/\s+/g, ' ').slice(0, 300)}`); return ok; };
const foto = async (x) => todo || p.waitForTimeout(350).then(() => p.screenshot({ path: `${FOTOS}/${cual}-${ancha ? 'ancha' : 'movil'}-${String(++n).padStart(2, '0')}-${x}.png` }));
const ve = (l, ms = 6000) => l.first().waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
const texto = async (l) => (await l.first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim(), dice = () => texto(F.locator('#dice'));
const pestana = async (k) => { if (!(await F.locator('#' + k + '.se-ve').count())) await F.locator(`[data-ve=${k}]`).click(); };
const boton = async (t) => { const b = F.locator('#paso button', { hasText: t }); if (!(await ve(b))) throw new Error(`La guía no tiene el botón «${t}». Dice: ${await dice()}`); await b.first().click(); };
const espera = (ms) => p.waitForTimeout(ms);
const euros = (t) => { const m = /(\d+)(?:,(\d\d))?\s*€/.exec(t); return m ? m[1] * 100 + +(m[2] || 0) : null; };

async function kebab() {
  // ---- un pedido en el móvil ----
  await M.locator('.nav [data-ve=carta]').click(); bien('El cliente abre la carta', await ve(M.locator('[data-ve="plato-menu-kebab"]')));
  await M.locator('[data-ve="plato-menu-kebab"]').first().click(); await ve(M.locator('#fiC')); const antes = euros(await texto(M.locator('#fiC'))); await foto('plato');
  for (const g of await M.locator('.gr:has(.op[role=radio])').all()) await g.locator('.op').first().click();
  await M.locator('#fiC').click(); bien('El menú, con su carne, su pan y su bebida, va a la bolsa', await ve(M.locator('#barra')), await texto(M.locator('body')));
  await M.locator('#barra').click(); await ve(M.locator('#pN')); await foto('bolsa');
  await M.locator('#pN').fill('Marina'); await M.locator('#pT').fill('600 000 999'); await M.locator('#pC').check({ force: true }); await M.locator('#pB').click();
  bien('Pide y le sale su número', await ve(M.locator('.com-n')), await texto(M.locator('#pE'))); const numero = (await texto(M.locator('.com-n'))).replace(/\D/g, ''); await foto('pedido');
  // ---- la tienda lo cobra, lo prepara y lo entrega ----
  await espera(400); bien('La guía dice que el pedido ya está en la tienda', (await dice()).includes(numero) && /Marina/.test(await dice()), await dice());
  if (!ancha) bien('Y la pestaña de la tienda avisa', await F.locator('[data-ve=tienda] i').isVisible());
  await pestana('tienda'); const suyo = T.locator('.cm', { hasText: 'Marina' }); bien('El pedido sale en la pantalla de la tienda', await ve(suyo), await texto(T.locator('body'))); await foto('tienda');
  await boton(/código|Cobrar/); bien('Al pasar su código sale el cobro', await ve(T.locator('#coS')), await texto(T.locator('body'))); await foto('cobro'); await T.locator('#coS').click(); await espera(500);
  await pestana('movil'); bien('El móvil dice que lo están preparando', await ve(M.locator('text=/prepar/i')), await texto(M.locator('#pantalla'))); await foto('preparando'); await espera(1800); await foto('preparando-despues');
  // en una pantalla estrecha los pedidos van por pestañas: cobrar, cocina y entregar
  const toca = async (que, col) => { const b = T.locator('.cm', { hasText: 'Marina' }).locator(`[data-c^="${que}:"]`); if (!(await ve(b, 1500))) await T.locator(`[data-c="col:${col}"]`).click(); await b.first().click(); await espera(400); };
  await pestana('tienda'); await T.locator('body').evaluate(() => { window.avisos = []; const req = Api.req; Api.req = (...a) => { const r = req.apply(Api, a); if (/enviar-push/.test(a[1])) r.then((x) => avisos.push('bien ' + JSON.stringify(x)), (e) => avisos.push('mal ' + e.message)); return r; }; });
  await toca('listo', 'preparando');
  await pestana('movil'); bien('El móvil avisa: ¡Está listo!', await ve(M.locator('text=¡Está listo!')), await texto(M.locator('body'))); await foto('listo');
  await espera(2300); await foto('listo-despues'); const avisos = await T.locator('body').evaluate(() => window.avisos); bien('El aviso que manda la tienda al móvil se contesta sin error', avisos.length > 0 && avisos.every((x) => x.startsWith('bien')), JSON.stringify(avisos));
  await pestana('tienda'); await toca('da', 'listo');
  bien('La guía cuenta los puntos que ha ganado', new RegExp(`${Math.floor(antes / 100)} puntos`).test(await dice()), await dice());
  await pestana('movil'); await M.locator('.nav [data-ve=inicio]').click(); bien('Los puntos están en el móvil', await ve(M.locator('.pill', { hasText: `${Math.floor(antes / 100)} puntos` })), await texto(M.locator('.cab'))); await foto('puntos');
  // ---- el encargado cambia un precio ----
  await boton('Cambiar un precio'); bien('Gestión abre el menú que se ha pedido', await ve(G.locator('#pP'), 9000), await texto(G.locator('body'))); await foto('gestion');
  await G.locator('#pP').fill('9,75'); await G.locator('#ok').click(); await espera(700); await boton('Verlo en el móvil'); await espera(700);
  bien('El cliente ve el precio nuevo', (await texto(M.locator('#pantalla'))).includes('9,75'), await texto(M.locator('#pantalla'))); await foto('precio');
  return async () => { await M.locator('.nav [data-ve=carta]').click(); await M.locator('[data-ve="plato-menu-kebab"]').first().click(); await ve(M.locator('#fiC')); return euros(await texto(M.locator('#fiC'))) === antes; };
}

async function supermercado() {
  // ---- las cinco ofertas, sin tener cuenta ----
  const CINCO = [['Dátiles Goul-Ih', '3,99'], ['Dátil a granel', '2,50'], ['Yerba Mate Playadito', '6,50'], ['Caja Roja Nestlé', '6,95'], ['Asad negro', '19,99']];
  bien('El móvil empieza por «Crea tu cuenta»', await ve(M.locator('#fEntrar #aN'))); await M.locator('.ahorano').click();
  const ofertas = () => M.locator('#pantalla .of2').evaluateAll((l) => l.map((x) => (x.querySelector('.pt') ? x.querySelector('.pt').getAttribute('aria-label') + ' ' : '') + x.innerText.replace(/\s+/g, ' ')));
  await M.locator('.nav [data-ve=ofertas]').click(); await ve(M.locator('.of2')); const of = await ofertas();
  bien('En el móvil están las cinco ofertas, con su precio, y ninguna más', of.length === 5 && CINCO.every(([t, e]) => of.some((x) => x.toLowerCase().includes(t.toLowerCase()) && x.includes(e))), of.join(' | ')); await foto('ofertas');
  // ---- se crea la cuenta ----
  await M.locator('.nav [data-ve=inicio]').click(); await M.locator('[data-ve=entrar]').first().click(); await M.locator('[data-alta=nueva]').click();
  await M.locator('#aN').fill('Marina'); await M.locator('#aT').fill('600 000 999'); await M.locator('#aC').check({ force: true }); await foto('alta'); await M.locator('#fEntrar .cta').click();
  bien('Se crea la cuenta y sale su tarjeta', await ve(M.locator('text=Ya eres socio')), await texto(M.locator('body'))); await foto('socio'); await espera(500);
  bien('La guía dice que ya está en la caja', /Marina ya está en tu caja/.test(await dice()), await dice());
  await boton('Ver la caja'); bien('Sale en la lista de clientes de la caja', await ve(T.locator('.overlay', { hasText: 'Marina' }), 9000), await texto(T.locator('.overlay'))); await foto('caja-socios');
  // ---- se cobra una compra ----
  await boton('Pasar su código'); await espera(900); await pestana('tienda'); bien('La caja la reconoce por su código', await ve(T.locator('body', { hasText: 'Marina' })) && /Marina/.test(await dice()), await dice()); await foto('caja-codigo');
  await boton(/Meter/); await espera(500); bien('La compra está en la caja', /50,42/.test(await texto(T.locator('body'))), await texto(T.locator('body'))); await foto('caja-compra');
  await T.locator('#payCash').click(); await ve(T.locator('#cashOk')); await foto('caja-cobro'); await T.locator('#cashOk').click(); await espera(1800);
  bien('La guía dice los puntos que ha ganado', /Marina ha ganado 10 puntos/.test(await dice()), await dice()); await foto('caja-cobrada');
  await boton('Ver el ticket'); await espera(600); const tk = await texto(M.locator('#pantalla')); bien('El ticket llega al móvil con todo', /Asad negro/.test(tk) && /50,42/.test(tk) && /10/.test(tk), tk); await foto('ticket');
  await M.locator('.nav [data-ve=inicio]').click(); bien('Y los puntos', (await texto(M.locator('.tar .n b'))) === '10', await texto(M.locator('.tar'))); await foto('puntos');
  // ---- una tarjeta que no es de la tienda ----
  await pestana('tienda'); if (await F.locator('#haz2', { hasText: 'Uno que no es tuyo' }).isVisible()) { await F.locator('#haz2').click(); await espera(900); await foto('caja-ajena'); bien('La caja no da por buena una tarjeta que no es suya', !(await T.locator('body', { hasText: 'Marina' }).count()) || /no/i.test(await texto(T.locator('.overlay, .toast')))); }
  // ---- Gestión: la compra está allí, y una oferta se cambia ----
  await pestana('gestion'); bien('En Gestión sale la compra de hoy', await ve(G.locator('text=Marina'), 9000), await texto(G.locator('body'))); await foto('gestion');
  await boton('Cambiar una oferta'); await G.locator('[data-e]').first().click(); await G.locator('#mod #pn').fill('18,50 €'); await foto('gestion-oferta'); await G.locator('#mod #ok').click(); await espera(700);
  await boton('Verlo en el móvil'); await espera(500); const l = await ofertas(); bien('La oferta cambiada sale en el móvil, y siguen siendo cinco', l.length === 5 && l.some((x) => /asad/i.test(x) && x.includes('18,50')), l.join(' | ')); await foto('oferta');
  // ---- y otras dos se quitan, confirmándolo: una de las que se ponen en Gestión y una de las que vienen de la caja ----
  await pestana('gestion'); await ve(G.locator('[data-q]')); const cuantas = await G.locator('[data-q], [data-no]').count(); bien('En Gestión también son cinco', cuantas === 5, cuantas); let quedan = 5;
  for (const x of ['[data-q]', '[data-no]']) {
    await pestana('gestion'); await G.locator(x).first().click(); const t = await texto(G.locator('#mod.on h3')), que = (/«(.+)»/.exec(t) || [])[1] || '?'; bien(`Quitar «${que}» pide confirmarlo`, /^Quitar/.test(t) && await ve(G.locator('#mod.on #ok')), await texto(G.locator('#mod'))); await foto('gestion-quitar');
    await G.locator('#mod.on #ok').click(); await espera(700); await boton('Verlo en el móvil'); await espera(500); const q = await ofertas(); quedan--; bien('Y ya no sale en el móvil', q.length === quedan && !q.some((y) => y.includes(que)), q.join(' | ')); await foto('oferta-quitada');
  }
  await pestana('tienda'); return async () => { if (!(await ve(M.locator('#fEntrar #aN')))) return false; await M.locator('.ahorano').click(); await M.locator('.nav [data-ve=ofertas]').click(); await ve(M.locator('.of2')); const z = await ofertas(); return z.length === 5 && z.some((x) => /asad/i.test(x) && x.includes('19,99')); };
}

// ---------- Todas las pantallas, una detrás de otra ----------
async function todas() {
  const visto = { movil: 0, gestion: 0, tienda: 0 }, malas = [];
  // dentro de la pantalla: espera a que se pinte y a sus fotos, y dice qué ve mal y a dónde se puede ir desde ella
  const mira = (L) => L.locator('body').evaluate(async (b) => {
    const espera = (ms) => new Promise((si) => { setTimeout(si, ms); }), fin = Date.now() + 2500, faltan = () => [...document.images].filter((i) => i.getAttribute('src') && !i.complete).length; await espera(90);
    for (const i of document.images) i.loading = 'eager'; while (Date.now() < fin && (faltan() || /Cargando/.test(b.innerText))) await espera(50);
    const rotas = [...document.images].filter((i) => i.getAttribute('src') && i.complete && !i.naturalWidth && i.offsetWidth).map((i) => 'foto rota ' + i.getAttribute('src')), raro = /.{0,30}(\bundefined\b|\bNaN\b|\[object|\bnull\b).{0,30}/.exec(b.innerText), de = document.scrollingElement;
    return { mal: [...new Set(rotas), ...(raro ? ['pone «' + raro[0] + '»'] : []), ...(/Cargando/.test(b.innerText) ? ['se queda cargando'] : []), ...(de.scrollWidth > innerWidth + 1 ? [`se sale: ${de.scrollWidth} de ${innerWidth}`] : [])],
      ve: [...document.querySelectorAll('[data-ve]')].map((x) => x.dataset.ve), ir: [...document.querySelectorAll('#tabs [data-t], [data-ir], [data-cli], [data-g^="ir:"]')].map((x) => x.dataset.t || x.dataset.ir || (x.dataset.cli ? 'cliente-' + x.dataset.cli : x.dataset.g.slice(3))), paginas: [...document.querySelectorAll('a[href]')].map((x) => x.getAttribute('href')).filter((x) => /^[\w-]+\.html$/.test(x)) };
  });
  const sigue = async (k, L, primera, lleva, sale, tope) => {                               // de una pantalla a todas las que se llega desde ella; de cada clase, las que diga «tope»
    const cola = [primera], ya = new Set(cola), clases = {}; await pestana(k);
    while (cola.length) {
      const x = cola.shift(); await L.locator('body').evaluate(lleva, x); const r = await mira(L); visto[k]++; for (const m of r.mal) malas.push(`${k} ${x}: ${m}`);
      for (const f of r.paginas) if (!fs.existsSync(`${SITIO}/app/${f}`) && !/^(index|kebab|caja|admin)\.html$/.test(f)) malas.push(`${k} ${x}: lleva a ${f} y no está`);
      for (const y of r[sale]) { const c = y.split('-')[0]; if (!ya.has(y) && y && (y === c || (clases[c] = (clases[c] || 0) + 1) <= tope)) { ya.add(y); cola.push(y); } }
    }
  };
  const aGestion = (_, x) => { Gestion.ir(x); }, movil = (tope) => sigue('movil', M, 'inicio', (_, x) => { Club.ve(x); }, 've', tope);
  await movil(2); const sinCuenta = visto.movil;                                            // primero sin cuenta, y luego con ella
  await M.locator('body').evaluate(() => { Club.ve('entrar'); }); const nueva = M.locator('[data-alta=nueva]'); if (await nueva.count()) await nueva.click();
  await M.locator('#aN').fill('Marina'); await M.locator('#aT').fill('600 000 999'); await M.locator('#aC').check({ force: true }); await M.locator('#fEntrar .cta').click(); bien('Se crea una cuenta', await ve(M.locator('text=/Ya eres socio|Hola, Marina/')), await texto(M.locator('body'))); await espera(600);
  await M.locator('body').evaluate(() => { cerrarModal(); }); await movil(400); bien(`El móvil: ${sinCuenta} pantallas sin cuenta y ${visto.movil - sinCuenta} con ella`, visto.movil - sinCuenta > (cual === 'kebab' ? 8 : 5), visto.movil);      // la del súper no tiene productos: inicio, ofertas, tickets, premios, lista y cuenta
  await sigue('gestion', G, 'hoy', aGestion, 'ir', 12); bien(`Gestión: ${visto.gestion} pantallas`, visto.gestion > 12, visto.gestion);
  await pestana('tienda'); for (const b of cual === 'kebab' ? await T.locator('[data-tab]').all() : []) { await b.click(); visto.tienda++; for (const m of (await mira(T)).mal) malas.push('tienda: ' + m); } if (cual === 'kebab') bien(`La tienda: ${visto.tienda} pantallas`, visto.tienda > 2, visto.tienda);
  bien('Ninguna se queda a medias, sin foto ni más ancha que el móvil', !malas.length, malas.join(' | '));
}

(async () => {
  fs.mkdirSync(FOTOS, { recursive: true }); for (const f of fs.readdirSync(FOTOS)) if (f.startsWith(`${cual}-${ancha ? 'ancha' : 'movil'}-`) && !todo) fs.unlinkSync(`${FOTOS}/${f}`);
  const s = await sirve(SITIO, PUERTO), b = await chromium.launch(), reloj = setTimeout(() => { console.log('MAL   Ha pasado un minuto'); process.exit(1); }, 58000);
  const c = await b.newContext({ viewport: ancha ? { width: 1280, height: 800 } : { width: 390, height: 844 }, isMobile: !ancha, hasTouch: !ancha, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
  await c.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^http/.test(u.protocol), (r) => r.abort());                     // lo que se pruebe no sale a internet
  p = await c.newPage(); if (process.env.DIAS) await p.clock.install({ time: Date.now() + process.env.DIAS * 864e5 }); p.setDefaultTimeout(8000); p.on('pageerror', (e) => raros.push('error: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') raros.push('consola: ' + m.text()); });
  p.on('request', (r) => { if (!/^(blob:|data:|http:\/\/(localhost|127\.0\.0\.1):)/.test(r.url())) raros.push('sale fuera: ' + r.url().slice(0, 90)); }); p.on('dialog', (d) => { raros.push('ventana del navegador: ' + d.message()); d.dismiss(); });
  try {
    await p.goto(s.url); F = p.frameLocator('#artifact'); M = F.frameLocator('#movil iframe'); T = F.frameLocator('#tienda iframe'); G = F.frameLocator('#gestion iframe');
    bien('Abre', await ve(F.locator('#empezar'), 25000), await texto(F.locator('#entrada'))); await foto('entrada'); await F.locator('#empezar').click(); await espera(800); await foto('inicio');
    const cabe = await F.locator('main').evaluate((m) => [...m.querySelectorAll('section.se-ve')].every((x) => { const r = x.getBoundingClientRect(); return r.width > 300 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; })); bien('Las pantallas caben enteras', cabe);
    const comoAntes = await (todo ? todas : cual === 'kebab' ? kebab : supermercado)();
    // ---- empezar de cero ----
    if (!todo) { await F.locator('#ayuda').click(); await F.locator('#cero').click(); await foto('ayuda'); await F.locator('#si').click(); await F.locator('#entrada').waitFor({ state: 'hidden' }); await espera(900);
    bien('Empezar de cero deja todo como al principio', await comoAntes(), await texto(M.locator('body'))); await foto('de-cero'); }
  } catch (e) { bien('El recorrido entero', false, e.message.split('\n').slice(0, 3).join(' ')); await foto('fallo').catch(() => {}); }
  bien('Sin errores ni nada que salga fuera', !raros.length, [...new Set(raros)].join(' | ')); bien('No falta ningún archivo', !s.faltan.length, s.faltan.join(', '));
  const usa = [...s.pedidos.keys()]; if (process.env.USO) fs.writeFileSync(process.env.USO, JSON.stringify(usa));
  console.log(`${mal ? mal + ' MAL' : 'Todo bien'} en ${((Date.now() - t0) / 1000).toFixed(0)} s.${todo ? '' : ' Capturas en ' + FOTOS}`); clearTimeout(reloj); await b.close(); s.cierra(); process.exit(mal ? 1 : 0);
})();
