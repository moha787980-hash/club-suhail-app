"""Pruebas de la base de datos de Club Suhail contra un PostgreSQL local con el 'shim' de Supabase.
Uso: python3 tests/test_db.py  (necesita la base 'club' ya creada con shim + migración + seed)"""
import psycopg2, uuid, threading, sys, os
DSN = "host=/tmp port=5499 user=postgres dbname=" + os.environ.get("BD", "club")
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
su.cursor().execute("update reglas set puntos_bienvenida=0, centimos_por_tramo=500 where negocio='supermercado'")  # las cuentas de abajo empiezan en 0 puntos
admin, cajero, cli_user, intruso = (uuid.uuid4() for _ in range(4))
s = su.cursor()
for u, e in [(admin,'a@x.es'),(cajero,'c@x.es'),(cli_user,'cliente@x.es'),(intruso,'i@x.es')]:
    s.execute("insert into auth.users values (%s,%s)", (str(u), e))
s.execute("insert into staff values (%s,'Encargado','admin','supermercado',true,now())", (str(admin),))
s.execute("insert into staff values (%s,'Irene','cajero','supermercado',true,now())", (str(cajero),))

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
check('las 4 cifras de una de plástico no bastan', 'Pide en caja' in q(X, "select app_vincular('600114521','0050')")['error'])
k = q(C, "select caja_codigo_app('0000000000050')")['codigo']; r = q(U, "select app_vincular('+34 600 11 45 21',%s)", k); check('entra con su teléfono (+34 y espacios) y el código que da la caja', r['nombre'] == 'Fátima', r)
check('el código vale una sola vez', 'error' in q(X, "select app_vincular('600114521',%s)", k))
for i in range(4): q(X, "select app_vincular('600114521','9999')")
check('tras 5 fallos con ese teléfono se bloquea una hora (aunque acierte)', 'Demasiados intentos' in (q(X, "select app_vincular('600114521','0050')") or {}).get('error',''))
su.cursor().execute("delete from intentos_vincular")
yo = q(U, "select app_yo()"); check('ve sus movimientos', len(yo['movimientos']) >= 4, yo)
check('intruso no ve datos del cliente', q(X, "select count(*) from clientes") == 0 and q(X, "select count(*) from movimientos") == 0)
check('el cliente solo ve su ficha', q(U, "select count(*) from clientes") == 1)
check('cliente no puede escribir puntos directamente', err(U, "update clientes set puntos=9999") is not None)
check('ve las ofertas de su club y ninguna del Kebab', q(U, "select count(*) from app_ofertas()") >= 1 and q(U, "select count(*) from app_ofertas() where negocio='kebab'") == 0)

print('Recompensas y doble canje')
q(A, "select admin_ajuste(%s, 100, 'prueba')", cid)
check('ajuste queda en auditoría', q(A, "select count(*) from auditoria where accion='ajuste_puntos'") == 1)
rw = q(A, "select id from recompensas where nombre like 'Suavizante%%'")
stock0 = q(A, "select stock from recompensas where id=%s", rw)
k = q(U, "select app_canjear(%s)", rw); code = k['codigo']
check('pedir el premio no quita puntos todavía', q(A,"select puntos from clientes where id=%s",cid) == 103 and 0 < k['segundos'] <= 600, k)
r = q(C, "select caja_entregar_canje(%s)", code); check('primera entrega OK', r['ok'], r)
check('al entregarlo descuenta 30 puntos y 1 de stock', q(A,"select puntos from clientes where id=%s",cid) == 73 and q(A,"select stock from recompensas where id=%s",rw) == stock0-1)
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
q(U, "select app_push_guardar('https://fcm.googleapis.com/abc','k1','a1')")
check('el cliente activa avisos', q(U, "select app_push_activo()") is True)
check('dirección de aviso no válida rechazada', 'no válida' in (err(U, "select app_push_guardar('http://x','k','a')") or ''))
check('intruso sin tarjeta no puede activar', 'vincula' in (err(X, "select app_push_guardar('https://fcm.googleapis.com/z','k','a')") or ''))
check('un cliente no ve los avisos de otros', 'permission denied' in (err(X, "select count(*) from push_subs") or ''))
mid = q(A, "insert into mensajes(titulo,texto,segmento) values ('Hola','Prueba','con_ofertas') returning id")
check('cliente no puede pedir la lista de destinatarios', err(U, "select count(*) from destinatarios_push(%s)", mid) is not None)
check('la lista respeta el permiso de ofertas', q(T, "select count(*) from destinatarios_push(%s)", mid) == 1)
q(U, "select app_preferencias(false)")
check('si quita el permiso, ya no recibe ofertas', q(T, "select count(*) from destinatarios_push(%s)", mid) == 0)
q(U, "select app_push_borrar('https://fcm.googleapis.com/abc')")
check('desactivar avisos', q(U, "select app_push_activo()") is False)

print(f'\n{ok} correctas, {fails} fallos'); sys.exit(1 if fails else 0)
