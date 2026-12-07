#!/usr/bin/env python3
"""Better ADA — try the extension on ada.aspig.gg without installing it (e.g. in Claude's built-in browser).

    python3 tools/dev-server.py          # serves http://127.0.0.1:8765

Then, on an ada.aspig.gg page, run in the console (or have Claude run it):

    s = document.createElement('script'); s.src = 'http://127.0.0.1:8765/bundle.js'; document.head.append(s)

/bundle.js is every content script and stylesheet from manifest.json, read fresh on each request, plus a
stand-in for the extension APIs (storage kept in the page's localStorage under "bada-dev-*", the gitv.xyz
Elo list fetched through /gitv). A gold "◆ Popup" button on the page opens the real popup (and its custom
background page) in a panel on the page. Everything runs in the page itself, so ws-fix.js only sees ADA's socket after
it reconnects: the bundle closes the current socket once and socket.io opens a new one.
Inject on ADA's home page, before joining a room. Reloading the page removes everything.
"""
import json
import re
import pathlib
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = 8765
EXT = pathlib.Path(__file__).resolve().parent.parent / 'extension'
ORIGIN = f'http://127.0.0.1:{PORT}'

PAGE_STUB = r"""
if (window.__badaDev) throw new Error('[Better ADA dev] already injected: reload the page to inject again');
window.__badaDev = true;
const __badaDevOrigin = %(origin)s;
const __NativeWS = window.WebSocket;
(() => {
  const listeners = [];
  const fire = (changes, area) => listeners.forEach((fn) => { try { fn(changes, area); } catch (e) { console.error(e); } });
  const area = (name) => {
    const key = 'bada-dev-' + name;
    const read = () => JSON.parse(localStorage.getItem(key) || '{}');
    const write = (o) => localStorage.setItem(key, JSON.stringify(o));
    return {
      async get(keys) {
        const all = read();
        if (keys == null) return { ...all };
        if (typeof keys === 'string') keys = [keys];
        const r = {};
        if (Array.isArray(keys)) { for (const k of keys) if (k in all) r[k] = all[k]; return r; }
        for (const [k, d] of Object.entries(keys)) r[k] = k in all ? all[k] : d;
        return r;
      },
      async set(o) {
        const all = read(); const ch = {};
        for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: all[k], newValue: v }; all[k] = v; }
        write(all); fire(ch, name);
      },
      async remove(keys) {
        const all = read(); const ch = {};
        for (const k of [].concat(keys)) if (k in all) { ch[k] = { oldValue: all[k] }; delete all[k]; }
        write(all); fire(ch, name);
      },
    };
  };
  const storage = { sync: area('sync'), local: area('local'), onChanged: { addListener: (fn) => listeners.push(fn) } };
  window.browser = {
    storage,
    runtime: {
      async sendMessage(msg) {
        if (msg?.type !== 'bada-gitv-elo') return undefined;
        try { return { players: await (await fetch(__badaDevOrigin + '/gitv')).json() }; } catch { return { players: null }; }
      },
      onMessage: { addListener() {} },
    },
  };

  // The real popup and background page, drawn in a shadow root (the built-in browser refuses frames from
  // localhost). Their own scripts run against a document whose lookups stay inside that shadow root.
  const PAGES = %(pages)s;
  let host = null;
  const show = (name) => {
    host?.remove();
    host = null;
    if (!name) return;
    const pg = PAGES[name];
    host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:12px;bottom:50px;z-index:2147483647;max-height:calc(100vh - 70px);overflow:auto;border:1px solid #383d46;border-radius:10px;box-shadow:0 8px 30px #000a';
    if (name === 'options') host.style.width = 'min(820px, 90vw)';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${pg.css}</style><div class="dev-body">${name === 'options' ? '<p style="margin:0 0 8px"><a href="#" id="devBack" style="color:#efb16e">← Popup</a></p>' : ''}${pg.html}</div>`;
    root.getElementById('devBack')?.addEventListener('click', (e) => { e.preventDefault(); show('popup'); });
    const fake = { lang: '' };
    const doc = new Proxy(document, {
      get(t, k) {
        if (k === 'getElementById') return (id) => root.getElementById(id);
        if (k === 'querySelector') return (q) => root.querySelector(q);
        if (k === 'querySelectorAll') return (q) => root.querySelectorAll(q);
        if (k === 'documentElement') return fake;
        if (k === 'title') return '';
        const v = Reflect.get(t, k);
        return typeof v === 'function' ? v.bind(t) : v;
      },
      set: () => true,
    });
    document.body.append(host);
    // new Function sees only globals: hand it the bundle's shared settings and translations.
    new Function('document', 'BADA_DEFAULTS', 'BADA_I18N', 'BADA_T', pg.js)(doc, BADA_DEFAULTS, BADA_I18N, BADA_T);
  };
  window.browser.runtime.openOptionsPage = () => show('options');
  const btn = document.createElement('button');
  btn.textContent = '◆ Popup';
  btn.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;padding:6px 12px;border:1px solid #efb16e;border-radius:8px;background:#191d23;color:#efb16e;font:600 13px system-ui;cursor:pointer';
  btn.addEventListener('click', () => show(host ? null : 'popup'));
  document.body.append(btn);
})();
"""

