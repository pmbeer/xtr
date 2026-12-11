import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createHmac} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {addDays} from '../public/core.js';

const root=fileURLToPath(new URL('../',import.meta.url));
test('Сервер ограничивает доступ, сохраняет журнал и принимает атрибуцию из витрины',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'pivmaster-test-'));
  const secret='temporary-testing-secret-no-production';
  const env={...process.env,PORT:'0',MARKETING_DB:join(dir,'db.sqlite'),MARKETING_JWT_SECRET:secret,
    MARKETING_BASE_PATH:'/marketing',MARKETING_DEMO:'0',MARKETING_PUBLIC_STORES:'0',DEEPSEEK_API_KEY:'',MARKETING_FEED_URL:'',PVBD_MCP_TOKEN:'',PVBD_MCP_STORES:'[]',
    MARKETING_JWT_ISSUER:'pivmaster',MARKETING_JWT_AUDIENCE:'marketing',MARKETING_HOST:'127.0.0.1',
    MARKETING_PUSH_REPORT:join(dir,'push-report.json')};
  const dataFile=join(dir,'feed.json');
  const daily=Array.from({length:28},(_,i)=>({day:addDays('2026-10-13',i),revenue:1000,checks:5,profit:380,phone:'do not import'}));
  const store={id:'one',name:'Точка 1',city:'Уфа',asOf:'2026-11-09',margin:.38,daily};
  const ingest=stores=>{
    writeFileSync(dataFile,JSON.stringify({stores}));
    execFileSync(process.execPath,['import.mjs',dataFile],{cwd:root,env,stdio:'pipe'});
  };
  ingest([store,{...store,id:'two',name:'Другая точка'}]);
  const server=spawn(process.execPath,['server.mjs'],{cwd:root,env,stdio:['ignore','pipe','pipe']});
  t.after(async()=>{
    await new Promise(resolve=>{if(server.exitCode!==null)resolve();else{server.once('exit',resolve);server.kill();}});
    rmSync(dir,{recursive:true,force:true});
  });
  const base=await new Promise((resolve,reject)=>{
    server.once('error',reject);server.once('exit',code=>reject(new Error('Server exited: '+code)));
    server.stdout.once('data',data=>resolve(String(data).match(/http:\/\/[^\s]+/)[0]));
  });
  const b64=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
  function token(role,stores) {
    const body=b64({alg:'HS256'})+'.'+b64({sub:'test',role,stores,iss:'pivmaster',aud:'marketing',exp:Math.floor(Date.now()/1000)+300});
    return body+'.'+createHmac('sha256',secret).update(body).digest('base64url');
  }
  async function request(path='',jwt,body) {
    return fetch(base+path,{headers:{...(jwt?{Authorization:'Bearer '+jwt}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  }
  const partner=token('partner',['one']), cluster=token('cluster',['one','two']);
  assert.equal((await request('api/stores')).status,401);
  assert.equal((await request('',partner)).status,200);
  assert.deepEqual((await (await request('api/stores',partner)).json()).stores.map(s=>s.id),['one']);
  assert.equal((await request('api/stores/two',partner)).status,404);
  assert.equal((await request('api/stores/two',cluster)).status,200);
  const input={mechanic:'В1',start:'2026-11-10',end:'2026-12-07',cost:1200,conditions:'Выкладка снеков',success:'+5% чеков'};
  const command={action:'promo',input};
  assert.equal((await request('api/stores/one/change',cluster,command)).status,403);
  const write=await request('api/stores/one/change',partner,command);
  assert.equal(write.status,200);
  const saved=(await write.json()).store;
  assert.equal(saved.promos[0].baseline.totals.revenue,28000);
  assert.equal(saved.promos[0].baseline.complete,true);
  assert.equal(saved.daily,undefined);
  assert.equal((await request('api/stores/one/change',partner,command)).status,400);
  const chat=await (await request('api/stores/one/chat',partner,{question:'Какая выручка?'})).json();
  assert.match(chat.reply.body,/28 000/);
  assert.equal(chat.reply.grounded,true);
  assert.ok(Array.isArray(chat.reply.toolsUsed));
  const clusterProfile=await (await request('api/stores',cluster)).json();
  assert.equal(clusterProfile.capabilities.cluster,true);
  const clusterView=await (await request('api/cluster',cluster)).json();
  assert.equal(clusterView.stores.length,2);
  const toolsRead=await request('api/tools',cluster,{tool:'get_store_metrics',storeId:'one',args:{}});
  assert.equal(toolsRead.status,200);
  const campaign={name:'Листовки',channel:'Офлайн',tag:'LIST-001',start:'2026-11-10',end:'2026-11-25',work:100};
  assert.equal((await request('api/stores/one/change',partner,{action:'campaign',input:campaign})).status,200);
  ingest([{...store,asOf:'2026-12-20',attribution:[{tag:'LIST-001',buyers:25,returns:5,rev30:1000}]}]);
  const read=(await (await request('api/stores/one',partner)).json()).store;
  assert.equal(read.promos[0].id,saved.promos[0].id);
  assert.equal(read.campaigns[0].rev30,1000);
  assert.equal(read.campaigns[0].margin,.38);
});
