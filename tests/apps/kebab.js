/* La app del Kebab: el cliente, la portada, la carta y el mostrador. Cada una dura menos de 40 segundos.
   kebab: alta, código, sumar puntos y premios. kebabCaja: importes raros, cortes de internet, cupones, otro móvil y devoluciones.
   kebabPortada y kebabCarta: lo que se ve, según se pueda pedir o no. kebabRaros: las cuentas del móvil son las de la base, y lo que pasa cuando falta algo.
   apagado: sin puntos en la app, sin pedidos y con la tarjeta de plástico.
   kioscoTarjeta: los tres sitios de donde puede salir la tarjeta cuando los puntos los lleva el kiosco. kioscoPalabras: todas las pantallas del kiosco, para que ninguna hable de alguien que cobra.
   kioscoCartel: quien abre el cartel en un móvil pequeño, con lo que dejan ver las barras del navegador: que no haya que buscar nada. */
const { W, sql, caja, check, tel, movil, texto, ve, leer, alta, tarjetaDe, entra, puntos } = require('./comun');
const K = W + 'kebab.html', neg = (que) => sql(`update negocios set ${que} where id='kebab'`), prod = (refs, que) => sql(`update cat_productos set ${que} where negocio='kebab' and ref in ('${refs}')`);
const agota = (...l) => sql(`delete from cat_agotados where negocio='kebab'` + (l.length ? `; insert into cat_agotados(negocio,que) values ${l.map((x) => `('kebab','${x}')`).join(',')}` : ''));
const abre = async (p, donde = 'inicio', que = '.cats') => { await p.goto('about:blank'); await p.goto(K + '#' + donde); await p.waitForSelector(que); await p.evaluate(() => Club.trae()); };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const mostrador = async () => { const c = await movil({ viewport: { width: 1000, height: 900 } }); await entra(c, 'caja.html', 'oscar@x.es'); await c.waitForSelector('#vCaja:not([hidden])'); return c; };

async function kebab() {
  const p = await movil(), t = tel();
  await p.goto(K); check('Kebab: sin cuenta se ve la carta y las ofertas', await ve(p, '.hero .hs') && await ve(p, '.cats') && await ve(p, '#pantalla .of') && /Hazte socio gratis/.test(await texto(p)) && await p.locator('.nav button').count() === 5, await texto(p));
  await p.click('.nav [data-codigo]'); check('Kebab: sin cuenta, el botón del código lleva a darse de alta', await ve(p, '#fEntrar'));
  await p.fill('#aN', 'Ana'); await p.fill('#aT', t); await p.click('text=Crear mi cuenta'); check('Kebab: sin aceptar los datos no se crea', !!(await texto(p, '#aE')) && !tarjetaDe(t, 'kebab'));
  await alta(p, 'kebab.html', 'Ana', t); const cod = tarjetaDe(t, 'kebab'); check('Kebab: al apuntarse sale su tarjeta y la caja ya la lee', /Ana/.test(await texto(p, '.sheet .tj')) && (await leer(p, '.sheet .tj svg', ['QRCode'])).includes(cod));
  await p.click('text=Ver mi código'); await p.waitForSelector('#codigo .qr svg');
  check('Kebab: el QR se lee y lleva su número', (await leer(p, '#codigo .qr', ['QRCode'])).includes(cod), cod); check('Kebab: sin código de barras', await p.locator('#codigo .bar').count() === 0);
  // la caja del Kebab
  const c = await mostrador(); check('Caja: el cajero del Kebab entra en el Kebab y no puede cambiar', await c.locator('#sNeg').isHidden() && /kebab/.test(await c.getAttribute('#logo', 'src')));
  await c.fill('#code', cod); await c.click('#bBuscar'); await ve(c, 'text=Ana'); await c.fill('#amt', '34,00');
  // se corta internet justo al cobrar: el servidor lo apunta, la caja no se entera y repite
  await c.route('**/rpc/caja_compra', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
  await c.click('#bCobrar'); await ve(c, '#toast.mal'); await c.waitForSelector('#bCobrar:not([disabled])'); await c.click('#bCobrar'); await ve(c, 'text=ya estaba apuntado');
  check('Caja: si falla internet y repite, el ticket no suma dos veces', puntos(cod) === 34, puntos(cod));
  check('Kebab: el cliente ve los puntos al momento, con el código abierto', await ve(p, '#fiesta') && /\+34/.test(await texto(p, '#fiesta')), await texto(p));
  await p.waitForSelector('#fiesta', { state: 'detached' }); await p.click('[data-cierra]');
  check('Portada: sus puntos y lo que valen, y de ahí a los premios', /34\s*puntos/.test(await texto(p, '.saldo')) && /3,40 €/.test(await texto(p, '.saldo'))); await p.click('.saldo'); await p.waitForSelector('.pr');
  check('Kebab: a los premios también se llega por Ofertas', await p.click('.nav [data-ve=ofertas]').then(() => p.click('.seg [data-ve=premios]')).then(() => ve(p, '.seg [data-ve=premios][aria-selected=true]')));
  const pr = await texto(p, '#pantalla');
  check('Kebab: premios por niveles, lo que falta en gris', /Te faltan 16 puntos/.test(pr) && await p.locator('.pr.no').count() >= 2 && await p.locator('.pr:has-text("Patatas") .boton').count() === 1, pr);
  await p.click('.pr:has-text("Patatas") .boton'); await p.waitForSelector('#reloj'); const k = (await texto(p, '#codigo .num')).trim();
  check('Kebab: el premio da un código de 6 con cuenta atrás', /^[A-HJ-NP-Z2-9]{6}$/.test(k) && /Caduca en (10|9):/.test(await texto(p, '#reloj')), k); check('Kebab: el QR del premio se lee', (await leer(p, '#codigo .qr', ['QRCode'])).includes(k));
  check('Kebab: pedir el premio aún no quita puntos', puntos(cod) === 34);
  await c.fill('#code', k); await c.click('#bBuscar'); await c.click('#bEnt'); await ve(c, 'text=Premio entregado'); check('Caja: entregar el premio resta los puntos', puntos(cod) === 14, puntos(cod));
  check('Kebab: el móvil avisa de que está entregado', await ve(p, 'text=¡Que lo disfrutes!'));
  await c.fill('#code', k); await c.click('#bBuscar'); check('Caja: el mismo código no vale dos veces', await ve(c, 'text=No vale dos veces'));
  await p.goto(K + '#cuenta'); await p.reload(); await p.waitForSelector('[data-borrar]'); check('Kebab: sin botón de llamar (se pide solo por Glovo)', !/Llamar/.test(await texto(p)) && await p.locator('a[href^="tel:"]').count() === 0);
}

async function kebabCaja() {
  const p = await movil(), t = tel(); await alta(p, 'kebab.html', 'Ana', t); const cod = tarjetaDe(t, 'kebab'); caja(`caja_compra('${cod}',3400,'KC-${t}',0,'kebab')`); const c = await mostrador();
  // sin respuesta y sin saber si se apuntó: la compra queda a la vista y no se pierde aunque se recargue o se pase otra vez la tarjeta
  const pasa = async (imp) => { await c.fill('#code', cod); await c.click('#bBuscar'); await c.waitForSelector('#bCobrar:not([disabled])'); await c.fill('#amt', imp); };
  await pasa('12,5,0'); await c.click('#bCobrar'); check('Caja: un importe mal escrito no se cobra', await ve(c, 'text=Escribe bien el total'));
  await c.route('**/rpc/caja_compra', (r) => r.abort(), { times: 1 }); await c.fill('#amt', '1.250,50'); await c.click('#bCobrar'); check('Caja: con un total muy alto pregunta antes', await ve(c, 'text=¿Está bien el total?') && /1\.250,50/.test(await texto(c, '#mod'))); await c.click('#mod #ok');
  check('Caja: «1.250,50» son mil doscientos cincuenta', await ve(c, '#pend') && /1\.250,50/.test(await texto(c, '#pend')), await texto(c, '#pend')); await c.click('#pQ'); await c.click('#mod #ok');
  await c.route('**/rpc/caja_compra', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 }); await pasa('0,50'); await c.click('#bCobrar'); await ve(c, '#pend'); await c.reload(); await c.waitForSelector('#vCaja:not([hidden])');
  await pasa('0,50'); await c.waitForSelector('#pend:not([hidden])'); await c.click('#pR'); await ve(c, 'text=ya estaba apuntado');
  check('Caja: se cortó, se recargó y se repite: apuntada una vez', sql(`select count(*) from movimientos m join tarjetas t on t.cliente_id=m.cliente_id where t.codigo='${cod}' and m.importe_cent=50`) === '1' && await c.locator('#pend').isHidden());
  await pasa('20'); await c.selectOption('#usar', '10'); await c.click('#bCobrar'); check('Caja: para gastar puntos hay que preguntar el nombre', await ve(c, 'text=Pregunta el nombre') && /Ana/.test(await texto(c, '#mod'))); await c.click('#no'); check('Caja: si no coincide, no se gastan', puntos(cod) === 34, puntos(cod));
  // el cupón: se activa en el móvil, sale al pasar la tarjeta y vale una vez
  await abre(p, 'ofertas', '.of'); await p.click('text=Activar'); await ve(p, 'text=Cupón activado');
  await c.fill('#code', cod); await c.click('#bBuscar'); const cup = await ve(c, '.listo') && await texto(c, '.listo'); check('Caja: al pasar la tarjeta sale su cupón, y «Cupón» una vez', cup && cup.match(/Cupón/g).length === 1, cup);
  await c.fill('#code', await c.getAttribute('[data-listo]', 'data-listo')); await c.click('#bBuscar'); await c.waitForSelector('#bEnt'); const cu2 = await texto(c, '#cli'); check('Caja: y al pasar su código también', cu2.match(/Cupón:/g).length === 1, cu2); await c.fill('#code', cod); await c.click('#bBuscar'); await c.waitForSelector('[data-listo]'); await c.click('[data-listo]'); await ve(c, 'text=Cupón usado');
  check('Kebab: el cupón usado no se puede activar otra vez', await ve(p, '.of button[disabled]:has-text("Usado")') || (await p.reload(), await ve(p, '.of button[disabled]:has-text("Usado")')));
  await c.fill('#code', cod); await c.click('#bBuscar'); await c.click('#bApp'); await c.waitForSelector('#cApp'); const cap = await texto(c, '#cApp'); await c.click('#mod .cta'); const o = await movil(); await o.goto(K + '#entrar'); await o.click('[data-alta=ya]'); await o.fill('#aT', t); await o.fill('#aU', cap.trim()); await o.click('#fEntrar .cta:has-text("Entrar")');
  check('Caja: con el código que da se entra en otro móvil', /^\d{6}$/.test(cap.trim()) && await ve(o, 'text=Hola, Ana')); await o.close();
  await c.click('[data-dev][data-q="3400"]'); await c.fill('#dI', '10'); await c.click('#ok'); await ve(c, 'text=Devuelto'); check('Caja: devolver 10 € resta 10 puntos', puntos(cod) === 24, puntos(cod));
  await c.click('[data-dev][data-q="2400"]'); await c.click('#ok'); await c.waitForSelector('text=Devuelta'); check('Caja: devolver el resto no deja puntos negativos', puntos(cod) === 0, puntos(cod));
  await p.goto(K + '#cuenta'); await p.reload(); check('Kebab: la devolución sale en su historial', await ve(p, 'text=Devolución'));
  await c.fill('#code', sql("select codigo from tarjetas where serie='supermercado' limit 1")); await c.click('#bBuscar'); check('Caja: una tarjeta del súper no vale en el Kebab', await ve(c, 'text=no reconocido en esta tienda'));
}

