"""Servidor de PRUEBAS que imita lo justo de Supabase (Auth + PostgREST + Storage + funciones)
sobre el PostgreSQL local, para probar las páginas web de punta a punta con las reglas de seguridad reales (RLS).
NO es para producción. Uso: python3 tests/mock_supabase.py  → http://localhost:8787   (con BD=otra PUERTO=otro caben varios a la vez)"""
import json, os, re, uuid, psycopg2, psycopg2.extras, mimetypes
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qsl, unquote
BD = os.environ.get('BD') or 'club'; DSN = "host=/tmp port=5499 user=postgres dbname=" + BD
WEB = os.environ.get('WEB') or os.path.join(os.path.dirname(__file__), '..', 'web')
mimetypes.add_type('image/webp', '.webp'); mimetypes.add_type('font/woff2', '.woff2'); mimetypes.add_type('application/wasm', '.wasm')
UP = '/tmp/club_uploads' + ('' if BD == 'club' else '_' + BD); os.makedirs(UP, exist_ok=True)
EMBEDS = {('clientes', 'tarjetas'): "(select coalesce(jsonb_agg(jsonb_build_object({cols})),'[]') from tarjetas e where e.cliente_id = m.id)",
          ('movimientos', 'clientes'): "(select jsonb_build_object({cols}) from clientes e where e.id = m.cliente_id)",
          ('tarjetas', 'clientes'): "(select jsonb_build_object({cols}) from clientes e where e.id = m.cliente_id)"}
# con qué número contesta PostgREST a cada error de la base (lo que no está aquí, 400)
ESTADO = {'23503': 409, '23505': 409, '42501': 403, '42883': 404, '42P01': 404, '57014': 500, '40001': 500, '40P01': 500, 'P0002': 500, 'P0003': 500}
OPS = {'eq': '=', 'neq': '<>', 'like': 'like', 'ilike': 'ilike', 'gt': '>', 'gte': '>=', 'lt': '<', 'lte': '<='}

def ident(s):
    if not re.fullmatch(r'[a-z_][a-z0-9_]*', s): raise ValueError('nombre no válido ' + s)
    return s

