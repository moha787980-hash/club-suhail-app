"""Pruebas de los productos y los pedidos (011 y 012): los precios de la carta, las opciones, pedir, cobrar, puntos, cupones, agotados, rebajas,
permisos y copias. Uso: sh tests/reset_db.sh && python3 tests/test_pedidos.py"""
import psycopg2, uuid, sys, json, re, threading, os
DSN = "host=/tmp port=5499 user=postgres dbname=" + os.environ.get("BD", "club")
ok = fails = 0
def conn(uid=None, role='authenticated'):
    c = psycopg2.connect(DSN); cur = c.cursor(); cur.execute(f"set role {role}")
    cur.execute("select set_config('request.jwt.claim.sub', %s, false), set_config('request.jwt.claim.role', %s, false)", (str(uid or ''), role)); c.commit(); return c
def q(c, sql, *a):
    cur = c.cursor(); cur.execute(sql, a); r = cur.fetchone() if cur.description else None; c.commit(); return r[0] if r else None
def err(c, sql, *a):
    try: q(c, sql, *a); return ''
    except psycopg2.Error as e: c.rollback(); return str(e).split('\n')[0]
def check(n, b, extra=''):
    global ok, fails
    if b: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)
pg = psycopg2.connect(DSN); pg.autocommit = True
def su(sql, *a):
    cur = pg.cursor(); cur.execute(sql, a); r = cur.fetchone() if cur.description else None; return r[0] if r else None
def usuario(correo=None): u = uuid.uuid4(); su("insert into auth.users values (%s,%s)", str(u), correo); return u
def cliente(nombre, tel, club='kebab'):
    c = conn(usuario()); r = q(c, "select app_alta(%s,%s,true,true,null,%s)", nombre, tel, club); assert 'error' not in r, r; return c, r
def pide(c, lineas, total=None, clave=None, **k):
    return q(c, "select app_comanda('kebab',%s,%s,%s,%s,%s,%s,%s)", json.dumps(lineas), str(clave or uuid.uuid4()), total, k.get('nota'), k.get('para'), k.get('cupon'), k.get('premio'))
caj = lambda c, i, a, m=None, t=None: q(c, "select caja_comanda(%s,%s,%s,%s)", i, a, m, t)
KP = {'ref': 'kebab-pollo', 'n': 1, 'op': {'pan': ['pita']}}; KT = {'ref': 'kebab-ternera', 'n': 2, 'op': {'pan': ['rollo'], 'bebida': ['fanta']}}

nadie = conn(None, 'anon'); UA = usuario('jefe@x.es'); su("insert into staff values (%s,'Jefe','admin',null,true)", str(UA)); jefe = conn(UA)
UB = usuario('oscar@x.es'); su("insert into staff values (%s,'Oscar','cajero','kebab',true)", str(UB)); oscar = conn(UB)
US = usuario('sara@x.es'); su("insert into staff values (%s,'Sara','cajero','supermercado',true)", str(US)); sara = conn(US)

print('La carta')
cat = q(nadie, "select app_catalogo('kebab')"); prod = {p['ref']: p for p in cat['productos']}; sec = {s['ref']: s for s in cat['secciones']}
check('sin cuenta se ve la carta: 53 platos en 11 secciones', len(prod) == 53 and len(sec) == 11)
check('todos los platos y secciones tienen foto, y la foto existe', all(os.path.exists('web/' + x['foto']) for x in cat['productos'] + cat['secciones']))
fotos = set(re.findall(r'img/[\w/.-]+', json.dumps(cat))) ; check('todas las fotos de las opciones existen, en grande y en pequeño', all(os.path.exists('web/' + f) and os.path.exists('web/' + f.replace('.webp', '-t.webp')) for f in fotos), [f for f in fotos if not os.path.exists('web/' + f.replace('.webp', '-t.webp'))])
sup = q(nadie, "select app_catalogo('supermercado')"); check('el súper no tiene catálogo: ni productos, ni apartados, ni sus fotos', sup['productos'] == [] and sup['secciones'] == [] and su("select (select count(*) from cat_productos where negocio <> 'kebab') + (select count(*) from cat_secciones where negocio <> 'kebab') + (select count(*) from cat_grupos where negocio <> 'kebab')") == 0 and not any(os.path.exists('web/img/' + x) for x in ('productos', 'ideas')), sup)
check('si la carta no ha cambiado, contesta corto', q(nadie, "select app_catalogo('kebab',%s)", cat['version']).get('igual') is True and len(json.dumps(q(nadie, "select app_catalogo('kebab',%s)", cat['version']))) < 200)

def minimo(p, elige={}):   # la selección más corta que vale
    s = {}
    for g in p.get('opciones', []):
        g = {**cat['grupos'][g if isinstance(g, str) else g['de']], **({} if isinstance(g, str) else {k: v for k, v in g.items() if k not in ('de', 'solo')})} if isinstance(g, str) or 'de' in g else {'min': 1, **g}
        if g['min']: s[g['ref']] = elige.get(g['ref']) or [g['opciones'][0]['id']] * g['min']
    return s
precio = lambda ref, **e: su("select (comanda_linea('kebab',%s)->>'p')::int", json.dumps({'ref': ref, 'n': 1, 'op': minimo(prod[ref], {k: v.split() for k, v in e.items()})}))
check('cualquier plato se puede pedir eligiendo lo justo', all(precio(r) >= prod[r]['precio'] for r in prod))
# la carta impresa (005) contra la de la app, plato a plato
menu = {s['seccion']: s for s in json.loads(su("select replace(menu::text, chr(160), ' ') from negocios where id='kebab'"))}; cent = lambda t: round(float(t.replace(' €', '').replace(',', '.')) * 100)
fila = lambda s, n: next(f for f in menu[s].get('filas', []) + menu[s].get('sueltos', []) if f['nombre'] == n)['precios']
malos = []
def igual(ref, papel, **e):
    p = precio(ref, **e)
    if p != cent(papel): malos.append((ref, e, p, papel))
