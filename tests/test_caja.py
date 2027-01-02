"""Pruebas de la caja unida a la app (008) y de las copias (009): socios que salen solos en la caja, tickets con sus productos, lo ahorrado, lo que suele llevar (011),
ofertas de la caja, alta sin tarjeta y recuperar una copia. Uso: sh tests/reset_db.sh && python3 tests/test_caja.py"""
import psycopg2, uuid, sys, json, time, os
DSN = "host=/tmp port=5499 user=postgres dbname=" + os.environ.get("BD", "club")
ok = fails = 0
def conn(uid=None, role='authenticated'):
    c = psycopg2.connect(DSN); cur = c.cursor(); cur.execute(f"set role {role}")
    cur.execute("select set_config('request.jwt.claim.sub', %s, false), set_config('request.jwt.claim.role', %s, false)", (str(uid or ''), role)); c.commit(); return c
def q(c, sql, *a):
    cur = c.cursor(); cur.execute(sql, a); r = cur.fetchone() if cur.description else None; c.commit(); return r[0] if r else None
def err(c, sql, *a):
    try: q(c, sql, *a); return ''
    except Exception as e: c.rollback(); return str(e).split('\n')[0]
def check(n, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', n)
    else: fails += 1; print('  FALLO', n, extra)

su = psycopg2.connect(DSN); su.autocommit = True
S = lambda sql, *a: q(su, sql, *a)
ids = {k: uuid.uuid4() for k in ('admin', 'cajero', 'ana', 'luis', 'eva', 'kike')}
for k, u in ids.items(): S("insert into auth.users values (%s,%s)", str(u), None if k in ('ana', 'luis', 'eva', 'kike') else k + '@x.es')
S("insert into staff values (%s,'Encargado','admin',null,true,now())", str(ids['admin']))
S("insert into staff values (%s,'Cajero','cajero','supermercado',true,now())", str(ids['cajero']))
A, C, ANA, LUIS, EVA, KIKE = (conn(ids[k]) for k in ('admin', 'cajero', 'ana', 'luis', 'eva', 'kike'))
T, ANON = conn(role='service_role'), conn(role='anon')
S("update reglas set centimos_por_tramo=500 where negocio='supermercado'"); S("update negocios set suma_puntos=true where id='kebab'")
ALTA = "select app_alta(%s,%s,true,%s,null,%s)"
def socios(desde=None, neg='supermercado', tope=300): return q(T, "select caja_socios(%s,%s,%s)", desde, neg, tope)
def viejo(sql, *a):   # como si hubiera pasado hace una hora: sin que salte «ha cambiado»
    cur = su.cursor(); cur.execute("set session_replication_role=replica"); cur.execute(sql, a); cur.execute("set session_replication_role=default")
def envejece(): viejo("update clientes set cambio = now() - interval '1 hour' where cambio > now() - interval '30 minutes'")

print('Los socios de la app, en la caja')
check('sin socios, la lista llega vacía', socios()['socios'] == [] and socios()['mas'] is False)
r = q(ANA, ALTA, 'Ana', '600111222', True, 'supermercado'); ta = r['tarjeta']
s = socios(); x = s['socios'][0]
check('quien se da de alta en la app sale en la caja, con su nombre y su teléfono', len(s['socios']) == 1 and x['nombre'] == 'Ana' and x['telefono'] == '600111222' and x['tarjeta'] == ta and x['app'] is True and x['puntos'] == 0, x)
check('y trae lo que la caja necesita para cobrarle', all(k in x for k in ('id', 'valor_punto_centimos', 'minimo_canje', 'paso_canje', 'canjeable_puntos', 'canjeable_cent', 'alta', 'antes', 'tipo')), x)
q(KIKE, ALTA, 'Kike', '600333444', False, 'kebab'); check('los del Kebab no salen en el súper, ni al revés', [y['nombre'] for y in socios()['socios']] == ['Ana'] and [y['nombre'] for y in socios(None, 'kebab')['socios']] == ['Kike'])
envejece(); d = socios()['hasta']; check('si nadie cambia, no se repite nada', socios(d)['socios'] == [], socios(d))
q(T, "select caja_compra(%s,5000,'c1:A1',0,'supermercado',0)", ta); y = socios(d)['socios']
check('50 € son 10 puntos, que valen 1 €, y la caja se entera', len(y) == 1 and y[0]['puntos'] == 10 and y[0]['puntos'] * y[0]['valor_punto_centimos'] == 100, y)
envejece(); d = socios()['hasta']; q(ANA, "select app_datos(p_nombre => 'Ana María', p_cumple => null)") if S("select proargnames[1]='p_nombre' from pg_proc where proname='app_datos'") else S("update clientes set nombre='Ana María' where telefono='600111222'")
check('si cambia sus datos, también', [y['id'] for y in socios(d)['socios']] == [x['id']])
P1, P2 = S("select codigo from tarjetas where estado='disponible' and serie='supermercado' order by codigo limit 1"), S("select codigo from tarjetas where estado='disponible' and serie='supermercado' order by codigo offset 1 limit 1")
r = q(T, "select caja_alta(%s,'Pepe','Ruiz','600555666',true,false)", P1); envejece(); d = socios()['hasta']
q(A, "select admin_tarjeta(%s,'sustituir',%s)", P1, P2); y = socios(d)['socios']
check('al cambiar de tarjeta llega la nueva y se sabe cuál era la de antes', len(y) == 1 and y[0]['tarjeta'] == P2 and y[0]['antes'] == [P1] and y[0]['app'] is False, y)
envejece(); d = socios()['hasta']; cod = q(C, "select caja_codigo_app(%s)", P2)['codigo']; r = q(LUIS, "select app_vincular('600555666',%s)", cod)
check('con las 6 cifras de la caja entra en la app, y la caja lo ve como socio de la app', r.get('nombre') == 'Pepe' and socios(d)['socios'][0]['app'] is True, r)
envejece(); d = socios()['hasta']; q(ANA, "select app_borrar_cuenta()"); y = socios(d)['socios']
check('quien se da de baja llega sin nombre ni teléfono, con su código, para que la caja lo borre', len(y) == 1 and y[0].get('baja') is True and y[0]['antes'] == [ta] and 'telefono' not in y[0] and 'nombre' not in y[0], y)
S("insert into clientes(nombre,telefono,club,acepta_datos) select 'Socio '||g,'7'||lpad(g::text,8,'0'),'supermercado',true from generate_series(1,707) g")
vistos, d, vueltas = [], None, 0
while True:
    s = socios(d); vistos += [y['id'] for y in s['socios'] if 'id' in y]; d = s['hasta']; vueltas += 1
    if not s['mas'] or vueltas > 9: break
check('707 socios más: llegan todos, de 300 en 300, sin repetir ni saltarse a nadie', vueltas == 3 and len(vistos) == len(set(vistos)) == S("select count(*) from clientes where club='supermercado' and baja is null"), (vueltas, len(vistos), len(set(vistos))))
viejo("update clientes set cambio = now() - interval '1 hour' where nombre like 'Socio %%'")
d, vistos, vueltas = None, [], 0
while True:
    s = socios(d, tope=100); vistos += [y['id'] for y in s['socios'] if 'id' in y]; d = s['hasta']; vueltas += 1
    if not s['mas'] or vueltas > 20: break
check('aunque 700 hayan cambiado en el mismo instante', len(vistos) == len(set(vistos)) == S("select count(*) from clientes where club='supermercado' and baja is null"), (vueltas, len(vistos)))
check('una marca que no se entiende trae a todos en vez de fallar', len(socios('zzz')['socios']) == 300 and len(socios("2026-13-45 99:00|x")['socios']) == 300 and len(socios("2026-99-45 99:00|00000000-0000-0000-0000-000000000000")['socios']) == 300)
check('solo la caja: ni un cliente, ni un cajero, ni alguien de fuera', all('permission denied' in err(c, "select caja_socios()") for c in (LUIS, C, ANON)))
S("delete from clientes where nombre like 'Socio %%'")

print('Alta en la caja sin tarjeta de plástico')
r = q(T, "select caja_alta('','Eva','','600 777 888',true,true,'supermercado')"); te = r['tarjeta']
check('se le da un código como los de la app', te[:3] == '962' and te[3] in '56789' and len(te) == 13, r)
check('y entra en la app con su teléfono y las 4 últimas cifras', q(EVA, "select app_vincular('600777888',%s)", te[-4:]).get('nombre') == 'Eva')
check('sin tarjeta y sin teléfono, no', 'teléfono' in err(T, "select caja_alta('','Sin','','',true,false)"))
check('sin permiso de sus datos, no', 'consentimiento' in err(T, "select caja_alta('','Sin','','600999000',false,false)"))
check('el mismo teléfono dos veces, no', 'ya tiene tarjeta' in err(T, "select caja_alta('','Otra','','600777888',true,false)"))
check('con tarjeta de plástico, como siempre', q(T, "select caja_alta(%s,'Paz','','600123123',true,false)", S("select codigo from tarjetas where estado='disponible' and serie='supermercado' order by codigo limit 1"))['nombre'] == 'Paz')

print('El ticket con sus productos')
# lo que manda la caja: 2 x 1,50 + 0,634 kg x 7,90 + 3 x 0,60 con 0,80 de oferta = 9,01; cupón de 0,51; 1,00 pagado con 10 puntos → 7,50
DET = {'n': '001-000123', 'codigo': '9800000001238', 'l': [{'n': 'Leche entera', 'q': 2, 'p': 150, 'i': 300}, {'n': 'Ternera', 'q': .634, 'kg': True, 'p': 790, 'i': 501}, {'n': 'Knor', 'q': 3, 'p': 60, 'i': 180, 'o': 80}],
       'cupon': 51, 'con_puntos': 100, 'total': 750, 'ahorro': 131, 'pago': 'efectivo', 'entrega': 1000, 'cambio': 250, 'iva': [{'t': 10, 'b': 682, 'c': 68}]}
tk = lambda t, d, c=T: q(c, "select caja_ticket(%s,%s)", t, json.dumps(d))
S("update clientes set puntos=60 where telefono='600777888'"); mal = lambda **k: json.dumps({**DET, **k})
check('si la compra no ha llegado todavía, la caja sabe que tiene que esperar', tk('c1:B1', DET) == {'ok': False, 'falta': True})
r = q(T, "select caja_compra(%s,850,'c1:B1',10,'supermercado',0)", te); m = S("select id from movimientos where ticket='c1:B1' and tipo='compra'")
check('no vale uno que no cuadra con lo que pagó', 'no cuadra' in err(T, "select caja_ticket('c1:B1',%s)", mal(total=700)) and 'no cuadra' in err(T, "select caja_ticket('c1:B1',%s)", mal(cupon=0)))
check('ni uno vacío, ni sin líneas, ni enorme', all(err(T, "select caja_ticket('c1:B1',%s)", x) for x in ('{}', '[]', '{"l":[]}', '{"l":{}}', mal(l=[{'n': 'x', 'q': 1, 'p': 1, 'i': 1}] * 401))))
check('entero y al céntimo, sí', tk('c1:B1', DET) == {'ok': True}); check('dos veces no se repite', tk('c1:B1', DET) == {'ok': True, 'repetido': True})
z = q(EVA, "select app_ticket(%s)", m)['detalle']; check('su dueña lo ve entero', {k: z[k] for k in DET} == DET, z)
y = [v for v in q(EVA, "select app_yo()")['movimientos'] if v['id'] == m][0]; check('y en la lista sale cuántos artículos lleva: 2 + 1 al peso + 3', y['articulos'] == 6, y)
check('nadie más lo puede ver', q(LUIS, "select app_ticket(%s)", m) == {} and 'permission denied' in err(ANON, "select app_ticket(%s)", m) and 'permission denied' in err(LUIS, "select count(*) from tickets") and 'permission denied' in err(LUIS, "select caja_ticket('c1:B1','{}')"))
fe = S("select id from clientes where telefono='600777888'")
check('el encargado sí ve el ticket, para dudas y devoluciones; el cajero no', {k: q(A, "select app_ticket(%s)", m)['detalle'][k] for k in DET} == DET and q(C, "select app_ticket(%s)", m) == {})
z = q(A, "select admin_ficha(%s)", fe); check('la ficha de un cliente: sus puntos, lo que valen, lo gastado y sus compras', z['telefono'] == '600777888' and z['puntos'] == S("select puntos from clientes where id=%s", fe) and z['valor_cent'] == z['puntos'] * 10 and z['app'] is True and z['compras'] == S("select count(*) from movimientos where cliente_id=%s and tipo='compra'", fe) and z['gastado_cent'] == S("select sum(importe_cent) from movimientos where cliente_id=%s and tipo in ('compra','devolucion')", fe) and [v['articulos'] for v in z['movimientos'] if v['id'] == m] == [6], z)
z = q(A, "select admin_hoy('supermercado')"); check('lo de hoy: los que se han apuntado, lo vendido y las últimas compras', z['socios'] == S("select count(*) from clientes where baja is null and club='supermercado'") and z['compras'] == S("select count(*) from movimientos where negocio='supermercado' and tipo='compra' and fecha >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'") and m in [v['id'] for v in z['ultimas']] and all(v['cliente_id'] and v['nombre'] for v in z['ultimas']) and 0 < len(z['altas']) <= 8, z)
z = q(A, "select admin_hoy('kebab')"); check('y lo del Kebab no se mezcla', all(S("select club from clientes where id=%s", v['id']) == 'kebab' for v in z['altas']) and m not in [v['id'] for v in z['ultimas']])
check('ni un cliente, ni un cajero, ni nadie de fuera ve el día ni las fichas', all(q(c, "select admin_hoy('supermercado')") is None and q(c, "select admin_ficha(%s)", fe) is None for c in (EVA, LUIS, C)) and all('permission denied' in err(ANON, x) for x in ("select admin_hoy('supermercado')", "select admin_ficha('%s')" % fe)))
q(T, "select caja_compra(%s,300,'c1:B2',0,'supermercado',0)", te); tk('c1:B2', {'l': [{'n': '  ' + 'Ñ' * 200, 'q': 1, 'p': 300, 'i': 300}], 'total': 300, 'pago': '<b>', 'n': 'x' * 99, 'codigo': 'malo', 'raro': 'no se guarda'})
z = q(EVA, "select app_ticket(%s)", S("select id from movimientos where ticket='c1:B2'"))['detalle']; check('lo que sobra o viene raro se quita, y el ticket queda', len(z['l'][0]['n']) == 80 and 'pago' not in z and 'codigo' not in z and 'raro' not in z and len(z['n']) == 20, z)
q(T, "select caja_devolucion('c1:B2',null,'c1:DV2','supermercado')"); y = [v for v in q(EVA, "select app_yo()")['movimientos'] if v['tipo'] == 'devolucion']; check('la devolución dice de qué compra es', len(y) == 1 and y[0]['origen'] == S("select id from movimientos where ticket='c1:B2' and tipo='compra'"), y)
check('lo ahorrado son los 0,80 de la oferta, los 0,51 del cupón y el 1,00 que pagó con puntos: 2,31 €, lo mismo que dice el papel de la caja', q(EVA, "select app_yo()")['ahorro_cent'] == 231)

print('Lo que se ha ahorrado este año')
def socia(nombre, tel): u = uuid.uuid4(); S("insert into auth.users values (%s,null)", str(u)); c = conn(u); return c, q(c, ALTA, nombre, tel, True, 'supermercado')['tarjeta']
def compra(tj, t, paga, oferta=0, cupon=0, puntos=0, nombres=('Arroz',), **mas):   # «paga» es lo que acaba pagando; el primer producto lleva todo el precio y cada punto son 10 céntimos
    q(T, "select caja_compra(%s,%s,%s,%s,'supermercado',0)", tj, paga + puntos * 10, t, puntos); i = paga + puntos * 10 + cupon + oferta
    return tk(t, {'l': [{'n': n, 'q': 1, 'p': 0 if k else i, 'i': 0 if k else i, 'o': 0 if k else oferta} for k, n in enumerate(nombres)], 'cupon': cupon, 'con_puntos': puntos * 10, 'total': paga, 'ahorro': oferta + cupon, **mas})
ROSA, tr = socia('Rosa', '600222111'); ah = lambda c=ROSA: q(c, "select app_yo()")['ahorro_cent']; devuelve = lambda t, cent, ref: q(T, "select caja_devolucion(%s,%s,%s,'supermercado')", t, cent, ref)
check('quien no ha comprado nada ve un 0, no un hueco', ah() == 0 and type(ah()) is int); S("update clientes set puntos=90 where telefono='600222111'")
compra(tr, 'r1', 500, oferta=80, cupon=50); compra(tr, 'r2', 1200); check('0,80 de oferta y 0,50 de cupón; la compra sin rebajas no suma: 1,30 €', ah() == 130, ah())
compra(tr, 'r3', 900, oferta=20, puntos=10); check('0,20 de oferta y 1 € con 10 puntos: 2,50 €', ah() == 250, ah())
q(T, "select caja_compra(%s,1500,'r4',20,'supermercado',0)", tr); check('una caja que no manda el ticket: cuentan los 2 € que pagó con puntos: 4,50 €', ah() == 450, ah())
compra(tr, 'r5', 300, ahorro=-70); check('un ticket con el ahorro en negativo no quita nada', S("select t.detalle->>'ahorro' from tickets t join movimientos m on m.id=t.movimiento_id where m.ticket='r5'") == '-70' and ah() == 450, ah())
compra(tr, 'r6', 300, cupon=30, ahorro=0); check('si el ticket solo dice el cupón, cuenta el cupón: 4,80 €', ah() == 480, ah())
devuelve('r1', 200, 'dr1'); check('si devuelve una parte, lo ahorrado se queda', ah() == 480, ah())
devuelve('r3', 400, 'dr3'); a = ah(); devuelve('r3', None, 'dr3b'); check('si acaba devolviéndola entera, ya no cuenta: 4,80 − 1,20 = 3,60 €', [a, ah()] == [480, 360], [a, ah()])
compra(tr, 'r7', 0, puntos=10); a = ah(); devuelve('r7', None, 'dr7'); check('tampoco la que pagó entera con puntos y devuelve', [a, ah()] == [460, 360], [a, ah()])
compra(tr, 'r8', 700, oferta=40, puntos=10); a = [ah()]
for seg in (0, 1): viejo("update movimientos set fecha = date_trunc('year', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid' - make_interval(secs => %s) where ticket='r8'", seg); a.append(ah())
check('el año empieza el 1 de enero a las 00:00 de aquí: la de esa hora cuenta; la de un segundo antes, no', a == [500, 500, 360], a)
check('lo de cada uno es suyo', ah(EVA) == 231 and ah(LUIS) == 0, [ah(EVA), ah(LUIS)])

print('Quien compra casi todos los días')
PILAR, tp = socia('Pilar', '600222444'); compra(tp, 'p0', 400, nombres=('La primera',))
for k in range(1, 150): q(T, "select caja_compra(%s,500,%s,0,'supermercado',0)", tp, f'p{k}')
y = [v['id'] for v in q(PILAR, "select app_yo()")['movimientos'] if v['tipo'] == 'compra']; check('con 150 compras le llegan las 150, y la primera se abre', len(y) == 150 and q(PILAR, "select app_ticket(%s)", y[-1])['detalle']['l'][0]['n'] == 'La primera', len(y))

print('Lo que suele llevar, para su lista')
NORA, tn = socia('Nora', '600222333'); hab = lambda c=NORA: q(c, "select app_habituales()"); check('sin compras, la lista llega vacía', hab() == [] and hab(conn(uuid.uuid4())) == [])
compra(tn, 'n1', 900, nombres=('Leche  Entera', 'leche entera', 'Té verde', 'Pan', 'Pan', 'Bolsas de basura', 'Bolsa', '', 'BAZAR', 'Alimentación')); check('lo que solo sale en un ticket no es costumbre, aunque lleve dos', hab() == [], hab())
compra(tn, 'n2', 900, nombres=(' LECHE ENTERA', 'Bolsas  de basura', 'TE VERDE', 'Bolsa grande', '', 'Huevos')); compra(tn, 'n3', 900, nombres=('Leche entera', 'BOLSA', 'Producto', 'Té  Verde', 'BAZAR', 'ALIMENTACIÓN'))
check('lo que sale en dos tickets o más, de más a menos, una vez cada cosa y escrito como en el último; ni la bolsa de la caja ni lo que se cobró sin decir qué era', hab() == [{'n': 'Leche entera', 'veces': 3}, {'n': 'Té Verde', 'veces': 3}, {'n': 'Bolsas de basura', 'veces': 2}], hab())
viejo("update tickets set creado = now() - interval '6 months 1 day' where movimiento_id = (select id from movimientos where ticket='n2')"); check('lo de hace más de 6 meses ya no cuenta', [[x['n'], x['veces']] for x in hab()] == [['Leche entera', 2], ['Té Verde', 2]], hab())
for t in ('n4', 'n5'): compra(tn, t, 900, nombres=[f'Cosa {k}' for k in range(20)])
check('como mucho, 12', len(hab()) == 12, len(hab())); check('y lo de los demás no sale', hab(EVA) == [] and [x['n'] for x in hab(ROSA)] == ['Arroz'], [hab(EVA), hab(ROSA)])

print('Lo viejo se borra solo')
S("update tickets set creado = now() - interval '25 months' where movimiento_id=%s", m); check('a los 24 meses se borra el detalle; la compra se queda', S("select limpia_tickets()") == 1 and q(EVA, "select app_ticket(%s)", m) == {} and S("select count(*) from movimientos where id=%s", m) == 1)
check('nadie de fuera puede lanzar esa limpieza', all(err(c, "select limpia_tickets()") for c in (LUIS, C, ANON)))

print('Las ofertas de la caja')
OF = [{'ref': 'visor:o01', 'titulo': 'Yerba Kurupí', 'cantidad': '2 unidades', 'precio_ahora': '9 €', 'etiqueta': 'Nuevo', 'foto': 'aaaaaa'}, {'ref': 'oferta:x', 'titulo': 'Knor', 'cantidad': '3 unidades', 'precio_ahora': '1 €'},
      {'ref': 'visor:o02', 'titulo': 'Aceite', 'precio_ahora': '7 €', 'precio_antes': '9 €', 'solo_socios': True, 'hasta': '2099-01-01', 'foto': 'bbbbbb'}]
ofe = lambda l, c=T: q(c, "select caja_ofertas(%s)", json.dumps(l)); app = lambda c=EVA: [z[0] for z in (lambda cur: (cur.execute("select caja_ref from app_ofertas() where caja_ref is not null"), cur.fetchall())[1])(c.cursor())]
mano = S("select count(*) from ofertas where activa and negocio='supermercado'"); r = ofe(OF)
check('la caja las manda y se le dice de cuáles falta la foto', r == {'en_la_app': 0, 'manda_foto': ['visor:o01', 'visor:o02'], 'sin_foto': ['visor:o01', 'oferta:x', 'visor:o02']}, r)
check('sin foto no sale ninguna en la app', app() == [])
q(T, "select caja_oferta_foto('visor:o02','bbbbbb','https://x/b.jpg')"); q(T, "select caja_oferta_foto('visor:o01','aaaaaa','https://x/a.jpg')")
check('con foto salen, en el orden de la caja', app() == ['visor:o01', 'visor:o02'] and app(ANON) == ['visor:o01', 'visor:o02'], app())
n0 = S("select count(*) from auditoria"); r = ofe(OF); check('mandar lo mismo otra vez no pide fotos ni llena el historial', r['manda_foto'] == [] and r['en_la_app'] == 2 and S("select count(*) from auditoria") == n0, r)
S("update ofertas set foto_url='https://x/puesta-a-mano.jpg' where caja_ref='oferta:x'"); r = ofe(OF); check('la foto que se pone en Gestión se queda', r['en_la_app'] == 3 and r['sin_foto'] == [] and S("select foto_url from ofertas where caja_ref='oferta:x'") == 'https://x/puesta-a-mano.jpg', r)
r = ofe([{**OF[0], 'precio_ahora': '8 €', 'foto': 'cccccc'}, OF[2]]); check('cambiar el precio o la foto en la caja lo cambia en la app', r['manda_foto'] == ['visor:o01'] and S("select precio_ahora from app_ofertas() where caja_ref='visor:o01'") == '8 €', r)
check('la que se quita en la caja deja de verse, sin borrarse', 'oferta:x' not in app() and S("select count(*) from ofertas where caja_ref='oferta:x'") == 1)
ofe(OF); check('y si vuelve, vuelve', 'oferta:x' in app()); check('las que se ponen a mano en Gestión no se tocan', S("select count(*) from ofertas where activa and negocio='supermercado' and caja_ref is null") == mano)
r = ofe([OF[0], OF[0], {'ref': ''}, {'ref': 'z'}, {'ref': 'y', 'titulo': 'Sin precio'}]); check('repetidas o a medias no rompen nada', S("select count(*) from ofertas where activa and caja_ref is not null") == 1, r)
ofe(OF); S("update ofertas set oculta=true where caja_ref='visor:o01'"); r = ofe(OF); check('la que el encargado no quiere en la app no sale, aunque la caja la mande', 'visor:o01' not in app() and 'visor:o01' not in app(ANON) and 'oferta:x' in app() and r['en_la_app'] == 2 and r['sin_foto'] == [], (app(), r))
ofe(OF[1:]); ofe(OF); check('y si la quita en la caja y la vuelve a poner, sale', 'visor:o01' in app(), app())
MAS = lambda n: {'ref': 'oferta:' + n, 'titulo': n, 'precio_ahora': '3 €', 'foto': n}; S("update negocios set ofertas_caja=null where id='supermercado'"); S("update ofertas set oculta=true where caja_ref='visor:o01'"); ofe(OF + [MAS('una')]); q(T, "select caja_oferta_foto('oferta:una','una','https://x/u.jpg')")
check('la primera vez que manda la caja solo salen las que eligió el encargado', 'oferta:una' not in app() and 'visor:o01' not in app() and 'oferta:x' in app(), app())
ofe(OF + [MAS('una'), MAS('dos')]); q(T, "select caja_oferta_foto('oferta:dos','dos','https://x/d.jpg')"); check('desde ahí, las que pone nuevas salen solas', 'oferta:dos' in app() and 'oferta:una' not in app(), app()); S("update ofertas set oculta=false where caja_ref='visor:o01'"); ofe([OF[0]])
check('una lista que no es una lista, no', all(err(T, "select caja_ofertas(%s)", z) for z in ('{}', 'null', '"a"', json.dumps([OF[0]] * 301))) and S("select count(*) from ofertas where activa and caja_ref is not null") == 1)
check('la lista vacía las quita todas', ofe([])['en_la_app'] == 0 and app() == []); ofe(OF)
check('solo la caja las puede mandar', all('permission denied' in err(c, "select caja_ofertas('[]')") and 'permission denied' in err(c, "select caja_oferta_foto('visor:o01','a','b')") for c in (LUIS, C, ANON)))
# solo el fin de semana: se cambia el día de la base, y se deja como estaba
hoy_ = lambda d: S("create or replace function hoy() returns date language sql stable as $$ select %s $$; select 1" % (f"'{d}'::date" if d else "(now() at time zone 'Europe/Madrid')::date"))
def dia_(d): hoy_(d); r = (set(app()), set(app(ANON))); hoy_(None); return r
S("update ofertas set desde='2026-12-01' where caja_ref is not null"); S("update ofertas set siempre=true where caja_ref='visor:o01'"); TODAS = set(app()); SIN = dia_('2027-01-04')
S("update negocios set ofertas_finde=true where id='supermercado'"); F = {d: dia_('2027-01-' + d) for d in ('01', '02', '03', '04', '07')}
check('ofertas solo el fin de semana: viernes, lunes y jueves solo salen las de todos los días; sábado y domingo, todas', SIN == (TODAS, TODAS) and len(TODAS) > 1 and all(F[d] == ({'visor:o01'}, {'visor:o01'}) for d in ('01', '04', '07')) and all(F[d] == (TODAS, TODAS) for d in ('02', '03')), (TODAS, SIN, F))
q(T, "select caja_ofertas(%s)", json.dumps(OF)); check('la caja las manda otra vez y la de todos los días lo sigue siendo', S("select siempre from ofertas where caja_ref='visor:o01'") is True)
k_ = S("insert into ofertas(negocio,titulo,cupon,foto_url,desde) values ('supermercado','Cupón de entre semana',true,'x.webp','2026-12-01') returning id"); hoy_('2027-01-04'); ve_ = S("select count(*) from app_ofertas() where id=%s", k_); hoy_(None); S("delete from ofertas where id=%s", k_)
check('los cupones salen también entre semana, y el Kebab no cambia', ve_ == 1 and S("select not ofertas_finde from negocios where id='kebab'") is True); S("update negocios set ofertas_finde=false where id='supermercado'"); S("update ofertas set siempre=false")
S("update ofertas set hasta = current_date - 1 where caja_ref='visor:o02'"); check('pasada su fecha, se quita sola', 'visor:o02' not in app())

print('Las copias y volver atrás')
foto = lambda: S("""select md5(concat((select string_agg(t::text,'|' order by codigo) from tarjetas t), (select string_agg((to_jsonb(c) - 'cambio')::text,'|' order by id) from clientes c), (select string_agg(m::text,'|' order by id) from movimientos m),
  (select string_agg(k::text,'|' order by codigo) from canjes k), (select string_agg(o::text,'|' order by id) from ofertas o), (select string_agg(x::text,'|' order by movimiento_id) from tickets x), (select string_agg(a::text,'|' order by user_id) from accesos a), (select string_agg(r::text,'|' order by negocio) from reglas r)))""")
q(T, "select caja_compra(%s,6000,'c1:Z1',0,'supermercado',0)", te); tk('c1:Z1', {'l': [{'n': 'Arroz', 'q': 1, 'p': 6000, 'i': 6000}], 'total': 6000})
k1 = q(A, "select admin_copia_ahora()"); f1 = foto(); check('el encargado hace una copia desde Gestión', k1 >= 1); check('si nada cambia no se guarda otra', q(A, "select admin_copia_ahora()") == k1)
check('nadie más llega a las copias', all(err(c, z) for c in (LUIS, C, ANON) for z in ("select admin_copias()", "select admin_copia_ahora()", "select admin_recuperar(1)", "select copias.hacer()", "select count(*) from copias.copia", "select caja_copia()")))
viejo("delete from tickets"); viejo("delete from accesos"); viejo("delete from canjes"); viejo("delete from movimientos"); viejo("update tarjetas set cliente_id=null, estado='disponible'"); viejo("delete from clientes"); viejo("delete from ofertas"); viejo("delete from tarjetas")
check('se borra todo: clientes, tarjetas, compras, tickets y ofertas', S("select (select count(*) from clientes)+(select count(*) from tarjetas)+(select count(*) from movimientos)+(select count(*) from ofertas)") == 0)
t0 = time.time(); r = q(A, "select admin_recuperar(%s,false)", k1); t1 = time.time() - t0
check(f'y vuelve todo, igual que estaba, en {t1:.1f} segundos', foto() == f1 and t1 < 30, r)
check('sus dueños siguen dentro de la app, con sus puntos y su ticket', q(EVA, "select app_yo()")['puntos'] == S("select puntos from clientes where telefono='600777888'") and 'detalle' in q(EVA, "select app_ticket(%s)", S("select id from movimientos where ticket='c1:Z1'")))
envejece(); d = socios()['hasta']; q(A, "select admin_recuperar(%s,false)", k1); check('la caja vuelve a recibir a todos', len(socios(d)['socios']) >= S("select count(*) from clientes where club='supermercado' and baja is null"))
r = q(T, "select caja_compra(%s,5000,'c1:Z2',0,'supermercado',0)", te); check('y se puede seguir cobrando, con números de compra nuevos', r['puntos_ganados'] == 10 if 'puntos_ganados' in r else r.get('ok', True), r)
f2 = foto(); q(A, "select admin_recuperar(%s,false)", k1); check('recuperar «lo que falte» no toca lo de después de la copia', foto() == f2)
q(A, "select admin_recuperar(%s,true)", k1); check('«todo como estaba» lo deja como en la copia', foto() == f1)
ult = [z for z in q(A, "select admin_copias()") if z['motivo'] == 'antes de recuperar'][0]; q(A, "select admin_recuperar(%s,true)", ult['id']); check('y eso también se puede deshacer', foto() == f2)
q(EVA, "select app_borrar_cuenta()"); q(A, "select admin_recuperar(%s,true)", k1)
check('quien se dio de baja no vuelve, ni con una copia de antes', S("select count(*) from clientes where telefono='600777888'") == 0 and S("select count(*) from clientes where nombre='Eva'") == 0 and S("select count(*) from tickets t join clientes c on c.id=t.cliente_id where c.baja is not null") == 0)
c = q(T, "select caja_copia()"); check('la caja se lleva la copia del día, con todo', len(c['datos']['clientes']) == S("select count(*) from clientes") and len(c['datos']['tarjetas']) == S("select count(*) from tarjetas") and c['filas']['movimientos'] == S("select count(*) from movimientos"))
check('los códigos de 6 cifras y los intentos no van en la copia', 'codigos_app' not in c['datos'] and 'intentos_vincular' not in c['datos'])
f3 = foto(); json.dump({'state': {}, 'club': c}, open('/tmp/club-copia-prueba.json', 'w')); print('huella', f3)
S("update copias.copia set hecha = now() - make_interval(days => 40) where id = %s", k1); S("insert into copias.copia(motivo,huella,filas,datos,hecha) select 'v'||g, g::text, '{}', '{}', now() - make_interval(hours => 30 + g) from generate_series(1,100) g")
S("update clientes set nombre=nombre||'.' where telefono='600555666'"); S("select copias.hacer()")
n = S("select count(*) from copias.copia where hecha < now() - interval '24 hours'"); check('se guardan las de hoy y una por día, 30 días', S("select count(*) from copias.copia where id=%s", k1) == 0 and 4 <= n <= 6, n)
print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
