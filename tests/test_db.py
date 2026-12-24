"""Pruebas de la base de datos de Club Suhail contra un PostgreSQL local con el 'shim' de Supabase.
Uso: python3 tests/test_db.py  (necesita la base 'club' ya creada con shim + migración + seed)"""
import psycopg2, uuid, threading, sys
DSN = "host=/tmp port=5499 user=postgres dbname=club"
ok = fails = 0

def conn(uid=None, role='authenticated'):
    c = psycopg2.connect(DSN); c.autocommit = False
    cur = c.cursor()
    cur.execute(f"set role {role}")
    if uid: cur.execute("select set_config('request.jwt.claim.sub', %s, false)", (str(uid),))
    c.commit()
    return c

def q(c, sql, *a):
    cur = c.cursor(); cur.execute(sql, a); r = cur.fetchone() if cur.description else None; c.commit(); return r[0] if r else None

def err(c, sql, *a):
    try: q(c, sql, *a); return None
    except Exception as e: c.rollback(); return str(e).split('\n')[0]

def check(name, cond, extra=''):
    global ok, fails
    if cond: ok += 1; print('  OK  ', name)
    else: fails += 1; print('  FALLO', name, extra)

su = psycopg2.connect(DSN); su.autocommit = True
su.cursor().execute("update reglas set puntos_bienvenida=0")  # las cuentas de abajo empiezan en 0 puntos
admin, cajero, cli_user, intruso = (uuid.uuid4() for _ in range(4))
s = su.cursor()
for u, e in [(admin,'a@x.es'),(cajero,'c@x.es'),(cli_user,'cliente@x.es'),(intruso,'i@x.es')]:
    s.execute("insert into auth.users values (%s,%s)", (str(u), e))
s.execute("insert into staff values (%s,'Encargado','admin','supermercado',true,now())", (str(admin),))
s.execute("insert into staff values (%s,'Hakim','cajero','supermercado',true,now())", (str(cajero),))

A, C, U, X = conn(admin), conn(cajero), conn(cli_user), conn(intruso)
anon = conn(role='anon')

print('Permisos')
check('cliente sin rol no puede usar la caja', 'sin permiso' in (err(U, "select caja_identificar('0000000000050')") or ''))
check('anónimo no puede llamar a la caja', err(anon, "select caja_identificar('0000000000050')") is not None)
check('cajero no puede ajustar puntos', 'solo administrador' in (err(C, "select admin_ajuste(gen_random_uuid(),10,'x')") or ''))
check('anónimo no ve clientes', err(anon, "select count(*) from clientes") is not None)

T = conn(role='service_role'); T.cursor().execute("select set_config('request.jwt.claim.role','service_role',false)"); T.commit()
check('API del TPV (service_role) puede usar la caja', q(T, "select caja_identificar('0000000000099')")['tipo'] == 'nueva')
print('Tarjetas')
r = q(C, "select caja_identificar('0000000000050')"); check('tarjeta nueva detectada', r['tipo'] == 'nueva', r)
check('alta sin consentimiento rechazada', 'consentimiento' in (err(C, "select caja_alta('0000000000050','Fátima','El Amrani','600114521',false,false)") or ''))
r = q(C, "select caja_alta('0000000000050','Fátima','El Amrani','600114521',true,true)"); cid = r['id']
check('alta correcta', r['puntos'] == 0 and r['tarjeta'] == '0000000000050', r)
check('no se puede reutilizar la tarjeta', 'no disponible' in (err(C, "select caja_alta('0000000000050','Otro','','600000000',true,false)") or ''))
check('código inexistente', q(C, "select caja_identificar('1234')")['tipo'] == 'desconocido')

