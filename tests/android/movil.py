"""Un Android en las manos: toca, escribe, desliza y mira la pantalla con adb, como una persona, y le pregunta a Chrome por dentro (CDP) qué hay puesto y si ha dado algún error.
Lo usa recorre.py. Vale para el emulador y para un móvil de verdad enchufado por cable, con la depuración USB encendida."""
import base64, collections, io, json, os, re, shlex, socket, subprocess, time, urllib.request, xml.etree.ElementTree as ET
import zxingcpp
from PIL import Image

SALE = os.environ.get('SALE', '/tmp/android'); CDP = int(os.environ.get('CDP') or 9222); os.makedirs(SALE, exist_ok=True)
Nodo = collections.namedtuple('Nodo', 't id clase paq x y X Y')
class Falla(Exception): pass
limpio = lambda t: re.sub(r'[\s\u00a0\u200b]+', ' ', t or '').strip()

def adb(*a, t=60, bruto=False):
    try: r = subprocess.run(['adb', *a], capture_output=True, timeout=t)
    except subprocess.TimeoutExpired: print(f'  adb tarda más de {t} s: {a}', flush=True); return b'' if bruto else ''
    if r.returncode and r.stderr: print('  adb dice:', r.stderr.decode('utf-8', 'replace').strip()[:200], flush=True)
    return r.stdout if bruto else r.stdout.decode('utf-8', 'replace').strip()
sh = lambda orden, t=60: adb('shell', orden, t=t)

class Cable:
    """Lo justo de WebSocket para hablar con Chrome, y así no hay que instalar nada más"""
    def __init__(self, url, t=8):
        m = re.match(r'ws://([^:/]+):(\d+)(/.*)', url); self.b = b''; self.s = socket.create_connection((m[1], int(m[2])), t)
        self.s.sendall(f'GET {m[3]} HTTP/1.1\r\nHost: {m[1]}:{m[2]}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\n\r\n'.encode())
        while b'\r\n\r\n' not in self.b: self.mas()
        cab, self.b = self.b.split(b'\r\n\r\n', 1)
        if b' 101' not in cab.split(b'\r\n')[0]: raise Falla('Chrome no deja enchufarse: ' + cab[:120].decode('latin1'))
    def mas(self):
        x = self.s.recv(1 << 16)
        if not x: raise Falla('Chrome ha cortado')
        self.b += x
    def lee(self, n):
        while len(self.b) < n: self.mas()
        x, self.b = self.b[:n], self.b[n:]; return x
    def manda(self, t): b = t.encode(); n = len(b); k = os.urandom(4); self.s.sendall(b'\x81' + (bytes([128 | n]) if n < 126 else b'\xfe' + n.to_bytes(2, 'big') if n < 65536 else b'\xff' + n.to_bytes(8, 'big')) + k + bytes(c ^ k[i & 3] for i, c in enumerate(b)))
    def recibe(self, t):
        self.s.settimeout(t); todo = b''
        while True:
            a, n = self.lee(2); n &= 127; x = self.lee(int.from_bytes(self.lee(2 if n == 126 else 8), 'big') if n > 125 else n)
            if a & 15 == 8: raise Falla('Chrome ha cerrado la página')
            if a & 15 < 3:
                todo += x
                if a & 128: return todo.decode('utf-8', 'replace')

# Apunta dónde cae cada toque, para saber si el dedo le ha dado a lo que quería
DEDO = "if(!window.__dedo){window.__dedo=1;addEventListener('pointerdown',e=>{window.__t={x:e.clientX,y:e.clientY,el:e.target,q:(e.target.tagName||'')+'#'+(e.target.id||'')+' «'+((e.target.innerText||'').trim().slice(0,40))+'»'}},true)}"

