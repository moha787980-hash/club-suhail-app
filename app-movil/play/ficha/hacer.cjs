// Hace las imágenes de la ficha de Google Play: el icono, la imagen grande de arriba y las pantallas de la app de verdad, con el servidor de pruebas, una clienta inventada y una frase encima.
// Uso: node app-movil/play/ficha/hacer.cjs [supermercado|kebab]     Deja <tienda>/icono.png (512 × 512), <tienda>/grafico.png (1024 × 500) y <tienda>/1.png… (1080 × 1920), y las mismas juntas en <tienda>.zip, para bajarlas de una vez. Son las medidas que pide Google: support.google.com/googleplay/android-developer/answer/9866151
// Necesita lo mismo que las pruebas (PostgreSQL en el 5499, python3 con psycopg2 y Playwright) y Pillow, como iconos.py. Con SALE=/otra/carpeta las deja allí, para mirarlas antes. Los platos, las ofertas y los precios salen de supabase/: si cambian, se repite y ya está
const { chromium } = require('playwright'), { execFileSync, spawn } = require('child_process'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '../../..'), BD = process.env.BD || 'ficha', PUERTO = process.env.PUERTO || '8980', W = `http://localhost:${PUERTO}/`, lee = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8'), dentro = (f, tipo) => `data:image/${tipo};base64,${fs.readFileSync(path.join(RAIZ, f)).toString('base64')}`;
const psql = (bd, q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', bd, '-qAt', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8' }).trim(), sql = (q) => psql(BD, q);
const ANCHO = 400, BARRA = 30, ESCALA = 2.2; // la pantalla de un Android, en puntos, y lo que ocupa arriba la hora. A 2,2 da los 880 píxeles que mide en la lámina: ni se amplía ni se encoge

// ---- los datos: Ana, sus compras y su tarjeta. Los números empiezan por 961, que no lo lleva ninguna tarjeta de verdad (las de verdad, 962 y 963) ----
const TARJETA = { supermercado: '961482053719', kebab: '961750318264' }, conControl = (d) => sql(`select '${d}' || cifra_control('${d}')`);
const COMPRAS = [ // [hace cuántos días, [producto, cuántos, céntimos]…]: productos y precios de supabase/publicar/4_ofertas.sql. Entre todas dan 22 puntos: 1 por cada 5 € de cada compra
  [44, ['Pechuga de pollo 1 kg', 2, 699], ['Zumo Disfruta 1 L', 2, 100]], [30, ['Tchicha Chatar 1 kg', 1, 199], ['Lindor Lindt 200 g', 1, 899], ['Nuez sin piel 1 kg', 1, 999]],
  [16, ['Yerba Mate Pajarito 500 g', 1, 450], ['Mantecados Fuentes', 1, 399], ['Chocolinas 170 g', 2, 150]], [9, ['Pechuga de pollo 1 kg', 1, 699], ['Especias bote 100 g', 5, 100], ['Mantecados a granel 1 kg', 1, 399]],
  [2, ['Dátiles Goul-Ih 1 kg', 2, 399], ['Yerba Mate Playadito 1 kg', 2, 650], ['Dátil a granel 500 g', 1, 250], ['Caja Roja Nestlé 21 bombones', 1, 695], ['Asad negro 100 ml', 1, 1999]],
];
function datos() {
  execFileSync('sh', ['tests/reset_db.sh'], { cwd: RAIZ, env: { ...process.env, BD }, stdio: ['ignore', 'ignore', 'inherit'] });
  sql(lee('supabase/publicar/3_ajustes.sql') + lee('supabase/publicar/4_ofertas.sql') + `
    update reglas set puntos_bienvenida=0, centimos_por_tramo=500, puntos_por_tramo=1, valor_punto_centimos=10, minimo_compra_cent=0, fechas_dobles='{}' where negocio='supermercado';
    update ofertas set oculta=true where titulo='Dátil a granel'; update ofertas set orden=0 where titulo='Dátiles Goul-Ih'; -- en la foto del granel se ve un puesto, y aquí no va ninguna foto de tienda. La primera sale grande: la que tiene la foto más nítida
    update negocios set pedidos='kiosco', suma_puntos=false, tarjeta_movil=true where id='kebab'; insert into tarjetas(codigo, serie, movil) values ('${conControl(TARJETA.kebab)}', 'kebab', true);`);
}
function compras(codigo) {
  const caja = (q) => sql(`begin; set local request.jwt.claim.role='service_role'; select ${q}; commit`);
  COMPRAS.forEach(([dias, ...l], i) => {
    const total = l.reduce((s, [, n, c]) => s + n * c, 0), ref = `C-${i}`, t = { n: `001-00${4210 + i * 191}`, codigo: `98000000${4210 + i * 191}5`, l: l.map(([n, q, p]) => ({ n, q, p, i: q * p })), total, pago: 'tarjeta' };
    caja(`caja_compra('${codigo}', ${total}, '${ref}')`); caja(`caja_ticket('${ref}', $$${JSON.stringify(t)}$$)`); sql(`update movimientos set fecha = date_trunc('day', now()) - interval '${dias} days' + interval '11 hours ${17 + i * 9} minutes' where ticket='${ref}'`);
  });
}