print('Puntos (1 punto cada 5 €, 10 puntos = 1 €)')
r = q(C, "select caja_compra('0000000000050', 4000, 'T-1')"); check('40 € → 8 puntos', r['ganados'] == 8, r)
r = q(C, "select caja_compra('0000000000050', 4000, 'T-1')"); check('mismo ticket no suma dos veces', r['repetido'] and q(A, "select puntos from clientes where id=%s", cid) == 8, r)
r = q(C, "select caja_compra('0000000000050', 700, 'T-2')"); check('7 € → 1 punto y sobran 2 €', r['ganados'] == 1 and q(A,"select resto_cent from clientes where id=%s",cid) == 200, r)
r = q(C, "select caja_compra('0000000000050', 300, 'T-3')"); check('3 € + 2 € sobrantes → 1 punto', r['ganados'] == 1 and q(A,"select resto_cent from clientes where id=%s",cid) == 0, r)
check('saldo 10 puntos', q(A, "select puntos from clientes where id=%s", cid) == 10)
r = q(C, "select caja_identificar('0000000000050')")['cliente']; check('valor de 10 puntos = 1,00 €', r['valor_cent'] == 100 and r['canjeable_puntos'] == 10, r)

print('Descuento en caja')
check('no deja usar más puntos de los que tiene', 'insuficientes' in (err(C, "select caja_compra('0000000000050', 2000, 'T-4', 50)") or ''))
check('no deja canjear fuera del paso', 'de 10 en 10' in (err(C, "select caja_compra('0000000000050', 2000, 'T-4', 5)") or ''))
r = q(C, "select caja_compra('0000000000050', 2000, 'T-DP', 0, 'supermercado', 1000)"); check('doble puntos: 20 € con 10 € de doble → 6 puntos', r['ganados'] == 6 and r['extra_cent'] == 1000, r)
s.execute("update clientes set puntos=puntos-6 where id=%s", (cid,))
r = q(C, "select caja_compra('0000000000050', 2000, 'T-4', 10)")
check('10 puntos = 1 € de descuento, paga 19 € y gana 3 puntos', r['descuento_cent'] == 100 and r['total_cent'] == 1900 and r['ganados'] == 3, r)
check('saldo final 3 puntos', q(A, "select puntos from clientes where id=%s", cid) == 3)

print('App del cliente')
check('teléfono + 4 cifras equivocadas falla', 'no coinciden' in q(U, "select app_vincular('600114521','1234')")['error'])
r = q(U, "select app_vincular('+34 600 11 45 21','0050')"); check('entra con su teléfono (+34 y espacios) y 4 últimas de la tarjeta', r['nombre'] == 'Fátima', r)
for i in range(4): q(X, "select app_vincular('600114521','9999')")
check('tras 5 fallos con ese teléfono se bloquea una hora (aunque acierte)', 'Demasiados intentos' in (q(X, "select app_vincular('600114521','0050')") or {}).get('error',''))
su.cursor().execute("delete from intentos_vincular")
yo = q(U, "select app_yo()"); check('ve sus movimientos', len(yo['movimientos']) >= 4, yo)
check('intruso no ve datos del cliente', q(X, "select count(*) from clientes") == 0 and q(X, "select count(*) from movimientos") == 0)
check('el cliente solo ve su ficha', q(U, "select count(*) from clientes") == 1)
check('cliente no puede escribir puntos directamente', err(U, "update clientes set puntos=9999") is not None)
ofs = q(U, "select count(*) from app_ofertas()"); check('ve ofertas activas', ofs >= 3)

print('Recompensas y doble canje')
q(A, "select admin_ajuste(%s, 100, 'prueba')", cid)
check('ajuste queda en auditoría', q(A, "select count(*) from auditoria where accion='ajuste_puntos'") == 1)
rw = q(A, "select id from recompensas where nombre like 'Suavizante%%'")
stock0 = q(A, "select stock from recompensas where id=%s", rw)
k = q(U, "select app_canjear(%s)", rw); code = k['codigo']
check('pedir el premio no quita puntos todavía', q(A,"select puntos from clientes where id=%s",cid) == 103 and k['segundos'] == 600, k)
r = q(C, "select caja_entregar_canje(%s)", code); check('primera entrega OK', r['ok'], r)
check('al entregar se quitan 30 puntos y 1 de stock', q(A,"select puntos from clientes where id=%s",cid) == 73 and q(A,"select stock from recompensas where id=%s",rw) == stock0-1, k)
r = q(C, "select caja_entregar_canje(%s)", code); check('segunda entrega rechazada', not r['ok'] and r['estado'] == 'entregado', r)

