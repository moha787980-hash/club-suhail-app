/* Sirve la muestra como se ve al abrir el enlace privado: la página de fuera en un sitio y la muestra en otro, dentro de un marco cerrado y con su política de contenido.
   CERRADO=1 lo cierra del todo: la muestra no es de ningún sitio y el navegador toma sus propias fotos por las de otra página. Tiene que ir igual (el logo en la foto de la tarjeta).
   Lo usan prueba.cjs y mide.cjs. */
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const TIPOS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', wasm: 'application/wasm', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8' };
const SE_ADMITE = /\.(html|css|js|json|csv|md|txt|wasm|svg|png|jpe?g|gif|webp|woff2?|ttf|otf|mp3|wav|mp4|webm)$/;      // lo que deja pasar el servidor de los enlaces: con otra cosa contesta 415 y no la da
const REGLAS = "default-src 'self' blob: data: 'unsafe-inline' 'wasm-unsafe-eval'; connect-src 'self' blob: data:";
const CERRADO = !!process.env.CERRADO;
const MARCO = (url) => `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Marco</title><style>html,body{height:100%;margin:0}iframe{display:block;width:100%;height:100%;border:0}</style>
<iframe id="artifact" src="${url}" sandbox="allow-scripts${CERRADO ? '' : ' allow-same-origin'} allow-forms allow-popups"></iframe>`;

// comprime: '' (tal cual) o 'br' (como hacen muchos servidores al vuelo con lo que se deja)
module.exports = function sirve(donde, puerto, comprime = '') {
  const carpeta = path.resolve(donde), pedidos = new Map(), faltan = [], guardado = new Map();
  const fuera = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(MARCO(`http://127.0.0.1:${puerto + 1}/index.html`)); });
  const dentro = http.createServer((q, r) => {
    const f = decodeURIComponent(q.url.split(/[?#]/)[0]).slice(1) || 'index.html', ruta = path.join(carpeta, f); pedidos.set(f, (pedidos.get(f) || 0) + 1);
    if (!ruta.startsWith(carpeta + path.sep) || !fs.existsSync(ruta) || !fs.statSync(ruta).isFile()) { faltan.push(f); r.writeHead(404); return r.end(); }
    if (!SE_ADMITE.test(ruta)) { faltan.push(f); r.writeHead(415); return r.end(); }
    let b = fs.readFileSync(ruta); const ext = path.extname(f).slice(1), cab = { 'Content-Type': TIPOS[ext] || 'application/octet-stream', 'Content-Security-Policy': REGLAS, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=60', ...(CERRADO && { 'Access-Control-Allow-Origin': '*' }) };
    if (comprime && !/^(webp|jpg|png|woff2)$/.test(ext)) { if (!guardado.has(f)) guardado.set(f, zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })); b = guardado.get(f); cab['Content-Encoding'] = 'br'; }
    cab['Content-Length'] = b.length; r.writeHead(200, cab); r.end(b);
  });
  return new Promise((bien, mal) => { fuera.on('error', mal); dentro.on('error', mal); fuera.listen(puerto, '127.0.0.1', () => dentro.listen(puerto + 1, '127.0.0.1', () => bien({ url: `http://localhost:${puerto}/`, pedidos, faltan, cierra: () => { for (const s of [fuera, dentro]) { s.close(); s.closeAllConnections(); } } }))); });
};
module.exports.SE_ADMITE = SE_ADMITE;
