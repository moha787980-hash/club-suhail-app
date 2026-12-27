// Pedir en el Kebab desde el móvil, del primer toque a la bolsa en la mano. La tienda son las funciones caja_* de la base. Cada una dura menos de 40 segundos.
//   pedir: se paga al llegar, y así se prepara. pedirAntes: se prepara antes de que venga, con horario. pedirNo: sin pedidos, apagados con uno en marcha y parados un rato.
//   pedirLios: lo que pasa de verdad en una tienda. Nunca dos pedidos, ni uno perdido, ni a otro precio del que vio.
const { W, sql, caja, check, tel, movil, texto, ve, leer, tarjetaDe, puntos } = require('./comun');
const K = W + 'kebab.html', KP = { ref: 'kebab-pollo', n: 1, op: { pan: ['pita'] } }, KT = { ref: 'kebab-ternera', n: 1, op: { pan: ['rollo'], bebida: ['fanta'] } };
const neg = (x) => sql(`update negocios set ${x} where id='kebab'`), normal = "pedidos_pausa=false, horas=null, pedidos_minutos=15, pedidos_max_cent=10000, enlaces='{}'", eu = (c) => (c / 100).toFixed(2).replace('.', ',');
const cuantos = () => +sql('select count(*) from comandas'), ultimo = () => +sql('select coalesce(max(id),0) from comandas'), de = (id, que) => sql(`select ${que} from comandas where id=${id}`), hora = (x) => `to_char(${x} at time zone 'Europe/Madrid','FMHH24:MI')`;
const tienda = (id, que, min = 'null', motivo) => caja(`caja_comanda(${id},'${que}',${min},${motivo ? `'${motivo}'` : 'null'})`), cuesta = (l) => +sql(`select comanda_linea('kebab','${JSON.stringify(l)}')->>'i'`);
const semana = (r) => `'${JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, [r]])))}'`, chico = () => movil({ viewport: { width: 360, height: 740 } });
const dice = (p, s, re) => p.waitForFunction(([s, r]) => [...document.querySelectorAll(s)].some((e) => e.checkVisibility({ visibilityProperty: true }) && new RegExp(r).test(e.innerText.replace(/\u00a0/g, ' '))), [s, re.source], { timeout: 9000 }).then(() => true, () => false); // lo que se ve, en cuanto se vea
// Una clienta que ya tiene cuenta (el alta la prueban otras), un carrito ya puesto, un pedido hecho y la app abierta de nuevo
async function socia(p) {
  const t = tel(); await p.goto(K); await p.waitForFunction(() => typeof Club !== 'undefined' && typeof Pedir !== 'undefined' && Carta.D);
  await p.evaluate(async (t) => { await Api.entrarAnonimo(); await Api.rpc('app_alta', { p_nombre: 'Ana', p_telefono: t, p_acepta_datos: true, p_club: 'kebab' }); await Club.trae(true); }, t); return t;
}
const pon = async (p, ...L) => { await p.evaluate((L) => { Cesta.vacia(); for (const l of L) Cesta.pon(l); Club.ve('pedido'); }, L); await p.waitForSelector('#pB'); };
const pide = async (p) => { const n = cuantos(); await p.click('#pB'); if (!await ve(p, '.com')) throw new Error('no ha salido el pedido: ' + await texto(p, '#pantalla')); if (cuantos() !== n + 1) throw new Error(`había ${n} pedidos y ahora hay ${cuantos()}`); return ultimo(); };
const abre = async (p, con) => { await p.goto('about:blank'); await p.goto(K + (con ? '#' + con : '')); await p.waitForFunction(() => typeof Club !== 'undefined' && Club.yo && Carta.D && !Club.trayendo); };

