"""Pruebas de seguridad. Primero recorre solas TODAS las tablas y funciones de la base (también las nuevas) y mira qué puede hacer cada uno: quien no tiene cuenta,
un cliente, otro cliente, los cajeros de cada tienda, uno sin permisos, uno que ya no trabaja y el encargado. Después, ataques de verdad y las copias.
Una tabla o una función que no esté apuntada aquí abajo sale como FALLO: hay que decidir quién la usa. Uso: sh tests/reset_db.sh && python3 tests/test_seguridad.py"""
import psycopg2, uuid, sys, json, re, threading, os, glob, time
DSN = "host=/tmp port=5499 user=postgres dbname=" + os.environ.get("BD", "club")
ok = fails = 0
def conn(uid=None, role='authenticated'):
    c = psycopg2.connect(DSN); cur = c.cursor(); cur.execute(f"set role {role}")
    cur.execute("select set_config('request.jwt.claim.sub', %s, false), set_config('request.jwt.claim.role', %s, false)", (str(uid or ''), role)); c.commit(); return c
def q(c, sql, *a):
    cur = c.cursor()
    try: cur.execute(sql, a); r = cur.fetchone() if cur.description else None; c.commit(); return r[0] if r else None
    except psycopg2.Error: c.rollback(); raise
def err(c, sql, *a):
    try: q(c, sql, *a); return ''
    except psycopg2.Error as e: return str(e).split('\n')[0]
def check(n, b, extra=''):
    global ok, fails
    if b: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)
pg = psycopg2.connect(DSN); pg.autocommit = True
def su(sql, *a):
    cur = pg.cursor(); cur.execute(sql, a); r = cur.fetchone() if cur.description else None; return r[0] if r else None
def filas(sql, *a): cur = pg.cursor(); cur.execute(sql, a); return cur.fetchall()
def usuario(correo=None): u = uuid.uuid4(); su("insert into auth.users(id, email) values (%s,%s)", str(u), correo); return u
def cliente(nombre, tel, club='kebab'):
    c = conn(usuario()); r = q(c, "select app_alta(%s,%s,true,true,null,%s)", nombre, tel, club); assert 'error' not in r, r; return c, r
def trabaja(nombre, rol, neg, activo=True, permisos=None):
    u = usuario(nombre.lower() + '@x.es'); su("insert into staff(user_id,nombre,rol,negocio,activo,permisos) values (%s,%s,%s,%s,%s,%s)", str(u), nombre, rol, neg, activo, permisos); return conn(u)
def pide(c, lineas, total=None, clave=None, **k):
    return q(c, "select app_comanda('kebab',%s,%s,%s,%s,%s,%s,%s)", json.dumps(lineas), str(clave or uuid.uuid4()), total, k.get('nota'), k.get('para'), k.get('cupon'), k.get('premio'))
def cupon(t, **k): return su("insert into ofertas(negocio,titulo,cupon,desde,hasta,dto_tipo,dto_valor,dto_minimo,segmento,cliente_id,activa) values (%s,%s,true,hoy()-9,hoy()+%s,'importe',%s,%s,%s,%s,%s) returning id",
    k.get('negocio', 'kebab'), t, k.get('dias', 5), k.get('valor', 100), k.get('minimo', 0), k.get('segmento', 'todos'), k.get('cliente'), k.get('activa', True))
def premio(t, puntos, **k): return su("insert into recompensas(negocio,nombre,puntos,stock,producto,activa,hasta) values (%s,%s,%s,%s,'lata',%s,hoy()+%s) returning id", k.get('negocio', 'kebab'), t, puntos, k.get('stock', 5), k.get('activa', True), k.get('dias', 5))
caj = lambda c, i, a: q(c, "select caja_comanda(%s,%s)", i, a)
def cancela(c): [q(c, "select app_comanda_cancela(%s)", x['id']) for x in q(c, "select app_comandas()") if x['estado'] == 'recibido']
def a_la_vez(*fs):   # todos a la vez, cada uno con su conexión: lo que contesta cada uno, o el error
    r = [None] * len(fs); pt = threading.Barrier(len(fs))
    def corre(i, f):
        pt.wait()
        try: r[i] = f()
        except psycopg2.Error as e: r[i] = {'error': str(e).split('\n')[0]}
    hs = [threading.Thread(target=corre, args=x) for x in enumerate(fs)]; [h.start() for h in hs]; [h.join() for h in hs]; return r
def a_medias(c, sql, args, *luego):   # c lo deja a medias, llega otro (o varios) y entonces termina: lo que contesta cada uno de los que llegan
    cur = c.cursor(); cur.execute(sql, args); r = []; h = threading.Thread(target=lambda: r.extend(a_la_vez(*luego))); h.start(); time.sleep(.4); c.commit(); h.join(); return r
KP = {'ref': 'kebab-pollo', 'n': 1, 'op': {'pan': ['pita']}}; KT = {'ref': 'kebab-ternera', 'n': 2, 'op': {'pan': ['rollo'], 'bebida': ['fanta']}}; LA = {'ref': 'lata', 'n': 1, 'op': {'bebida': ['nestea']}}

# ---------- la gente, y al menos una cosa en cada tabla ----------
su("update negocios set suma_puntos=true, pedidos='llegar' where id='kebab'"); su("insert into negocios(id,nombre,estado) values ('secreto','Sin abrir','oculto')")
nadie = conn(None, 'anon'); caja = conn(None, 'service_role'); jefe = trabaja('Jefe', 'admin', None); oscar = trabaja('Oscar', 'cajero', 'kebab'); sara = trabaja('Sara', 'cajero', 'supermercado')
toni = trabaja('Toni', 'cajero', 'kebab', permisos=[]); viejo = trabaja('Viejo', 'admin', None, activo=False)
ana, ya = cliente('Ana', '600000001'); luis, yl = cliente('Luis', '600000002'); sofia, ys = cliente('Sofía', '600000003', 'supermercado'); raro = conn(usuario())
A, L = ya['id'], yl['id']; TA, TL, TS = ya['tarjeta'], yl['tarjeta'], ys['tarjeta']
puntos = lambda c: q(c, "select app_yo()")['puntos']
q(caja, "select caja_compra(%s,6000,'t1',0,'kebab')", TA); q(caja, "select caja_compra(%s,3000,'t2',0,'kebab')", TL); q(caja, "select caja_compra(%s,5000,'t3')", TS)
q(caja, "select caja_ticket('t1',%s,'kebab')", json.dumps({'total': 6000, 'l': [{'n': 'Kebab de pollo', 'q': 12, 'p': 500, 'i': 6000}]}))
MA = su("select id from movimientos where ticket='t1'"); lata = premio('Lata gratis', 10); oculto = premio('Premio viejo', 10, activa=False); CA = q(ana, "select app_canjear(%s)", lata)['codigo']
solo_ana = cupon('Solo para Ana', segmento='cliente', cliente=A); clave_ana = uuid.uuid4(); PA = pide(ana, [KP, KT], 1700, clave_ana, nota='sin prisa'); pide(luis, [KP])
PUSH = 'https://fcm.googleapis.com/fcm/send/'; q(ana, "select app_push_guardar(%s,'clave','sello')", PUSH + 'ana'); q(oscar, "select caja_codigo_app(%s,'kebab')", TA); q(raro, "select app_vincular('600000001','0000','kebab')")
su("insert into mensajes(titulo,texto,segmento,negocio,cliente_id) values ('Tus puntos','Solo para Ana','todos','kebab',%s)", A); su("insert into cajas(id,negocio,clave_hash) values ('caja-1','kebab','x')")
q(oscar, "select caja_agotado('kebab','kebda')"); su("select copias.hacer('prueba')")
GENTE = {'sin cuenta': nadie, 'clienta': ana, 'otro cliente': luis, 'clienta del súper': sofia, 'móvil sin cliente': raro, 'cajero': oscar, 'cajera del súper': sara, 'cajero sin permisos': toni, 'ya no trabaja': viejo, 'encargado': jefe}
CLUB = "relnamespace = 'public'::regnamespace and relname !~ '^(pedidos|web_)'"; FUNC = "p.pronamespace = 'public'::regnamespace and p.proname !~ '^(web_|admin_pedido|tg_pedidos)' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')"

