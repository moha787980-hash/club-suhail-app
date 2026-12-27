/* La app del Kebab: el cliente, la portada, la carta y el mostrador. Cada una dura menos de 40 segundos.
   kebab: alta, código, sumar puntos y premios. kebabCaja: importes raros, cortes de internet, cupones, otro móvil y devoluciones.
   kebabPortada y kebabCarta: lo que se ve, según se pueda pedir o no. kebabRaros: las cuentas del móvil son las de la base, y lo que pasa cuando falta algo.
   apagado: como sale el primer día, con los puntos en HioPOS y sin pedidos. */
const { W, sql, caja, check, tel, movil, texto, ve, leer, alta, tarjetaDe, entra, puntos } = require('./comun');
const K = W + 'kebab.html', neg = (que) => sql(`update negocios set ${que} where id='kebab'`), prod = (refs, que) => sql(`update cat_productos set ${que} where negocio='kebab' and ref in ('${refs}')`);
const agota = (...l) => sql(`delete from cat_agotados where negocio='kebab'` + (l.length ? `; insert into cat_agotados(negocio,que) values ${l.map((x) => `('kebab','${x}')`).join(',')}` : ''));
const abre = async (p, donde = 'inicio', que = '.cats') => { await p.goto('about:blank'); await p.goto(K + '#' + donde); await p.waitForSelector(que); await p.evaluate(() => Club.trae()); };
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
    sql(`update comandas set estado='entregado', cobrado=now() where id=${id}`); await abre(p); x = await mira(p); check('Portada: lo suyo va seguido: repetir el pedido, sus puntos y sus cupones', orden(x, '.hero', '.cats', '.hi', '.club', '.of', '.pls') && /2 Harira/.test(x.t), x.pos);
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
  const ip = await movil({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' }); await ip.goto(K + '#tarjeta'); await ip.waitForSelector('#pantalla .aviso'); check('iPhone: primero dice que ponga la app en inicio y después cómo guardar', await ip.evaluate(() => document.querySelector('#pantalla .aviso').getBoundingClientRect().top < document.querySelector('[data-kb=camara]').getBoundingClientRect().top)); await ip.close();
  // la cámara ve una tarjeta de plástico
  await p.click('.club [data-codigo]'); await p.waitForSelector('[data-kb=camara]'); await p.fill('[data-kbn]', '9631111111112'); await p.click('[data-kb=guardar]'); check('Kebab apagado: un número mal escrito no se guarda', await ve(p, '#toast.mal') && await p.evaluate(() => !Tarjeta.numero));
  await p.evaluate(async (n) => { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(codigoQRSVG(n).replace('<svg ', '<svg width="400" height="400" ')); await i.decode(); const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); setInterval(() => { g.fillStyle = '#fff'; g.fillRect(0, 0, 1280, 720); g.drawImage(i, 440, 160, 400, 400); }, 60); Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => c.captureStream(15) }, configurable: true }); }, num);
  const bot = p.locator('#pantalla button', { hasText: /cámara|escanea/i }).first(); await bot.click(); check('Kebab apagado: la cámara lee la tarjeta y la guarda', await ve(p, '#pantalla svg') && (await p.evaluate(() => Tarjeta.numero)) === num, await texto(p));
  await p.waitForSelector('#cam', { state: 'hidden' }).catch(() => {}); await p.click('.nav [data-codigo]'); await p.waitForSelector('#codigo .qr svg'); check('Kebab apagado: su QR se lee', (await leer(p, '#codigo .qr', ['QRCode'])).includes(num)); check('Kebab apagado: el número no sale del móvil', !mandado.length, mandado);
  await p.click('[data-cierra]'); await p.goto(K + '#cuenta'); await p.click('[data-kb=quitar]'); await p.click('#si'); await p.waitForSelector('[data-kb=quitar]', { state: 'detached' }); check('Kebab apagado: la tarjeta se quita del móvil', await p.evaluate(() => !Tarjeta.numero && !localStorage.getItem('clubSuhail.kebab')));
  const c = await movil(); await entra(c, 'caja.html', 'oscar@x.es'); check('Caja: avisa de que los puntos del Kebab están apagados', await ve(c, '#apagado:not([hidden])'));
  await a.click('#enc'); await a.click('#si'); await ve(a, 'text=Apagar'); check('Gestión: enciende y apaga los puntos del Kebab', sql("select suma_puntos from negocios where id='kebab'") === 't');
}

module.exports = { kebab, kebabCaja, kebabPortada, kebabCarta, kebabRaros, apagado };
