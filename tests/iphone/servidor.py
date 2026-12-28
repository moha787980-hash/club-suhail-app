"""El servidor de pruebas de siempre, con el espía dentro de cada página. Lo que cuenta el espía sale por la salida, con «IPHONE» delante."""
import os, sys
AQUI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(AQUI, '..'))
from mock_supabase import H, ThreadingHTTPServer
ESPIA = b'<head><script>' + open(os.path.join(AQUI, 'espia.js'), 'rb').read() + b'</script>'
def dice(t): sys.stdout.write(t.replace('\n', ' ') + '\n'); sys.stdout.flush()   # la línea entera de una vez: con «print», dos hilos a la vez la escribían pegada a otra
class Con(H):
    def route(self, method):
        if self.path == '/apunta': dice('IPHONE ' + self.body().decode('utf-8', 'replace')); return self.send(204)
        return super().route(method)
    def send(self, code, body=None, ctype='application/json', guarda=False):
        if code == 200 and ctype == 'text/html' and isinstance(body, bytes): body = body.replace(b'<head>', ESPIA, 1)
        elif code >= 400: dice(f'RESPUESTA {code} {self.command} {self.path[:120]} {str(body)[:160]}')
        return super().send(code, body, ctype, guarda)
P = int(os.environ.get('PUERTO') or 8899); dice(f'Listo en http://localhost:{P}'); ThreadingHTTPServer(('127.0.0.1', P), Con).serve_forever()
