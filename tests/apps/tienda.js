// La tienda: los pedidos de la app vistos por los dos lados a la vez, el móvil de quien pide y la pantalla del mostrador.
// tienda: el camino entero de un pedido. tiendaLios: dos pantallas, cortes de internet y sesión. tiendaPermisos: lo que ve cada trabajador, lo agotado y la pausa.
const { W, sql, check, movil, tel, texto, ve, leer, alta, entra } = require('./comun');
const HARIRA = [{ ref: 'harira', n: 2, op: {} }], MENU = [{ ref: 'menu-kebab', n: 1, op: { carne: ['pollo'], pan: ['pita'], bebida: ['fanta'], sin: ['cebolla'], extras: ['queso'] } }];
const modo = (m) => sql(`update negocios set pedidos='${m}', pedidos_pausa=false, pedidos_minutos=15, horas=null where id='kebab'; update staff set permisos=null, activo=true; delete from cat_agotados where negocio='kebab'`);
const hora = (f) => new Date(f).toLocaleTimeString('es-ES', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Madrid' });
// espera a que en ese sitio de la pantalla se lea algo
const lee = (p, s, re) => p.waitForFunction(([s, r]) => [...document.querySelectorAll(s)].some((e) => new RegExp(r, 'i').test(e.innerText)), [s, re.source], { timeout: 9000 }).then(() => true, () => false);
const socio = async (nombre) => { const p = await movil(); p.tel = tel(); await alta(p, 'kebab.html', nombre, p.tel); return p; };
const pide = (p, l, nota) => p.evaluate(async ([l, nota]) => {
  const k = await Api.rpc('app_comanda', { p_club: 'kebab', p_lineas: l, p_clave: crypto.randomUUID(), p_total: null, p_nota: nota || null, p_para: null, p_cupon: null, p_premio: null }); if (k.error) return k; await Club.trae(true); location.hash = 'comanda-' + k.id; return k; }, [l, nota]);
// la pantalla de la tienda, apuntando lo que suena, lo que se imprime y los avisos que manda al móvil del cliente
async function mostrador(correo = 'bilal@x.es', ancho = 1024, alto = 768) {
  const c = await movil({ viewport: { width: ancho, height: alto } }); c.avisos = [];
  await c.addInitScript(() => { window._son = 0; const o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window._son++; return o.call(this); }; window.print = () => { window._papel = document.querySelector('#papel').innerText; }; });
  c.on('request', (r) => { if (r.url().endsWith('/enviar-push')) c.avisos.push(JSON.parse(r.postData()).comanda); }); await entra(c, 'caja.html', correo); await c.waitForSelector('#vCaja:not([hidden])'); return c;
}
const boton = (c, q, k) => c.click(`.cm [data-c="${q}:${k.id}"]`), estado = (k) => sql(`select estado from comandas where id=${k.id}`);

