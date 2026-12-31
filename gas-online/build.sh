#!/usr/bin/env bash
set -euo pipefail
ROOT="$(pwd)"
UPSTREAM=809501c5d308e52722dad17b92bf6717225a4360
LOCALES=e9c704b4e719e77cb3a8c34fb5a90fc9a1625422

# The base pack was built at these revisions. Only source files are checked out.
# Never initialize asset submodules, fetch recordings, or package media.
checkout_sparse() {
  local dir="$1" url="$2" revision="$3"; shift 3
  git init -q "$dir"
  git -C "$dir" remote add origin "$url"
  git -C "$dir" config remote.origin.promisor true
  git -C "$dir" config remote.origin.partialclonefilter blob:none
  git -C "$dir" config fetch.recurseSubmodules false
  git -C "$dir" -c protocol.version=2 fetch --depth=1 --filter=blob:none --no-recurse-submodules origin "$revision"
  git -C "$dir" sparse-checkout set --no-cone "$@"
  git -C "$dir" checkout --detach FETCH_HEAD
  test "$(git -C "$dir" rev-parse HEAD)" = "$revision"
}
checkout_sparse upstream https://github.com/pagefaultgames/pokerogue.git "$UPSTREAM" \
  '/src/' '/plugins/' '/patches/' '/scripts/' '/package.json' '/pnpm-lock.yaml' \
  '/pnpm-workspace.yaml' '/tsconfig.json' '/jsconfig.json' '/global.d.ts' '/vite.config.ts' \
  '/index.html' '/index.css' '/.env' '/.env.production' '/.gitignore' '/lefthook.yml' '/LICENSE'
# Grammar is source code, not localized content. Existing packed translations are reused.
checkout_sparse locale-code https://github.com/pagefaultgames/pokerogue-locales.git "$LOCALES" '/_grammar/'
mkdir -p upstream/assets upstream/locales/en
cp -R locale-code/_grammar upstream/locales/
python - <<'PY'
import json,pathlib
root=pathlib.Path('upstream')
for name in json.loads(pathlib.Path('gas-online/en-namespaces.json').read_text()):
    p=pathlib.PurePosixPath(name)
    assert p.parts[:2]==('locales','en') and p.suffix=='.json' and '..' not in p.parts
    dest=root/p
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text('{}',encoding='utf-8')
PY
# No assets or audio files are taken from the upstream asset library.
test -z "$(find upstream/assets -type f -print -quit)"
cd upstream
npm install -g "$(node -p 'require("./package.json").packageManager')"
pnpm install --frozen-lockfile
git config fetch.recurseSubmodules false
test "$(node -p 'require("./package.json").version')" = '1.12.3.3'
VITE_BYPASS_LOGIN=0 VITE_BYPASS_TUTORIAL=0 VITE_SERVER_URL=https://api.pokerogue.net pnpm exec vite build --mode production
cd "$ROOT"
npm install --prefix kit --no-save es-module-lexer@1.7.0
node kit/rewrite.mjs upstream/dist
python gas-online/pack_engine.py upstream/dist output-online
