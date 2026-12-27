/* El servidor de la muestra. En la calle esto lo hace Supabase; aquí, esta página sobre la base de datos que tiene abierta.
   Es tests/mock_supabase.py (y la función «tpv» de la caja) en JavaScript, con las mismas reglas: cada petición entra en la base
   como «anon», como «authenticated» o como «service_role», y lo que puede ver y tocar lo deciden las políticas de verdad. */

const letra = (v) => "'" + String(v).replace(/\0/g, '').replace(/'/g, "''") + "'";                    // un texto, dentro de una consulta
const dato = (v) => (v == null ? 'null' : letra(typeof v === 'object' ? JSON.stringify(v) : v));
const nombre = (s) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Fallo(400, 'nombre no válido ' + s); return s; };
const OPS = { eq: '=', neq: '<>', like: 'like', ilike: 'ilike', gt: '>', gte: '>=', lt: '<', lte: '<=' };
// con qué número contesta Supabase a cada error de la base (lo que no está aquí, 400)
const ESTADO = { 23503: 409, 23505: 409, 42501: 403, 42883: 404, '42P01': 404, 57014: 500, 40001: 500, '40P01': 500, P0002: 500, P0003: 500 };
const CLAVE = 'clave1234', CODIGO = '123456';

class Fallo extends Error { constructor(estado, m, campo = 'message', code) { super(m); Object.assign(this, { estado, campo, code }); } }