print('Las tablas, una a una')
# lo público (y qué parte), lo de cada uno (por qué columna), lo que solo ve el encargado y lo que no se ve desde ningún móvil
PUBLICO = {'negocios': "estado <> 'oculto'", 'recompensas': 'activa', 'reglas': 'true'}; SUYO = {'clientes': 'id', 'tarjetas': 'cliente_id', 'movimientos': 'cliente_id', 'canjes': 'cliente_id', 'comandas': 'cliente_id', 'staff': 'user_id'}
JEFE = {'ofertas', 'mensajes', 'auditoria', 'cat_secciones', 'cat_grupos', 'cat_productos', 'cat_precios', 'cat_agotados'}; NADIE = {'cajas', 'accesos', 'intentos_vincular', 'push_subs', 'codigos_app', 'tickets', 'cat_versiones'}
ESCRIBE = {'negocios', 'reglas', 'recompensas', 'ofertas', 'mensajes', 'staff', 'cat_secciones', 'cat_grupos', 'cat_productos'}; FICHA = {'nombre', 'apellidos', 'telefono', 'tipo', 'acepta_ofertas', 'baja', 'cumple'}
tablas = [x[0] for x in filas(f"select relname from pg_class where relkind in ('r','p','v','m','f') and {CLUB} order by 1")]; sabidas = set(PUBLICO) | set(SUYO) | JEFE | NADIE
check('cada tabla está apuntada aquí con quién la ve', set(tablas) == sabidas, set(tablas) ^ sabidas); check('todas tienen puesta la protección por filas', not filas(f"select relname from pg_class where relkind in ('r','p') and not relrowsecurity and {CLUB}"))
check('todas tienen algo dentro (si no, esto no probaría nada)', all(su(f'select count(*) from "{t}"') for t in tablas), [t for t in tablas if not su(f'select count(*) from "{t}"')])
def intenta(c, sql, *a):   # qué pasaría si lo hace, sin que se quede hecho: None (no le deja), cuántas filas toca, o 'sí' (le deja, aunque luego falle por otra cosa)
    cur = c.cursor()
    try: cur.execute(sql, a); r = cur.fetchone()[0] if cur.description else cur.rowcount; c.rollback(); return r
    except psycopg2.Error as e: c.rollback(); return None if e.pgcode == '42501' else 'sí'
lee, mete, cambia, borra = [], [], [], []
for t in tablas:
    cols = [x[0] for x in filas("select attname from pg_attribute where attrelid = %s::regclass and attnum > 0 and not attisdropped and attidentity = '' and attgenerated = ''", t)]; cs = ','.join(f'"{x}"' for x in cols)
    una = json.dumps(su(f'select to_jsonb(z) from "{t}" z limit 1')); total = su(f'select count(*) from "{t}"')
    for quien, c in GENTE.items():
        yo = q(c, "select mi_cliente()"); u = q(c, "select current_setting('request.jwt.claim.sub')") or None; tienda = quien.startswith('cajer') or quien == 'encargado'
        debe = (None if t in NADIE or (quien == 'sin cuenta' and t not in PUBLICO) else total if quien == 'encargado' or (tienda and t in PUBLICO) else su(f'select count(*) from "{t}" where {PUBLICO[t]}') if t in PUBLICO
                else su(f'select count(*) from "{t}" where "{SUYO[t]}" = %s', str(u if t == 'staff' else yo) if (u if t == 'staff' else yo) else None) if t in SUYO else 0)
        r = intenta(c, f'select count(*) from "{t}"')
        if r != debe: lee.append((t, quien, r, debe))
        puede = quien == 'encargado' and t in ESCRIBE
        if (intenta(c, f'insert into "{t}" ({cs}) select {cs} from jsonb_populate_record(null::"{t}", %s)', una) is not None) != puede: mete.append((t, quien))
        tocadas = {x for x in cols if intenta(c, f'update "{t}" set "{x}" = "{x}"')}
        if tocadas != (set(cols) if puede else FICHA if quien == 'encargado' and t == 'clientes' else set()): cambia.append((t, quien, tocadas))
        if bool(intenta(c, f'delete from "{t}"')) != puede: borra.append((t, quien))
check(f'{len(tablas)} tablas por {len(GENTE)} personas: cada una lee solo lo que le toca', not lee, lee); check('meter filas: solo el encargado, y solo en lo suyo', not mete, mete)
check('cambiar: solo el encargado, y de un cliente solo su ficha, nunca sus puntos', not cambia, cambia); check('borrar: igual', not borra, borra)
check('nadie puede vaciar una tabla de golpe', not filas(f"select relname, r from pg_class, unnest(array['anon','authenticated']) r where relkind = 'r' and {CLUB} and has_table_privilege(r, oid, 'truncate,references,trigger')"))
check('a las copias no llega nadie', not filas("select r from unnest(array['anon','authenticated','service_role']) r where has_schema_privilege(r, 'copias', 'usage,create')") and not filas("select r from unnest(array['anon','authenticated']) r where has_schema_privilege(r, 'public', 'create')"))

print('Las funciones, una a una')
ABIERTAS = {'app_catalogo', 'app_ofertas', 'es_staff', 'mi_cliente'}   # también sin cuenta
APP = {'app_yo', 'app_canjear', 'app_preferencias', 'app_oferta_evento', 'app_mensajes', 'app_push_guardar', 'app_push_borrar', 'app_push_activo', 'app_vincular', 'app_alta', 'app_pulso', 'app_anular', 'app_activar', 'app_datos', 'app_borrar_cuenta',
       'app_ticket', 'app_comanda', 'app_comandas', 'app_comanda_ver', 'app_comanda_cancela', 'app_comanda_aqui', 'app_habituales'}
CAJERO = {'caja_identificar', 'caja_buscar', 'caja_alta', 'caja_compra', 'caja_entregar_canje', 'caja_devolucion', 'caja_ultimas', 'caja_codigo_app', 'caja_comandas', 'caja_comanda_ver', 'caja_comanda', 'caja_agotado', 'caja_comandas_pausa'}
ADMIN = {'admin_ajuste', 'admin_tarjeta', 'admin_importar_tarjetas', 'admin_resumen', 'admin_lista_ofertas', 'admin_baja_cliente', 'admin_historial', 'admin_buscar', 'admin_hoy', 'admin_ficha', 'admin_copias', 'admin_copia_ahora', 'admin_recuperar',
         'admin_meter_copia', 'admin_ventas', 'admin_comandas', 'caducar_puntos', 'tarea_diaria', 'limpia_tickets'}
fs = filas(f"select p.oid::regprocedure::text, p.proname, has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('service_role', p.oid, 'execute') from pg_proc p where {FUNC}")
check('sin cuenta solo se puede ver la carta y las ofertas', {f[1] for f in fs if f[2]} == ABIERTAS, {f[1] for f in fs if f[2]} ^ ABIERTAS); con = {f[1] for f in fs if f[3]}
check('con sesión, solo las funciones apuntadas aquí; las de dentro, nadie', con == ABIERTAS | APP | CAJERO | ADMIN, con ^ (ABIERTAS | APP | CAJERO | ADMIN)); check('el servidor (la caja y los avisos) puede con todas', all(f[4] for f in fs))
sueltas = filas("select p.oid::regprocedure::text from pg_proc p where p.pronamespace in ('public'::regnamespace, 'copias'::regnamespace) and p.prosecdef and not coalesce(array_to_string(p.proconfig, ' '), '') ~ 'search_path=(public|copias)' and p.proname !~ '^(web_|admin_pedido)'")
check('las que mandan más que quien las llama tienen fijo dónde buscan', not sueltas, sueltas); check('no hay dos con el mismo nombre (el móvil no sabría cuál)', len({f[1] for f in fs}) == len(fs))
# cada función de la tienda, contra lo de Ana y con datos de verdad: solo le deja a quien le toca. Todo se deshace
DATO = {'p_negocio': 'kebab', 'p_codigo': TA, 'p_id': PA['id'], 'p_cliente': A, 'p_ticket': 't1', 'p_accion': 'cobrar', 'p_que': 'ternera', 'p_hasta': 'hoy', 'p_referencia': 'd1', 'p_importe_cent': 1000, 'p_puntos': 5, 'p_motivo': 'x', 'p_nombre': 'X', 'p_telefono': '600000055',
        'p_acepta_datos': True, 'p_texto': '', 'p_dias': 7, 'p_pausa': True, 'p_serie': 'kebab', 'p_codigos': ['9630000000017'], 'p_todo': False, 'p_extra_cent': 0, 'p_usar_puntos': 0}
