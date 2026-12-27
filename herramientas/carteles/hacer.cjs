/* Imprime a PDF los carteles con el QR: uno A4 por tienda y, para cada una, una hoja con cuatro pequeños (A6) para recortar.
   Uso:  node herramientas/carteles/hacer.cjs <carpeta de salida>      (pide playwright)
   Los textos están en carteles.html y los QR los hace qr.py. Antes de imprimirlos de verdad: python3 herramientas/carteles/qr.py lee <el pdf>  */
const { chromium } = require('playwright'), { existsSync, mkdirSync, readFileSync } = require('fs'), { dirname, join, resolve } = require('path');
const TIENDAS = { kebab: 'Cartel-Kebab', super: 'Cartel-Supermercado' }, sale = process.argv[2] && resolve(process.argv[2]);
if (!sale) { console.log(readFileSync(__filename, 'utf8').split('*/')[0].slice(3)); process.exit(1); }
for (let d = sale, a; d !== a; a = d, d = dirname(d)) if (existsSync(join(d, '.git'))) { console.log('Elige una carpeta de fuera del repositorio: los carteles pesan 8 MB y aquí no se guardan.'); process.exit(1); }

(async () => {
  mkdirSync(sale, { recursive: true });
  const nav = await chromium.launch(); let mal = 0;
  for (const [tienda, nombre] of Object.entries(TIENDAS)) for (const cuatro of [false, true]) {
    const p = await nav.newPage(); await p.emulateMedia({ media: 'print' }); await p.goto('file://' + join(__dirname, 'carteles.html'));
    // la dirección que se lee debajo sale del mismo QR: así no pueden decir cosas distintas
    const url = readFileSync(join(__dirname, `qr-${tienda}.svg`), 'utf8').match(/<title>https:\/\/([^<]+)/)[1];
    const fallos = await p.evaluate(async ([tienda, cuatro, url]) => {
      document.querySelectorAll('.cartel').forEach(c => c.classList.contains(tienda) || c.remove());
      document.querySelectorAll('[data-hasta]').forEach(e => new Date() >= new Date(e.dataset.hasta + 'T00:00') && e.remove());
      const c = document.querySelector('.cartel'); c.querySelector('.dir span').textContent = url; document.title = c.querySelector('.logo').alt + ': cartel con el QR';
      if (cuatro) { const h = document.createElement('div'); h.className = 'cuatro'; c.before(h); for (let i = 0; i < 4; i++) h.append(c.cloneNode(true)); c.remove(); }
      await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode()));
      // nada cortado ni fuera de su sitio, y las letras de la tienda puestas
      const f = [...document.querySelectorAll('.cartel')].filter(c => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1).map(() => 'hay algo que no cabe');
      document.querySelectorAll('h1,li span,.dir,.abajo p').forEach(e => { const m = document.createRange(); m.selectNodeContents(e); const a = m.getBoundingClientRect(), b = (e.closest('.arriba,.abajo') || e.closest('.cartel')).getBoundingClientRect(); if (a.right > b.right - (b.width * .03)) f.push('se sale: ' + e.textContent); });
      if (![...document.fonts].some(x => x.status === 'loaded')) f.push('faltan las letras'); return f;
    }, [tienda, cuatro, url]);
    [...new Set(fallos)].forEach(x => { mal++; console.log(`  MAL  ${nombre}: ${x}`); });
    const pdf = join(sale, nombre + (cuatro ? '-pequenos' : '') + '.pdf'); await p.pdf({ path: pdf, preferCSSPageSize: true, printBackground: true, pageRanges: '1' }); await p.close(); console.log(pdf);
  }
  await nav.close(); process.exit(mal ? 1 : 0);
})();