async function pedir() {
  neg(`pedidos='llegar', ${normal}`); try {
    const p = await chico(), t = tel(), toca = async (...L) => { for (const s of L) await p.click(s); }; await p.goto(K + '#carta'); check('Pedir: la carta dice que se paga en el mostrador', await dice(p, '.estado', /paga en el mostrador/));
    // tres platos con sus opciones
    await p.click('.fam [data-ve="plato-kebab-ternera"]'); await p.click('#fiC'); const delante = await p.waitForFunction(() => { const r = document.querySelector('#g-pan').getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight - 200; }).then(() => true, () => false);
    check('Plato: si falta elegir algo no se añade, y lo pone delante', delante && /Falta elegir/.test(await texto(p, '#fiC')) && await p.evaluate(() => Cesta.n) === 0);
    await toca('#g-pan .op:has-text("Rollo")', '#g-bebida .op:has-text("Fanta")', '.chip:has-text("Cebolla")', '.ex:has-text("Queso extra") [aria-label^="Añadir"]', '[data-p="n:1"]'); const dos = cuesta({ ref: 'kebab-ternera', n: 2, op: { pan: ['rollo'], bebida: ['fanta'], sin: ['cebolla'], extras: ['queso'] } });
    check('Plato: con todo elegido, el precio del botón es el de la base', new RegExp(`Añadir\\s+${dos / 100} €`).test(await texto(p, '#fiC')), [dos, await texto(p, '#fiC')]); await p.click('#fiC'); check('Plato: al añadirlo se vuelve a la carta, con el carrito a mano', await dice(p, '#barra', new RegExp(`2\\s*Ver pedido\\s*${dos / 100} €`)));
    await toca('.fam [data-ve="plato-pack-mix"]', '#g-pan .op:has-text("Pita")', '#g-pan .op:has-text("Rollo")', '#g-bebida .op:has-text("Coca-Cola")', '#g-bebida .op:has-text("Coca-Cola")'); const casi = await texto(p, '#fiC'); await toca('#g-bebida .op:has-text("Sprite")', '#g-bebida .op:has-text("Nestea")');
    check('Pack: pide las tres latas, y una cuarta cambia una de las otras', /Falta elegir/.test(casi) && /Añadir\s+19,99 €/.test(await texto(p, '#fiC')) && await p.evaluate(() => Pedir.P.sel.bebida.length) === 3, [casi, await texto(p, '#fiC')]); await p.click('#fiC');
    await p.click('.fam [data-ve="plato-taco-frances"]'); const xl = () => texto(p, '#g-tamano .op:has-text("XL")'), a = await xl(); await p.click('#g-carne .op:has-text("Ternera")'); const b = await xl(); await toca('#g-tamano .op:has-text("XL")', '#g-en-menu .op:has-text("En menú")'); const taco = cuesta({ ref: 'taco-frances', n: 1, op: { carne: ['ternera'], tamano: ['xl'], 'en-menu': ['menu'] } });
    check('Taco: lo que suma el tamaño cambia con la carne, y el total es el de la base', /\+3 €/.test(a) && /\+4 €/.test(b) && (await texto(p, '#fiC')).includes(`${taco / 100} €`), [a, b, taco, await texto(p, '#fiC')]); await p.click('#fiC');
    // el carrito, y la cuenta con el primer pedido
    await p.click('#barra'); await p.click('.li:has-text("Kebab ternera") >> text=Cambiar'); check('Carrito: cambiar un plato lo abre como estaba', await ve(p, '#g-pan .op[aria-checked=true]:has-text("Rollo")') && await p.locator('.chip[aria-pressed=true]').count() === 1 && /Guardar/.test(await texto(p, '#fiC')));
    await toca('#g-pan .op:has-text("Pita")', '#fiC'); const total = dos + 1999 + taco, vio = eu(total); check('Carrito: se guarda en su sitio y el total cuadra', await dice(p, '.li', /Kebab ternera[\s\S]*Pita, Fanta, Sin cebolla, Queso extra/) && await p.locator('.li').count() === 3 && (await texto(p, '#pB')).includes(vio) && (await texto(p, '.sumas')).includes(vio), [vio, await texto(p, '#pB')]);
    await p.fill('#pNota', 'Muy hecha, por favor'); await p.click('#pB'); const sin = await p.locator('.mal2 #pN').count(); await p.fill('#pN', 'Ana'); await p.fill('#pT', t); await p.click('#pB'); check('Sin cuenta: marca lo que falta, y sin aceptar las condiciones no se pide', sin === 1 && await p.locator('.mal2 #pC').count() === 1 && !cuantos());
    await p.check('#pC'); const id = await pide(p), cod = de(id, 'codigo'); check('Pedido: llega a la tienda con su nombre, su nota y el mismo total', de(id, "total_cent||' '||nombre||' '||nota||' '||articulos") === `${total} Ana Muy hecha, por favor 4`, de(id, "total_cent||' '||nombre||' '||nota||' '||articulos"));
    check('Pedido: su número en grande, qué tiene que hacer y el total que vio', (await texto(p, '.com-n')).includes(de(id, 'numero')) && /Di tu número al llegar[\s\S]*Paga en el mostrador/.test(await texto(p, '.com')) && (await texto(p, '.det')).includes(vio)); check('Pedido: el código se lee, y la tienda lo encuentra con él', (await leer(p, '.cqr', ['QRCode'])).includes(cod) && +caja(`caja_comanda_ver('kebab','${cod}')->>'id'`) === id);
    check('Pedido: sin botón de llamar, y sin WhatsApp si la tienda no lo ha puesto', !await p.locator('a[href^="tel:"], a[href*="wa.me"]').count()); await p.goBack(); await p.waitForTimeout(300); check('Pedido: al volver atrás no se puede mandar otra vez', !await p.locator('#pB').count() && cuantos() === 1);
    // llega, paga y se lo lleva
    await toca('.nav [data-ve=inicio]', '.act', 'text=Ya estoy aquí'); check('Al llegar avisa, y la tienda lo ve', await ve(p, 'text=Ya saben que has llegado') && !!de(id, 'aqui')); tienda(id, 'cobrar', 10);
    check('Al pagar cambia solo: en cocina, a qué hora estará y ya no se cancela', await dice(p, '.com', /preparando/) && (await texto(p, '.com')).includes(`las ${de(id, hora('lista_para'))}`) && !await p.locator('text=Cancelar el pedido').count(), await texto(p, '.com')); check('Al pagar suma sus puntos', puntos(tarjetaDe(t, 'kebab')) === Math.floor(total / 100), puntos(tarjetaDe(t, 'kebab')));
    tienda(id, 'listo'); check('Listo: lo dice solo', await dice(p, '.com, #fiesta', /Está listo/)); await p.waitForSelector('#fiesta', { state: 'detached' }).catch(() => {}); tienda(id, 'entregar'); await dice(p, '.com', /Que aproveche/);
    await p.click('text=Pedir lo mismo'); check('Repetir: el mismo pedido al mismo precio, sin elegir nada', await dice(p, '#pB', /Pedir/) && (await texto(p, '#pB')).includes(vio), await texto(p, '#pB')); const otro = await pide(p);
    await toca('text=Cancelar el pedido', '#mod #si'); check('Cancelar: se puede mientras no se haya empezado', await dice(p, '.com', /Pedido cancelado/) && de(otro, 'estado') === 'cancelado' && !await p.locator('#mod.on').count()); await p.close();
  } finally { neg(`pedidos='no', ${normal}`); }
}

