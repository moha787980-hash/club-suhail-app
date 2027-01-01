"""Pruebas del club de puntos (migración 006): los dos clubes, alta desde el móvil, premios que caducan, cupones,
devoluciones, regalos, caducidad y permisos. Uso: sh tests/reset_db.sh && python3 tests/test_club.py"""
import psycopg2, uuid, threading, sys, datetime, os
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
ids = {k: uuid.uuid4() for k in ('admin', 'csuper', 'ckebab', 'ana', 'ana_k', 'luis', 'malo')}
for k, u in ids.items(): S("insert into auth.users values (%s,%s)", str(u), k + '@x.es')
S("insert into staff values (%s,'Encargado','admin',null,true,now())", str(ids['admin']))
S("insert into staff values (%s,'Irene','cajero','supermercado',true,now())", str(ids['csuper']))
S("insert into staff values (%s,'Oscar','cajero','kebab',true,now())", str(ids['ckebab']))
A, CS, CK, ANA, ANAK, LUIS, MALO = (conn(ids[k]) for k in ('admin', 'csuper', 'ckebab', 'ana', 'ana_k', 'luis', 'malo'))
T, ANON = conn(role='service_role'), conn(role='anon')
check('reglas de salida: Kebab 1 punto por euro, súper cada 5 €, sin bienvenida', S("select string_agg(negocio||centimos_por_tramo||'/'||puntos_por_tramo||'/'||puntos_bienvenida,' ' order by negocio) from reglas") == 'kebab100/1/0 supermercado500/1/0')
S("update reglas set centimos_por_tramo=100 where negocio='kebab'")  # números redondos para las cuentas de abajo
S("update reglas set centimos_por_tramo=1000, puntos_bienvenida=2, puntos_cumple=5 where negocio='supermercado'")  
alta = "select app_alta(%s,%s,true,%s,%s,%s,%s)"
pts = lambda t: S("select puntos from clientes c join tarjetas t on t.cliente_id=c.id where t.codigo=%s", t)

print('Alta desde el móvil')
r = q(ANAK, alta, 'Ana', '600111222', True, None, 'kebab', None); check('el club del Kebab está cerrado hasta que se encienda', 'abierto' in r.get('error', ''), r)
S("update negocios set suma_puntos=true where id='kebab'")
r = q(ANA, alta, 'Ana', '+34 600 111 222', True, '03-15', 'supermercado', None); ts = r.get('tarjeta', '')
check('súper: tarjeta 962 que no choca con las de plástico', ts[:3] == '962' and ts[3] in '56789' and len(ts) == 13, r)
check('su cifra de control es buena', sum(int(x) * (3 if i % 2 else 1) for i, x in enumerate(ts)) % 10 == 0)
check('la bienvenida espera a la primera compra', r['puntos'] == 0 and r['bienvenida_pendiente'] == 2, r)
r = q(ANAK, alta, 'Ana', '600111222', True, None, 'kebab', None); tk = r.get('tarjeta', ''); check('el mismo teléfono abre otra cuenta, aparte, en el Kebab', tk[:3] == '963', r)
r = q(LUIS, alta, 'Luis', '600111222', False, None, 'supermercado', None); check('teléfono repetido en el mismo club, no', 'ya tiene tarjeta' in r.get('error', ''), r)
r = q(ANA, alta, 'Otra', '600999888', False, None, 'supermercado', None); check('un móvil, una cuenta', 'ya tiene una cuenta' in r.get('error', ''), r)
check('sin permiso de datos, no', 'permiso' in q(MALO, "select app_alta('Malo','611111111',false)")['error'])
check('nombre, teléfono y cumpleaños se revisan', all('error' in q(MALO, "select app_alta(%s,%s,true,false,%s)", *x) for x in [('M', '611111111', None), ('Malo', '123', None), ('Malo', '611111111', '13-40')]))
S("insert into tarjetas(codigo,serie) values ('9631111111119','kebab'),('9621111111111','supermercado')")
r = q(LUIS, alta, 'Luis', '622222222', False, None, 'kebab', '9631111111119'); check('Kebab: se da de alta con su tarjeta de plástico', r.get('tarjeta') == '9631111111119', r)
r = q(MALO, alta, 'Malo', '633333333', False, None, 'supermercado', '9621111111111'); check('las del súper no se activan desde el móvil', 'error' in r, r)
check('sin sesión no se puede', err(ANON, alta, 'X Y', '644444444', False, None, 'kebab', None) != '')

print('Los dos clubes, separados')
check('la caja del súper no conoce la tarjeta del Kebab', q(CS, "select caja_identificar(%s)", tk)['tipo'] == 'desconocido')
check('la del Kebab no conoce la del súper', q(CK, "select caja_identificar(%s,'kebab')", ts)['tipo'] == 'desconocido')
check('un cajero no usa la caja del otro', 'sin permiso' in err(CS, "select caja_identificar(%s,'kebab')", tk) and 'sin permiso' in err(CK, "select caja_compra(%s,1000,'x')", ts))
check('no suma en el otro negocio', 'no válida' in err(A, "select caja_compra(%s,1000,'x',0,'kebab')", ts))
check('ofertas: cada uno ve las suyas', q(ANAK, "select bool_and(negocio='kebab') and count(*)>0 from app_ofertas()") and q(ANA, "select bool_and(negocio<>'kebab') and count(*)>0 from app_ofertas()"))
check('entrar: el teléfono del súper no abre el Kebab', 'error' in q(MALO, "select app_vincular('600111222',%s,'kebab')", ts[-4:]) and 'nombre' in q(MALO, "select app_vincular('600111222',%s,'kebab')", tk[-4:]))
S("delete from accesos where user_id=%s", str(ids['malo'])); S("delete from intentos_vincular")

print('Sumar')
r = q(CK, "select caja_compra(%s,1000,'K1',0,'kebab')", tk); check('Kebab: 10 € son 10 puntos, que valen 1 €', r['ganados'] == 10 and r['cliente']['canjeable_cent'] == 100, r)
r = q(CS, "select caja_compra(%s,2500,'S1')", ts); check('súper: 25 € son 2 puntos, más 2 de bienvenida', r['ganados'] == 2 and r['regalo'] == 2 and r['cliente']['puntos'] == 4 and r['cliente']['resto_cent'] == 500, r)
r = q(CS, "select caja_compra(%s,2500,'S1')", ts); check('el mismo ticket no suma otra vez', r['repetido'] and pts(ts) == 4, r)
res = []
def a_la_vez(sql, *a):
    c = conn(ids['admin'])
    try: res.append(q(c, sql, *a))
    except Exception as e: res.append(str(e))
def dos(sql, *a):
    res.clear(); th = [threading.Thread(target=a_la_vez, args=(sql, *a)) for _ in range(4)]; [t.start() for t in th]; [t.join() for t in th]
dos("select caja_compra(%s,1000,'K2',0,'kebab')", tk); check('el mismo ticket 4 veces a la vez suma una', pts(tk) == 20 and sum(not x['repetido'] for x in res) == 1, res)
hoy = S("select hoy()")
OTRO = '06-15' if hoy.strftime('%m-%d') == '01-01' else '01-01'  # un cumpleaños que no sea el de hoy
S("update reglas set fechas_dobles=jsonb_build_object(%s,2) where negocio='kebab'", str(hoy))
r = q(CK, "select caja_compra(%s,1000,'K3',0,'kebab')", tk); check('día de puntos dobles', r['ganados'] == 20, r)
S("update reglas set fechas_dobles='{}' where negocio='kebab'")
check('Caja Suhail (la de siempre) sigue sumando', q(T, "select caja_compra(%s,1000,'super-caja-1:abc')", ts)['ganados'] == 1)
p = q(ANAK, "select app_pulso()"); check('el móvil se entera al momento', p['puntos'] == 40, p)

