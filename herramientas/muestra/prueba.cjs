/* Prueba la muestra como la va a tocar el encargado: dentro de un marco cerrado, con su política de contenido y con los botones de la guía.
     node herramientas/muestra/prueba.cjs <kebab|super> <movil|ancha|todo> [carpeta de capturas]
       movil y ancha: lo importante, de principio a fin, a 390x844 y a 1280x800. todo: pasa por todas las pantallas y mira que no falte ninguna foto
     DIAS=9 node … prueba.cjs …      como si la muestra se abriera nueve días después de montarla
     CERRADO=1 node … prueba.cjs …   con el marco cerrado del todo (ver servidor-marco.cjs)
   Sirve lo último que haya dejado monta.mjs (ver sitios.cjs) en los puertos 8990 y 8991. Sale con error si algo no pasa. */
const { chromium } = require('playwright'), fs = require('fs'), sirve = require('./servidor-marco.cjs'), { salida } = require('./sitios.cjs');
const cual = process.argv[2], ancha = process.argv[3] === 'ancha', todo = process.argv[3] === 'todo', SITIO = `${salida}/sitio-${cual}`, FOTOS = process.argv[4] || salida + '/capturas', PUERTO = +process.env.PUERTO || 8990;
if (!/^(kebab|super)$/.test(cual) || !/^(movil|ancha|todo)$/.test(process.argv[3])) { console.error('Uso: node prueba.cjs <kebab|super> <movil|ancha|todo> [carpeta de capturas]'); process.exit(2); }
if (!fs.existsSync(SITIO + '/index.html')) { console.error(`No está montada. Primero: node ${__dirname}/monta.mjs ${cual}`); process.exit(2); }

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';       // el encargado la abre en su iPhone, y la app no dice lo mismo en cada móvil
let mal = 0, n = 0, p, F, M, T, G; const raros = [], t0 = Date.now();
const bien = (que, ok, detalle) => { if (!ok) mal++; console.log(`${ok ? 'bien ' : 'MAL  '} ${que}${ok || detalle === undefined ? '' : ' -> ' + String(detalle).replace(/\s+/g, ' ').slice(0, 300)}`); return ok; };
const foto = async (x) => todo || p.waitForTimeout(350).then(() => p.screenshot({ path: `${FOTOS}/${cual}-${ancha ? 'ancha' : 'movil'}-${String(++n).padStart(2, '0')}-${x}.png` }));
const ve = (l, ms = 6000) => l.first().waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);
const texto = async (l) => (await l.first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim(), dice = () => texto(F.locator('#dice'));
const pestana = async (k) => { if (!(await F.locator('#' + k + '.se-ve').count())) await F.locator(`[data-ve=${k}]`).click(); };
const boton = async (t) => { const b = F.locator('#paso button', { hasText: t }); if (!(await ve(b))) throw new Error(`La guía no tiene el botón «${t}». Dice: ${await dice()}`); await b.first().click(); };
const espera = (ms) => p.waitForTimeout(ms);
const euros = (t) => { const m = /(\d+)(?:,(\d\d))?\s*€/.exec(t); return m ? m[1] * 100 + +(m[2] || 0) : null; };
// ¿Lleva el logo la foto de la tarjeta? En la del Kebab lo demás es blanco y negro, y en la del súper, rojo: si donde va el logo no hay azul, ha salido sin él
const conLogo = () => M.locator('.lafoto').evaluate(async (i) => {
  await i.decode(); const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = i.naturalWidth; c.height = i.naturalHeight; x.drawImage(i, 0, 0);
  const d = x.getImageData(0, 0, c.width, 300).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 2] - d[k] > 40) n++; return n > 5000 ? 'sí' : `no: ${n} puntos azules`;
});
const guardaLaFoto = async () => {
  await boton('Guardarla'); bien('La foto de la tarjeta sale en grande', await ve(M.locator('.lafoto'), 9000), await texto(M.locator('#mod'))); const logo = await conLogo(); bien('Y con su logo', logo === 'sí', logo); await espera(150); await foto('foto');
  bien('La guía dice cómo se guarda en la app de verdad', (ancha ? /se descarga sola/ : /«Guardar imagen»/).test(await dice()), await dice()); await boton('Seguir'); bien('Y se cierra', await M.locator('.lafoto').waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false)); await espera(250);
};