SUYOS = {'caja_buscar': {'p_texto': 'ana'}, 'caja_entregar_canje': {'p_codigo': CA}, 'caja_comanda_ver': {'p_codigo': PA['codigo']}, 'caja_compra': {'p_ticket': 't9'}, 'admin_tarjeta': {'p_accion': 'bloquear'}, 'caja_alta': {'p_codigo': None}, 'admin_recuperar': {'p_id': su("select max(id) from copias.copia")}, 'admin_meter_copia': {'p_copia': '{}'}}
NO = re.compile('sin permiso|solo administrador|permission denied'); mal = []
for firma, n, *_ in fs:
    if n not in CAJERO | ADMIN: continue
    args = [(a, t) for a, t in filas("select unnest(proargnames[1:pronargs]), unnest(proargtypes::regtype[])::text from pg_proc where oid = %s::regprocedure", firma)]
    vals = [{**DATO, **SUYOS.get(n, {})}.get(a) for a, _ in args]; sql = f"select to_jsonb(z) from {n}({','.join('%s::' + t for _, t in args)}) z"
    for quien, c in GENTE.items():
        cur = c.cursor()
        try: cur.execute(sql, vals); r = cur.fetchone(); r = r and r[0]; e = ''
        except psycopg2.Error as x: r, e = None, str(x).split('\n')[0]
        c.rollback(); dentro = not NO.search(e) and (bool(e) or r not in (None, [], {}))
        if dentro != (quien == 'encargado' or (quien == 'cajero' and n in CAJERO)): mal.append((n, quien, e or str(r)[:80]))
check(f'{len(CAJERO | ADMIN)} funciones de la tienda por {len(GENTE)} personas: solo le dejan a quien le toca', not mal, mal)

print('Lo de otro')
suyo = lambda c: su(f"""select md5(concat((select string_agg(z::text,'|' order by z.id) from comandas z where z.cliente_id='{c}'), (select string_agg(z::text,'|' order by z.codigo) from canjes z where z.cliente_id='{c}'), (select (to_jsonb(z)-'cambio')::text from clientes z where z.id='{c}'),
  (select string_agg(z::text,'|' order by z.id) from movimientos z where z.cliente_id='{c}'), (select string_agg(z::text,'|' order by z.endpoint) from push_subs z where z.cliente_id='{c}'), (select string_agg(z::text,'|' order by z.codigo) from tarjetas z where z.cliente_id='{c}')))""")
lista = lambda c, f: json.dumps(q(c, f"select coalesce(jsonb_agg(z),'[]') from {f}() z"), ensure_ascii=False); antes = suyo(A)
ROBOS = {'ver su pedido': lambda c: q(c, "select app_comanda_ver(%s)", PA['id']) is None, 'cancelarlo': lambda c: 'no está' in err(c, "select app_comanda_cancela(%s)", PA['id']), 'decir que ha llegado': lambda c: 'no está' in err(c, "select app_comanda_aqui(%s)", PA['id']),
  'mandar otro con su clave': lambda c: 'no válido' in err(c, "select app_comanda('kebab',%s,%s)", json.dumps([KP]), str(clave_ana)) or pide(c, [KP], clave=clave_ana).get('por') == 'cuenta', 'ver su ticket': lambda c: q(c, "select app_ticket(%s)", MA) == {}, 'anular su premio': lambda c: q(c, "select app_anular(%s)", CA) is None,
  'activar su cupón': lambda c: err(c, "select app_activar(%s)", solo_ana), 'ver su cupón': lambda c: 'Solo para Ana' not in lista(c, 'app_ofertas'), 'leer sus avisos': lambda c: 'Solo para Ana' not in lista(c, 'app_mensajes'), 'quitarle los avisos': lambda c: q(c, "select app_push_borrar(%s)", PUSH + 'ana') is None,
  'abrir otra cuenta con su teléfono': lambda c: 'error' in q(c, "select app_alta('Otra','600 00 00 01',true,false,null,'kebab')"), 'quedarse con su tarjeta': lambda c: 'error' in q(c, "select app_alta('Otra','600000088',true,false,null,'kebab',%s)", TA)}
mal = [(n, quien) for n, f in ROBOS.items() for quien, c in (('otro cliente', luis), ('clienta del súper', sofia), ('móvil sin cliente', raro)) if not f(c)]
check(f'{len(ROBOS)} maneras de llegar a lo de otra persona, y ninguna vale', not mal, mal); check('después de todas, lo suyo sigue igual', suyo(A) == antes)
check('probando los números uno a uno, cada uno solo encuentra lo suyo', [i for i in range(1, 60) if q(luis, "select app_comanda_ver(%s)", i)] == [x['id'] for x in q(luis, "select app_comandas()")] and not [i for i in range(1, 60) if q(luis, "select app_ticket(%s)", i)])

print('Precios, cantidades y opciones')
su("update cat_productos set activo=false where ref='harira'"); su("update cat_productos set precio_cent=null where ref='bisara'"); su("update cat_secciones set activa=false where negocio='kebab' and ref='bebidas'"); n0 = su("select count(*) from comandas"); p0 = puntos(luis)
MALAS = [{**KP, 'n': n} for n in (0, -5, 21, 99999999999, 1.5, '1e9', None, True, [1], {'x': 1}, '1; drop table comandas')] + [{'n': 1}, 1, None, 'x', [], [KP], {'ref': 'harira', 'n': 1}, {'ref': 'bisara', 'n': 1}, LA, {'ref': su("select ref from cat_productos where negocio='supermercado' limit 1"), 'n': 1}] + [{**KP, 'ref': r} for r in ('no-existe', None, ['kebab-pollo'], "kebab-pollo'--")] + [
  {**KP, 'op': o} for o in (None, 'pan', {'pan': 'pita'}, {'pan': {'0': 'pita'}}, {'pan': ['oro']}, {'pan': [None]}, {'pan': ['pita', 'rollo']}, {'pan': ['pita'], 'bebida': ['fanta']}, {'pan': ['pita'], 'sin': ['cebolla', 'cebolla']}, {'pan': ['pita'], 'extras': ['queso'] * 25}, {'pan': ['pita'], '<b>': ['x']})]
rs = [pide(luis, [x]) for x in MALAS]; check(f'{len(MALAS)} líneas trampeadas: ninguna entra, y se dice por qué', all(r.get('por') == 'linea' for r in rs), [(x, r) for x, r in zip(MALAS, rs) if r.get('por') != 'linea'])
check('un pedido que no es una lista, vacío, larguísimo o enorme, tampoco', all(q(luis, "select app_comanda('kebab',%s,%s)", x, str(uuid.uuid4())).get('por') in ('vacio', 'linea') for x in ('{}', 'null', '"x"', '1', '[]', json.dumps([KP] * 31), json.dumps([{**KP, 'x': 'a' * 40000}]))))
check('el total que manda el móvil no vale si no es el de verdad', all(pide(luis, [{**KP, 'p': 1, 'i': 1, 's': -499, 'descuento': 499}], t).get('por') == 'precio' for t in (0, 1, -500, 499, 501, 2147483647)))
check('ni la tienda de otro', all('error' in q(luis, "select app_comanda(%s,%s,%s)", x, json.dumps([KP]), str(uuid.uuid4())) for x in ('supermercado', 'secreto', 'no', None))); check('sin clave no se pide', 'falta la clave' in err(luis, "select app_comanda('kebab',%s,null)", json.dumps([KP])))
su("update negocios set pedidos='antes', horas=%s where id='kebab'", json.dumps({str(d): ['00:00-23:59'] for d in range(1, 8)})); check('para ayer o para dentro de un mes, no', all(pide(luis, [KP], para=x).get('por') in ('hora', 'cerrado') for x in ('2020-01-01T12:00:00Z', '2099-01-01T12:00:00Z', '-infinity', 'infinity')))
su("update negocios set pedidos='llegar', horas=null where id='kebab'"); check('de todo eso no ha quedado ningún pedido, ni se ha movido un punto', su("select count(*) from comandas") == n0 and puntos(luis) == p0); su("update cat_secciones set activa=true"); su("update cat_productos set activo=true, precio_cent=coalesce(precio_cent,300)")