// La portada, a la vista: qué apartados salen y en qué orden, y si algún plato sale dos veces
const mira = (p) => p.evaluate(() => {
  const P = document.querySelector('#pantalla'), alto = (s) => { const e = P.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }, platos = [...P.querySelectorAll('[data-ve^=plato-]')].map((e) => e.dataset.ve);
  return { t: P.innerText, h2: [...P.querySelectorAll('.sobre h2')].map((e) => e.innerText), pos: Object.fromEntries(['.act', '.estado', '.hero', '.cats', '.donde', '.hi', '.club', '.of', '.pls'].map((s) => [s, alto(s)])), dobles: platos.filter((x, i) => platos.indexOf(x) !== i),
    vacios: [...P.querySelectorAll('.tira,.hero,.cats,.platos')].filter((e) => !e.children.length).length, boton: [...new Set([...P.querySelectorAll('.hs .cta')].map((e) => e.innerText))].join(), medio: document.querySelector('.nav .cod').innerText.trim(), mas: P.querySelectorAll('.pl-m').length };
});
const orden = (x, ...l) => l.every((s, i) => x.pos[s] != null && (!i || x.pos[l[i - 1]] < x.pos[s]));

async function kebabPortada() {
  const p = await movil(); neg("pedidos='no', horas=null, pedidos_pausa=false"); agota();
  try {
    await abre(p); let x = await mira(p);
    check('Portada sin pedidos: se ve la carta, dónde está la tienda y luego el club', orden(x, '.hero', '.cats', '.donde', '.club'), x.pos);
    check('Portada sin pedidos: ningún botón promete pedir en la app', x.boton === 'Ver' && x.medio === 'Carta' && !x.mas && !/\bPedir\b/.test(x.t), [x.boton, x.medio, x.mas]);
    check('Portada: la dirección abre el mapa y a domicilio abre Glovo', /maps/.test(await p.getAttribute('.donde a:has-text("Cómo llegar")', 'href')) && /glovoapp/.test(await p.getAttribute('.donde a:has-text("A domicilio")', 'href')));
    neg("pedidos='llegar'"); await abre(p); x = await mira(p);
    check('Portada con pedidos: explica cómo va y deja pedir; la tienda, al final', orden(x, '.estado', '.hero', '.cats', '.club', '.pls', '.donde') && x.boton === 'Pedir' && x.medio === 'Pedir' && x.mas > 0, [x.pos, x.boton]);
    check('Portada: ningún plato sale dos veces ni hay apartados vacíos', !x.dobles.length && !x.vacios, [x.dobles, x.vacios]);
    check('Portada: un menú dice lo que lleva también fuera de su apartado', /Con patatas y bebida/.test(await texto(p, '.pls .pl:has-text("Menú alitas")')));
    check('Portada: sin ventas de verdad dice «Te recomendamos», no «Los más pedidos»', x.h2.includes('Te recomendamos') && !x.h2.includes('Los más pedidos'), x.h2);
    await p.evaluate(() => { const h = document.querySelector('.hero'); h.scrollTo({ left: h.firstElementChild.offsetWidth + 12, behavior: 'auto' }); }); check('Portada: con el dedo se pasan los destacados', await ve(p, '.dots i:nth-child(2).on'));
    // lo mismo con ventas de verdad: lo cuenta la base al cobrar
    sql("update cat_versiones set version=version+1, vendidos='{kebab-pollo,harira,perrito,patatas-fritas}' where negocio='kebab'"); await abre(p); x = await mira(p); check('Portada: con ventas de verdad salen «Los más pedidos», en su lugar', x.h2.includes('Los más pedidos') && !x.h2.includes('Te recomendamos') && !x.dobles.length, [x.h2, x.dobles]);
    sql("update cat_versiones set version=version+1, vendidos='{}' where negocio='kebab'");
    neg('pedidos_pausa=true'); await abre(p); x = await mira(p); check('Portada en pausa: lo dice arriba y no hay ningún «Pedir»', orden(x, '.estado', '.hero') && /no cogemos pedidos/.test(x.t) && x.boton === 'Ver' && x.medio === 'Carta', [x.boton, x.medio]);
    const mana = +sql("select extract(isodow from now() at time zone 'Europe/Madrid' + interval '1 day')"); neg(`pedidos_pausa=false, pedidos='antes', horas='{"${mana}":["13:00-16:00"]}'`); await abre(p); check('Portada cerrada: dice cuándo se abre', /Ahora está cerrado\. Abrimos mañana a las 13:00/.test((await mira(p)).t));
    const dicen = []; for (const m of ['antes', 'llegar']) { neg(`pedidos='${m}'`); await abre(p); x = await mira(p); await p.evaluate(() => { Cesta.vacia(); Cesta.pon({ ref: 'harira', n: 1, op: {} }); }); await p.goto(K + '#pedido'); const deja = await p.waitForSelector('#pB').then((b) => b.isEnabled()); dicen.push([m, x.boton, x.medio, deja]); await p.evaluate(() => Cesta.vacia()); }
    check('Portada cerrada: dice «Pedir» solo si luego el carrito deja pedir', dicen.every(([, a, b, deja]) => (a === 'Pedir') === deja && (b === 'Pedir') === deja), dicen); neg("pedidos='llegar', horas=null");
    // con cuenta: su pedido en marcha arriba; cuando lo ha recogido, repetirlo
    const t = tel(); await alta(p, 'kebab.html', 'Nora', t); await p.click('#mod .cta >> nth=0').catch(() => {}); await p.goto('about:blank'); await p.goto(K + '#inicio'); await p.waitForSelector('.saldo');
    sql(`insert into mensajes(titulo,texto,segmento,negocio,creado) values ('Aviso ${t}','Abrimos el festivo.','todos','kebab',now()),('Viejo ${t}','Ya pasó.','todos','kebab',now()-interval '20 days')`);
    const id = await p.evaluate(async () => { Cesta.pon({ ref: 'harira', n: 2, op: {} }); const r = await Cesta.pide(); await Club.trae(true); return r.id; }); x = await mira(p);
    check('Portada: el pedido en marcha sale lo primero', orden(x, '.act', '.hero') && x.pos['.estado'] == null && x.pos['.hi'] == null, x.pos); check('Portada: los avisos de la tienda salen, y a las dos semanas se quitan', x.t.includes('Aviso ' + t) && !x.t.includes('Viejo ' + t));
    sql(`update comandas set estado='entregado', cobrado=now() where id=${id}`); await abre(p); x = await mira(p); check('Portada: lo suyo va seguido: repetir el pedido, sus puntos y sus cupones', orden(x, '.hero', '.cats', '.hi', '.club', '.of', '.pls') && /2\sHarira/.test(x.t), x.pos);
    await p.click('.hi [data-p^=repite]'); check('Portada: repetir es un toque y queda listo para pedir', await ve(p, '#pB') && /6 €/.test(await texto(p, '#pB')), await texto(p, '#pantalla'));
  } finally { neg("pedidos='no', horas=null, pedidos_pausa=false"); sql("update cat_versiones set version=version+1, vendidos='{}' where negocio='kebab'"); }
}