C4 = ['pollo', 'ternera', 'kebda', 'mixto']
for n, r in (('Kebab', 'menu-kebab'), ('Plato kebab', 'menu-plato'), ('Kebab box', 'menu-box'), ('Hamburguesa', 'menu-hamburguesa'), ('Hamburguesa doble', 'menu-hamburguesa-doble'), ('Salchicha (3 und.)', 'menu-salchicha'), ('Pinchito', 'menu-pinchito')):
    for k, x in zip(C4, fila('Menús', n)): igual(r, x, carne=k)
for s, l in {'Menús': {'Alitas de pollo (5 und.)': 'menu-alitas', 'Falafel': 'menu-falafel', 'Chuletas de cordero (3 und.)': 'menu-chuletas'}, 'Packs Suhail': {'Pack Ternera': 'pack-ternera', 'Pack Pollo': 'pack-pollo', 'Pack Mix': 'pack-mix'},
    'Kebab Box': {'Box kebab pollo': 'box-pollo', 'Box kebab ternera': 'box-ternera', 'Box kebab kebda (hígado)': 'box-kebda', 'Box kebab mixto': 'box-mixto'},
    'Kebabs, pita o rollo': {'Kebab pollo': 'kebab-pollo', 'Kebab ternera': 'kebab-ternera', 'Kebab kebda (hígado)': 'kebab-kebda', 'Kebab mixto': 'kebab-mixto', 'Pollo solo carne': 'kebab-solo-pollo', 'Ternera solo carne': 'kebab-solo-ternera', 'Falafel pita o rollo': 'kebab-falafel'},
    'Hamburguesas': {'Pollo': 'hamburguesa-pollo', 'Pollo doble': 'hamburguesa-pollo-doble', 'Ternera': 'hamburguesa-ternera', 'Ternera doble': 'hamburguesa-ternera-doble'},
    'Alitas de pollo': {'5 und.': 'alitas-5', '5 und. + patatas + bebida': 'menu-alitas', '15 und. + bebida': 'alitas-15'},
    'Barbacoa': {'Salchicha pollo (3 und.)': 'salchichas-pollo', 'Salchicha ternera (3 und.)': 'salchichas-ternera', 'Pinchitos de pollo': 'pinchitos-pollo', 'Pinchitos de ternera': 'pinchitos-ternera', 'Perrito caliente': 'perrito', 'Chuletas cordero (3 und.)': 'chuletas'},
    'Especialidad marroquí': {'Dulces': 'dulces', 'Harira': 'harira', 'Bisara': 'bisara', 'Pastela': 'pastela', 'Batido zaza': 'batido-zaza'},
    'Extras': {'Patatas fritas': 'patatas-fritas', 'Patatas deluxe': 'patatas-deluxe', 'Aceitunas': 'aceitunas'},
    'Bebidas': {'Agua (pequeña)': 'agua-pequena', 'Agua (grande 1,5 l)': 'agua-grande', 'Agua con gas': 'agua-gas', 'Rostoy 330 ml': 'rostoy', 'Latas 330 ml': 'lata', 'Monster': 'monster', 'Red Bull 250 ml': 'red-bull'}}.items():
    assert s in menu and (s in ('Menús', 'Extras') or len(l) == len(menu[s]['filas'])), s
    for n, r in l.items(): igual(r, fila(s, n)[0])
igual('salsa', fila('Extras', 'Salsa blanca')[0], cual='salsa-blanca'); igual('salsa', fila('Extras', 'Otras salsas')[0], cual='samurai')
for k in ('Pollo', 'Ternera'):
    for t, x, y in zip(('m', 'l-patatas', 'xl'), fila('Tacos franceses', k), (100, 100, 200)):
        igual('taco-frances', x, carne=k.lower(), tamano=t); igual('taco-frances', f'{cent(x) / 100 + y / 100:.2f}'.replace('.', ','), carne=k.lower(), tamano=t, **{'en-menu': 'menu-patatas'})
check('los precios de la app son los de la carta impresa, plato a plato', not malos, malos)
lin = lambda x: su("select comanda_linea('kebab',%s)", json.dumps(x))
def mala(x):
    try: su("select comanda_linea('kebab',%s)", json.dumps(x)); return ''
    except psycopg2.Error as e: return str(e).split('\n')[0]
l = lin({'ref': 'menu-kebab', 'n': 2, 'op': {'carne': ['ternera'], 'pan': ['pita'], 'bebida': ['sprite'], 'sin': ['cebolla', 'ketchup'], 'extras': ['queso', 'queso'], 'salsas': ['samurai']}})
check('menú de ternera con dos de queso y samurái: 7 + 2 + 1 = 10 €, y dos son 20 €', l['p'] == 1000 and l['i'] == 2000 and [x['t'] for x in l['op']] == ['Ternera', 'Pita', 'Sprite', 'Sin cebolla', 'Sin kétchup', 'Queso extra', 'Samurái'] and l['f'].endswith('menu-kebab-ternera-pita.webp'), l)
check('sin elegir el pan no se puede', 'falta elegir' in mala({'ref': 'kebab-pollo', 'n': 1})); check('dos panes para un kebab, tampoco', 'de más' in mala({'ref': 'kebab-pollo', 'n': 1, 'op': {'pan': ['pita', 'rollo']}}))
check('una opción inventada no entra', 'no válida' in mala({'ref': 'kebab-pollo', 'n': 1, 'op': {'pan': ['oro']}}) and 'no válida' in mala({'ref': 'kebab-pollo', 'n': 1, 'op': {'pan': ['pita'], 'regalo': ['x']}}))
check('ni cantidades raras', all('cantidad' in mala({**KP, 'n': n}) for n in (0, -3, 21, '1.5', None, 'x'))); check('el pack mix pide sus 3 latas', 'falta elegir' in mala({'ref': 'pack-mix', 'n': 1, 'op': {'pan': ['pita', 'rollo'], 'bebida': ['fanta', 'fanta']}}) and lin({'ref': 'pack-mix', 'n': 1, 'op': {'pan': ['pita', 'pita'], 'bebida': ['fanta', 'fanta', 'nestea']}})['p'] == 1999)