async function pedirAntes() {
  neg(`pedidos='antes', ${normal}`); neg(`horas=${semana('00:00-00:00')}`); try {
    const p = await chico(), t = await socia(p); await pon(p, KP); check('Antes: dice en cuánto está y que se paga al recoger', /unos 15 minutos[\s\S]*Pagas al recogerlo/.test(await texto(p, '.estado')) && /^Cuanto antes/.test((await p.locator('#pH option').allInnerTexts())[0]));
    const h = (await p.locator('#pH option').nth(2).innerText()).trim().replace('Mañana, ', ''); await p.selectOption('#pH', { index: 2 }); let id = await pide(p); check('Antes: con su hora, espera a que la tienda lo confirme', de(id, hora('para')) === h && (await texto(p, '.com')).includes(h) && /Pedido enviado[\s\S]*confirme/.test(await texto(p, '.com')), [h, await texto(p, '.com')]);
    tienda(id, 'aceptar', 10); check('Antes: la tienda lo coge y el móvil dice a qué hora estará, sin poder cancelarlo ya', await dice(p, '.com', /preparando/) && (await texto(p, '.com')).includes(`las ${de(id, hora('lista_para'))}`) && /Pagas al recogerlo/.test(await texto(p, '.com')) && !await p.locator('text=Cancelar el pedido').count(), await texto(p, '.com'));
    sql(`update comandas set lista_para=now()-interval '5 minutes' where id=${id}`); check('Antes: si se retrasa lo dice, y no enseña una hora que ya ha pasado', await dice(p, '.com', /Tarda un poco más/), await texto(p, '.com'));
    tienda(id, 'listo'); check('Antes: está listo, y falta pagar', await dice(p, '.com', /Está listo[\s\S]*paga allí/)); tienda(id, 'entregar'); check('Antes: al recogerlo queda pagado', await dice(p, '.com', /Que aproveche/) && !!de(id, 'cobrado'));
    // la tienda no puede hacerlo, y otro al que nadie contesta
    await pon(p, KP); id = await pide(p); tienda(id, 'cancelar', 'null', 'Se ha acabado el pan'); await abre(p); check('Si la tienda lo cancela, se le dice por qué al abrir la app', await dice(p, '#mod', /cancelado[\s\S]*Se ha acabado el pan/)); await p.click('#mod .cta');
    await pon(p, KP); id = await pide(p); sql(`update comandas set creado=now()-interval '50 minutes' where id=${id}`); await abre(p); check('Si nadie lo coge, no se queda esperando para siempre', await dice(p, '#mod', /cancelado/) && de(id, 'estado') === 'cancelado', de(id, 'estado')); await p.click('#mod .cta');
    // cerrado: abre dentro de una o dos horas
    const [ab, ci] = sql("select to_char(x + interval '2 hours','HH24:MI')||' '||to_char(x + interval '6 hours','HH24:MI') from (select date_trunc('hour', now() at time zone 'Europe/Madrid')) z(x)").split(' '), H = +ab.slice(0, 2); neg(`horas=${semana(`${ab}-${ci}`)}`); await abre(p); await pon(p, KP); const o = (await p.locator('#pH option').allInnerTexts()).map((x) => x.trim().replace('Mañana, ', ''));
    check('Cerrado: dice cuándo abre, y solo ofrece horas a las que da tiempo', new RegExp(`Ahora está cerrado. Abrimos (hoy|mañana) a las ${H}:00. Puedes dejarlo pedido`).test(await texto(p, '.estado')) && o[0] === `${H}:15`, [await texto(p, '.estado'), o.slice(0, 2)]);
    id = await pide(p); check('Cerrado: se deja pedido para cuando abra', de(id, hora('para')) === `${H}:15` && /confirma al abrir/.test(await texto(p, '.com')), await texto(p, '.com')); tienda(id, 'cancelar');
    // quien ha dejado dos sin recoger ya no pide por adelantado: se le dice antes de pedir
    neg('horas=null'); sql(`insert into comandas(negocio,numero,codigo,cliente_id,estado,antes,lineas,articulos,suma_cent,total_cent,clave) select 'kebab',900+g,'PZZZZZ'||g,c.id,'no_recogido',true,'[]',1,500,500,gen_random_uuid() from generate_series(2,3) g, clientes c where c.telefono='${t}'`); await abre(p); await p.evaluate(() => cerrarModal()); await pon(p, KP);
    const avisa = /paga en el mostrador/.test(await texto(p, '.estado')) && !await p.locator('#pH').count(); await pide(p); check('Con dos sin recoger se paga al llegar, y lo sabe antes de pedir', avisa && /Di tu número al llegar/.test(await texto(p, '.com')), await texto(p, '.com')); await p.close();
  } finally { neg(`pedidos='no', ${normal}`); }
}

