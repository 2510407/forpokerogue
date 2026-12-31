"""Package only compiled JS/CSS from the authorized, pinned source build.

No images, sounds, fonts, copied game resources or localized strings are included.
"""
import base64
import hashlib
import json
import pathlib
import sys

BASE_SHA = "c3f28147b366534923f4ccaa8520eb5a93bd8c2e15e009da6204f60d1b0e8aa8"
SOURCE = "809501c5d308e52722dad17b92bf6717225a4360"
VERSION = "1.12.3.3"
SERVER = "https://api.pokerogue.net"
LIMIT = 2_000_000

def digest(data):
    return hashlib.sha256(data).hexdigest()

def normal(path):
    return path.removeprefix("./").lstrip("/")

def pack(src, out):
    src, out = pathlib.Path(src), pathlib.Path(out)
    out.mkdir(parents=True, exist_ok=False)
    shell = json.loads((src / "asset-manifest.json").read_text())
    entry = normal(shell["js"])
    css = [normal(p) for p in shell["css"]]
    code = {}
    for f in sorted((src / "assets").rglob("*")):
        if not f.is_file() or f.suffix not in (".js", ".mjs", ".css"):
            continue
        if f.name == "service-worker.js":
            continue
        p = f.relative_to(src).as_posix()
        code[p] = f.read_bytes()
    modules = [p for p in code if p.endswith((".js", ".mjs"))]
    assert entry in modules and all(p in code for p in css)
    # Content-addressed overlay; original base packs remain untouched.
    index = hashlib.sha256()
    for p, data in code.items():
        index.update(p.encode("utf-8") + b"\0" + hashlib.sha256(data).digest())
    engine_id = index.hexdigest()[:16]
    files, packs, chunks, buf = {}, [], [], ""
    def flush():
        nonlocal buf
        if buf:
            data = buf.encode("ascii")
            name = f"online-{engine_id}-pack-{len(packs):05d}.txt"
            (out / name).write_bytes(data)
            packs.append({"name": name, "size": len(data), "sha256": digest(data)})
            buf = ""
    for p, data in code.items():
        parts = []
        enc = base64.b64encode(data).decode("ascii")
        while enc:
            take = min(LIMIT - len(buf), len(enc))
            parts.append([len(packs), len(buf), take])
            buf += enc[:take]
            enc = enc[take:]
            if len(buf) == LIMIT:
                flush()
        files[p] = {"mime": "text/css" if p.endswith(".css") else "text/javascript", "parts": parts}
    flush()
    assert 0 < len(packs) <= 32
    meta = {"format": 1, "id": engine_id, "baseSha256": BASE_SHA, "source": SOURCE, "version": VERSION,
            "server": SERVER, "entry": entry, "css": css, "modules": modules, "files": files, "packs": packs}
    (out / "online-engine.json").write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    (out / "SOURCE.txt").write_text("Source: https://github.com/pagefaultgames/pokerogue/tree/" + SOURCE + "\nLicense: AGPL-3.0-only\nEngine only; reuses existing base pack.\n", encoding="utf-8")
    print(f"Online engine {engine_id}: {len(modules)} modules, {len(packs)} text packs, {sum(len(x) for x in code.values()):,} JS/CSS bytes")

if __name__ == "__main__":
    pack(*sys.argv[1:])
