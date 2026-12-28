// Hace las capturas de la ficha de la App Store: la app de verdad, con el servidor de pruebas y una clienta inventada, y encima una frase.
// Uso: node app-movil/capturas/hacer.cjs [supermercado|kebab]     Deja <tienda>/1.png… de 1320 × 2868 (el iPhone grande) y <tienda>/mediano/1.png… de 1206 × 2622 (la medida que Apple pide siempre)
// En sin-euros/ deja, de repuesto, la que habla de euros con otra frase: Apple no quiere precios en las capturas (norma 2.3.7) y, si se fija en esa, se cambia sin volver a hacerlas
// Necesita lo mismo que las pruebas: PostgreSQL en el 5499, python3 con psycopg2 y Playwright. Los platos, las ofertas y los precios salen de supabase/: si cambian, se repite y ya está
const { chromium } = require('playwright'), { execFileSync, spawn } = require('child_process'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '../..'), BD = process.env.BD || 'capturas', PUERTO = process.env.PUERTO || '8977', W = `http://localhost:${PUERTO}/`, lee = (f) => fs.readFileSync(path.join(RAIZ, f), 'utf8');
const psql = (bd, q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', bd, '-qAt', '-v', 'ON_ERROR_STOP=1'], { input: q, encoding: 'utf8' }).trim(), sql = (q) => psql(BD, q);
const ANCHO = 402, ALTO = 874, ARRIBA = 62, ABAJO = 34; // la pantalla de un iPhone 17, en puntos, con lo que ocupan la hora y la raya de abajo
const MEDIDAS = [['', 1320, 2868], ['mediano', 1206, 2622]];

// ---- los datos: Ana, sus compras y su tarjeta. Los números empiezan por 961, que no lo lleva ninguna tarjeta de verdad (las de verdad, 962 y 963) ----
const TARJETA = { supermercado: '961482053719', kebab: '961750318264' }, conControl = (d) => sql(`select '${d}' || cifra_control('${d}')`);
const COMPRAS = [ // [hace cuántos días, [producto, cuántos, céntimos]…]: productos y precios de supabase/publicar/4_ofertas.sql
  [34, ['Tchicha Chatar 1 kg', 2, 199], ['Pechuga de pollo 1 kg', 2, 699], ['Zumo Disfruta 1 L', 4, 100]], [20, ['Mantecados Fuentes', 1, 399], ['Lindor Lindt 200 g', 1, 899], ['Nuez sin piel 1 kg', 1, 999]],
  [9, ['Yerba Mate Pajarito 500 g', 1, 450], ['Chocolinas 170 g', 2, 150], ['Especias bote 100 g', 5, 100], ['Dátil Túnez 1 kg', 1, 450]], [2, ['Dátiles Goul-Ih 1 kg', 2, 399], ['Yerba Mate Playadito 1 kg', 2, 650], ['Dátil a granel 500 g', 1, 250], ['Caja Roja Nestlé 21 bombones', 1, 695], ['Asad negro 100 ml', 1, 1999]],
];
function datos() {
  execFileSync('sh', ['tests/reset_db.sh'], { cwd: RAIZ, env: { ...process.env, BD }, stdio: ['ignore', 'ignore', 'inherit'] });
  sql(lee('supabase/publicar/3_ajustes.sql') + lee('supabase/publicar/4_ofertas.sql') + `
    update reglas set puntos_bienvenida=0, centimos_por_tramo=500, puntos_por_tramo=1, valor_punto_centimos=10, minimo_compra_cent=0, fechas_dobles='{}' where negocio='supermercado';
    update ofertas set oculta=true where titulo='Dátil a granel'; -- en su foto se ve un puesto, y aquí no va ninguna foto de tienda
    update ofertas o set orden=x.n from (values ('Dátiles Goul-Ih', -4), ('Caja Roja Nestlé', -3), ('Asad negro', -2), ('Yerba Mate Playadito', -1)) x(t, n) where o.titulo=x.t; -- primero las fotos más nítidas y los nombres que caben en una línea: la primera sale grande, y a la de Playadito se le notan los bordes
    update negocios set pedidos='kiosco', suma_puntos=false, tarjeta_movil=true where id='kebab'; insert into tarjetas(codigo, serie, movil) values ('${conControl(TARJETA.kebab)}', 'kebab', true);`);
}
function compras(codigo) {
  const caja = (q) => sql(`begin; set local request.jwt.claim.role='service_role'; select ${q}; commit`);
  COMPRAS.forEach(([dias, ...l], i) => {
    const total = l.reduce((s, [, n, c]) => s + n * c, 0), ref = `C-${i}`, t = { n: `001-00${4210 + i * 191}`, codigo: `98000000${4210 + i * 191}5`, l: l.map(([n, q, p]) => ({ n, q, p, i: q * p })), total, pago: 'tarjeta' };
    caja(`caja_compra('${codigo}', ${total}, '${ref}')`); caja(`caja_ticket('${ref}', $$${JSON.stringify(t)}$$)`); sql(`update movimientos set fecha = date_trunc('day', now()) - interval '${dias} days' + interval '11 hours ${17 + i * 9} minutes' where ticket='${ref}'`);
  });
}

// ---- lo que pone el iPhone encima de la app: la hora, la cobertura y la batería, y la raya de abajo ----
const HORA = 'M5.19 13.17C8.14 13.17 10.02 10.69 10.02 6.45C10.02 1.92 7.67.47 5.33.46C2.65.42.85 2.28.85 4.72C.85 7.05 2.52 8.74 4.7 8.74C6.03 8.74 7.19 8.09 7.79 7.03H7.87C7.87 9.67 6.9 11.26 5.19 11.26C4.1 11.26 3.38 10.61 3.16 9.65H.97C1.24 11.68 2.86 13.17 5.19 13.17ZM5.29 7.04C3.98 7.04 3.01 6 3.01 4.67C3.01 3.32 4.01 2.27 5.32 2.27C6.65 2.27 7.63 3.37 7.63 4.64C7.63 5.94 6.61 7.04 5.29 7.04ZM13.23 11.61C13.98 11.61 14.57 11.03 14.57 10.28C14.57 9.54 13.98 8.96 13.23 8.96C12.48 8.96 11.9 9.54 11.9 10.28C11.9 11.03 12.48 11.61 13.23 11.61ZM13.23 5.27C13.98 5.27 14.57 4.69 14.57 3.94C14.57 3.19 13.98 2.62 13.23 2.62C12.48 2.62 11.9 3.19 11.9 3.94C11.9 4.69 12.48 5.27 13.23 5.27ZM16.48 10.7H22.37V13H24.49V10.7H26.09V8.87H24.49V.63H21.74L16.48 8.93ZM22.41 8.87H18.75V8.77L22.31 3.16H22.41ZM32.52.63H30.06L27.35 2.57V4.68L30.24 2.61H30.32V13H32.52Z'; // «9:41» en la letra Inter (licencia libre OFL)
const barra = (color) => `<svg viewBox="0 0 ${ANCHO} ${ARRIBA}" fill="${color}"><path transform="translate(52 25)" d="${HORA}"/><g transform="translate(297 25.8)"><rect y="8" width="3.2" height="4" rx="1"/><rect x="5" y="5.4" width="3.2" height="6.6" rx="1"/><rect x="10" y="2.8" width="3.2" height="9.2" rx="1"/><rect x="15" width="3.2" height="12" rx="1"/><path transform="translate(24.4 .2)" d="M8.5 2.4c2.4 0 4.6.9 6.3 2.5.1.1.3.1.4 0l1.2-1.2c.2-.2.2-.4 0-.5a11.4 11.4 0 0 0-15.8 0c-.2.1-.2.3 0 .5l1.2 1.2c.1.1.3.1.4 0a9.1 9.1 0 0 1 6.3-2.5Zm0 4c1.3 0 2.6.5 3.6 1.4.1.1.3.1.4 0l1.2-1.2c.2-.2.2-.4 0-.5a7.6 7.6 0 0 0-10.4 0c-.2.1-.2.3 0 .5l1.2 1.2c.1.1.3.1.4 0 1-.9 2.3-1.4 3.6-1.4Zm2.4 2.8c.2-.2.2-.4 0-.5a3.7 3.7 0 0 0-4.8 0c-.2.1-.2.3 0 .5l2.1 2.1c.2.2.4.2.6 0Z"/><rect x="48.6" y=".5" width="22" height="11.4" rx="3.6" fill="none" stroke="${color}" stroke-opacity=".4"/><path d="M71.9 4.1v4.2a2.2 2.2 0 0 0 0-4.2Z" fill-opacity=".45"/><rect x="50.1" y="2" width="19" height="8.4" rx="2.3"/></g></svg>`;

// ---- las cinco de cada tienda: la frase, cómo se llega a la pantalla (tocando, como cualquiera), si arriba es roja (entonces la hora va en blanco y la lámina, al revés, para que no se junten los dos rojos) y la frase de repuesto, sin euros ----
const toca = async (p, q, texto) => { await (texto ? p.locator(q, { hasText: texto }) : p.locator(q)).first().tap(); await p.waitForTimeout(700); }, sube = (p, q, y) => p.locator(q).first().evaluate((e, y) => scrollBy(0, e.getBoundingClientRect().top - y), y);
const TIENDAS = {
  supermercado: { pagina: 'index.html', fondo: '#DC121A', letra: ['Montserrat', 'img/mont.woff2'], frases: [
    ['<small>Por cada 50 € de compra,</small>1 € de descuento', (p) => toca(p, '.nav [data-ve=inicio]'), false, 'Suma puntos<br>con tus compras'],
    ['Las ofertas, antes<br>de salir de casa', (p) => toca(p, '.nav [data-ve=ofertas]')],
    ['Tu tarjeta, siempre<br>en el móvil', (p) => toca(p, '.nav .cod'), true],
    ['Haz tu lista<br>de la compra', async (p) => {
      await toca(p, '#codigo button'); for (const o of ['Yerba Mate Playadito', 'Dátiles Goul-Ih']) { await toca(p, '#pantalla button', o); await toca(p, '#mod [data-l^="oferta:"]'); }
      await toca(p, '.cab [data-ve=lista]'); for (const x of ['Leche', 'Huevos', 'Tomates']) { await p.fill('#lT', x); await toca(p, '#fLista button'); } for (const x of ['Leche', 'Huevos']) await toca(p, '.li-m', x);
    }],
    ['Todos tus tickets,<br>guardados', async (p) => { await toca(p, '[data-vuelve]'); await toca(p, '.nav [data-ve=tickets]'); await toca(p, '[data-ve^="tickets-"]'); }],
  ] },
  kebab: { pagina: 'kebab.html', fondo: '#E30D19', letra: ['Rubik', 'img/rubik.woff2'], frases: [
    ['Toda la carta,<br>con fotos', async (p) => { await toca(p, '.nav [data-ve=carta]'); await sube(p, '[data-ve="plato-menu-kebab"]', 236); }],
    ['Elige con calma,<br>a tu gusto', async (p) => { await toca(p, '[data-ve="plato-menu-kebab"]'); for (const x of ['Ternera', 'Rollo', 'Fanta']) await toca(p, '#pantalla button', x); await p.evaluate(() => scrollTo(0, 0)); }],
    ['Cada 10 €,<br>1 € para ti', async (p) => { await toca(p, '.pie button', 'Añadir'); await toca(p, '.nav button', 'Mi tarjeta'); }, false, 'Tu tarjeta, siempre<br>en el móvil'],
    ['Pásalo tú<br>en el kiosco', async (p) => { await toca(p, '#codigo button'); await toca(p, '#barra'); await toca(p, '#pantalla button', 'Ya estoy en el kiosco'); }],
    ['Packs<br>para compartir', async (p) => { await toca(p, '#kB'); await toca(p, '.nav [data-ve=inicio]'); }],
  ] },
};
// La lámina: la frase arriba y la pantalla debajo, a su tamaño exacto en píxeles. Nada se amplía. La última fila de la pantalla se quita: sale a medias, porque el alto no da píxeles justos
const lamina = (T, frase, roja, foto, w, h, pw, ph) => { const u = w / 1320, m = (w - pw) / 2; return `<!DOCTYPE html><meta charset="utf-8"><style>@font-face{font-family:F;src:url(${W}${T.letra[1]});font-weight:100 900}*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;background:${roja ? '#fff' : T.fondo}}
h1{position:absolute;left:0;right:0;top:0;height:${h - ph - m}px;display:flex;flex-direction:column;justify-content:center;text-align:center;color:${roja ? T.fondo : '#fff'};font:800 ${108 * u}px/1.1 F;letter-spacing:-.022em;padding-top:${10 * u}px}h1 small{font-size:${66 * u}px;line-height:1.25;letter-spacing:-.012em;font-weight:700}h1 small+span{font-size:${120 * u}px}
img{position:absolute;left:${m}px;bottom:${m}px;width:${pw}px;height:${ph - 1}px;object-fit:none;object-position:0 0;border-radius:${92 * u}px;box-shadow:0 ${26 * u}px ${70 * u}px rgba(${roja ? '20,24,40,.22' : '70,0,6,.28'})}</style><h1><span>${frase.replace(/<small>(.*?)<\/small>/, '</span><small>$1</small><span>')}</span></h1><img src="data:image/png;base64,${foto.toString('base64')}">`; };

(async () => {
  const cuales = process.argv[2] ? [process.argv[2]] : Object.keys(TIENDAS); datos();
  const srv = spawn('python3', [path.join(RAIZ, 'tests/mock_supabase.py')], { env: { ...process.env, BD, PUERTO, PYTHONDONTWRITEBYTECODE: '1' }, stdio: 'ignore' }), b = await chromium.launch(); let mal = [];
  try {
    for (let i = 0; i < 60 && !(await fetch(W + 'js/config.js').then((r) => r.ok, () => false)); i++) await new Promise((s) => setTimeout(s, 100));
    for (const t of cuales) for (const [sub, w, h] of MEDIDAS.slice(0, process.env.UNA ? 1 : 2)) {
      const T = TIENDAS[t], escala = Math.round(w * 1060 / 1320) / ANCHO, sale = path.join(process.env.SALE || __dirname, t);
      const c = await b.newContext({ viewport: { width: ANCHO, height: ALTO }, deviceScaleFactor: escala, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(8000);
      p.on('pageerror', (e) => mal.push(`${t}: ${e.message}`)); p.on('response', (r) => r.status() >= 400 && mal.push(`${t}: ${r.status()} ${r.url()}`));
      await c.addInitScript(() => { window.Capacitor = { Plugins: { StatusBar: { setStyle: (x) => { window.hora = x.style; } } }, isNativePlatform: () => true, getPlatform: () => 'ios' }; }); // como dentro de la app instalada
      await (await c.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: ARRIBA, topMax: ARRIBA, bottom: ABAJO, bottomMax: ABAJO } });
      if (t === 'kebab') await p.clock.install({ time: new Date('2027-01-11T09:41:00+01:00') }); // los puntos del Kebab empiezan el 1 de enero de 2027: antes, la app lo avisa
      // Ana se da de alta como cualquiera; su número se cambia por uno que no existe
      await p.goto(W + T.pagina); await p.waitForFunction(() => typeof Api !== 'undefined' && typeof Club !== 'undefined'); const tel = '6' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'), n = conControl(TARJETA[t]);
      sql(`update tarjetas set estado='disponible', cliente_id=null where codigo='${n}'`); // la soltó la Ana de la vuelta anterior
      await p.evaluate(async ([k, x]) => { await Api.entrarAnonimo(); await Api.rpc('app_alta', { p_nombre: 'Ana', p_telefono: x, p_acepta_datos: true, p_acepta_ofertas: true, p_cumple: null, p_club: k, p_codigo: null }); }, [t, tel]);
      if (t === 'supermercado') { sql(`delete from tickets; delete from movimientos; delete from tarjetas where codigo='${n}'; update tarjetas set codigo='${n}' where cliente_id=(select id from clientes where telefono='${tel}')`); compras(n); }
      await p.goto(W + T.pagina); await p.reload(); await p.addScriptTag({ path: path.join(RAIZ, 'app-movil/iphone.js') }); await p.waitForTimeout(1500); // con lo que solo lleva la app de iPhone
      let i = 0; const l = await b.newPage({ viewport: { width: w, height: h } }); // la lámina, en otra pestaña y a tamaño real
      for (const [frase, llega, roja, sinEuros] of T.frases) { i++;
        await llega(p); await p.waitForFunction(() => !document.querySelector('#toast.on')); await p.waitForTimeout(700); // sin el aviso de lo último que se ha tocado
        await p.evaluate(() => Promise.all([...document.images].filter((x) => x.getBoundingClientRect().top < innerHeight && !x.complete).map((x) => new Promise((s) => { x.onload = x.onerror = s; }))));
        await p.evaluate(([b, c]) => { let e = document.getElementById('movil'); if (!e) { e = document.createElement('div'); e.id = 'movil'; e.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;pointer-events:none'; document.documentElement.append(e); } e.innerHTML = `${b}<i style="position:absolute;left:50%;bottom:8px;width:132px;height:5px;margin-left:-66px;border-radius:9px;background:${c}"></i>`; }, [barra(roja ? '#fff' : '#111'), '#111']);
        if (await p.evaluate(() => window.hora === 'DARK') !== !!roja) mal.push(`${t} ${i}: en el iPhone la hora no sale de ese color`);
        const foto = await p.screenshot(), pw = foto.readUInt32BE(16), ph = foto.readUInt32BE(20);
        for (const [dice, dir] of [[frase, path.join(sale, sub)], [sinEuros, path.join(sale, 'sin-euros', sub)]]) if (dice) {
          await l.setContent(lamina(T, dice, roja, foto, w, h, pw, ph)); await l.evaluate(() => document.fonts.ready.then(() => document.images[0].decode())); fs.mkdirSync(dir, { recursive: true });
          const s = await l.screenshot({ path: path.join(dir, `${i}.png`) }); if (s.readUInt32BE(16) !== w || s.readUInt32BE(20) !== h || s[25] !== 2) mal.push(`${t} ${i}: no sale de ${w} × ${h} sin transparencia`);
        }
      }
      await l.close();
      await c.close();
    }
  } finally { await b.close(); srv.kill(); }
  console.log(mal.length ? mal.join('\n') : 'sin errores'); process.exit(mal.length ? 1 : 0);
})();