print('Premios')
q(A, "insert into recompensas(negocio,nombre,puntos,stock) values ('kebab','Patatas',15,2) returning id"); pat = S("select id from recompensas where nombre='Patatas'")
S("insert into recompensas(negocio,nombre,puntos,stock) values ('kebab','Kebab de pollo',30,5)"); keb = S("select id from recompensas where nombre='Kebab de pollo'")
check('no puede pedir premios del otro club', 'no disponible' in err(ANA, "select app_canjear(%s)", pat))
k = q(ANAK, "select app_canjear(%s)", pat); check('sale un código de 6 letras que dura minutos', len(k['codigo']) == 6 and 590 < k['segundos'] <= 600, k)
check('pedirlo dos veces da el mismo código', q(ANAK, "select app_canjear(%s)", pat)['codigo'] == k['codigo'])
check('no puede pedir dos premios con los mismos puntos', 'otro premio' in err(ANAK, "select app_canjear(%s)", keb))
check('al pasar su tarjeta, la caja ve el premio pedido', q(CK, "select caja_identificar(%s,'kebab')", tk)['cliente']['listos'][0]['codigo'] == k['codigo'])
check('la caja del súper no puede darlo', 'sin permiso' in err(CS, "select caja_entregar_canje(%s)", k['codigo']))
dos("select caja_entregar_canje(%s)", k['codigo']); check('4 veces a la vez: se entrega una', sum(x['ok'] for x in res) == 1 and pts(tk) == 25 and S("select stock from recompensas where id=%s", pat) == 1, res)
k = q(ANAK, "select app_canjear(%s)", pat); S("update canjes set expira=now()-interval '1 second' where codigo=%s", k['codigo'])
r = q(CK, "select caja_entregar_canje(%s,'kebab')", k['codigo']); check('caducado: no se entrega ni quita puntos', r == {'ok': False, 'estado': 'caducado', 'entregado': None} and pts(tk) == 25, r)
check('y la caja lo ve caducado', q(CK, "select caja_identificar(%s,'kebab')", k['codigo'])['estado'] == 'caducado')
k2 = q(ANAK, "select app_canjear(%s)", pat); check('puede pedir otro código', k2['codigo'] != k['codigo'])
q(CK, "select caja_compra(%s,1000,'K4',20,'kebab')", tk); r = q(CK, "select caja_entregar_canje(%s)", k2['codigo']); check('si gasta los puntos antes, no se entrega', r['estado'] == 'sin_puntos', r)
q(ANAK, "select app_anular(%s)", k2['codigo']); check('puede quitar un premio pedido', S("select estado from canjes where codigo=%s", k2['codigo']) == 'anulado')
S("insert into canjes(codigo,cliente_id,recompensa_id,puntos) select 'VIEJO2',cliente_id,%s,15 from tarjetas where codigo=%s", pat, tk); antes = pts(tk)
check('los códigos de antes, ya cobrados, siguen valiendo', q(CK, "select caja_entregar_canje('VIEJO2')")['ok'] and pts(tk) == antes)

print('Cupones')
S("insert into ofertas(negocio,titulo,precio_ahora,cupon,condiciones,hasta) values ('kebab','Menú','5 €',true,'Uno por persona',hoy())"); of = S("select id from ofertas where titulo='Menú'")
uc = S("update clientes c set ultima_compra=null from (select id,ultima_compra from clientes) v where v.id=c.id and c.telefono='600111222' and c.club='kebab' returning v.ultima_compra")
check('quien aún no ha comprado no activa cupones', 'primera compra' in err(ANAK, "select app_activar(%s)", of) and q(ANAK, 'select app_yo()')['ha_comprado'] is False)
S("update clientes set ultima_compra=%s where telefono='600111222' and club='kebab'", uc)
c1 = q(ANAK, "select app_activar(%s)", of); check('se activa con un toque y repetir da el mismo', q(ANAK, "select app_activar(%s)", of)['codigo'] == c1['codigo'])
check('una oferta normal no es un cupón', 'ya no está' in err(ANAK, "select app_activar(%s)", S("select id from ofertas where negocio='kebab' and not cupon limit 1")))
check('ni se activan los del otro club', 'ya no está' in err(ANA, "select app_activar(%s)", of))
r = q(CK, "select caja_identificar(%s,'kebab')", c1['codigo']); check('la caja lo lee como un premio', r['tipo'] == 'canje' and r['recompensa'] == 'Cupón: Menú · 5 €' and r['condiciones'], r)
S('update ofertas set activa=false where id=%s', of); check('un cupón retirado deja de valer', q(CK, "select caja_identificar(%s,'kebab')", c1['codigo'])['estado'] == 'caducado' and not q(CK, "select caja_entregar_canje(%s)", c1['codigo'])['ok']); S('update ofertas set activa=true where id=%s', of)
check('se usa una vez', q(CK, "select caja_entregar_canje(%s)", c1['codigo'])['ok'] and not q(CK, "select caja_entregar_canje(%s)", c1['codigo'])['ok'] and 'ya has usado' in err(ANAK, "select app_activar(%s)", of))

print('Devoluciones')
S("update clientes set puntos=0,resto_cent=0 where telefono='622222222'"); L = '9631111111119'
S("update reglas set centimos_por_tramo=1000 where negocio='kebab'")
q(CK, "select caja_compra(%s,2500,'D1',0,'kebab')", L); check('25 € → 2 puntos y sobran 5 €', pts(L) == 2)
S("update reglas set centimos_por_tramo=100 where negocio='kebab'")  # la regla cambia después: se deshace con la de la compra
r = q(CK, "select caja_devolucion('D1',1000,'R1','kebab')"); check('devuelve 10 €: quita 1 punto', pts(L) == 1 and r['puntos'] == -1 and r['cliente']['resto_cent'] == 500, r)
r = q(CK, "select caja_devolucion('D1',1000,'R1','kebab')"); check('repetir la misma devolución no resta otra vez', r['repetido'] and pts(L) == 1, r)
check('no se devuelve más de lo que pagó', 'mayor' in err(CK, "select caja_devolucion('D1',1600,'R2','kebab')"))
r = q(CK, "select caja_devolucion('D1',null,'R3','kebab')"); check('devolver el resto deja todo como antes', pts(L) == 0 and r['cliente']['resto_cent'] == 0, r)
check('y ya no queda nada que devolver', err(CK, "select caja_devolucion('D1',null,'R4','kebab')") != '')
q(CK, "select caja_compra(%s,2000,'D2',0,'kebab')", L); q(CK, "select caja_compra(%s,500,'D3',20,'kebab')", L)
r = q(CK, "select caja_devolucion('D2',null,'R5','kebab')"); check('ya había gastado los puntos: saldo 0 y quedan pendientes', pts(L) == 0 and r['pendientes'] == 17, r)
q(CK, "select caja_compra(%s,3000,'D4',0,'kebab')", L); check('se cobran con la compra siguiente', pts(L) == 13 and S("select deuda_puntos from clientes where telefono='622222222'") == 0, pts(L))
q(CK, "select caja_compra(%s,500,'D5',10,'kebab')", L); r = q(CK, "select caja_devolucion('D5',null,'R6','kebab')")
check('si pagó una parte con puntos, los recupera', r['devueltos'] == 10 and pts(L) == 13, r)
check('otro negocio no puede devolverla', 'no está apuntada' in err(CS, "select caja_devolucion('D4',null,'R7')"))
dos("select caja_devolucion('D4',1000,'R8','kebab')"); check('4 devoluciones iguales a la vez restan una', pts(L) == 3, res)
for t in (ts, tk, L):
    cuadra = S("select c.puntos = (select sum(puntos) from movimientos m where m.cliente_id=c.id) from clientes c join tarjetas t on t.cliente_id=c.id where t.codigo=%s", t)
    if t == ts: check('el saldo es la suma del historial', cuadra)