print('Cupones y premios')
otros = {'de otra persona': solo_ana, 'caducado': cupon('Caducado', dias=-1), 'sin publicar': cupon('Sin publicar', activa=False), 'del súper': cupon('Del súper', negocio='supermercado'), 'con mínimo': cupon('Con mínimo', minimo=5000), 'que no existe': 999999}
futuro = cupon('Futuro'); su("update ofertas set desde=hoy()+1 where id=%s", futuro); otros['que no ha empezado'] = futuro; soloenseña = cupon('Se enseña en caja'); su("update ofertas set dto_tipo=null, dto_valor=null where id=%s", soloenseña); otros['de los que se enseñan en caja'] = soloenseña
mal = [n for n, x in otros.items() if pide(luis, [KP], cupon=x).get('por') != 'cupon']; check(f'cupones que no son para él: {", ".join(otros)}', not mal, mal)
otros = {'sin puntos bastantes': premio('Caro', 1000), 'escondido': oculto, 'agotado': premio('Agotado', 10, stock=0), 'caducado': premio('Caducado', 10, dias=-1), 'del súper': premio('Del súper', 10, negocio='supermercado'), 'que no existe': 999999}
mal = [n for n, x in otros.items() if pide(luis, [LA], premio=x).get('por') != 'cupon']; check(f'premios que no le tocan: {", ".join(otros)}', not mal, mal); check('y de ninguno ha quedado un código ni un pedido', su("select count(*) from canjes where cliente_id=%s", L) == 0 and su("select count(*) from comandas") == n0)
gordo = cupon('100 € menos', valor=10000); d = pide(luis, [KP], cupon=gordo); check('un cupón más grande que el pedido lo deja en 0, nunca en negativo', d.get('total') == 0 and d['descuento'] == 500, d); caj(oscar, d['id'], 'cobrar'); caj(oscar, d['id'], 'entregar')
check('usado, ya no vale ni en otro pedido ni en el mostrador', pide(luis, [KP], cupon=gordo).get('por') == 'cupon' and q(oscar, "select caja_entregar_canje(%s,'kebab')", su("select canje from comandas where id=%s", d['id']))['ok'] is False and puntos(luis) == p0); cancela(luis)

print('Dos a la vez')
otra = lambda c: conn(q(c, "select current_setting('request.jwt.claim.sub')"))   # la misma persona con otro móvil
tel = iter(range(620000000, 620000999)); nueva = lambda: cliente('Prueba', str(next(tel)))
oscar2, luis2 = otra(oscar), otra(luis); cl = uuid.uuid4(); rs = a_la_vez(*[lambda c=otra(luis): pide(c, [KT], clave=cl) for _ in range(6)]); check('el móvil manda seis veces el mismo pedido: sale uno', len({r.get('id') for r in rs}) == 1 and su("select count(*) from comandas where clave=%s", str(cl)) == 1, rs); cancela(luis)
mal = []
for i in range(6):
    x = cupon(f'Carrera {i}'); rs = a_la_vez(lambda: pide(luis, [KT], cupon=x), lambda: pide(luis2, [KT], cupon=x))
    if sorted('error' in r for r in rs) != [False, True] or su("select count(*) from comandas where cliente_id=%s and estado='recibido' and descuento_cent>0", L) != 1: mal.append(rs)
    cancela(luis)
check('el mismo cupón en dos pedidos a la vez: solo uno lo lleva', not mal, mal); rs = a_la_vez(*[lambda c=otra(luis): pide(c, [KP]) for _ in range(5)]); check('cinco pedidos de golpe: entran dos, que es el tope', sum('id' in r for r in rs) == 2, rs); cancela(luis)
mal = []
for i in range(6):
    c, y = nueva(); q(caja, "select caja_compra(%s,1000,%s,0,'kebab')", y['tarjeta'], f'g{i}'); c2 = otra(c); a, b = premio(f'Uno {i}', 10), premio(f'Dos {i}', 10)
    rs = a_la_vez(lambda: q(c, "select app_canjear(%s)", a), lambda: q(c2, "select app_canjear(%s)", b))
    if sorted('error' in r for r in rs) != [False, True]: mal.append(rs)
    q(c, "select app_anular(%s)", next(r['codigo'] for r in rs if 'codigo' in r)); rs = a_la_vez(*[lambda k=k, z=z: q(z, "select caja_compra(%s,200,%s,10,'kebab')", y['tarjeta'], f'v{i}{k}') for k, z in enumerate((oscar, oscar2))])
    if sorted('error' in r for r in rs) != [False, True] or su("select puntos from clientes where id=%s", y['id']) != 1: mal.append((rs, su("select puntos from clientes where id=%s", y['id'])))
check('los mismos 10 puntos en dos premios a la vez, o en dos cajas a la vez: solo valen una', not mal, mal)
mal = []
for i in range(6):
    una = premio(f'Última {i}', 10, stock=1); g = [nueva() for _ in range(2)]; [q(caja, "select caja_compra(%s,1000,%s,0,'kebab')", y['tarjeta'], f'u{i}{k}') for k, (_, y) in enumerate(g)]; ks = [q(c, "select app_canjear(%s)", una)['codigo'] for c, _ in g]
    rs = a_la_vez(*[lambda z=z, k=k: q(z, "select caja_entregar_canje(%s,'kebab')", k) for z, k in zip((oscar, oscar2), ks)])
    if sorted(r['ok'] for r in rs) != [False, True] or su("select stock from recompensas where id=%s", una) != 0 or sorted(puntos(c) for c, _ in g) != [0, 10]: mal.append(rs)
    dado = ks[[r['ok'] for r in rs].index(True)]; rs = a_la_vez(*[lambda z=z: q(z, "select caja_entregar_canje(%s,'kebab')", dado) for z in (oscar, oscar2)])
    if any(r['ok'] for r in rs): mal.append(('otra vez', rs))
check('la última unidad para dos personas: se la lleva una, y a la otra no se le quita nada', not mal, mal)
mal = []
for i in range(6):
    c, y = nueva(); d = pide(c, [KT]); rs = a_la_vez(*[lambda z=z: caj(z, d['id'], 'cobrar') for z in (oscar, oscar2)])
    if su("select count(*) from movimientos where cliente_id=%s", y['id']) != 1 or puntos(c) != 12: mal.append(rs)
    c, y = nueva(); d = pide(c, [KT]); rs = a_la_vez(lambda: q(c, "select app_comanda_cancela(%s)", d['id']), lambda: caj(oscar, d['id'], 'cobrar')); e = su("select estado from comandas where id=%s", d['id'])
    if (e, puntos(c)) not in (('cancelado', 0), ('preparando', 12)): mal.append((rs, e, puntos(c)))
check('cobrar en dos pantallas a la vez apunta la compra una vez; y cancelar mientras se cobra, o una cosa o la otra', not mal, mal)
t = str(next(tel)); rs = a_la_vez(*[lambda c=conn(usuario()): q(c, "select app_alta('Doble',%s,true,false,null,'kebab')", t) for _ in range(4)]); check('cuatro altas a la vez con el mismo teléfono: una cuenta', su("select count(*) from clientes where telefono=%s", t) == 1 and sum('tarjeta' in r for r in rs) == 1, rs)

ida, yi = cliente('Ida', '661000001'); fuera = conn(usuario()); r = a_medias(ida, 'select app_borrar_cuenta()', (), lambda: q(fuera, "select app_vincular('661000001',%s,'kebab')", yi['tarjeta'][-4:]))
ida2, yi = cliente('Ida', '661000002'); fuera2 = conn(usuario()); a_medias(fuera2, "select app_vincular('661000002',%s,'kebab')", (yi['tarjeta'][-4:],), lambda: q(ida2, 'select app_borrar_cuenta()'))
check('entrar en una cuenta justo cuando su dueño la borra: ni el que llega un poco tarde ni el que llega un poco antes se quedan dentro', 'no coinciden' in r[0].get('error', '') and su("select count(*) from accesos a join clientes c on c.id=a.cliente_id where c.baja is not null") == 0, r)

print('Adivinar códigos')
prueba4 = lambda c, t, x, club='kebab': q(c, "select app_vincular(%s,%s,%s)", t, x, club); malas = lambda rs: sum('no coinciden' in r.get('error', '') for r in rs); moviles = [conn(usuario()) for _ in range(12)]; bueno = TL[-4:]; otro4 = f'{(int(bueno) + 1) % 10000:04d}'
rs = a_la_vez(*[lambda c=c: prueba4(c, '600000002', otro4) for c in moviles]); check('doce móviles probando a la vez las 4 cifras de una persona: a la quinta se cierra', malas(rs) == 5 and sum('Demasiados' in r.get('error', '') for r in rs) == 7, rs)
check('y ya no entra ni quien acierte', 'Demasiados' in prueba4(moviles[0], '600000002', bueno)['error']); check('quien ya estaba dentro sigue dentro', q(luis, "select app_yo()")['id'] == L)
cod = q(oscar, "select caja_codigo_app(%s,'kebab')", TL)['codigo']; nuevo = conn(usuario()); check('en caja le dan un código y entra en el momento; ese código no vale dos veces', prueba4(nuevo, '600000002', cod).get('id') == L and 'error' in prueba4(moviles[1], '600000002', cod))
cod = q(oscar, "select caja_codigo_app(%s,'kebab')", TL)['codigo']; su("update codigos_app set expira=now()-interval '1 second'"); check('ni pasados sus 15 minutos', 'error' in prueba4(moviles[2], '600000002', cod))
c = conn(usuario()); rs = [prueba4(c, f'6111111{i:02d}', '1234') for i in range(8)]; check('un móvil probando teléfonos: cinco y se cierra', malas(rs) == 5, rs); c = conn(usuario()); rs = [q(c, "select app_alta('Lista',%s,true,false,null,'kebab',%s)", f'6222222{i:02d}', f'96300000{i:05d}') for i in range(8)]; check('y lo mismo inventando tarjetas al hacerse la cuenta', sum('no se puede usar' in r['error'] for r in rs) == 5 and su("select count(*) from clientes where nombre='Lista'") == 0, rs)
flojos = filas(f"select p.proname from pg_proc p where {FUNC} and p.prosrc ~ '[^_]random\\('"); ks = {x[0] for x in filas("select codigo_canje() from generate_series(1,3000)")}; check('los códigos salen del azar bueno (el que no se puede calcular), y no se repiten', not flojos and len(ks) == 3000 and all(re.fullmatch('[A-HJ-NP-Z2-9]{6}', k) for k in ks), flojos)