# After ws-fix.js has replaced window.WebSocket: close ADA's current socket once so socket.io reconnects
# through the patched class (engine.io answers the server's ping within ~25 s, which reveals the socket).
RECONNECT = r"""
(() => {
  const send = __NativeWS.prototype.send;
  let done = false;
  __NativeWS.prototype.send = function (data) {
    if (!done && !this.__bada && /aspig\.gg/.test(this.url)) {
      done = true;
      __NativeWS.prototype.send = send;
      console.info('[Better ADA dev] reconnecting ADA socket through ws-fix.js');
      setTimeout(() => this.close(), 0);
    }
    return send.call(this, data);
  };
})();
"""

def bundle():
    m = json.loads((EXT / 'manifest.json').read_text())
    main_world = [c for c in m['content_scripts'] if c.get('world') == 'MAIN']
    isolated = [c for c in m['content_scripts'] if c.get('world') != 'MAIN']
    files, seen = [], set()
    for group in main_world + isolated:  # ws-fix.js first, so it wraps WebSocket as early as possible
        for f in group.get('js', []):
            if f not in seen:
                seen.add(f)
                files.append(f)
    css = ''.join((EXT / f).read_text() for g in isolated for f in g.get('css', []))
    pages = {'popup': page('popup/popup.html'), 'options': page('options/options.html')}
    parts = [PAGE_STUB % {'origin': json.dumps(ORIGIN), 'pages': json.dumps(pages)}]
    for f in files:
        parts.append(f'\n// ---- {f}\n' + (EXT / f).read_text())
        if f.endswith('ws-fix.js'):
            parts.append(RECONNECT)
    parts.append(
        '\n{ const st = document.createElement("style"); st.id = "bada-dev-css"; st.textContent = '
        + json.dumps(css)
        + '; document.head.append(st); }\nconsole.info("[Better ADA dev] injected");\n'
    )
    # One function scope: the files' top-level consts don't leak or clash with the page.
    return '(() => {\n' + '\n'.join(parts) + '\n})();\n'


def page(path):
    """Body markup, stylesheet (body -> .dev-body) and script of an extension page, for the shadow-root panel."""
    html = (EXT / path).read_text()
    folder = (EXT / path).parent
    body = re.search(r'<body>(.*)</body>', html, re.S).group(1)
    body = re.sub(r'<script[^>]*></script>', '', body)
    css = ''.join((folder / h).read_text() for h in re.findall(r'<link rel="stylesheet" href="([^"]+)"', html))
    css = re.sub(r'(^|\n)body(\s*[{,])', r'\1.dev-body\2', css)
    js = (folder / re.findall(r'<script src="([^"]+)"', html)[-1]).read_text()
    return {'html': body, 'css': css, 'js': js}


def gitv():
    with urllib.request.urlopen('https://gitv.xyz/api/v1/players?scope=all', timeout=20) as r:
        raw = json.load(r)
    out = []
    for p in raw if isinstance(raw, list) else []:
        elo = p.get('elo') or {}
        if not p.get('name') or not isinstance(elo.get('rating'), (int, float)):
            continue
        out.append({
            'id': str(p.get('id', '')), 'n': str(p['name']),
            'o': [str(x) for x in p.get('other_names') or []],
            'r': round(elo['rating']), 'pk': round(elo['peak']) if isinstance(elo.get('peak'), (int, float)) else None,
            'rk': elo.get('rank'), 'a': bool(elo.get('active')), 'g': int(p.get('games') or 0),
        })
    return json.dumps(out)


TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json'}


class Handler(BaseHTTPRequestHandler):
    def send(self, body, ctype, code=200):
        data = body.encode() if isinstance(body, str) else body
        self.send_response(code)
        self.send_header('Content-Type', ctype + ('; charset=utf-8' if ctype.startswith(('text', 'application')) else ''))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self.send('', 'text/plain', 204)

    def do_GET(self):
        path = self.path.split('?')[0]
        try:
            if path == '/bundle.js':
                return self.send(bundle(), 'text/javascript')
            if path == '/gitv':
                return self.send(gitv(), 'application/json')
            if path.startswith('/ext/'):
                f = (EXT / path[5:]).resolve()
                if EXT in f.parents and f.is_file():
                    return self.send(f.read_bytes(), TYPES.get(f.suffix, 'application/octet-stream'))
            if path == '/':
                return self.send(__doc__, 'text/plain')
            self.send('not found', 'text/plain', 404)
        except Exception as e:  # dev tool: show the error instead of hanging
            self.send(f'error: {e}', 'text/plain', 500)


if __name__ == '__main__':
    print(f'Better ADA dev server on {ORIGIN}')
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
