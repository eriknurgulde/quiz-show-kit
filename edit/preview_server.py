"""Live preview of the edit (Dailies-style): the browser plays the recording natively and draws
the podiums itself, so playback is real time with sound and changes show on reload.

python edit/preview_server.py   ->  http://localhost:8765
Needs (in the work folder from show-config.json -> paths.work): podtrack.json (python edit/podtrack.py),
voices.json + voices/ (python edit/voices.py), and optionally preview/mix-full.m4a."""
import json, os, re
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, unquote

HERE = os.path.dirname(os.path.abspath(__file__))
import sys; sys.path.insert(0, HERE)
import paths
WORK = paths.work()
SFX = os.path.join(HERE, '..', 'media', 'sfx')
FILES = {
    '/': (os.path.join(HERE, 'player', 'index.html'), 'text/html; charset=utf-8'),
    '/player.js': (os.path.join(HERE, 'player', 'player.js'), 'text/javascript; charset=utf-8'),
    '/video.mp4': (paths.recording(), 'video/mp4'),
    '/mix.m4a': (os.path.join(WORK, 'preview', 'mix-full.m4a'), 'audio/mp4'),
    '/data/show-config.json': (paths.CONFIG, 'application/json'),
    '/data/podtrack.json': (os.path.join(WORK, 'podtrack.json'), 'application/json'),
    '/data/voices.json': (os.path.join(WORK, 'voices.json'), 'application/json'),
    '/lanes7.wav': (os.path.join(WORK, 'voices', 'lanes7.wav'), 'audio/wav'),
    '/fx.js': (os.path.join(HERE, 'player', 'fx.js'), 'text/javascript; charset=utf-8'),
    '/hostcam.js': (os.path.join(HERE, 'player', 'hostcam.js'), 'text/javascript; charset=utf-8'),
    '/timeline.js': (os.path.join(HERE, 'player', 'timeline.js'), 'text/javascript; charset=utf-8'),
}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        path = unquote(urlparse(self.path).path)
        if path in FILES:
            f, ctype = FILES[path]
        elif path == '/sfxlist':
            names = sorted(n for n in os.listdir(SFX) if n.endswith('.mp3'))
            out = json.dumps(names).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(out))); self.end_headers()
            self.wfile.write(out); return
        elif re.fullmatch(r'/sfx/[a-z0-9_-]+\.mp3', path):
            f, ctype = os.path.join(SFX, path.split('/')[-1]), 'audio/mpeg'
        elif re.fullmatch(r'/voice/\d+\.m4a', path):
            f, ctype = os.path.join(WORK, 'voices', path.split('/')[-1]), 'audio/mp4'
        else:
            self.send_response(404); self.end_headers(); return
        try:
            self.send_file(f, ctype)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_POST(self):
        if urlparse(self.path).path == '/edits':   # {cuts: [[a,b]], mutes: {path: [[a,b]]}} from the timeline
            body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
            cfg_path = FILES['/data/show-config.json'][0]
            cfg = json.load(open(cfg_path, encoding='utf-8'))
            cfg['cuts'] = sorted([float(a), float(b)] for a, b in body.get('cuts', []) if float(b) > float(a))
            cfg['mutes'] = {p: sorted([float(a), float(b)] for a, b in rs) for p, rs in body.get('mutes', {}).items() if rs}
            if 'sfx' in body:
                # p = second inside a pause (freeze / quiz) at t, for sounds placed inside the pause
                cfg['sfx'] = sorted(({'t': round(float(x['t']), 2), 'f': os.path.basename(str(x['f'])), 'db': float(x.get('db', 0)),
                                      **({'p': round(float(x['p']), 2)} if x.get('p') is not None else {})} for x in body['sfx']),
                                    key=lambda x: (x['t'], x.get('p', -1)))
            if 'vol' in body:
                cfg['vol'] = {p: sorted([float(a), float(b), float(d)] for a, b, d in rs) for p, rs in body['vol'].items() if rs}
            if 'lane_db' in body:
                cfg['lane_db'] = {p: float(d) for p, d in body['lane_db'].items() if float(d) != 0}
            if 'hostcam' in body:   # host cam parts: [{a, b, x, y, w, h}] in board pixels
                cfg['hostcam'] = sorted(({'a': round(float(p['a']), 2), 'b': round(float(p['b']), 2), **{k: int(round(float(p[k]))) for k in 'xywh'}}
                                         for p in body['hostcam'] if float(p['b']) > float(p['a'])), key=lambda p: p['a'])
            if 'fx' in body and isinstance(body['fx'], list):   # edit effects (slow / freeze / quiz), trimmed on the timeline
                cfg['fx'] = body['fx']
            if body.get('host'):
                cfg['host'] = {'src': [int(v) for v in body['host']['src']], 'def': [int(round(float(v))) for v in body['host']['def']]}
            if 'notes' in body:
                cfg['notes'] = sorted(({'a': float(n['a']), 'b': float(n['b']), 'text': str(n['text'])} for n in body['notes'] if str(n.get('text', '')).strip()), key=lambda n: n['a'])
            json.dump(cfg, open(cfg_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            out = json.dumps(cfg, ensure_ascii=False).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(out))); self.end_headers()
            self.wfile.write(out)
            return
        if urlparse(self.path).path == '/snapshot':   # save button: backup copy of the edit decisions
            import shutil, time
            cfg_path = FILES['/data/show-config.json'][0]
            bdir = os.path.join(WORK, 'backups'); os.makedirs(bdir, exist_ok=True)
            stamp = time.strftime('%Y%m%d-%H%M%S')
            shutil.copy(cfg_path, os.path.join(bdir, f'show-config-{stamp}.json'))
            msg = 'backup saved'
            out = json.dumps({'ok': True, 'msg': msg, 'backup': f'show-config-{stamp}.json'}, ensure_ascii=False).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(out))); self.end_headers()
            self.wfile.write(out)
            return
        self.send_response(404); self.end_headers()

    def send_file(self, path, ctype):
        """Serve a file with HTTP Range support (video / audio seeking)."""
        if not os.path.exists(path):
            self.send_response(404); self.end_headers(); return
        size = os.path.getsize(path)
        a, b = 0, size - 1
        rng = self.headers.get('Range')
        if rng and rng.startswith('bytes='):
            x, _, y = rng[6:].split(',')[0].partition('-')
            a = int(x) if x else size - int(y)
            b = min(int(y), size - 1) if x and y else size - 1
            self.send_response(206)
            self.send_header('Content-Range', f'bytes {a}-{b}/{size}')
        else:
            self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(b - a + 1))
        self.send_header('Cache-Control', 'no-store' if ctype.startswith(('text', 'application')) else 'max-age=3600')
        self.end_headers()
        with open(path, 'rb') as fh:
            fh.seek(a)
            left = b - a + 1
            while left > 0:
                chunk = fh.read(min(1 << 20, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8765))
    print(f'preview on http://localhost:{port}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