# quien no trae el código: el trabajador lo busca, pero no puede llevarse la lista de clientes
busca = lambda t, c=oscar, n='kebab': q(c, "select caja_buscar(%s,%s)", t, n); x = busca('ANA'); check('se busca por el nombre o por el teléfono, y del teléfono solo sale el final', x == [{'codigo': TA, 'nombre': 'Ana', 'fin': '001'}] and all(busca(t) == x for t in ('600 000 001', '+34 600000001', '600000001')) and x[0] in busca('0001') and busca('SOFIA', sara, 'supermercado')[0]['codigo'] == TS, x)
su("update clientes set apellidos='López Ruiz' where id=(select cliente_id from tarjetas where codigo='" + TA + "')"); check('y con el apellido delante, o solo con él', all([z['codigo'] for z in busca(t)] == [TA] for t in ('lopez ana', 'Ruiz  Ana', 'ruiz lop', 'López')) and not any(busca(t) for t in ('lopez eva', 'pez ana', 'a n', 'l r'))); su("update clientes set apellidos=null where id=(select cliente_id from tarjetas where codigo='" + TA + "')")
check('con «%», «_» o media palabra no sale todo el mundo, ni nadie de la otra tienda', not any(busca(t) for t in ('%', '%%%', '___', 'a%a', '...', '   ', '', None, 'an', '001', 'sofia', "' or 1=1 --", 'x' * 10**6)) and 'sin permiso' in err(sara, "select caja_buscar('ana','kebab')"))
su("delete from intentos_vincular where telefono ~ '^buscar'"); n = sum(not err(oscar, "select caja_buscar('ana','kebab')") for _ in range(70)); check('y a la sesenta en una hora se para, solo para quien lo hace', n == 60 and 'muchas veces' in err(oscar, "select caja_buscar('ana','kebab')") and len(busca('sofia', sara, 'supermercado')) == 1, n)
su("update intentos_vincular set fecha=fecha-interval '2 hours' where telefono ~ '^buscar'"); check('a la hora puede otra vez, y hasta 200 al día', len(busca('ana')) == 1); u = su("select telefono from intentos_vincular where telefono ~ '^buscar' group by 1 order by count(*) desc limit 1"); su("insert into intentos_vincular(telefono,fecha) select %s, now()-interval '5 hours' from generate_series(1,140)", u); check('después, hasta mañana no', 'muchas veces' in err(oscar, "select caja_buscar('ana','kebab')"))
su("delete from intentos_vincular where telefono ~ '^buscar'"); su("insert into intentos_vincular(telefono) select %s from generate_series(1,55)", u); rs = a_la_vez(*[lambda c=otra(oscar): busca('ana', c) for _ in range(20)])
check('y pidiendo veinte a la vez tampoco se pasa: si le quedan cinco, cinco', sum(isinstance(r, list) for r in rs) == 5, rs)

print('Textos raros')
FEO = '<img src=x onerror=alert(1)>'; c = conn(usuario()); y = q(c, "select app_alta(%s,'630000001',true,true,null,'kebab')", FEO); feo = c; d = pide(c, [KP], nota=FEO + ' \n\t ' + 'ñ' * 5000 + '\u202e'); check('un nombre y una nota con código se guardan como texto, y la nota se corta', y.get('nombre') == FEO and d['nota'].startswith(FEO + ' ñ') and len(d['nota']) == 200, d)
check('un nombre de un millón de letras, no', 'error' in q(conn(usuario()), "select app_alta(%s,'630000002',true,true,null,'kebab')", 'a' * 10**6) and 'nombre' in err(c, "select app_datos(%s)", 'a' * 61) and 'violates check' in err(oscar, "select caja_alta('','a','','630000003',true,false,'kebab')".replace("'a'", "repeat('a',100000)")))
check('ni una dirección de avisos de otro sitio, ni unas claves enormes', 'no válida' in err(c, "select app_push_guardar('https://malo.example/fcm.googleapis.com/x','a','b')") and 'no válida' in err(c, "select app_push_guardar('http://fcm.googleapis.com/x','a','b')") and 'violates check' in err(c, "select app_push_guardar(%s,%s,'b')", PUSH + 'x', 'a' * 10**6))
q(jefe, "update cat_productos set nombre=%s where ref='pastela'", FEO); check('el encargado puede escribir lo que quiera en la carta: también sale como texto', FEO in json.dumps(q(nadie, "select app_catalogo('kebab')"))); q(jefe, "update cat_productos set nombre='Pastela' where ref='pastela'")

print('Los trabajadores')
UB, UT = q(oscar, "select current_setting('request.jwt.claim.sub')"), q(toni, "select current_setting('request.jwt.claim.sub')"); fila = su("select string_agg(s::text,'|' order by user_id) from staff s")
sube = ["update staff set rol='admin'", "update staff set permisos=null", "update staff set negocio='supermercado'", "update staff set activo=true", "delete from staff", "insert into staff(user_id,nombre,rol) values (gen_random_uuid(),'Yo','admin')", "update clientes set puntos=9999", "update reglas set valor_punto_centimos=1000", "update negocios set suma_puntos=false"]
[err(c, x) for c in (oscar, sara, toni, viejo, ana) for x in sube]; check('nadie se sube los permisos, ni se da de alta, ni toca puntos o reglas', su("select string_agg(s::text,'|' order by user_id) from staff s") == fila and su("select max(puntos) from clientes") < 9999 and su("select suma_puntos from negocios where id='kebab'") and su("select max(valor_punto_centimos) from reglas") < 1000)
SOLO = {'puntos': ["caja_identificar('x','kebab')", "caja_buscar('ana','kebab')", "caja_ultimas('kebab')", f"caja_compra('{TA}',100,'z1',0,'kebab')"], 'pedidos': ["caja_comandas('kebab')", f"caja_comanda({PA['id']},'cobrar')", f"caja_comanda_ver('kebab','{PA['codigo']}')"], 'agotar': ["caja_agotado('kebab','ternera')"], 'pausa': ["caja_comandas_pausa('kebab',true)"]}; mal = []
for p in SOLO:
    su("update staff set permisos=%s where user_id=%s", [p], UT)
    for z, fs1 in SOLO.items():
        for x in fs1:
            c = otra(toni); cur = c.cursor()   # cada vez con una conexión limpia: así se vio que con «pedidos» se colaba en la caja de los puntos
            try: cur.execute(f"select {x}"); e = ''
            except psycopg2.Error as m: e = str(m)
            c.close()
            if ('sin permiso' in e) == (z == p): mal.append((p, x, e))
check('con un solo permiso, solo hace lo de ese permiso', not mal, mal); su("update staff set permisos='{}' where user_id=%s", UT)
su("update staff set activo=false where user_id=%s", UB); check('al que se le quita la entrada deja de poder en el momento, aunque tenga la pantalla abierta', 'sin permiso' in err(oscar, "select caja_comandas('kebab')") and 'sin permiso' in err(oscar2, "select caja_compra(%s,100,'z2',0,'kebab')", TA)); su("update staff set activo=true where user_id=%s", UB)

print('Las fotos')
sube = {quien: [intenta(c, x) for x in ("insert into storage.objects(bucket_id,name) values ('fotos','x.jpg')", "insert into storage.objects(bucket_id,name) values ('otro','x.jpg')", "update storage.objects set name='y'", "delete from storage.objects")] for quien, c in GENTE.items()}; su("insert into storage.objects(bucket_id,name) values ('fotos','buena.jpg')")
borra = {quien: intenta(c, "delete from storage.objects where name='buena.jpg'") for quien, c in GENTE.items()}; check('subir y borrar fotos, solo el encargado, y solo en su carpeta', all(r == ([1, None, 0, 0] if quien == 'encargado' else [None, None, 0, 0]) for quien, r in sube.items()) and all(bool(r) == (quien == 'encargado') for quien, r in borra.items()), (sube, borra))