print('Regalos y caducidad')
S("update clientes set cumple=to_char(hoy(),'MM-DD') where telefono='600111222' and club='supermercado'"); a = pts(ts)
check('poner hoy el cumpleaños no da el regalo hasta el año que viene', q(ANA, "select app_yo()")['puntos'] == a and pts(ts) == a)
S("update clientes set cumple_premiado=null where telefono='600111222' and club='supermercado'")
y = q(ANA, "select app_yo()"); check('regalo de cumpleaños al abrir la app', y['puntos'] == a + 5, y['puntos'])
check('una vez al año', q(ANA, "select app_yo()")['puntos'] == a + 5)
check('no puede cambiarse el cumpleaños para repetir', 'en caja' in err(ANA, f"select app_datos(null,'{OTRO}')"))
S("update clientes set ultima_compra=now()-interval '12 months'+interval '10 days' where telefono='600111222' and club='supermercado'")
y = q(ANA, "select app_yo()"); check('avisa antes de caducar', y['caduca_pronto'] and y['caduca'], y.get('caduca'))
check('un cliente no puede lanzar la caducidad', 'solo administrador' in err(ANA, "select caducar_puntos()") and 'solo administrador' in err(CS, "select tarea_diaria()"))
r = S("select tarea_diaria()"); check('la tarea de la noche avisa una vez', r['avisados'] == 1 and S("select tarea_diaria()")['avisados'] == 0, r)
check('el aviso es solo para esa persona', q(ANA, "select count(*) from app_mensajes()") == 1 and q(LUIS, "select count(*) from app_mensajes()") == 0)
S("update clientes set ultima_compra=now()-interval '13 months' where telefono='600111222'")
S("select tarea_diaria()"); check('sin compras en 12 meses caducan los del súper; los del Kebab van por su fecha', pts(ts) == 0 and pts(tk) > 0)

print('Seguridad')
check('nadie toca lo interno', all(err(ANA, "select " + f) for f in ("dar_de_baja(gen_random_uuid())", "regalo_cumple(gen_random_uuid())", "auditar('x','{}')", "codigo_canje()", "resumen_cliente(c) from clientes c", "destinatarios_push(1)")))
check('un cliente no puede sumarse puntos', all(err(ANA, x) for x in ("update clientes set puntos=999", "update clientes set deuda_puntos=0", "insert into movimientos(cliente_id,tipo,puntos) values (gen_random_uuid(),'bono',5)", "select caja_compra('%s',99999,'z')" % ts, "insert into canjes(codigo,cliente_id,recompensa_id,puntos) values ('ABCDEF',gen_random_uuid(),1,0)")))
check('ni cambiarse los datos por detrás', S("select 1") and q(ANA, "with x as (update clientes set nombre='Hack' returning 1) select count(*) from x") == 0)
check('cada uno ve solo lo suyo', q(ANA, "select count(*) from clientes") == 1 and q(ANA, "select count(distinct cliente_id) from movimientos") == 1 and q(ANA, "select count(*) from canjes") == 0)
check('no ve el historial de otro', q(ANA, "select admin_historial((select id from clientes limit 1))") is None and q(ANA, "select admin_buscar('')") is None)

