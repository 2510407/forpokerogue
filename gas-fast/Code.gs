// Fast loader v0.3. Uses your existing private Drive pack; no new build required.
const PACK_FOLDER_ID = 'PASTE_FOLDER_ID_HERE';
function folder_() {
  if (!/^[A-Za-z0-9_-]{15,}$/.test(PACK_FOLDER_ID) || PACK_FOLDER_ID.startsWith('PASTE_')) throw new Error('PACK_FOLDER_ID에 Drive 폴더 ID를 입력하세요.');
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
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('PokéRogue GAS v0.4.0').addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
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


// Online engine overlay, stored separately from the original base packs.
const ONLINE_BASE_SHA = 'c3f28147b366534923f4ccaa8520eb5a93bd8c2e15e009da6204f60d1b0e8aa8';
const ONLINE_SOURCE = '809501c5d308e52722dad17b92bf6717225a4360';
const ONLINE_SERVER = 'https://api.pokerogue.net';
function sha256Text_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8)
    .map(b => ((b + 256) % 256).toString(16).padStart(2,'0')).join('');
}
function onlineName_(id,n) { return 'online-'+id+'-pack-'+String(n).padStart(5,'0')+'.txt'; }
function validateOnline_(meta) {
  if (!meta || meta.format!==1 || !/^[a-f0-9]{16}$/.test(meta.id) ||
      meta.baseSha256!==ONLINE_BASE_SHA || meta.source!==ONLINE_SOURCE ||
      meta.version!=='1.12.3.3' || meta.server!==ONLINE_SERVER ||
      !Array.isArray(meta.packs) || meta.packs.length<1 || meta.packs.length>32 ||
      !Array.isArray(meta.modules) || !Array.isArray(meta.css) || !meta.files ||
      !meta.modules.includes(meta.entry)) throw new Error('온라인 엔진 정보가 올바르지 않습니다.');
  meta.packs.forEach((p,i)=>{
    if (p.name!==onlineName_(meta.id,i) || !Number.isInteger(p.size) || p.size<1 || p.size>2000000 ||
        !/^[a-f0-9]{64}$/.test(p.sha256)) throw new Error('온라인 팩 목록 오류');
  });
  const fileNames=Object.keys(meta.files);
  if(fileNames.length<1 || fileNames.length>300)throw new Error('온라인 코드 파일 수 오류');
  const selected=new Set([...meta.modules,...meta.css]);
  if(selected.size!==fileNames.length)throw new Error('온라인 코드 목록 불일치');
  for (const p of fileNames) {
    const f=meta.files[p];
    if (!selected.has(p) || !/^assets\/[A-Za-z0-9_./-]+\.(?:m?js|css)$/.test(p) ||
        p.split('/').some(s=>s==='..'||s==='.'||s==='') || !Array.isArray(f.parts) ||
        !['text/javascript','text/css'].includes(f.mime)) throw new Error('허용되지 않는 온라인 엔진 파일');
    for(const part of f.parts) {
      if(!Array.isArray(part)||part.length!==3)throw new Error('온라인 코드 구간 오류');
      const [n,o,l]=part;
      if(!Number.isInteger(n)||n<0||n>=meta.packs.length||!Number.isInteger(o)||o<0||
         !Number.isInteger(l)||l<1||o+l>meta.packs[n].size)throw new Error('온라인 코드 구간 범위 오류');
    }
  }
  for(const p of meta.modules)if(!Object.prototype.hasOwnProperty.call(meta.files,p)||!/\.(?:m?js)$/.test(p))throw new Error('온라인 모듈 누락');
  for(const p of meta.css)if(!Object.prototype.hasOwnProperty.call(meta.files,p)||!p.endsWith('.css'))throw new Error('온라인 CSS 누락');
}
function checkBase_() {
  if(sha256Text_(read_('manifest.json'))!==ONLINE_BASE_SHA)throw new Error('이 온라인 엔진은 원래 설치된 v1.12.3.3 빌드 전용입니다. 기존 팩은 변경되지 않았습니다.');
}
function installOnlineEngine() {
  const lock=LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    checkBase_();
    const folder=folder_(), zip=readFile_('GAS-online-engine.zip').getBlob();
    const all=Utilities.unzip(zip.setContentType('application/zip'));
    const blobs=Object.create(null);
    for(const blob of all){
      const n=blob.getName();
      if(n.includes('/')||n.includes('\\')||Object.prototype.hasOwnProperty.call(blobs,n))throw new Error('온라인 ZIP의 파일 이름이 올바르지 않습니다.');
      blobs[n]=blob;
    }
    if(!blobs['online-engine.json'])throw new Error('온라인 엔진 목록 없음');
    const raw=blobs['online-engine.json'].getDataAsString('UTF-8'),meta=JSON.parse(raw);
    validateOnline_(meta);
    // Validate every pack before writing anything to Drive.
    for(const p of meta.packs) {
      if(!blobs[p.name])throw new Error('온라인 팩 누락: '+p.name);
      const data=blobs[p.name].getDataAsString('UTF-8');
      if(data.length!==p.size || sha256Text_(data)!==p.sha256 || !/^[A-Za-z0-9+/=]+$/.test(data))throw new Error('온라인 팩 손상: '+p.name);
    }
    for(const p of meta.packs) {
      const found=folder.getFilesByName(p.name);
      if(found.hasNext()){
        const f=found.next();
        if(found.hasNext()||sha256Text_(f.getBlob().getDataAsString('UTF-8'))!==p.sha256)throw new Error('기존 온라인 팩이 손상되어 있습니다: '+p.name);
      }else folder.createFile(blobs[p.name].setName(p.name));
    }
    // Publish the manifest only after every separate pack is available.
    const existing=folder.getFilesByName('online-engine.json');
    if(existing.hasNext()){
      const f=existing.next();
      if(existing.hasNext())throw new Error('온라인 엔진 목록 중복');
      f.setContent(raw);
    }else folder.createFile(blobs['online-engine.json'].setName('online-engine.json'));
    return {id:meta.id,packs:meta.packs.length,version:meta.version};
  }finally { lock.releaseLock(); }
}
function getOnlineEngineInfo() {
  checkBase_();
  const raw=read_('online-engine.json'),meta=JSON.parse(raw);
  validateOnline_(meta);
  return {manifest:raw,cacheKey:'online:'+meta.id};
}
function getOnlinePack(id,n) {
  if(typeof id!=='string'||!/^[a-f0-9]{16}$/.test(id)||!Number.isInteger(n)||n<0||n>=32)throw new Error('온라인 팩 번호 오류');
  return read_(onlineName_(id,n));
}