async function tienda() {
  modo('antes'); const [p, q, c] = [await socio('Nadia'), await socio('Hugo Peña'), await mostrador()]; await ve(c, '#pdCols .nada');
  // entra solo, suena y pide atención
  const k = await pide(p, MENU, 'La carne muy hecha'); check('Tienda: el pedido entra solo, suena y pide atención', await ve(c, `.cm.llama:has-text("Nadia")`) && await c.evaluate(() => _son > 0) && /^\(1\)/.test(await c.title()));
  const f = await texto(c, '.cm.llama'); check('Tienda: se lee qué lleva, sin qué y lo que ha escrito', /Menú kebab/.test(f) && /Sin cebolla/i.test(f) && /La carne muy hecha/.test(f) && await c.locator('.cm.llama .cm-l em').count() === 1, f);
  // se acepta diciendo en cuánto está: el cliente ve la hora y le llega el aviso
  await boton(c, 'acepta', k); check('Tienda: propone lo que se suele tardar', await texto(c, '#mod .mins .si') === '15\nmin'); await c.click('#mod [data-m="20"]'); await ve(c, `.cm.preparando:has-text("Nadia")`);
  const h1 = hora(sql(`select to_char(lista_para at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') from comandas where id=${k.id}`)); check('Cliente: ve que lo preparan y a qué hora está', await lee(p, '.com', new RegExp(`preparando[\\s\\S]*${h1}`)), await texto(p, '.com'));
  check('Tienda: al aceptarlo, deja de pedirla y avisa a su móvil', c.avisos.join() === String(k.id) && !/^\(/.test(await c.title()), c.avisos);
  // mientras tanto, a otro se le dice que no, con el motivo
  const n = await pide(q, HARIRA); await ve(c, `.cm.llama:has-text("Hugo")`); await boton(c, 'no', n); await c.click('#mod label:has-text("Estamos cerrando")'); await c.click('#noS'); await c.waitForSelector(`.cm:has-text("Hugo")`, { state: 'detached' });
  // se cambia la hora, está listo, no lo estaba, y ahora sí
  await c.click(`[data-c="ver:${k.id}"]`); await c.click('#mod [data-c^="mas:"]'); await c.click('#mod [data-m="5"]'); await c.waitForSelector('#mod:not(.on)', { state: 'attached' }); check('Tienda: cambiar la hora no manda otro aviso', c.avisos.join() === [k.id, n.id].join(), c.avisos);
  check('Cliente: si la tienda no puede, lo sabe y con el motivo', await lee(q, '.com', /cancelado[\s\S]*Estamos cerrando/) && estado(n) === 'cancelado');
  await boton(c, 'listo', k); await ve(c, `.cm.listo:has-text("Nadia")`); check('Cliente: le sale que ya está listo', await lee(p, 'body', /Está listo/) && c.avisos.length === 3, c.avisos);
  await c.click('#hecho button'); check('Tienda: si se equivoca, «Deshacer» lo devuelve a cocina', await ve(c, `.cm.preparando:has-text("Nadia")`) && estado(k) === 'preparando');
  await boton(c, 'listo', k); await ve(c, `.cm.listo:has-text("Nadia")`);
  // se cobra al darlo
  await boton(c, 'cobra', k); check('Tienda: al cobrar se ve el total en grande', await texto(c, '#mod .co-t') === (k.total / 100).toFixed(2).replace('.', ',') + ' €'); await c.click('#coS'); await c.waitForSelector(`.cm:has-text("Nadia")`, { state: 'detached' });
  check('Cliente: entregado, y con sus puntos', await lee(p, '.com', /aproveche/) && +sql(`select puntos from clientes where telefono='${p.tel}' and club='kebab'`) === Math.floor(k.total / 100), sql(`select puntos from clientes where telefono='${p.tel}' and club='kebab'`));
  await c.click('.hch'); await c.click(`.hc[data-c="ver:${k.id}"]`); await c.click('#mod [data-c^="atras:"]'); await c.click('.hch'); check('Tienda: si le dio a entregado sin querer, vuelve y sigue pagado', await ve(c, `.cm.listo:has-text("Nadia"):has-text("Pagado") [data-c="da:${k.id}"]`)); await boton(c, 'da', k);
  // se busca por el número, el nombre sin acentos o el código, y se imprime
  const m = await pide(q, HARIRA, 'Con limón'); await ve(c, `.cm:has-text("Hugo")`); const sale = async (t) => { await c.fill('#pdB', t); return c.locator('.cm').count(); };
  check('Tienda: se busca por el número, el nombre o el teléfono', await sale(String(m.numero)) === 1 && await sale('PENA') === 1 && await sale(q.tel) === 1 && await sale('Zacarías') === 0 && /Ningún pedido/.test(await texto(c, '#pdCols'))); await c.fill('#pdB', ''); await c.evaluate(() => document.activeElement.blur());
  await c.keyboard.type(m.codigo); await c.keyboard.press('Enter'); check('Tienda: al pasar el código por el lector se abre su pedido', await ve(c, '#mod .fk h3:has-text("Hugo Peña")')); await c.click('#mod [data-c^="imp:"]'); const pa = (await c.evaluate(() => window._papel || '')).replace(/\u00a0/g, ' ');
  check('Tienda: el papel lleva el número, lo que es, la nota y si está pagado', pa.startsWith(m.numero + 'Hugo Peña') && /2 x Harira/.test(pa) && /Con limón/.test(pa) && /POR PAGAR\s*6,00 €/.test(pa), pa); await c.keyboard.press('Escape');
  await boton(c, 'acepta', m); await c.click('#mod [data-m="15"]'); await ve(c, '.cm.preparando'); await boton(c, 'listo', m); await c.click(`.cm.listo [data-c="ver:${m.id}"]`); await c.click('#mod [data-c^="novino:"]'); await c.click('#nvS'); check('Tienda: si no viene, se apunta y no se cobra', await lee(q, '.com', /no recogido/) && sql(`select cobrado is null from comandas where id=${m.id}`) === 't');
  await p.close(); await q.close(); await c.close();
}

async function tiendaLios() {
  modo('llegar'); const [p, a, b] = [await socio('Marta'), await mostrador(), await mostrador('bilal@x.es', 390, 844)];
  const k = await pide(p, HARIRA); check('Tienda: con dos pantallas, el pedido sale en las dos', await ve(a, '.cm:has-text("Marta")') && await ve(b, '.cm:has-text("Marta")') && await a.locator('.llama').count() === 0);
  check('Cliente: enseña su código y se puede leer', (await leer(p, '.cqr svg', ['QRCode'])).includes(k.codigo)); await p.click('[data-p^="aqui:"]'); check('Tienda: cuando dice que ha llegado, lo pide a gritos', await ve(a, '.cm.llama:has-text("Ya está aquí")'));
  // las dos con la hoja de cobrar abierta: cobra una, y la otra ya no puede
  await boton(a, 'cobra', k); await boton(b, 'cobra', k); await b.click('#coS'); check('Tienda: si se cobra en una pantalla, en la otra se cierra y lo dice', await lee(a, '#toast', /ya está cobrado/) && await a.locator('#mod.on').count() === 0 && await ve(a, '.cm.preparando:has-text("Marta")'));
  // se corta justo al dar a «Está listo»: la base lo apunta, la pantalla no se entera y se repite
  await a.route('**/rpc/caja_comanda', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 }); await boton(a, 'listo', k); check('Tienda: si se corta al tocar, lo dice y enseña cómo ha quedado', await lee(a, '#toast', /internet/) && await ve(a, '.cm.listo:has-text("Marta")'));
  await boton(a, 'da', k); await a.waitForSelector('.cm', { state: 'detached' }); check('Tienda: con todo eso, se ha cobrado una sola vez', sql(`select count(*) from movimientos where ticket='app:${k.codigo}' and tipo='compra'`) === '1' && estado(k) === 'entregado');
  // sin internet: se dice, y al volver se pone al día solo
  await a.context().setOffline(true); check('Tienda: sin internet lo dice arriba', await ve(a, '#pdMal:not([hidden])') && /Sin internet desde las \d\d:\d\d/.test(await texto(a, '#pdMal'))); const k2 = await pide(p, MENU); await a.context().setOffline(false);
  check('Tienda: al volver internet, entra lo que faltaba', await ve(a, '.cm:has-text("Marta")') && await a.locator('#pdMal').isHidden());
  // se recarga con el servidor caído: no echa a nadie, espera y se abre sola
  await a.route('**/rest/v1/**', (r) => r.abort()); await a.reload(); check('Tienda: si al abrir no hay internet, espera sin pedir la contraseña', await lee(a, '#nada', /No hay internet/) && await a.locator('#vLogin').isHidden()); await a.unroute('**/rest/v1/**');
  check('Tienda: y se abre sola cuando vuelve', await ve(a, '.cm:has-text("Marta")')); check('Tienda: recién abierta avisa de que hay que tocar para que suene', await a.locator('#pdSon').isVisible() || await a.evaluate(() => Comandas.audio.state === 'running')); await a.mouse.click(500, 740); check('Tienda: con un toque ya puede sonar', await a.waitForSelector('#pdSon', { state: 'hidden' }).then(() => true, () => false));
  // la sesión: caducada se renueva sola; si ya no vale, pide entrar y lo explica
  await a.evaluate(() => { Api.ses.access_token = 'caducado'; }); await boton(a, 'cobra', k2); await a.click('#coS'); check('Tienda: con la sesión caducada se renueva sola y cobra', await ve(a, '.cm.preparando:has-text("Marta")') && estado(k2) === 'preparando');
  await a.waitForSelector('#mod.on', { state: 'detached' }).catch(() => {}); await a.hover(`.cm [data-c="listo:${k2.id}"]`); await a.mouse.down(); await pide(p, HARIRA); await ve(a, '.cm.recibido'); await a.mouse.up(); check('Tienda: si entra otro pedido justo al tocar, el toque no se pierde', await ve(a, `.cm.listo [data-c="ver:${k2.id}"]`));
  await b.evaluate(() => Api.save({ ...Api.ses, access_token: 'caducado', refresh_token: 'gastado' })); check('Tienda: si la sesión ya no vale, vuelve a la entrada y dice por qué', await lee(b, '#lErr', /La sesión ha caducado/) && await b.locator('#vCaja').isHidden());
  await b.click('#bLogin'); const sin = await texto(b, '#lErr'); await b.fill('#lEmail', 'bilal@x.es'); await b.fill('#lPass', 'clave1234'); await b.keyboard.press('Enter'); check('Tienda: sin escribir nada lo dice, y con la tecla de entrar se entra', /Escribe tu correo/.test(sin) && await ve(b, '#pdQ [aria-selected=true]'));
  await b.click('[data-c="col:listo"]'); check('Tienda en el móvil: cada estado en su pestaña y nada se sale', await b.locator('.cm:visible').count() === 1 && await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.close(); await a.close(); await b.close();
}

async function tiendaPermisos() {
  modo('llegar'); const p = await socio('Iker'), pone = (x) => sql(`update staff set permisos=${x ? `array[${x.map((y) => `'${y}'`)}]::text[]` : 'null'} where nombre='Bilal'`), tabs = (c) => c.locator('#tabs button').allInnerTexts(), fuerza = (c, f, a) => c.evaluate(([f, a]) => Api.rpc(f, a).then(() => 'ha dejado', (e) => e.message), [f, a]);
  const NO = 'No tienes permiso para esto. Pídeselo al encargado.', k = await pide(p, HARIRA), P = { p_negocio: 'kebab' };
  pone(['pedidos']); let c = await mostrador(); await ve(c, '.cm'); check('Permisos: con solo pedidos no puede parar, agotar ni ver las tarjetas', !await c.locator('.paso, [data-c^="pausa"]').count() && await c.locator('#tabs').isHidden() && await c.locator('#pdCam').isVisible());
  check('Permisos: y si lo fuerza, la base le dice que no', [await fuerza(c, 'caja_comandas_pausa', { ...P, p_pausa: true, p_minutos: null }), await fuerza(c, 'caja_agotado', { ...P, p_que: 'pollo', p_hasta: 'hoy' }), await fuerza(c, 'caja_ultimas', { ...P, p_cliente: null })].every((x) => x === NO));
  // se lo quitan con la caja abierta: no se queda la pantalla vieja
  pone(['agotar']); check('Permisos: si se le quitan con la caja abierta, se nota solo', await ve(c, '#ago:not([hidden]) .ag') && await c.locator('#ped').isHidden()); check('Permisos: con solo agotar no puede tocar los pedidos', await fuerza(c, 'caja_comanda', { p_id: k.id, p_accion: 'cobrar' }) === NO && estado(k) === 'recibido');
  // se acaba el pollo: en el móvil del cliente salen agotados los platos que lo llevan, y nadie puede pedirlo
  await c.click('.ag:has-text("Pollo")'); await c.click('#aHoy'); await ve(c, '.ag.no:has-text("Pollo")'); const sinPollo = await c.locator('.ag.no').count();
  await p.goto(W + 'kebab.html#plato-kebab-pollo'); await p.reload(); check('Cliente: sin pollo, los platos con pollo salen agotados', sinPollo > 3 && await lee(p, '#pantalla', /Se ha acabado por hoy/) && await p.locator('#fiC').count() === 0, sinPollo); const no = await pide(p, MENU); check('Cliente: y si ya lo tenía puesto, no se le cobra algo que no hay', !!no.error, no.error);
  await c.click('.ag.no:has-text("Pollo")'); await c.click('#aSi'); await c.waitForSelector('.ag.no', { state: 'detached' }); await p.reload(); check('Cliente: cuando vuelve a haber, se puede pedir', await ve(p, '#fiC')); await c.close();
  pone([]); c = await mostrador(); check('Permisos: sin ninguno se le dice a quién pedirlo', await lee(c, '#nada', /Pídeselo al encargado/) && await c.locator('#tar, #ped, #ago').evaluateAll((l) => l.every((e) => e.hidden))); await c.close(); pone(null);
  // la pausa
  c = await mostrador(); check('Permisos: con todos, ve los tres apartados', (await tabs(c)).map((t) => t.replace(/\W*\d+$/, '')).join() === 'Pedidos,Tarjetas,Agotado', await tabs(c)); await c.click('[data-c="min:5"]'); await c.click('[data-c="min:5"]'); await c.click('[data-c="pausa:1"]'); await ve(c, '.pdE.para'); const pa = await pide(p, HARIRA);
  check('Tienda: en pausa no entra ninguno, y al cliente se le explica', /no podemos coger más pedidos/.test(pa.error), pa.error); await c.click('[data-c="pausa:0"]'); await ve(c, '.pdE:not(.para)'); check('Tienda: los minutos se quedan guardados', sql("select pedidos_minutos||' '||pedidos_pausa from negocios where id='kebab'") === '25 false', sql("select pedidos_minutos||' '||pedidos_pausa from negocios where id='kebab'")); await c.close();
  // el súper no sabe nada del Kebab
  sql("insert into auth.users select gen_random_uuid(),'sara@x.es' where not exists (select 1 from auth.users where email='sara@x.es'); insert into staff(user_id,nombre,rol,negocio) select id,'Sara','cajero','supermercado' from auth.users where email='sara@x.es' on conflict do nothing"); c = await mostrador('sara@x.es');
  check('Súper: su caja no enseña nada del Kebab', await c.locator('#tabs').isHidden() && await c.locator('#sNeg').isHidden() && await c.locator('#tar').isVisible() && !/kebab|pedido/i.test(await texto(c, '#vCaja')) && /super/.test(await c.getAttribute('#logo', 'src')), await texto(c, '#vCaja'));
  check('Súper: ni forzándolo', [await fuerza(c, 'caja_comandas', { ...P, p_marca: null }), await fuerza(c, 'caja_comanda', { p_id: k.id, p_accion: 'cobrar' }), await fuerza(c, 'caja_ultimas', { ...P, p_cliente: null })].every((x) => x === NO)); await c.close(); await p.close();
}
module.exports = { tienda, tiendaLios, tiendaPermisos };
