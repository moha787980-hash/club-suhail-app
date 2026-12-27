// Gestión cuando algo falla fuera: internet que se va y la base que no da más de mil filas de una vez.
//   panelCortes: abrirlo sin cobertura, y lo que se corta justo cuando contestan: ni se apunta dos veces ni se pierde. Menos de un minuto.
//   panelListas: con más de mil clientes, productos u ofertas salen todos, o dice cuántos enseña. Menos de 20 segundos.
const { W, sql, check, tel, movil, texto, ve, entra } = require('./comun');
const dice = (p, re) => p.waitForFunction((r) => { const t = document.querySelector('#toast'), ok = !!t && new RegExp(r).test(t.textContent.replace(/\u00a0/g, ' ')); if (ok) t.textContent = ''; return ok; }, re.source).then(() => true, () => false);
const ir = async (p, x) => { await p.evaluate((x) => Gestion.ir(x), x); await p.waitForFunction((x) => document.querySelector('#body').dataset.k?.endsWith(x), x); };

async function panelCortes() {
  const quita = () => sql("delete from ofertas where titulo like 'PC %'; delete from recompensas where nombre like 'PC %'; delete from mensajes where titulo like 'PC %'; delete from cat_productos where nombre like 'PC %'; delete from cat_secciones where nombre like 'PC %'; delete from auth.users where email='pc-luis@x.es'; delete from cat_agotados where que='kebab-ternera'"); quita();
  const antes = sql("select precio_cent from cat_productos where negocio='kebab' and ref='kebab-ternera'"), cuenta = (q) => +sql('select count(*) from ' + q), plato = () => sql("select precio_cent from cat_productos where negocio='kebab' and ref='kebab-ternera'"); sql("update negocios set suma_puntos=true, pedidos='llegar', pedidos_pausa=false where id='kebab'; update cat_productos set precio_cent=600, rebaja_cent=null, rebaja_desde=null, rebaja_hasta=null where negocio='kebab' and ref='kebab-ternera'");
  const c = await movil(), t = tel(); await c.goto(W + 'kebab.html#entrar'); await c.fill('#aN', 'Amina'); await c.fill('#aT', t); await c.check('#aC'); await c.click('#fEntrar .cta'); await c.waitForFunction(() => Club.yo && Club.en !== 'entrar'); const id = sql(`select id from clientes where telefono='${t}' and club='kebab'`), vieja = sql(`select codigo from tarjetas where cliente_id='${id}'`);

  // Internet, a voluntad. sinRed: no llega nada. pierde: lo siguiente que se guarda sí llega a la base, pero la contestación no; con «todo», además se va internet
  const a = await movil(); let sinRed = false, pierde = '', envios = 0;
  await a.route(/\/(rest|functions|auth)\/v1\//, async (r) => {
    const q = r.request(), u = q.url(), escribe = !['GET', 'OPTIONS'].includes(q.method()) && !/\/rpc\/admin_(hoy|ventas|resumen|comandas|ficha|buscar)|\/auth\//.test(u);
    if (sinRed) return r.abort(); if (/enviar-push/.test(u)) envios++;
    if (escribe && pierde) { sinRed = pierde === 'todo'; pierde = ''; await r.fetch(); if (/enviar-push/.test(u)) sql("update mensajes set enviados=3 where titulo='PC al móvil'"); return r.abort(); } return r.continue();
  });

  // ---- entrar ----
  await a.goto(W + 'admin.html'); await a.press('#lEmail', 'Enter'); const vacio = await texto(a, '#lErr'); await a.fill('#lEmail', 'encargado@x.es'); await a.fill('#lPass', 'clave1234'); await a.press('#lPass', 'Enter'); check('Gestión: con Intro también se entra, y si falta algo lo dice', /Escribe tu correo/.test(vacio) && await ve(a, '.stats'), vacio);
  sinRed = true; await a.reload(); await a.waitForSelector('#vNada:not([hidden])'); const nada = await texto(a); check('Gestión: abierta sin internet no pide otra vez la contraseña', /No hay internet. En cuanto vuelva, Gestión se abre sola/.test(nada) && !/Contraseña/.test(nada), nada.slice(0, 200));
  sinRed = false; check('Gestión: cuando vuelve internet se abre sola', await ve(a, '.stats')); await a.click('[data-neg=kebab]'); await a.waitForFunction(() => document.querySelector('#body').dataset.k === 'kebabhoy');

  // ---- lo nuevo entra una sola vez ----
  const foto = () => a.evaluate(() => { document.querySelector('#fU').value = 'img/alitas.webp'; }), ajustes = `movimientos where cliente_id='${id}' and tipo='ajuste'`, saldo = () => sql(`select puntos from clientes where id='${id}'`);
  const suma = async (n) => { await ir(a, 'cliente-' + id); await a.click('[data-aj]'); await a.fill('#mod #p', String(n)); await a.fill('#mod #m', 'Ticket sin pasar, «el lunes» & más'); }, regala = async (x) => { await ir(a, 'cliente-' + id); await a.click('[data-regala]'); await a.waitForSelector('#mod.on #ti'); await a.fill('#ti', x); await foto(); };
  pierde = 'sí'; await suma(5); await a.click('#mod #ok'); check('Gestión: si se corta al contestar, los puntos están dados y lo dice', await dice(a, /Guardado: \+5 puntos/) && cuenta(ajustes) === 1 && saldo() === '5', saldo());
  pierde = 'todo'; await suma(7); await a.click('#mod #ok'); const no = await dice(a, /no se guarda dos veces/); sinRed = false; await a.click('#mod #ok'); check('Gestión: y si no se puede saber, al tocar otra vez no se dan dos veces', no && await dice(a, /Guardado: \+7 puntos/) && cuenta(ajustes) === 2 && saldo() === '12', saldo());
  // después del corte cambia de idea: lo de antes ya estaba, y tiene que saberlo antes de sumar otra cosa
  pierde = 'todo'; await suma(3); await a.click('#mod #ok'); await dice(a, /no se guarda dos veces/); sinRed = false; await a.fill('#mod #p', '4'); await a.click('#mod #ok'); const ojo = await dice(a, /corrección de \+3 puntos a Amina sí se había guardado/), quedan = saldo(); await a.click('#mod #ok'); check('Gestión: si entre medias se cambia lo escrito, avisa de que lo de antes sí entró', ojo && quedan === '15' && await dice(a, /Guardado: \+4 puntos/) && saldo() === '19', [ojo, quedan, saldo()]);
  // y lo mismo cuando no llegó a la base: entonces sí hay que guardarlo
  await suma(6); sinRed = true; await a.click('#mod #ok'); await dice(a, /No hay internet/); sinRed = false; await a.click('#mod #ok'); check('Gestión: lo que no llegó a entrar se guarda al tocar otra vez', await dice(a, /Guardado: \+6 puntos/) && saldo() === '25' && cuenta(ajustes) === 5, saldo());
  const una = async (nom, modo, ok, abre, donde, listo) => { await abre(); pierde = modo; await a.click(ok); let bien = true; if (modo === 'todo') { bien = await dice(a, /no se guarda dos veces/); sinRed = false; await a.click(ok); } bien = await dice(a, listo) && bien; check(`Gestión: ${nom} entra una sola vez aunque se corte`, bien && cuenta(donde) === 1, [bien, cuenta(donde)]); };
  await una('un cupón regalado', 'todo', '#mod #ok', () => regala('PC perdona, (el lunes) 5 €'), `ofertas where titulo like 'PC perdona%' and cliente_id='${id}'`, /Amina ya lo tiene/);
  await una('un cupón de todos', 'sí', '#mod #ok', async () => { await ir(a, 'ofertas'); await a.click('#nuevoC'); await a.fill('#ti', 'PC cupón'); await foto(); }, "ofertas where titulo='PC cupón'", /Ya está en la app/);
  await una('una oferta', 'todo', '#mod #ok', async () => { await ir(a, 'ofertas'); await a.click('#nuevo'); await a.fill('#ti', 'PC oferta'); await foto(); }, "ofertas where titulo='PC oferta'", /Ya está en la app/);
  await una('un premio', 'todo', '#mod #ok', async () => { await ir(a, 'premios'); await a.click('#poner'); await a.waitForSelector('#mod.on #n'); await a.fill('#n', 'PC premio'); await a.fill('#p', '30'); await foto(); }, "recompensas where nombre='PC premio'", /Ya está en la app/);
  await una('un aviso', 'todo', '#body #ok', async () => { await ir(a, 'mensajes'); await a.fill('#ti', 'PC cerramos'); await a.fill('#tx', 'Mañana cerramos a las 15:00.'); }, "mensajes where titulo='PC cerramos'", /Publicado/);
  await una('un producto', 'todo', '.g-pie #ok', async () => { await ir(a, 'producto-nuevo'); await a.fill('#pN', 'PC plato'); await a.fill('#pP', '5'); await foto(); }, "cat_productos where nombre='PC plato'", /Ya está en la app/);
  await una('un apartado', 'sí', '#mod #ok', async () => { await ir(a, 'apartados'); await a.click('[data-g="edita:"]'); await a.fill('#aN', 'PC apartado'); await foto(); }, "cat_secciones where nombre='PC apartado'", /Ya sale así/);
  await una('un trabajador', 'sí', '#body #ok', async () => { await ir(a, 'personal'); await a.fill('#n', 'PC Luis'); await a.fill('#e', 'pc-luis@x.es'); await a.fill('#p', 'clave1234'); }, "staff where nombre='PC Luis'", /PC Luis ya puede entrar/);
  const nueva = '963' + String(Date.now()).slice(-10); sql(`insert into tarjetas(codigo,serie) values ('${nueva}','kebab')`);
  await una('una tarjeta cambiada por otra', 'todo', '#mod #ok', async () => { await ir(a, 'tarjetas'); await a.fill('#q', vieja); await a.click('#bq'); await a.waitForFunction((x) => document.querySelectorAll('#tt [data-a=sustituir]').length === 1 && document.querySelector('#tt').innerText.includes(x), vieja); await a.click('[data-a=sustituir]'); await a.fill('#mod #n', nueva); }, `tarjetas where codigo='${nueva}' and estado='activa' and cliente_id='${id}'`, /Tarjeta cambiada/);

  // ---- al móvil se manda una vez: no se puede deshacer ----
  sql("insert into mensajes(titulo,texto,segmento,negocio) values ('PC al móvil','Hola','todos','kebab')"); await ir(a, 'mensajes'); pierde = 'todo'; await a.click('.ahora:has-text("PC al móvil") [data-p]'); await a.click('#mod.on #ok'); const corte = await dice(a, /puede que ya esté saliendo/); sinRed = false; await a.click('#mod.on #ok');
  check('Gestión: un aviso al móvil que se corta no se manda dos veces', corte && await dice(a, /Enviado a 3 móviles/) && envios === 1, [corte, envios]);

  // ---- cambiar lo que ya hay: la pantalla enseña lo que hay de verdad en la base ----
  await ir(a, 'productos'); await a.fill('#q', 'kebab ternera'); await a.click('#gPr'); const precio = a.locator('#gL [data-precio]').first(); pierde = 'sí'; await precio.fill('6,40'); await precio.press('Tab'); check('Gestión: un precio que se corta al contestar está cambiado y lo dice', await dice(a, /6,40.€\. Guardado/) && plato() === '640' && await precio.inputValue() === '6,40', plato());
  pierde = 'todo'; await precio.fill('6,90'); await precio.press('Tab'); const mal = await dice(a, /No hay internet/), otra = await ve(a, '#body >> text=Probar otra vez'); sinRed = false; await a.click('#body >> text=Probar otra vez'); await a.waitForSelector('#gL [data-precio]'); check('Gestión: si no puede saberlo, no enseña el precio de antes: lo vuelve a pedir', mal && otra && plato() === '690' && await precio.inputValue() === '6,90', [mal, otra, plato()]);
  await ir(a, 'pedidos'); pierde = 'sí'; await a.click('[data-g=pausa]'); check('Gestión: pausar los pedidos, igual', await dice(a, /En pausa/) && sql("select pedidos_pausa from negocios where id='kebab'") === 't' && await ve(a, '[data-g=pausa]:has-text("Volver a recibir")'));
  quita(); sql(`update negocios set pedidos='no', pedidos_pausa=false where id='kebab'; update cat_productos set precio_cent=${antes} where negocio='kebab' and ref='kebab-ternera'`);
}

