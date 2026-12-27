/* La base de datos de la muestra: Postgres de verdad (PGlite) corriendo en esta página, solo en la memoria.
   Viene hecha del montaje, con las tablas, las funciones y los permisos del proyecto y un mes de actividad inventada; aquí se baja, se abre y se pone en hora. */

// ---------- Bajar, contando los bytes que van llegando ----------
export async function baja(url, bytes, alLlegar) {
  for (let intento = 1; ; intento++) {
    let van = 0;
    try {
      const r = await fetch(url, intento > 1 ? { cache: 'reload' } : {}); if (!r.ok) throw new Error(`${url}: ${r.status}`);
      if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); alLlegar(b.length); return b; }
      const todo = new Uint8Array(bytes), lee = r.body.getReader();
      for (;;) {
        const { done, value } = await lee.read(); if (done) break;
        if (van + value.length > bytes) throw new Error(`${url}: ha cambiado de tamaño`);
        todo.set(value, van); van += value.length; alLlegar(value.length);
      }
      if (van !== bytes) throw new Error(`${url}: se ha cortado`);
      return todo;
    } catch (e) {
      alLlegar(-van); if (intento === 4) throw e;                                    // con mala cobertura se prueba otra vez, y la barra vuelve atrás
      await new Promise((sigue) => setTimeout(sigue, 700 * intento));
    }
  }
}

// ---------- Abrir ----------
// El paquete lo hace monta/base.mjs: la lista de archivos de Postgres y su contenido, sin los huecos en blanco. Aquí se rehacen
function desempaqueta(bruto) {
  const n = new DataView(bruto.buffer, bruto.byteOffset, bruto.byteLength), largo = n.getUint32(0, true);
  const archivos = JSON.parse(new TextDecoder().decode(bruto.subarray(4, 4 + largo))).map(([f, t]) => [f, t == null ? null : new Uint8Array(t)]);
  let tabla = 4 + largo; const trozos = n.getUint32(tabla, true); tabla += 4;
  let datos = tabla + trozos * 8, cual = -1, archivo = null, donde = 0;
  const siguiente = () => { do cual++; while (cual < archivos.length && !(archivos[cual][1] && archivos[cual][1].length)); archivo = cual < archivos.length ? archivos[cual][1] : null; donde = 0; };
  siguiente();
  for (let i = 0; i < trozos; i++, tabla += 8) {
    let escrito = n.getUint32(tabla, true), huecos = n.getUint32(tabla + 4, true);
    while (escrito) { const v = Math.min(escrito, archivo.length - donde); archivo.set(bruto.subarray(datos, datos + v), donde); datos += v; donde += v; escrito -= v; if (donde === archivo.length) siguiente(); }
    while (huecos) { const v = Math.min(huecos, archivo.length - donde); donde += v; huecos -= v; if (donde === archivo.length) siguiente(); }
  }
  return archivos;
}

export async function abre(pg, { motor, piezas, datos }) {
  class YaHecha extends pg.MemoryFS {
    async initialSyncFs() {
      const F = this.pg.Module.FS, raiz = '/pglite/data/'; F.mkdirTree(raiz.slice(0, -1), 0o700);
      for (const [f, b] of desempaqueta(datos)) if (b) F.writeFile(raiz + f, b, { canOwn: true }); else F.mkdirTree(raiz + f.slice(0, -1), 0o700);
    }
  }
  const dicho = [], apunta = (t) => { dicho.push(String(t)); if (dicho.length > 30) dicho.shift(); };
  const wasm = await WebAssembly.compile(motor);
  try {
    // initdbWasmModule: la pieza que crea bases nuevas no se usa. Dándole cualquiera, PGlite no la va a buscar
    return await pg.PGlite.create({ pgliteWasmModule: wasm, initdbWasmModule: wasm, fsBundle: new Blob([piezas]), fs: new YaHecha(), onStderr: apunta, onStdout: apunta });
  } catch (e) { throw Object.assign(new Error('La base no abre: ' + e.message), { dicho }); }
}

// ---------- Poner en hora y empezar de cero ----------
// Todas las tablas menos las de Postgres y las de la propia muestra
const TABLAS = `select format('%I.%I', n.nspname, c.relname) tabla, format('muestra.%I', 'antes ' || n.nspname || '.' || c.relname) copia,
  (select string_agg(quote_ident(attname), ', ' order by attnum) from pg_attribute where attrelid = c.oid and attnum > 0 and not attisdropped and attgenerated = '') columnas
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname !~ '^(pg_|information_schema$|muestra$)'`;

export async function preparaDatos(db, hoy) {
  const tablas = (await db.query(TABLAS)).rows;
  await db.exec(tablas.map((t) => `create table ${t.copia} as select * from ${t.tabla}`).join('; '));      // como estaba al abrir: para poder volver
  await db.exec(hoy);
  return async function empiezaDeCero() {
    await db.exec(`begin; set local session_replication_role = replica; truncate ${tablas.map((t) => t.tabla).join(', ')};
      ${tablas.map((t) => `insert into ${t.tabla}(${t.columnas}) overriding system value select ${t.columnas} from ${t.copia}`).join('; ')}; commit`);
    await db.exec(hoy);
  };
}