async function pedirNo() {
  neg(`pedidos='no', ${normal}`); try {
    const p = await chico(); await socia(p); await p.evaluate(() => Club.ve('plato-taco-frances')); const x = await texto(p, '#pantalla'), P = [['Pollo', 'pollo'], ['Ternera', 'ternera']].flatMap(([a, c]) => ['M', 'L', 'XL'].map((s) => [`${a}, ${s}`, cuesta({ ref: 'taco-frances', n: 1, op: { carne: [c], tamano: [s.toLowerCase()], 'en-menu': ['solo'] } }) / 100]));
    check('Sin pedidos: el taco enseña todos sus precios, los de la base', P.every(([n, e]) => new RegExp(`${n}\\s[^€]*?\\b${e} €`).test(x)), [P, x]); check('Sin pedidos: no se puede añadir, y a domicilio va por Glovo', !await p.locator('#fiC, .pl-m').count() && await p.locator('#pantalla a[href*="glovoapp.com"]').count() === 1 && !await p.locator('a[href^="tel:"], a[href*="wa.me"]').count());
    await pon(p, KP); check('Sin pedidos: lo que quedara en el carrito no se puede mandar', await p.locator('#pB:disabled').count() === 1 && /Pide en el mostrador/.test(await texto(p, '.estado'))); check('Sin pedidos: la base tampoco lo coge', await p.evaluate(async () => (await Cesta.pide()).por) === 'apagado' && !cuantos());
    // el encargado los apaga con uno en marcha: ese sigue hasta el final
    neg(`pedidos='llegar', enlaces='{"whatsapp":"https://wa.me/34600000000"}'`); await abre(p); await pon(p, KP); const id = await pide(p), wa = decodeURIComponent(await p.getAttribute('a[href*="wa.me"]', 'href').catch(() => '')); check('WhatsApp: si la tienda lo ha puesto, lleva el código y lo pedido', wa.includes('wa.me/34600000000') && wa.includes(de(id, 'codigo')) && /1 Kebab pollo \(Pita\)/.test(wa), wa);
    neg("pedidos='no'"); await abre(p); await p.click('.act'); tienda(id, 'cobrar', 10); check('Se apagan los pedidos con uno en marcha: se sigue viendo y avanza', await dice(p, '.com', /preparando/)); tienda(id, 'entregar'); await dice(p, '.com', /Que aproveche/);
    // parados un rato, con el cliente ya en el carrito
    neg("pedidos='llegar'"); await abre(p); await pon(p, KP); caja("caja_comandas_pausa('kebab',true,30)"); await p.click('#pB'); check('Parados un rato: lo dice al confirmar, no se manda y el carrito se queda', await dice(p, '.estado', /no cogemos pedidos/) && await p.locator('#pB:disabled').count() === 1 && cuantos() === 1 && await p.evaluate(() => Cesta.n) === 1);
    caja("caja_comandas_pausa('kebab',false)"); check('Cuando la tienda los vuelve a coger, el botón se enciende solo y se puede pedir', await p.waitForSelector('#pB:not(:disabled)', { timeout: 15000 }).then(() => true, () => false) && !!await pide(p)); await p.close();
  } finally { neg(`pedidos='no', ${normal}`); }
}