// ---- la barra de arriba de Android: la hora a la izquierda, y wifi, cobertura y batería a la derecha. Como pide Google: las tres llenas, sin avisos y sin la marca de ningún móvil ni compañía. Va del color que le pone la app, como en el móvil ----
const HORA = 'M5.44 4.16V14.5H3.73V6.18L1.2 7.04V5.63L5.23 4.16ZM15.74 8.48V10.17Q15.74 11.38 15.5 12.23Q15.26 13.08 14.82 13.61Q14.37 14.15 13.75 14.39Q13.13 14.64 12.37 14.64Q11.76 14.64 11.24 14.49Q10.72 14.33 10.3 14Q9.88 13.66 9.59 13.14Q9.3 12.61 9.14 11.87Q8.98 11.14 8.98 10.17V8.48Q8.98 7.26 9.22 6.43Q9.46 5.59 9.91 5.06Q10.35 4.53 10.97 4.29Q11.59 4.05 12.35 4.05Q12.97 4.05 13.49 4.2Q14.01 4.35 14.43 4.68Q14.84 5.01 15.13 5.53Q15.43 6.05 15.58 6.78Q15.74 7.51 15.74 8.48ZM14.03 10.41V8.23Q14.03 7.61 13.96 7.14Q13.89 6.67 13.75 6.34Q13.61 6.01 13.41 5.8Q13.2 5.59 12.94 5.5Q12.68 5.4 12.35 5.4Q11.96 5.4 11.65 5.55Q11.34 5.71 11.12 6.04Q10.91 6.37 10.8 6.91Q10.69 7.46 10.69 8.23V10.41Q10.69 11.03 10.76 11.51Q10.83 11.98 10.97 12.32Q11.12 12.65 11.32 12.87Q11.52 13.08 11.78 13.18Q12.05 13.28 12.37 13.28Q12.77 13.28 13.08 13.13Q13.4 12.97 13.61 12.63Q13.82 12.28 13.93 11.73Q14.03 11.18 14.03 10.41ZM17.38 13.65Q17.38 13.25 17.65 12.98Q17.92 12.71 18.38 12.71Q18.85 12.71 19.11 12.98Q19.38 13.25 19.38 13.65Q19.38 14.05 19.11 14.32Q18.85 14.58 18.38 14.58Q17.92 14.58 17.65 14.32Q17.38 14.05 17.38 13.65ZM17.39 7.62Q17.39 7.22 17.66 6.95Q17.93 6.68 18.39 6.68Q18.85 6.68 19.12 6.95Q19.39 7.22 19.39 7.62Q19.39 8.01 19.12 8.28Q18.85 8.55 18.39 8.55Q17.93 8.55 17.66 8.28Q17.39 8.01 17.39 7.62ZM23.09 8.57H24.11Q24.7 8.57 25.1 8.37Q25.49 8.16 25.68 7.8Q25.87 7.44 25.87 6.97Q25.87 6.49 25.7 6.13Q25.52 5.78 25.17 5.59Q24.82 5.4 24.28 5.4Q23.83 5.4 23.47 5.58Q23.1 5.76 22.89 6.09Q22.68 6.42 22.68 6.87H20.96Q20.96 6.05 21.4 5.42Q21.83 4.78 22.57 4.41Q23.32 4.05 24.26 4.05Q25.25 4.05 26 4.38Q26.75 4.71 27.17 5.36Q27.58 6.01 27.58 6.97Q27.58 7.41 27.38 7.87Q27.17 8.32 26.77 8.69Q26.37 9.06 25.76 9.29Q25.16 9.52 24.37 9.52H23.09ZM23.09 9.91V8.97H24.37Q25.28 8.97 25.92 9.18Q26.56 9.4 26.96 9.77Q27.36 10.14 27.55 10.61Q27.74 11.09 27.74 11.62Q27.74 12.34 27.48 12.9Q27.22 13.47 26.75 13.86Q26.27 14.25 25.64 14.44Q25.01 14.64 24.26 14.64Q23.6 14.64 22.99 14.46Q22.38 14.27 21.9 13.91Q21.42 13.54 21.14 13Q20.86 12.45 20.86 11.72H22.56Q22.56 12.18 22.78 12.54Q23 12.89 23.39 13.08Q23.78 13.28 24.29 13.28Q24.83 13.28 25.22 13.09Q25.61 12.9 25.82 12.52Q26.03 12.15 26.03 11.62Q26.03 11.02 25.79 10.64Q25.56 10.27 25.13 10.09Q24.7 9.91 24.11 9.91ZM36.04 8.48V10.17Q36.04 11.38 35.81 12.23Q35.57 13.08 35.12 13.61Q34.68 14.15 34.06 14.39Q33.44 14.64 32.67 14.64Q32.07 14.64 31.55 14.49Q31.02 14.33 30.61 14Q30.19 13.66 29.9 13.14Q29.6 12.61 29.44 11.87Q29.28 11.14 29.28 10.17V8.48Q29.28 7.26 29.52 6.43Q29.76 5.59 30.21 5.06Q30.66 4.53 31.28 4.29Q31.9 4.05 32.66 4.05Q33.28 4.05 33.8 4.2Q34.32 4.35 34.73 4.68Q35.15 5.01 35.44 5.53Q35.73 6.05 35.89 6.78Q36.04 7.51 36.04 8.48ZM34.34 10.41V8.23Q34.34 7.61 34.27 7.14Q34.2 6.67 34.06 6.34Q33.92 6.01 33.72 5.8Q33.51 5.59 33.25 5.5Q32.99 5.4 32.66 5.4Q32.26 5.4 31.95 5.55Q31.64 5.71 31.43 6.04Q31.22 6.37 31.11 6.91Q31 7.46 31 8.23V10.41Q31 11.03 31.07 11.51Q31.14 11.98 31.28 12.32Q31.42 12.65 31.62 12.87Q31.82 13.08 32.09 13.18Q32.36 13.28 32.67 13.28Q33.08 13.28 33.39 13.13Q33.7 12.97 33.91 12.63Q34.13 12.28 34.23 11.73Q34.34 11.18 34.34 10.41Z'; // «10:30» en la letra Roboto (licencia libre OFL)
const barra = (color) => `<svg viewBox="0 0 ${ANCHO} ${BARRA}" fill="${color}"><path transform="translate(22 6.6)" d="${HORA}"/><g transform="translate(334 7.4) scale(.66)"><path d="M12 21.5 23.6 7C23.2 6.7 18.7 3 12 3S.8 6.7.4 7Z"/><path transform="translate(27)" d="M2 22h20V2Z"/><path transform="translate(50)" d="M15.7 4H14V2h-4v2H8.3C7.6 4 7 4.6 7 5.3v15.4C7 21.4 7.6 22 8.3 22h7.4c.7 0 1.3-.6 1.3-1.3V5.3C17 4.6 16.4 4 15.7 4Z"/></g></svg>`;