def cond(col, expr, params):
    op, _, val = expr.partition('.')
    if op == 'is': return f"m.{ident(col)} is {'null' if val=='null' else ('true' if val=='true' else 'false')}"
    if op in ('like', 'ilike'): val = val.replace('*', '%')
    params.append(val); return f"m.{ident(col)}::text {OPS[op]} %s" if op in ('like','ilike') else f"m.{ident(col)} {OPS[op]} %s"

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, body=None, ctype='application/json', guarda=False):
        b = b'' if body is None else (body if isinstance(body, bytes) else json.dumps(body, default=str).encode())
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(b)))
        if guarda: self.send_header('Cache-Control', 'max-age=600')
        self.send_header('Access-Control-Allow-Origin', '*'); self.end_headers(); self.wfile.write(b)
    def body(self):
        n = int(self.headers.get('Content-Length') or 0); return self.rfile.read(n) if n else b''
    def apunta(self, nombre):   # Supabase apunta cada archivo subido en storage.objects
        c = psycopg2.connect(DSN); c.cursor().execute("insert into storage.objects(bucket_id,name) values('fotos',%s)", (nombre,)); c.commit(); c.close()
    def user(self):
        t = (self.headers.get('Authorization') or '').replace('Bearer ', '')
        return 'servicio' if t == 'servicio' else t[4:] if t.startswith('tok-') else None
    def caducada(self):   # una sesión que ya no vale no es lo mismo que no tener sesión
        t = (self.headers.get('Authorization') or '').replace('Bearer ', ''); return t not in ('', 'anon') and not self.user()
    def db(self, uid):
        c = psycopg2.connect(DSN); cur = c.cursor()
        if uid == 'servicio':
            cur.execute("set role service_role"); cur.execute("select set_config('request.jwt.claim.role','service_role',true)"); return c, cur
        cur.execute('set role ' + ('authenticated' if uid else 'anon'))
        cur.execute("select set_config('request.jwt.claim.sub', %s, true), set_config('request.jwt.claim.role', %s, true)", (uid or '', 'authenticated' if uid else 'anon'))
        return c, cur
    def sesion(self, uid, email):
        return {'access_token': 'tok-' + uid, 'refresh_token': 'r-' + uid, 'expires_at': 4102444800, 'user': {'id': uid, 'email': email}}
    def do_OPTIONS(self):
        self.send_response(204); self.send_header('Access-Control-Allow-Origin','*'); self.send_header('Access-Control-Allow-Headers','*'); self.send_header('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS'); self.end_headers()
    def do_GET(self): self.route('GET')
    def do_POST(self): self.route('POST')
    def do_PATCH(self): self.route('PATCH')
    def do_DELETE(self): self.route('DELETE')

    def route(self, method):
        u = urlparse(self.path); p = u.path
        try:
            if p.startswith('/auth/v1/'): return self.auth(method, p, u.query)
            if p.startswith('/rest/v1/') and self.caducada(): self.body(); return self.send(401, {'code': 'PGRST301', 'message': 'JWT expired'})
            if p.startswith('/rest/v1/rpc/'): return self.rpc(p.split('/')[-1])
            if p.startswith('/rest/v1/'): return self.rest(method, p.split('/')[-1], u.query)
            if p.startswith('/storage/v1/object/public/fotos/'):
                f = os.path.join(UP, os.path.basename(p)); return self.send(200, open(f, 'rb').read(), mimetypes.guess_type(f)[0] or 'image/jpeg')
            if p.startswith('/storage/v1/object/fotos/'):
                open(os.path.join(UP, os.path.basename(p)), 'wb').write(self.body()); self.apunta(p.split('/object/fotos/')[1]); return self.send(200, {'Key': p})
            if p == '/functions/v1/personal': return self.personal()
            if p == '/functions/v1/enviar-push': return self.avisos()
            if p == '/functions/v1/tpv': return self.tpv_de_verdad() if os.environ.get('TPV') else self.tpv()
            if p == '/js/config.js':
                return self.send(200, b"window.CLUB_CONFIG={url:location.origin,anonKey:'anon',app:window.CLUB_CONFIG_APP||'cliente'};", 'application/javascript')
            f = os.path.normpath(os.path.join(WEB, p.lstrip('/') or 'index.html'))
            if not f.startswith(os.path.normpath(WEB)) or not os.path.isfile(f): return self.send(404, {'message': 'no existe'})
            return self.send(200, open(f, 'rb').read(), mimetypes.guess_type(f)[0] or 'application/octet-stream', bool(os.environ.get('GUARDA')) and f.endswith(('.js', '.css')))   # con GUARDA, el navegador se queda el código 10 minutos, como en GitHub
        except psycopg2.Error as e:
            return self.send(401 if e.pgcode == '42501' and not self.user() else ESTADO.get(e.pgcode, 400), {'code': e.pgcode, 'message': (e.pgerror or str(e)).split('\n')[0].replace('ERROR:  ', '')})
        except Exception as e:
            return self.send(400, {'message': str(e)})

    # los avisos al móvil: aquí no se manda nada, se apunta a quién le llegaría
    def avisos(self):
        b = json.loads(self.body() or b'{}'); uid = self.user(); c = psycopg2.connect(DSN); cur = c.cursor()
        if b.get('comanda'):
            cur.execute("select 1 from comandas k join staff s on s.user_id=%s and s.activo where k.id=%s and (s.rol='admin' or (s.negocio=k.negocio and (s.permisos is null or 'pedidos'=any(s.permisos))))", (uid, b['comanda']))
            if not cur.fetchone(): return self.send(403, {'error': 'sin permiso'})
            cur.execute('select count(*) from destinatarios_comanda(%s)', (b['comanda'],))
        else:
            cur.execute("select 1 from staff where user_id=%s and activo and rol='admin'", (uid,))
            if not cur.fetchone(): return self.send(403, {'error': 'solo administrador'})
            cur.execute('select count(*) from destinatarios_push(%s)', (b['mensaje'],))
        n = cur.fetchone()[0]; c.close(); return self.send(200, {'enviados': n, 'total': n})

    def auth(self, method, p, query):
        b = json.loads(self.body() or b'{}'); su = psycopg2.connect(DSN); su.autocommit = True; c = su.cursor()
        if p.endswith('/user'):   # de quién es esta sesión: lo preguntan las funciones del servidor
            c.execute('select id, email from auth.users where id::text=%s', (self.user() or '',)); r = c.fetchone()
            return self.send(200, {'id': str(r[0]), 'email': r[1], 'aud': 'authenticated'}) if r else self.send(403, {'code': 403, 'error_code': 'bad_jwt', 'msg': 'invalid JWT: unable to parse or verify signature'})
        if '/admin/users' in p:
            if self.user() != 'servicio': return self.send(403, {'code': 403, 'error_code': 'not_admin', 'msg': 'User not allowed'})
            if method in ('GET', 'DELETE'):
                uid = p.split('/')[-1]; c.execute('delete from auth.users where id::text=%s returning id' if method == 'DELETE' else 'select id from auth.users where id::text=%s', (uid,))
                return self.send(200, {'id': uid}) if c.fetchone() else self.send(404, {'code': 404, 'error_code': 'user_not_found', 'msg': 'User not found'})
            c.execute('select 1 from auth.users where lower(email)=lower(%s)', (b['email'],))
            if c.fetchone(): return self.send(422, {'code': 422, 'error_code': 'email_exists', 'msg': 'A user with this email address has already been registered'})
            uid = str(uuid.uuid4()); c.execute('insert into auth.users values (%s,%s)', (uid, b['email'])); return self.send(200, {'id': uid, 'email': b['email'], 'aud': 'authenticated'})
        if p.endswith('/token') and 'refresh_token' in query:
            c.execute('select id, email from auth.users where id::text=%s', (str(b.get('refresh_token') or '')[2:],)); r = c.fetchone()
            return self.send(200, self.sesion(str(r[0]), r[1])) if r else self.send(400, {'code': 400, 'error_code': 'refresh_token_not_found', 'msg': 'Invalid Refresh Token: Refresh Token Not Found'})
        if p.endswith('/otp'): return self.send(200, {})
        if p.endswith('/signup'):
            uid = str(uuid.uuid4()); c.execute('insert into auth.users values (%s,null)', (uid,)); return self.send(200, self.sesion(uid, None))
        if p.endswith('/verify'):
            if b.get('token') != '123456': return self.send(400, {'msg': 'Token has expired or is invalid'})
            c.execute('select id from auth.users where email=%s', (b['email'],)); r = c.fetchone()
            uid = str(r[0]) if r else str(uuid.uuid4())
            if not r: c.execute('insert into auth.users values (%s,%s)', (uid, b['email']))
            return self.send(200, self.sesion(uid, b['email']))
        if p.endswith('/token'):
            c.execute('select id from auth.users where email=%s', (b.get('email'),)); r = c.fetchone()
            if not r or b.get('password') != 'clave1234': return self.send(400, {'error_description': 'Invalid login credentials'})
            return self.send(200, self.sesion(str(r[0]), b['email']))
        if p.endswith('/logout'): return self.send(204)

    def rpc(self, fn):
        args = json.loads(self.body() or b'{}'); uid = self.user(); c, cur = self.db(uid)
        cur.execute("select proretset, prorettype::regtype::text, coalesce(proargnames,'{}'), array(select format_type(t,null) from unnest(proargtypes) with ordinality z(t,o) order by o) from pg_proc where proname=%s", (ident(fn),)); f = cur.fetchone()
        if not f: return self.send(404, {'code': 'PGRST202', 'message': f'Could not find the function public.{fn} in the schema cache'})
        retset, rtype, nom, tip = f; tip = dict(zip(nom, tip))
        named = ', '.join(f"{ident(k)} => %s" for k in args); vals = [json.dumps(v) if tip.get(k) in ('json', 'jsonb') else v for k, v in args.items()]
        if retset: cur.execute(f"select coalesce(jsonb_agg(x),'[]') from {fn}({named}) x", vals)
        else: cur.execute(f"select to_jsonb({fn}({named}))", vals)
        r = cur.fetchone()[0]; c.commit(); c.close()
        return self.send(200, r) if r is not None else self.send(200 if rtype != 'void' else 204, None if rtype == 'void' else b'null')

    def rest(self, method, table, query):
        ident(table); uid = self.user(); c, cur = self.db(uid)
        qs = parse_qsl(query, keep_blank_values=True); where = []; params = []; order = ''; limit = ''; sel = 'm.*'; extra = ''
        for k, v in qs:
            if k == 'select':
                parts = re.findall(r'(\w+)\(([^)]*)\)', v)
                for rel, cols in parts:
                    cs = ','.join(f"'{ident(x)}', e.{ident(x)}" for x in cols.split(','))
                    extra += ', ' + EMBEDS[(table, rel)].format(cols=cs) + f' as {rel}'
            elif k == 'order':
                order = ' order by ' + ', '.join(f"m.{ident(o.split('.')[0])} {'desc' if o.endswith('.desc') else 'asc'}" for o in v.split(','))
            elif k == 'limit': limit = f' limit {int(v)}'
            elif k == 'or':
                ors = [cond(x.split('.', 1)[0], x.split('.', 1)[1], params) for x in v.strip('()').split(',')]
                where.append('(' + ' or '.join(ors) + ')')
            else: where.append(cond(k, v, params))
        w = (' where ' + ' and '.join(where)) if where else ''
        if method == 'GET':
            cur.execute(f"select coalesce(jsonb_agg(z),'[]') from (select {sel}{extra} from {table} m{w}{order}{limit}) z", params)
        elif method == 'POST':
            row = json.loads(self.body()); cols = ','.join(map(ident, row))
            cur.execute(f"with m as (insert into {table}({cols}) select {cols} from json_populate_record(null::{table}, %s) returning *) select coalesce(jsonb_agg(m),'[]') from m", [json.dumps(row)])
        elif method == 'PATCH':
            row = json.loads(self.body()); sets = ', '.join(f"{ident(k)} = nuevo.{ident(k)}" for k in row)
            cur.execute(f"with m as (update {table} m set {sets} from json_populate_record(null::{table}, %s) nuevo{w} returning m.*) select coalesce(jsonb_agg(m),'[]') from m", [json.dumps(row)] + params)
        elif method == 'DELETE':
            cur.execute(f"delete from {table} m{w}", params); c.commit(); return self.send(204)
        r = cur.fetchone()[0]; c.commit(); c.close(); return self.send(200, r)

    def tpv_de_verdad(self):
        # la función real, supabase/functions/tpv, corriendo aparte con Deno
        import urllib.request, urllib.error
        r = urllib.request.Request(os.environ['TPV'], self.body(), {k: self.headers[k] for k in ('Content-Type', 'x-caja-id', 'x-caja-clave') if self.headers.get(k)})
        try:
            with urllib.request.urlopen(r, timeout=30) as x: return self.send(x.status, x.read())
        except urllib.error.HTTPError as e: return self.send(e.code, e.read())

    def tpv(self):
        # igual que supabase/functions/tpv: comprueba la caja y llama a las funciones como service_role
        import hashlib
        cid=self.headers.get('x-caja-id') or ''; cl=self.headers.get('x-caja-clave') or ''
        su=psycopg2.connect(DSN); c=su.cursor(); c.execute("select negocio,clave_hash from cajas where id=%s and activa",(cid,)); r=c.fetchone()
        if not r or r[1]!=hashlib.sha256(cl.encode()).hexdigest(): return self.send(401,{'error':'caja no autorizada'})
        neg=r[0]; b=json.loads(self.body() or b'{}')
        c.execute("set role service_role"); c.execute("select set_config('request.jwt.claim.role','service_role',true)")
        a=b.get('accion')
        try:
            if a=='identificar': c.execute("select caja_identificar(%s,%s)",(str(b.get('codigo','')),neg))
            elif a=='compra': c.execute("select caja_compra(%s,%s,%s,%s,%s,%s)",(str(b.get('codigo','')),round(float(b.get('importe_cent'))),cid+':'+str(b.get('ticket')),int(b.get('usar_puntos') or 0),neg,int(round(float(b.get('extra_cent') or 0)))))
            elif a=='alta': c.execute("select caja_alta(%s,%s,%s,%s,%s,%s,%s)",(b.get('codigo',''),b.get('nombre',''),b.get('apellidos',''),b.get('telefono',''),b.get('acepta_datos') is True,b.get('acepta_ofertas') is True,neg))
            elif a=='socios': c.execute("select caja_socios(%s,%s)",(b.get('desde') or None,neg))
            elif a=='codigo_app': c.execute("select caja_codigo_app(%s,%s)",(str(b.get('codigo','')),neg))
            elif a=='ticket': c.execute("select caja_ticket(%s,%s,%s)",(cid+':'+str(b.get('ticket')),json.dumps(b.get('detalle') or {}),neg))
            elif a=='ofertas': c.execute("select caja_ofertas(%s,%s)",(json.dumps(b.get('ofertas')),neg))
            elif a=='copia': c.execute("select caja_copia(%s)",(neg,))
            elif a=='oferta_foto':
                import base64
                ext=re.match(r'data:image/(\w+);',b['foto']).group(1).replace('jpeg','jpg'); f=f"{b['hash']}{'-ll' if b.get('llena') else ''}.{ext}"
                open(os.path.join(UP,f),'wb').write(base64.b64decode(b['foto'].split(',',1)[1])); self.apunta('caja/'+f)
                c.execute("select caja_oferta_foto(%s,%s,%s,%s)",(str(b.get('ref')),b['hash'],f"http://{self.headers.get('Host')}/storage/v1/object/public/fotos/caja/{f}",neg))
            elif a=='entregar': c.execute("select caja_entregar_canje(%s,%s)",(str(b.get('codigo','')),neg))
            elif a=='devolucion': c.execute("select caja_devolucion(%s,%s,%s,%s)",(cid+':'+str(b.get('ticket')),b.get('importe_cent'),cid+':'+str(b.get('referencia')),neg))
            elif a=='premios': c.execute("select jsonb_build_object('premios',coalesce(jsonb_agg(jsonb_build_object('nombre',nombre,'categoria',categoria,'puntos',puntos,'stock',stock) order by orden),'[]')) from recompensas where negocio=%s and activa and stock>0 and (desde is null or desde<=current_date) and (hasta is null or hasta>=current_date)",(neg,))
            elif a=='reglas': c.execute("select jsonb_build_object('reglas',to_jsonb(r)) from reglas r where negocio=%s",(neg,))
            elif a=='reglas_guardar':
                g=b.get('reglas') or {}
                c.execute("update reglas set centimos_por_tramo=%s,puntos_por_tramo=%s,valor_punto_centimos=%s,minimo_compra_cent=%s,minimo_canje_puntos=%s,paso_canje_puntos=%s,puntos_bienvenida=%s,caducidad_meses=%s,actualizado=now() where negocio=%s returning jsonb_build_object('reglas',to_jsonb(reglas))",
                  (int(g['centimos_por_tramo']),int(g['puntos_por_tramo']),float(g['valor_punto_centimos']),int(g['minimo_compra_cent']),int(g['minimo_canje_puntos']),int(g['paso_canje_puntos']),int(g['puntos_bienvenida']),int(g['caducidad_meses']),neg))
            else: return self.send(400,{'error':'acción desconocida'})
            r=c.fetchone()[0]; su.commit()
            if a=='compra' and b.get('detalle'):
                c.execute("set role service_role"); c.execute("select set_config('request.jwt.claim.role','service_role',true)")
                try: c.execute("select caja_ticket(%s,%s,%s)",(cid+':'+str(b.get('ticket')),json.dumps(b['detalle']),neg)); su.commit()
                except psycopg2.Error as e: su.rollback(); print('detalle del ticket', str(e).split('\n')[0], flush=True)
            mot={'caducado':'el código ha caducado, que lo pida otra vez en la app','anulado':'el cliente lo canceló','sin_puntos':'al cliente no le quedan puntos para este premio','agotado':'este premio está agotado'}.get(r.get('estado')) if isinstance(r,dict) and r.get('tipo')=='canje' else None
            if mot: r['motivo']=mot; r['recompensa']=f"{r['recompensa']}. OJO: {mot}"
            return self.send(200,r)
        except psycopg2.Error as e:
            su.rollback(); m=(e.pgerror or str(e)).split('\n')[0].replace('ERROR:  ','')   # como la función: un «no» de la base es un 400; si lo que falla es la base, 503, y la caja lo guarda y lo repite
            return self.send(400,{'error':m}) if re.match('P0001$|22|23|54',e.pgcode or '') or m=='sin permiso' else self.send(503,{'error':'El club no contesta ahora. Prueba en un momento'})

    def personal(self):   # igual que supabase/functions/personal
        uid = self.user(); b = json.loads(self.body() or b'{}'); nombre = (b.get('nombre') or '').strip(); email = (b.get('email') or '').strip().lower()
        su = psycopg2.connect(DSN); su.autocommit = True; c = su.cursor()
        c.execute("select rol from staff where user_id=%s and activo", (uid,)); r = c.fetchone(); c.execute('select 1 from auth.users where lower(email)=%s', (email,)); usado = c.fetchone()
        if not r or r[0] != 'admin': return self.send(403, {'error': 'solo administrador'})
        mal = 'Escribe su nombre' if not nombre else 'Ese correo no está bien escrito' if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email) else 'La contraseña tiene que tener 8 letras o números, o más' if len(b.get('password') or '') < 8 else 'Ese correo ya está en uso. Si ya trabajaba aquí, está en la lista de arriba. Si no, usa otro correo' if usado else ''
        if mal: return self.send(400, {'error': mal})
        nid = str(uuid.uuid4()); c.execute('insert into auth.users values (%s,%s)', (nid, email))
        c.execute("insert into staff(user_id,nombre,rol,negocio) values (%s,%s,%s,%s)", (nid, nombre, 'admin' if b.get('rol') == 'admin' else 'cajero', 'kebab' if b.get('negocio') == 'kebab' else 'supermercado'))
        return self.send(200, {'ok': True, 'user_id': nid})

if __name__ == '__main__':
    P = int(os.environ.get('PUERTO') or 8787); print(f'http://localhost:{P}'); ThreadingHTTPServer(('127.0.0.1', P), H).serve_forever()