print('Simultaneidad (dos cajas a la vez con el mismo cliente)')
q(A, "select admin_ajuste(%s, %s, 'dejar 30')", cid, 30 - q(A, "select puntos from clientes where id=%s", cid))
res = []
def canje_caja(t):
    c = conn(cajero)
    try: res.append(('ok', q(c, "select caja_compra('0000000000050', 1000, %s, 30)", t)))
    except Exception as e: c.rollback(); res.append(('err', str(e)))
th = [threading.Thread(target=canje_caja, args=(f'S-{i}',)) for i in range(2)]
[t.start() for t in th]; [t.join() for t in th]
okc = sum(1 for r in res if r[0] == 'ok')
check('solo una caja puede gastar los mismos 30 puntos', okc == 1 and q(A,"select puntos from clientes where id=%s",cid) >= 0, res)
check('el saldo nunca es negativo', q(A, "select min(puntos) from clientes") >= 0)

print('Gestión de tarjetas')
check('cajero no puede bloquear', 'solo administrador' in (err(C, "select admin_tarjeta('0000000000050','bloquear')") or ''))
q(A, "select admin_tarjeta('0000000000050','sustituir','0000000000051')")
check('sustituir pasa los puntos a la tarjeta nueva', q(C, "select caja_identificar('0000000000051')")['tipo'] == 'cliente'
      and q(C, "select caja_identificar('0000000000050')")['tipo'] == 'bloqueada')
r = q(A, "select admin_importar_tarjetas(array['2000000000001','2000000000001','12AB','2000000000002'],'supermercado')")
check('importar: 2 nuevas, 1 repetida, 1 a revisar', r['nuevas'] == 2 and r['repetidas'] == 1 and len(r['revisar']) == 1, r)
check('resumen para el panel', q(A, "select admin_resumen()")['socios'] == 1)
check('cajero no ve el resumen', q(C, "select admin_resumen()") is None)

print('Avisos en el móvil')
q(U, "select app_push_guardar('https://push.example/abc','k1','a1')")
check('el cliente activa avisos', q(U, "select app_push_activo()") is True)
check('dirección de aviso no válida rechazada', 'no válida' in (err(U, "select app_push_guardar('http://x','k','a')") or ''))
check('intruso sin tarjeta no puede activar', 'vincula' in (err(X, "select app_push_guardar('https://push.example/z','k','a')") or ''))
check('un cliente no ve los avisos de otros', q(X, "select count(*) from push_subs") == 0)
mid = q(A, "insert into mensajes(titulo,texto,segmento) values ('Hola','Prueba','con_ofertas') returning id")
check('cliente no puede pedir la lista de destinatarios', err(U, "select count(*) from destinatarios_push(%s)", mid) is not None)
check('la lista respeta el permiso de ofertas', q(T, "select count(*) from destinatarios_push(%s)", mid) == 1)
q(U, "select app_preferencias(false)")
check('si quita el permiso, ya no recibe ofertas', q(T, "select count(*) from destinatarios_push(%s)", mid) == 0)
q(U, "select app_push_borrar('https://push.example/abc')")
check('desactivar avisos', q(U, "select app_push_activo()") is False)

