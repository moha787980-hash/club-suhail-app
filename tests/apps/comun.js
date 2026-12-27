// Lo que comparten todas las pruebas de las apps: el navegador, las esperas, la base de datos y los lectores de códigos. Aquí no hay pruebas.
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const BD = process.env.BD || 'club', W = `http://localhost:${process.env.PUERTO || 8787}/`;
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', BD, '-Atqc', q]).toString().trim();
const caja = (q) => sql(`begin;set local request.jwt.claim.role='service_role';select ${q};commit`);
let bien = 0, mal = 0; const errores = [];
const check = (n, ok, extra) => { if (ok) { bien++; console.log('  OK  ', n); } else { mal++; console.log('  FALLO', n, extra ?? ''); } };
const tel = () => '6' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
let nav, lector;

async function movil(op = {}) {
  const c = await nav.newContext({ viewport: { width: 390, height: 760 }, serviceWorkers: 'block', timezoneId: 'Europe/Madrid', ...op }), p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errores.push(p.url() + ' ' + e.message));
  // al cerrar una ventana, el historial tarda un momento en quedarse como estaba. Una persona no cambia la dirección en ese momento; la prueba, sí
  for (const x of ['goto', 'reload']) { const va = p[x].bind(p); p[x] = async (...a) => { await p.waitForFunction(() => typeof Capas === 'undefined' || !Capas.marca() || Capas.arriba(), null, { timeout: 1500 }).catch(() => {}); return va(...a); }; }
  return p;
}
const texto = async (p, s = 'body') => (await p.innerText(s)).replace(/\u00a0/g, ' '); // «6,50 €» va pegado para que no se parta: aquí se lee como un espacio normal
const ve = async (p, s) => { try { await p.waitForSelector(s, { timeout: 7000 }); return true; } catch (e) { return false; } };
const foto = async (p, s) => (await p.locator(s).screenshot()).toString('base64');
// Lee los códigos de una captura con el mismo lector que lleva la app
const leer = async (p, s, tipos) => lector.evaluate(async ([b, formats]) => {
  const i = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d'); g.drawImage(i, 0, 0);
  return (await ZXingWASM.readBarcodes(g.getImageData(0, 0, i.width, i.height), { formats, tryHarder: true })).map((x) => x.text);
}, [await foto(p, s), tipos]);

async function alta(p, pag, nombre, t) {
  await p.goto(W + pag + '#entrar'); await p.fill('#aN', nombre); await p.fill('#aT', t); await p.check('#aC'); await p.evaluate(() => Club.trae()); await p.click('#fEntrar .cta'); // aunque lleguen datos a mitad, no se borra lo escrito
  if (!await ve(p, 'text=Ya eres socio')) throw new Error('no se ha podido dar de alta: ' + await texto(p, '#aE'));
}
const tarjetaDe = (t, club) => sql(`select t.codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='${t}' and c.club='${club}'`);
const entra = async (p, pag, correo) => { await p.goto(W + pag); await p.fill('#lEmail', correo); await p.fill('#lPass', 'clave1234'); await p.click('#bLogin'); };
const puntos = (cod) => +sql(`select puntos from clientes c join tarjetas t on t.cliente_id=c.id where t.codigo='${cod}'`);
// Un ticket de verdad, como lo manda la caja
const detalle = { n: '001-004793', codigo: '9800000047934', l: [{ n: 'Leche entera 1 L', q: 6, p: 95, i: 570 }, { n: 'Ternera de primera', q: 0.634, kg: true, p: 1190, i: 754 }, { n: 'Knor de pollo', q: 3, p: 60, i: 180, o: 80 }, { n: 'Perfume Yara 100 ml', q: 1, p: 3626, i: 3626 }],
  cupon: 50, total: 5000, ahorro: 130, pago: 'efectivo', entrega: 10000, cambio: 5000, iva: [{ t: 4, b: 548, c: 22 }, { t: 21, b: 3661, c: 769 }] };

async function abre() {
  nav = await chromium.launch();
  for (const [e, n, r, g] of [['encargado@x.es', 'Encargado', 'admin', 'null'], ['oscar@x.es', 'Oscar', 'cajero', "'kebab'"]]) if (!+sql(`select count(*) from auth.users where email='${e}'`)) { sql(`insert into auth.users values (gen_random_uuid(),'${e}')`); sql(`insert into staff(user_id,nombre,rol,negocio) select id,'${n}','${r}',${g} from auth.users where email='${e}'`); }
  sql("update negocios set suma_puntos=true where id='kebab'"); sql("update reglas set puntos_bienvenida=0, centimos_por_tramo=500, fechas_dobles='{}' where negocio='supermercado'"); sql("update reglas set centimos_por_tramo=100 where negocio='kebab'"); sql("update recompensas set activa=true, stock=greatest(stock,20)");
  lector = await (await nav.newContext({ serviceWorkers: 'block' })).newPage(); await lector.goto(W + 'js/lector/LICENCIA.txt'); await lector.addScriptTag({ url: W + 'js/lector/zxing.js' });
  await lector.evaluate((u) => ZXingWASM.prepareZXingModule({ overrides: { locateFile: (p) => u + 'js/lector/' + p } }), W);
}
async function cierra() { check('Sin errores de JavaScript', !errores.length, errores); await nav.close(); console.log(`\n${bien} correctas, ${mal} fallos`); process.exit(mal ? 1 : 0); }
module.exports = { BD, W, sql, caja, errores, check, tel, movil, texto, ve, foto, leer, alta, tarjetaDe, entra, puntos, detalle, abre, cierra };
