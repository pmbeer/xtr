import {readFile,writeFile,rename,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {summarize,reportFile} from './push.mjs';
if(!process.argv[2])throw Error('Укажи путь к JSON-выгрузке');
const report=summarize(JSON.parse(await readFile(process.argv[2],'utf8')));
const tmp=reportFile+'.'+randomUUID();
try{
  await writeFile(tmp,JSON.stringify(report),{mode:0o644,flag:'wx'});
  await rename(tmp,reportFile);
}finally{await rm(tmp,{force:true});}
console.log('Обновлено точек: '+Object.keys(report).length);