print('Gestión')
cid = S("select cliente_id from tarjetas where codigo=%s", tk); q(A, "select admin_ajuste(%s,7,'Error en caja')", str(cid))
h = q(A, "select admin_historial(%s)", str(cid)); check('la corrección dice quién la hizo', h[0]['quien'] == 'Encargado' and h[0]['detalle'] == 'Error en caja', h[0])
check('busca por tarjeta, y solo en su club', len(q(A, "select admin_buscar(%s,'kebab')", tk)) == 1 and len(q(A, "select admin_buscar(%s)", tk)) == 0)
S("update clientes set nombre='Fátima Ñíguez' where id=%s", str(cid)); check('busca por el nombre sin acentos ni mayúsculas', [len(q(A, "select admin_buscar(%s,'kebab')", x)) for x in ('fatima', 'FÁTIMA', 'niguez', 'zzz', 'niguez  fatima', 'fatima zzz')] == [1, 1, 1, 0, 1, 0]); S("update clientes set nombre='Ana' where id=%s", str(cid))
r = q(A, "select admin_resumen('kebab')"); check('resumen del Kebab', r['socios'] == 2 and r['nuevos_30d'] == 2 and r['top_premios'][0]['nombre'] == 'Patatas' and r['cupones'][0]['usados'] == 1, r)
q(ANAK, "select app_borrar_cuenta()"); check('el cliente puede borrar su cuenta', q(ANAK, "select app_yo()") is None and S("select nombre from clientes where id=%s", str(cid)) == '(baja)')
check('y volver a hacerse socio con su teléfono', q(ANAK, alta, 'Ana', '600111222', True, None, 'kebab', None).get('puntos') == 0)
# ---------- mucho movimiento al azar: las cuentas tienen que cuadrar siempre ----------
import random
random.seed(7); S("update reglas set fechas_dobles='{}', multiplicador_dias='{}', minimo_compra_cent=0 where negocio='kebab'")
S("insert into tarjetas(codigo,serie) values ('9630000000017','kebab')"); q(T, "select caja_alta('9630000000017','Azar','','677777777',true,false,'kebab')")
cid = S("select cliente_id from tarjetas where codigo='9630000000017'"); vivos = {}; mal = []; gastado = 0
for n in range(400):
    if random.random() < .6 or not vivos:
        imp = random.choice([1, 99, 350, 999, 1000, 1250, 3333, 10000]); usar = min(pts('9630000000017') // 10 * 10, random.choice([0, 0, 10, 50])); r = q(T, "select caja_compra('9630000000017',%s,%s,%s,'kebab')", imp, f'Z{n}', usar); vivos[f'Z{n}'] = r['total_cent']
    else:
        t = random.choice(list(vivos)); q_ = vivos[t]; imp = q_ if random.random() < .5 or q_ < 2 else random.randint(1, q_ - 1)
        if q_ == 0: del vivos[t]; continue
        q(T, "select caja_devolucion(%s,%s,%s,'kebab')", t, imp, f'D{n}'); vivos[t] -= imp
        if vivos[t] == 0: del vivos[t]
    p, d, suma = (S("select %s from clientes where id=%%s" % x, cid) for x in ('puntos', 'deuda_puntos', "(select coalesce(sum(m.puntos),0) from movimientos m where m.cliente_id=clientes.id)"))
    if p != suma or p < 0 or d < 0 or (d and p): mal.append((n, p, suma, d))
check('400 compras y devoluciones al azar: el saldo siempre es la suma del historial', not mal, mal[:3])
for t, x in list(vivos.items()):
    if x: q(T, "select caja_devolucion(%s,null,%s,'kebab')", t, 'F' + t)
check('si al final se devuelve todo, no queda ni un punto de más', S("select puntos - deuda_puntos from clientes where id=%s", cid) <= 0, S("select puntos - deuda_puntos from clientes where id=%s", cid))

print('Cada punto caduca por su fecha')
S("insert into clientes(nombre,telefono,club,acepta_datos) values ('Lote','655555555','kebab',true)"); lo = S("select id from clientes where telefono='655555555'")
def mov(p, hace): S("insert into movimientos(cliente_id,negocio,tipo,puntos,fecha) values (%s,'kebab',%s,%s,now()-%s::interval)", lo, 'compra' if p > 0 else 'canje', p, hace)
def saldo(): return S("select puntos from clientes where id=%s", lo)
mov(10, '7 months'); mov(20, '5 months 20 days'); mov(5, '1 day'); mov(-6, '1 month'); S("update clientes set puntos=29 where id=%s", lo)
S("select tarea_diaria()"); check('se gastan primero los viejos: de 10 quedaban 4 y caducan 4', saldo() == 25, saldo())
S("select tarea_diaria()"); check('la noche siguiente no caduca nada más', saldo() == 25)
r = S("select resumen_cliente(c) from clientes c where id=%s", lo); check('dice cuántos caducan y cuándo', r['caduca_puntos'] == 20 and r['caduca_pronto'], r)
check('y se lo avisa', '20 puntos caducan' in S("select texto from mensajes where cliente_id=%s", lo))

print('Más seguridad')
S("delete from intentos_vincular"); S("update negocios set suma_puntos=true where id='kebab'")
def entra(i, out, club='kebab'):
    u = uuid.uuid4(); S("insert into auth.users values (%s,null)", str(u)); c = conn(u); out.append(q(c, "select app_vincular('655555555',%s,%s)", f'{i:04d}', club)); c.close()
out = []; th = [threading.Thread(target=entra, args=(i, out)) for i in range(40)]; [t.start() for t in th]; [t.join() for t in th]
check('40 intentos a la vez desde 40 móviles: solo se miran 5', sum('no coinciden' in x['error'] for x in out) == 5, len(out))
S("update intentos_vincular set fecha=now()-interval '2 hours'"); out = []; [entra(i, out) for i in range(8)]; check('como mucho 10 al día', sum('no coinciden' in x['error'] for x in out) == 5 and 'mañana' in out[-1]['error'], out[-1])
S("insert into intentos_vincular(telefono,user_id,fecha) select '655555555',gen_random_uuid(),now()-interval '3 days' from generate_series(1,20)"); S("delete from intentos_vincular where fecha>now()-interval '1 day'")
out = []; entra(1, out); entra(1, out, 'supermercado'); check('y 20 al mes. En el Kebab no hay caja: se pregunta al personal', [x['error'] for x in out] == ['Demasiados intentos. ' + a for a in ('Pregunta al personal del Kebab.', 'Pide en caja un código para entrar.')], out)
S("insert into intentos_vincular(telefono,user_id,fecha) select '656565656',gen_random_uuid(),now()-interval '3 days' from generate_series(1,20)")
Z = uuid.uuid4(); S("insert into auth.users values (%s,null)", str(Z)); z = conn(Z); r = q(z, alta, 'Zoe', '656565656', True, None, 'kebab', None)
check('los intentos de otro no impiden hacerse socio', 'tarjeta' in r, r); tz = r['tarjeta']
check('ni entrar con el código de la caja', 'nombre' in q(MALO, "select app_vincular('656565656',%s,'kebab')", q(CK, "select caja_codigo_app(%s,'kebab')", tz)['codigo']))
S("delete from accesos where user_id=%s", str(ids['malo'])); k = q(CK, "select caja_codigo_app(%s,'kebab')", tz)['codigo']; S("update codigos_app set expira=now()-interval '1 second'")
check('el código caduca', 'error' in q(MALO, "select app_vincular('656565656',%s,'kebab')", k))
check('el código solo lo da la caja de su tienda, y nadie lo lee', 'sin permiso' in err(CS, "select caja_codigo_app(%s,'kebab')", tz) and 'permission denied' in err(ANA, "select count(*) from codigos_app") and 'sin permiso' in err(ANA, "select caja_codigo_app(%s,'kebab')", tz))
[q(MALO, "select app_vincular('657575757',%s,'kebab')", f'{i:04d}') for i in range(6)]; r = q(MALO, "select app_vincular('656565656',%s,'kebab')", q(CK, "select caja_codigo_app(%s,'kebab')", tz)['codigo'])
check('quien ha fallado cinco veces entra con el código que le da la caja', 'nombre' in r, r); S("delete from accesos where user_id=%s", str(ids['malo'])); S("delete from intentos_vincular where telefono='657575757'")
zi = S("select cliente_id from tarjetas where codigo=%s", tz); S("insert into movimientos(cliente_id,negocio,tipo,puntos,fecha) values(%s,'kebab','compra',10,now()-interval '7 months'),(%s,'kebab','compra',20,now()-interval '5 months 10 days')", zi, zi); S("update clientes set puntos=30 where id=%s", zi)
g = CK.cursor(); g.execute("select caja_compra(%s,100,'RC',10,'kebab')", (tz,)); w = conn(ids['admin']); h = threading.Thread(target=lambda: q(w, "select caducar_puntos()")); h.start(); import time; time.sleep(.6); CK.commit(); h.join()
check('caducar a la vez que se gasta no quita de más', pts(tz) == 20, pts(tz))
check('no se gastan puntos en un ticket de 0 €', 'ticket de 0' in err(CK, "select caja_compra(%s,0,'CERO',10,'kebab')", tz), err(CK, "select caja_compra(%s,0,'CERO2',10,'kebab')", tz))
for i in range(3): S("select tarea_diaria()"); q(CK, "select caja_compra(%s,100,%s,0,'kebab')", tz, f'AV{i}')
check('un solo aviso por la misma fecha, aunque compre', S("select count(*) from mensajes where cliente_id=%s and titulo like '%%caducan%%'", zi) == 1)
check('un cajero no lee fichas, compras, tarjetas ni premios', all(q(CK, f"select count(*) from {t}") == 0 for t in ('clientes', 'movimientos', 'tarjetas', 'canjes')))
u = q(CK, "select caja_ultimas('kebab')"); check('sus últimas compras, solo con el nombre', len(u) > 0 and set(u[0]) == {'ticket', 'fecha', 'puntos', 'importe_cent', 'nombre', 'devuelto', 'hay_devolucion'}, u[:1])
check('y no las de la otra tienda', 'sin permiso' in err(CK, "select caja_ultimas('supermercado')") and 'sin permiso' in err(ANA, "select caja_ultimas('supermercado')"))
era = pts(ts); S("update clientes set puntos=200 where id=(select cliente_id from tarjetas where codigo=%s)", ts); r = q(T, "select caja_compra(%s,500,'super-caja-1:sueltos',25)", ts)
check('si en la caja del súper se quita un producto después de elegir los puntos, la compra entra con el descuento que hizo', r['descuento_cent'] == 250 and r['total_cent'] == 250 and pts(ts) == 175 + r['ganados'] and 'se canjean de 10 en 10' in err(CS, "select caja_compra(%s,500,'sueltos',25)", ts), r); S("update clientes set puntos=%s where id=(select cliente_id from tarjetas where codigo=%s)", era, ts)
# y con céntimos sueltos: la caja cobra justo la mitad y manda los puntos redondeados. Tiene que quedar apuntado lo que se cobró, y poder devolverse entero
tk_ = lambda i, tot, pts_: '{"l":[{"n":"Cosas","q":1,"p":%d,"i":%d}],"total":%d,"con_puntos":%d,"pago":"efectivo"}' % (i, i, tot, pts_)
S("update clientes set puntos=200, deuda_puntos=0 where id=(select cliente_id from tarjetas where codigo=%s)", ts)
for bruto, usa, paga in ((684, 34, 342), (574, 29, 287), (604, 30, 302), (570, 28, 285), (685, 34, 343)):
    antes, tkt = pts(ts), f'super-caja-1:c{bruto}'; r = q(T, "select caja_compra(%s,%s,%s,%s)", ts, bruto, tkt, usa); d = q(T, "select caja_ticket(%s,%s::jsonb)", tkt, tk_(bruto, paga, bruto - paga)); v = S("select string_agg(tipo||importe_cent||'/'||descuento_cent, ' ' order by tipo) from movimientos where ticket=%s", tkt)
    dev = q(T, "select caja_devolucion(%s,%s,%s)", tkt, paga, 'D' + tkt); check(f'céntimos sueltos: de {bruto/100:.2f} € se cobran {paga/100:.2f} € con {usa} puntos; queda igual en la base, con su ticket, y al devolverla vuelven los puntos', d['ok'] and v == f'compra{paga}/0 descuento0/{bruto-paga}' and dev['devueltos'] == usa and pts(ts) == antes, (r, d, v, dev, antes, pts(ts)))
q(T, "select caja_compra(%s,2000,'super-caja-1:noc',20)", ts); check('un ticket que no cuadra se sigue rechazando, aunque lleve puntos', all('no cuadra' in err(T, "select caja_ticket('super-caja-1:noc',%s::jsonb)", tk_(2000, t_, p_)) for t_, p_ in ((1700, 300), (1794, 206), (1800, 150))) and S("select importe_cent from movimientos where ticket='super-caja-1:noc' and tipo='compra'") == 1800)
S("update clientes set puntos=%s where id=(select cliente_id from tarjetas where codigo=%s)", era, ts)
check('importe disparatado, no', 'demasiado grande' in err(CS, "select caja_compra(%s,500001,'G1')", ts))
check('el mismo número de ticket con otro cliente, no', 'otro cliente' in err(CK, "select caja_compra(%s,1000,'K1',0,'kebab')", L))
S("update negocios set suma_puntos=false where id='kebab'"); check('Kebab apagado: la base no suma', 'apagados' in err(CK, "select caja_compra(%s,1000,'AP1',0,'kebab')", tk)); S("update negocios set suma_puntos=true where id='kebab'")
S("update clientes set puntos=puntos+40, deuda_puntos=0 where telefono='600111222' and club='supermercado'"); a = pts(ts)
r = q(CS, "select caja_compra(%s,100,'S9',40)", ts); check('40 puntos en un ticket de 1 €: gasta 10', a - pts(ts) == 10 and r['descuento_cent'] == 100 and r['total_cent'] == 0, r)
NUE = uuid.uuid4(); S("insert into auth.users values (%s,null)", str(NUE)); N = conn(NUE)
r = q(N, alta, 'Nuria', '678888888', True, None, 'supermercado', None); tn = r['tarjeta']
q(CS, "select caja_compra(%s,1000,'N1')", tn); check('compra con bienvenida', pts(tn) == 3)
r = q(CS, "select caja_devolucion('N1',null,'NR1')"); check('al devolverla entera, la bienvenida vuelve a esperar', pts(tn) == 0 and r['cliente']['bienvenida_pendiente'] == 2, r)
S("insert into mensajes(titulo,texto,segmento,negocio) values ('T','t','normal','supermercado')"); q(N, "select app_preferencias(false)")
check('quien quita las ofertas no recibe las de su tipo de tarjeta', q(N, "select count(*) from app_mensajes() where titulo='T'") == 0)
check('guarda la fecha del permiso sin pisar la del alta', S("select ofertas_fecha > consent_fecha and textos_version is not null from clientes where telefono='678888888'"))
check('avisos solo a servicios conocidos', 'no válida' in err(N, "select app_push_guardar('https://malo.example/x','k','a')") and 'no válida' in err(N, "select app_push_guardar('https://malo.example/fcm.googleapis.com/','k','a')"))
q(N, "select app_borrar_cuenta()"); check('borrar la cuenta borra también su sesión', S("select count(*) from auth.users where id=%s", str(NUE)) == 0 and S("select count(*) from clientes where telefono='678888888'") == 0)

S("insert into tarjetas(codigo,serie) values('9630000000901','kebab'),('9630000000902','kebab')"); r = q(CK, "select caja_alta('9630000000901','Zas','','677900900',true,false,'kebab')"); zc = r['id']
q(A, "select admin_tarjeta('9630000000901','sustituir','9630000000902')"); check('la tarjeta perdida y cambiada no se desbloquea', 'otra tarjeta activa' in err(A, "select admin_tarjeta('9630000000901','desbloquear')"))
check('corregir puntos: ni a quien no existe ni cantidades disparatadas', 'ya no está' in err(A, "select admin_ajuste(%s,5,'x')", str(uuid.uuid4())) and 'demasiados' in err(A, "select admin_ajuste(%s,2000000000,'x')", zc))
q(A, "select admin_baja_cliente(%s)", zc); check('ni la de quien se dio de baja', 'baja' in err(A, "select admin_tarjeta('9630000000902','desbloquear')"))
g = CK.cursor(); g.execute("set role postgres"); g.execute("insert into clientes(nombre,telefono,club,acepta_datos,puntos) values ('Avisos','699000111','kebab',true,9) returning id"); av = g.fetchone()[0]
for d in (10, 17, 24): g.execute("insert into movimientos(cliente_id,negocio,tipo,puntos,fecha) values (%s,'kebab','compra',3,now()-make_interval(months => (select caducidad_meses from reglas where negocio='kebab'))+make_interval(days => %s))", (av, d))
CK.commit(); avisa = lambda: (S("select tarea_diaria()"), g.execute("select count(*),max(texto) from mensajes where cliente_id=%s", (av,)), g.fetchone())[2]
r1 = avisa(); g.execute("update movimientos set fecha=fecha-interval '7 days' where cliente_id=%s", (av,)); g.execute("update clientes set aviso_caducidad=aviso_caducidad-7 where id=%s", (av,)); CK.commit(); r2 = avisa(); CK.commit()
check('quien compra cada semana recibe un solo aviso con todo lo que caduca este mes', r1[0] == 1 and r1[1].startswith('9 puntos caducan entre el') and r2[0] == 1, (r1, r2))
g.execute("insert into movimientos(cliente_id,negocio,tipo,puntos,fecha) values (%s,'kebab','compra',4,now()-make_interval(months => (select caducidad_meses from reglas where negocio='kebab'))+interval '26 days')", (av,)); CK.commit(); r3 = avisa(); CK.commit()
g.execute("update movimientos set fecha=fecha-interval '12 days' where cliente_id=%s", (av,)); g.execute("update clientes set aviso_caducidad=aviso_caducidad-12 where id=%s", (av,)); CK.commit(); r4 = avisa(); CK.commit()
check('lo que no se ha avisado se avisa con unos 15 días', r3[0] == 1 and r4[0] == 2, (r3, r4))
g.execute("update clientes set aviso_caducidad=null where id=%s", (av,)); g.execute("select caducidad_meses from reglas where negocio='kebab'"); mm = g.fetchone()[0]; g.execute("update reglas set caducidad_meses=0 where negocio='kebab'"); CK.commit(); r5 = avisa(); g.execute("update reglas set caducidad_meses=%s where negocio='kebab'", (mm,)); CK.commit()
check('si los puntos no caducan nunca, no se avisa', r5[0] == 2, r5)
g.execute("update negocios set suma_puntos=false where id='kebab'"); CK.commit(); r6 = avisa(); g.execute("update negocios set suma_puntos=true where id='kebab'"); CK.commit(); r7 = avisa(); CK.commit()
check('con los puntos apagados tampoco: la app no los enseña, y pensaría que son los del kiosco. Al encenderlos, sí', r6[0] == 2 and r7[0] == 3, (r6, r7))
g = CK.cursor(); g.execute("set role postgres"); g.execute("select count(*) from auditoria"); n0 = g.fetchone()[0]
g.execute("insert into ofertas(titulo,negocio) values ('Vista','kebab') returning id"); vi = g.fetchone()[0]
g.execute("update ofertas set vistas=vistas+1 where id=%s", (vi,)); g.execute("update ofertas set clics=clics+1 where id=%s", (vi,)); g.execute("update ofertas set titulo='Otra' where id=%s", (vi,)); g.execute("delete from ofertas where id=%s", (vi,))
g.execute("select count(*) from auditoria"); n1 = g.fetchone()[0]; CK.commit()
check('que un cliente mire una oferta no llena el historial del encargado; cambiarla sí se apunta', n1 - n0 == 3, n1 - n0)
print('La tarjeta del Kebab en el móvil: con los puntos apagados y sin pedidos, el número sale de la lista que conoce el kiosco')
S("update negocios set tarjeta_movil=true, suma_puntos=false, pedidos='kiosco' where id='kebab'"); S("delete from intentos_vincular")
def ean(n, p='963'): c = f'{p}{n:09d}'; return c + str(-sum(int(x) * (3 if i % 2 else 1) for i, x in enumerate(c)) % 10)
def movil(u=None):
    if not u: u = uuid.uuid4(); S("insert into auth.users values (%s,null)", str(u))
    return conn(u)
def apunta(tel, c=None, club='kebab', codigo=None): return q(c or movil(), alta, 'Prueba', tel, True, None, club, codigo)
def juntos(fs):   # todos a la vez: lo que contesta a cada uno
    r = [None] * len(fs); pt = threading.Barrier(len(fs))
    def corre(i, f):
        pt.wait()
        try: r[i] = f()
        except psycopg2.Error as e: r[i] = {'error': str(e).split('\n')[0]}
    th = [threading.Thread(target=corre, args=x) for x in enumerate(fs)]; [t.start() for t in th]; [t.join() for t in th]; return r
def carga(xs, serie='kebab-movil'): return q(A, "select admin_importar_tarjetas(%s::text[],%s)", list(xs), serie)
def fila(cod): return S("select jsonb_build_object('estado',estado,'movil',movil,'cliente',cliente_id,'asignada',asignada,'motivo',motivo) from tarjetas where codigo=%s", cod)
def de(tel): return S("select id::text from clientes where telefono=%s and club='kebab'", tel)
def hay(): return S("select jsonb_build_array((select count(*) from clientes), (select count(*) from accesos), (select count(*) from tarjetas))")
def libres(): return S("select count(*) from tarjetas where movil and estado='disponible'")
def con_gente(f):   # con el kiosco, desde la tienda no se apunta a nadie: eso solo pasa si hay quien cobre los pedidos de la app
    S("update negocios set pedidos='llegar' where id='kebab'")
    try: return f()
    finally: S("update negocios set pedidos='kiosco' where id='kebab'")
def tienda(tel, cod=None): return con_gente(lambda: q(CK, "select caja_alta(%s,'Prueba','',%s,true,false,'kebab')", cod, tel))
def etienda(tel, cod=None): return con_gente(lambda: err(CK, "select caja_alta(%s,'Prueba','',%s,true,false,'kebab')", cod, tel))
SIN = {'error': 'Ahora no quedan tarjetas para el móvil. Prueba otro día.', 'por': 'sin_tarjetas'}; ESPERA = {'error': 'Ahora mismo se está apuntando mucha gente. Prueba más tarde.', 'por': 'espera'}
antes = hay(); s = movil(); r = apunta('691000001', s); e = etienda('691000001')
check('sin números cargados se dice claro, y no queda media cuenta', r == SIN and 'no quedan números para el móvil' in e and hay() == antes, (r, e))
L5 = [ean(700000000 + i) for i in range(5)]; PLA = ean(600000001); S("insert into tarjetas(codigo,serie) values (%s,'kebab')", PLA); malo = L5[0][:12] + str((int(L5[0][12]) + 1) % 10)
r = carga([L5[0], f' {L5[1][:4]} {L5[1][4:8]}-{L5[1][8:]} ', *L5[2:], L5[0], PLA, malo, ean(700000009, '962'), L5[2][:12], None])
check('la lista: entran los buenos, los que ya estaban cuentan como repetidos y los mal copiados salen para revisar', r == {'nuevas': 5, 'repetidas': 2, 'revisar': [malo, ean(700000009, '962'), L5[2][:12], '']}, r)
check('la misma lista otra vez: todo repetido, también si se carga como plástico', carga(L5) == {'nuevas': 0, 'repetidas': 5, 'revisar': []} and carga(L5, 'kebab')['repetidas'] == 5 and libres() == 5)
check('una tarjeta de plástico no se convierte en una del móvil', fila(PLA)['movil'] is False and carga([], 'kebab-movil')['nuevas'] == 0)
check('en cuanto hay números, el que no pudo antes se apunta', apunta('691000001', s).get('tarjeta') in L5)
mil = [ean(n) for n in random.Random(3).sample(range(10**9), 2000)]; t0 = time.time(); r = carga(mil); seg = time.time() - t0
check(f'2.000 de una vez entran enteras y en un momento ({seg:.1f} s)', r == {'nuevas': 2000, 'repetidas': 0, 'revisar': []} and seg < 4, (r, seg)); lista = set(mil + L5)
rs = juntos([lambda i=i: apunta(f'6920000{i:02d}') for i in range(12)]); cods = {r.get('tarjeta') for r in rs}
check('12 altas a la vez: 12 números distintos, todos de la lista', len(cods) == 12 and cods <= lista, rs)
check('y no salen por orden: quien se apunta detrás no puede saber el del anterior', [r['tarjeta'] for r in rs] != sorted(cods) and len(cods & set(sorted(lista)[:13])) < 12)
n = libres(); rs = juntos([lambda: apunta('692100001') for _ in range(6)]); si = [r for r in rs if 'tarjeta' in r]
check('el mismo teléfono en 6 móviles a la vez: entra uno, los demás leen que ya tiene cuenta, y se gasta un número', len(si) == 1 and sum('ya tiene cuenta' in r.get('error', '') for r in rs) == 5 and libres() == n - 1, rs)
u = uuid.uuid4(); S("insert into auth.users values (%s,null)", str(u)); m = [conn(u), conn(u)]; rs = juntos([lambda i=i: apunta(f'69220000{i}', m[i]) for i in range(2)])
check('el mismo móvil con dos teléfonos a la vez: una cuenta, y no queda otra suelta', sum('tarjeta' in r for r in rs) == 1 and any('ya tiene una cuenta abierta' in r.get('error', '') for r in rs) and S("select count(*) from clientes where telefono like '69220000_'") == 1 and libres() == n - 2, rs)
rs = con_gente(lambda: juntos([lambda: apunta('692300001'), lambda: q(conn(ids['ckebab']), "select caja_alta(null,'Prueba','','692300001',true,false,'kebab')")]))
check('a la vez en su móvil y en la tienda: entra uno y se gasta un número', sum('tarjeta' in r for r in rs) == 1 and any('ya tiene' in r.get('error', '') for r in rs) and libres() == n - 3, rs)
r = tienda('692300002'); check('quien no tiene móvil a mano se apunta en la tienda con un número de la lista', r['tarjeta'] in lista and libres() == n - 4, r)
antes = hay(); es = [err(CK, "select caja_alta(%s,'Prueba','','692300003',true,false,'kebab')", x) for x in (None, PLA, S("select codigo from tarjetas where movil and estado='disponible' limit 1"))]
check('con el kiosco, desde la tienda no: un trabajador podría gastar la lista en un momento, y aquí nadie apunta a nadie', all('se la hace cada cliente en su móvil' in e for e in es) and hay() == antes and libres() == n - 4 and fila(PLA)['estado'] == 'disponible', es)
S("update tarjetas set estado='bloqueada' where movil and estado='disponible' and codigo not in (select codigo from tarjetas where movil and estado='disponible' limit 3)"); antes = hay(); rs = juntos([lambda i=i: apunta(f'6930000{i:02d}') for i in range(8)]); d = hay()
check('quedan 3 números y llegan 8 a la vez: 3 entran, 5 leen que no quedan, y nadie se queda a medias', sum('tarjeta' in r for r in rs) == 3 and rs.count(SIN) == 5 and d == [antes[0] + 3, antes[1] + 3, antes[2]] and libres() == 0, (rs, antes, d))
S("update negocios set tarjeta_movil=false where id='kebab'"); e = err(CK, "select caja_alta(null,'Prueba','','693100001',true,false,'kebab')")
check('con todo apagado no se inventan números que el kiosco no conoce', 'se la hace cada cliente en su móvil' in e and apunta('693100001').get('error') == 'Este club todavía no está abierto.' and hay() == d, e); S("update negocios set tarjeta_movil=true where id='kebab'")
una = S("select codigo from tarjetas where movil and estado='bloqueada' and asignada is null limit 1"); q(A, "select admin_tarjeta(%s,'desbloquear')", una); check('un número bloqueado que nunca fue de nadie se puede desbloquear', fila(una)['estado'] == 'disponible' and libres() == 1)
S("update tarjetas set estado='disponible' where movil and estado='bloqueada' and asignada is null")

print('El número de quien se va no vuelve a la lista')
s = movil(); ido = apunta('694000001', s)['tarjeta']; q(s, "select app_borrar_cuenta()"); baja = apunta('694000002')['tarjeta']; q(A, "select admin_baja_cliente(%s)", de('694000002')); n = libres()
check('si borra su cuenta o le da de baja el encargado, su número queda bloqueado', all(fila(x)['estado'] == 'bloqueada' and fila(x)['asignada'] for x in (ido, baja)) and libres() == n)
check('y no se le puede dar a otro: ni desbloqueándolo, ni cambiándoselo, ni cargando la lista otra vez, ni en la tienda', all('se dio de baja' in err(A, "select admin_tarjeta(%s,'desbloquear')", x) for x in (ido, baja)) and 'no está disponible' in err(A, "select admin_tarjeta(%s,'sustituir',%s)", S("select codigo from tarjetas where cliente_id=%s", de('691000001')), ido)
      and carga([ido, baja])['repetidas'] == 2 and 'no disponible' in etienda('694000003', ido) and fila(ido)['estado'] == 'bloqueada')
check('ni ponerle otra tarjeta a quien ya se fue', 'se dio de baja' in err(A, "select admin_tarjeta(%s,'sustituir',%s)", ido, L5[4]) and 'se dio de baja' in err(A, "select admin_tarjeta(%s,'sustituir',%s)", ido, PLA))
S("update clientes set baja=now()-interval '7 years' where id in (select cliente_id from tarjetas where codigo in (%s,%s))", ido, baja); S("select limpia_tickets()")
check('ni a los 6 años, cuando ya no queda nada de la persona', fila(ido) | {'asignada': 0} == {'estado': 'bloqueada', 'movil': True, 'cliente': None, 'motivo': 'baja del cliente', 'asignada': 0} and 'ya fue de otra persona' in err(A, "select admin_tarjeta(%s,'desbloquear')", ido) and carga([ido])['repetidas'] == 1, fila(ido))
s2 = apunta('694000001'); check('quien se fue y vuelve estrena número', s2.get('tarjeta') in lista and s2['tarjeta'] != ido, s2)

print('Que nadie vacíe la lista con teléfonos inventados')
def dados(n, hace='1 minute'):   # como si se hubieran dado n números hace ese rato, a gente que incluso ha borrado ya su cuenta
    S("update tarjetas set estado='disponible', asignada=null, motivo=null where movil and estado='bloqueada' and motivo='tope'"); S("update tarjetas set asignada=now()-interval '3 days' where movil and asignada is not null")
    S("update tarjetas set estado='bloqueada', motivo='tope', asignada=now()-%s::interval where codigo in (select codigo from tarjetas where movil and estado='disponible' limit %s)", hace, n)
dados(60); rs = juntos([lambda i=i: apunta(f'6950000{i:02d}') for i in range(8)]); check('60 altas en una hora, y ocho más de golpe: ni se nota', all('tarjeta' in r for r in rs), rs)
dados(119); r = apunta('695100001'); antes = hay(); n = libres(); rs = [apunta(f'69510001{i}') for i in range(3)]
check('a las 120 en una hora se para, con un mensaje claro y sin gastar números', 'tarjeta' in r and rs == [ESPERA] * 3 and hay() == antes and libres() == n, (r, rs))
dados(115); rs = juntos([lambda i=i: apunta(f'6952000{i:02d}') for i in range(12)]); check('tampoco se cuela nadie llegando a la vez: entran 5 de 12', sum('tarjeta' in r for r in rs) == 5 and rs.count(ESPERA) == 7, rs)
s = movil(); r = apunta('695300001', s); borra = [q(c, "select app_borrar_cuenta()") for c in [conn(S("select user_id from accesos where cliente_id=%s", de(f'6952000{i:02d}'))) for i in range(12) if de(f'6952000{i:02d}')]]
check('borrar las cuentas recién hechas no abre la mano', r == ESPERA and len(borra) == 5 and apunta('695300001', s) == ESPERA)
r = apunta('695400001', club='supermercado'); r2 = tienda('695400002'); r3 = apunta('695400003', codigo=PLA)
check('el tope no toca al súper, ni a quien se apunta en la tienda, ni a quien trae su tarjeta de plástico', r.get('tarjeta', '')[:3] == '962' and r2['tarjeta'] in lista and r3.get('tarjeta') == PLA, (r, r2, r3))
S("update tarjetas set asignada=asignada-interval '61 minutes' where movil and asignada>now()-interval '1 day'"); check('a la hora vuelve a poder', 'tarjeta' in apunta('695300001', s))
dados(500, '5 hours'); r = apunta('695500001'); S("update tarjetas set asignada=asignada-interval '20 hours' where movil and motivo='tope'"); check('y como mucho 500 en un día', r == ESPERA and 'tarjeta' in apunta('695500001'), r)
S("update tarjetas set estado='disponible', asignada=null, motivo=null where movil and motivo='tope'"); S("update tarjetas set asignada=now()-interval '3 days' where movil and asignada is not null")

print('Cambiar la tarjeta perdida y volver a entrar')
s = movil(); v = apunta('696000001', s)['tarjeta']; id1 = de('696000001'); PL2 = ean(600000002); S("insert into tarjetas(codigo,serie) values (%s,'kebab')", PL2)
q(A, "select admin_tarjeta(%s,'sustituir',%s)", v, PL2); y = q(s, "select app_yo()"); check('del móvil a una de plástico: la app enseña la nueva y la vieja queda bloqueada', y['tarjeta'] == PL2 and y['id'] == id1 and fila(v)['estado'] == 'bloqueada' and 'otra tarjeta activa' in err(A, "select admin_tarjeta(%s,'desbloquear')", v), y)
lib = next(c for c in sorted(lista) if fila(c)['estado'] == 'disponible' and c[-4:] not in (v[-4:], PL2[-4:])); n = libres(); q(A, "select admin_tarjeta(%s,'sustituir',%s)", PL2, lib)
check('y a otro número del móvil: deja de estar libre', q(s, "select app_yo()")['tarjeta'] == lib and libres() == n - 1 and fila(lib)['cliente'] == id1)
pon = lambda x: S(f"update negocios set {x} where id='kebab'"); conoce = lambda c: q(c, 'select app_yo()').get('movil', 'no lo dice'); pon('tarjeta_movil=false'); si = [y['movil'], conoce(s)]; pon('suma_puntos=true'); s3 = movil(); inv = apunta('697000001', s3)['tarjeta']; inv2 = q(CK, "select caja_alta(null,'Prueba','','697000002',true,false,'kebab')")['tarjeta']; pon('suma_puntos=false, tarjeta_movil=true')
check('la app sabe si el kiosco conoce su tarjeta: sí las cargadas, de plástico o del móvil, aunque las nuevas se den ya de otra manera; no las que inventó la base con los puntos en la app', si == [True, True] and conoce(s3) is False and not {inv, inv2} & lista and S("select bool_and(inventada) from tarjetas where codigo in (%s,%s)", inv, inv2) and not S("select bool_or(inventada) from tarjetas where codigo in (%s,%s,%s)", v, PL2, lib) and conoce(ANA) == 'no lo dice', (si, conoce(s3), inv, inv2))
PL3 = ean(600000003); S("insert into tarjetas(codigo,serie) values (%s,'kebab')", PL3); q(A, "select admin_tarjeta(%s,'sustituir',%s)", inv, PL3); si = conoce(s3); q(A, "select admin_tarjeta(%s,'bloquear')", PL3); check('al cambiársela por una de la tienda ya la conoce, y si se la bloquean no enseña ninguna', si is True and conoce(s3) is False and q(s3, 'select app_yo()')['tarjeta'] is None, si)
entrar = lambda cif, tel='696000001', club='kebab': q(movil(), "select app_vincular(%s,%s,%s)", tel, cif, club)
check('en otro móvil entra con el teléfono y las 4 últimas de la nueva', entrar(lib[-4:]).get('tarjeta') == lib); r = [entrar(x[-4:]) for x in (v, PL2)]
check('con las de la vieja no, y le manda al personal, que en el Kebab no hay caja', r == [{'error': 'Los datos no coinciden. Pregunta al personal del Kebab.'}] * 2, r)
check('en el súper sí hay caja, y es donde se pide', entrar('0000', '600111222', 'supermercado') == {'error': 'Los datos no coinciden. Pide en caja un código para entrar.'})
k = q(CK, "select caja_codigo_app(%s,'kebab')", lib)['codigo']; r = entrar(k); check('el código de 6 cifras de la tienda entra una vez, con los puntos apagados', r.get('tarjeta') == lib and 'error' in entrar(k) and 'no válida' in err(CK, "select caja_codigo_app(%s,'kebab')", v), r)
i = q(CK, "select caja_identificar(%s,'kebab')", lib); check('la tienda reconoce la nueva, y la vieja sale bloqueada', i['tipo'] == 'cliente' and i['cliente']['id'] == id1 and q(CK, "select caja_identificar(%s,'kebab')", v)['tipo'] == 'bloqueada', i)
check('el cumpleaños: en el Kebab, al personal; en el súper, en caja', q(s, "select app_datos(null,'03-15')") and err(s, "select app_datos(null,'04-16')") == 'el cumpleaños ya está puesto. Para cambiarlo, pregunta al personal' and 'en caja' in err(ANA, f"select app_datos(null,'{OTRO}')"))
otra = S("select codigo from tarjetas where movil and estado='disponible' limit 1"); suya = S("select codigo from tarjetas where cliente_id=%s", de('691000001')); rs = juntos([lambda x=x: q(conn(ids['admin']), "select admin_tarjeta(%s,'sustituir',%s)", x, otra) for x in (lib, suya)])
check('el mismo número para dos clientes a la vez: se lo lleva uno', sum('ok' in r for r in rs) == 1 and any('no está disponible' in r.get('error', '') for r in rs), rs)

print('Lo que ve el encargado')
r = q(A, "select admin_resumen('kebab')"); sup = q(A, "select admin_resumen()"); cu = lambda w: S(f"select count(*) from tarjetas where serie='kebab' and {w}")
check('«tarjetas» no cuenta los números libres del móvil, y aparte dice cuántos quedan', r['moviles_libres'] == libres() > 1500 and r['tarjetas'].get('disponible', 0) == cu("estado='disponible' and not movil") and r['tarjetas']['activa'] == cu("estado='activa'") and r['tarjetas']['bloqueada'] == cu("estado='bloqueada'"), (r['tarjetas'], r['moviles_libres']))
check('en el súper no hay números de estos, y sus tarjetas se cuentan como siempre', sup['moviles_libres'] == 0 and sup['tarjetas'] == S("select jsonb_object_agg(estado,n) from (select estado,count(*) n from tarjetas where serie<>'kebab' group by 1) x"), sup['tarjetas'])
S("update negocios set suma_puntos=true where id='kebab'"); q(T, "select caja_compra(%s,3000,'DM1',0,'kebab')", fila(PL2) and S("select codigo from tarjetas where cliente_id=%s and estado='activa'", id1)); q(T, "select caja_compra(%s,500,'DM2',10,'kebab')", S("select codigo from tarjetas where cliente_id=%s and estado='activa'", id1))
S("update clientes set puntos=puntos+10 where telefono='600111222' and club='supermercado'"); q(CS, "select caja_compra(%s,500,'DM3',10)", ts)
check('el descuento con puntos: en el súper «en caja», en el Kebab no', S("select detalle from movimientos where ticket='DM2' and tipo='descuento'") == 'Descuento con puntos' and S("select detalle from movimientos where ticket='DM3' and tipo='descuento'") == 'Descuento en caja'); S("update negocios set suma_puntos=false where id='kebab'")

print('Quien se apuntó antes con el teléfono de otra persona')
S("delete from intentos_vincular"); dentro = lambda *m: [q(x, "select app_yo()") is not None for x in m]; codigo = lambda t, club='supermercado': q(CK if club == 'kebab' else CS, "select caja_codigo_app(%s,%s)", t, club)['codigo']
def abre(tel, club='supermercado'): c = movil(); return c, apunta(tel, c, club)['tarjeta']
def pasa(cif, tel, club='supermercado', c=None): c = c or movil(); return c, q(c, "select app_vincular(%s,%s,%s)", tel, cif, club)
x, t = abre('698000001'); x2, _ = pasa(t[-4:], '698000001'); a, _ = pasa('000000', '698000001'); k = codigo(t); S("update codigos_app set expira=now()-interval '1 second'"); b, _ = pasa(k, '698000001')
check('ni las 4 cifras, ni un código malo, ni uno caducado echan a nadie', dentro(x, x2, a, b) == [True, True, False, False]); v, r = pasa(codigo(t), '698000001')
check('con el código de la caja y nada apuntado entra la dueña, y se quedan fuera los que ya estaban', 'nombre' in r and dentro(x, x2, v) == [False, False, True], (r, dentro(x, x2, v)))
S("insert into push_subs(endpoint,cliente_id,p256dh,auth) select 'https://fcm.googleapis.com/'||n, (select cliente_id from tarjetas where codigo=%s), 'a', 'b' from generate_series(1,2) n", nt := abre('698000009')[1]); pasa(codigo(nt), '698000009')
check('ni le siguen llegando los avisos de ella, y queda en el historial', S("select count(*) from push_subs p join tarjetas t using(cliente_id) where t.codigo=%s", nt) == 0 and S("select count(*) from auditoria a join tarjetas t on t.cliente_id::text=a.detalle->>'cliente' where a.accion='movil_fuera' and t.codigo=%s", nt) == 1)
r = [pasa(t[-4:], '698000001', c=c)[1] for c in (x, None)]; check('ni vuelve con las 4 cifras de la tarjeta que vio, desde ese móvil ni desde otro', r == [{'error': 'Los datos no coinciden. Pide en caja un código para entrar.'}] * 2 and not dentro(x)[0], r)
y, r = pasa(codigo(t), '698000001'); check('con otro código entra otro de su casa, y no se echan el uno al otro', dentro(v, y) == [True, True], r)
PS = '9620111111112'; S("insert into tarjetas(codigo,serie) values (%s,'supermercado')", PS); q(CS, "select caja_alta(%s,'Prueba','','698000010',true,false)", PS); r = [pasa(codigo(PS), '698000010')[0] for _ in range(3)]; check('ni con la tarjeta de plástico que les acaba de dar la caja', dentro(*r) == [True] * 3)
nv = S("select '96259' || lpad((random()*1e7)::int::text, 7, '0')"); nv += str(-sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(nv)) % 10); S("insert into tarjetas(codigo,serie) values (%s,'supermercado')", nv); q(A, "select admin_tarjeta(%s,'sustituir',%s)", t, nv); check('y al cambiarle la tarjeta, las 4 cifras de la nueva valen otra vez', 'nombre' in pasa(nv[-4:], '698000001')[1]); t = nv
r = pasa(codigo(t), '698000001', c=v)[1]; check('si lo repite en su propio móvil, no se echa a sí misma', 'nombre' in r and dentro(v) == [True], r)
r = []
for i, algo in enumerate(("select caja_compra(%s,100,'IN1')", "select admin_ajuste((select cliente_id from tarjetas where codigo=%s),5,'Prueba')")): x, t = abre(f'69810000{i}'); q(A, algo, t); r += dentro(x, pasa(codigo(t), f'69810000{i}')[0])
check('con una compra, aunque no dé puntos, o con un ajuste, el código no echa a nadie: es la familia', r == [True] * 4, r)
x, t = abre('698100002'); k = codigo(t); v = movil(); g = T.cursor(); g.execute("select caja_compra(%s,1000,'IN2')", (t,)); h = threading.Thread(target=lambda: pasa(k, '698100002', c=v)); h.start(); time.sleep(.3); T.commit(); h.join()
check('ni si la compra se está apuntando en ese momento', dentro(x, v) == [True, True], dentro(x, v))
x, t = abre('698100003', 'kebab'); v, r = pasa(codigo(t, 'kebab'), '698100003', 'kebab'); check('en el Kebab las compras están en el kiosco y aquí no se sabe si las hay: no se echa a nadie', dentro(x, v) == [True, True], r)

