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
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('PokéRogue GAS v0.5.0').addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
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

// Private account integration (the existing Supabase V13/V14 schema).
// Configure through Script Properties or a private CloudConfig.gs file.
// Never use a service_role / secret key. No official game API traffic is proxied.
function cloudConfig_() {
  const props = PropertiesService.getScriptProperties();
  const fallback = typeof PR_PRIVATE_CLOUD_CONFIG === 'object' ? PR_PRIVATE_CLOUD_CONFIG : {};
  const url = (props.getProperty('PR_SUPABASE_URL') || fallback.url || '').trim().replace(/\/$/, '');
  const key = (props.getProperty('PR_SUPABASE_PUBLISHABLE_KEY') || fallback.key || '').trim();
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) throw new Error('기존 Supabase 프로젝트 URL을 설정하세요.');
  let valid = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!valid && /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) {
    try { valid = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(key.split('.')[1])).getDataAsString()).role === 'anon'; } catch (_) {}
  }
  if (!valid) throw new Error('Supabase publishable/anon 공개 키만 설정하세요.');
  return {url,key};
}
function cloudHttp_(method, route, body, token) {
  const {url,key} = cloudConfig_();
  const headers = {apikey:key, Accept:'application/json'};
  if(token) {
    if(typeof token !== 'string' || token.length > 12000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new Error('인증 세션 형식 오류');
    headers.Authorization = 'Bearer '+token;
  }
  const options = {method,headers,followRedirects:false,muteHttpExceptions:true};
  if(body !== null && body !== undefined) { options.contentType='application/json'; options.payload=JSON.stringify(body); }
  let res;
  try {res=UrlFetchApp.fetch(url+route,options);} catch (_) {throw new Error('Supabase 연결 실패 (프로젝트 상태 또는 GAS 외부 요청 권한 확인)');}
  const status=res.getResponseCode();
  if(status<200 || status>=300) {
    let code='';
    try {const obj=JSON.parse(res.getContentText());code=String(obj.error_code||obj.code||'');} catch (_) {}
    if(code==='invalid_credentials') throw new Error('로그인 정보가 올바르지 않습니다.');
    if(status===401) throw new Error('CLOUD_HTTP_401: 인증이 만료되었거나 거부되었습니다.');
    if(status===429) throw new Error('요청이 너무 많습니다. 잠시 후 다시 시도하세요.');
    if(code==='P0001'||status===409) throw new Error('CLOUD_CONFLICT: 저장 리비전 충돌 또는 서버 저장 정책 오류. 덮어쓰지 않았습니다.');
    throw new Error('Supabase HTTP '+status+( /^[a-zA-Z0-9_]{1,40}$/.test(code) ? ' ('+code+')' : ''));
  }
  try {return JSON.parse(res.getContentText());} catch (_) {throw new Error('Supabase 응답 형식 오류');}
}
function cloudSession_(result) {
  if (!result || !result.user || !/^[0-9a-f-]{36}$/i.test(result.user.id) ||
      typeof result.access_token !== 'string' || typeof result.refresh_token !== 'string') throw new Error('인증 세션 발급 실패');
  return {uid:result.user.id,access:result.access_token,refresh:result.refresh_token,expires:Number(result.expires_in)||3600};
}
function cloudLogin(identity, password) {
  if(typeof identity!=='string'||typeof password!=='string'||!password||password.length>512)throw new Error('ID와 비밀번호를 입력하세요.');
  const name=identity.normalize('NFC').trim();
  const legacy=name.includes('@');
  if(legacy ? !/^[^@\s]{1,200}@[^@\s]{1,200}$/.test(name) : !/^[0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ_-]{2,24}$/.test(name))throw new Error('Trainer ID 또는 이전 이메일을 확인하세요.');
  const email=legacy?name:'trainer-'+sha256Text_(name.toLowerCase()).slice(0,48)+'@example.com';
  const session=cloudSession_(cloudHttp_('post','/auth/v1/token?grant_type=password',{email,password}));
  const filter='&user_id=eq.'+encodeURIComponent(session.uid)+'&limit=1';
  const profiles=cloudHttp_('get','/rest/v1/pr_trainer_profiles?select=user_id,trainer_id'+filter,null,session.access);
  const profile=Array.isArray(profiles)&&profiles.length===1?profiles[0]:null;
  if(!profile||profile.user_id!==session.uid||typeof profile.trainer_id!=='string')throw new Error('기존 Trainer 프로필이 없습니다. DB를 수정하지 않았습니다.');
  if(!legacy&&profile.trainer_id.normalize('NFC').toLowerCase()!==name.toLowerCase())throw new Error('Trainer ID가 기존 프로필과 일치하지 않습니다.');
  const rows=cloudHttp_('get','/rest/v1/pr_cloud_saves?select=user_id,save_blob,save_sha256,previous_blob,previous_sha256,revision,updated_at'+filter,null,session.access);
  if(!Array.isArray(rows)||rows.length!==1||rows[0].user_id!==session.uid)throw new Error('기존 클라우드 저장본이 없습니다. 신규 저장본은 자동 생성하지 않습니다.');
  const row=rows[0];
  if(!Number.isSafeInteger(row.revision)||row.revision<0)throw new Error('클라우드 저장 리비전 오류');
  return {session,trainer:profile.trainer_id,row:{blob:row.save_blob,sha:row.save_sha256,previousBlob:row.previous_blob,previousSha:row.previous_sha256,revision:row.revision,updatedAt:row.updated_at}};
}
function cloudRefresh(refresh) {
  if(typeof refresh!=='string'||refresh.length<5||refresh.length>4096)throw new Error('세션 갱신 정보 오류');
  return cloudSession_(cloudHttp_('post','/auth/v1/token?grant_type=refresh_token',{refresh_token:refresh}));
}
function cloudSave(token,blob,sha,revision) {
  if(typeof blob!=='string'||blob.length<20||blob.length>2097152||!/^[A-Za-z0-9+/]+={0,2}$/.test(blob)||
     typeof sha!=='string'||!/^[0-9a-f]{64}$/.test(sha)||!Number.isSafeInteger(revision)||revision<0)throw new Error('세이브 전송 형식 오류');
  // The existing RPC checks auth.uid() and the expected revision atomically.
  const next=cloudHttp_('post','/rest/v1/rpc/pr_save_game',{p_blob:blob,p_sha:sha,p_revision:revision},token);
  if(!Number.isSafeInteger(next)||next<=revision)throw new Error('저장 결과 확인 실패. 재로그인 후 현재 리비전을 확인하세요.');
  return {revision:next};
}