// ---- lo de cada tienda: el alto de la pantalla (con ese, ninguna acaba con un renglón a medias), la imagen grande y, por orden, las pantallas: la frase y cómo se llega (tocando, como cualquiera). Google no quiere precios ni promociones en estas frases: ni «oferta», ni «descuento», ni euros ----
const toca = async (p, q, texto) => { await (texto ? p.locator(q, { hasText: texto }) : p.locator(q)).first().tap(); await p.waitForTimeout(700); };
const TIENDAS = {
  // La imagen grande es el diseño rojo del encargado, con sus piezas tal como las tiene la app: la S, las letras y el logo. Google recorta los bordes, así que en las dos tiendas todo va en el centro, con más de un 13 % libre a cada lado
  supermercado: { pagina: 'index.html', alto: 671, fondo: '#DC121A', letra: 'img/mont.woff2', grafico: async (p) => { await p.goto(W + 'index.html'); const [letras, ese] = await p.evaluate(() => [document.querySelector('#club').innerHTML, getComputedStyle(document.documentElement).getPropertyValue('--ese')]);
    return `<style>body{background:${ese} 0 0/54.25% auto no-repeat,linear-gradient(135deg,#E3141C,#D50F17)}</style><svg viewBox="176 595 1041 146" fill="#fff" style="left:145px;top:219px;width:448px">${letras}</svg><img src="${dentro('web/img/logo-super.svg', 'svg+xml')}" style="left:627px;top:171px;width:252px">`; }, frases: [
    ['Suma puntos<br>al comprar', (p) => toca(p, '.nav [data-ve=inicio]')],
    ['Míralo antes<br>de salir de casa', (p) => toca(p, '.nav [data-ve=ofertas]')],
    ['Tu tarjeta, siempre<br>en el móvil', async (p) => { await toca(p, '.nav [data-ve=premios]'); await toca(p, '.nav .cod'); }], // desde Premios, que ya tiene la barra roja: desde otra pantalla se queda blanca encima de lo rojo
    ['Tus tickets,<br>a mano', async (p) => { await toca(p, '#codigo button'); await toca(p, '.nav [data-ve=tickets]'); }],
    ['Haz tu lista<br>de la compra', async (p) => {
      await toca(p, '.nav [data-ve=ofertas]'); for (const o of ['Yerba Mate Playadito', 'Dátiles Goul-Ih']) { await toca(p, '#pantalla button', o); await toca(p, '#mod [data-l^="oferta:"]'); }
      await toca(p, '.cab [data-ve=lista]'); for (const x of ['Leche', 'Huevos', 'Pan', 'Tomates']) { await p.fill('#lT', x); await toca(p, '#fLista button'); } for (const x of ['Leche', 'Huevos']) await toca(p, '.li-m', x);
    }],
    ['Usa tus puntos<br>al pagar', async (p) => { await toca(p, '[data-l=vacia]'); await toca(p, '#vSi'); await toca(p, '.nav [data-ve=premios]'); }], // con la lista vacía: su número, rojo sobre rojo, se come el borde del botón
  ] },
  kebab: { pagina: 'kebab.html', alto: 666, fondo: '#E30D19', letra: 'img/rubik.woff2', grafico: () => `<style>body{background:#E30D19}</style><img src="${dentro('herramientas/carteles/logo-kebab.webp', 'webp')}" style="left:137px;top:138px;width:362px"><img src="${dentro('herramientas/carteles/foto-kebab.webp', 'webp')}" style="left:501px;top:148px;width:386px;filter:drop-shadow(0 13px 22px rgba(90,0,6,.38))">`, frases: [
    ['Toda la carta,<br>con fotos', async (p) => { await toca(p, '.nav [data-ve=carta]'); await toca(p, '.rail button', 'Menús'); await p.evaluate(() => scrollBy(0, -6)); }],
    ['Elige con calma,<br>a tu gusto', async (p) => { await toca(p, '[data-ve="plato-menu-kebab"]'); for (const x of ['Ternera', 'Rollo', 'Fanta']) await toca(p, '#pantalla button', x); await p.evaluate(() => scrollTo(0, 0)); }],
    ['Tu tarjeta, siempre<br>en el móvil', async (p) => { await toca(p, '.pie button', 'Añadir'); await toca(p, '.nav button', 'Mi tarjeta'); }],
    ['Pide tú<br>en el kiosco', async (p) => { await toca(p, '#codigo button'); await toca(p, '#barra'); await toca(p, '#pantalla button', 'Ya estoy en el kiosco'); }],
    ['Packs<br>para compartir', async (p) => { await toca(p, '#kB'); await toca(p, '.nav [data-ve=inicio]'); }],
  ] },
};
const claro = (c) => { const [r, g, b] = c.match(/\w\w/g).map((x) => parseInt(x, 16)); return r * 0.3 + g * 0.59 + b * 0.11 > 150; }; // sobre un color claro, la hora va oscura, como en el móvil
// La lámina: la frase arriba (menos del 20 % del alto: lo pide Google) y la pantalla debajo, píxel a píxel, con un filo blanco alrededor: las pantallas que empiezan en rojo se confundirían con el fondo. A la última fila de la captura se le quita el sitio: sale a medias, porque el alto no da píxeles justos
const lamina = (T, frase, color, foto) => { const an = ANCHO * ESCALA, arriba = Math.round(BARRA * ESCALA), fila = foto.readUInt32BE(20) - 1; return `<style>@font-face{font-family:F;src:url(${W}${T.letra});font-weight:100 900}body{background:${T.fondo}}
h1{left:0;right:0;top:0;height:${1920 - fila - arriba - 88}px;display:flex;flex-direction:column;justify-content:center;text-align:center;color:#fff;font:800 88px/1.1 F;letter-spacing:-.022em;padding-top:8px}
div{left:${(1080 - an) / 2}px;bottom:80px;width:${an}px;height:${fila + arriba}px;border-radius:60px;overflow:hidden;background:#fff;box-shadow:0 0 0 8px #fff,0 20px 56px rgba(70,0,6,.32)}svg,img{display:block;width:100%}svg{background:${color}}img{height:${fila}px;object-fit:none;object-position:0 0}</style>
<h1><span>${frase}</span></h1><div>${barra(claro(color) ? '#1D1E22' : '#fff')}<img src="data:image/png;base64,${foto.toString('base64')}"></div>`; };

