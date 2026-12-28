// Monta la muestra para tocar de una de las dos tiendas, con las apps tal como estén en el proyecto y la base de datos de verdad dentro.
//
//   node herramientas/muestra/monta.mjs <kebab|super> [carpeta del proyecto]        (si no se dice, el proyecto donde está este archivo)
//
// Deja una carpeta con todo, lista para abrir: sitio-kebab o sitio-super. Tarda unos segundos. Dónde la deja, y de dónde coge PGlite y la caja, está en sitios.cjs.
// Las páginas del proyecto no se copian a mano ni se cambian por dentro: se les pone delante muestra/marco.js, que es quien hace de internet y de móvil.
// Al lado deja la lista de sus archivos lista para enviarla (sitio-….envio-1.json, y otra más si pasan de 256).
// Si algo de lo que busca ya no está, se para y dice qué; la muestra que hubiera antes se queda como estaba.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { haceBase, empaqueta, enLetras, lee } from './monta/base.mjs'; import { ponPglite } from './monta/pglite.mjs'; import { montaCaja, secretos, nombres } from './monta/caja.mjs'; import sitios from './sitios.cjs'; import { SE_ADMITE } from './servidor-marco.cjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), F = AQUI + '/fuente', CAJA = sitios.caja, PGLITE = [sitios.pglite + '/dist', sitios.pglite].find((d) => fs.existsSync(d + '/pglite.wasm')), VERSION = '0.6.4';
const TOPE = 256, NOTA = 'no llega a nadie y se borra al cerrar.';

const TIENDAS = {
  kebab: {
    negocio: 'kebab', sitio: 'sitio-kebab', titulo: 'App Kebab Suhail', nombre: 'Kebab Suhail', tienda: 'La tienda', paginas: ['kebab.html', 'caja.html', 'admin.html'], legales: /-kebab\.html$/,
    logo: 'img/logo-kebab.webp', icono: 'img/icon-kebab-192.png', letra: 'img/rubik.woff2', marca: '#b3000e', boton: '#f8d056',
    buscar: 'Muestra para tocar de las apps de un kebab, las tres a la vez: la del cliente, la pantalla de la tienda y la del encargado. El cliente elige con calma en el móvil, lleva la lista al kiosco, donde pide y paga él solo, y se hace la tarjeta del móvil como quien lee el QR del cartel. La tienda marca lo que se acaba y el encargado cambia los precios, y se ve al momento en el móvil. Datos inventados, sin conexión con la tienda de verdad.',
    frases: ['Elige un menú en el móvil del cliente y mira lo que lleva en la mano delante del kiosco.', 'Hazte la tarjeta, como quien lee el QR del cartel, y guárdala en el móvil.', 'Marca algo agotado en la tienda y cambia un precio en Gestión: el móvil lo enseña al momento.'],
    nota: 'El kiosco no sale aquí: es una máquina aparte. Los clientes y las tarjetas son inventados, y lo que hagas ' + NOTA,
    movil: { pagina: 'kebab.html', guarda: { 'clubSuhail.lado': '"kebab"' } }, gestion: { guarda: { 'clubSuhail.gestion': 'kebab' } },
  },
  super: {
    negocio: 'supermercado', sitio: 'sitio-super', titulo: 'App Supermercado Suhail', nombre: 'Supermercado Suhail', tienda: 'Tu caja', paginas: ['index.html', 'admin.html'], legales: /-supermercado\.html$/,
    logo: 'img/logo-super.svg', icono: 'img/icon-192.png', letra: 'img/mont.woff2', marca: '#022794', boton: '#fcce06',
    buscar: 'Muestra para tocar de la app de socios de un supermercado, junto a la caja de la tienda y la app del encargado. Se crea la cuenta en el móvil y sale sola en la caja, se pasa su código, se cobra una compra y los puntos y el ticket llegan al móvil. También están las cinco ofertas de la semana. Datos inventados, sin conexión con la tienda de verdad.',
    frases: ['Crea tu cuenta en el móvil del cliente: sale sola en tu caja y en Gestión.', 'Pasa su código por la caja, mete una compra y cobra: los puntos y el ticket llegan al móvil.', 'Mira tus cinco ofertas en el móvil y cámbialas desde Gestión.'],
    nota: 'Los clientes y las compras son inventados. Lo que hagas aquí ' + NOTA,
    movil: { pagina: 'index.html', guarda: { 'clubSuhail.lado': '"super"' } }, quita: /\s*<a class="pkeb"[^>]*>[^<]*<\/a>/,     // el enlace de la portada a la app del Kebab: esta es solo del súper
    gestion: { guarda: { 'clubSuhail.gestion': 'supermercado' } },
  },
};