// En Supabase una petición no da más de mil filas, y no avisa de que faltan. El servidor de prueba las da todas: aquí se cortan
async function panelListas() {
  const quita = () => sql("delete from comandas where codigo like 'PL%'; delete from ofertas where titulo like 'PL %'; delete from cat_productos where ref like 'pl-%'; delete from clientes where nombre like 'PL %'"); quita();
  sql("update negocios set suma_puntos=false where id='kebab'"); const t = tel(), id = sql(`insert into clientes(club,nombre,telefono,acepta_datos) values ('kebab','PL Amina','${t}',true) returning id`), ofrece = +sql("select count(*) from clientes where club='supermercado' and acepta_ofertas and baja is null"), hay = +sql("select count(*) from cat_productos where negocio='supermercado'");
  sql(`insert into clientes(club,nombre,telefono,acepta_datos,acepta_ofertas) select 'supermercado','PL socio '||lpad(n::text,4,'0'),'7'||lpad(n::text,8,'0'),true,true from generate_series(1,2100) n;
    insert into cat_productos(negocio,ref,nombre,seccion,foto_url,precio_cent,orden) select 'supermercado','pl-'||n,'PL producto '||n,(select ref from cat_secciones where negocio='supermercado' and tipo='familia' order by orden limit 1),'img/polvorones.webp',100+n,10000+n from generate_series(1,1100) n;
    insert into ofertas(negocio,titulo,desde,foto_url,creado) values ('supermercado','PL la de siempre',hoy()-700,'img/polvorones.webp',now()-interval '700 days');
    insert into ofertas(negocio,titulo,desde,hasta,foto_url,creado) select 'supermercado','PL vieja '||n,hoy()-30,hoy()-2,'img/polvorones.webp',now()-make_interval(hours=>1200-n) from generate_series(1,1100) n;
    insert into comandas(negocio,dia,numero,codigo,cliente_id,nombre,estado,lineas,articulos,suma_cent,total_cent,cobrado,clave,creado) select 'kebab',hoy()-(131-n),900,'PL'||lpad(n::text,5,'0'),'${id}','Amina','entregado','[]',1,650,650,now(),gen_random_uuid(),now()-make_interval(days=>131-n) from generate_series(1,130) n`);
  const a = await movil(); let cortadas = 0; await a.route('**/rest/v1/**', async (r) => { if (r.request().method() !== 'GET' && !/admin_lista_ofertas/.test(r.request().url())) return r.continue(); const x = await r.fetch(), d = await x.json().catch(() => null); if (!Array.isArray(d) || d.length <= 1000) return r.fulfill({ response: x }); cortadas++; return r.fulfill({ response: x, json: d.slice(0, 1000) }); });
  await entra(a, 'admin.html', 'encargado@x.es'); await a.waitForSelector('.stats'); await a.click('[data-neg=supermercado]');

  await a.context().grantPermissions(['clipboard-read', 'clipboard-write']); await ir(a, 'clientes'); await a.click('#bCsv'); await a.waitForSelector('#mod.on .g-gente'); const salen = await a.locator('#mod .g-hi').count(); await a.click('#mod #cp'); await dice(a, /Copiado/); const l = (await a.evaluate(() => navigator.clipboard.readText())).split('\n').slice(1).map((x) => x.split(';')[0]);
  check('Gestión: con más de dos mil, la lista de los que aceptan ofertas sale y se copia entera, sin repetir y por orden', salen === ofrece + 2100 && l.length === salen && l.includes('PL socio 2100') && l.filter((x) => /^PL/.test(x)).every((x, i, y) => !i || y[i - 1] < x), [salen, l.length, ofrece + 2100]); await a.keyboard.press('Escape');
  await ir(a, 'productos'); await a.fill('#q', 'PL producto 1100'); check('Gestión: con más de mil productos están todos', await a.evaluate(() => Gestion.K.p.length) === hay + 1100 && await ve(a, '#gL .g-p:has-text("PL producto 1100")'), await a.evaluate(() => Gestion.K.p.length));
  await ir(a, 'ofertas'); const o = await texto(a, '#body'); check('Gestión: una oferta puesta hace mucho no desaparece detrás de las viejas, y de esas dice cuántas enseña', /PL la de siempre/.test(o) && /PL vieja 1100/.test(o) && /Estas son las 100 últimas/.test(o) && !/PL vieja 1000\b/.test(o));
  await a.click('[data-neg=kebab]'); await a.waitForFunction(() => document.querySelector('#body').dataset.k?.startsWith('kebab')); await ir(a, 'cliente-' + id); const f = await texto(a, '#body'); check('Gestión: lo que ha pedido un cliente se suma entero aunque se enseñen los 100 últimos', /130 · 845,00 € en total/.test(f) && await a.locator('[data-pe]').count() === 100 && /Estos son los 100 últimos/.test(f), f.slice(0, 300));
  check('Gestión: ninguna de sus preguntas pasa de mil filas', !cortadas, cortadas); quita(); sql("update negocios set suma_puntos=true where id='kebab'");
}

module.exports = { panelCortes, panelListas };