async function kebabCarta() {
  const p = await movil(), cent = (r) => +sql(`select precio_cent from cat_productos where negocio='kebab' and ref='${r}'`), eu = (c) => (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : c / 100) + ' €'; neg("pedidos='llegar', horas=null, pedidos_pausa=false"); agota('harira');
  sql("update cat_productos set rebaja_cent=precio_cent-100, rebaja_hasta=hoy()+3 where negocio='kebab' and ref='kebab-ternera'");
  try {
    await abre(p); await p.click('.cats [data-p="fam:packs"]'); await p.waitForSelector('.rail [data-p="fam:packs"][aria-current=true]'); const mix = await texto(p, '#f-packs .pl:has-text("Pack Suhail Mix")');
    check('Carta: de la portada al apartado en un toque, con lo que lleva cada pack y su precio', /2 kebabs de pollo, hamburguesa de pollo, 5 alitas, patatas y 3 latas/.test(mix) && /19,99 €/.test(mix), mix);
    const fam = await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); return { n: Carta.familias().length, h: [...document.querySelectorAll('.fam h2')].map((e) => e.innerText), pl: document.querySelectorAll('.fam .pl').length, prod: Carta.D.productos.length, mal: [...document.querySelectorAll('.fam .pl')].filter((e) => !e.querySelector('img').naturalWidth || !/€/.test(e.innerText)).map((e) => e.innerText) }; });
    check('Carta: todos los platos, cada uno con su foto y su precio', fam.h.length === fam.n && fam.n > 8 && fam.pl === fam.prod && !fam.mal.length, fam); check('Carta: la especialidad marroquí, con sus precios', /Especialidad marroquí/.test(fam.h.join()) && /Bisara[\s\S]*3 €/.test(await texto(p, '#f-marroqui').catch(() => texto(p, '.fam:has-text("Bisara")'))));
    check('Carta: lo que se ha acabado se ve gris, dice «Agotado hoy» y no se puede añadir', await p.locator('.pl.fuera:has-text("Harira") em:has-text("Agotado hoy")').count() === 1 && await p.locator('.pl.fuera .pl-m').count() === 0);
    const re = cent('kebab-ternera'), tj = await texto(p, '#f-kebabs .pl:has([data-ve=plato-kebab-ternera])'); check('Carta: la rebaja lleva su precio de antes tachado', tj.includes(eu(re - 100)) && await texto(p, '#f-kebabs .pl:has([data-ve=plato-kebab-ternera]) s') === eu(re), tj);
    const dice = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.fam .pl')].map((e) => [e.querySelector('.pl-v').dataset.ve.slice(6), (e.querySelector('small') || {}).innerText || '']))), conBebida = sql("select ref from cat_productos where negocio='kebab' and seccion not in ('menus','packs','bebidas') and opciones @> '[\"bebida\"]' order by ref").split('\n');
    check('Carta: se ve qué platos llevan la bebida incluida, y solo esos', conBebida.length > 8 && dice['kebab-ternera'] === 'Con bebida' && dice['kebab-mixto'] === 'Pollo y ternera, con bebida' && dice['kebab-pollo'] === '' && Object.keys(dice).filter((r) => /con bebida$/i.test(dice[r])).sort().join() === conBebida.filter((r) => r !== 'alitas-15').join(), dice);
    check('Carta: al final, a domicilio por Glovo sin quitarle sitio a pedir', /glovoapp/.test(await p.getAttribute('#pantalla > .centro a', 'href')) && await p.locator('#pantalla > .mt .cta').count() === 0);
    await p.goto(K + '#plato-kebab-ternera'); check('Plato: la rebaja dice el precio más bajo de los últimos 30 días', await ve(p, `text=Precio más bajo de los últimos 30 días: ${eu(re)}`));
    await p.goto(K + '#ofertas'); check('Ofertas: lo rebajado sale en «Más baratos ahora»', await ve(p, '.sobre:has-text("Más baratos ahora") + .platos .pl:has-text("Kebab ternera")'));
    // el menú, como mejora y con lo que suma de verdad
    const mas = cent('menu-kebab') - cent('kebab-pollo'); await p.goto(K + '#plato-kebab-pollo'); check('Plato: ofrece hacerlo menú con lo que cuesta de más', mas > 0 && (await texto(p, '.alm')).includes(`Hazlo menú por ${eu(mas)} más`), await texto(p, '.fi'));
    await p.click('[data-p="op:pan:rollo"]').catch(() => {}); await p.click('.alm'); await ve(p, 'h1:has-text("Menú kebab")'); check('Plato: al pasar a menú ya va puesto el pollo', await p.locator('.op-c.on:has-text("Pollo")').count() === 1);
    await p.goto(K + '#plato-harira'); check('Plato agotado: lo dice y no deja pedirlo', await ve(p, '.fi .estado.para') && /acabado|agotado|no nos queda/i.test(await texto(p, '.fi .estado.para')) && await p.locator('#fiC').count() === 0, await texto(p, '.fi'));
    // con una bebida agotada, las tarjetas de una fila siguen empezando a la misma altura
    agota('harira', 'fanta'); await abre(p, 'carta', '.fam'); const torcidas = [];
    for (const r of await p.evaluate(() => Carta.D.productos.filter((x) => (x.opciones || []).length).map((x) => x.ref))) { await p.goto(K + '#plato-' + r); await p.waitForSelector(`.fi, .estado`); torcidas.push(...await p.evaluate((r) => [...document.querySelectorAll('.ops')].flatMap((o) => { const F = {}; for (const b of o.querySelectorAll('.op')) { const y = Math.round(b.getBoundingClientRect().top); (F[y] = F[y] || []).push(b.querySelector('b').getBoundingClientRect().top - y); } return Object.values(F).filter((l) => Math.max(...l) - Math.min(...l) > 1.5).map(() => `${r}: ${o.getAttribute('aria-label')}`); }), r)); }
    check('Platos: lo que se elige sale alineado, también con algo agotado', !torcidas.length, torcidas); agota('harira');
    await p.goto(K + '#precios'); await p.waitForSelector('.lp'); const li = await texto(p, '#pantalla'); check('Precios: la lista entera, con lo que cuesta cada carne', /Menú kebab[\s\S]*Pollo[\s\S]*6 €[\s\S]*Ternera[\s\S]*7 €/.test(li) && /Red Bull/.test(li));
    neg("pedidos='no'"); await abre(p, 'carta', '.fam'); check('Carta sin pedidos: precios sin botones de añadir, y Glovo y el mapa a mano', await p.locator('.pl-m').count() === 0 && /glovoapp/.test(await p.getAttribute('#pantalla > .mt a:has-text("Pedir por Glovo")', 'href')) && /maps/.test(await p.getAttribute('#pantalla > .mt a:has-text("Cómo llegar")', 'href')));
    await p.goto(K + '#plato-menu-kebab'); await p.waitForSelector('.precios'); check('Plato sin pedidos: enseña el precio con cada carne', /Pollo\s*6 €/.test(await texto(p, '.precios')) && await p.locator('#fiC,.alm').count() === 0, await texto(p, '.precios'));
  } finally { agota(); neg("pedidos='no'"); prod('kebab-ternera', 'rebaja_cent=null, rebaja_hasta=null'); }
}

