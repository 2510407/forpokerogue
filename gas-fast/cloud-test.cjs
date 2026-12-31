const fs=require('fs'),vm=require('vm'),assert=require('assert'),crypto=require('crypto');
const gs=fs.readFileSync('Code.gs','utf8');
let responses=[],requests=[];
const gsContext={PropertiesService:{getScriptProperties:()=>({getProperty:n=>n==='PR_SUPABASE_URL'?'https://test.supabase.co':'sb_publishable_testKey'})},
 Utilities:{DigestAlgorithm:{SHA_256:'SHA_256'},Charset:{UTF_8:'UTF_8'},computeDigest:(_,v)=>Array.from(crypto.createHash('sha256').update(v).digest())},
 UrlFetchApp:{fetch:(url,opt)=>{requests.push({url,opt});const resp=responses.shift();return{getResponseCode:()=>resp.status||200,getContentText:()=>JSON.stringify(resp.body)}}}};
vm.createContext(gsContext);vm.runInContext(gs,gsContext);
const id='12345678-1234-1234-1234-123456789abc',token='aaa.bbb.ccc';
responses=[{body:{user:{id},access_token:token,refresh_token:'refreshKey',expires_in:3600}},{body:[{user_id:id,trainer_id:'테스트'}]},{body:[{user_id:id,save_blob:'',save_sha256:'',revision:9}]}];
const login=gsContext.cloudLogin('테스트','example-test-password');assert.equal(login.row.revision,9);assert.equal(JSON.parse(requests[0].opt.payload).email,'trainer-'+crypto.createHash('sha256').update('테스트').digest('hex').slice(0,48)+'@example.com');
assert.equal(requests[1].opt.headers.Authorization,'Bearer '+token);assert(requests[2].url.includes('user_id=eq.'+id));
responses=[{body:10}];assert.equal(gsContext.cloudSave(token,'A'.repeat(32),'f'.repeat(64),9).revision,10);
responses=[{status:400,body:{code:'P0001',message:'SAVE_REVISION_CONFLICT'}}];assert.throws(()=>gsContext.cloudSave(token,'A'.repeat(32),'f'.repeat(64),9),/CLOUD_CONFLICT/);
const html=fs.readFileSync('Index.html','utf8');
const js=html.match(/<script>\s*([\s\S]+?)<\/script>/)[1];new vm.Script(js);
const source=js.slice(js.indexOf('const CLOUD_MAX_RAW='),js.indexOf('async function cloudRenew('));
const guest={secret:'guest save'};
const c={crypto:crypto.webcrypto,TextEncoder,TextDecoder,Blob,Response,CompressionStream,DecompressionStream,Uint8Array,atob,btoa,window:{localStorage:guest}};
vm.createContext(c);vm.runInContext(source,c);
(async()=>{const d={data_Guest:btoa(encodeURIComponent(JSON.stringify({trainerId:123}))),settings:'{"language":"ko"}',sessionData2_Guest:'test'};
const json=JSON.stringify(d);const p=await c.cloudPack(json);assert.deepStrictEqual(JSON.parse(JSON.stringify(await c.cloudUnpack(p.blob,p.sha))),d);await assert.rejects(()=>c.cloudUnpack(p.blob,'0'.repeat(64)),/해시/);
const get=c.cloudStorage(d);assert.equal(c.window.localStorage.getItem('data_Guest'),d.data_Guest);assert(Object.hasOwn(c.window.localStorage,'settings'));c.window.localStorage.setItem('settings','changed');c.window.localStorage.removeItem('sessionData2_Guest');assert.equal(get().settings,'changed');assert(!('sessionData2_Guest' in get()));assert.equal(guest.secret,'guest save');assert(c.cloudValidateSnapshot(d));console.log('PASS: syntax, trainer identity, authenticated queries, revision conflict, gzip/SHA-256 & isolated storage');})().catch(e=>{console.error(e);process.exitCode=1});