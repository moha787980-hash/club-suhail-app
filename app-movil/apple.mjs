// Pregunta a App Store Connect antes de compilar nada: que estén los tres secretos, que la llave valga, que los identificadores de las dos apps estén apuntados (si faltan, los apunta) y qué versión espera la ficha.
// Uso: node apple.mjs supermercado|kebab     con ENSAYO=true avisa de lo que falta y sigue, sin escribir nada en Apple        node apple.mjs llave <archivo>, deja la llave donde la lee Xcode
// La llave no se enseña nunca: el registro de GitHub de este proyecto lo puede leer cualquiera
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const { env } = process, [tienda, archivo] = process.argv.slice(2), ensayo = env.ENSAYO === 'true', API = env.APPLE_API || 'https://api.appstoreconnect.apple.com', WEB = env.APPLE_WEB || 'https://clubsuhail.com';
const APPS = { supermercado: ['es.suhail.club', 'Club Suhail Supermercado'], kebab: ['es.suhail.kebab', 'Kebab Suhail'] };
if (!APPS[tienda] && tienda !== 'llave') throw new Error('Uso: node apple.mjs supermercado|kebab');
// Lo que diga sale en el registro y también en la portada del trabajo, que es lo que se ve desde el móvil
const di = (t) => { console.log(t); if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, t + '\n\n'); };
const para = (t) => { console.log('::error::' + t); if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `**Se ha parado antes de subir nada.** ${t}\n\n`); process.exit(1); };
const falta = (t) => { if (!ensayo) para(t); di('Aviso del ensayo: ' + t); };
const sale = (version, equipo = '') => { if (equipo && env.GITHUB_ACTIONS) console.log('::add-mask::' + equipo); if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `version=${version}\nequipo=${equipo}\n`); di(`Versión de la ficha: ${version}`); process.exit(0); };