async function kebabRaros() {
  const p = await movil(); neg("pedidos='llegar', horas=null, pedidos_pausa=false"); agota('fanta', 'harira');
  try {
    // 1. las mismas cuentas en el móvil y en la base: platos al azar, buenos y estropeados, y vales de todas las clases
    await abre(p, 'carta', '.fam'); const J = (x) => `$j$${JSON.stringify(x)}$j$::jsonb`, L = await p.evaluate(() => {
      let s = 7; const az = (k) => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % k; };
      return Array.from({ length: 300 }, () => { const q = Carta.D.productos[az(Carta.D.productos.length)], op = {}, m = az(8);
        for (const g of Carta.grupos(q)) { const c = g.min + az(Math.min(g.max, 3) - g.min + 1), ids = []; for (let k = 0; k < 30 && ids.length < c; k++) { const o = g.opciones[az(g.opciones.length)].id; if (g.repite || !ids.includes(o)) ids.push(o); } if (ids.length) op[g.ref] = ids; }
        const gs = Object.keys(op); if (m === 0 && gs.length) op[gs[0]] = [...op[gs[0]], op[gs[0]][0]]; if (m === 1) op.inventado = ['x']; if (m === 2 && gs.length) op[gs[0]] = ['no-existe']; if (m === 3 && gs.length) delete op[gs[0]];
        const l = { ref: q.ref, n: 1 + az(20), op }, x = Carta.linea(l), v = { t: ['importe', 'porcentaje', 'producto'][az(3)], v: az(90) * 10, m: az(2) * 1500, p: az(2) ? q.ref : 'kebab-pollo' }; if (v.t === 'porcentaje') v.v = 1 + az(50);
        return { l, v, js: x.mal || x.falta ? null : [x.p, x.i, x.t, x.f, x.op.map((o) => `${o.n} ${o.t} ${o.s}`).join('|'), Cesta.quita({ oferta: { dto_tipo: v.t, dto_valor: v.v, dto_minimo: v.m, dto_producto: v.p } }, [x], x.i)] }; }); });
    const R = JSON.parse(sql(`create or replace function pg_temp.prueba(x jsonb) returns jsonb language plpgsql as $f$ declare l jsonb; begin l := comanda_linea('kebab', x->'l'); return l || jsonb_build_object('dto', comanda_descuento('kebab', x->'v'->>'t', (x->'v'->>'v')::int, (x->'v'->>'m')::int, x->'v'->>'p', jsonb_build_array(l), (l->>'i')::int)); exception when raise_exception then return null; end $f$; select jsonb_agg(pg_temp.prueba(x) order by k) from jsonb_array_elements(${J(L.map(({ l, v }) => ({ l, v })))}) with ordinality z(x, k)`));
    const mal = L.filter((x, i) => { const b = R[i]; return JSON.stringify(x.js) !== JSON.stringify(b && [b.p, b.i, b.t, b.f, (b.op || []).map((o) => `${o.n || 1} ${o.t} ${o.s || 0}`).join('|'), b.dto]); });
    check(`Cuentas: 300 platos al azar cuestan lo mismo en el móvil y en la base (${R.filter((x) => !x).length} no se dejan pedir en ninguno)`, !mal.length && R.filter((x) => !x).length > 40, mal.slice(0, 2));
    // 2. el horario partido y que cierra de madrugada, igual que lo ve la base
    const H = { 1: ['13:00-16:30', '19:30-01:00'], 3: ['19:30-02:00'], 5: ['12:00-00:00'], 6: ['00:00-03:00', '13:00-23:30'], 7: ['13:00-13:15'] }, T = Array.from({ length: 200 }, (_, i) => new Date(Date.UTC(2027, 0, 4, 0, i * 53)).toISOString().slice(0, 16));
    const jsA = await p.evaluate(([H, T]) => { const a = Carta.D.pedidos.horas; Carta.D.pedidos.horas = H; const r = T.map((t) => Carta.abierto(new Date(t + ':00Z'))); Carta.D.pedidos.horas = a; return r; }, [H, T]), bdA = JSON.parse(sql(`select jsonb_agg(abierto(${J(H)}, (x#>>'{}')::timestamp at time zone 'Europe/Madrid') order by k) from jsonb_array_elements(${J(T)}) with ordinality z(x, k)`));
    check('Horario: 200 horas de la semana, abierto o cerrado igual que en la base', JSON.stringify(jsA) === JSON.stringify(bdA) && new Set(jsA).size === 2, T.filter((_, i) => jsA[i] !== bdA[i]).slice(0, 5));
    // 3. lo agotado: ni el precio «desde» ni los descuentos cuentan con ello
    agota('pollo'); await abre(p, 'carta', '.fam'); const a = await p.evaluate(() => { const x = Carta.desde(Carta.plato('menu-hamburguesa')); Cesta.vacia(); Cesta.pon({ ref: 'kebab-pollo', n: 1, op: { pan: ['pita'] } }); Cesta.vale = { oferta: { id: 1, titulo: 'x', dto_tipo: 'producto', dto_valor: 100, dto_minimo: 0, dto_producto: 'kebab-pollo' } }; const c = Cesta.cuentas(); Cesta.vacia(); return { x, total: c.total, mal: c.mal, mixto: Carta.fuera.has('mixto') }; });
    check('Agotado: el precio es el de lo que queda, el mixto tampoco sale y el total nunca baja de cero', a.x.cent === 700 && !a.x.desde && a.total === 0 && a.mal && a.mixto, a); agota('patatas'); await abre(p, 'plato-taco-frances', '#g-tamano'); const no = await p.locator('.op[disabled]').allInnerTexts(), si = await p.locator('.op:not([disabled]) b').allInnerTexts(); check('Agotado: sin patatas no se vende el taco que las lleva', no.length === 2 && /^L\b/.test(no[0].trim()) && /^En menú/.test(no[1].trim()) && no.every((x) => /Hoy no queda/.test(x)) && si.join() === 'Pollo,Ternera,M,XL,Así está bien', [no, si]); agota();
    // 4. sin precio, sin foto y un apartado sin nada
    prod('bisara', 'precio_cent=null'); prod("dulces','menu-kebab", 'foto_url=null'); sql("update cat_productos set activo=false where negocio='kebab' and seccion='bebidas'"); await abre(p); let x = await mira(p);
    check('Sin foto: no sale en grande en la portada', !await p.locator('.hs:has-text("Menú kebab")').count() && await p.locator('.hs').count() > 0); check('Apartado vacío: no sale', !await p.locator('.cats [data-p="fam:bebidas"]').count());
    await p.goto(K + '#carta'); await p.waitForSelector('.fam'); check('Sin precio: se ve en la carta, sin botón de añadir', await p.locator('.pl:has-text("Bisara")').count() === 1 && !await p.locator('.pl:has-text("Bisara") .pl-m').count() && !/€|null|NaN/.test(await texto(p, '.pl:has-text("Bisara")'))); check('Sin foto: sale el logo', /logo-kebab/.test(await p.getAttribute('.pl:has-text("Dulces") img', 'src')));
    await p.goto(K + '#plato-bisara'); await ve(p, 'h1:has-text("Bisara")'); check('Sin precio: su ficha no deja añadirlo', !await p.locator('#fiC').count() && !/null|NaN|undefined/.test(await texto(p, '#pantalla')));
    prod('bisara', 'precio_cent=300'); prod('dulces', "foto_url='img/k/dulces.webp'"); prod('menu-kebab', "foto_url='img/k/menu-kebab.webp'"); sql("update cat_productos set activo=false where negocio='kebab'"); await abre(p, 'inicio', '[data-otra]'); x = await mira(p);
    check('Sin ningún plato: lo dice, no deja huecos y siguen la dirección y Glovo', !x.vacios && !/Ver toda la carta/.test(x.t) && x.pos['.donde'] > 0, x); sql("update cat_productos set activo=true where negocio='kebab'");
    // 5. una carta guardada por otra versión de la app no la rompe
    for (const v of ['{"version":"1.1","productos":{"a":1}}', '{"version":"9.991231","productos":[],"secciones":[]}', '[]', 'no es json']) { await p.evaluate((v) => localStorage.setItem('clubSuhail.carta.kebab', v), v); await p.goto('about:blank'); await p.goto(K + '#carta'); if (!await ve(p, '.fam')) check('Carta guardada de otra versión: se pide entera', false, v); } check('Carta guardada de otra versión: se pide entera', await p.locator('.fam').count() > 8);
    // 6. sin internet la primera vez, y cuando solo falla la carta
    const q = await movil(); await q.route('**/rest/v1/**', (r) => r.abort()); await q.goto(K); check('Sin internet la primera vez: lo dice, y siguen la dirección y Glovo', await ve(q, 'text=Necesitas internet para ver la carta la primera vez') && await q.locator('.donde a').count() === 2 && !/Hazte socio|null|undefined/.test(await texto(q))); await q.unroute('**/rest/v1/**'); await q.evaluate(() => dispatchEvent(new Event('online'))); check('Al volver internet aparece sola', await ve(q, '.hero .hs b')); await q.close();
    const f = await movil(); await f.route('**/rpc/app_catalogo', (r) => r.fulfill({ status: 500, body: '{"message":"x"}' })); await f.goto(K); check('Si solo falla la carta: lo dice y deja probar otra vez', await ve(f, '[data-otra]')); await f.click('.nav [data-ve=carta]'); check('Y la pantalla de la carta también, sin quedarse en «Cargando»', await ve(f, '[data-otra]') && !/Cargando/.test(await texto(f, '#pantalla'))); await f.unroute('**/rpc/app_catalogo'); await f.click('[data-otra]'); check('Y al probar otra vez sale', await ve(f, '.fam .pl') && await f.click('.nav [data-ve=inicio]').then(() => ve(f, '.hero .hs b'))); await f.close();
  } finally { agota(); neg("pedidos='no'"); prod('bisara', 'precio_cent=300'); prod('dulces', "foto_url='img/k/dulces.webp'"); prod('menu-kebab', "foto_url='img/k/menu-kebab.webp'"); sql("update cat_productos set activo=true where negocio='kebab'"); }
}