print('Pedir')
su("update negocios set suma_puntos=false, pedidos='no' where id='kebab'")
r = q(conn(usuario()), "select app_alta('Ana','600000001',true,false,null,'kebab')"); check('con todo apagado no se puede hacer cuenta del Kebab', 'error' in r)
su("update negocios set pedidos='llegar' where id='kebab'"); ana, ya = cliente('Ana', '600000001'); check('con los pedidos encendidos sí, aunque los puntos estén apagados', ya['nombre'] == 'Ana')
beto, _ = cliente('Beto', '600000002'); sup1, _ = cliente('Sonia', '600000003', 'supermercado')
sin = conn(usuario()); check('sin cuenta no se pide', pide(sin, [KP]).get('por') == 'cuenta'); check('con la cuenta del súper no se pide en el Kebab', pide(sup1, [KP]).get('por') == 'cuenta')
cl = uuid.uuid4(); p1 = pide(ana, [KP, KT], 1700, cl, nota='  sin   picante ')
check('pide: 5 + 2 × 6 = 17 €, con su número y su código', p1.get('total') == 1700 and p1['numero'] == 1 and re.fullmatch('P[A-Z2-9]{6}', p1['codigo']) and p1['articulos'] == 3 and p1['nota'] == 'sin picante' and p1['estado'] == 'recibido', p1)
check('si se corta internet y lo repite, es el mismo pedido', pide(ana, [KP, KT], 1700, cl)['id'] == p1['id'] and su("select count(*) from comandas") == 1)
check('otro no puede usar esa clave', 'no válido' in err(beto, "select app_comanda('kebab',%s,%s)", json.dumps([KP]), str(cl)))
check('el precio que manda el móvil no cuenta', pide(beto, [{**KP, 'p': 1, 'i': 1, 'precio': 1}], 1).get('por') == 'precio' and pide(beto, [{**KP, 'p': 1}])['total'] == 500)
check('cada uno ve solo los suyos', [x['id'] for x in q(ana, "select app_comandas()")] == [p1['id']] and q(beto, "select app_comanda_ver(%s)", p1['id']) is None and q(beto, "select count(*) from comandas") == 1)
check('otro no lo puede cancelar ni decir que ha llegado', 'no está' in err(beto, "select app_comanda_cancela(%s)", p1['id']) and 'no está' in err(beto, "select app_comanda_aqui(%s)", p1['id']))
check('nadie escribe pedidos por su cuenta', all('permission denied' in err(ana, s) for s in ("insert into comandas(negocio) values ('kebab')", "update comandas set total_cent=1", "delete from comandas")) and 'permission denied' in err(nadie, "select * from comandas"))
check('ni toca la carta', 'row-level security' in err(ana, "insert into cat_secciones(negocio,ref,nombre) values ('kebab','x','x')") and q(ana, "select count(*) from cat_productos") == 0 and 'permission denied' in err(nadie, "select * from cat_productos") and (q(ana, "with x as (update cat_productos set precio_cent=1 returning 1) select count(*) from x") == 0))
p2 = pide(ana, [KP]); check('dos pedidos a la vez, y el tercero no', p2['numero'] == 3 and pide(ana, [KP]).get('por') == 'limite'); check('lo cancela y puede pedir otro', q(ana, "select app_comanda_cancela(%s)", p2['id'])['estado'] == 'cancelado')
check('vacío, demasiadas líneas o demasiado caro, no', pide(ana, []).get('por') == 'vacio' and pide(ana, [KP] * 31).get('por') == 'vacio' and pide(ana, [{'ref': 'chuletas', 'n': 20}]).get('por') == 'maximo')
r = pide(ana, [KP, {'ref': 'no-existe', 'n': 1}]); check('si un plato ya no está, dice cuál', r.get('por') == 'linea' and r['linea'] == 1 and 'carta' in r['error'], r)
# muchos a la vez: ningún número repetido
gente = [cliente(f'C{i}', f'61000000{i}')[0] for i in range(8)]; res = []
hs = [threading.Thread(target=lambda c=c: res.append(pide(c, [KP]))) for c in gente]; [h.start() for h in hs]; [h.join() for h in hs]
check('ocho personas a la vez: ocho números distintos', len({r['numero'] for r in res}) == 8, res)