export async function servidor(db, { alEscribir, aviso, guardaFoto }) {
  // lo que hay en la base: qué pide cada función, qué devuelve, y cómo se enlazan las tablas
  const F = new Map(), LAZOS = (await db.query(`select conrelid::regclass::text de, confrelid::regclass::text a, x.attname col, y.attname suya
    from pg_constraint c join pg_attribute x on x.attrelid = conrelid and x.attnum = conkey[1] join pg_attribute y on y.attrelid = confrelid and y.attnum = confkey[1]
    where contype = 'f' and connamespace = 'public'::regnamespace and cardinality(conkey) = 1`)).rows;
  for (const f of (await db.query(`select proname, proretset lista, prorettype = 'void'::regtype nada, coalesce(proargnames, '{}') nombres,
      array(select format_type(t, null) from unnest(proargtypes) with ordinality z(t, o) order by o) tipos from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f'`)).rows) {
    if (!F.has(f.proname)) F.set(f.proname, []);
    F.get(f.proname).push({ ...f, tipos: new Map(f.tipos.map((t, i) => [f.nombres[i], t])) });
  }

  // ---------- Una petición, entera o nada. Devuelve el texto que contesta la base y dice si ha cambiado algo ----------
  async function pasa(quien, sql) {
    const rol = quien === 'servicio' ? 'service_role' : quien ? 'authenticated' : 'anon';
    try {
      const r = await db.exec(`begin; set local role ${rol};
        select set_config('request.jwt.claim.sub', ${letra(quien && quien !== 'servicio' ? quien : '')}, true), set_config('request.jwt.claim.role', '${rol}', true);
        ${sql}; reset role; select pg_current_xact_id_if_assigned() is not null escrito; commit`);
      const fila = r[3].rows[0];
      return { sale: fila ? Object.values(fila)[0] : null, escrito: r.at(-2).rows[0].escrito };
    } catch (e) {
      await db.exec('rollback').catch(() => {});
      throw new Fallo(e.code === '42501' && !quien ? 401 : ESTADO[e.code] || 400, String(e.message).split('\n')[0], 'message', e.code);
    }
  }
  const dueno = async (sql) => Object.values((await db.query(sql)).rows[0] || {})[0];                       // sin permisos de por medio: solo para lo que hace el propio servidor
  const llamada = (fn, args) => {
    const hay = F.get(nombre(fn)) || [], f = hay.find((x) => Object.keys(args).every((k) => x.tipos.has(k)));
    if (!f) throw new Fallo(404, `Could not find the function public.${fn}(${Object.keys(args).join(', ')}) in the schema cache`, 'message', 'PGRST202');
    const vale = (v, t) => (v == null ? 'null' : /^jsonb?$/.test(t) ? letra(JSON.stringify(v)) + '::' + t
      : Array.isArray(v) ? `array[${v.map((x) => dato(x)).join(',')}]::${t}` : dato(v) + '::' + t);
    return { ...f, sql: `${fn}(${Object.entries(args).map(([k, v]) => `${nombre(k)} => ${vale(v, f.tipos.get(k))}`).join(', ')})` };
  };

  // ---------- /rest/v1/rpc/… ----------
  async function rpc(quien, fn, args) {
    const f = llamada(fn, args);
    if (f.nada) { const r = await pasa(quien, `select ${f.sql}`); return { estado: 204, escrito: r.escrito }; }
    const r = await pasa(quien, f.lista ? `select coalesce(jsonb_agg(x), '[]')::text from ${f.sql} x` : `select to_jsonb(${f.sql})::text`);
    return { estado: 200, cuerpo: r.sale ?? 'null', escrito: r.escrito };
  }

  // ---------- /rest/v1/tabla?… ----------
  const parte = (t) => { const L = ['']; let n = 0; for (const c of t) { if (c === '(') n++; if (c === ')') n--; if (c === ',' && !n) L.push(''); else L[L.length - 1] += c; } return L; };   // por comas, sin entrar en los paréntesis
  function condicion(col, texto) {
    const no = texto.startsWith('not.'), [, op, v] = /^(\w+)\.([\s\S]*)$/.exec(no ? texto.slice(4) : texto) || [], c = 'm.' + nombre(col);
    const x = op === 'is' ? `${c} is ${{ null: 'null', true: 'true', false: 'false' }[v] || 'null'}`
      : op === 'in' ? `${c}::text in (${v.replace(/^\(|\)$/g, '').split(',').map((y) => letra(y.replace(/^"|"$/g, ''))).join(',') || 'null'})`
      : op === 'like' || op === 'ilike' ? `${c}::text ${op} ${letra(v.replace(/\*/g, '%'))}`
      : OPS[op] ? `${c} ${OPS[op]} ${letra(v)}` : null;
    if (!x) throw new Fallo(400, 'no entiendo el filtro ' + col + '=' + texto);
    return no ? `not (${x})` : x;
  }
  function trae(tabla, que) {                                                                                // lo que se pide de cada fila; clientes(nombre) trae lo de otra tabla
    const col = [], mas = [];
    for (const x of parte(que || '*')) {
      const m = /^(\w+)\((.*)\)$/.exec(x.trim()); if (!m) { col.push(x.trim() === '*' ? 'm.*' : 'm.' + nombre(x.trim())); continue; }
      const otra = nombre(m[1]), objeto = m[2] === '*' ? 'to_jsonb(e)' : `jsonb_build_object(${m[2].split(',').map((y) => `'${nombre(y.trim())}', e.${y.trim()}`).join(', ')})`;
      const suya = LAZOS.find((l) => l.de === tabla && l.a === otra), mia = LAZOS.find((l) => l.de === otra && l.a === tabla);
      if (suya) mas.push(`(select ${objeto} from ${otra} e where e.${suya.suya} = m.${suya.col}) as ${otra}`);
      else if (mia) mas.push(`(select coalesce(jsonb_agg(${objeto}), '[]') from ${otra} e where e.${mia.col} = m.${mia.suya}) as ${otra}`);
      else throw new Fallo(400, `${tabla} y ${otra} no están enlazadas`);
    }
    return [...col, ...mas].join(', ');
  }
  async function tabla(quien, metodo, t, query, cuerpo) {
    nombre(t); const donde = []; let que = '*', orden = '', tope = '';
    for (const [k, v] of new URLSearchParams(query)) {
      if (k === 'select') que = v; else if (k === 'limit') tope = ` limit ${parseInt(v, 10)}`;
      else if (k === 'order') orden = ' order by ' + v.split(',').map((o) => { const [c, ...r] = o.split('.'); return `m.${nombre(c)} ${r.includes('desc') ? 'desc' : 'asc'}`; }).join(', ');
      else if (k === 'or') donde.push('(' + parte(v.replace(/^\(|\)$/g, '')).map((x) => condicion(x.slice(0, x.indexOf('.')), x.slice(x.indexOf('.') + 1))).join(' or ') + ')');
      else donde.push(condicion(k, v));
    }
    const filtro = donde.length ? ' where ' + donde.join(' and ') : ''; let sql;
    if (metodo === 'GET') sql = `select coalesce(jsonb_agg(z), '[]')::text from (select ${trae(t, que)} from ${t} m${filtro}${orden}${tope}) z`;
    else if (metodo === 'DELETE') sql = `delete from ${t} m${filtro}`;
    else {
      const filas = [].concat(cuerpo), cols = Object.keys(filas[0] || {}).map(nombre); if (!cols.length) throw new Fallo(400, 'no hay nada que guardar');
      const nuevas = `json_populate_recordset(null::${t}, ${letra(JSON.stringify(filas))})`;
      sql = `with m as (${metodo === 'POST' ? `insert into ${t}(${cols}) select ${cols} from ${nuevas} returning *`
        : `update ${t} m set ${cols.map((c) => `${c} = nuevo.${c}`).join(', ')} from ${nuevas} nuevo${filtro} returning m.*`}) select coalesce(jsonb_agg(m), '[]')::text from m`;
    }
    const r = await pasa(quien, sql);
    return metodo === 'DELETE' ? { estado: 204, escrito: r.escrito } : { estado: metodo === 'POST' ? 201 : 200, cuerpo: r.sale, escrito: r.escrito };
  }

  // ---------- /auth/v1/… ----------
  const sesion = (id, email = null) => ({ access_token: 'tok-' + id, refresh_token: 'r-' + id, expires_at: 4102444800, user: { id, email } });
  async function entrada(que, b, query) {
    const de = (email) => dueno(`select id::text from auth.users where email = ${letra(email)}`), alta = (email) => dueno(`insert into auth.users(id, email) values (gen_random_uuid(), ${dato(email)}) returning id::text`);
    if (que === 'otp') { aviso(`En la muestra no se mandan correos. El código es ${CODIGO}.`); return {}; }
    if (que === 'signup') return sesion(await alta(null));
    if (que === 'verify') {
      if (b.token !== CODIGO) throw new Fallo(400, 'Token has expired or is invalid');
      return sesion(await de(b.email) || await alta(b.email), b.email);
    }
    if (que === 'token' && /refresh_token/.test(query)) {
      const u = await dueno(`select jsonb_build_object('id', id, 'email', email) from auth.users where id::text = ${letra(String(b.refresh_token || '').slice(2))}`);
      if (!u) throw new Fallo(400, 'Invalid Refresh Token: Refresh Token Not Found', 'msg'); return sesion(u.id, u.email);
    }
    if (que === 'token') {
      const id = await de(b.email); if (!id || b.password !== CLAVE) throw new Fallo(400, 'Invalid login credentials', 'error_description');
      return sesion(id, b.email);
    }
    if (que === 'logout') return null;
    throw new Fallo(404, 'no existe');
  }

  // ---------- /functions/v1/… ----------
  const jefe = async (quien) => { if (!quien || await dueno(`select rol from staff where user_id = ${letra(quien)} and activo`) !== 'admin') throw new Fallo(403, 'solo administrador', 'error'); };
  async function personal(quien, b) {
    await jefe(quien); const quienEs = String(b.nombre || '').trim(), email = String(b.email || '').trim().toLowerCase();
    if (!quienEs) mal('Escribe su nombre'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) mal('Ese correo no está bien escrito');
    if (String(b.password || '').length < 8) mal('La contraseña tiene que tener 8 letras o números, o más');
    if (await dueno(`select 1 from auth.users where lower(email) = ${letra(email)}`)) mal('Ese correo ya está en uso. Si ya trabajaba aquí, está en la lista de arriba. Si no, usa otro correo');
    const id = await dueno(`with u as (insert into auth.users(id, email) values (gen_random_uuid(), ${letra(email)}) returning id)
      insert into staff(user_id, nombre, rol, negocio) select id, ${letra(quienEs)}, ${letra(b.rol === 'admin' ? 'admin' : 'cajero')}, ${letra(b.negocio === 'kebab' ? 'kebab' : 'supermercado')} from u returning user_id::text`);
    return { ok: true, user_id: id };
  }
  async function avisos(quien, b) {                                                                          // al móvil no llega ninguno: se cuenta a cuántos les llegaría
    if (b.comanda) {
      const puede = await dueno(`select 1 from comandas k join staff s on s.user_id = ${letra(quien)} and s.activo where k.id = ${parseInt(b.comanda, 10)}
        and (s.rol = 'admin' or (s.negocio = k.negocio and (s.permisos is null or 'pedidos' = any(s.permisos))))`);
      if (!puede) throw new Fallo(403, 'sin permiso', 'error');
    } else await jefe(quien);
    let n = 0; try { n = await dueno(b.comanda ? `select count(*)::int from destinatarios_comanda(${parseInt(b.comanda, 10)})` : `select count(*)::int from destinatarios_push(${parseInt(b.mensaje, 10)})`); } catch (e) { console.warn('a quién le llegaría el aviso', e.message); }
    return { enviados: n, total: n };
  }

  // La caja de siempre. Como supabase/functions/tpv: se mira su clave y se llama a las funciones de la caja
  const MOTIVO = { caducado: 'el código ha caducado, que lo pida otra vez en la app', anulado: 'el cliente lo canceló', sin_puntos: 'al cliente no le quedan puntos para este premio', agotado: 'este premio está agotado' };
  const entero = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : 0; }, mal = (t, estado = 400) => { throw new Fallo(estado, t, 'error'); };
  async function tpv(cab, b) {
    const id = String(cab['x-caja-id'] || '').trim().slice(0, 40), caja = (await db.query(`select * from cajas where id = ${letra(id)} and activa and clave_hash = encode(sha256(convert_to(${letra(cab['x-caja-clave'] || '')}, 'UTF8')), 'hex')`)).rows[0];
    if (!caja) mal('Clave de la caja incorrecta', 401);
    const neg = caja.negocio || 'supermercado', codigo = String(b.codigo ?? '').trim(), ticket = String(b.ticket ?? '').trim(); let escrito = false;
    const hace = async (fn, args) => {
      try { const r = await rpc('servicio', fn, args); escrito ||= r.escrito; return r.cuerpo ? JSON.parse(r.cuerpo) : null; } catch (e) {
        if (/sin permiso/.test(e.message)) mal('Sin permiso', 403);
        mal(e.message.charAt(0).toUpperCase() + e.message.slice(1));
      }
    };
    const una = async (sql) => { const r = await pasa('servicio', `select to_jsonb(z)::text from (${sql}) z`); escrito ||= r.escrito; return r.sale ? JSON.parse(r.sale) : null; };
    const ACCIONES = {
      async identificar() { const r = await hace('caja_identificar', { p_codigo: codigo, p_negocio: neg }), m = r?.tipo === 'canje' ? MOTIVO[r.estado] : null; return m ? { ...r, motivo: m, recompensa: `${r.recompensa}. OJO: ${m}` } : r; },
      alta() {
        const tel = String(b.telefono ?? '').replace(/\D/g, ''); if (tel && tel.length !== 9) mal('El teléfono debe tener 9 cifras');
        return hace('caja_alta', { p_codigo: codigo, p_nombre: String(b.nombre ?? ''), p_apellidos: String(b.apellidos ?? ''), p_telefono: tel, p_acepta_datos: b.acepta_datos === true, p_acepta_ofertas: b.acepta_ofertas === true, p_negocio: neg });
      },
      async compra() {
        if (!ticket) mal('Falta el número de ticket');
        const r = await hace('caja_compra', { p_codigo: codigo, p_importe_cent: Math.max(0, entero(b.importe_cent)), p_ticket: id + ':' + ticket, p_usar_puntos: Math.max(0, entero(b.usar_puntos)), p_negocio: neg, p_extra_cent: Math.max(0, entero(b.extra_cent)) });
        if (b.detalle) try { await hace('caja_ticket', { p_ticket: id + ':' + ticket, p_detalle: b.detalle, p_negocio: neg }); } catch (e) { console.warn('detalle del ticket', e.message); }   // si viene mal, la compra ya está apuntada
        return r;
      },
      ticket: () => hace('caja_ticket', { p_ticket: id + ':' + ticket, p_detalle: b.detalle ?? {}, p_negocio: neg }),
      socios: () => hace('caja_socios', { p_desde: b.desde ? String(b.desde).slice(0, 80) : null, p_negocio: neg }),
      codigo_app: () => hace('caja_codigo_app', { p_codigo: codigo, p_negocio: neg }),
      ofertas: () => hace('caja_ofertas', { p_ofertas: b.ofertas ?? null, p_negocio: neg }),
      async oferta_foto() {
        const huella = String(b.hash ?? ''), m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.foto ?? '')); if (!/^[a-z0-9]{6,64}$/.test(huella) || !m) mal('Esa foto no vale');
        const url = await sube(`caja/${huella}${b.llena ? '-ll' : ''}.${m[1].replace('jpeg', 'jpg')}`, new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: 'image/' + m[1] }));
        return hace('caja_oferta_foto', { p_ref: String(b.ref ?? ''), p_hash: huella, p_url: url, p_negocio: neg });
      },
      copia() { if (!caja.puede_reglas) mal('Esta caja no puede llevarse la copia', 403); return hace('caja_copia', { p_negocio: neg }); },
      devolucion() {
        const ref = String(b.referencia ?? '').trim(); if (!ticket || !ref) mal('Falta el ticket o la referencia de la devolución');
        return hace('caja_devolucion', { p_ticket: id + ':' + ticket, p_importe_cent: b.importe_cent == null ? null : Math.max(0, entero(b.importe_cent)), p_referencia: id + ':' + ref, p_negocio: neg });
      },
      entregar: () => hace('caja_entregar_canje', { p_codigo: codigo, p_negocio: neg }),
      premios: () => una(`select coalesce(jsonb_agg(jsonb_build_object('nombre', nombre, 'puntos', puntos) order by puntos), '[]') premios from recompensas where activa and negocio = ${letra(neg)} and (desde is null or desde <= hoy()) and (hasta is null or hasta >= hoy())`),
      reglas: () => una(`select to_jsonb(r) reglas, ${!!caja.puede_reglas} puede_reglas from reglas r where negocio = ${letra(neg)}`),
      reglas_guardar: () => mal('Esta caja no puede cambiar las reglas', 403),                               // como la caja 1 de verdad en la muestra: las reglas se cambian en Gestión
    };
    if (!Object.hasOwn(ACCIONES, b.accion)) mal('Acción desconocida');
    return { sale: await ACCIONES[b.accion](), escrito };
  }

  // ---------- Fotos: se quedan en esta página. La dirección lleva detrás su nombre, que es en lo que se fija la app ----------
  async function sube(ruta, archivo) {
    await db.query("insert into storage.objects(bucket_id, name) values ('fotos', $1)", [ruta]);
    return `${guardaFoto(archivo)}#/storage/v1/object/public/fotos/${ruta}`;
  }

  const quienEs = (cab) => { const t = String((cab || {}).authorization || '').replace('Bearer ', ''); return t === 'servicio' ? null : t.startsWith('tok-') ? t.slice(4) : null; };   // «servicio» no se admite desde fuera
  const json = (estado, d) => ({ estado, cuerpo: d === null ? 'null' : JSON.stringify(d) });
  return {
    dueno,
    async pide(p, marco) {
      const [ruta, query = ''] = p.url.split(/\?(.*)/s), quien = quienEs(p.cabeceras), fin = ruta.split('/').pop();
      try {
        const b = typeof p.cuerpo === 'string' && p.cuerpo ? JSON.parse(p.cuerpo) : {}; let r;
        if (ruta.startsWith('/auth/v1/')) { const d = await entrada(fin, b, query); r = d ? json(200, d) : { estado: 204 }; }
        else if (ruta.startsWith('/rest/v1/rpc/')) r = await rpc(quien, fin, b);
        else if (ruta.startsWith('/rest/v1/')) r = await tabla(quien, p.metodo, fin, query, b);
        else if (ruta === '/functions/v1/personal') r = { ...json(200, await personal(quien, b)), escrito: true };
        else if (ruta === '/functions/v1/enviar-push') r = json(200, await avisos(quien, b));
        else if (ruta === '/functions/v1/tpv') { const d = await tpv(p.cabeceras || {}, b); r = { ...json(200, d.sale), escrito: d.escrito }; }
        else throw new Fallo(404, 'no existe');
        if (r.escrito && !p.callado && fin !== 'app_oferta_evento') alEscribir({ marco, que: fin, metodo: p.metodo, query });   // «callado»: una pantalla poniéndose al día
        return { estado: r.estado, cuerpo: r.cuerpo };
      } catch (e) {
        if (!(e instanceof Fallo)) console.error('el servidor de la muestra', p.url, e);
        return json(e.estado || 500, { ...(e.estado && e.code && { code: e.code }), [e.campo || 'message']: e.message });
      }
    },
    async foto(p) { try { return { url: await sube(p.nombre, p.archivo) }; } catch (e) { return { mal: e.message }; } },
  };
}
