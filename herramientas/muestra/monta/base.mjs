// La base de datos de la muestra: se hace aquí, una vez, con las migraciones del proyecto, y el navegador solo tiene que abrirla.
// Así no hace falta que cada móvil cree Postgres desde cero (medido: 6 segundos menos en un móvil normal y la mitad de memoria).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url'; import { spawnSync } from 'node:child_process';

const para = (t) => { throw new Error(t); };
export const lee = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : para('No encuentro ' + f));

// En qué orden van los archivos SQL: el mismo que usa el proyecto para sus pruebas. Se ejecuta su guion (tests/reset_db.sh) con un «psql» de mentira
// que solo apunta qué archivos le piden: así da igual cómo esté escrito, y no se toca ninguna base
const DE_PRUEBA = ['tests/carniceria.sql'];                                     // lo que no es del Club: allí está para comprobar que nadie lo toca
export function ordenSql(proyecto) {
  const guion = 'tests/reset_db.sh', D = fs.mkdtempSync(path.join(os.tmpdir(), 'orden-')), lista = D + '/lista', de = lee(`${proyecto}/${guion}`);
  try {
    if (/\/psql\b|\b(createdb|dropdb|pg_restore|curl|supabase db)\b/.test(de)) para(`${guion} ya no usa solo «psql»: hay que mirar ordenSql() en monta/base.mjs`);
    fs.writeFileSync(D + '/psql', `#!/bin/sh\nwhile [ $# -gt 0 ]; do case "$1" in -f) echo "$2" >> '${lista}'; shift;; --file=*) echo "\${1#--file=}" >> '${lista}';; esac; shift; done\n`, { mode: 0o755 });
    const r = spawnSync('/bin/sh', [guion], { cwd: proyecto, env: { PATH: D, BD: 'ninguna' }, encoding: 'utf8', timeout: 10000 });      // sin más programas a mano que ese
    if (r.status) para(`${guion} no se puede leer: ${(r.stderr || 'sale con error').trim().split('\n')[0]}`);
    const orden = (fs.existsSync(lista) ? lee(lista) : '').split('\n').filter(Boolean).map((x) => path.relative(proyecto, path.resolve(proyecto, x))).filter((x) => !DE_PRUEBA.includes(x));
    if (!orden.includes('tests/shim.sql') || orden.length < 8) para(`No entiendo ${guion}: de ahí saco el orden de las migraciones, y solo he visto ${orden.join(', ') || 'nada'}`);
    // una migración nueva que no esté en ese guion no se puede quedar fuera sin avisar. Las de pg_cron, sí: eso solo existe en Supabase
    for (const f of fs.readdirSync(proyecto + '/supabase/migrations')) {
      const ruta = 'supabase/migrations/' + f;
      if (f.endsWith('.sql') && !orden.includes(ruta) && !/\bcron\./.test(lee(`${proyecto}/${ruta}`))) para(`${ruta} no está en ${guion}: ponla ahí, en su sitio, y vuelve a montar`);
    }
    return orden;
  } finally { fs.rmSync(D, { recursive: true, force: true }); }
}

// PGlite no trae pgcrypto. De ella se usan dos funciones, que se pueden hacer con lo que ya tiene Postgres
const PGCRYPTO = `create function digest(bytea, text) returns bytea language sql immutable as $$ select sha256($1) $$;
create function digest(text, text) returns bytea language sql immutable as $$ select sha256(convert_to($1, 'UTF8')) $$;
create function gen_random_bytes(int) returns bytea language sql volatile as $$ select substring(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex') from 1 for $1) $$;`;
export function sinPgcrypto(sql, de) {
  const x = sql.replace(/create extension if not exists pgcrypto[^;]*;/gi, () => PGCRYPTO), otra = /create extension (?:if not exists )?"?(\w+)/i.exec(x);
  if (otra) para(`${de} pide la extensión «${otra[1]}», que la muestra no tiene`);
  return x;
}

