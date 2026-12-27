/* Cuánto pesa y cuánto tarda en abrir, con el freno de red y de procesador de las herramientas de Chrome.
     node herramientas/muestra/mide.cjs <kebab|super>
   4G rápido y 4G lento son los de Chrome (8,1 y 1,4 Mbit/s); el procesador, 4 veces más lento que este ordenador. Cada caso, con y sin compresión al vuelo del servidor. */
const { chromium } = require('playwright'), sirve = require('./servidor-marco.cjs'), { salida } = require('./sitios.cjs'), cual = process.argv[2], PUERTO = +process.env.PUERTO || 8992;
if (!/^(kebab|super)$/.test(cual)) { console.error('Uso: node mide.cjs <kebab|super>'); process.exit(2); }
const REDES = { 'sin freno': null, '4G rápido': { latency: 165, downloadThroughput: 1012500, uploadThroughput: 168750 }, '4G lento': { latency: 562.5, downloadThroughput: 180000, uploadThroughput: 84375 } };
const CASOS = process.env.CASO ? [JSON.parse(process.env.CASO)] : [['sin freno', 1, ''], ['4G rápido', 4, ''], ['4G rápido', 4, 'br']], s1 = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
(async () => {
  for (const [red, cpu, comprime] of CASOS) {
    const s = await sirve(`${salida}/sitio-${cual}`, PUERTO, comprime), b = await chromium.launch(), c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block' });
    const p = await c.newPage(), cdp = await c.newCDPSession(p); await cdp.send('Network.enable'); if (REDES[red]) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...REDES[red] }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    let bytes = 0, van = 0; cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; van++; });
    const t0 = Date.now(); await p.goto(`http://127.0.0.1:${PUERTO + 1}/index.html`, { waitUntil: 'commit' }); await p.locator('#que').waitFor(); await p.waitForFunction(() => { const i = document.querySelector('.hoja>img'); return i && i.naturalWidth; }); const portada = Date.now() - t0;
    const bajado = p.waitForFunction(() => document.querySelector('#cuanto').textContent.startsWith('Abriendo'), null, { timeout: 170000 }).then(() => Date.now() - t0); await p.locator('#empezar').waitFor({ state: 'visible', timeout: 170000 }); const lista = Date.now() - t0, b1 = bytes, n1 = van, d = await bajado;
    await p.locator('#empezar').click(); const t1 = Date.now(), movil = p.frameLocator('#movil iframe'); await movil.locator(cual === 'kebab' ? '.hero img' : '#fEntrar #aN').first().waitFor({ timeout: 60000 }); if (cual === 'kebab') await movil.locator('.hero img').first().evaluate((i) => i.complete || new Promise((si) => { i.onload = i.onerror = si; }));
    const usar = Date.now() - t1; await p.waitForTimeout(REDES[red] ? 9000 : 3000); const mem = await cdp.send('Runtime.getHeapUsage'), base = await p.evaluate(() => window.muestraMemoria);
    console.log(`${cual} | ${red}, procesador ${cpu}x, ${comprime ? 'comprimido por el servidor' : 'tal cual'} | portada ${s1(portada)} | todo bajado ${s1(d)} | se puede tocar ${s1(lista)} | tras «Empezar» ${s1(usar)} | bajados ${(b1 / 1e6).toFixed(1)} MB en ${n1} archivos, y ${(bytes / 1e6).toFixed(1)} MB en ${van} al rato | memoria: ${(base / 1e6).toFixed(0)} MB la base y ${(mem.usedSize / 1e6).toFixed(0)} MB la portada`);
    await b.close(); s.cierra();
  }
})().catch((e) => { console.error('FALLO', e.message.slice(0, 500)); process.exit(1); });