async function kebab() {
  const M1 = M.locator('#pantalla'), alMovil = async () => { await boton('Verlo en el móvil'); await espera(600); };
  // ---- elegir en el móvil, con el dedo ----
  bien('La guía empieza por elegir un menú', /^Elige un menú/.test(await dice()), await dice());
  await M.locator('.nav [data-ve=carta]').click(); bien('El cliente abre la carta', await ve(M.locator('[data-ve="plato-menu-kebab"]')));
  await M.locator('[data-ve="plato-menu-kebab"]').first().click(); await ve(M.locator('#fiC')); const antes = euros(await texto(M.locator('#fiC'))); await espera(150); await foto('plato');
  bien('La guía le acompaña: que toque la carne, el pan y la bebida', /la carne, el pan y la bebida/.test(await dice()), await dice());
  for (const g of await M.locator('.gr:has(.op[role=radio])').all()) await g.locator('.op').first().click();
  await espera(200); bien('Y cuando está elegido, que toque «Añadir»', /«Añadir»/.test(await dice()), await dice());
  await M.locator('#fiC').click(); bien('Queda en «Mi pedido», abajo', await ve(M.locator('#barra', { hasText: 'Mi pedido' })), await texto(M.locator('body')));
  await M.locator('#barra').click(); const kio = M.locator('.cta[data-ve=kiosco]'); bien('Y dentro está «Ya estoy en el kiosco»', await ve(kio) && /Ya estoy en el kiosco/.test(await texto(kio)), await texto(M1)); await espera(150); await foto('mi-pedido');
  // ---- delante del kiosco ----
  await kio.click(); await ve(M.locator('.kl')); const lista = await texto(M1); await espera(150); await foto('kiosco');
  bien('Delante del kiosco lleva la lista de lo que tiene que tocar, con lo que ha elegido', /Menú kebab/.test(lista) && /Pita/.test(lista) && /0 de 1/.test(lista), lista);
  bien('Y le dice que la app no ha pedido nada: pide y paga él allí', /no ha pedido nada/.test(lista) && /en el kiosco/i.test(lista), lista);
  await M.locator('.kl').first().click(); await espera(500); bien('Marca lo que ya ha tocado', /1 de 1/.test(await texto(M1)), await texto(M1)); await foto('marcado');
  await M.locator('#kB').click(); const repite = M.locator('[data-p^="repite:"]'); bien('«Ya he pedido» lo deja en Mis pedidos', await ve(repite) && /Menú kebab/.test(await texto(M1)), await texto(M1)); await espera(500); await foto('mis-pedidos');
  bien('La guía dice que se puede repetir otro día', /repetirlo/.test(await dice()), await dice()); await repite.first().click(); bien('Y al repetirlo vuelve a estar todo elegido', await ve(M.locator('.li', { hasText: 'Pita' })), await texto(M1)); await espera(200);
  // ---- la tarjeta, que es lo que ve quien lee el QR del cartel. Desde aquí, con los botones de la guía ----
  bien('Ahora toca la tarjeta: lo que sale al leer el QR del cartel', /tarjeta.*QR del cartel/.test(await dice()), await dice()); await boton('Verlo'); bien('Se abre «Tu tarjeta, gratis»', await ve(M.locator('#fEntrar #aN')) && /Tu tarjeta, gratis/.test(await texto(M1)), await texto(M1)); await espera(150); await foto('hacerse-la-tarjeta');
  await boton('Rellenarlo'); await boton('Crear mi tarjeta'); bien('Se crea y sale su tarjeta', await ve(M.locator('text=Ya tienes tu tarjeta'), 9000), await texto(M.locator('body'))); await espera(500);
  const numero = await M.locator('body').evaluate(() => Club.numero), suma = [...numero].reduce((s, x, i) => s + x * (i % 2 ? 3 : 1), 0); bien('Con un número como los del kiosco', /^963\d{10}$/.test(numero) && suma % 10 === 0, numero); await foto('tarjeta');
  bien('La guía ya sabe que la tiene, y falta guardarla', /^Marina ya tiene su tarjeta/.test(await dice()), await dice()); await guardaLaFoto(); await espera(300); await foto('su-tarjeta');
  // ---- algo se acaba: se marca en la tienda y sale en el móvil ----
  if (!ancha) await boton('Ir a la tienda'); await espera(300); bien('La tienda solo tiene lo que se acaba y buscar una tarjeta', (await T.locator('[data-tab]').allInnerTexts()).join() === 'Agotado,Tarjetas', (await T.locator('[data-tab]').allInnerTexts()).join());
  await boton('Las alitas'); await ve(T.locator('#aHoy')); await espera(250); await foto('tienda-alitas'); await boton('Se ha acabado'); const alitas = T.locator('[data-c="ago:alitas"]').first(); bien('En la tienda salen agotadas', await ve(T.locator('[data-c="ago:alitas"]', { hasText: 'Agotado por hoy' })), await texto(alitas));
  await espera(300); if (!ancha) bien('La pestaña del cliente avisa de que hay algo nuevo', await F.locator('[data-ve=movil] i').isVisible()); await foto('tienda-agotado');
  await alMovil(); bien('En el móvil las alitas salen agotadas, y no se pueden añadir', /Alitas/.test(await texto(M1)) && /Se ha acabado por hoy/.test(await texto(M1)) && !(await M.locator('#fiC').isVisible()), await texto(M1)); await foto('movil-agotado');
  await pestana('tienda'); await alitas.click(); await T.locator('#aSi').click(); await espera(500); bien('Si vuelve a haber, se quita igual', /no sale agotado/.test(await dice()), await dice()); await alMovil(); bien('Y en el móvil se pueden volver a añadir', await ve(M.locator('#fiC')), await texto(M1));
  // ---- un precio ----
  await boton('Cambiarlo'); bien('Gestión abre el precio del menú kebab', await ve(G.locator('#pP'), 9000), await texto(G.locator('body'))); await espera(300); await foto('gestion-precio'); const nuevo = euros(await texto(F.locator('#haz')));
  await boton(/^Poner/); await boton(/^Guardar$/); await espera(900); await alMovil(); bien('El cliente ve el precio nuevo', nuevo > antes && euros(await texto(M.locator('#fiC'))) === nuevo, await texto(M1)); await foto('movil-precio');
  // ---- quién da la tarjeta ----
  await boton('Ver dónde'); await ve(G.locator('#tmP')); await espera(300); const tm = await texto(G.locator('#tmP')); bien('Gestión: «La tarjeta en el móvil» la da la app, y queda un número menos', /La tarjeta en el móvil/.test(tm) && /La da la app/.test(tm) && /89/.test(tm), tm); await foto('gestion-tarjeta');
  await boton('Verlo'); const modo = async (x) => { await G.locator(`#mod.on [name=tm][value=${x}]`).check(); }; await ve(G.locator('#mod.on [name=tm]')); await espera(250); bien('Se elige entre tres: solo la de plástico, el kiosco o la app', (await G.locator('#mod.on [name=tm]').count()) === 3, await texto(G.locator('#mod.on'))); await foto('gestion-quien-la-da');
  await modo('kiosco'); await G.locator('#tmE').fill('https://example.com/tarjeta'); await G.locator('#mod.on #ok').click(); await G.locator('#mod.on button.cta', { hasText: /^Cambiar$/ }).click(); await espera(700); await alMovil();
  const enlace = M1.locator('a', { hasText: 'Hacerme la tarjeta' }); bien('Con el enlace del kiosco, a un cliente nuevo el botón le lleva allí', await ve(enlace) && (await enlace.first().getAttribute('href')) === 'https://example.com/tarjeta', await texto(M1)); await foto('movil-enlace'); await boton('Seguir');
  await pestana('gestion'); await G.locator('#tmC').click(); await modo('app'); await G.locator('#mod.on #ok').click(); await G.locator('#mod.on button.cta', { hasText: 'Ya están en el kiosco' }).click(); await espera(700); await alMovil(); bien('Y si la da la app, se apunta aquí', await ve(M.locator('#fEntrar #aN')), await texto(M1));
  // ---- y en Gestión no hay nada que con el kiosco no existiría ----
  await pestana('gestion'); await G.locator('body').evaluate(() => { Gestion.ir('hoy'); }); await ve(G.locator('text=Últimos que se han apuntado')); const hoy = await texto(G.locator('body')); bien('Gestión, hoy: Marina se ha apuntado, y ni pedidos ni dinero ni puntos', /Marina/.test(hoy) && !/€|\d+ (puntos?|pedidos?)\b/.test(hoy), hoy); await foto('gestion-hoy');
  await pestana('movil'); await espera(200); if (!(await F.locator('#haz', { hasText: 'Empezar de cero' }).isVisible())) { await boton('Rellenarlo'); await boton('Crear mi tarjeta'); await ve(M.locator('text=Ya tienes tu tarjeta'), 9000); await espera(400); }      // la del cliente nuevo
  bien('Al final, la guía ofrece empezar de cero', /Ya lo has visto todo/.test(await dice()), await dice()); await foto('final');
  return async () => {
    const guia = await dice(), sin = await ve(M.locator('.cab', { hasText: 'Hacerme la tarjeta' })), si = await T.locator('[data-c="ago:alitas"]').innerText().catch(() => 'aún no'); await M.locator('.nav [data-ve=carta]').click(); await M.locator('[data-ve="plato-menu-kebab"]').first().click(); await ve(M.locator('#fiC'));
    return /^Elige un menú/.test(guia) && sin && !/Agotado/.test(si) && euros(await texto(M.locator('#fiC'))) === antes;
  };
}