print('La carnicería, que vive en la misma base')
VECINA = "select md5(concat((select string_agg(p::text,'|' order by id) from pedidos p), (select string_agg(p.proname||p.proacl::text||p.prosrc,'|' order by p.proname) from pg_proc p where p.proname ~ '^(web_|admin_pedido|tg_pedidos)'), (select relacl::text||relrowsecurity from pg_class where oid='public.pedidos'::regclass)))"
su("insert into pedidos(nombre) values ('  Otro de la carnicería ')"); vecina = su(VECINA)
check('sus pedidos no se ven desde el Club, y su web sigue pudiendo pedir', all(err(c, "select count(*) from pedidos") for c in (nadie, ana, oscar, jefe)) and su("select has_function_privilege('anon','web_pedido(text)','execute') and not has_function_privilege('anon','admin_pedidos()','execute')"))

print('Perder datos y recuperarlos')
orden = su("select copias.tablas()"); check('la copia lleva todas las tablas del Club, menos los intentos y los códigos de un rato', set(tablas) - set(orden) == {'intentos_vincular', 'codigos_app'} and not set(orden) - set(tablas), set(tablas) ^ set(orden))
check('y las vuelve a meter en un orden que vale', not [x for x in filas("select conrelid::regclass::text, confrelid::regclass::text from pg_constraint where contype='f' and conrelid <> confrelid and connamespace='public'::regnamespace") if x[0] in orden and x[1] in orden and orden.index(x[1]) > orden.index(x[0])])
SALVO = {'clientes': "-'cambio'", 'cat_versiones': "-'version'"}   # al recuperar, la caja y los móviles lo vuelven a bajar todo: por eso esas dos cambian
def todo(*menos): return {t: su(f"select count(*)::text || md5(coalesce(string_agg(x,'|' order by x),'')) from (select (to_jsonb(z){SALVO.get(t, '')})::text x from \"{t}\" z{' where accion !~ $$recuperar_copia$$' if t == 'auditoria' else ''}) y") for t in orden if t not in menos}
distintas = lambda a, b: [t for t in a if a[t] != b[t]]
su("select set_config('request.jwt.claim.role','service_role',false)"); a0 = todo(); k0 = su("select copias.hacer('la buena')"); v0 = su("select max(version) from cat_versiones"); n0 = su("select count(*) from comandas")
su("delete from comandas"); su("delete from cat_agotados"); su("delete from cat_precios"); su("delete from cat_productos where negocio='kebab'"); su("delete from cat_secciones where negocio='kebab'"); su("delete from cat_grupos"); check('sin productos no se puede pedir', pide(ana, [KP]).get('por') == 'linea')
su("select copias.recuperar(%s)", k0); check('se borran la carta y los pedidos: vuelven iguales, con sus precios y sus agotados', todo() == a0, distintas(a0, todo())); check('los móviles se enteran: el número de la carta sube', su("select min(version) from cat_versiones") > v0)
su("truncate " + ','.join(f'"{t}"' for t in orden) + ",codigos_app"); check('se pierde todo', su("select count(*) from clientes") == 0 and 'sin permiso' in err(oscar, "select caja_comandas('kebab')"))
r = su("select copias.recuperar(%s)", k0); check('y todo vuelve: las ' + str(len(orden)) + ' tablas, iguales', todo() == a0, (distintas(a0, todo()), r)); check('cada uno sigue con lo suyo: el cliente dentro, el trabajador en su caja', puntos(ana) == 60 and q(ana, "select app_comanda_ver(%s)", PA['id'])['codigo'] == PA['codigo'] and 'marca' in q(oscar, "select caja_comandas('kebab')"))
su("delete from comandas"); nueva2, _ = cliente('Nueva', '640000001'); d = pide(nueva2, [LA]); su("select copias.recuperar(%s)", k0); check('si mientras tanto ha entrado otro con el mismo número de mostrador, no se pierde ninguno', su("select count(*) from comandas") == n0 + 1 and d['numero'] in [x[0] for x in filas("select numero from comandas where id<>%s", d['id'])], (n0, d['numero']))
q(jefe, "update cat_productos set precio_cent=1 where ref='kebab-pollo'"); q(jefe, "delete from cat_productos where ref='pastela'"); su("update staff set activo=false where user_id=%s", UB); su("update clientes set puntos=0 where id=%s", A); a1 = todo('staff')
k1 = su("select copias.recuperar(%s,true)", k0); a2 = todo('staff'); check('«todo como estaba»: precios, puntos y pedidos, como en la copia', a2 == {t: v for t, v in a0.items() if t != 'staff'}, distintas(a2, a0)); check('pero quien ya no trabaja no vuelve a entrar', 'sin permiso' in err(oscar, "select caja_comandas('kebab')"))
su("select copias.recuperar((select max(id) from copias.copia where motivo='antes de recuperar'),true)"); check('y se puede deshacer', todo('staff') == a1, distintas(a1, todo('staff'))); su("update staff set activo=true where user_id=%s", UB); su("select copias.recuperar(%s,true)", k0)
su("update copias.trozo set datos=left(datos,-20)||'                   ]' where id=(select max(z.id) from copias.trozo z where z.tabla='comandas' and z.id = any((select datos from copias.copia where id=%s)::bigint[]))", k0); a1 = todo()
try: su("select copias.recuperar(%s,true)", k0); e = ''
except psycopg2.Error as x: e = str(x)
check('una copia dañada no se usa, y no cambia nada', 'dañada' in e and todo() == a1, e)
check('la carnicería no se ha enterado de nada', su(VECINA) == vecina)