print('La tienda')
check('el cajero del súper no ve los pedidos del Kebab', 'sin permiso' in err(sara, "select caja_comandas('kebab')") and 'sin permiso' in err(sara, "select caja_comanda(%s,'cobrar')", p1['id']) and 'sin permiso' in err(ana, "select caja_comandas('kebab')") and 'permission denied' in err(nadie, "select caja_comandas('kebab')"))
t = q(oscar, "select caja_comandas('kebab')"); v = {x['id']: x for x in t['vivas']}
check('el del Kebab los ve con su nombre y teléfono', v[p1['id']]['nombre'] == 'Ana' and v[p1['id']]['telefono'] == '600000001' and len(v) == 10, len(v)); check('si no hay nada nuevo, contesta corto', q(oscar, "select caja_comandas('kebab',%s)", t['marca']) == {'marca': t['marca'], 'igual': True})
i = q(oscar, "select caja_identificar(%s,'kebab')", p1['codigo'].lower()); check('el lector entiende el QR del pedido, y solo en su tienda', i['tipo'] == 'pedido' and i['id'] == p1['id'] and q(sara, "select caja_identificar(%s)", p1['codigo'])['tipo'] == 'desconocido')
q(ana, "select app_comanda_aqui(%s)", p1['id']); check('el cliente dice que ya está y la tienda lo ve', 'aqui' in next(x for x in q(oscar, "select caja_comandas('kebab',%s)", t['marca'])['vivas'] if x['id'] == p1['id']))
r = caj(oscar, p1['id'], 'cobrar', 10); check('cobrado: pasa a cocina con su hora', r['estado'] == 'preparando' and r['cobrado'] and r['lista_para'])
check('cobrarlo dos veces no hace nada', caj(oscar, p1['id'], 'cobrar')['estado'] == 'preparando'); check('ya no lo puede cancelar el cliente', 'preparando' in err(ana, "select app_comanda_cancela(%s)", p1['id']))
check('con los puntos apagados no se apunta ninguna compra', su("select count(*) from movimientos") == 0)
check('no se puede saltar pasos ni inventarlos', 'desconocida' in err(oscar, "select caja_comanda(%s,'regalar')", p1['id']) and 'cobrado' in err(oscar, "select caja_comanda(%s,'no_viene')", p1['id']))
caj(oscar, p1['id'], 'listo'); check('listo, y el cliente lo ve', q(ana, "select app_comanda_ver(%s)", p1['id'])['estado'] == 'listo'); check('si se equivoca, puede volver atrás', caj(oscar, p1['id'], 'atras')['estado'] == 'preparando' and caj(oscar, p1['id'], 'listo')['estado'] == 'listo')
r = caj(oscar, p1['id'], 'entregar'); check('entregado', r['estado'] == 'entregado' and set(r['pasos']) >= {'recibido', 'preparando', 'listo', 'entregado'})
b = next(x for x in v.values() if x['nombre'] == 'Beto'); caj(oscar, b['id'], 'cancelar', None, 'No queda pan'); check('si lo cancela la tienda, el cliente ve por qué', q(beto, "select app_comanda_ver(%s)", b['id'])['motivo'] == 'No queda pan')

print('Agotado y pausa')
q(oscar, "select caja_agotado('kebab','ternera')"); a = q(nadie, "select app_catalogo('kebab')"); check('se acaba la ternera: sale en la carta y la versión cambia', a['agotados'] == ['ternera'] and a['version'] != cat['version'])
check('no deja pedir nada que la lleve', 'agotado' in mala(KT) and 'agotado' in mala({'ref': 'menu-kebab', 'n': 1, 'op': {'carne': ['ternera'], 'pan': ['pita'], 'bebida': ['fanta']}}) and lin({'ref': 'menu-kebab', 'n': 1, 'op': {'carne': ['pollo'], 'pan': ['pita'], 'bebida': ['fanta']}})['p'] == 600)
check('ni el mixto, que lleva las dos carnes', 'agotado' in mala({'ref': 'menu-kebab', 'n': 1, 'op': {'carne': ['mixto'], 'pan': ['pita'], 'bebida': ['fanta']}}) and 'agotado' in mala({'ref': 'kebab-mixto', 'n': 1, 'op': {'pan': ['pita'], 'bebida': ['fanta']}}))
TA = lambda t, m: mala({'ref': 'taco-frances', 'n': 1, 'op': {'carne': ['pollo'], 'tamano': [t], 'en-menu': [m]}}); era = [TA('l-patatas', 'solo'), TA('m', 'menu-patatas')]; q(oscar, "select caja_agotado('kebab','patatas')"); check('sin patatas tampoco sale el taco que las lleva, y el que no, sí', era == ['', ''] and 'agotado: L' in TA('l-patatas', 'solo') and 'agotado: En menú' in TA('m', 'menu-patatas') and TA('m', 'solo') == '' and TA('xl', 'solo') == ''); q(oscar, "select caja_agotado('kebab','patatas','no')")
q(oscar, "select caja_agotado('kebab','alitas')"); check('sin alitas no se puede pedir un pack que las lleva', 'agotado' in mala({'ref': 'pack-mix', 'n': 1, 'op': minimo(prod['pack-mix'])}) and 'agotado' in mala({'ref': 'pack-pollo', 'n': 1, 'op': minimo(prod['pack-pollo'])}) and mala(KP) == '')
su("update cat_agotados set hasta = hoy() - 1"); check('al día siguiente vuelve sola', mala(KT) == ''); q(oscar, "select caja_agotado('kebab','cebolla','siempre')"); check('sin cebolla se puede seguir pidiendo «sin cebolla»', mala({**KP, 'op': {'pan': ['pita'], 'sin': ['cebolla']}}) == '')
q(oscar, "select caja_agotado('kebab','cebolla','no')"); check('solo cosas de la carta, y solo en su tienda', 'no está' in err(oscar, "select caja_agotado('kebab','x; drop')") and 'sin permiso' in err(sara, "select caja_agotado('kebab','ternera')") and 'sin permiso' in err(ana, "select caja_agotado('kebab','ternera')"))
q(oscar, "select caja_comandas_pausa('kebab',true)"); check('en pausa no entran pedidos', pide(ana, [KP]).get('por') == 'pausa'); q(oscar, "select caja_comandas_pausa('kebab',false,25)"); check('y vuelve, con los minutos que diga', q(nadie, "select app_catalogo('kebab')")['pedidos'].get('minutos') == 25)
su("update staff set permisos=array['pedidos'] where user_id=%s", str(UB)); check('a un trabajador se le puede dejar solo con los pedidos', 'sin permiso' in err(oscar, "select caja_agotado('kebab','ternera')") and 'marca' in q(oscar, "select caja_comandas('kebab')")); su("update staff set permisos=null")