(async () => {
  const cuales = process.argv[2] ? [process.argv[2]] : Object.keys(TIENDAS), mal = []; if (await fetch(W).then(() => true, () => false)) throw new Error(`Ya hay algo encendido en el ${PUERTO}: prueba con otro, PUERTO=…`);
  datos(); const srv = spawn('python3', [path.join(RAIZ, 'tests/mock_supabase.py')], { env: { ...process.env, BD, PUERTO, PYTHONDONTWRITEBYTECODE: '1' }, stdio: 'ignore' }), fuera = new Promise((s) => srv.once('exit', s)); let b;
  try {
    b = await chromium.launch(); for (let i = 0; i < 60 && !(await fetch(W + 'js/config.js').then((r) => r.ok, () => false)); i++) await new Promise((s) => setTimeout(s, 100));
    for (const t of cuales) {
      const T = TIENDAS[t], dir = path.join(process.env.SALE || __dirname, t), l = await b.newPage(); fs.mkdirSync(dir, { recursive: true });
      const saca = async (nombre, w, h, html) => { await l.setViewportSize({ width: w, height: h }); await l.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;position:relative}body>*{position:absolute}</style>${html}`);
        await l.evaluate(() => document.fonts.ready.then(() => Promise.all([...document.images].map((x) => x.decode())))); hechas.push([path.join(dir, nombre), w, h, 2]); await l.screenshot({ path: path.join(dir, nombre) }); }, hechas = [];
      await saca('grafico.png', 1024, 500, await T.grafico(l));
      const c = await b.newContext({ viewport: { width: ANCHO, height: T.alto }, deviceScaleFactor: ESCALA, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', reducedMotion: 'reduce', userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' }), p = await c.newPage(); p.setDefaultTimeout(8000);
      p.on('pageerror', (e) => mal.push(`${t}: ${e.message}`)); p.on('response', (r) => r.status() >= 400 && mal.push(`${t}: ${r.status()} ${r.url()}`));
      await c.addInitScript(() => { const de = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode/.test(q) ? { matches: true } : de(q)); }); // como la app instalada: sin barra del navegador y sin ofrecer ponerla en el móvil
      if (t === 'kebab') await p.clock.install({ time: new Date('2027-01-11T10:30:00+01:00') }); // los puntos del Kebab empiezan el 1 de enero de 2027: antes, la app lo avisa
      // Ana se da de alta como cualquiera; su número se cambia por uno que no existe
      await p.goto(W + T.pagina); await p.waitForFunction(() => typeof Api !== 'undefined' && typeof Club !== 'undefined'); const n = conControl(TARJETA[t]), tel = '60000000' + cuales.indexOf(t);
      await p.evaluate(async ([k, tel]) => { await Api.entrarAnonimo(); await Api.rpc('app_alta', { p_nombre: 'Ana', p_telefono: tel, p_acepta_datos: true, p_acepta_ofertas: true, p_cumple: null, p_club: k, p_codigo: null }); }, [t, tel]);
      if (t === 'supermercado') { sql(`update tarjetas set codigo='${n}' where cliente_id=(select id from clientes where telefono='${tel}')`); compras(n); }
      await p.goto(W + T.pagina); await p.reload(); await p.waitForTimeout(1500); let i = 0;
      for (const [frase, llega] of T.frases) {
        await llega(p); await p.waitForFunction(() => !document.querySelector('#toast.on')); await p.waitForTimeout(700); // sin el aviso de lo último que se ha tocado
        // Lo que estropea una lámina sin dar error: una foto más pequeña que su hueco, que saldría borrosa, y un renglón a medias debajo de una barra o en el borde
        const pegas = await p.evaluate(async (z) => { const r = [], ve = (e, x, y) => { const a = document.elementFromPoint(x, y); return !!a && (a.contains(e) || e.contains(a)); }, medio = (q) => (Math.max(q.left, 0) + Math.min(q.right, innerWidth)) / 2;
          for (const x of document.images) { const q = x.getBoundingClientRect(); if (!q.width || /svg/.test(x.src) || !ve(x.parentElement, medio(q), (Math.max(q.top, 0) + Math.min(q.bottom, innerHeight)) / 2)) continue; await x.decode();
            const s = getComputedStyle(x), an = (x.clientWidth - parseFloat(s.paddingLeft) * 2) / x.naturalWidth, al = (x.clientHeight - parseFloat(s.paddingTop) * 2) / x.naturalHeight; if ((s.objectFit === 'cover' ? Math.max(an, al) : Math.min(an, al)) * z > 1.02) r.push(`se estira ${x.src}`); }
          for (const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); w.nextNode();) { const t = w.currentNode, g = document.createRange(); g.selectNodeContents(t); if (t.data.trim()) for (const q of g.getClientRects()) if (q.width && ve(t.parentElement, medio(q), q.top + 2) !== ve(t.parentElement, medio(q), q.bottom - 2)) r.push(`se corta «${t.data.trim()}»`); }
          return r; }, ESCALA); mal.push(...[...new Set(pegas)].map((x) => `${t} ${i + 1}: ${x}`));
        await saca(`${++i}.png`, 1080, 1920, lamina(T, frase, await p.evaluate(() => document.querySelector('meta[name=theme-color]').content.toUpperCase()), await p.screenshot()));
      }
      await c.close(); await l.close();
      // El icono sale del mismo dibujo que el de la app instalada, entero y sin redondear (la forma la pone Google). Las demás se aprietan sin perder nada: pesan un tercio menos. Y se mira lo que pide Google: medidas, 32 bits en el icono y 24, sin transparencia, en lo demás
      execFileSync('python3', ['-c', 'import sys, zipfile\nfrom PIL import Image\nfor f in sys.argv[3:]: Image.open(f).save(f, compress_level=9)\nImage.open(sys.argv[1]).convert("RGBA").resize((512, 512), Image.LANCZOS).save(sys.argv[2], compress_level=9)\nwith zipfile.ZipFile(sys.argv[2].replace("/icono.png", ".zip"), "w") as z:\n  for f in sorted(sys.argv[2:]): i = zipfile.ZipInfo(f.split("/")[-1]); i.external_attr = 0o644 << 16; z.writestr(i, open(f, "rb").read())', path.join(RAIZ, `app-movil/iconos/${t}/icon-only.png`), path.join(dir, 'icono.png'), ...hechas.map((x) => x[0])]);
      for (const [f, w, h, tipo] of [[path.join(dir, 'icono.png'), 512, 512, 6], ...hechas]) { const s = fs.readFileSync(f); if (s.readUInt32BE(16) !== w || s.readUInt32BE(20) !== h || s[24] !== 8 || s[25] !== tipo || s.length > 1048576) mal.push(`${f}: no sale como lo pide Google`); }
    }
  } finally { if (b) await b.close(); srv.kill(); await fuera; psql('postgres', `drop database if exists ${BD} with (force)`); } // no deja nada encendido ni la base de prueba
  console.log(mal.length ? mal.join('\n') : 'sin errores'); process.exit(mal.length ? 1 : 0);
})();
