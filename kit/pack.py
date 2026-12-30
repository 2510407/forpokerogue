import base64, json, mimetypes, pathlib, shutil, sys
from html.parser import HTMLParser

class Shell(HTMLParser):
    def __init__(self):
        super().__init__()
        self.entry = None
        self.css = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'script' and a.get('type') == 'module' and a.get('src'):
            self.entry = a['src']
        if tag == 'link' and a.get('rel') == 'stylesheet' and a.get('href'):
            self.css.append(a['href'])

def assets(root):
    root = pathlib.Path(root)
    dist = root / 'dist'
    for name, dest in [('assets', dist), ('locales', dist / 'locales')]:
        for f in (root / name).rglob('*'):
            if not f.is_file():
                continue
            rel = f.relative_to(root / name)
            if any(p.startswith('.') for p in rel.parts):
                continue
            target = dest / rel
            if not target.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, target)

def norm(p):
    return p.removeprefix('./').lstrip('/')

def pack(src, out):
    src, out = pathlib.Path(src), pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=False)
    shell = Shell()
    shell.feed((src/'index.html').read_text())
    m = src/'asset-manifest.json'
    if m.exists():
        d = json.loads(m.read_text())
        shell.entry, shell.css = d['js'], d['css']
    if not shell.entry:
        raise ValueError('No Vite entry found')
    entry, css = norm(shell.entry), [norm(p) for p in shell.css]
    files, modules, n, buf, limit = {}, [], 0, '', 2_000_000
    def flush():
        nonlocal n, buf
        if buf:
            (out/f'pack-{n:05d}.txt').write_text(buf, encoding='ascii')
            n += 1
            buf = ''
    for f in sorted(src.rglob('*')):
        if not f.is_file():
            continue
        p = f.relative_to(src).as_posix()
        if any(x.startswith('.') for x in pathlib.PurePosixPath(p).parts) or p.endswith(('.map','service-worker.js')):
            continue
        if p.endswith(('.js','.mjs')):
            modules.append(p)
        mime = {'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.ogg':'audio/ogg','.webp':'image/webp','.woff2':'font/woff2','.ttf':'font/ttf'}.get(f.suffix.lower(), mimetypes.guess_type(p)[0] or 'application/octet-stream')
        enc = base64.b64encode(f.read_bytes()).decode('ascii')
        parts = []
        for pos in range(0, len(enc), limit):
            chunk = enc[pos:pos+limit]
            while chunk:
                take = min(len(chunk), limit-len(buf))
                parts.append([n,len(buf),take])
                buf += chunk[:take]
                chunk = chunk[take:]
                if len(buf) == limit:
                    flush()
        files[p] = {'mime':mime,'parts':parts}
    flush()
    assert entry in modules, entry
    assert all(p in files for p in css), css
    (out/'manifest.json').write_text(json.dumps({'format':1,'entry':entry,'css':css,'modules':modules,'files':files}, separators=(',',':')), encoding='utf8')
    print(f'{len(files):,} files, {n:,} packs')

if __name__ == '__main__':
    if sys.argv[1] == 'assets':
        assets(sys.argv[2])
    elif sys.argv[1] == 'pack':
        pack(*sys.argv[2:])
    else:
        raise ValueError('unknown command')
