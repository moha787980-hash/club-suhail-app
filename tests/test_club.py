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
check('no puede cambiarse el cumpleaños para repetir', 'en caja' in err(ANA, "select app_datos(null,'01-01')"))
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
out = []; entra(1, out); entra(1, out, 'supermercado'); check('y 20 al mes. En el Kebab no hay caja: el código se pide al personal', [x['error'] for x in out] == [f'Demasiados intentos. Pide {a} un código para entrar.' for a in ('al personal', 'en caja')], out)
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
g = CK.cursor(); g.execute("set role postgres"); g.execute("select count(*) from auditoria"); n0 = g.fetchone()[0]
g.execute("insert into ofertas(titulo,negocio) values ('Vista','kebab') returning id"); vi = g.fetchone()[0]
g.execute("update ofertas set vistas=vistas+1 where id=%s", (vi,)); g.execute("update ofertas set clics=clics+1 where id=%s", (vi,)); g.execute("update ofertas set titulo='Otra' where id=%s", (vi,)); g.execute("delete from ofertas where id=%s", (vi,))
g.execute("select count(*) from auditoria"); n1 = g.fetchone()[0]; CK.commit()
check('que un cliente mire una oferta no llena el historial del encargado; cambiarla sí se apunta', n1 - n0 == 3, n1 - n0)
print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