async function apagado() {
  neg("pedidos='no', horas=null"); const a = await movil({ viewport: { width: 1200, height: 900 } }); await entra(a, 'admin.html', 'encargado@x.es'); await a.waitForSelector('.stats'); await a.click('[data-neg=kebab]'); await a.click('[data-t=reglas]'); await a.click('#enc'); await a.click('#si'); await ve(a, 'text=Encender');
  const num = '9631111111111', p = await movil(), mandado = []; p.on('request', (r) => { if ((r.postData() || '').includes(num) || r.url().includes(num)) mandado.push(r.url()); });
  await p.goto(K); await p.waitForSelector('#pantalla .club'); check('Kebab apagado: no enseña puntos ni cupones, sí la carta', !/Hazte socio|Activar/.test(await texto(p)) && /Carta/.test(await texto(p, '.nav')));
  const x = await mira(p); check('Kebab el primer día: la carta, la tienda y la tarjeta, sin cuenta ni pedidos', orden(x, '.hero', '.cats', '.donde', '.club') && x.boton === 'Ver' && !x.mas && !await p.locator('.pill').count() && !/\bPedir\b|puntos/i.test(x.t) && !x.vacios, [x.pos, x.boton, x.t]);
  const ip = await movil({ userAgent: IPHONE }); await ip.goto(K + '#tarjeta'); await ip.waitForSelector('[data-kb=camara]'); check('iPhone: puede guardar su tarjeta sin que se le pida poner la app en ningún sitio', !/pantalla de inicio|Compartir|instala/i.test(await texto(ip)), await texto(ip)); await ip.close(); // el encargado lo mandó quitar: el cliente no instala nada
  // la cámara ve una tarjeta de plástico
  await p.click('.club [data-ve=tarjeta]'); await p.waitForSelector('[data-kb=camara]'); await p.fill('[data-kbn]', '9631111111112'); await p.click('[data-kb=guardar]'); check('Kebab apagado: un número mal escrito no se guarda', await ve(p, '#toast.mal') && await p.evaluate(() => !Tarjeta.numero));
  await p.evaluate(async (n) => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(codigoQRSVG(n).replace('<svg ', '<svg width="400" height="400" ')); await i.decode(); const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); setInterval(() => { g.fillStyle = '#fff'; g.fillRect(0, 0, 1280, 720); g.drawImage(i, 440, 160, 400, 400); }, 60); Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => c.captureStream(15) }, configurable: true }); }, num);
  const bot = p.locator('#pantalla button', { hasText: /cámara|escanea/i }).first(); await bot.click(); check('Kebab apagado: la cámara lee la tarjeta y la guarda', await ve(p, '#pantalla svg') && (await p.evaluate(() => Tarjeta.numero)) === num, await texto(p));
  await p.waitForSelector('#cam', { state: 'hidden' }).catch(() => {}); await p.click('.nav [data-codigo]'); await p.waitForSelector('#codigo .qr svg'); check('Kebab apagado: su QR se lee', (await leer(p, '#codigo .qr', ['QRCode'])).includes(num)); check('Kebab apagado: el número no sale del móvil', !mandado.length, mandado);
  await p.click('[data-cierra]'); await p.goto(K + '#cuenta'); await p.click('[data-kb=quitar]'); await p.click('#si'); await p.waitForSelector('[data-kb=quitar]', { state: 'detached' }); check('Kebab apagado: la tarjeta se quita del móvil', await p.evaluate(() => !Tarjeta.numero && !localStorage.getItem('clubSuhail.kebab')));
  const c = await movil(); await entra(c, 'caja.html', 'oscar@x.es'); check('Caja: avisa de que los puntos del Kebab están apagados', await ve(c, '#apagado:not([hidden])'));
  await a.click('#enc'); await a.click('#si'); await ve(a, 'text=Apagar'); check('Gestión: enciende y apaga los puntos del Kebab', sql("select suma_puntos from negocios where id='kebab'") === 't');
}