print('Dos tiendas, dos saldos')
def saldo(i): return q(A, "select puntos from clientes where id=%s", i)
cajK = uuid.uuid4(); s.execute("insert into auth.users values (%s,'k@x.es')", (str(cajK),)); s.execute("insert into staff values (%s,'Caja Kebab','cajero','kebab',true,now())", (str(cajK),))
K = conn(cajK)
s.execute("update reglas set empieza=null, puntos_bienvenida=5 where negocio='kebab'")
kb, sp, otro = (conn(uuid.uuid4()) for _ in range(3))
ALTA = "select app_alta(%s,%s,%s,%s,%s,%s,%s)"
check('alta sin permiso de datos rechazada', 'permiso' in q(kb, ALTA, 'Ana', '611000001', False, True, 'kebab', None, None)['error'])
a = q(kb, ALTA, 'Ana', '611 00 00 01', True, True, 'kebab', '1990-05-01', None)
check('alta en el Kebab: tarjeta 963 y bienvenida', a['tarjeta'].startswith('963') and a['puntos'] == 5 and a['negocio'] == 'kebab', a)
b = q(sp, ALTA, 'Ana', '611000001', True, False, 'supermercado', None, None)
check('el mismo teléfono, otra cuenta en el Supermercado', b['tarjeta'][:3] == '962' and b['tarjeta'][3] in '56789' and b['id'] != a['id'] and b['puntos'] == 0, b)
ean = lambda n: (sum(int(x) * (3 if i % 2 else 1) for i, x in enumerate(n))) % 10 == 0
check('los dos códigos cumplen el EAN-13', ean(a['tarjeta']) and ean(b['tarjeta']))
check('un móvil, una cuenta', 'ya tiene una cuenta' in q(kb, ALTA, 'Ana', '611000002', True, True, 'kebab', None, None)['error'])
check('teléfono repetido en la misma tienda', q(otro, ALTA, 'Eva', '611000001', True, True, 'kebab', None, None).get('existe') is True)
check('el cajero del Supermercado no toca el Kebab', 'sin permiso' in (err(C, "select caja_compra(%s,1000,'K-0',0,'kebab')", a['tarjeta']) or ''))
r = q(K, "select caja_compra(%s,1000,'K-1',0,'kebab')", a['tarjeta']); check('Kebab: 10 € son 10 puntos, 1 €', r['ganados'] == 10 and r['cliente']['puntos'] == 15 and r['cliente']['canjeable_cent'] == 100, r)
check('el Supermercado no se entera', saldo(b['id']) == 0)
check('la tarjeta del Kebab no vale en el Supermercado', q(C, "select caja_identificar(%s)", a['tarjeta'])['tipo'] == 'desconocido' and 'no válida' in (err(C, "select caja_compra(%s,1000,'S-0')", a['tarjeta']) or ''))
r = q(C, "select caja_compra(%s,1000,'K-1')", b['tarjeta']); check('el mismo número de ticket en otra tienda sí vale', r['repetido'] is False and r['ganados'] == 2, r)
s.execute("insert into tarjetas(codigo,serie) values ('9630000000017','kebab')")
check('una tarjeta de plástico inventada no vale', 'no vale' in q(otro, ALTA, 'Eva', '611000003', True, True, 'kebab', None, '9630000000000')['error'])
check('las del Supermercado no se activan desde la app', 'caja' in q(otro, ALTA, 'Eva', '611000003', True, True, 'supermercado', None, '0000000000077')['error'])
e = q(otro, ALTA, 'Eva', '611000003', True, True, 'kebab', None, '9 630000 000017'); check('alta con la tarjeta de plástico del Kebab', e['tarjeta'] == '9630000000017', e)
s.execute("update reglas set empieza='2999-01-01' where negocio='kebab'")
check('antes de que empiece el Club no suma', q(K, "select caja_compra(%s,1000,'K-X',0,'kebab')", e['tarjeta'])['ganados'] == 0)
s.execute("update reglas set empieza=null where negocio='kebab'")

print('App: todo en una llamada')
i = q(kb, "select app_inicio('kebab')"); check('inicio con cuenta', i['yo']['puntos'] == 15 and i['negocio']['id'] == 'kebab' and len(i['yo']['movimientos']) == 2, i['yo'])
check('una sesión del Kebab no abre la del Supermercado', q(kb, "select app_inicio('supermercado')")['yo'] is None)
i = q(anon, "select app_inicio('supermercado')"); check('sin cuenta se ven ofertas y premios', i['yo'] is None and len(i['ofertas']) >= 1 and len(i['premios']) >= 1)
check('las ofertas son solo de esa tienda', all('Kebab' not in o['titulo'] for o in i['ofertas']))