async function supermercado() {
  // ---- las cinco ofertas, sin tener cuenta ----
  const CINCO = [['Dátiles Goul-Ih', '3,99'], ['Dátil a granel', '2,50'], ['Yerba Mate Playadito', '6,50'], ['Caja Roja Nestlé', '6,95'], ['Asad negro', '19,99']];
  bien('El móvil empieza por la portada roja, sin el enlace al Kebab', await ve(M.locator('#portada')) && /^Crear mi cuenta Ya soy socio Ver las ofertas$/.test(await texto(M.locator('#portada'))), await texto(M.locator('#portada'))); await foto('portada');
  await M.locator('#portada').getByText('Crear mi cuenta').click(); bien('De ahí se va a «Crea tu cuenta»', await ve(M.locator('#fEntrar #aN'))); await M.locator('.ahorano').click();
  const ofertas = () => M.locator('#pantalla .of2').evaluateAll((l) => l.map((x) => (x.querySelector('.pt') ? x.querySelector('.pt').getAttribute('aria-label') + ' ' : '') + x.innerText.replace(/\s+/g, ' ')));
  await M.locator('.nav [data-ve=ofertas]').click(); await ve(M.locator('.of2')); const of = await ofertas();
  bien('En el móvil están las cinco ofertas, con su precio, y ninguna más', of.length === 5 && CINCO.every(([t, e]) => of.some((x) => x.toLowerCase().includes(t.toLowerCase()) && x.includes(e))), of.join(' | ')); await foto('ofertas');
  // ---- se crea la cuenta ----
  await M.locator('.nav [data-ve=inicio]').click(); await M.locator('#pantalla [data-ve=entrar]').first().click(); await M.locator('[data-alta=nueva]').click();
  await M.locator('#aN').fill('Marina'); await M.locator('#aT').fill('600 000 999'); await M.locator('#aC').check({ force: true }); await foto('alta'); await M.locator('#fEntrar .cta').click();
  bien('Se crea la cuenta y sale su tarjeta', await ve(M.locator('text=Ya eres socio')), await texto(M.locator('body'))); await foto('socio'); await espera(500);
  bien('La guía cuenta que se guarda la tarjeta en el móvil', /^Marina ya tiene su tarjeta/.test(await dice()), await dice()); await guardaLaFoto();
  bien('Y que ya está en la caja', /Marina ya está en tu caja/.test(await dice()), await dice());
  await boton('Ver la caja'); bien('Sale en la lista de clientes de la caja', await ve(T.locator('.overlay', { hasText: 'Marina' }), 9000), await texto(T.locator('.overlay'))); await foto('caja-socios');
  // ---- se cobra una compra ----
  await boton('Pasar su código'); await espera(900); await pestana('tienda'); bien('La caja la reconoce por su código', await ve(T.locator('body', { hasText: 'Marina' })) && /Marina/.test(await dice()), await dice()); await foto('caja-codigo');
  await boton(/Meter/); await espera(500); bien('La compra está en la caja', /50,42/.test(await texto(T.locator('body'))), await texto(T.locator('body'))); await foto('caja-compra');
  await T.locator('#payCash').click(); await ve(T.locator('#cashOk')); await foto('caja-cobro'); await T.locator('#cashOk').click(); await espera(1800);
  bien('La guía dice los puntos que ha ganado', /Marina ha ganado 10 puntos/.test(await dice()), await dice()); await foto('caja-cobrada');
  await boton('Ver el ticket'); await ve(M.locator('#pantalla .tk li', { hasText: 'Asad negro' })); const tk = await texto(M.locator('#pantalla')); bien('El ticket llega al móvil con todo', /Asad negro/.test(tk) && /50,42/.test(tk) && /10/.test(tk), tk); await M.locator('#fiesta').waitFor({ state: 'detached' }); await foto('ticket');      // antes de verlo pasa el «+10 puntos» de la app
  await M.locator('.nav [data-ve=inicio]').click(); bien('Y los puntos', (await texto(M.locator('.tar .n b'))) === '10', await texto(M.locator('.tar'))); await foto('puntos');
  // ---- una tarjeta que no es de la tienda ----
  await pestana('tienda'); if (await F.locator('#haz2', { hasText: 'Uno que no es tuyo' }).isVisible()) { await F.locator('#haz2').click(); await espera(900); await foto('caja-ajena'); bien('La caja no da por buena una tarjeta que no es suya', !(await T.locator('body', { hasText: 'Marina' }).count()) || /no/i.test(await texto(T.locator('.overlay, .toast')))); }
  // ---- Gestión: la compra está allí, y una oferta se cambia ----
  await pestana('gestion'); bien('En Gestión sale la compra de hoy', await ve(G.locator('text=Marina'), 9000), await texto(G.locator('body'))); await foto('gestion');
  await boton('Cambiar una oferta'); await G.locator('[data-e]').first().click(); await G.locator('#mod #pn').fill('18,50 €'); await foto('gestion-oferta'); await G.locator('#mod #ok').click(); await espera(700);
  await boton('Verlo en el móvil'); await espera(500); const l = await ofertas(); bien('La oferta cambiada sale en el móvil, y siguen siendo cinco', l.length === 5 && l.some((x) => /asad/i.test(x) && x.includes('18,50')), l.join(' | '));
  await espera(700); const asad = await M.locator('.of2', { hasText: /asad/i }).boundingBox(), hueco = await F.locator('#movil iframe').boundingBox(); bien('Y se ve sin tener que buscarla en la lista', asad && asad.y >= hueco.y && asad.y + asad.height <= hueco.y + hueco.height, JSON.stringify([asad, hueco])); await foto('oferta');
  // ---- y otras dos se quitan, confirmándolo: una de las que se ponen en Gestión y una de las que vienen de la caja ----
  await pestana('gestion'); await ve(G.locator('[data-q]')); const cuantas = await G.locator('[data-q], [data-no]').count(); bien('En Gestión también son cinco', cuantas === 5, cuantas); let quedan = 5;
  for (const x of ['[data-q]', '[data-no]']) {
    await pestana('gestion'); await G.locator(x).first().click(); const t = await texto(G.locator('#mod.on h3')), que = (/«(.+)»/.exec(t) || [])[1] || '?'; bien(`Quitar «${que}» pide confirmarlo`, /^Quitar/.test(t) && await ve(G.locator('#mod.on #ok')), await texto(G.locator('#mod'))); await foto('gestion-quitar');
    await G.locator('#mod.on #ok').click(); await espera(700); await boton('Verlo en el móvil'); await espera(500); const q = await ofertas(); quedan--; bien('Y ya no sale en el móvil', q.length === quedan && !q.some((y) => y.includes(que)), q.join(' | ')); await foto('oferta-quitada');
  }
  await pestana('tienda'); return async () => { if (!(await ve(M.locator('#portada')))) return false; await M.locator('#portada').getByText('Ver las ofertas').click(); await ve(M.locator('.of2')); const z = await ofertas(); return z.length === 5 && z.some((x) => /asad/i.test(x) && x.includes('19,99')); };
}

