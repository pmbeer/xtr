import {discoverStores} from './pvbd.mjs';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
const path=process.argv[2];
const stores=await discoverStores();
if(!stores.length)throw Error('MCP вернул 0 активных точек. Проверь права токена.');
console.log('MCP: доступных точек — '+stores.length);
const res=await fetch('https://api.deepseek.com/models',{headers:{Authorization:'Bearer '+process.env.DEEPSEEK_API_KEY},signal:AbortSignal.timeout(15000),redirect:'error'});
if(!res.ok)throw Error('DeepSeek /models: HTTP '+res.status);
const ids=(await res.json()).data.map(row=>row.id);
const model=ids.find(x=>x===process.env.DEEPSEEK_MODEL)||ids.find(x=>x.includes('flash'))||ids.find(x=>x.includes('chat'))||ids[0];
if(!model||!/^[a-zA-Z0-9._/-]+$/.test(model))throw Error('DeepSeek не вернул доступную модель.');
const chat=await fetch('https://api.deepseek.com/chat/completions',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),headers:{Authorization:'Bearer '+process.env.DEEPSEEK_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:'Ответь ОК'}]})});
if(!chat.ok||!(await chat.json()).choices?.[0]?.message?.content)throw Error('Проверочный запрос DeepSeek не выполнен. HTTP '+chat.status);
let env=readFileSync(path,'utf8');
for(const [key,value] of Object.entries({PVBD_MCP_TOKEN:process.env.PVBD_MCP_TOKEN,DEEPSEEK_API_KEY:process.env.DEEPSEEK_API_KEY,DEEPSEEK_MODEL:model})){
  if(!/^[A-Za-z0-9._/-]+$/.test(value))throw Error('Недопустимый формат '+key);
  env=env.replace(new RegExp('^'+key+'=.*$','gm'),'')+'\n'+key+'='+value+'\n';
}
const tmp=path+'.'+process.pid;
writeFileSync(tmp,env,{mode:0o600,flag:'wx'});renameSync(tmp,path);
console.log('DeepSeek: '+model+' отвечает.');