print('Devoluciones')
P0 = saldo(a['id'])
r = q(K, "select caja_devolver('K-1',400,'D-1','kebab')"); check('devolver 4 € quita 4 puntos', r['quitados'] == 4 and saldo(a['id']) == P0 - 4, r)
r = q(K, "select caja_devolver('K-1',400,'D-1','kebab')"); check('la misma devolución no resta dos veces', r['repetido'] and saldo(a['id']) == P0 - 4, r)
check('no se devuelve más de lo que costó', 'más de lo que' in (err(K, "select caja_devolver('K-1',700,'D-2','kebab')") or ''))
q(K, "select caja_devolver('K-1',null,'D-3','kebab')"); check('devolver el resto deja el saldo de antes', saldo(a['id']) == 5)
check('ya devuelto entero', 'ya está devuelto' in (err(K, "select caja_devolver('K-1',null,'D-4','kebab')") or ''))
check('ticket que no existe', 'no hay ninguna compra' in (err(K, "select caja_devolver('NADA',null,null,'kebab')") or ''))
q(C, "select caja_compra(%s,500,'super-caja-1:900')", b['tarjeta']); r = q(C, "select caja_devolver('900')"); check('devolver con el número de ticket de la caja, sin su nombre', r['importe_cent'] == 500 and r['cliente']['puntos'] == 2, r)
S0 = q(C, "select caja_identificar(%s)", b['tarjeta'])['cliente']
for n in range(5):
    q(C, "select caja_compra(%s,499,%s)", b['tarjeta'], f'T{n}'); q(C, "select caja_devolver(%s)", f'T{n}')
S1 = q(C, "select caja_identificar(%s)", b['tarjeta'])['cliente']; check('comprar y devolver muchas veces no da puntos', S0['puntos'] == S1['puntos'] and S0['resto_cent'] == S1['resto_cent'], (S0, S1))
q(K, "select caja_compra(%s,5000,'K-2',0,'kebab')", a['tarjeta']); q(K, "select caja_compra(%s,500,'K-3',50,'kebab')", a['tarjeta'])
r = q(K, "select caja_devolver('K-2',null,null,'kebab')"); check('si ya los gastó, quedan pendientes', r['quitados'] == 5 and r['pendientes'] == 45 and saldo(a['id']) == 0, r)
r = q(K, "select caja_compra(%s,6000,'K-4',0,'kebab')", a['tarjeta']); check('la compra siguiente paga lo pendiente', r['ganados'] == 60 and r['cliente']['puntos'] == 15 and r['cliente']['deuda'] == 0, r)
r = q(K, "select caja_devolver('K-3',null,null,'kebab')"); check('al devolver vuelven los puntos usados', r['devueltos'] == 50 and saldo(a['id']) == 65, r)
check('el historial cuadra con el saldo', q(A, "select sum(puntos) from movimientos where cliente_id=%s", a['id']) == 65)