// ---------- Todas las pantallas, una detrás de otra ----------
async function todas() {
  const visto = { movil: 0, gestion: 0, tienda: 0 }, malas = [];
  // dentro de la pantalla: espera a que se pinte y a sus fotos, y dice qué ve mal y a dónde se puede ir desde ella
  const mira = (L, donde = '') => L.locator('body').evaluate(async (b, donde) => {
    const espera = (ms) => new Promise((si) => { setTimeout(si, ms); }), fin = Date.now() + 2500, faltan = () => [...document.images].filter((i) => i.getAttribute('src') && !i.complete).length; await espera(90);
    for (const i of document.images) i.loading = 'eager'; while (Date.now() < fin && (faltan() || /Cargando/.test(b.innerText))) await espera(50);
    const rotas = [...document.images].filter((i) => i.getAttribute('src') && i.complete && !i.naturalWidth && i.offsetWidth).map((i) => 'foto rota ' + i.getAttribute('src')), raro = /.{0,30}(\bundefined\b|\bNaN\b|\[object|\bnull\b).{0,30}/.exec(b.innerText), de = document.scrollingElement;
    // en el Kebab se pide y se paga en el kiosco: en el móvil no puede salir nadie cobrando ni un botón que diga que pide, y en Gestión, ni ventas ni puntos
    const pide = donde === 'movil' && [...b.querySelectorAll('button,a')].find((x) => x.offsetWidth && /^\s*pedir\b/i.test(x.innerText) && !/Glovo/.test(x.innerText)), dice = (donde === 'movil' ? /.{0,20}(mostrador|\ben caja\b|al recogerlo|al pagar|hiopos|mosaico).{0,20}/i : donde === 'cuentas' ? /.{0,20}(\d\s?€|\d (puntos?|pedidos?|compras?|tickets?)\b).{0,20}/ : /^$/).exec(b.innerText);
    return { mal: [...new Set(rotas), ...(dice ? ['con el kiosco no puede poner «' + dice[0] + '»'] : []), ...(pide ? ['un botón que no pide dice «' + pide.innerText + '»'] : []), ...(raro ? ['pone «' + raro[0] + '»'] : []), ...(/Cargando/.test(b.innerText) ? ['se queda cargando'] : []), ...(de.scrollWidth > innerWidth + 1 ? [`se sale: ${de.scrollWidth} de ${innerWidth}`] : [])],
      ve: [...document.querySelectorAll('[data-ve]')].map((x) => x.dataset.ve), ir: [...document.querySelectorAll('#tabs [data-t], [data-ir], [data-cli], [data-g^="ir:"]')].map((x) => x.dataset.t || x.dataset.ir || (x.dataset.cli ? 'cliente-' + x.dataset.cli : x.dataset.g.slice(3))), paginas: [...document.querySelectorAll('a[href]')].map((x) => x.getAttribute('href')).filter((x) => /^[\w-]+\.html$/.test(x)) };
  }, donde);
  const sigue = async (k, L, primera, lleva, sale, tope) => {                               // de una pantalla a todas las que se llega desde ella; de cada clase, las que diga «tope»
    const cola = [primera], ya = new Set(cola), clases = {}; await pestana(k);
    while (cola.length) {
      const x = cola.shift(); await L.locator('body').evaluate(lleva, x); const r = await mira(L, cual !== 'kebab' ? '' : k === 'movil' ? k : /^(hoy|pedidos|ventas|clientes|cliente-.*|resumen)$/.test(x) ? 'cuentas' : ''); visto[k]++; for (const m of r.mal) malas.push(`${k} ${x}: ${m}`);
      for (const f of r.paginas) if (!fs.existsSync(`${SITIO}/app/${f}`) && !/^(index|kebab|caja|admin)\.html$/.test(f)) malas.push(`${k} ${x}: lleva a ${f} y no está`);
      for (const y of r[sale]) { const c = y.split('-')[0]; if (!ya.has(y) && y && (y === c || (clases[c] = (clases[c] || 0) + 1) <= tope)) { ya.add(y); cola.push(y); } }
    }
  };
  const aGestion = (_, x) => { Gestion.ir(x); }, movil = (tope) => sigue('movil', M, 'inicio', (_, x) => { Club.ve(x); }, 've', tope);
  if (cual === 'kebab') { await ve(M.locator('[data-ve^=plato-]')); await M.locator('body').evaluate(() => { const l = { ref: 'alitas-5', n: 2 }; Cesta.pon(l); Cesta.hecho(); Cesta.pon(l); }); }      // con algo elegido y algo ya pedido: si no, «Tu pedido», el kiosco y «Mis pedidos» saldrían vacíos
  await movil(2); const sinCuenta = visto.movil;                                            // primero sin cuenta, y luego con ella
  await M.locator('body').evaluate(() => { Club.ve('entrar'); }); const nueva = M.locator('[data-alta=nueva]'); if (await nueva.count()) await nueva.click();
  await M.locator('#aN').fill('Marina'); await M.locator('#aT').fill('600 000 999'); await M.locator('#aC').check({ force: true }); await M.locator('#fEntrar .cta').click(); bien('Se crea una cuenta', await ve(M.locator('text=/Ya eres socio|Ya tienes tu tarjeta/'), 9000), await texto(M.locator('body'))); await espera(600);
  await M.locator('body').evaluate(() => { cerrarModal(); }); await movil(400); bien(`El móvil: ${sinCuenta} pantallas sin cuenta y ${visto.movil - sinCuenta} con ella`, visto.movil - sinCuenta > (cual === 'kebab' ? 8 : 5), visto.movil);      // la del súper no tiene productos: inicio, ofertas, tickets, premios, lista y cuenta
  await sigue('gestion', G, 'hoy', aGestion, 'ir', 12); bien(`Gestión: ${visto.gestion} pantallas`, visto.gestion > 12, visto.gestion);
  await pestana('tienda'); for (const b of cual === 'kebab' ? await T.locator('[data-tab]').all() : []) { await b.click(); visto.tienda++; for (const m of (await mira(T)).mal) malas.push('tienda: ' + m); } if (cual === 'kebab') bien(`La tienda: ${visto.tienda} pantallas`, visto.tienda === 2, visto.tienda);            // con el kiosco: lo que se acaba y buscar una tarjeta
  bien('Ninguna se queda a medias, sin foto ni más ancha que el móvil', !malas.length, malas.join(' | '));
}

(async () => {
  fs.mkdirSync(FOTOS, { recursive: true }); for (const f of fs.readdirSync(FOTOS)) if (f.startsWith(`${cual}-${ancha ? 'ancha' : 'movil'}-`) && !todo) fs.unlinkSync(`${FOTOS}/${f}`);
  const s = await sirve(SITIO, PUERTO), b = await chromium.launch(), reloj = setTimeout(() => { console.log('MAL   Ha pasado un minuto'); process.exit(1); }, 58000);
  // con el marco cerrado no se le pide al navegador que bloquee los «service worker»: el guion con el que lo hace falla ahí, y parecería un fallo de la muestra
  const c = await b.newContext({ viewport: ancha ? { width: 1280, height: 800 } : { width: 390, height: 844 }, isMobile: !ancha, hasTouch: !ancha, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: process.env.CERRADO ? 'allow' : 'block', ...(ancha ? {} : { userAgent: IPHONE }) });
  await c.route((u) => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname) && /^http/.test(u.protocol), (r) => r.abort());                     // lo que se pruebe no sale a internet
  p = await c.newPage(); if (process.env.DIAS) await p.clock.install({ time: Date.now() + process.env.DIAS * 864e5 }); p.setDefaultTimeout(8000); p.on('pageerror', (e) => raros.push('error: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') raros.push('consola: ' + m.text()); });
  p.on('request', (r) => { if (!/^(blob:|data:|http:\/\/(localhost|127\.0\.0\.1):)/.test(r.url())) raros.push('sale fuera: ' + r.url().slice(0, 90)); }); p.on('dialog', (d) => { raros.push('ventana del navegador: ' + d.message()); d.dismiss(); });
  try {
    await p.goto(s.url); F = p.frameLocator('#artifact'); M = F.frameLocator('#movil iframe'); T = F.frameLocator('#tienda iframe'); G = F.frameLocator('#gestion iframe');
    bien('Abre', await ve(F.locator('#empezar'), 25000), await texto(F.locator('#entrada'))); await foto('entrada'); await F.locator('#empezar').click(); await espera(800); await foto('inicio');
    const cabe = await F.locator('main').evaluate((m) => [...m.querySelectorAll('section.se-ve')].every((x) => { const r = x.getBoundingClientRect(); return r.width > 300 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; })); bien('Las pantallas caben enteras', cabe);
    // todo lo que va diciendo la guía, para mirarlo al final
    await F.locator('#paso').evaluate((e) => { window.frases = []; new MutationObserver(() => setTimeout(() => { window.frases.push([e.querySelector('#dice').textContent, [...e.querySelectorAll('button')].filter((x) => !x.hidden).map((x) => x.textContent).join(' / '), e.offsetHeight]); }, 30)).observe(e, { subtree: true, childList: true, characterData: true, attributes: true }); });
    const comoAntes = await (todo ? todas : cual === 'kebab' ? kebab : supermercado)();
    // ---- empezar de cero ----
    if (!todo) { await F.locator('#ayuda').click(); await F.locator('#cero').click(); await foto('ayuda'); await F.locator('#si').click(); await F.locator('#entrada').waitFor({ state: 'hidden' }); await espera(900);
    bien('Empezar de cero deja todo como al principio', await comoAntes(), await texto(M.locator('body'))); await foto('de-cero');
    const F2 = [...new Map((await F.locator('#paso').evaluate(() => window.frases)).map((x) => [x[0] + x[1], x])).values()]; if (process.env.FRASES) for (const x of F2) console.log('      ' + x.join('  |  '));
    if (cual === 'kebab') { const malas = F2.filter(([t, b, alto]) => !t || !b || alto > 62); bien(`La guía: ${F2.length} frases, todas con su botón y en dos líneas como mucho`, F2.length > 20 && !malas.length, malas.map((x) => x.join(' | ')).join(' · ')); } }
  } catch (e) { bien('El recorrido entero', false, e.message.split('\n').slice(0, 3).join(' ')); await foto('fallo').catch(() => {}); }
  bien('Sin errores ni nada que salga fuera', !raros.length, [...new Set(raros)].join(' | ')); bien('No falta ningún archivo', !s.faltan.length, s.faltan.join(', '));
  const usa = [...s.pedidos.keys()]; if (process.env.USO) fs.writeFileSync(process.env.USO, JSON.stringify(usa));
  console.log(`${mal ? mal + ' MAL' : 'Todo bien'} en ${((Date.now() - t0) / 1000).toFixed(0)} s.${todo ? '' : ' Capturas en ' + FOTOS}`); clearTimeout(reloj); await b.close(); s.cierra(); process.exit(mal ? 1 : 0);
})();