class Pagina:
    """Una página de Chrome por dentro. Al enchufarse, Chrome repite los errores que ya había dado"""
    def __init__(self, x): self.id = x['id']; self.n = 0; self.oye = []; self.ws = Cable(x['webSocketDebuggerUrl'], 4); self.pide('Runtime.enable', 3); self.pide('Log.enable', 3); self.pide('Page.enable', 3); self.pide('Page.addScriptToEvaluateOnNewDocument', source=DEDO); self.js(DEDO)
    def pide(self, que, t=15, **p):
        self.n += 1; self.ws.manda(json.dumps({'id': self.n, 'method': que, 'params': p}))
        while True:
            m = json.loads(self.ws.recibe(t))
            if m.get('id') == self.n:
                if 'error' in m: raise Falla(f"{que}: {m['error'].get('message')}")
                return m['result']
            if 'method' in m: self.oye.append(m)
    def js(self, codigo, t=15):
        r = self.pide('Runtime.evaluate', t, expression=codigo, returnByValue=True, awaitPromise=True)
        if 'exceptionDetails' in r: raise Falla('en la página: ' + str((r['exceptionDetails'].get('exception') or {}).get('description') or r['exceptionDetails'].get('text'))[:300])
        return r['result'].get('value')

# Dónde está un botón, y si hay algo encima. «=Texto» busca el que dice justo eso, «~Texto» el que lo lleva dentro, y lo demás es un selector. Si hay varios, el que no está tapado y se puede tocar
DONDE = r'''(q => { const v = visualViewport, k = v.scale * devicePixelRatio, lim = t => (t || '').replace(/[\s\u00a0]+/g, ' ').trim(), hay = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && !e.closest('[hidden]'); };
  const dice = e => lim(e.innerText || e.getAttribute('aria-label') || e.alt), T = q.slice(1), txt = /[=~]/.test(q[0]), pulsa = e => /^(A|BUTTON|LABEL|INPUT|SELECT|SUMMARY)$/.test(e.tagName) ? 0 : 1;
  const L = [...document.querySelectorAll(txt ? 'a,button,label,summary,h1,h2,h3,b,span,p,small,div,li' : q)].filter(e => hay(e) && (!txt || (q[0] === '=' ? dice(e) === T : dice(e).includes(T)))).sort((a, b) => pulsa(a) - pulsa(b) || a.querySelectorAll('*').length - b.querySelectorAll('*').length).map(e => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, s = document.elementFromPoint(x, y), ve = !!s && (e.contains(s) || s.contains(e)); return { cx: x, cy: y, x: (x - v.offsetLeft) * k, y: (y - v.offsetTop) * k, w: r.width * k, h: r.height * k, tapa: ve ? '' : s ? s.tagName + '.' + (s.className.baseVal === undefined ? s.className : '') + '#' + s.id : 'fuera', t: dice(e).slice(0, 80) }; });
  const l = L.find(e => !e.tapa) || L[0]; return Object.assign({ vw: v.width * k, vh: v.height * k, alto: innerHeight, k, solo: matchMedia('(display-mode:standalone)').matches, n: L.length }, l || { nada: true }); })(%s)'''
# Lo que se ve mal sin que nadie toque: fotos rotas, textos cortados y la página que se sale por los lados
MIRA = r'''(() => { const mal = [], h = document.documentElement, hay = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.opacity !== '0'; }, F = [...document.images].filter(i => hay(i));
  if (h.scrollWidth > innerWidth + 1) mal.push('se sale por los lados: ' + h.scrollWidth + ' de ' + innerWidth); F.forEach(i => { if (i.complete && !i.naturalWidth) mal.push('foto rota ' + i.src); });
  document.querySelectorAll('h1,h2,h3,.cta,.nav button,.boton,.tj b,.tj i,.seg button,.pill').forEach(e => { if (hay(e) && !e.closest('.solo-voz') && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1) mal.push('cortado «' + (e.innerText || '').trim().slice(0, 30) + '» ' + e.scrollWidth + ' de ' + e.clientWidth); });
  // las rarezas de los Chrome de 2021 a 2024: una fila que se parte en dos líneas aunque quepa en una, y una foto que no llena su hueco
  document.querySelectorAll('#pantalla *,#mod *,#codigo *,.cab *').forEach(e => { const c = getComputedStyle(e); if (!/flex/.test(c.display) || c.flexWrap !== 'wrap' || !/^row/.test(c.flexDirection) || !hay(e)) return; const H = [...e.children].filter(x => hay(x) && getComputedStyle(x).position !== 'absolute'), R = H.map(x => x.getBoundingClientRect()), n = H.length; if (n < 2 || R[n - 1].top < R[0].bottom - 2) return;
    const cabe = e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), pide = R.reduce((s, r, i) => s + r.width + parseFloat(getComputedStyle(H[i]).marginLeft) + parseFloat(getComputedStyle(H[i]).marginRight), 0) + (n - 1) * (parseFloat(c.columnGap) || 0); if (pide <= cabe + 1) mal.push('se parte en dos líneas y cabe en una: «' + (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 30) + '» ' + Math.round(pide * 10) / 10 + ' de ' + Math.round(cabe * 10) / 10); });
  document.querySelectorAll('.foto,.pl-f').forEach(e => { const P = e.parentElement, c = getComputedStyle(P), w = e.getBoundingClientRect().width; if (hay(e) && !/row/.test(/flex/.test(c.display) ? c.flexDirection : '') && !/grid/.test(c.display) && w < P.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 2) mal.push('la foto no llena su hueco: ' + Math.round(w) + ' de ' + P.clientWidth + ' ' + ((e.querySelector('img') || {}).src || '').split('/').pop()); });
  return { mal, fotos: F.length, cargadas: F.filter(i => i.complete && i.naturalWidth).length, ventana: innerWidth + 'x' + innerHeight, zoom: Math.round(devicePixelRatio * 1000) / 1000, letra: document.fonts ? document.fonts.status : '?' }; })()'''