print('Premios que caducan')
s.execute("insert into recompensas(negocio,nombre,puntos,stock) values ('kebab','Bebida',10,2) returning id"); pr = s.fetchone()[0]
s.execute("select id from recompensas where negocio='supermercado' limit 1"); ps = s.fetchone()[0]
check('no se puede pedir un premio de la otra tienda', 'no disponible' in (err(kb, "select app_canjear(%s)", ps) or ''))
k1 = q(kb, "select app_canjear(%s)", pr)['codigo']; k2 = q(kb, "select app_canjear(%s)", pr)['codigo']
check('pedir otro código anula el anterior', q(K, "select caja_entregar_canje(%s,'kebab')", k1)['estado'] == 'anulado')
check('un premio del Kebab no se entrega en el Supermercado', 'otra tienda' in (err(C, "select caja_entregar_canje(%s)", k2) or '') and q(C, "select caja_identificar(%s)", k2)['tipo'] == 'desconocido')
s.execute("update canjes set caduca=now()-interval '1 second' where codigo=%s", (k2,))
r = q(K, "select caja_entregar_canje(%s,'kebab')", k2); check('código caducado: no se entrega ni quita puntos', r['estado'] == 'caducado' and not r['ok'] and saldo(a['id']) == 65, r)
k3 = q(kb, "select app_canjear(%s)", pr)['codigo']; res = []
def entrega():
    c = conn(cajK); res.append(q(c, "select caja_entregar_canje(%s,'kebab')", k3)['ok'])
th = [threading.Thread(target=entrega) for _ in range(4)]; [t.start() for t in th]; [t.join() for t in th]
check('cuatro cajas a la vez: el premio sale una sola vez', sorted(res) == [False, False, False, True] and saldo(a['id']) == 55, res)
check('el cliente ve que ya está entregado', q(kb, "select app_canje_estado(%s)", k3) == 'entregado' and q(sp, "select app_canje_estado(%s)", k3) is None)
k4 = q(kb, "select app_canjear(%s)", pr)['codigo']; q(A, "select admin_ajuste(%s,-50,'prueba')", a['id'])
check('si ya no tiene puntos, no se entrega', q(K, "select caja_entregar_canje(%s,'kebab')", k4)['estado'] == 'sin_puntos')

print('Ofertas que se activan')
s.execute("select id from ofertas where negocio='kebab' limit 1"); of = s.fetchone()[0]
q(kb, "select app_cupon(%s)", of); r = q(K, "select caja_identificar(%s,'kebab')", a['tarjeta']); check('la caja ve el cupón activado', [x['id'] for x in r['cupones']] == [of], r)
check('se usa una vez', q(K, "select caja_usar_cupon(%s,%s,'kebab')", a['tarjeta'], of)['ok'] and not q(K, "select caja_usar_cupon(%s,%s,'kebab')", a['tarjeta'], of)['ok'])
q(kb, "select app_cupon(%s,false)", of); q(kb, "select app_cupon(%s)", of); check('quitarlo y ponerlo no lo renueva', not q(K, "select caja_usar_cupon(%s,%s,'kebab')", a['tarjeta'], of)['ok'])
check('no se activa una oferta de la otra tienda', 'no disponible' in (err(sp, "select app_cupon(%s)", of) or ''))

print('Puntos dobles, cumpleaños y caducidad')
s.execute("update reglas set fechas_dobles=jsonb_build_object(to_char(hoy(),'YYYY-MM-DD'),2) where negocio='kebab'")
r = q(K, "select caja_compra(%s,1000,'K-5',0,'kebab')", a['tarjeta']); check('día de puntos dobles', r['ganados'] == 20, r)
s.execute("update reglas set fechas_dobles='{}' where negocio='kebab'")
r = q(K, "select caja_devolver('K-5',null,null,'kebab')"); check('se devuelve lo que se dio aquel día, aunque hoy no sea doble', r['quitados'] == 20, r)
check('el cumpleaños no se puede cambiar', 'ya está puesto' in q(kb, "select app_datos('Ana','1991-01-01')")['error'])
s.execute("update reglas set puntos_cumple=20 where negocio='kebab'"); s.execute("update clientes set cumple=hoy()-interval '30 years', cumple_puesto=now()-interval '8 days' where id=%s", (a['id'],))
P0 = saldo(a['id']); s.execute("select tareas_diarias()"); s.execute("select tareas_diarias()"); check('regalo de cumpleaños, una vez al año', saldo(a['id']) == P0 + 20)
s.execute("update clientes set cumple=hoy()-interval '30 years', cumple_puesto=now() where id=%s", (e['id'],)); s.execute("select tareas_diarias()")
check('poner hoy el cumpleaños no da regalo', saldo(e['id']) == 5)
q(A, "select admin_ajuste(%s,7,'prueba')", b['id'])
s.execute("update clientes set ultima_compra=now()-interval '12 months'+interval '10 days' where id=%s", (b['id'],)); s.execute("select tareas_diarias()"); s.execute("select tareas_diarias()")
i = q(sp, "select app_inicio('supermercado')"); check('aviso antes de caducar, una sola vez', i['yo']['avisar_caducan'] and len([m for m in i['mensajes'] if 'caducan' in m['titulo']]) == 1, i['mensajes'])
s.execute("update clientes set ultima_compra=now()-interval '13 months' where id=%s", (b['id'],)); s.execute("select tareas_diarias()"); check('caducan al año sin comprar', saldo(b['id']) == 0)
check('el cliente no puede lanzar la caducidad', err(kb, "select caducar_puntos()") is not None and err(kb, "select tareas_diarias()") is not None)

