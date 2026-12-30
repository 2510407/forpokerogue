// Experimental. Deploy with access restricted to yourself.
const PACK_FOLDER_ID = 'PASTE_FOLDER_ID_HERE';
function folder_() {
  if (PACK_FOLDER_ID === 'PASTE_FOLDER_ID_HERE') throw new Error('PACK_FOLDER_ID에 Drive 폴더 ID를 입력하세요.');
  return DriveApp.getFolderById(PACK_FOLDER_ID);
}
function read_(name) {
  const files = folder_().getFilesByName(name);
  if (!files.hasNext()) throw new Error('파일 없음: ' + name);
  const file = files.next();
  if (files.hasNext()) throw new Error('중복 파일: ' + name);
  return file.getBlob().getDataAsString('UTF-8');
}
function getManifest() { return read_('manifest.json'); }
function getPack(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99999) throw new Error('잘못된 팩 번호');
  return read_('pack-' + String(n).padStart(5, '0') + '.txt');
}
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('PokéRogue GAS').addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
}

/** Install from connector-transferred ZIP files in the same Drive folder. */
function installNext() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const folder = folder_();
    function has(name) { return folder.getFilesByName(name).hasNext(); }
    function extract(name, pattern) {
      const it = folder.getFilesByName(name);
      if (!it.hasNext()) throw new Error('Drive에 필요한 ZIP 없음: ' + name);
      const file = it.next();
      const blobs = Utilities.unzip(file.getBlob().setContentType('application/zip'));
      let count = 0;
      for (const blob of blobs) {
        const base = blob.getName().split('/').pop();
        if (pattern.test(base)) {
          if (!has(base)) folder.createFile(blob.setName(base));
          count++;
        }
      }
      if (!count) throw new Error('ZIP 내용 확인 실패: ' + name);
    }
    if (!has('install.json') || !has('manifest.json')) {
      extract('GAS-setup.zip', /^(manifest|install)\.json$/);
    }
    const meta = JSON.parse(read_('install.json'));
    for (let i=0; i<meta.groups; i++) {
      const start=i*20, end=Math.min(start+20,meta.packs);
      let complete=true;
      for (let n=start;n<end;n++) if (!has('pack-'+String(n).padStart(5,'0')+'.txt')) {complete=false; break;}
      if (!complete) {
        extract('GAS-part-'+String(i).padStart(2,'0')+'.zip', /^pack-\d{5}\.txt$/);
        for (let n=start;n<end;n++) if (!has('pack-'+String(n).padStart(5,'0')+'.txt')) throw new Error('팩 누락: '+n);
        return {done:false, part:i+1,total:meta.groups};
      }
    }
    return {done:true,part:meta.groups,total:meta.groups};
  } finally { lock.releaseLock(); }
}
