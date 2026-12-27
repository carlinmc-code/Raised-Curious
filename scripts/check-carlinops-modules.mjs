import fs from 'node:fs';
import {createHash} from 'node:crypto';
const lock=JSON.parse(fs.readFileSync(new URL('../carlinops-modules.lock.json',import.meta.url),'utf8'));
for(const [id,m] of Object.entries(lock.modules)){
 if(typeof m.path!=='string'||!/^js\/[a-zA-Z0-9_.-]+$/.test(m.path)||!/^\d+\.\d+\.\d+$/.test(m.version))throw Error('Invalid lock entry '+id);
 const actual=createHash('sha256').update(fs.readFileSync(new URL('../'+m.path,import.meta.url))).digest('hex');
 if(actual!==m.sha256)throw Error('Module checksum mismatch: '+id);
 console.log(id+' '+m.version+' verified');
}