print('Cambio de móvil')
nuevo = conn(uuid.uuid4()); r = q(K, "select caja_codigo_entrada('611000001','kebab')")
check('entra con el código de la caja', q(nuevo, "select app_vincular('611000001',%s,'kebab')", r['codigo'])['id'] == a['id'])
check('ese código solo vale una vez', 'error' in q(conn(uuid.uuid4()), "select app_vincular('611000001',%s,'kebab')", r['codigo']))

print('Panel')
h = q(A, "select admin_historial(%s)", a['id']); check('el historial dice quién corrigió', any(x['tipo'] == 'ajuste' and x['quien'] == 'Encargado' and x['detalle'] == 'prueba' for x in h))
check('el cajero no ve el historial', q(C, "select admin_historial(%s)", a['id']) is None)
R = q(A, "select admin_resumen('kebab')"); check('resumen por tienda', R['socios'] == 2 and R['nuevos_30d'] == 2 and R['vuelven_30d'] == 0 and R['top_premios'][0]['nombre'] == 'Bebida', R)
s.execute("update movimientos set fecha=fecha-interval '3 days' where ticket='K-1'"); check('clientes que vuelven', q(A, "select admin_resumen('kebab')")['vuelven_30d'] == 1)
q(kb, "select app_push_guardar('https://push.example/kb','k','a')"); mid = q(A, "insert into mensajes(titulo,texto,segmento,negocio) values ('Hola','x','con_ofertas','supermercado') returning id")
check('un aviso del Supermercado no llega a los del Kebab', q(T, "select count(*) from destinatarios_push(%s)", mid) == 0)

print('Permisos')
q(nuevo, "select app_borrar_cuenta()"); check('borrar la cuenta quita los datos y bloquea la tarjeta', q(A, "select nombre||puntos||coalesce(telefono,'') from clientes where id=%s", a['id']) == '(baja)0' and q(K, "select caja_identificar(%s,'kebab')", a['tarjeta'])['tipo'] == 'bloqueada' and q(kb, "select app_yo()") is None)
s.execute("""select r.rolname, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace, pg_roles r
  where n.nspname='public' and r.rolname in ('anon','authenticated') and has_function_privilege(r.oid,p.oid,'execute') and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')""")
per = s.fetchall(); an = {f for r, f in per if r == 'anon'}; au = {f for r, f in per if r == 'authenticated'}
check('sin cuenta solo se puede ver la tienda', an == {'es_staff', 'app_inicio', 'app_ofertas', 'app_oferta_evento'}, an)
check('con cuenta no se llega a las funciones internas', not au & {'resumen_cliente','auditar','dar_bienvenida','borrar_datos','tareas_diarias','destinatarios_push','avisos_push','codigo_digital','puede_caja'}, au)
for t in ('cupones','avisos','codigos_entrada','accesos','cajas','intentos_vincular'): check(f'nadie lee la tabla {t}', err(kb, f'select count(*) from {t}') is not None and err(anon, f'select count(*) from {t}') is not None)

print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
