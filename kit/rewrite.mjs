import fs from 'node:fs';
import path from 'node:path';
import {init,parse} from 'es-module-lexer';
await init;
const root=process.argv[2];
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
for(const file of walk(root).filter(f=>/\.(m?js)$/.test(f)&&!f.endsWith('service-worker.js'))){
  let s=fs.readFileSync(file,'utf8');
  const [imports]=parse(s), edits=[];
  const rel=path.relative(root,file).split(path.sep).join('/');
  for(const i of imports){
    if(i.d===-2){
      if(s.slice(i.s,i.e+4)==='import.meta.url')
        edits.push([i.s,i.e+4,'(location.origin+'+JSON.stringify('/__pr__/'+rel)+')']);
      continue;
    }
    if(!i.n||!(/^(\.{1,2}\/|\/)/.test(i.n)))continue;
    const target=i.n.startsWith('/')?i.n.replace(/^\//,''):path.posix.normalize(path.posix.join(path.posix.dirname(rel),i.n));
    if(!fs.existsSync(path.join(root,target)))continue;
    const v='pr-gas/'+target;
    edits.push([i.s,i.e,i.d>=0?JSON.stringify(v):v]);
  }
  for(const [a,b,v] of edits.sort((a,b)=>b[0]-a[0]))s=s.slice(0,a)+v+s.slice(b);
  fs.writeFileSync(file,s);
}