print('Hacerlo antes de que llegue')
su("update negocios set pedidos='antes', horas=null where id='kebab'"); d = pide(ana, [KP]); r = caj(oscar, d['id'], 'aceptar', 12); check('la tienda lo acepta y dice a qué hora', d['antes'] and r['estado'] == 'preparando' and 'cobrado' not in r and r['lista_para'])
caj(oscar, d['id'], 'listo'); check('no viene: queda apuntado', caj(oscar, d['id'], 'no_viene')['estado'] == 'no_recogido'); d = pide(ana, [KP]); caj(oscar, d['id'], 'aceptar'); caj(oscar, d['id'], 'no_viene')
d = pide(ana, [KP]); check('con dos sin recoger, el siguiente se prepara cuando llegue', d['antes'] is False); q(ana, "select app_comanda_cancela(%s)", d['id'])
hoy = su("select extract(isodow from now() at time zone 'Europe/Madrid')::int"); su("update negocios set horas=%s where id='kebab'", json.dumps({str(k): [] for k in range(1, 8)})); check('con la tienda cerrada no se puede mandar a preparar', pide(beto, [KP]).get('por') == 'cerrado')
ab = lambda h, t: su("select abierto(%s, %s::timestamp at time zone 'Europe/Madrid')", json.dumps(h), t); H = {'1': ['12:00-16:00', '19:00-00:30'], '2': []}
check('el horario entiende la medianoche', ab(H, '2026-12-28 12:00') and not ab(H, '2026-12-28 17:00') and ab(H, '2026-12-28 23:59') and ab(H, '2026-12-29 00:15') and not ab(H, '2026-12-29 00:30') and ab({}, '2026-12-28 12:00') is None)
check('un horario mal escrito no se guarda', 'horario' in err(jefe, "update negocios set horas='{\"1\":[\"de 12 a 4\"]}' where id='kebab'")); su("update negocios set horas=null where id='kebab'")
def viejo(i, x): su("set session_replication_role = replica"); su(f"update comandas set {x} where id=%s", i); su("set session_replication_role = origin")   # sin que la base ponga la hora de ahora
d = pide(ana, [KP]); caj(oscar, d['id'], 'aceptar', 12); viejo(d['id'], "cambio=now()-interval '7 hours', lista_para=now()+interval '30 minutes'"); a = next(x for x in q(ana, "select app_comandas()") if x['id'] == d['id'])['estado']; viejo(d['id'], "cambio=now()-interval '13 hours', lista_para=now()-interval '6 hours'")
check('uno aceptado por la mañana para la noche no se cierra solo; el que se quedó olvidado, sí', a == 'preparando' and next(x for x in q(ana, "select app_comandas()") if x['id'] == d['id'])['estado'] == 'cancelado', a)
d = pide(beto, [KP]); su("update comandas set creado=now()-interval '2 hours' where id=%s", d['id']); check('si la tienda no lo coge en 45 minutos, se cierra y se le dice', next(x for x in q(beto, "select app_comandas()") if x['id'] == d['id'])['estado'] == 'cancelado')

print('Puntos y cupones')
su("update negocios set pedidos='llegar', suma_puntos=true where id='kebab'"); eva, _ = cliente('Eva', '600000009'); d = pide(eva, [KT]); caj(oscar, d['id'], 'cobrar'); yo = q(eva, "select app_yo()")
check('con los puntos encendidos, cobrarlo los suma solo: 12 € = 12 puntos', yo['puntos'] == 12 and yo['movimientos'][0]['importe_cent'] == 1200); m = yo['movimientos'][0]['id']; tk = q(eva, "select app_ticket(%s)", m); check('y le sale el ticket con lo que pidió', tk and 'Kebab ternera' in json.dumps(tk), tk)
caj(oscar, d['id'], 'listo'); caj(oscar, d['id'], 'entregar'); check('entregarlo no los suma otra vez', q(eva, "select app_yo()")['puntos'] == 12)
d = pide(eva, [KP]); caj(oscar, d['id'], 'cobrar'); caj(oscar, d['id'], 'cancelar'); check('si se cancela ya cobrado, los puntos vuelven atrás', q(eva, "select app_yo()")['puntos'] == 12)
def vendido(): v = q(jefe, "select admin_ventas('kebab',30)"); return [v['vendido'], sum(x['c'] for x in v['dias'])]
for dev, como in ((None, 'entero'), (200, 'en parte')):   # se devolvió antes desde «Tarjetas» y después se cancela el pedido
    d = pide(eva, [KP]); caj(oscar, d['id'], 'cobrar'); t = 'app:' + d['codigo']; va = vendido(); L = q(oscar, "select caja_comandas('kebab')"); q(oscar, "select caja_devolucion(%s,%s,%s,'kebab')", t, dev, 'tj:' + t); L2 = q(oscar, "select caja_comandas('kebab',%s)", L['marca'])
    dv = [next(x for x in l.get('vivas', []) if x['id'] == d['id']).get('devuelto') for l in (L, L2)] if 'vivas' in L2 else 'no se entera'; check(f'la pantalla de la tienda sabe cuánto se le ha devuelto ya ({como})', dv == [None, dev or d['total']] and 'devuelto' not in q(eva, "select app_comanda_ver(%s)", d['id']), dv)
    check(f'y en las ventas del encargado se resta lo devuelto ({como})', vendido() == [x - (dev or d['total']) for x in va], [va, vendido()])
    a = q(eva, "select app_yo()")['puntos']; r = caj(oscar, d['id'], 'cancelar')
    check(f'si ya se había devuelto {como} desde Tarjetas, se puede cancelar: se devuelve solo lo que quede y los puntos acaban como antes de pedir', a == (12 if dev is None else 15) and r['estado'] == 'cancelado' and q(eva, "select app_yo()")['puntos'] == 12
        and su("select sum(importe_cent) from movimientos m where m.ticket = %s or m.origen = (select id from movimientos where ticket = %s and tipo = 'compra')", t, t) == 0, [a, q(eva, "select app_yo()")['puntos']])