NO = r"no,? (gracias|thanks).*|ahora no|not now|más tarde|later|entendido|got it|usar sin (una )?cuenta|use without an account|(aceptar|accept) (y|&|and) continu.*|seguir sin.*|continue without.*|descartar|dismiss|esperar|wait|cerrar|close|bloquear|block|omitir|skip|no permitir|don.t allow|cancelar|cancel"

class Movil:
    def __init__(self, nombre):
        self.nombre = nombre; self.p = None; self.pag = {}; self.marcos = {}; self.mal = []; self.bien = 0; self.t0 = time.time(); self.errores = []; self.fotos = []; self.sordas = {}; self.vistos = set(); self.sitio = {}; self.fallan = []; self.dicha = ''
        self.ancho, self.alto = map(int, re.findall(r'(\d+)x(\d+)', sh('wm size'))[-1]); self.dens = int(re.findall(r'\d+', sh('wm density'))[-1]) / 160; self.api = int(sh('getprop ro.build.version.sdk') or 0)
        self.enchufes = [CDP]; adb('forward', f'tcp:{CDP}', 'localabstract:chrome_devtools_remote')
    def enchufa(self, socket): p = CDP + len(self.enchufes); adb('forward', f'tcp:{p}', f'localabstract:{socket}'); self.enchufes.append(p) # el WebView de otra app tiene el suyo

    # ---- lo que se apunta ----
    def di(self, *a): print(f'[{self.nombre} {int(time.time() - self.t0) // 60}:{int(time.time() - self.t0) % 60:02}]', *a, flush=True)
    def mira(self, que, ok, extra=''):
        if ok: self.bien += 1; self.di('BIEN ', que, *([f'· {extra}'] if extra not in ('', None) else []))
        else: self.mal.append(que); self.di('MAL  ', que, f'· {extra}')
        return ok
    def dato(self, que, v): self.di('DATO ', que + ':', v)

    # ---- la pantalla, como la ve quien la mira ----
    def foto(self, n):
        b = adb('exec-out', 'screencap -p', bruto=True); f = f'{SALE}/{n}.png'
        if b[:4] != b'\x89PNG': b = b[max(0, b.find(b'\x89PNG')):]
        open(f, 'wb').write(b); self.fotos.append(f); return f
    def revela(self, ancho=540):
        """saca por el registro las capturas que faltan, en líneas «FOTO nombre|…» (base64): así se ven sin bajar nada"""
        print('::group::Capturas', flush=True)
        for f in dict.fromkeys(self.fotos):
            try: i = Image.open(f).convert('RGB')
            except Exception as e: print('sin captura', f, e); continue
            ent = '/entera-' in f; n = os.path.basename(f)[:-4] + '.jpg'; b = io.BytesIO(); (i if ent or i.width <= ancho else i.resize((ancho, round(i.height * ancho / i.width)), Image.LANCZOS)).save(b, 'JPEG', quality=88 if ent else 62); t = base64.b64encode(b.getvalue()).decode()
            print(f'FOTO {n}|INICIO', *(f'FOTO {n}|{t[k:k + 1000]}' for k in range(0, len(t), 1000)), f'FOTO {n}|FIN', sep='\n')
        print('::endgroup::', flush=True); self.fotos = []
    def lee(self, n):
        """los códigos que salen en la pantalla, leídos como los leería la caja"""
        return sorted({x.text for x in zxingcpp.read_barcodes(Image.open(n if '/' in n else self.foto(n)).convert('RGB'))})
    def arbol(self):
        """todo lo que hay en la pantalla, también lo que no es de la página: la barra de Chrome, las ventanas de Android y los iconos"""
        for _ in range(4):
            x = adb('exec-out', 'rm -f /sdcard/v.xml; uiautomator dump /sdcard/v.xml >/dev/null 2>&1; cat /sdcard/v.xml 2>/dev/null', t=50); i = x.find('<?xml')
            if i >= 0:
                self.xml = x[i:x.rfind('>') + 1]
                try: r = ET.fromstring(re.sub(r'&#(?:x0?[0-8bcef]|1?\d|2\d|3[01]);', '', self.xml).encode())
                except ET.ParseError as e: self.di('no se entiende la pantalla', e); continue
                L = []
                for n in r.iter('node'):
                    c = list(map(int, re.findall(r'-?\d+', n.get('bounds') or ''))); L.append(Nodo(limpio(n.get('text') or n.get('content-desc')), n.get('resource-id') or '', n.get('class') or '', n.get('package') or '', *(c if len(c) == 4 else (0, 0, 0, 0))))
                return L
            time.sleep(1)
        return []
    def busca(self, pat, L=None, **k): return next((n for n in (self.arbol() if L is None else L) if n.X > n.x and n.Y > n.y and re.fullmatch(pat, n.t, re.I) and all(re.search(v, getattr(n, c)) for c, v in k.items())), None)
    def espera(self, pat, s=20, **k):
        fin = time.time() + s
        while True:
            n = self.busca(pat, **k)
            if n or time.time() > fin: return n
            time.sleep(.6)
    def nativo(self, L=None): return [n for n in (self.arbol() if L is None else L) if ':id/' in n.id or (n.paq != 'com.android.chrome' and 'webview' not in n.paq)] # lo de Chrome y lo de Android: los identificadores de la página no llevan «:id/»
    def dicen(self, L=None): return [f'{n.t} [{n.id.split("/")[-1] or n.clase.split(".")[-1]}]' for n in self.nativo(L) if n.t and n.paq != 'com.android.systemui'][:40]
    def despeja(self, foto='', veces=4):
        """le dice que no a lo que Chrome, el teclado o Android pongan delante, y apunta qué era: también le sale al cliente"""
        for i in range(veces):
            L = self.arbol(); N = self.nativo(L); n = next((x for x in N if re.fullmatch(NO, x.t, re.I) and re.search('Button|TextView', x.clase)), None); abrir = self.busca('abrir con.*|open with.*', N)
            if abrir: # «Abrir con»: Android pregunta con qué navegador
                self.di('OJO   Android pregunta con qué abrir el enlace:', self.dicen(L)[:12]); c = self.busca('chrome', N); c and self.toca(c); time.sleep(.6); s = self.busca('siempre|always'); s and self.toca(s); time.sleep(1.5); continue
            if not n: return i
            self.di('OJO   sale una ventana que no es de la app:', self.dicen(L)[:14]); foto and self.foto(f'{foto}-ventana-{i}'); self.toca(n); time.sleep(1.2)
        return veces
    def encima(self): return ' '.join(sorted(set(re.findall(r'[\w.]+/[\w.$]+', sh("dumpsys activity activities | grep -E 'ResumedActivity'"))))) or '?'
    def version(self, p='com.android.chrome'): return (re.findall(r'versionName=(\S+)', sh(f'dumpsys package {p}')) or ['no está'])[0]
    def muertes(self): return [x[:190] for x in adb('logcat', '-b', 'events', '-d', '-v', 'time', t=40).split('\n') if re.search(r'am_(proc_died|kill|crash|anr)|boot_progress_start', x) and re.search(r'com\.android\.chrome[,\]]|system_server|boot_progress', x) and 'due to from pid' not in x] # «from pid» es la prueba, que lo cierra ella
    def autopsia(self):
        """si Chrome se ha cerrado solo, lo que decía Android en ese momento: que se estaba poniendo al día, que faltaba memoria o que ha fallado"""
        s = lambda x: (lambda v: int(v[1]) * 3600 + int(v[2]) * 60 + float(v[3]) if v else -99)(re.match(r'\d\d-\d\d (\d\d):(\d\d):(\d\d\.\d+)', x)); M = [x for x in self.muertes() if re.search('am_(proc_died|crash|anr)', x)]
        if not M or M[-1] == self.dicha: return []
        self.dicha = M[-1]; h = s(M[-1]); return [x[6:230] for x in adb('logcat', '-b', 'main,system,crash,events', '-d', '-v', 'time', t=60).split('\n') if h - 4 < s(x) < h + 1 and re.search(r'exited|signal|lowmemory|lmkd|killinfo|crash|AndroidRuntime|has died|am_(kill|proc_died|low_mem)|PackageManager|installd|dexopt|Finsky|force.?stop', x, re.I)][-24:]
    def vivo(self): return adb('get-state', t=20) == 'device' and sh('getprop sys.boot_completed', t=20) == '1' and 'found' in sh('service check window', t=20)
    def teclado(self): return 'mInputShown=true' in sh("dumpsys input_method | grep mInputShown")

    # ---- los dedos ----
    def toca(self, x, y=None):
        if y is None: x, y = (x.x + x.X) // 2, (x.y + x.Y) // 2
        sh(f'input tap {int(x)} {int(y)}')
    def tecla(self, k): sh(f'input keyevent {k}')
    def atras(self, s=.9): self.tecla(4); time.sleep(s)
    def casa(self): self.tecla(3); time.sleep(1.5)
    def borra(self, n=20): sh('input keyevent 123 ' + '67 ' * n); time.sleep(.3)
    def escribe(self, t): sh('input text ' + shlex.quote(t.replace(' ', '%s'))); time.sleep(.4)
    def desliza(self, dy, arriba=0, abajo=None):
        """baja la página dy píxeles con el dedo (o la sube, si es negativo), sin salirse del trozo que se ve"""
        A = arriba or self.alto * .3; B = abajo or self.alto * .8; dy = max(-(B - A) * .9, min((B - A) * .9, dy)); y = (B if dy > 0 else A); sh(f'input swipe {self.ancho // 2} {int(y)} {self.ancho // 2} {int(y - dy)} {max(350, int(abs(dy) * .9))}'); time.sleep(.7)

    # ---- la página, por dentro ----
    def vieja(self):
        """marca la página que se ve, para no confundirla con la que se va a abrir"""
        try: self.p and self.p.js('window.__vieja=1', 3)
        except Exception: self.p = None
    def abre(self, url, app=''):
        """como cuando la cámara lee el QR: le pide a Android que abra esa dirección, y Android elige con qué"""
        r = sh(f"am start -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d {shlex.quote(url)} {app}"); self.p = None
        if 'Error' in r or 'Exception' in r: self.di('am dice', r[:300])
    def paginas(self):
        L = []
        for p in self.enchufes[::-1]:
            try: L += [x for x in json.load(urllib.request.urlopen(f'http://localhost:{p}/json/list', timeout=8)) if x.get('type') == 'page' and x.get('webSocketDebuggerUrl')]
            except Exception: pass
        return L
    def pagina(self):
        """la página que se está viendo: Chrome puede tener varias pestañas, y la app puesta es otra ventana"""
        if self.p:
            try:
                if self.p.js('document.visibilityState', 5) == 'visible': return self.p
            except Exception: self.pag.pop(self.p.id, None)
            self.p = None
        for x in self.paginas():
            if not x['url'].startswith('http') or self.sordas.get(x['id'], 0) > time.time(): continue
            try:
                p = self.pag.get(x['id']) or Pagina(x); self.pag[x['id']] = p
                if p.js('document.visibilityState', 3) == 'visible': self.p = p; return p
            except Exception: self.pag.pop(x['id'], None); self.sordas[x['id']] = time.time() + 45
        return None
    def elige(self, codigo, s=30):
        """se queda con la página que se ve y cumple eso: al abrir la app desde su icono, la pestaña de Chrome sigue por detrás"""
        fin = time.time() + s; L = []
        while time.time() < fin:
            L = []; self.p = None
            for x in self.paginas():
                try:
                    p = self.pag.get(x['id']) or Pagina(x); self.pag[x['id']] = p; v = p.js(f"document.visibilityState+' '+!!({codigo})", 4); L.append(f"{x['url'][:70]} {v}")
                    if v == 'visible true': self.p = p; return p
                except Exception as e: self.pag.pop(x['id'], None); L.append(f"{x['url'][:70]} {str(e)[:60]}")
            time.sleep(.5)
        self.di('no hay ninguna página así. Las que hay:', L); return None
    def cierra_pestanas(self):
        """las cierra todas, para que no estorben ni congeladas"""
        for p in self.enchufes:
            for x in self.paginas():
                try: urllib.request.urlopen(f"http://localhost:{p}/json/close/{x['id']}", timeout=4).read()
                except Exception: pass
        self.p = None; self.pag.clear(); self.marcos.clear(); self.sordas.clear()
    def web(self, codigo, t=15):
        p = self.pagina()
        if not p: raise Falla('no hay ninguna página a la vista en Chrome')
        return p.js(codigo, t)
    def hasta(self, codigo, s=20):
        """espera a que eso sea verdad en la página"""
        fin = time.time() + s
        while time.time() < fin:
            try:
                if self.web(codigo, 6): return True
            except Exception: self.p = None
            time.sleep(.35)
        return False
    def lista(self, s=45): return self.hasta("document.readyState==='complete' && typeof Club!=='undefined' && !Club.trayendo", s)
    def donde(self, q): return self.web(DONDE % json.dumps(q, ensure_ascii=False))
    def marco(self, r):
        """en qué punto de la pantalla empieza la página: debajo de la barra de Chrome, o arriba del todo si está puesta como app"""
        z = round(r['k'], 3); k = (self.p.id, r['alto'], z); a = self.sitio.get((r['solo'], z, self.ancho))
        if k not in self.marcos:
            for i in range(1 if a else 3):
                i and time.sleep(1); L = self.arbol(); w = next((n for n in L if n.clase.endswith('WebView') and n.Y - n.y > 100), None) or next((n for n in L if n.id.endswith('id/control_container')), None)
                if w: break
            if w: self.marcos[k] = (w.x, w.y if w.clase.endswith('WebView') else w.Y)
            else: # a ratos Chrome no le cuenta a Android dónde está la página. Cuando se esconde su barra, la página crece por arriba lo que medía la barra: sale con lo último que se supo. Y si no, se prueba debajo de la barra y arriba del todo
                d = (r['alto'] - a[0]) * z if a else 0; C = ([(a[1], a[2] - (d if abs(d) < 70 * self.dens else 0))] if a else []) + [(0, y * self.dens) for y in ((24,) if r['solo'] else (80, 24))]
                self.marcos[k] = next((c for c in C if not any(abs(c[1] - y) < 9 for y in self.fallan)), C[0]); self.di(f'Android no dice dónde empieza la página: se prueba a {self.marcos[k][1] / self.dens:.0f} puntos de arriba')
        return self.marcos[k]
    def llega(self, r, x, y): self.fallan = []; self.sitio[(r['solo'], round(r['k'], 3), self.ancho)] = (r['alto'], x, y); self.marcos[(self.p.id, r['alto'], round(r['k'], 3))] = (x, y) # un toque ha llegado: ya se sabe seguro dónde empieza la página
    def pulsa(self, q, s=12, baja=True):
        """busca eso en la página, baja con el dedo hasta verlo y lo toca. Falla si no sale o si hay algo encima"""
        fin = time.time() + s; r = {'nada': True}; tapado = 0
        while True:
            try: r = self.donde(q)
            except Falla: self.p = None; r = {'nada': True}
            if r.get('nada'):
                if time.time() > fin: raise Falla(f'no sale {q}')
                time.sleep(.4); continue
            x0, y0 = self.marco(r); m = 10 * self.dens; y = r['y']
            if baja and (y < m or y > r['vh'] - m or r['tapa']) and tapado < 9: # como lo haría cualquiera: lo pone en medio de lo que se ve
                tapado += 1; falta = y - r['vh'] * .5; tapado == 5 and self.despeja(); self.desliza(falta if abs(falta) > 60 else 60 * (1 if falta >= 0 else -1), y0 + r['vh'] * .15, y0 + r['vh'] * .78); fin = max(fin, time.time() + 4); continue # más abajo del 78 % puede estar el aviso de Chrome, y ahí el dedo no mueve la página
            if r['tapa']: raise Falla(f"{q} está tapado por {r['tapa']}")
            try: self.web('window.__t=null;window.__m=1')
            except Falla: continue
            self.toca(x0 + r['x'], y0 + y); time.sleep(.3)
            try: t = self.web('window.__m?window.__t?{x:__t.x,y:__t.y,q:__t.q}:0:{otra:1}', 5)
            except Exception: self.p = None; return r # el toque ha llevado a otra página
            if t and t.get('otra'): return r
            if not t:
                tapado += 3; self.fallan.append(y0); self.di(f'el toque en {q} no ha llegado a la página'); self.despeja(f'estorbo-{int(time.time() - self.t0)}')
                if tapado > 9: raise Falla(f'el toque en {q} no llega a la página: algo de Chrome o de Android lo tapa')
                self.marcos.clear(); time.sleep(.6); continue
            dx, dy = r['cx'] - t['x'], r['cy'] - t['y']
            if abs(dx) > 6 or abs(dy) > 6: # la barra de Chrome se ha movido mientras tanto: se corrige con lo que ha dicho la página
                self.llega(r, x0 + dx * r['k'], y0 + dy * r['k'])
                if abs(dx * r['k']) * 2 > r['w'] or abs(dy * r['k']) * 2 > r['h']: self.di(f"el dedo iba a {q} y ha caído {dx:.0f},{dy:.0f} más allá, en {t['q']}"); tapado += 2; time.sleep(.5); continue
            else: self.llega(r, x0, y0)
            return r
    def quieta(self, n, s=.8):
        """una captura, cuando ya está todo pintado, con lo que se ve mal, si hay algo"""
        time.sleep(s)
        try: self.web("new Promise(r=>{const f=Date.now()+4000,mueve=()=>document.getAnimations&&document.getAnimations().some(a=>{const t=a.effect&&a.effect.getTiming();return a.playState==='running'&&t&&t.iterations!==Infinity});setTimeout(()=>r(0),6000);(function v(){mueve()&&Date.now()<f?setTimeout(v,120):requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>r(1),250)))})()})", 9)
        except Exception: pass
        f = self.foto(n)
        try:
            r = self.web(MIRA); mal = [x for x in r['mal'] if x not in self.vistos]; self.vistos.update(mal); ya = len(r['mal']) - len(mal) # lo que ya se ha dicho en otra captura no se repite
            self.mira(f'{n}: nada cortado, ni roto, ni fuera de su sitio', not mal, '; '.join(mal) or f"{r['ventana']} a {r['zoom']}, fotos {r['cargadas']} de {r['fotos']}" + (f', y {ya} ya dicho' if ya else ''))
        except Exception as e: self.di('no se ha podido mirar por dentro', n, str(e)[:120])
        return f
    def fallos(self, que):
        """los errores de JavaScript y las peticiones que han fallado en las páginas abiertas"""
        L = []
        for p in list(self.pag.values()):
            try: p.js('1', 4)
            except Exception: pass
            for m in p.oye:
                a = m['params']
                if m['method'] == 'Runtime.exceptionThrown': d = a['exceptionDetails']; L.append('error de JavaScript: ' + str((d.get('exception') or {}).get('description') or d.get('text'))[:260])
                elif m['method'] == 'Runtime.consoleAPICalled' and a['type'] in ('error', 'assert'): L.append('consola: ' + ' '.join(str(x.get('value') or x.get('description') or '') for x in a['args'])[:260])
                elif m['method'] == 'Log.entryAdded' and a['entry']['level'] == 'error' and a['entry']['source'] != 'intervention': L.append(f"{a['entry']['source']}: {a['entry']['text'][:200]} {a['entry'].get('url', '')[:140]}")
            p.oye = []
        for x in [x for x in L if 'Failed to install WebAPK' in x]: L.remove(x); self.dato('Chrome apunta', x)
        self.errores += L; return self.mira(f'{que}: sin errores de JavaScript ni cosas que no cargan', not L, ' | '.join(dict.fromkeys(L))[:900])
