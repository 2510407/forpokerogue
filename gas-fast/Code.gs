// Fast loader v0.3. Uses your existing private Drive pack; no new build required.
const PACK_FOLDER_ID = 'PASTE_FOLDER_ID_HERE';
function folder_() {
  if (PACK_FOLDER_ID === 'PASTE_FOLDER_ID_HERE') throw new Error('PACK_FOLDER_ID에 Drive 폴더 ID를 입력하세요.');
  return DriveApp.getFolderById(PACK_FOLDER_ID);
}
function readFile_(name) {
  const files = folder_().getFilesByName(name);
  if (!files.hasNext()) throw new Error('파일 없음: ' + name);
  const file = files.next();
  if (files.hasNext()) throw new Error('중복 파일: ' + name);
  return file;
}
function read_(name) { return readFile_(name).getBlob().getDataAsString('UTF-8'); }
function packName_(n) { return 'pack-' + String(n).padStart(5, '0') + '.txt'; }
function getManifest() { return read_('manifest.json'); }
function getManifestInfo() {
  const file = readFile_('manifest.json');
  return {
    manifest: file.getBlob().getDataAsString('UTF-8'),
    cacheKey: [PACK_FOLDER_ID, file.getId(), file.getLastUpdated().getTime()].join(':')
  };
}
function getPack(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99999) throw new Error('잘못된 팩 번호');
  return read_(packName_(n));
}
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('PokéRogue GAS v0.3').addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
}

/** Resume installation using a single folder listing per invocation. */
function installNext() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const folder = folder_();
    const index = Object.create(null);
    const files = folder.getFiles();
    while (files.hasNext()) {
      const f = files.next(), name = f.getName();
      if (/^(?:pack-\d{5}\.txt|GAS-(?:setup|part-\d{2})\.zip|(?:manifest|install)\.json)$/.test(name)) {
        if (Object.prototype.hasOwnProperty.call(index, name)) throw new Error('중복 파일: ' + name);
        index[name] = f;
      }
    }
    function extract(name, wanted) {
      if (!index[name]) throw new Error('Drive에 필요한 ZIP 없음: ' + name);
      const blobs = Utilities.unzip(index[name].getBlob().setContentType('application/zip'));
      for (const blob of blobs) {
        const base = blob.getName().split('/').pop();
        if (wanted.has(base) && !index[base]) index[base] = folder.createFile(blob.setName(base));
      }
      for (const base of wanted) if (!index[base]) throw new Error('파일 누락: ' + base);
    }
    if (!index['install.json'] || !index['manifest.json']) {
      extract('GAS-setup.zip', new Set(['install.json', 'manifest.json']));
    }
    const meta = JSON.parse(index['install.json'].getBlob().getDataAsString('UTF-8'));
    if (!Number.isInteger(meta.packs) || meta.packs < 1 || meta.packs > 640 || meta.groups !== Math.ceil(meta.packs / 20)) {
      throw new Error('설치 목록이 올바르지 않습니다.');
    }
    for (let i = 0; i < meta.groups; i++) {
      const wanted = new Set();
      for (let n = i * 20; n < Math.min(i * 20 + 20, meta.packs); n++) wanted.add(packName_(n));
      if ([...wanted].some(name => !index[name])) {
        extract('GAS-part-' + String(i).padStart(2, '0') + '.zip', wanted);
        const done = i === meta.groups - 1;
        return {done, part:i+1, total:meta.groups};
      }
    }
    return {done:true, part:meta.groups, total:meta.groups};
  } finally { lock.releaseLock(); }
}