print('Los números de la tarjeta en el móvil')
def ean(n): c = f'963{n:09d}'; return c + str(-sum(int(x) * (3 if i % 2 else 1) for i, x in enumerate(c)) % 10)
NUM = [ean(800000000 + 7 * i) for i in range(60)]; TIENDA = "select md5(concat((select string_agg(n::text,'|' order by id) from negocios n),(select string_agg(t::text,'|' order by codigo) from tarjetas t)))"; antes = su(TIENDA)
mal = [(quien, q0) for quien, c in GENTE.items() if quien != 'encargado' for q0 in (err(c, "select admin_importar_tarjetas(%s,'kebab-movil')", NUM[:1]),) if not NO.search(q0)]; check('cargar la lista, solo el encargado: un cajero no', not mal and su(TIENDA) == antes, mal)
r = q(jefe, "select admin_importar_tarjetas(%s,'kebab-movil')", NUM); su("update negocios set suma_puntos=false, tarjeta_movil=true, pedidos='kiosco', enlaces=enlaces || '{\"tarjeta\":\"https://kiosco.example/alta\"}' where id='kebab'"); antes = su(TIENDA)
TOCA = ["update negocios set tarjeta_movil=false", "update negocios set pedidos='llegar'", "update negocios set enlaces='{}'", "update negocios set suma_puntos=true", "insert into tarjetas(codigo,serie,movil) values ('9639999999990','kebab',true)", "update tarjetas set movil=not movil", "update tarjetas set estado='disponible', cliente_id=null", "delete from tarjetas where movil"]
[err(c, x) for quien, c in GENTE.items() if quien != 'encargado' for x in TOCA]; check('de dónde sale la tarjeta, cómo se pide y los enlaces, solo los cambia el encargado; y las tarjetas, a mano, nadie', r['nuevas'] == 60 and su(TIENDA) == antes)
pon = lambda x: err(jefe, "update negocios set enlaces=%s where id='kebab'", x if isinstance(x, str) else json.dumps(x)); era = su("select enlaces::text from negocios where id='kebab'")
malos = [{'tarjeta': x} for x in ('javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'http://kiosco.example', ' https://kiosco.example', 'https://kiosco.example/a b', 'https://kiosco.example/\nb', 'https://k.example/"onclick="alert(1)', 'https://k.example/' + 'a' * 5000, 5, None, ['https://k.example'], {'a': 1})] + [[], 'null', '"x"']
mal = [str(x)[:60] for x in malos if 'ese enlace no vale' not in pon(x)]; check('un enlace es una página de https:// y nada más: ni código, ni con espacios, ni sin fin, tampoco si lo pone el encargado', not mal and su(TIENDA) == antes, mal)
bien = {'tarjeta': 'https://mosaico.example/alta?tienda=1&origen=app#x', 'maps': "https://www.google.com/maps/place/36%C2%B032'26.4%22N/@36.5,-4.6,17z/data=!3m1!4b1", 'whatsapp': '34600000000', 'glovo': ''}; mal = [pon(bien), pon({'whatsapp': 'https://wa.me/34600000000'}), pon({})]
su('alter table negocios disable trigger b_enlaces'); su("update negocios set enlaces='{\"web\":\"http://vieja.example\"}' where id='kebab'"); su('alter table negocios enable trigger b_enlaces'); mal += [pon({'web': 'http://vieja.example', 'glovo': 'https://glovoapp.com/x'}), err(jefe, "update negocios set direccion=direccion where id='kebab'")]
check('los buenos entran, y uno viejo que no vale no estorba para cambiar otro', not any(mal), mal); pon(era)
x, y = ean(810000001), ean(810000002); jefe2 = otra(jefe); LISTA = "select admin_importar_tarjetas(%s,'kebab-movil')"; c = jefe.cursor(); c.execute(LISTA, ([x],)); r = []; h = threading.Thread(target=lambda: r.append(a_la_vez(lambda: q(jefe2, LISTA, [y, x]))[0])); h.start(); time.sleep(.4)
try: c.execute(LISTA, ([y],)); jefe.commit(); e = ''
except psycopg2.Error as z: jefe.rollback(); e = str(z).split('\n')[0]
h.join(); check('dos encargados cargando la misma lista a la vez, uno al revés: no se pisan', e == '' and r[0] == {'nuevas': 0, 'repetidas': 2, 'revisar': []}, (e, r)); su('delete from tarjetas where codigo in (%s,%s)', x, y); antes = su(TIENDA)
ve = {quien: [intenta(c, "select count(*) from tarjetas where movil"), intenta(c, "select count(*) from tarjetas where codigo = any(%s)", NUM)] for quien, c in GENTE.items()}; check('la lista de números libres no la lee nadie más que él', ve == {quien: [60, 60] if quien == 'encargado' else [None, None] if quien == 'sin cuenta' else [0, 0] for quien in GENTE}, ve)
mal = [(f, quien) for f in ("numero_movil()", "cifra_control('963800000000')", "codigo_digital('kebab')", "frena_intentos('600000001')") for quien, c in GENTE.items() if 'permission denied' not in err(c, f"select {f}")]; check('ni la de dentro que da el siguiente número', not mal, mal)
mia, ym = cliente('Móvil', '660000001'); perdida, yp = cliente('Perdida', '660000002'); seva, yv = cliente('Seva', '660000003'); q(jefe, "select admin_tarjeta(%s,'bloquear')", yp['tarjeta']); q(seva, "select app_borrar_cuenta()"); check('a cada uno le llega el suyo y solo ve el suyo', [q(c, "select count(*) from tarjetas") for c in (mia, perdida)] == [1, 1] and len({y['tarjeta'] for y in (ym, yp, yv)} & set(NUM)) == 3)
su("delete from intentos_vincular where telefono ~ '^buscar'"); n = sum(not err(oscar, "select caja_buscar('móvil','kebab')") for _ in range(25)); r = filas("select usuario::text, detalle->>'motivo', detalle->'clientes' from auditoria where accion='cliente_buscado'")
check('con el kiosco se paga con el número: un cajero busca 20 veces por hora como mucho, y queda dicho quién ha mirado a quién', n == 20 and r == [(q(oscar, 'select auth.uid()::text'), 'salen 1', [ym['id']])] * 20, (n, r[:2]))
libre = su("select codigo from tarjetas where movil and estado='disponible' limit 1"); r = [q(conn(usuario()), "select app_alta('Curiosa',%s,true,false,null,'kebab',%s)", f'66100000{i}', x) for i, x in enumerate((libre, ym['tarjeta'], yp['tarjeta'], yv['tarjeta'], TA, ean(999999999), 'x'))]
check('probando números al hacerse la cuenta no se sabe si uno existe, si está libre o si es de alguien: siempre lo mismo', len({json.dumps(x) for x in r}) == 1 and 'no se puede usar' in r[0]['error'] and su("select count(*) from clientes where nombre='Curiosa'") == 0, r)
r = [prueba4(conn(usuario()), t, x) for t, x in (('660000001', libre[-4:]), ('660000002', yp['tarjeta'][-4:]), ('660000009', libre[-4:]))]; check('ni entrando con el teléfono y 4 cifras, con una libre, con una bloqueada o sin cuenta', len({json.dumps(x) for x in r}) == 1 and 'no coinciden' in r[0]['error'], r)
todo_lo_que_ve = ''.join(json.dumps(q(c, f"select to_jsonb(array(select x from {f} x))")) for c in (nadie, mia) for f in ("app_catalogo('kebab')", 'app_ofertas()')) + json.dumps(q(mia, "select app_yo()")) + json.dumps(q(nadie, "select jsonb_agg(n) from negocios n")); check('y en lo que baja la app no va ninguno que no sea el suyo', [x for x in NUM if x in todo_lo_que_ve] == [ym['tarjeta']])

print('Los números del móvil, al recuperar una copia')
su("delete from intentos_vincular"); su("delete from copias.copia"); su("delete from copias.trozo"); PLA = ean(600000001); su("insert into tarjetas(codigo,serie) values (%s,'kebab')", PLA); k = su("select copias.hacer('con los números')"); a0 = todo(); CARTAS = lambda *menos: {x: t for x, t in filas("select codigo, t::text from tarjetas t") if x not in menos}; c0 = CARTAS(); ESTA = lambda x: su("select estado || case when asignada is null then '' else ' dada' end || coalesce(' ' || motivo, '') from tarjetas where codigo=%s", x)
su("truncate " + ','.join(f'"{t}"' for t in orden) + ",codigos_app"); su("select copias.recuperar(%s)", k); check('se pierde todo y vuelve igual: los libres, los dados y los bloqueados, de dónde sale la tarjeta, cómo se pide y los enlaces', todo() == a0 and su("select tarjeta_movil and pedidos='kiosco' and enlaces->>'tarjeta'='https://kiosco.example/alta' from negocios where id='kebab'") and ESTA(yv['tarjeta']) == 'bloqueada dada baja del cliente', distintas(a0, todo()))
tarde, yt = cliente('Tarde', '660000004'); plas = conn(usuario()); q(plas, "select app_alta('Plástica','660000005',true,true,null,'kebab',%s)", PLA); mas = [ean(900000000 + i) for i in range(3)]; q(jefe, "select admin_importar_tarjetas(%s,'kebab-movil')", mas); q(jefe, "select admin_tarjeta(%s,'sustituir',%s)", ym['tarjeta'], mas[0]); q(jefe, "update negocios set tarjeta_movil=false, pedidos='no', enlaces='{}' where id='kebab'"); a1 = todo(); c1 = CARTAS()
su("select copias.recuperar(%s,true)", k); sin = (yt['tarjeta'], *mas); check('«todo como estaba»: cada número con quien lo tenía, y la tienda como estaba', distintas(a0, todo()) == ['tarjetas'] and CARTAS(*sin) == {x: t for x, t in c0.items() if x not in sin} and su("select codigo from tarjetas where cliente_id=%s and estado='activa'", ym['id']) == ym['tarjeta'], distintas(a0, todo()))
check('pero el que se dio después no vuelve a estar libre, porque en el kiosco ya es de alguien; y los que se cargaron después se quedan', [ESTA(x) for x in sin] == ['bloqueada dada se dio después de la copia que se recuperó'] * 2 + ['disponible'] * 2 and 'ya fue de otra persona' in err(jefe, "select admin_tarjeta(%s,'desbloquear')", yt['tarjeta']), [ESTA(x) for x in sin])
su("select copias.recuperar((select max(id) from copias.copia where motivo='antes de recuperar'),true)"); check('y si se deshace, todo vuelve a como estaba', todo() == a1, distintas(a1, todo())); check('sin el «todo», lo de ahora no se toca', su("select copias.recuperar(%s)", k) and CARTAS() == c1 and not su("select tarjeta_movil from negocios where id='kebab'"))
su("select copias.recuperar(%s,true)", k); k2 = su("select max(id) from copias.copia where motivo='antes de recuperar'"); su("select copias.recuperar(%s)", k2); r = [q(c, "select app_yo()")['tarjeta'] for c in (tarde, plas)]
check('si se deshace solo con «lo que falte», los que se apuntaron después vuelven con su tarjeta, la del móvil o la de plástico, y no sin ninguna', r == [yt['tarjeta'], PLA] and [ESTA(x) for x in r] == ['activa dada'] * 2 and busca('660000004')[0]['codigo'] == yt['tarjeta'], r)
check('sin quitarle la suya a nadie, y sin que un número acabe en dos', su("select codigo from tarjetas where cliente_id=%s and estado='activa'", ym['id']) == ym['tarjeta'] and not filas("select cliente_id from tarjetas where estado='activa' group by 1 having count(*)>1")); su("select copias.recuperar(%s,true)", k2)
su("update negocios set suma_puntos=true, tarjeta_movil=false, pedidos='llegar', enlaces=enlaces-'tarjeta' where id='kebab'")

print('Los datos de cada persona')
DE_Z = 'zulema|655443322|timbre roto'; rastro = lambda: {t: n for t in tablas + ['auth.users'] if (n := su(f"select count(*) from {t if '.' in t else chr(34) + t + chr(34)} z where z::text ~* %s", DE_Z))}
zu, yz = cliente('Zulema', '655443322'); Z, TZ = yz['id'], yz['tarjeta']; su("update clientes set apellidos='de Zulema', email='zulema@x.es', cumple='05-17' where id=%s", Z); regalo = cupon('Para Zulema, por la espera', segmento='cliente', cliente=Z)
q(caja, "select caja_compra(%s,9000,'z1',0,'kebab')", TZ); q(caja, "select caja_ticket('z1',%s,'kebab')", json.dumps({'total': 9000, 'l': [{'n': 'Menú de Zulema', 'q': 1, 'p': 9000, 'i': 9000}]})); q(zu, "select app_canjear(%s)", lata); q(zu, "select app_push_guardar(%s,'c','s')", PUSH + 'zulema')
q(raro, "select app_vincular('655443322','0000','kebab')"); q(oscar, "select caja_codigo_app(%s,'kebab')", TZ); q(raro, "select app_vincular('655443322','0000','kebab')"); su("insert into mensajes(titulo,texto,segmento,negocio,cliente_id) values ('Hola, Zulema','x','todos','kebab',%s)", Z)
d1 = pide(zu, [KP], nota='timbre roto'); caj(oscar, d1['id'], 'cobrar'); d2 = pide(zu, [KT], cupon=regalo, nota='timbre roto'); su("select copias.hacer('con Zulema')"); eran = rastro(); compras = su("select count(*) from movimientos where cliente_id=%s", Z); uz = q(zu, "select current_setting('request.jwt.claim.sub')")
check('una clienta deja su nombre, su teléfono o su nota en varios sitios', {'clientes', 'comandas', 'mensajes', 'push_subs', 'tickets', 'intentos_vincular', 'ofertas', 'auditoria'} <= set(eran), eran); q(zu, "select app_borrar_cuenta()"); check('borra la cuenta: no queda en ninguna tabla', rastro() == {}, rastro())
check('ni su sesión, ni su código, ni sus avisos', not su("select count(*) from auth.users where id=%s", uz) and not any(su(f"select count(*) from {t} where cliente_id=%s", Z) for t in ('accesos', 'push_subs', 'mensajes', 'tickets', 'codigos_app', 'comandas')) and q(zu, "select app_yo()") is None)
x = {v['id']: v for v in q(oscar, "select caja_comandas('kebab')")['vivas']}; check('lo que ya estaba en la cocina sigue, sin nombre; lo que no había pagado se cancela', x[d1['id']]['estado'] == 'preparando' and x[d1['id']]['nombre'] == 'Cliente' and su("select estado||motivo from comandas where id=%s", d2['id']) == 'canceladoHa borrado su cuenta' and caj(oscar, d1['id'], 'entregar')['estado'] == 'entregado', x.get(d1['id']))
check('las cuentas de la tienda no cambian, y su tarjeta y su cupón ya no valen', su("select count(*) from movimientos where cliente_id=%s", Z) == compras and err(caja, "select caja_compra(%s,100,'z9',0,'kebab')", TZ) and not su("select activa from ofertas where id=%s", regalo))
q(cliente('Zulema', '655443322')[0], "select app_borrar_cuenta()"); check('puede volver a hacerse la cuenta, y volver a borrarla', rastro() == {}, rastro())
en_copias = lambda: su("select count(*) from copias.trozo where datos ~* %s", DE_Z); hay = en_copias(); su("update copias.copia set hecha=hecha-interval '31 days'"); su("update negocios set orden=orden+0, direccion=coalesce(direccion,'')||' '"); su("select copias.hacer()"); check('en las copias, 30 días y ni uno más', hay and en_copias() == 0, (hay, en_copias()))

print('Lo viejo se borra solo, cuando dicen las páginas de privacidad')
hace = lambda t, i, m, col='creado': su(f"update {t} set {col}=now()-%s::interval where id=%s", m, i); viejo1, yv1 = cliente('Seis años', '655000001'); viejo2, yv2 = cliente('Casi seis', '655000002'); fiel, yf = cliente('Fiel', '655000003')
for n, y in enumerate((yv1, yv2, yf)): q(caja, "select caja_compra(%s,5000,%s,0,'kebab')", y['tarjeta'], f'v{n}-a'); q(caja, "select caja_ticket(%s,%s,'kebab')", f'v{n}-a', json.dumps({'total': 5000, 'l': [{'n': 'Algo', 'q': 1, 'p': 5000, 'i': 5000}]}))
ps = [pide(fiel, [KP], nota='hola') for _ in range(2)]; [caj(oscar, p['id'], 'entregar') for p in ps]; ps += [pide(fiel, [KP], nota='hola') for _ in range(2)]; [caj(oscar, p['id'], 'entregar') for p in ps[2:]]
for p, m in zip(ps, ('73 months', '25 months', '23 months', '1 day')): hace('comandas', p['id'], m)
q(caja, "select caja_compra(%s,5000,'v2-b',0,'kebab')", yf['tarjeta']); q(caja, "select caja_ticket('v2-b',%s,'kebab')", json.dumps({'total': 5000, 'l': [{'n': 'Algo', 'q': 1, 'p': 5000, 'i': 5000}]})); [su("update tickets set creado=now()-%s::interval where movimiento_id=(select id from movimientos where ticket=%s)", m, t) for m, t in (('25 months', 'v2-a'), ('23 months', 'v2-b'))]
ms = [su("insert into mensajes(titulo,texto,segmento,negocio,cliente_id,creado) values ('x','x','todos','kebab',%s,now()-%s::interval) returning id", c, m) for c, m in ((yf['id'], '61 days'), (yf['id'], '59 days'), (None, '61 days'))]; hs = [su("insert into auditoria(accion,fecha) values ('prueba',now()-%s::interval) returning id", m) for m in ('25 months', '23 months')]
[su("insert into intentos_vincular(telefono,fecha) values (%s,now()-%s::interval)", t, m) for t, m in (('699000001', '31 days'), ('699000002', '29 days'))]; [q(c, "select app_borrar_cuenta()") for c in (viejo1, viejo2)]; [su("update clientes set baja=now()-%s::interval where id=%s", m, y['id']) for m, y in (('73 months', yv1), ('71 months', yv2))]
noche = psycopg2.connect(DSN); noche.autocommit = True; [noche.cursor().execute(f"select {f}()") for f in ('tarea_diaria', 'limpia_tickets', 'limpia_tickets')]   # como la lanza el reloj de la base: sin sesión de nadie
quedan = lambda t, ids: [bool(su(f"select 1 from {t} where id=%s", i)) for i in ids]
check('los pedidos: a los 24 meses sin nombre ni nota, a los 6 años fuera', quedan('comandas', [p['id'] for p in ps]) == [False, True, True, True] and [su("select concat(nombre,nota,cliente_id is not null) from comandas where id=%s", p['id']) for p in ps[1:]] == ['f', 'Fielholat', 'Fielholat'])
check('los productos de cada ticket, 24 meses; la compra se queda', [su("select count(*) from tickets where movimiento_id=(select id from movimientos where ticket=%s)", t) for t in ('v2-a', 'v2-b')] == [0, 1] and su("select count(*) from movimientos where ticket='v2-a'") == 1)
check('las compras de quien borró su cuenta, 6 años', quedan('clientes', [y['id'] for y in (yv1, yv2, yf)]) == [False, True, True] and [su("select count(*) from movimientos where ticket=%s", t) for t in ('v0-a', 'v1-a')] == [0, 1] and su("select count(*) from tarjetas where codigo=%s and cliente_id is null and estado='bloqueada'", yv1['tarjeta']) == 1)
check('los avisos personales, 60 días; el historial, 24 meses; los intentos de entrar, 30 días', quedan('mensajes', ms) == [False, True, True] and quedan('auditoria', hs) == [False, True] and [su("select count(*) from intentos_vincular where telefono=%s", t) for t in ('699000001', '699000002')] == [0, 1])

print(f'{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