print('Apuntarse y borrarse sin parar con el mismo móvil')
def vueltas(n, c, desde): return [('tarjeta' in r and q(c, "select app_borrar_cuenta()") is not None, r.get('error', '')) for r in (apunta(f'6982{desde + i:05d}', c, 'supermercado') for i in range(n))]
m = movil(); n = hay()[0]; r = vueltas(7, m, 0); check('cinco cuentas en una hora y se para', [x[0] for x in r] == [True] * 5 + [False] * 2 and 'dentro de una hora' in r[-1][1] and hay()[0] == n + 5, r)
x, t = abre('698300001'); check('aun así entra con el código de la caja', 'nombre' in pasa(codigo(t), '698300001', c=m)[1]); q(m, "select app_borrar_cuenta()")
S("update intentos_vincular set fecha=fecha-interval '61 minutes'"); r = vueltas(6, m, 10); S("update intentos_vincular set fecha=fecha-interval '61 minutes'"); r += vueltas(1, m, 20); check('a la hora puede otra vez, y diez en un día', [x[0] for x in r] == [True] * 5 + [False] * 2 and 'mañana' in r[-1][1], r)
m = movil(); r = [apunta(*x, 'supermercado') for x in (('600111222', m), ('600111222', m), ('698300002', m))]; q(m, "select app_borrar_cuenta()"); r += [apunta('698300002', m, 'supermercado')]; q(m, "select app_borrar_cuenta()"); r += [apunta('698300002', movil(), 'supermercado')]
check('quien se equivoca dos veces, se apunta, se borra y vuelve no nota nada, ni con la misma sesión ni con la nueva que abre la app', ['tarjeta' in x for x in r] == [False, False, True, True, True], r)
print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