def cupon(t, **k): return su("insert into ofertas(negocio,titulo,cupon,hasta,dto_tipo,dto_valor,dto_minimo,dto_producto,segmento,cliente_id) values ('kebab',%s,true,hoy()+5,%s,%s,%s,%s,%s,%s) returning id", t, k['tipo'], k['valor'], k.get('minimo', 0), k.get('producto'), k.get('segmento', 'todos'), k.get('cliente'))
o1 = cupon('2 € menos', tipo='importe', valor=200, minimo=1000); check('el cupón pide su mínimo', '10,00' in pide(eva, [KP], cupon=o1).get('error', '')); d = pide(eva, [KT], 1000, cupon=o1); check('y descuenta solo: 12 − 2 = 10 €', d.get('total') == 1000 and d['descuento'] == 200 and '2 € menos' in d['vale'], d)
check('el mismo cupón no vale en otro pedido a la vez', pide(eva, [KT], cupon=o1).get('por') == 'cupon'); q(eva, "select app_comanda_cancela(%s)", d['id']); d = pide(eva, [KT], cupon=o1); check('si cancela, lo recupera', d.get('total') == 1000, d)
caj(oscar, d['id'], 'cobrar'); caj(oscar, d['id'], 'entregar'); check('usado una vez, ya no', pide(eva, [KT], cupon=o1).get('por') == 'cupon' and q(eva, "select app_yo()")['puntos'] == 22)
o2 = cupon('10 %', tipo='porcentaje', valor=10); d = pide(eva, [KT], cupon=o2); check('un 10 %: 12 € se quedan en 10,80', d['total'] == 1080, d); q(eva, "select app_comanda_cancela(%s)", d['id'])
o3 = cupon('Patatas gratis', tipo='producto', valor=0, producto='patatas-fritas'); PF = {'ref': 'patatas-fritas', 'n': 2, 'op': {'salsas': ['samurai']}}
check('un producto gratis: hay que llevarlo, y sale gratis uno solo, sin sus extras', pide(eva, [KP], cupon=o3).get('por') == 'cupon' and pide(eva, [KP, PF], cupon=o3).get('total') == 500 + 600 - 200); [q(eva, "select app_comanda_cancela(%s)", x['id']) for x in q(eva, "select app_comandas()") if x['estado'] == 'recibido']
ide = su("select id from clientes where telefono='600000009'"); o4 = cupon('Solo para Eva', tipo='importe', valor=100, segmento='cliente', cliente=ide); ve = lambda c: {o['titulo'] for o in (q(c, "select coalesce(jsonb_agg(x),'[]') from app_ofertas() x"))}
check('un cupón para una persona solo lo ve ella', 'Solo para Eva' in ve(eva) and 'Solo para Eva' not in ve(beto) and 'Solo para Eva' not in ve(nadie) and pide(beto, [KP], cupon=o4).get('por') == 'cupon')
su("update clientes set ultima_compra=now()-interval '40 days' where telefono='600000002'"); cupon('Te echamos de menos', tipo='importe', valor=100, segmento='dormidos'); check('y uno para quien lleva un mes sin venir', 'Te echamos de menos' in ve(beto) and 'Te echamos de menos' not in ve(eva))
# un vale gastado en otro sitio, y uno que se activa cuando no debe
o5 = cupon('1 € menos', tipo='importe', valor=100); r = pide(eva, [KT], 999, cupon=o5); check('si el precio no cuadra, el cupón no se gasta ni se activa', r.get('por') == 'precio' and su("select count(*) from canjes where oferta_id=%s", o5) == 0, r)
d = pide(eva, [KT], 1100, cupon=o5); cod = su("select codigo from canjes where oferta_id=%s", o5); q(oscar, "select caja_entregar_canje(%s,'kebab')", cod); r = caj(oscar, d['id'], 'cobrar')
check('si ya lo gastó en el mostrador, la tienda ve el precio bueno antes de cobrar', '12,00' in r.get('aviso', '') and r['total'] == 1200 and 'cobrado' not in r and r['estado'] == 'recibido', r); r = caj(oscar, d['id'], 'cobrar'); check('y al volver a tocar, lo cobra', r['cobrado'] and r['total'] == 1200); caj(oscar, d['id'], 'cancelar')
nue, _ = cliente('Nuria', '600000010'); o6 = cupon('Tu primer pedido', tipo='porcentaje', valor=20, segmento='nuevos'); check('uno «para nuevos» vale ya en el primer pedido, y los demás no', pide(nue, [KT], cupon=o5).get('por') == 'cupon' and pide(nue, [KT], cupon=o6).get('total') == 960); [q(nue, "select app_comanda_cancela(%s)", x['id']) for x in q(nue, "select app_comandas()")]
o7 = cupon('Solo hoy', tipo='importe', valor=100); d = pide(eva, [KT], 1100, cupon=o7); su("update ofertas set hasta=hoy()-1 where id=%s", o7); r = caj(oscar, d['id'], 'cobrar')
check('un cupón que acaba hoy, en un pedido que se cobra pasadas las doce: se cobra lo que se le dijo', d['total'] == 1100 and r['cobrado'] and r['total'] == 1100 and 'aviso' not in r and pide(eva, [KT], cupon=o7).get('por') == 'cupon', r); caj(oscar, d['id'], 'cancelar')
rw = su("insert into recompensas(negocio,nombre,categoria,puntos,stock,producto) values ('kebab','Lata gratis','Bebidas',10,5,'lata') returning id"); LA = {'ref': 'lata', 'n': 1, 'op': {'bebida': ['nestea']}}
check('un premio se mete en el pedido', 'Añade' in pide(eva, [KP], premio=rw).get('error', '')); d = pide(eva, [KP, LA], premio=rw); check('la lata sale a 0 €', d.get('total') == 500, d); caj(oscar, d['id'], 'cobrar'); check('y al cobrarlo gasta los 10 puntos y suma los 5 de la compra', q(eva, "select app_yo()")['puntos'] == 22 - 10 + 5, q(eva, "select app_yo()")['puntos'])
pts = q(eva, "select app_yo()")['puntos']; st = su("select stock from recompensas where id=%s", rw); caj(oscar, d['id'], 'cancelar'); check('si se cancela con premio, le vuelven los puntos del premio', q(eva, "select app_yo()")['puntos'] == pts + 10 - 5 and su("select stock from recompensas where id=%s", rw) == st + 1, q(eva, "select app_yo()")['puntos'])
su("update staff set permisos=array['pedidos'] where user_id=%s", str(UB)); tj = su("select codigo from tarjetas t join clientes c on c.id=t.cliente_id where c.telefono='600000009'"); d = pide(eva, [KT]); r = caj(oscar, d['id'], 'cobrar')
check('un trabajador solo de pedidos cobra (y suma los puntos), pero no toca la caja de puntos', r['cobrado'] and q(eva, "select app_yo()")['puntos'] == pts + 10 - 5 + 12 and 'sin permiso' in err(oscar, "select caja_compra(%s,5000,'x1',0,'kebab')", tj) and 'sin permiso' in err(oscar, "select caja_identificar(%s,'kebab')", tj)); caj(oscar, d['id'], 'entregar'); su("update staff set permisos=null")
check('lo ahorrado en el Kebab: los 2 € del único cupón que ha gastado; lo que se canceló, con cupón o con premio, no cuenta', yo['ahorro_cent'] == 0 and q(eva, "select app_yo()")['ahorro_cent'] == 200, q(eva, "select app_yo()")['ahorro_cent'])
check('un cupón mal montado no se guarda', 'violates check' in err(jefe, "insert into ofertas(negocio,titulo,cupon,hasta,dto_tipo,dto_valor) values ('kebab','x',true,hoy_x(),'porcentaje',150)".replace('hoy_x()', "current_date+1")))

