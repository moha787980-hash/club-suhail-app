// Imita App Store Connect y pasa app-movil/apple.mjs por todos los casos. Comprueba la firma del pase con la llave pública, como hace Apple. Lo llama tests/test_appstore.py; solo: node tests/appstore/apple.cjs
const http = require('http'), crypto = require('crypto'), { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
// Trabaja en una copia con los datos del dueño puestos: así vale igual antes y después de ponerlos de verdad
const RAIZ = path.resolve(__dirname, '../..'), G = fs.mkdtempSync(path.join(os.tmpdir(), 'appstore-')), PUERTO = +(process.env.PUERTO || 8979), LOCAL = `http://127.0.0.1:${PUERTO}`; for (const d of ['app-movil', 'web']) fs.mkdirSync(path.join(G, d));
fs.copyFileSync(path.join(RAIZ, 'app-movil/apple.mjs'), path.join(G, 'app-movil/apple.mjs')); for (const f of fs.readdirSync(path.join(RAIZ, 'web')).filter((f) => f.endsWith('.html'))) fs.writeFileSync(path.join(G, 'web', f), fs.readFileSync(path.join(RAIZ, 'web', f), 'utf8').replace(/\[FALTA[^\]]*\]/g, 'x'));
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), P8 = privateKey.export({ type: 'pkcs8', format: 'pem' }), KID = 'ABCDE12345', ISS = '57246542-96fe-1a63-e053-0824d011072a';
let E, vistas, mal = 0; const ok = (n, v, x = '') => { console.log((v ? '  OK   ' : '  FALLO ') + n + (v ? '' : ' ' + x)); if (!v) mal++; };
const srv = http.createServer((q, r) => { let b = ''; q.on('data', (x) => b += x).on('end', () => {
  const u = new URL(q.url, 'http://x'), j = (c, d) => { r.writeHead(c, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(d)); }, err = (c, code, detail) => j(c, { errors: [{ status: String(c), code, title: code, detail }] });
  if (/\.html$/.test(u.pathname)) { vistas.push('web ' + u.pathname); const t = E.web[u.pathname]; r.writeHead(t === undefined ? 404 : 200); return r.end(t || ''); }
  const [h, p, s] = (q.headers.authorization || '').replace('Bearer ', '').split('.'), H = JSON.parse(Buffer.from(h, 'base64url')), C = JSON.parse(Buffer.from(p, 'base64url')), t = Date.now() / 1000;
  const bien = H.alg === 'ES256' && H.kid === KID && H.typ === 'JWT' && C.iss === ISS && C.aud === 'appstoreconnect-v1' && C.iat <= t && C.exp > t && C.exp - C.iat <= 1200 && crypto.verify('sha256', Buffer.from(h + '.' + p), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'));
  vistas.push(`${q.method} ${decodeURIComponent(u.pathname + u.search)}`);
  if (!bien) return err(401, 'NOT_AUTHORIZED', 'Provide a properly configured and signed bearer token'); if (E.error) return err(...E.error);
  if (u.pathname === '/v1/bundleIds' && q.method === 'POST') { const a = JSON.parse(b).data; if (E.ocupado) return err(409, 'ENTITY_ERROR.ATTRIBUTE.INVALID', `An App ID with Identifier '${a.attributes.identifier}' is not available.`); if (a.type !== 'bundleIds' || a.attributes.platform !== 'IOS' || !a.attributes.name) return err(422, 'ENTITY_UNPROCESSABLE'); const n = { type: 'bundleIds', id: 'N' + E.ids.length, attributes: { ...a.attributes, seedId: 'TEAM123456' } }; E.ids.push(n); return j(201, { data: n }); }
  if (u.pathname === '/v1/bundleIds') return j(200, { data: E.ids.filter((x) => x.attributes.identifier.startsWith(u.searchParams.get('filter[identifier]'))) });
  if (u.pathname === '/v1/apps') return j(200, { data: E.apps.filter((x) => x.attributes.bundleId.startsWith(u.searchParams.get('filter[bundleId]'))) });
  const m = u.pathname.match(/^\/v1\/apps\/(\w+)\/appStoreVersions$/); if (m) return j(200, { data: E.versiones });
  err(404, 'PATH_ERROR'); }); });
const id = (i, n) => ({ type: 'bundleIds', id: n, attributes: { identifier: i, name: n, platform: 'UNIVERSAL', seedId: 'TEAM123456' } }), v = (s, e) => ({ type: 'appStoreVersions', attributes: { versionString: s, appVersionState: e } });
const WEB = { '/privacidad-supermercado.html': 'x', '/ayuda-supermercado.html': 'x', '/privacidad-kebab.html': 'x', '/ayuda-kebab.html': 'x' };
srv.listen(PUERTO, '127.0.0.1', async () => {
  const pasa = (estado, env = {}, args = ['supermercado']) => new Promise((si) => { E = { ids: [], apps: [], versiones: [], web: WEB, ...estado }; vistas = []; const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ap')), o = path.join(d, 'o'), s = path.join(d, 's'); fs.writeFileSync(o, ''); fs.writeFileSync(s, '');
    const p = spawn('node', [G + '/app-movil/apple.mjs', ...args], { env: { PATH: process.env.PATH, APPLE_API: LOCAL, APPLE_WEB: LOCAL, APPLE_KEY_P8: P8, APPLE_KEY_ID: KID, APPLE_ISSUER_ID: ISS, GITHUB_OUTPUT: o, GITHUB_STEP_SUMMARY: s, ...env } }); let t = ''; p.stdout.on('data', (x) => t += x); p.stderr.on('data', (x) => t += x);
    p.on('close', (c) => { const R = { c, t, o: fs.readFileSync(o, 'utf8'), s: fs.readFileSync(s, 'utf8') }; const sec = P8.split('\n')[1]; if ((R.t + R.o + R.s).includes(sec.slice(0, 20)) || R.t.includes(ISS) || R.t.includes(KID)) ok('la llave no sale', false, R.t); fs.rmSync(d, { recursive: true }); si(R); }); });
  let r;
  const TODO = [id('es.suhail.club', 'A'), id('es.suhail.kebab', 'B')], FICHA = [{ type: 'apps', id: '111', attributes: { bundleId: 'es.suhail.club' } }];
  r = await pasa({}, { APPLE_KEY_ID: '' }); ok('falta uno: se para y dice cuál, sin preguntar nada', r.c === 1 && /Falta este secreto de GitHub: APPLE_KEY_ID\./.test(r.t) && !vistas.length, r.t);
  r = await pasa({}, { APPLE_KEY_ID: '', APPLE_KEY_P8: '', APPLE_ISSUER_ID: '' }); ok('faltan los tres: los nombra', r.c === 1 && /APPLE_KEY_P8, APPLE_KEY_ID, APPLE_ISSUER_ID/.test(r.t), r.t);
  r = await pasa({}, { APPLE_KEY_ID: '', APPLE_KEY_P8: '', APPLE_ISSUER_ID: '', ENSAYO: 'true' }); ok('ensayo sin llave: sigue con la versión 1.0', r.c === 0 && /version=1\.0\nequipo=\n/.test(r.o) && !vistas.some((x) => /v1/.test(x)), r.t);
  r = await pasa({}, { APPLE_KEY_ID: '', ENSAYO: 'true' }); ok('ensayo con la llave a medias: lo dice', r.c === 1 && /APPLE_KEY_ID/.test(r.t), r.t);
  r = await pasa({}, { APPLE_KEY_ID: ISS }); ok('Key ID cambiado por el otro', r.c === 1 && /no parece un Key ID/.test(r.t), r.t);
  r = await pasa({}, { APPLE_ISSUER_ID: KID }); ok('Issuer ID cambiado por el otro', r.c === 1 && /no parece un Issuer ID/.test(r.t), r.t);
  r = await pasa({}, { APPLE_KEY_P8: 'AuthKey_ABCDE12345.p8' }); ok('en vez de la llave, el nombre del archivo', r.c === 1 && /no es una llave de Apple/.test(r.t) && !/at |Error/.test(r.t), r.t);
  r = await pasa({}, { APPLE_KEY_P8: P8.slice(0, 120) }); ok('la llave cortada', r.c === 1 && /no es una llave de Apple/.test(r.t), r.t);
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }); r = await pasa({}, { APPLE_KEY_P8: rsa }); ok('una llave de otra clase', r.c === 1 && /no es una llave de Apple/.test(r.t), r.t);
  r = await pasa({}, {}); ok('cuenta nueva: apunta los dos identificadores y pide la ficha', r.c === 1 && E.ids.length === 2 && E.ids[1].attributes.identifier === 'es.suhail.kebab' && /Falta la ficha de Supermercado Suhail/.test(r.t), r.t);
  for (const [n, k] of [['sin BEGIN ni END', P8.replace(/-----.*-----\n/g, '')], ['con saltos de Windows', P8.replace(/\n/g, '\r\n')], ['en una sola línea', P8.replace(/\n/g, ' ')]]) { r = await pasa({ ids: TODO, apps: FICHA, versiones: [v('1.0', 'PREPARE_FOR_SUBMISSION')] }, { APPLE_KEY_P8: k }); ok('la llave pegada ' + n, r.c === 0 && /version=1\.0\nequipo=TEAM123456/.test(r.o), r.t); }
  r = await pasa({ ids: [id('es.suhail.club.otra', 'Z'), ...TODO], apps: [{ type: 'apps', id: '9', attributes: { bundleId: 'es.suhail.club.otra' } }, ...FICHA], versiones: [v('1.0', 'READY_FOR_DISTRIBUTION'), v('1.1', 'PREPARE_FOR_SUBMISSION')] }); ok('coge la versión abierta y no se lía con las que se parecen', r.c === 0 && /version=1\.1\n/.test(r.o) && vistas.some((x) => x.includes('/v1/apps/111/')), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [v('1.0', 'READY_FOR_DISTRIBUTION')] }); ok('ya publicada: dice cómo hacer la siguiente', r.c === 1 && /La versión 1\.0 ya está en la App Store/.test(r.t), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [v('1.0', 'IN_REVIEW')] }); ok('en revisión: que espere', r.c === 1 && /en revisión la versión 1\.0/.test(r.t), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [v('1.0', 'REJECTED')] }); ok('rechazada: se puede subir otra', r.c === 0 && /version=1\.0/.test(r.o), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [] }); ok('ficha sin versión: 1.0', r.c === 0 && /version=1\.0/.test(r.o), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [v('1.0', 'PREPARE_FOR_SUBMISSION')] }, { APPLE_TEAM_ID: 'OTRO123456' }); ok('el Team ID puesto a mano manda', /equipo=OTRO123456/.test(r.o), r.o);
  r = await pasa({ error: [403, 'FORBIDDEN_ERROR', 'x'] }); ok('llave sin permiso', r.c === 1 && /Access: Admin/.test(r.t), r.t);
  r = await pasa({ error: [403, 'FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED', 'x'] }); ok('contrato por aceptar', r.c === 1 && /contrato/.test(r.t), r.t);
  r = await pasa({ error: [500, 'UNEXPECTED_ERROR', 'An unexpected error occurred'] }); ok('Apple estropeado', r.c === 1 && /ha contestado 500: An unexpected/.test(r.t), r.t);
  r = await pasa({ ocupado: true }); ok('identificador de otro', r.c === 1 && /no deja usar el identificador es\.suhail\.club/.test(r.t), r.t);
  r = await pasa({}, { APPLE_ISSUER_ID: ISS.replace('5', '6') }); ok('Issuer ID de otra cuenta: no la reconoce', r.c === 1 && /no reconoce la llave/.test(r.t), r.t);
  r = await pasa({}, { APPLE_API: 'http://127.0.0.1:1' }); ok('sin conexión', r.c === 1 && /No se ha podido hablar con Apple/.test(r.t), r.t);
  r = await pasa({ web: {} }); ok('la privacidad sin publicar', r.c === 1 && /todavía no está publicada/.test(r.t), r.t);
  r = await pasa({ ids: TODO, apps: [{ type: 'apps', id: '222', attributes: { bundleId: 'es.suhail.kebab' } }], versiones: [v('1.0', 'PREPARE_FOR_SUBMISSION')] }, {}, ['kebab']); ok('Kebab con los datos puestos: sigue', r.c === 0 && /version=1\.0\nequipo=TEAM123456/.test(r.o) && vistas.some((x) => x.includes('/v1/apps/222/')), r.t);
  const P = path.join(G, 'web/privacidad-kebab.html'); fs.appendFileSync(P, '[FALTA: titular]'); r = await pasa({ ids: TODO }, {}, ['kebab']); ok('Kebab con datos por poner: se para antes de preguntar a Apple', r.c === 1 && /Faltan los datos del dueño/.test(r.t) && !vistas.some((x) => /v1/.test(x)), r.t);
  r = await pasa({}, { ENSAYO: 'true' }); ok('ensayo con llave: avisa de todo lo que falta y no escribe nada en Apple', r.c === 0 && /falta apuntar en Apple el identificador es\.suhail\.club/.test(r.t) && /Falta la ficha/.test(r.t) && !vistas.some((x) => /^POST/.test(x)) && !E.ids.length && /version=1\.0\nequipo=\n/.test(r.o), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [v('1.0', 'IN_REVIEW')] }, { ENSAYO: 'true' }); ok('ensayo con la versión en revisión: avisa y sigue', r.c === 0 && /Aviso del ensayo: Apple tiene en revisión/.test(r.t) && /version=1\.0\n/.test(r.o), r.t);
  r = await pasa({ ids: TODO, apps: FICHA, versiones: [] }, { GITHUB_ACTIONS: 'true' }); ok('en GitHub, el equipo sale tapado', /^::add-mask::TEAM123456$/m.test(r.t), r.t);
  r = await pasa({ ids: TODO }, { ENSAYO: 'true' }, ['kebab']); ok('Kebab en ensayo: avisa y sigue', r.c === 0 && /Aviso del ensayo: Faltan los datos/.test(r.t) && /Falta la ficha de Kebab Suhail/.test(r.t) && /version=1\.0\nequipo=TEAM123456/.test(r.o), r.t);
  const f = path.join(os.tmpdir(), 'llave-prueba.p8'); r = await pasa({}, { APPLE_KEY_P8: P8.replace(/\n/g, '\r\n') }, ['llave', f]); ok('deja la llave igual que la de Apple, y solo la lee su dueño', r.c === 0 && fs.readFileSync(f, 'utf8') === P8 && (fs.statSync(f).mode & 0o777) === 0o600 && r.t === '', r.t); fs.rmSync(f);
  fs.rmSync(G, { recursive: true }); srv.close(); process.exit(mal ? 1 : 0);
});