const para = (t) => { throw new Error(t); }, avisos = [];
const cual = process.argv[2], T = TIENDAS[cual], P = path.resolve(process.argv[3] || AQUI + '/../..'), WEB = P + '/web';
if (!T) { console.error('Uso: node monta.mjs <kebab|super> [carpeta del proyecto]'); process.exit(2); }
const FIN = `${path.resolve(sitios.salida)}/${T.sitio}`, D = FIN + '.a-medias';                                                                          // se monta aparte y solo se cambia si sale bien
const pon = (f, x) => { fs.mkdirSync(path.dirname(`${D}/${f}`), { recursive: true }); fs.writeFileSync(`${D}/${f}`, x); };
const copia = (de, a) => { if (!fs.existsSync(de)) para('No encuentro ' + de); fs.mkdirSync(path.dirname(`${D}/${a}`), { recursive: true }); fs.copyFileSync(de, `${D}/${a}`); };
const todos = (d, r = '') => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? todos(`${d}/${x.name}`, `${r}${x.name}/`) : [r + x.name]));

async function monta() {
  if (!fs.existsSync(WEB + '/js/api.js')) para(`${P} no parece la carpeta del proyecto: no está web/js/api.js`);
  if (!PGLITE) para(`Falta PGlite, la base de datos que va dentro de la muestra: no está en ${sitios.pglite}.\nBájalo con «npm pack @electric-sql/pglite@${VERSION}», ábrelo con «tar xf» y di dónde ha quedado: PGLITE=/esa/carpeta/package node …/monta.mjs ${cual}`);
  if (T.negocio === 'supermercado' && !fs.existsSync(CAJA)) para(`Falta la caja de la tienda: no está en ${CAJA}. Es el archivo caja-suhail.html de la 14.6, que no va en el proyecto porque lleva claves. Di dónde está con la variable CAJA`);
  const version = JSON.parse(lee(path.dirname(PGLITE) + '/package.json')).version; if (version !== VERSION) avisos.push(`PGlite es la ${version} y esto está hecho y probado con la ${VERSION}`);
  fs.rmSync(D, { recursive: true, force: true });

  // ---------- 1. La base de datos, hecha con las migraciones del proyecto ----------
  const base = await haceBase({ pglite: PGLITE, proyecto: P, negocio: T.negocio, propios: F + '/datos' });
  pon('base/datos.txt', enLetras(empaqueta(base.archivos)));
  const hoy = lee(F + '/datos/hoy.sql'); if (/`|\$\{|\\/.test(hoy)) para('fuente/datos/hoy.sql lleva un acento grave, una barra o ${: no se puede escribir dentro de un archivo .js');
  pon('base/hoy.js', `// Lo que se ejecuta al abrir la muestra: es fuente/datos/hoy.sql\nexport default \`${hoy}\`;\n`);
  const motor = ponPglite(PGLITE, D + '/base/pglite');

  // ---------- 2. Las páginas del proyecto, con lo que cada una llama ----------
  const legales = fs.readdirSync(WEB).filter((f) => T.legales.test(f)), piezas = new Set();
  for (const f of [...T.paginas, ...legales]) {
    let t = lee(`${WEB}/${f}`).replace(',viewport-fit=cover', '').replace(/<link rel="manifest"[^>]*>/, '').replace(/(\.(?:js|css))\?\d+"/g, '$1"');   // la muestra no llega hasta los bordes ni se instala, y nadie tiene una de antes guardada: sobra el «?2»
    if (T.quita && f === T.movil.pagina) { if (!T.quita.test(t)) para(`web/${f} ya no tiene lo que aquí se quita: ${T.quita}`); t = t.replace(T.quita, ''); }
    t = t.replace("titular:'[FALTA: titular]'", "titular:'Kebab Suhail'");   // mientras no esté puesto a nombre de quién va el Kebab, la muestra no enseña el hueco
    const cabeza = t.match(/<head(?:\s[^>]*)?>/g) || []; if (cabeza.length !== 1) para(`web/${f} no tiene un <head>, y ahí va el guion de la muestra`);
    pon('app/' + f, t.replace(cabeza[0], () => cabeza[0] + '<script src="../muestra/marco.js"></script>'));
    for (const m of t.matchAll(/(?:src|href)="((?:js|css)\/[^"?#]+)"/g)) piezas.add(m[1]);
  }
  for (const f of piezas) if (f !== 'js/config.js') pon('app/' + f, lee(`${WEB}/${f}`));
  if (!piezas.has('js/config.js') || !piezas.has('js/api.js')) para('Las páginas ya no cargan js/config.js y js/api.js: por ahí entra el servidor de la muestra');
  pon('app/js/config.js', "// En la muestra no hay servidor de verdad: contesta la portada (muestra/servidor.js)\nwindow.CLUB_CONFIG = { url: '', anonKey: 'muestra', app: window.CLUB_CONFIG_APP || 'cliente' };\n");

  // ---------- 3. La caja de siempre, solo en la del súper ----------
  let caja = null; const de = (n) => ({ clave: 'clubSuhail.sesion.' + n, valor: (id, email) => JSON.stringify({ access_token: 'tok-' + id, refresh_token: 'r-' + id, expires_at: 4102444800, user: { id, email } }) });
  const sesion = (n, id, email) => { const s = de(n); return { clave: s.clave, valor: s.valor(`00000000-0000-4000-8000-00000000000${id}`, email) }; }, precio = (o) => Math.round(parseFloat(o.precio.replace(',', '.')) * 100);
  if (T.negocio === 'supermercado') {
    caja = montaCaja({ caja: CAJA, letras: sitios.letras, proyecto: P, destino: D + '/app' });
    if (base.datos.ofertas.length !== 5 || base.datos.ofertas.some((o) => !/^\d+(,\d+)?\s*€$/.test(o.precio || ''))) para('Esperaba las cinco ofertas del encargado, con su precio, y hay: ' + JSON.stringify(base.datos.ofertas));
  }
  const productos = (caja ? base.datos.ofertas : []).map((o, i) => ({ code: ean('84000000100' + (i + 1)), name: `${o.titulo} ${o.cantidad || ''}`.trim(), price: precio(o) / 100, iva: /ml$/.test(o.cantidad || '') ? 21 : 10 }));
  const lista = productos.map((p) => [p.code, 1]), total = () => lista.reduce((n, [, x], i) => n + x * productos[i].price, 0);     // la compra que se mete de golpe: una de cada, y alguna más hasta los 50 €, que ya da para un premio
  for (let i = 0; caja && total() < 50; i = (i + 1) % lista.length) if (productos[i].price < 10) lista[i][1]++;

  // ---------- 4. La portada y lo que la mueve ----------
  // el logo va escrito dentro de marco.js: es para la foto de la tarjeta, donde el navegador no admite el de su sitio (lo cuenta allí)
  const logo = `data:image/webp;base64,${fs.readFileSync(`${WEB}/${T.logo}`).toString('base64')}`; if (!lee(F + '/muestra/marco.js').includes("'{{logo}}'")) para('muestra/marco.js ya no tiene el hueco del logo');
  for (const f of fs.readdirSync(F + '/muestra')) if (caja || f !== 'caja-suhail.js') pon('muestra/' + f, lee(`${F}/muestra/${f}`).replace("'{{logo}}'", () => `'${logo}'`));
  const pesa = (f) => ({ url: f, bytes: fs.statSync(`${D}/${f}`).size });
  const M = {
    negocio: T.negocio,
    base: { motor: pesa('base/pglite/pglite.wasm'), piezas: pesa('base/pglite/pglite.txt'), datos: pesa('base/datos.txt') },
    pantallas: {
      movil: { es: 'movil', titulo: 'La app en el móvil del cliente', pagina: 'app/' + T.movil.pagina, guarda: T.movil.guarda },
      tienda: caja ? { es: 'caja', titulo: 'La caja del supermercado', pagina: 'app/caja-suhail.html', ancho: [560, 1120], productos }
        : { es: 'tienda', titulo: 'La pantalla de la tienda', pagina: 'app/caja.html', sesion: sesion('caja', 2, 'tienda@example.com') },
      gestion: { es: 'gestion', titulo: 'Gestión, la app del encargado', pagina: 'app/admin.html', guarda: T.gestion.guarda, sesion: sesion('admin', 1, 'encargado@example.com') },
    },
    compra: caja ? { euros: Math.floor(total() + 0.001), lista } : null, ajena: ean('962791482630'),                                  // un código bien hecho que no es de nadie
  };
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), [ancho, alto] = medidas(`${WEB}/${T.logo}`);
  if (T.buscar.length > 600) para('La descripción pasa de 600 letras');
  const pone = { titulo: esc(T.titulo), buscar: esc(T.buscar), icono: 'app/' + T.icono, letra: 'app/' + T.letra, marca: T.marca, boton: T.boton, tienda: esc(T.tienda), logo: 'app/' + T.logo, logoAncho: ancho, logoAlto: alto, nombre: esc(T.nombre),
    frases: T.frases.map((x) => `<li>${esc(x)}</li>`).join(''), nota: esc(T.nota), muestra: JSON.stringify(M).replace(/</g, '\\u003c') };
  pon('index.html', lee(F + '/portada.html').replace(/\{\{(\w+)\}\}/g, (x, k) => pone[k] ?? para('portada.html pide ' + x)));

  // ---------- 5. Las fotos: solo las que nombra una página, un estilo, un guion o la base ----------
  const escrito = (f) => /\.(html|css|js)$/.test(f) && !/^(base|muestra)\//.test(f) && !/caja-suhail/.test(f), FOTO = /img\/[A-Za-z0-9_][A-Za-z0-9_./-]*\.(?:webp|jpe?g|png|svg|woff2)/g;
  const enCodigo = todos(D).filter(escrito).flatMap((f) => lee(`${D}/${f}`).match(FOTO) || []), enBase = base.texto.match(FOTO) || [];
  if (piezas.has('js/catalogo.js') && !/mini[^\n]*?replace\([^\n]*?-t\.webp/.test(lee(WEB + '/js/catalogo.js'))) avisos.push('en js/catalogo.js ya no veo cómo se llaman las fotos pequeñas (mini, «-t.webp»): mira que salgan todas');
  const fotos = new Set([T.icono, T.letra, T.logo, ...enCodigo, ...enBase]); let faltan = 0;
  for (const f of [...fotos]) if (/^img\/k\/.*\.webp$/.test(f) && !/-t\.webp$/.test(f)) fotos.add(f.replace(/\.webp$/, '-t.webp'));
  for (const f of fotos) {
    if (fs.existsSync(`${WEB}/${f}`)) copia(`${WEB}/${f}`, 'app/' + f);
    else if (enBase.includes(f)) { faltan++; avisos.push(`la base pide ${f} y no está en el proyecto`); } else if (!/-t\.webp$/.test(f)) avisos.push(`una página nombra ${f} y no está en el proyecto`);
  }

  repasa(caja, legales, base); fs.rmSync(FIN, { recursive: true, force: true }); fs.renameSync(D, FIN); resumen(base, motor, caja, faltan);
}

// Los dos primeros números de 12 y el de control, como los códigos de barras de la tienda
function ean(x) { const d = x.padEnd(12, '0').slice(0, 12), s = [...d].reduce((n, c, i) => n + c * (i % 2 ? 3 : 1), 0); return d + ((10 - (s % 10)) % 10); }
// Ancho y alto de una foto .webp, para que la portada no dé un salto al cargar
function medidas(f) {
  const b = fs.readFileSync(f), tipo = b.toString('latin1', 12, 16);
  if (tipo === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (tipo === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

// ---------- Antes de darla por buena ----------
function repasa(caja, legales, base) {
  const L = todos(D), texto = L.filter((f) => /\.(html|css|js|txt)$/.test(f)).map((f) => [f, lee(`${D}/${f}`)]), app = (f) => (texto.find(([x]) => x === 'app/' + f) || [])[1] || '';
  // lo que marco.js usa por su nombre tiene que seguir existiendo en las apps. Sin lo primero no hay muestra; sin lo segundo la hay, pero algo no irá igual
  const USA = [['js/api.js', 'const Api', 'sel(', 'salir('], ['js/club.js', 'const Club', 'trae(', 've(', 'olvida('], ['js/cartera.js', 'const Cartera', 'get apple'], ['admin.html', 'pinta', 'function ir('], ['js/gestion.js', 'Gestion'],
    ...(caja ? [] : [['js/comandas.js', 'const Comandas', 'trae(', 'agotado(', 'echa'], ['js/catalogo.js', 'const Carta', 'const Cesta', 'plato(', 'grupos(', 'agotado(', 'this.fuera']])];
  for (const [f, ...nombres] of USA) for (const n of nombres) if (!app(f).includes(n)) para(`En web/${f} ya no está «${n}», que usa muestra/marco.js`);
  const GUIA = 'que la guía sepa por dónde va o que sus botones toquen algo', FOTO = 'el logo en la foto de la tarjeta';
  const AYUDA = [['js/api.js', 'subir una foto en Gestión', 'subirFoto(', 'headers('], ['js/lector.js', 'el botón de la cámara', 'leerQR'], ['js/club.js', 'enseñar el código del móvil', 'abreCodigo(', 'cierraCodigo('], ['js/club.js', 'decir que aquí no llegan avisos', 'pushTxt'], ['js/gestion.js', 'no recargar Gestión mientras se edita', 'sucio'],
    ['js/cartera.js', FOTO, 'new Image()', "'img/logo-"], ['js/cartera.js', GUIA, 'data-cartera', 'class="lafoto"'], ...(caja ? [] : [['js/club.js', GUIA, 'id="fEntrar"', 'id="aN"', 'id="aT"', 'id="aC"', 'data-kb="quitar"'], ['kebab.html', GUIA, 'data-alta="nueva"', 'data-kb="camara"', "abre.tarjeta"],
      ['js/pedir.js', GUIA, 'class="gr', 'class="ped', 'op-c', 'id="fiC"', "' mal'", 'data-p="ln:', 'data-ve="kiosco"', 'class="kl', 'aria-checked', 'id="kB"', 'data-p="repite:'], ['js/comandas.js', GUIA, 'data-c="ago:', 'id="aHoy"'], ['caja.html', GUIA, 'data-tab="', "ago:['Agotado'"], ['js/gestion.js', GUIA, 'id="tmP"', 'id="tmC"', 'name="tm"', 'id="pP"']])];
  for (const [f, que, ...L] of AYUDA) for (const n of L) if (!app(f).includes(n)) avisos.push(`en web/${f} ya no está «${n}»: puede no ir ${que}. Se arregla en muestra/marco.js y muestra/guia.js`);
  // y las palabras que la guía dice que hay que tocar, tal como se leen en la app
  const DICE = [['js/cartera.js', 'Guardar imagen'], ...(caja ? [] : [['js/pedir.js', 'Mi pedido', 'Ya estoy en el kiosco', 'Ya he pedido', '>Añadir'], ['js/club.js', 'Crear mi tarjeta'], ['js/comandas.js', 'Se ha acabado por hoy'], ['caja.html', 'Agotado'], ['js/gestion.js', '>Cambiar<', 'La da el kiosco', 'Mosaico', 'La tarjeta en el móvil']])];
  for (const [f, ...frases] of DICE) for (const x of frases) if (!app(f).includes(x)) avisos.push(`la guía dice «${x.replace(/[<>]/g, '')}» y en web/${f} ya no pone eso`);
  if (!caja && !base.texto.includes('"alitas"')) avisos.push('la guía manda marcar las alitas y en la carta ya no están: cámbialo en muestra/guia.js (EJEMPLO)');
  // «cartera» es el botón de Apple y de Google. En la muestra no sale nunca (su config.js no lo enciende): solo importa si en la app de verdad ya está encendido
  const servidor = lee(F + '/muestra/servidor.js'), cartera = /wallet:\s*\{[^}]*:\s*true/.test(lee(WEB + '/js/config.js'));
  if (cartera) avisos.push('en la app ya está encendido el botón de la Cartera de Apple o de Google (web/js/config.js), y en la muestra no sale: solo la foto');
  for (const [f, t] of texto) if (/^app\//.test(f)) for (const x of new Set([...t.matchAll(/\/functions\/v1\/([\w-]+)/g)].map((m) => m[1]))) if (x !== 'cartera' && !servidor.includes(`/functions/v1/${x}'`)) avisos.push(`${f} llama a «${x}» y la muestra no sabe contestarle: hay que ponerlo en muestra/servidor.js`);
  const acciones = caja && [...lee(P + '/supabase/functions/tpv/index.ts').matchAll(/case "(\w+)"/g)].map((m) => m[1]).filter((x) => !new RegExp(`\\b${x}(\\(|:)`).test(servidor)); if (acciones && acciones.length) avisos.push(`la función «tpv» de la caja hace ahora «${acciones.join('», «')}» y la de la muestra no: hay que ponerlo en muestra/servidor.js`);
  // nada que no pueda ir: claves, la dirección de la base de verdad, nombres, teléfonos o correos de personas
  const config = lee(WEB + '/js/config.js'), prohibido = [...config.matchAll(/['"]([^'"\s]{20,})['"]/g)].map((m) => m[1]), deVerdad = /https:\/\/([a-z0-9]{15,})\.supabase/.exec(config); if (deVerdad) prohibido.push(deVerdad[1]);
  const gente = caja ? [...nombres(lee(CAJA)), 'supabase\\.co'] : []; if (caja) prohibido.push(...secretos(lee(CAJA)));
  const publico = legales.map((f) => lee(`${WEB}/${f}`)).join() + lee(WEB + '/index.html') + lee(WEB + '/kebab.html'), malos = [];   // lo que ya está a la vista de todos en las páginas de la tienda
  for (const [f, t] of texto) {
    for (const x of prohibido) if (t.includes(x)) malos.push(`${f}: una clave o la dirección de la base de verdad (${x.slice(0, 4)}…)`);
    if (/pglite\//.test(f)) continue;
    for (const m of t.matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?/gi)) if (!/@(example\.com|x\.es)$/i.test(m[0]) && !publico.includes(m[0])) malos.push(`${f}: un correo (${m[0].slice(0, 3)}…)`);
    if (/caja-suhail\.html/.test(f)) for (const m of t.matchAll(/(?<![\d.])(?:\+?34)?[67]\d{8}(?![\d.])/g)) if (!publico.includes(m[0])) malos.push(`${f}: un teléfono (${m[0].slice(0, 3)}…)`);
    for (const x of gente) if (new RegExp(`\\b${x}\\b`, 'i').test(t)) malos.push(`${f}: un nombre que no puede salir (${x.slice(0, 2)}…)`);
  }
  if (malos.length) para('Se ha colado algo que no puede ir:\n  ' + [...new Set(malos)].slice(0, 20).join('\n  '));
  // y las reglas del marco
  for (const [f, t] of texto) if (/\.html$/.test(f)) {
    if (/viewport-fit/.test(t)) para(`${f} lleva viewport-fit`);
    for (const m of t.matchAll(/<(?:script|link|img|iframe|video|audio|source)\b[^>]*?\b(?:src|href)="((?:https?:)?\/\/[^"]+)"/g)) para(`${f} carga algo de fuera: ${m[1]}`);
  }
  for (const f of L) if (!SE_ADMITE.test(f)) para(f + ' no se admite: el servidor de los enlaces no lo deja abrir');
  if (!/<title>[^<]+<\/title>\n<meta name="claude:search" content="[^"]{80,600}">/.test(texto.find(([f]) => f === 'index.html')[1])) para('Detrás de <title> tiene que ir la descripción (claude:search)');
}

function resumen(base, motor, caja, faltan) {
  const L = todos(FIN).map((f) => [f, fs.statSync(`${FIN}/${f}`).size]), MB = (n) => (n / 1e6).toFixed(2).replace('.', ',') + ' MB', suma = (r) => L.filter(([f]) => r.test(f)).reduce((n, [, x]) => n + x, 0);
  const d = base.datos, may = [...L].sort((a, b) => b[1] - a[1])[0];
  const turno = (f) => (f === 'index.html' ? 0 : /\/img\//.test(f) ? 2 : 1), orden = L.map(([f]) => f).sort((a, b) => turno(a) - turno(b)), envios = [],        // en el primer envío, todo lo que hace falta para que ya funcione; si sobra algo, que sean fotos
    al = path.dirname(FIN) + '/'; for (const f of fs.readdirSync(al)) if (f.startsWith(T.sitio + '.envio-')) fs.rmSync(al + f);
  for (let i = 0; i < orden.length; i += TOPE) { envios.push(`${FIN}.envio-${envios.length + 1}.json`); fs.writeFileSync(envios.at(-1), JSON.stringify(orden.slice(i, i + TOPE).map((f) => ({ as: f, path: `${FIN}/${f}` })), null, 1)); }
  console.log(`${FIN}\n  ${L.length} archivos, ${MB(suma(/./))}: motor de la base ${MB(suma(/^base\/pglite/))}, datos ${MB(suma(/datos\.txt/))}, fotos y letras ${MB(suma(/\/img\/|\/letras\//))}, lo demás ${MB(suma(/\.(html|css|js)$/) - suma(/^base\/pglite\/.*\.js$/))}`);
  console.log(`  El más grande, ${may[0]}: ${MB(may[1])}. ${envios.length > 1 ? `Van más de ${TOPE}: hay que mandarlo en ${envios.length} envíos, el primero con index.html` : 'Cabe en un solo envío'}: ${envios.map((f) => path.basename(f)).join(' y ')}`);
  console.log(`  Base: ${base.orden.length} archivos SQL del proyecto, ${d.clientes} clientes inventados, ${caja ? `${d.compras} compras, ${d.ofertas.length} ofertas` : `${d.movil} números para dar en el móvil y ${d.plastico} tarjetas de plástico sin dar, ${d.ofertas.length} promociones`}. De PGlite, ${motor.archivos[0]} de ${motor.archivos[1]} archivos`);
  if (caja && caja.puesto) console.log('  La caja no llevaba el enlace del proyecto: se le ha puesto el de integracion-caja/enlace-app.js');
  for (const a of avisos) console.log('  AVISO: ' + a);
  if (faltan) process.exitCode = 1;
}

monta().catch((e) => { fs.rmSync(D, { recursive: true, force: true }); console.error('\nNo se ha montado. ' + e.message + (process.env.DETALLE ? '\n' + e.stack : '')); process.exit(1); });