// Ajustes para un móvil: poca memoria y nada de lo que solo sirve en un servidor
const AJUSTES = `shared_buffers = 16MB
max_connections = 5
max_wal_senders = 0
wal_level = minimal
wal_recycle = off
full_page_writes = off
synchronous_commit = off
fsync = off
autovacuum = off
jit = off
timezone = 'UTC'
log_timezone = 'UTC'
datestyle = 'iso, dmy'
lc_messages = 'C.UTF-8'
default_text_search_config = 'pg_catalog.simple'
`;

export async function haceBase({ pglite, proyecto, negocio, propios }) {
  const { PGlite } = await import(pathToFileURL(pglite + '/index.js').href), D = fs.mkdtempSync(path.join(os.tmpdir(), 'muestra-'));
  const abre = () => PGlite.create({ dataDir: D + '/datos', initDbStartParams: ['--allow-group-access', '--encoding', 'UTF8', '--locale=C.UTF-8', '--locale-provider=libc', '--auth=trust', '--wal-segsize=1'], postgresqlconf: AJUSTES });
  try {
    let db = await abre();
    const pasa = async (nombre, sql) => { try { await db.exec(sql); } catch (e) { para(`Falla ${nombre}: ${e.message}${e.where ? '\n' + e.where : ''}`); } };
    const orden = ordenSql(proyecto), info = orden.some((f) => /information_schema/i.test(lee(`${proyecto}/${f}`)));
    for (const f of [...orden, 'tests/demo.sql', ...(negocio === 'supermercado' ? ['supabase/publicar/4_ofertas.sql'] : [])]) await pasa(f, sinPgcrypto(lee(`${proyecto}/${f}`), f));
    await pasa('los ajustes', `set muestra.negocio = '${negocio}'`); await pasa('muestra.sql', lee(propios + '/muestra.sql'));
    // se prueba aquí mismo lo que hará el navegador al abrirla; se deshace para que cada uno lo haga con su hora
    await pasa('hoy.sql', 'begin; ' + lee(propios + '/hoy.sql') + '; rollback;');
    const datos = (await db.query(`select (select count(*)::int from movimientos where tipo = 'compra') compras, (select count(*)::int from clientes) clientes,
      (select count(*)::int from tarjetas where serie = 'kebab' and estado = 'disponible' and movil) movil, (select count(*)::int from tarjetas where serie = 'kebab' and estado = 'disponible' and not movil) plastico,
      (select pedidos = 'kiosco' and not suma_puntos and tarjeta_movil and enlaces->>'tarjeta' is null and not exists (select 1 from comandas) and not exists (select 1 from movimientos) and not exists (select 1 from clientes where puntos <> 0) from negocios where id = 'kebab') kiosco,
      (select coalesce(jsonb_agg(jsonb_build_object('titulo', titulo, 'cantidad', cantidad, 'precio', precio_ahora) order by orden, id), '[]') from app_ofertas() where not cupon) ofertas`)).rows[0];
    // con el kiosco no hay en nuestra base pedidos, ventas ni puntos: si salieran en Gestión, la muestra contaría algo que no va a pasar
    if (negocio === 'kebab' && !(datos.kiosco && datos.movil && datos.plastico)) para('El Kebab de la muestra no está como en la tienda: se pide y se paga en el kiosco, la tarjeta del móvil la da la app, y no hay pedidos, ventas ni puntos. Se pone en fuente/datos/muestra.sql');
    let texto = '';                                                                          // todo lo escrito en las tablas: de ahí saca el montador qué fotos hacen falta
    for (const { t } of (await db.query("select oid::regclass::text t from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace")).rows) texto += (await db.query(`select coalesce(jsonb_agg(x)::text, '') t from ${t} x`)).rows[0].t;
    // fuera lo que Postgres guarda y aquí no sirve: descripciones de sus funciones, estadísticas y el catálogo de norma
    for (const q of ['set allow_system_table_mods = on', ...(info ? [] : ['drop schema information_schema cascade']), 'delete from pg_description', 'delete from pg_shdescription', 'delete from pg_statistic', 'delete from pg_init_privs', 'vacuum full freeze', 'checkpoint']) await pasa(q, q);
    await db.close();
    // se abre y se cierra otra vez: así queda apagada del todo y el navegador no tiene que repasar nada. Y el diario, casi vacío
    db = await abre(); await db.query('select pg_switch_wal()'); await db.close();
    return { datos, texto, archivos: archivosDe(D + '/datos'), orden };
  } finally { fs.rmSync(D, { recursive: true, force: true }); }
}