// ---- con el kiosco ----
const ALTA = 'https://ejemplo.es/tarjeta', numero = (i) => { const c = '963' + String(i).padStart(9, '0'), s = [...c].reduce((a, x, k) => a + x * (k % 2 ? 3 : 1), 0); return c + (10 - s % 10) % 10; }; // un número de tarjeta, con su cifra de control
// De dónde sale la tarjeta. 1: solo la de plástico. 2: la da el kiosco en su enlace, y gana aunque la app también pueda darla. 3: la da la app
const caso = (n) => neg(`pedidos='kiosco', suma_puntos=false, horas=null, pedidos_pausa=false, tarjeta_movil=${n > 1}, enlaces=coalesce(enlaces,'{}') ${n === 2 ? `|| '{"tarjeta":"${ALTA}"}'` : "- 'tarjeta'"}`), comoAntes = () => neg("pedidos='no', suma_puntos=true, tarjeta_movil=false, horas=null, pedidos_pausa=false, enlaces=coalesce(enlaces,'{}') - 'tarjeta'");
const va = async (p, en) => { await p.goto('about:blank'); await p.goto(K + '#' + en); await p.waitForFunction(() => typeof Club !== 'undefined' && Club.D.negocio && Carta.D && !Club.trayendo); await p.waitForTimeout(80); };
const alta3 = async (p, t, nombre = 'Ana') => { await p.fill('#aN', nombre); await p.fill('#aT', t); await p.check('#aC'); await p.click('#fEntrar .cta'); };

async function kioscoTarjeta() {
  const num = numero(720000001), plas = numero(720000002), t = tel(), p = await movil({ viewport: { width: 390, height: 844 } }), mandado = []; p.on('request', (r) => { if ((r.postData() || '').includes(plas) || r.url().includes(plas)) mandado.push(r.url()); });
  sql("update tarjetas set movil=false where serie='kebab'"); sql(`insert into tarjetas(codigo,serie) values ('${numero(720000003)}','kebab') on conflict do nothing`); // de plástico quedan; para el móvil, ninguna
  // en cada pantalla, los botones que hablan de la tarjeta y adónde llevan
  const habla = async (en) => { await va(p, en); return (await p.evaluate(() => [...document.querySelectorAll('.cab button, #pantalla button, #pantalla a')].filter((e) => e.offsetParent && /tarjeta|plástico/i.test(e.innerText)).map((e) => `${e.innerText.trim().split('\n')[0]} > ${e.getAttribute('href') || e.dataset.ve || e.dataset.kb || 'alta'}`))).join(' | '); };
  const HAZ = 'Hacerme la tarjeta > ', APP = HAZ + 'tarjeta', KIO = HAZ + ALTA, LEE = 'Escanear el QR de la tarjeta > camara | Guardar tarjeta > guardar', PL = 'Tarjeta de plástico del Kebab > tarjeta-plastico', YA = 'Ya tengo una de plástico > tarjeta-plastico';
  // en «Mi cuenta» y al guardar la de plástico ya hay un botón de hacérsela: arriba no se repite
  const ES = { 1: { inicio: 'Guardar mi tarjeta > tarjeta', tarjeta: LEE, 'tarjeta-plastico': LEE, cuenta: PL, kiosco: '' },
    2: { inicio: `${APP} | ${KIO}`, tarjeta: `${KIO} | ${YA}`, 'tarjeta-plastico': `${LEE} | ${KIO}`, cuenta: `${KIO} | ${PL}`, kiosco: KIO },
    3: { inicio: `${APP} | ${APP}`, tarjeta: `Crear mi tarjeta > alta | ${YA}`, 'tarjeta-plastico': `${LEE} | ${APP}`, cuenta: `${APP} | ${PL}`, kiosco: APP } };
  const QUE = { 1: 'solo la de plástico: se guarda en el móvil, y nada promete hacerse otra', 2: 'la da el kiosco: todo lleva a su enlace, aunque la app también pueda', 3: 'la da la app: el cartel lleva al formulario' };
  try {
    caso(1); await va(p, 'inicio'); await p.evaluate(() => Cesta.pon({ ref: 'harira', n: 1 }));
    for (const n of [1, 2, 3]) { caso(n); const mal = []; for (const en of Object.keys(ES[n])) { const h = await habla(en); if (h !== ES[n][en]) mal.push([en, h, ES[n][en]]); } check(`Tarjeta, caso ${n}, ${QUE[n]}`, !mal.length, mal); }
    // el día que empieza
    const dice = async (f) => { const q = await movil(); await q.addInitScript((f) => { const d = f - Date.now(), D = Date.now; Date.now = () => D() + d; }, Date.parse(f)); await q.goto(K); const x = await texto(q, '#pantalla .club'); await q.close(); return x; }, a = await dice('2026-12-31T23:50:00+01:00'), b = await dice('2027-01-01T00:10:00+01:00');
    check('Tarjeta: hasta el 31 de diciembre dice que empieza el 1 de enero, y después ya no', /Cada 10 €, 1 € para ti/.test(a) && /Empieza el 1 de enero\./.test(a) && /Cada 10 €, 1 € para ti/.test(b) && !/enero/.test(b), [a, b]);
    // sin tarjetas para el móvil, y luego con una
    await va(p, 'tarjeta'); check('Alta: el cartel abre el formulario, gratis y sin preguntar por la de plástico', /Tu tarjeta, gratis/.test(await texto(p, 'h1')) && await p.locator('#aN, #aT').count() === 2 && !await p.locator('#plast').count());
    await alta3(p, t); check('Alta sin tarjetas libres: lo dice y no crea la cuenta', await ve(p, '#aE:has-text("Ahora no quedan tarjetas para el móvil. Prueba otro día.")') && sql(`select count(*) from clientes where telefono='${t}'`) === '0', await texto(p, '#aE'));
    sql(`insert into tarjetas(codigo,serie,movil) values ('${num}','kebab',true)`); await p.click('#fEntrar .cta'); await ve(p, '#mod :text("Ya tienes tu tarjeta")'); const mod = await texto(p, '#mod');
    check('Alta: da una de las cargadas para el móvil, y lo primero es guardarla', tarjetaDe(t, 'kebab') === num && /Pásala por el lector del kiosco/.test(mod) && await p.locator('#mod [data-cartera]').count() === 1, [tarjetaDe(t, 'kebab'), mod]); await p.evaluate(() => cerrarModal()); await p.waitForSelector('#mod.on', { state: 'detached' }).catch(() => {});
    const grande = async (q, n) => { await q.waitForTimeout(400); const l = await q.evaluate(() => { const s = document.querySelector('.mini svg'); return s && [s.getBoundingClientRect().width * 21 / 29, getComputedStyle(s.closest('.mini')).backgroundColor]; }); return !!l && l[0] >= 180 && (await leer(q, '.mini svg', ['QRCode'])).includes(n) && await q.locator('#pantalla [data-cartera]').count() === 1; };
    check('Con tarjeta, el cartel enseña su código en grande y el botón de guardarla', await p.evaluate(() => Club.en) === 'tarjeta' && await grande(p, num), await texto(p, '#pantalla'));
    const con = {}; for (const en of ['inicio', 'cuenta', 'kiosco']) con[en] = await habla(en); check('Con tarjeta, ya no le ofrece hacérsela en ningún sitio', con.inicio === 'Ver mi tarjeta > tarjeta' && !/Hacerme|Crear|plástico/.test(Object.values(con).join()) && !await p.locator('.pill').count(), con);
    // otro móvil, y el mismo teléfono
    const o = await movil(), falla = async (x) => { await o.click('#fEntrar .cta'); return ve(o, `#aE:has-text("${x}")`); }; await va(o, 'tarjeta'); await alta3(o, t); const rep = await ve(o, '#aE:has-text("Ese teléfono ya tiene tarjeta. Escribe las 4 últimas cifras de tu tarjeta.")'), mal4 = String((+num.slice(-4) + 1) % 1e4).padStart(4, '0');
    await o.fill('#aU', mal4); check('Otro móvil: con el mismo teléfono no se hace otra, y sin sus 4 cifras no se entra', rep && await falla('') && !!(await texto(o, '#aE')) && await o.evaluate(() => !Club.yo), await texto(o, '#aE'));
    await o.fill('#aU', num.slice(-4)); await o.click('#fEntrar .cta'); check('Otro móvil: con su teléfono y las 4 últimas cifras tiene la misma tarjeta', await ve(o, '.mini svg') && await grande(o, num), await texto(o, '#pantalla')); await o.close();
    // el encargado cambia de dónde salen las nuevas: la que ya dio la app sigue siendo suya
    const sigue = []; for (const n of [2, 1]) { caso(n); await va(p, 'tarjeta'); await p.evaluate(() => Club.trae(true)); sigue.push(await grande(p, num), await habla('inicio') === 'Ver mi tarjeta > tarjeta', await habla('kiosco') === '' && await p.locator('.kq svg').count() === 1); } check('Quien ya tiene la de la app la sigue viendo, aunque las nuevas las dé el kiosco o sean solo de plástico', sigue.every(Boolean), sigue);
    // la de plástico, sin cuenta: en el caso 3 y en el 1
    for (const n of [3, 1]) { caso(n); const q = await movil(); q.on('request', (r) => { if ((r.postData() || '').includes(plas) || r.url().includes(plas)) mandado.push(r.url()); }); await va(q, 'tarjeta'); if (n === 3) await q.click('.ya button'); await q.fill('[data-kbn]', plas); await q.click('[data-kb=guardar]'); await q.waitForSelector('.mini svg'); const g = await grande(q, plas); await va(q, 'tarjeta'); check(`La de plástico, en el caso ${n}: se guarda sin cuenta, sale en grande y sigue ahí al volver`, g && await grande(q, plas) && await q.evaluate(() => !Club.yo && !Api.ses), await texto(q, '#pantalla')); await q.close(); }
    check('El número de la de plástico no sale del móvil', !mandado.length, mandado);
  } finally { comoAntes(); await p.close(); }
}

