/* El día de publicar: la base se cambia primero y la web después. Aquí se comprueba que en medio, y si hay que volver atrás, todo sigue funcionando.
   1) la web de ANTES con la base nueva   2) un cliente con la app de antes pasa a la nueva   3) se vuelve a la web de antes
   Uso: sh tests/test_publicar.sh */
const { chromium } = require('playwright'), { execFileSync } = require('child_process'), fs = require('fs');
const BD = process.env.BD || 'club', W = `http://localhost:${process.env.PUERTO || 8788}/`, [ANTES, NUEVA, SITIO] = process.argv.slice(2);
const sql = (q) => execFileSync('psql', ['-h', '/tmp', '-p', '5499', '-U', 'postgres', '-d', BD, '-Atqc', q]).toString().trim();
const caja = (q) => sql(`begin;set local request.jwt.claim.role='service_role';select ${q};commit`);
const pon = (d) => { fs.rmSync(SITIO, { force: true }); fs.symlinkSync(d, SITIO); };
let mal = 0; const check = (n, ok, x) => { console.log(ok ? '  OK  ' : '  FALLO', n, ok ? '' : x ?? ''); if (!ok) mal++; };
(async () => {
  pon(ANTES); const cod = '0000000000051';
  caja(`caja_alta('${cod}','Lucía','','600123123',true,false)`); caja(`caja_compra('${cod}',40000,'V1')`); const p0 = +sql("select puntos from clientes where telefono='600123123'");
  sql("insert into auth.users values (gen_random_uuid(),'cajero@x.es')"); sql("insert into staff(user_id,nombre,rol) select id,'Cajero','cajero' from auth.users where email='cajero@x.es'"); sql("update recompensas set activa=true,stock=20");
  const nav = await chromium.launch(), c = await nav.newContext({ viewport: { width: 390, height: 760 } }), p = await c.newPage(); p.setDefaultTimeout(8000); const err = []; p.on('pageerror', (e) => err.push(e.message));
  await p.goto(W); await p.fill('#lTel', '600123123'); await p.fill('#lUlt', '0051'); await p.click('#bEntrar'); check('la app de antes ya no deja entrar con 4 cifras de una de plástico, y dice qué hacer', await p.waitForFunction(() => /Pide en caja un código/.test(document.querySelector('#toast')?.textContent)).then(() => true, () => false));
  sql("insert into accesos(user_id,cliente_id) select (select id from auth.users where email is null limit 1), id from clientes where telefono='600123123'"); await p.reload(); await p.waitForFunction((n) => document.querySelector('#topPts').textContent === String(n), p0);
  check('quien ya estaba dentro sigue dentro y ve sus puntos con la base nueva', true);
  const k = await p.evaluate(async () => { const r = await Api.sel('recompensas', 'negocio=eq.supermercado&activa=eq.true&select=*&order=puntos.asc'); return Api.rpc('app_canjear', { p_recompensa: r[0].id }); });
  check('la app de antes pide un premio', /^[A-Z2-9]{6}$/.test(k.codigo), k);
  const q = await (await nav.newContext({ serviceWorkers: 'block' })).newPage(); q.setDefaultTimeout(8000); await q.goto(W + 'caja.html'); await q.fill('#lEmail', 'cajero@x.es'); await q.fill('#lPass', 'clave1234'); await q.click('#bLogin'); await q.waitForSelector('#vCaja:not([hidden])');
  await q.fill('#code', cod); await q.click('#bBuscar'); await q.waitForSelector('#cli >> text=Lucía'); await q.fill('#amt', '100'); await q.click('#bCobrar'); await q.waitForSelector('text=puntos!'); const p1 = +sql("select puntos from clientes where telefono='600123123'");
  check('la caja de antes cobra y suma con la base nueva', p1 > p0, [p0, p1]); await q.fill('#code', k.codigo); await q.click('#bBuscar'); await q.click('#bEnt'); await q.waitForFunction(() => /entregado/i.test(document.body.innerText)); check('la caja de antes entrega el premio', sql(`select estado from canjes where codigo='${k.codigo}'`) === 'entregado');
  await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(800);
  // ---- se publica la web nueva ----
  pon(NUEVA); let veces = 0, ok = false; while (veces < 3 && !ok) { veces++; await p.goto('about:blank'); await p.goto(W); await p.waitForTimeout(1500); ok = await p.evaluate(() => !!document.querySelector('.nav [data-codigo]') && /Hola, Lucía/.test(document.body.innerText)); }
  check('quien ya tenía la app ve la nueva sin volver a entrar', ok, await p.innerText('body')); console.log(`        la ve a la ${veces}ª vez que la abre`);
  check('con sus mismos puntos', (await p.innerText('.puntos .n b')).trim() === sql("select puntos from clientes where telefono='600123123'"));
  // ---- marcha atrás ----
  await p.waitForTimeout(2500); pon(ANTES); veces = 0; ok = false; while (veces < 4 && !ok) { veces++; await p.goto('about:blank'); await p.goto(W); await p.waitForTimeout(1500); ok = await p.evaluate(() => !!document.querySelector('#topPts') && +document.querySelector('#topPts').textContent > 0); }
  check('si se vuelve a la web de antes, sigue dentro y con sus puntos', ok, (await p.innerText('body')).slice(0, 200)); console.log(`        vuelve a la ${veces}ª vez que la abre`);
  check('sin errores', !err.length, err); await nav.close(); process.exit(mal ? 1 : 0);
})().catch((e) => { console.log('  FALLO', e.message); process.exit(1); });