print('El encargado')
check('cambia un precio y sale al momento', q(jefe, "with x as (update cat_productos set precio_cent=550 where negocio='kebab' and ref='kebab-pollo' returning 1) select count(*) from x") == 1 and lin(KP)['p'] == 550); q(jefe, "update cat_productos set precio_cent=500 where negocio='kebab' and ref='kebab-pollo'")
q(jefe, "update cat_productos set rebaja_cent=450, rebaja_hasta=current_date+3 where negocio='kebab' and ref='kebab-ternera'"); z = {p['ref']: p for p in q(nadie, "select app_catalogo('kebab')")['productos']}
check('una rebaja: sale el de antes, y es el de verdad', z['kebab-ternera']['precio'] == 450 and z['kebab-ternera']['antes'] == 600 and lin(KT)['p'] == 450, z['kebab-ternera'])
su("update cat_precios set cent=600"); su("insert into cat_precios(producto_id,rebaja,desde,hasta,cent) select id,true,now()-interval '20 days',now()-interval '10 days',500 from cat_productos where negocio='kebab' and ref='kebab-ternera'"); check('si estuvo a 5 € hace diez días, el tachado es 5 € y no 6 €', {p['ref']: p for p in q(nadie, "select app_catalogo('kebab')")['productos']}['kebab-ternera']['antes'] == 500)
su("update cat_precios set desde=now()-interval '3 days' where rebaja and hasta>now()"); q(jefe, "update cat_productos set rebaja_hasta=current_date+9 where negocio='kebab' and ref='kebab-ternera'"); z = {p['ref']: p for p in q(nadie, "select app_catalogo('kebab')")['productos']}['kebab-ternera']; check('si se alarga la rebaja, sigue el mismo precio tachado', z['precio'] == 450 and z.get('antes') == 500, z)
su("update cat_productos set rebaja_desde=current_date-9, rebaja_hasta=current_date-1 where ref='kebab-ternera'"); check('al acabar la rebaja vuelve a su precio', lin(KT)['p'] == 600)
check('una rebaja más cara que el precio no se guarda', 'violates check' in err(jefe, "update cat_productos set rebaja_cent=900, rebaja_hasta=current_date+3 where ref='kebab-pollo'")); check('unas opciones mal puestas tampoco', 'grupo' in err(jefe, "update cat_productos set opciones='[\"nada\"]' where ref='kebab-pollo'") and 'opciones' in err(jefe, "update cat_productos set opciones='[{\"ref\":\"x\",\"nombre\":\"X\",\"opciones\":[]}]' where ref='kebab-pollo'") and 'precio' in err(jefe, "update cat_grupos set opciones='[{\"id\":\"a\",\"nombre\":\"A\",\"suma\":-100}]' where ref='extras'"))
check('y las que están bien, sí: el encargado añade una salsa y cambia un plato', q(jefe, "with x as (update cat_grupos set opciones=opciones || '[{\"id\":\"cheddar\",\"nombre\":\"Cheddar\",\"suma\":100}]' where negocio='kebab' and ref='salsas' returning 1) select count(*) from x") == 1 and lin({**KP, 'op': {'pan': ['pita'], 'salsas': ['cheddar']}})['p'] == 600 and q(jefe, "with x as (update cat_productos set opciones=opciones || '[{\"ref\":\"punto\",\"nombre\":\"El punto\",\"opciones\":[{\"id\":\"hecha\",\"nombre\":\"Hecha\"}]}]' where ref='hamburguesa-ternera' returning 1) select count(*) from x") == 1 and 'falta elegir' in mala({'ref': 'hamburguesa-ternera', 'n': 1}))
check('un cajero no cambia precios', q(oscar, "with x as (update cat_productos set precio_cent=1 returning 1) select count(*) from x") == 0 and 'administrador' in err(oscar, "select admin_ventas('kebab')"))
vt = q(jefe, "select admin_ventas('kebab',30)"); check('las ventas cuadran', vt['vendido'] == su("select sum(total_cent) from comandas where cobrado is not null and estado not in ('cancelado','no_recogido')") and vt['productos'][0]['n'] > 0 and vt['no_recogidos'] == 2, vt)
check('«más pedidos» no sale hasta que hay cinco personas distintas', q(nadie, "select app_catalogo('kebab')")['vendidos'] == []); [caj(oscar, r['id'], 'cobrar') for r in res]; su("update cat_versiones set vendidos_dia=null"); su("select cat_mira_vendidos('kebab')"); check('y con ellas, sí', q(nadie, "select app_catalogo('kebab')")['vendidos'][0] == 'kebab-pollo')
check('lo que cambia queda apuntado con quién', su("select count(*) from auditoria where usuario=%s and accion='UPDATE cat_productos'", str(UA)) >= 3)