// De la carpeta de Postgres, lo que hace falta: la base «postgres» y no las dos plantillas, y del diario solo el último trozo
function archivosDe(raiz) {
  const L = [], punto = fs.readFileSync(raiz + '/global/pg_control').readBigUInt64LE(32), MB = 1048576n, hex = (n) => n.toString(16).toUpperCase().padStart(8, '0');
  const ultimo = '00000001' + hex(punto >> 32n) + hex((punto & 0xffffffffn) / MB);           // el trozo del diario donde se apagó la base (trozos de 1 MB)
  if (!fs.existsSync(`${raiz}/pg_wal/${ultimo}`)) para('No está el trozo del diario ' + ultimo + ': ha cambiado la forma de guardar de Postgres');
  const anda = (d) => {
    for (const x of fs.readdirSync(path.join(raiz, d), { withFileTypes: true })) {
      const f = d ? d + '/' + x.name : x.name;
      if (x.isDirectory()) { if (/^base\/(1|4)$/.test(f)) continue; L.push([f + '/', null]); anda(f); continue; }
      if (/^pg_wal\/[0-9A-F]{24}$/.test(f) && x.name !== ultimo) continue;
      if (/postmaster\.(pid|opts)$|_fsm$/.test(f)) continue;                               // el mapa de huecos libres lo rehace Postgres solo
      L.push([f, fs.readFileSync(path.join(raiz, f))]);
    }
  };
  anda(''); return L;
}

// Todo en un archivo: primero la lista (nombre y tamaño) y detrás el contenido, sin los huecos en blanco que Postgres deja en cada página.
// Formato: [largo de la lista][lista en JSON][cuántos trozos][largo de cada trozo y ceros que le siguen, de dos en dos][los trozos]. Números de 32 bits.
// El servidor de los enlaces solo deja pasar unos tipos de archivo (páginas, textos, fotos, letras, .wasm…). Lo demás va escrito en letras (base64) dentro de un .txt, y fuente/muestra/base.js lo deshace.
export const enLetras = (b) => b.toString('base64');

export function empaqueta(archivos, minimo = 24) {
  const lista = Buffer.from(JSON.stringify(archivos.map(([f, b]) => (b ? [f, b.length] : [f])))), todo = Buffer.concat(archivos.filter(([, b]) => b).map(([, b]) => b));
  const pares = [], trozos = []; let desde = 0, i = 0;
  while (i < todo.length) {
    if (todo[i]) { i++; continue; }
    let j = i; while (j < todo.length && !todo[j]) j++;
    if (j - i >= minimo || j === todo.length) { pares.push(i - desde, j - i); trozos.push(todo.subarray(desde, i)); desde = j; }
    i = j;
  }
  if (desde < todo.length) { pares.push(todo.length - desde, 0); trozos.push(todo.subarray(desde)); }
  const relleno = Buffer.alloc((4 - (lista.length % 4)) % 4, 32), n = Buffer.alloc(8), tabla = Buffer.alloc(pares.length * 4);
  n.writeUInt32LE(lista.length + relleno.length, 0); pares.forEach((x, k) => tabla.writeUInt32LE(x, k * 4)); n.writeUInt32LE(pares.length / 2, 4);
  return Buffer.concat([n.subarray(0, 4), lista, relleno, n.subarray(4), tabla, ...trozos]);
}