// Todo lo que se lee con el kiosco puesto, también lo que solo se oye (aria-label) y los avisos. Nadie cobra: ni «mostrador», ni «en caja», ni «Pedir» en un botón. Y los puntos no se nombran, que la app no los sabe
async function kioscoPalabras() {
  const NO = /mostrador|\ben (la )?caja\b|cajer[oa]|al recogerlo|al pagar|al cobrar|te cobra|HioPOS|Mosaico|\bpuntos?\b|pantalla de inicio|«Compartir»|instala|undefined|null|NaN/i, malas = [], vistas = [], t = tel(), num = numero(730000001);
  sql(`insert into tarjetas(codigo,serie,movil) values ('${num}','kebab',true)`); caso(3); const p = await movil({ userAgent: IPHONE, viewport: { width: 390, height: 844 } });
  const lee = () => { const V = [...document.querySelectorAll('body *')].filter((e) => e.offsetParent || e.closest('#codigo,#mod')); return { t: [document.body.innerText, ...V.flatMap((e) => ['aria-label', 'placeholder', 'title', 'alt'].map((a) => e.getAttribute(a) || ''))].join('\n').replace(/\u00a0/g, ' '), b: V.filter((e) => /^(BUTTON|A)$/.test(e.tagName)).map((e) => e.innerText + ' ' + (e.getAttribute('aria-label') || '')) }; };
  const apunta = (que, x) => { vistas.push(que); const m = NO.exec(x.t); if (m) malas.push([que, x.t.slice(Math.max(0, m.index - 60), m.index + 60)]); for (const b of x.b) if (/\bped(ir|ido enviado)\b/i.test(b) && !/Glovo/.test(b)) malas.push([que, 'botón: ' + b.trim()]); }, mira = async (que, q = p) => apunta(que, await q.evaluate(lee));
  const pasa = async (que, L, q = p) => { for (const en of L) { await q.evaluate((en) => Club.ve(en), en); await q.waitForTimeout(60); await mira(`${que}: ${en}`, q); } }, cierra = async () => { await p.evaluate(() => cerrarModal()); await p.waitForTimeout(350); };
  try {
    // sin cuenta y con el carrito vacío; y todos los platos, uno a uno
    await va(p, 'inicio'); await pasa('sin nada', ['inicio', 'carta', 'precios', 'ofertas', 'pedido', 'kiosco', 'pedidos', 'cuenta', 'tarjeta', 'tarjeta-plastico', 'entrar']); for (const x of ['ya', 'nueva']) { await p.click(`[data-alta=${x}]`); await mira('alta: ' + x); }
    const P = await p.evaluate(async (f) => { const lee = eval(f), L = []; for (const x of Carta.D.productos) { Club.ve('plato-' + x.ref, true); await new Promise((r) => setTimeout(r, 20)); L.push([x.ref, lee()]); } return L; }, `(${lee})`); for (const [r, x] of P) apunta('plato ' + r, x); check('Se han mirado todos los platos', P.length === +sql("select count(*) from cat_productos where negocio='kebab' and activo") && P.every(([, x]) => /Añadir|Falta elegir/.test(x.t)), P.filter(([, x]) => !/Añadir|Falta elegir/.test(x.t)).map(([r]) => r));
    await p.evaluate(() => Club.ve('ofertas')); const of = await p.locator('#pantalla [data-oferta]').count(); for (let i = 0; i < of; i++) { await p.click(`#pantalla [data-oferta] >> nth=${i}`); await p.waitForSelector('#mod .sheet'); await mira('oferta abierta ' + i); await cierra(); } check('Se ha abierto alguna oferta', of > 0, of);
    // los fallos al escribir
    await p.evaluate(() => Club.ve('tarjeta')); for (const h of [() => {}, () => p.fill('#aN', 'Ana'), () => p.fill('#aT', '612'), () => p.fill('#aT', '112345678'), () => p.fill('#aT', t)]) { await h(); await p.click('#fEntrar .cta'); await p.waitForTimeout(60); await mira('alta con algo mal: ' + await texto(p, '#aE')); }
    await p.click('[data-alta=ya]'); await p.fill('#aT', t); await p.fill('#aU', '1'); await p.click('#fEntrar .cta'); await p.waitForTimeout(80); await mira('entrar con pocas cifras'); await p.fill('#aU', '1234'); await p.click('#fEntrar .cta'); await p.waitForFunction(() => document.querySelector('#aE').innerText); await mira('entrar con otras cifras: ' + await texto(p, '#aE'));
    await p.evaluate(() => Club.ve('tarjeta-plastico')); await p.fill('[data-kbn]', '9631111111112'); await p.click('[data-kb=guardar]'); await p.waitForSelector('#toast.mal'); await mira('número de plástico mal: ' + await texto(p, '#toast'));
    // con cosas dentro, sin tarjeta; se hace la tarjeta allí, y todo lo suyo
    const llena = () => p.evaluate(() => { Cesta.pon({ ref: 'menu-kebab', n: 1, op: { carne: ['ternera'], pan: ['rollo'], bebida: ['fanta'] } }); Cesta.pon({ ref: 'kebab-pollo', n: 2, op: { pan: ['pita'] } }); Cesta.pon({ ref: 'harira', n: 1 }); }); await llena(); await pasa('con cosas', ['inicio', 'carta', 'pedido', 'kiosco']); await p.click('.kl >> nth=0'); await mira('una marcada');
    await p.click('.kq .cta'); await alta3(p, t); await ve(p, '#mod :text("Ya tienes tu tarjeta")'); await mira('ya tienes tu tarjeta'); await cierra(); await pasa('con cuenta', ['kiosco', 'inicio', 'tarjeta', 'cuenta', 'ofertas', 'pedido']); await p.click('.nav [data-codigo]').catch(() => p.evaluate(() => Club.abreCodigo())); await p.waitForSelector('#codigo .qr svg'); await mira('el código abierto'); await p.click('[data-cierra]');
    await p.evaluate(() => Club.ve('cuenta')); for (const x of ['salir', 'borrar']) { await p.click(`[data-${x}]`); await p.waitForSelector('#mod #si'); await mira('pregunta: ' + x); await cierra(); }
    await p.evaluate(() => Club.ve('kiosco')); await p.click('#kB'); await p.waitForSelector('.hi'); await mira('ya he pedido: ' + await texto(p, '#toast')); await pasa('después', ['inicio', 'cuenta']); agota('harira', 'fanta'); await p.evaluate(() => Club.trae(true)); await p.evaluate(() => Club.ve('pedidos')); await p.click('.hi [data-p^=repite]'); await p.waitForSelector('.kio'); await mira('repetir sin algo: ' + await texto(p, '#toast')); await pasa('con algo agotado', ['carta', 'plato-harira', 'pedido', 'kiosco']); agota();
    // cerrado, en pausa, sin internet
    neg(`pedidos_pausa=true, horas='{"${+sql("select extract(isodow from now() at time zone 'Europe/Madrid' + interval '1 day')")}":["13:00-16:00"]}'`); await p.evaluate(() => Club.trae(true)); await pasa('cerrado', ['kiosco', 'inicio', 'carta', 'pedido']); const cie = await texto(p, '.estado'); neg('pedidos_pausa=false, horas=null');
    await p.context().setOffline(true); await p.evaluate(() => Club.trae(true)).catch(() => {}); await pasa('sin internet', ['inicio', 'carta', 'ofertas', 'pedido', 'kiosco', 'pedidos', 'tarjeta', 'cuenta']); await p.context().setOffline(false);
    const q = await movil(); await q.route('**/rest/v1/**', (r) => r.abort()); await q.goto(K); await q.waitForSelector('.donde, .nada'); await pasa('la primera vez sin internet', ['inicio', 'carta', 'ofertas', 'tarjeta', 'cuenta', 'pedido', 'kiosco', 'pedidos'], q); await q.close();
    // los otros dos casos de la tarjeta
    for (const n of [1, 2]) { caso(n); const q = await movil(); await va(q, 'inicio'); await q.evaluate(() => Cesta.pon({ ref: 'harira', n: 1 })); await pasa(`tarjeta, caso ${n}`, ['inicio', 'tarjeta', 'tarjeta-plastico', 'cuenta', 'kiosco', 'ofertas'], q); await q.close(); }
    check(`Kiosco: en ${vistas.length} pantallas y avisos, nadie cobra, nada se pide desde la app y no se habla de puntos`, !malas.length && vistas.length > 120 && /Ahora está cerrado/.test(cie), malas.length ? malas : [vistas.length, cie]);
    // que la prueba ve lo que busca: con los pedidos de la app sí se paga en el mostrador
    neg("pedidos='llegar'"); await va(p, 'inicio'); await p.evaluate(() => { Cesta.vacia(); Cesta.pon({ ref: 'harira', n: 1 }); }); const an = malas.length; await pasa('llegar', ['pedido']); check('Y la prueba las encuentra donde sí tienen que estar', malas.length > an && malas.some(([, x]) => /mostrador/.test(x)) && malas.some(([, x]) => /botón: Pedir/.test(x)), malas);
  } finally { agota(); comoAntes(); await p.close(); }
}