async function pedirLios() {
  neg(`pedidos='llegar', ${normal}`); const carta = (x, ref) => sql(`update cat_productos set ${x} where negocio='kebab' and ref='${ref}'`), era = +sql("select precio_cent from cat_productos where negocio='kebab' and ref='kebab-pollo'"); try {
    const p = await chico(), t = await socia(p), limpia = async () => { sql('delete from comandas'); await p.evaluate(() => { Cesta.vacia(); return Club.trae(true); }); };
    // la cuenta del móvil es la de la base: diez combinaciones al azar de cada plato
    const L = await p.evaluate(() => { const az = (n) => Math.floor(Math.random() * n); return Carta.D.productos.filter((x) => x.precio != null).flatMap((x) => Array.from({ length: 10 }, () => {
      const op = {}; for (const g of Carta.grupos(x)) { let ids = g.opciones.map((o) => o.id); const l = []; for (let i = g.min + az(g.max - g.min + 1); i > 0 && ids.length; i--) { const y = ids[az(ids.length)]; l.push(y); if (!g.repite) ids = ids.filter((z) => z !== y); } if (l.length) op[g.ref] = l; }
      const n = 1 + az(20), l = Carta.linea({ ref: x.ref, n, op }); return { ref: x.ref, n, op, i: l.i, mal: !!(l.mal || l.falta) }; })); });
    const B = JSON.parse(sql(`select json_agg((comanda_linea('kebab',x)->>'i')::int order by k) from jsonb_array_elements($j$${JSON.stringify(L.map(({ ref, n, op }) => ({ ref, n, op })))}$j$::jsonb) with ordinality z(x,k)`)), mal = L.filter((l, i) => l.mal || l.i !== B[i]);
    check(`Cuentas: ${L.length} platos con opciones al azar cuestan lo mismo en el móvil y en la base`, L.length > 500 && !mal.length, mal.slice(0, 3));
    // cierra la app a medias y la abre otra vez; mientras, sube un precio
    await pon(p, KP); await abre(p, 'carta'); check('Cierra la app a medias: al abrirla, el carrito sigue', await dice(p, '#barra', /1\s*Ver pedido/)); await p.click('#barra'); await p.waitForSelector('#pB'); carta(`precio_cent=${era + 50}`, 'kebab-pollo'); await p.click('#pB');
    check('Sube un precio: no se pide, y enseña el nuevo', await dice(p, '#pE', new RegExp(eu(era + 50))) && !cuantos() && (await texto(p, '#pB')).includes(eu(era + 50)), await texto(p, '#pB')); check('Y al tocar otra vez se pide a ese precio', +de(await pide(p), 'total_cent') === era + 50); carta(`precio_cent=${era}`, 'kebab-pollo');
    // se acaba la bebida y desaparece un plato, con los dos en el carrito
    await limpia(); await pon(p, KP, KT, { ref: 'harira', n: 2 }); caja("caja_agotado('kebab','fanta','hoy')"); carta('activo=false', 'harira'); await p.click('#pB');
    check('Se acaba algo del carrito: no se pide, y dice qué', await dice(p, '.li.mal', /Kebab ternera[\s\S]*Se ha acabado: Fanta/) && await dice(p, '.li.mal', /Harira[\s\S]*Ya no está en la carta/) && !cuantos() && (await texto(p, '#pB')).includes(`${era / 100} €`), await texto(p, '#pantalla'));
    await p.click('.li:has-text("Harira") [aria-label=Quitar]'); await p.click('.li:has-text("Kebab ternera") >> text=Cambiar'); const sin = await p.locator('#g-bebida .op:has-text("Fanta")').isDisabled() && /Falta elegir/.test(await texto(p, '#fiC')); await p.click('#g-bebida .op:has-text("Coca-Cola")'); await p.click('#fiC'); await dice(p, '.li', /Coca-Cola/);
    check('Se cambia por otra bebida y el pedido sale', sin && await p.locator('.li').count() === 2 && +de(await pide(p), 'total_cent') === era + cuesta({ ...KT, op: { pan: ['rollo'], bebida: ['coca-cola'] } })); caja("caja_agotado('kebab','fanta','no')"); carta('activo=true', 'harira');
    // se corta internet justo al confirmar
    await limpia(); await pon(p, KP); await p.route('**/rpc/app_comanda', (r) => r.abort(), { times: 1 }); await p.click('#pB'); const aviso = await dice(p, '#pE', /otra vez/); check('Se corta antes de llegar: lo dice, y al repetir sale uno', aviso && !cuantos() && !!await pide(p));
    await limpia(); await pon(p, KP); await p.route('**/rpc/app_comanda', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 }); await p.click('#pB'); check('Se corta y sí había llegado: la app lo encuentra sola', await ve(p, '.com') && cuantos() === 1, cuantos());
    await limpia(); await pon(p, KP); await p.route('**/rest/v1/**', async (r) => { if (/app_comanda$/.test(r.request().url())) await r.fetch(); await r.abort(); }); await p.click('#pB'); const corte = await dice(p, '#pE', /no sale dos veces/); await p.unroute('**/rest/v1/**'); await abre(p);
    check('Se corta y cierra la app: al abrirla está su pedido, y es uno', corte && await dice(p, '.com', /Di tu número/) && cuantos() === 1 && await p.evaluate(() => Cesta.n) === 0, [corte, cuantos()]);
    await limpia(); await pon(p, KP); await p.evaluate(() => { const b = document.querySelector('#pB'); b.click(); b.click(); b.click(); }); await ve(p, '.com'); await p.waitForTimeout(300); check('Tres toques seguidos: un solo pedido', cuantos() === 1, cuantos());
    // dos en marcha, y un pedido enorme
    await pon(p, KP); await pide(p); await pon(p, KP); check('Con dos en marcha no deja otro, y enseña los dos', await p.locator('#pB:disabled').count() === 1 && await p.locator('#pantalla .act').count() === 2 && /dos pedidos en marcha/.test(await texto(p, '.estado')));
    await limpia(); await pon(p, { ref: 'chuletas', n: 8 }); await p.click('#pB'); check('Demasiado grande: que hable antes con la tienda', await dice(p, '#pE', /habla antes con la tienda/) && !cuantos());
    // un cupón que descuenta, y el mismo cuando el encargado lo retira a medias
    sql(`update clientes set ultima_compra=now() where telefono='${t}'; insert into ofertas(negocio,titulo,cupon,hasta,dto_tipo,dto_valor,foto_url) values ('kebab','Prueba: 2 € menos',true,hoy()+5,'importe',200,'img/kebab.webp')`); const usa = async () => { await limpia(); await pon(p, KP); await p.click('text=Usar un cupón o un premio'); await p.click('.vl:has-text("Prueba: 2 € menos")'); await dice(p, '.sumas', /Descuento/); };
    await usa(); check('Cupón: quita en el móvil lo mismo que en la base', (await texto(p, '.sumas .tot')).includes(eu(era - 200)) && de(await pide(p), "total_cent||' '||descuento_cent") === `${era - 200} 200`); await tienda(ultimo(), 'cancelar');
    await usa(); sql("update ofertas set activa=false where titulo='Prueba: 2 € menos'"); await p.click('#pB'); check('Cupón retirado: no se pide, y enseña el precio sin él', await dice(p, '#pB', new RegExp(`\\s${era / 100} €`)) && !cuantos(), await texto(p, '#pB')); check('Y al tocar otra vez se pide a ese precio', +de(await pide(p), 'total_cent') === era);
    // cancela justo cuando ya lo han cobrado
    await p.click('text=Cancelar el pedido'); await p.waitForSelector('#mod #si'); tienda(ultimo(), 'cobrar', 10); await p.click('#mod #si'); check('Cancelar tarde: no se cancela, y se ve que ya está en cocina', await dice(p, '.com', /preparando/) && de(ultimo(), 'estado') === 'preparando' && !await p.locator('#mod.on').count()); await p.close();
  } finally { carta(`precio_cent=${era}`, 'kebab-pollo'); carta('activo=true', 'harira'); caja("caja_agotado('kebab','fanta','no')"); neg(`pedidos='no', ${normal}`); }
}
module.exports = { pedir, pedirAntes, pedirNo, pedirLios };