print('Con el kiosco')
su("update negocios set suma_puntos=true, pedidos='llegar' where id='kebab'"); kike, yk = cliente('Kike', '600000021'); kata, yt = cliente('Kata', '600000022'); o8 = cupon('Del kiosco', tipo='importe', valor=100, segmento='nuevos'); rk = su("insert into recompensas(negocio,nombre,puntos,stock,producto) values ('kebab','Lata del kiosco',10,5,'lata') returning id"); su("update clientes set puntos=30 where telefono in ('600000021','600000022')")
ck = uuid.uuid4(); a1 = pide(kike, [KT], 1100, ck, cupon=o8); a2 = pide(kata, [KP]); a3 = pide(kata, [LA]); caj(oscar, a2['id'], 'aceptar', 12); era = su("select count(*) from comandas"); su("update negocios set pedidos='kiosco' where id='kebab'")
NO = {'error': 'Se pide y se paga en el kiosco del local.', 'por': 'apagado'}; mas = "select to_char(now()+interval '1 hour','YYYY-MM-DD\"T\"HH24:MI:SSOF')"
rs = [pide(kike, [KP]), pide(kike, [KP], 500, para=su(mas)), pide(kike, [KT], cupon=o8), pide(kike, [LA], premio=rk), pide(kata, [KP])]; check('no entra ningún pedido: ni para luego, ni con cupón, ni con premio', rs == [NO] * 5 and su("select count(*) from comandas") == era, rs)
check('ni por detrás: la tabla no se puede tocar', all('permission denied' in err(c, s) for c in (nadie, kike) for s in ("insert into comandas(negocio,numero,codigo,clave,lineas,total_cent) values ('kebab',99,'PAAAAAA',gen_random_uuid(),'[]',0)", "update comandas set estado='recibido'")) and pide(conn(usuario()), [KP]).get('por') == 'cuenta' and su("select count(*) from comandas") == era)
cat2 = q(nadie, "select app_catalogo('kebab')"); check('la carta se sigue viendo entera, y dice que se pide en el kiosco', len(cat2['productos']) == 53 and cat2['pedidos']['modo'] == 'kiosco')
check('un pedido de antes, si el móvil lo repite, es el mismo y no otro', pide(kike, [KT], 1100, ck, cupon=o8)['id'] == a1['id'] and su("select count(*) from comandas") == era)
check('los que quedaban a medias se ven, y el que nadie ha cogido se puede quitar (y le vuelve el cupón)', [x['estado'] for x in q(kata, "select app_comandas()")] == ['recibido', 'preparando'] and q(kike, "select app_comanda_cancela(%s)", a1['id'])['estado'] == 'cancelado' and su("select count(*) from canjes where oferta_id=%s and estado<>'anulado'", o8) == 0)
check('la tienda puede acabar el que tenía empezado', caj(oscar, a2['id'], 'listo')['estado'] == 'listo' and caj(oscar, a2['id'], 'entregar')['estado'] == 'entregado')
viejo(a3['id'], "creado=now()-interval '13 hours', cambio=now()-interval '13 hours'"); su("select limpia_tickets()"); check('y el que se queda olvidado se cierra solo esa noche', su("select estado from comandas where id=%s", a3['id']) == 'cancelado')
su("update negocios set pedidos='llegar' where id='kebab'"); a4 = pide(kata, [KP]); su("update negocios set pedidos='kiosco' where id='kebab'"); q(kata, "select app_borrar_cuenta()"); check('con uno a medias también se puede borrar la cuenta: se cancela y se queda sin nombre', su("select estado || coalesce(nombre,'') from comandas where id=%s", a4['id']) == 'cancelado', su("select estado || coalesce(nombre,'') from comandas where id=%s", a4['id']))
su("update negocios set pedidos='no' where id='kebab'"); r = pide(kike, [KP]); check('y con los pedidos quitados del todo, tampoco', r == {'error': 'Ahora no se puede pedir desde la app.', 'por': 'apagado'}, r); su("update negocios set pedidos='llegar' where id='kebab'"); check('si algún día se encienden, se vuelve a pedir', pide(kike, [KP]).get('total') == 500)

print('Borrar la cuenta y las copias')
antes = su("select md5(string_agg(t::text,'|' order by t::text)) from (select * from comandas) t"); su("select copias.hacer('prueba')"); su("delete from comandas where negocio='kebab'"); su("delete from cat_productos where ref='harira'")
su("select set_config('request.jwt.claim.role','service_role',false)"); su("select copias.recuperar()"); check('se borran los pedidos y un plato: la copia los devuelve iguales', su("select md5(string_agg(t::text,'|' order by t::text)) from (select * from comandas) t") == antes and su("select count(*) from cat_productos where ref='harira'") == 1)
n = su("select count(*) from comandas"); q(eva, "select app_borrar_cuenta()"); check('al borrar su cuenta, sus pedidos se quedan sin nombre y la venta sigue', su("select count(*) from comandas where nombre='Eva'") == 0 and su("select count(*) from comandas") == n); su("select copias.recuperar()"); check('y no vuelve aunque se recupere una copia', su("select count(*) from comandas where nombre='Eva' or cliente_id=%s", ide) == 0)
print(f'{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