// Lo que Apple abre para revisar la app: si falta un dato o no está publicado, la rechaza
const paginas = async () => {
  const f = [tienda === 'kebab' ? 'kebab.html' : 'index.html', ...['privacidad', 'condiciones', 'ayuda', 'borrar-cuenta'].map((p) => `${p}-${tienda}.html`)].filter((f) => /\[FALTA/.test(fs.readFileSync(path.join(import.meta.dirname, '../web', f), 'utf8')));
  if (f.length) falta(`Faltan los datos del dueño de la tienda en ${f.join(', ')}. Hasta que estén, Apple no la acepta.`);
  for (const p of ['privacidad', 'ayuda']) { const u = `${WEB}/${p}-${tienda}.html`, r = await fetch(u).catch(() => ({})); if (!r.ok || /\[FALTA/.test(await r.text())) falta(`${u} todavía no está publicada, y Apple la abre para revisar la app.`); }
};
const S = Object.fromEntries(['APPLE_KEY_P8', 'APPLE_KEY_ID', 'APPLE_ISSUER_ID'].map((k) => [k, (env[k] || '').trim()])), no = Object.keys(S).filter((k) => !S[k]);
if (no.length) {
  const t = `${no.length > 1 ? 'Faltan estos secretos' : 'Falta este secreto'} de GitHub: ${no.join(', ')}. Se pone${no.length > 1 ? 'n' : ''} en Settings → Secrets and variables → Actions → New repository secret. Está explicado en app-movil/APP-STORE.md.`;
  if (!ensayo || no.length < 3 || tienda === 'llave') para(t);
  di('Ensayo sin llave: no se ha preguntado nada a Apple.'); await paginas(); sale('1.0');
}
if (!/^[A-Z0-9]{10}$/.test(S.APPLE_KEY_ID)) para('APPLE_KEY_ID no parece un Key ID: son 10 letras y números. Cópialo de App Store Connect con «Copy Key ID».');
if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(S.APPLE_ISSUER_ID)) para('APPLE_ISSUER_ID no parece un Issuer ID: es largo y va con cuatro guiones. Está encima de la lista de llaves, con el botón «Copy».');
// Vale pegada entera, sin las líneas de BEGIN y END, o con los saltos de línea de Windows
const raya = (x) => `-----${x} PRIVATE KEY-----\n`, pem = raya('BEGIN') + (S.APPLE_KEY_P8.replace(/-----[^-]*-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '').match(/.{1,64}/g) || []).join('\n') + '\n' + raya('END');
let llave; try { llave = crypto.createPrivateKey(pem); if (llave.asymmetricKeyDetails.namedCurve !== 'prime256v1') throw 0; } catch { para('APPLE_KEY_P8 no es una llave de Apple. Abre el archivo .p8 con el Bloc de notas, cópialo entero, de la primera raya a la última, y pégalo otra vez.'); }
if (tienda === 'llave') { fs.rmSync(archivo, { force: true }); fs.writeFileSync(archivo, pem, { mode: 0o600 }); process.exit(0); }
await paginas();

const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
// el pase que pide Apple, firmado con la llave: uno para todo y dura diez minutos. No se enseña nunca, pero GitHub aconseja taparlo también, como un secreto más
const pase = (() => { const a = Math.floor(Date.now() / 1000) - 30, t = `${b64({ alg: 'ES256', kid: S.APPLE_KEY_ID, typ: 'JWT' })}.${b64({ iss: S.APPLE_ISSUER_ID, iat: a, exp: a + 600, aud: 'appstoreconnect-v1' })}`; return `${t}.${crypto.sign('sha256', Buffer.from(t), { key: llave, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`; })();
if (env.GITHUB_ACTIONS) console.log('::add-mask::' + pase);
const pide = async (ruta, cuerpo) => {
  const r = await fetch(API + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + pase, 'Content-Type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) }).catch(() => para('No se ha podido hablar con Apple. Prueba otra vez dentro de un rato.')), j = await r.json().catch(() => ({}));
  if (r.ok) return j.data;
  const e = (j.errors || [])[0] || {};
  if (r.status === 401) para('Apple no reconoce la llave. Los tres datos tienen que ser de la misma llave: APPLE_KEY_P8, APPLE_KEY_ID y APPLE_ISSUER_ID. Si no estás seguro, haz una llave nueva y pega los tres otra vez.');
  if (/AGREEMENT/.test(e.code)) para('Hay un contrato de Apple por aceptar. Entra en App Store Connect → Business, y en developer.apple.com/account, y acéptalo.');
  if (r.status === 403) para('A la llave le falta permiso. Tiene que ser de equipo («Team Keys») y con Access: Admin. Haz una nueva así y pega los datos otra vez.');
  if (cuerpo && r.status === 409) para(`Apple no deja usar el identificador ${cuerpo.data.attributes.identifier}: ${e.detail || e.title || e.code}`);
  para(`Apple ha contestado ${r.status}: ${e.detail || e.title || e.code || 'sin explicación'}`);
};
const busca = async (que, campo, id) => (await pide(`/v1/${que}?filter[${campo}]=${id}&limit=200`)).find((x) => x.attributes[campo] === id); // Apple también devuelve los que se parecen

let equipo = (env.APPLE_TEAM_ID || '').trim();
for (const [t, [id, nombre]] of Object.entries(APPS)) { // las dos a la vez: así «New App» ya las enseña en su lista
  let b = await busca('bundleIds', 'identifier', id);
  if (!b && ensayo) { di(`Aviso del ensayo: falta apuntar en Apple el identificador ${id}. Se apunta solo al subir de verdad.`); continue; }
  if (!b) { b = await pide('/v1/bundleIds', { data: { type: 'bundleIds', attributes: { identifier: id, name: nombre, platform: 'IOS' } } }); di(`Apuntado en Apple el identificador ${id}.`); }
  if (t === tienda) equipo = equipo || b.attributes.seedId; // en una cuenta nueva es el Team ID
}
const [id, nombre] = APPS[tienda], app = await busca('apps', 'bundleId', id);
if (!app) { falta(`Falta la ficha de ${nombre}. En App Store Connect: Apps → (+) → New App, y en «Bundle ID» elige ${id}. Después, toca otra vez «Run workflow».`); sale('1.0', equipo); }
const V = (await pide(`/v1/apps/${app.id}/appStoreVersions?filter[platform]=IOS&limit=50`)).map((v) => [v.attributes.versionString, v.attributes.appVersionState || v.attributes.appStoreState]);
const con = (r) => V.find(([, e]) => r.test(e)), abierta = con(/^(PREPARE_FOR_SUBMISSION|(DEVELOPER_|METADATA_)?REJECTED|INVALID_BINARY)$/), espera = con(/^(READY_FOR_REVIEW|WAITING_|IN_REVIEW|ACCEPTED|PENDING_|PROCESSING_)/);
if (!abierta && espera) falta(`Apple tiene en revisión la versión ${espera[0]}. Espera a que conteste, o sácala de la revisión para cambiarla.`);
else if (!abierta && V.length) falta(`La versión ${V[0][0]} ya está en la App Store. Para subir otra: en la ficha, toca (+) al lado de «iOS App», pon un número más alto y toca «Create». Después, toca otra vez «Run workflow».`);
if (!equipo && !ensayo) para('Apple no ha dicho cuál es tu equipo. Pon también el secreto APPLE_TEAM_ID: es el «Team ID» de developer.apple.com/account.');
sale((abierta || espera || V[0] || ['1.0'])[0], equipo);