// Lo que ve quien apunta al cartel. En Safari las barras se comen un trozo: un iPhone de 390 × 844 se queda en 390 × 664, y un SE en 375 × 553
async function kioscoCartel() {
  const IP = { userAgent: IPHONE, viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }, SE = { ...IP, viewport: { width: 375, height: 553 } }, AN = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true };
  const cajas = (p, o) => p.evaluate((o) => Object.fromEntries(Object.entries({ barra: '.nav', ...o }).map(([k, s]) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return [k, { a: Math.round(r.top), b: Math.round(r.bottom), i: Math.round(r.left), d: Math.round(r.right) }]; })), o);
  caso(3); try {
    const alta = []; for (const [que, op] of [['iPhone', IP], ['iPhone SE', SE], ['Android pequeño', AN]]) { const p = await movil(op); await va(p, 'tarjeta'); const c = await cajas(p, { nombre: '#aN', tel: '#aT', foto: '.portada img' }); alta.push([que, c.nombre.b < c.barra.a && c.tel.b < c.barra.a && c.foto.b > c.foto.a, c]); await p.close(); }
    check('Del cartel a los datos sin bajar: el nombre y el teléfono se ven enteros al abrir, con la foto y todo', alta.every((x) => x[1]), alta.filter((x) => !x[1]));
    // quien tiene la letra grande: crece la letra y no el resto, que es lo que hacen Safari y Chrome
    const letra = []; for (const width of [390, 360, 320]) { const p = await movil({ ...AN, viewport: { width, height: 664 } }); await va(p, 'tarjeta'); for (const quien of ['nueva', 'ya']) { await p.click(`[data-alta=${quien}]`); letra.push([width, quien, await p.evaluate((ancho) => { const L = [...document.querySelectorAll('.portada *')].map((e) => [e, parseFloat(getComputedStyle(e).fontSize) * 2]); for (const [e, x] of L) e.style.fontSize = x + 'px';
      const f = document.querySelector('.portada img').getBoundingClientRect(), pisa = [...document.querySelectorAll('.portada h1, .portada p')].some((e) => { const g = document.createRange(); g.selectNodeContents(e); const alto = parseFloat(getComputedStyle(e).lineHeight); return [...g.getClientRects()].some((r) => { const y = (r.height - alto) / 2; return r.right > ancho || (r.left < f.right - 1 && r.right > f.left + 1 && r.top + y < f.bottom - 1 && r.bottom - y > f.top + 1); }); }); return !pisa && document.documentElement.scrollWidth <= ancho; }, width)]); } await p.close(); }
    check('Con la letra al doble, el título ni se sale ni se monta en la foto', letra.every((x) => x[2]), letra.filter((x) => !x[2]));
    // con la tarjeta ya hecha
    const tj = []; for (const [que, op, lado] of [['iPhone', IP, 240], ['iPhone SE', SE, 190], ['Android pequeño', AN, 220]]) { const p = await movil(op), n = numero(740000001 + tj.length); await va(p, 'tarjeta-plastico'); const plas = await p.evaluate(() => [...document.querySelectorAll('.nav [aria-current=page]')].map((e) => e.innerText.trim()).join()); await p.evaluate((n) => { localStorage.setItem('clubSuhail.kebab', n); }, n); await va(p, 'tarjeta'); const c = await cajas(p, { guardar: '#pantalla [data-cartera]' }), marca = await p.evaluate(() => [...document.querySelectorAll('.nav [aria-current=page]')].map((e) => e.innerText.trim()).join());
      await p.click('.nav [data-codigo]'); await p.waitForSelector('#codigo .qr svg'); await p.waitForTimeout(300); const qr = await p.evaluate(() => Math.round(document.querySelector('#codigo .qr svg').getBoundingClientRect().width * 21 / 29)), cabe = await p.evaluate(() => document.querySelector('#codigo .qr').getBoundingClientRect().bottom <= innerHeight);
      await p.setViewportSize({ width: 206, height: 390 }); await p.waitForTimeout(200); const entero = await p.evaluate(() => { const [s, q] = ['#codigo .qr svg', '#codigo .qr'].map((x) => document.querySelector(x).getBoundingClientRect()); return s.left >= q.left && s.right <= q.right; }); tj.push([que, c.guardar.b < c.barra.a, qr >= lado && cabe, marca === 'Mi tarjeta' && plas === marca, entero, c, qr, plas, marca]); await p.close(); }
    check('Su tarjeta: el botón de guardarla se ve entero sin bajar', tj.filter((x) => x[0] !== 'iPhone SE').every((x) => x[1]), tj); check('Su código en grande llena la pantalla también en un móvil pequeño, y cabe', tj.every((x) => x[2]), tj); check('Y con la página ampliada al doble (la letra grande de Android) el código no se corta', tj.every((x) => x[4]), tj); check('En «Mi tarjeta», abajo está marcado «Mi tarjeta»', tj.every((x) => x[3]), tj);
    const p = await movil(IP); await va(p, 'tarjeta-plastico'); await p.evaluate(() => Cesta.pon({ ref: 'harira', n: 1 })); await p.fill('[data-kbn]', numero(740000009)); await p.click('[data-kb=guardar]'); await p.waitForSelector('#toast.on'); await p.waitForSelector('#pantalla [data-cartera]');
    const tapa = await p.evaluate(() => { const r = document.querySelector('#pantalla [data-cartera]').getBoundingClientRect(); return ['#toast', '#barra', '.nav'].filter((s) => { const e = document.querySelector(s), b = e && e.checkVisibility() && e.getBoundingClientRect(); return b && b.top < r.bottom && b.bottom > r.top; }); }); check('Recién guardada, y con cosas en el pedido: ni el aviso ni la barra roja tapan «Guardar en mi móvil»', !tapa.length, tapa); await p.close();
  } finally { comoAntes(); }
}

module.exports = { kebab, kebabCaja, kebabPortada, kebabCarta, kebabRaros, apagado, kioscoTarjeta, kioscoPalabras, kioscoCartel };
