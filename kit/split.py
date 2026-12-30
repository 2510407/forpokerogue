import json, pathlib, shutil, sys
root = pathlib.Path(sys.argv[1])
pack = root / 'Pokerogue-GAS-Pack'
parts = sorted(pack.glob('pack-*.txt'))
groups = [parts[i:i+20] for i in range(0,len(parts),20)]
assert len(groups) <= 32, 'Too many bundles'
setup = pathlib.Path('bundles/setup')
setup.mkdir(parents=True)
for f in root.iterdir():
    if f.is_file(): shutil.copy2(f, setup)
shutil.copy2(pack/'manifest.json', setup)
(setup/'install.json').write_text(json.dumps({'groups': len(groups), 'packs':len(parts)}))
for n, group in enumerate(groups):
    dest = pathlib.Path(f'bundles/part-{n:02}')
    dest.mkdir(parents=True)
    for f in group: shutil.copy2(f,dest)
print(f'{len(parts)} packs across {len(groups)} parts')
