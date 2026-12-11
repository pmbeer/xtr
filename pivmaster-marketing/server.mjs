import http from 'node:http';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,extname} from 'node:path';
import {allStores,readStore,updateStore,importFeed,runSchedule,notices,saveStore} from './storage.mjs';
import {iso,identifyGoal} from './public/core.js';
import {readPushReports} from './push.mjs';
import {projectMcpStore,syncPVBD} from './pvbd-sync.mjs';
import {registerMcpStores} from './storage.mjs';
import {latestClosedDay} from './pvbd-sync.mjs';
import {parseStores,discoverStores} from './pvbd.mjs';
import {
  buildFunnel,buildLtv,buildBonusEconomics,buildBundles,evaluateEarlyWarning,buildNetworkBonuses,summarizePushReaction
} from './public/analytics.js';
import {toolCatalog,runTool} from './agent/tools.mjs';
import {systemPrompt} from './agent/prompt.mjs';
import {groundedReply} from './agent/chat.mjs';
import {applyDerivedAnalytics,syncKilbilIntoStores,kilbilConfigured} from './kilbil-sync.mjs';
import {searchPlatforms,vkSearchEnabled} from './vk-search.mjs';
import {routeQuestion,analyzeStore} from './deepseek.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT??8080);
const host=process.env.MARKETING_HOST??'127.0.0.1';
const jwtSecret=process.env.MARKETING_JWT_SECRET;
const feedUrl=process.env.MARKETING_FEED_URL;
let mcpStores=parseStores(process.env.PVBD_MCP_STORES);
const mcpEnabled=Boolean(process.env.PVBD_MCP_TOKEN);
const mcpMaxCalls=Math.max(1,Math.min(50,Math.trunc(Number(process.env.PVBD_MCP_MAX_CALLS??8))||8));
const mcpStartHour=Number(process.env.PVBD_MCP_HOUR??10);
if(!Number.isInteger(mcpStartHour)||mcpStartHour<0||mcpStartHour>23)throw new Error('PVBD_MCP_HOUR должен быть от 0 до 23.');
const issuer=process.env.MARKETING_JWT_ISSUER??'pivmaster';
const audience=process.env.MARKETING_JWT_AUDIENCE??'marketing';
const demoEnabled=process.env.MARKETING_DEMO==='1';
let catalogAt=0, syncStatus=demoEnabled?'Демо-режим: витрина и пуш-отчёты из examples.':'Идёт загрузка справочника MCP.';
const operatorHash=process.env.PIVMASTER_OPERATOR_SHA256;
if(operatorHash&&!/^[a-f0-9]{64}$/.test(operatorHash))throw new Error('Проверьте PIVMASTER_OPERATOR_SHA256.');
const roleNames={guest:'Гость',partner:'Партнёр',cluster:'Директор кластера',marketing:'Маркетолог УК',leadership:'Руководство УК'};
if(jwtSecret&&jwtSecret.length<32)throw new Error('MARKETING_JWT_SECRET должен содержать минимум 32 символа.');
let prefix=(process.env.MARKETING_BASE_PATH??'').replace(/\/$/,'');
if(prefix&&!/^\/[A-Za-z0-9_/-]+$/.test(prefix))throw new Error('Проверьте MARKETING_BASE_PATH.');
const contentTypes={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8'};
const assets=new Set(['index.html','brand.css','themes.css','marketing.css','app.js','core.js','data.js','knowledge.js','analytics.js','checklists.js']);
const webHeaders={'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",'Cache-Control':'no-store'};
const reply=(res,code,data,headers={})=>{res.writeHead(code,{...webHeaders,...headers,'Content-Type':'application/json;charset=utf-8'});res.end(JSON.stringify(data));};

function enrichStore(store){
  const prepared=applyDerivedAnalytics(store, store.kilbil ? {
    connected:store.kilbil.connected,
    syncedAt:store.kilbil.syncedAt,
    programs:store.kilbil.programs??[],
    tags:[],
    tagGroups:store.kilbil.tagGroups??[],
    programError:store.kilbil.programError,
    tagsError:store.kilbil.tagsError,
  } : (kilbilConfigured()?{connected:false,syncedAt:null,programs:[],tags:[],tagGroups:[]}:null));
  const funnel=prepared.funnel?buildFunnel(prepared.funnel):null;
  const ltv=prepared.ltv?buildLtv(prepared.ltv):null;
  const bonuses=prepared.bonuses?buildBonusEconomics(prepared.bonuses):null;
  const bundles=prepared.bundles?.length?buildBundles(prepared.bundles,{margin:prepared.margin}):null;
  const warning=prepared.warning?evaluateEarlyWarning({...prepared.warning,storeId:prepared.id,storeName:prepared.name}):null;
  return {...prepared,analytics:{funnel,ltv,bonuses,bundles,warning,bonusAnomalies:prepared.bonusAnomalies??[]}};
}
function mergePlatformRows(current=[], incoming=[]) {
  const map=new Map();
  for(const row of [...current,...incoming]){
    if(!row?.name)continue;
    const key=(row.platform||'')+'::'+row.name;
    map.set(key,{...map.get(key),...row});
  }
  return [...map.values()];
}
const jsonDecode=x=>JSON.parse(Buffer.from(x,'base64url').toString('utf8'));
function jwtProfile(req){
  if(!jwtSecret)return null;
  const authorization=req.headers.authorization;
  const session=req.headers.cookie?.split(/;\s*/).find(x=>x.startsWith('marketing_session='))?.slice('marketing_session='.length);
  const token=authorization?.startsWith('Bearer ')?authorization.slice(7):session;
  if(!token||token.length>8192)return null;
  const parts=token.split('.');
  if(parts.length!==3)return null;
  try {
    const [head,body,sig]=parts;
    if(jsonDecode(head).alg!=='HS256')return null;
    const expected=createHmac('sha256',jwtSecret).update(head+'.'+body).digest();
    const actual=Buffer.from(sig,'base64url');
    if(actual.length!==expected.length||!timingSafeEqual(expected,actual))return null;
    const claims=jsonDecode(body),now=Math.floor(Date.now()/1000);
    if(claims.iss!==issuer||claims.aud!==audience||!Number.isFinite(claims.exp)||claims.exp<=now||claims.nbf>now||
      typeof claims.sub!=='string'||!Object.hasOwn(roleNames,claims.role))return null;
    return {role:claims.role,stores:Array.isArray(claims.stores)?claims.stores.filter(x=>typeof x==='string'):[]};
  } catch {return null;}
}
function profile(req){
  const user=jwtProfile(req);
  if(user||!operatorHash||req.headers['x-forwarded-proto']!=='https')return user;
  const header=req.headers.authorization;
  if(!header?.startsWith('Basic ')||header.length>1024)return null;
  const [name,password,...extra]=Buffer.from(header.slice(6),'base64').toString('utf8').split(':');
  if(name!=='marketing'||!password||extra.length)return null;
  const digest=createHash('sha256').update(password).digest();
  return timingSafeEqual(digest,Buffer.from(operatorHash,'hex'))?{role:'marketing',stores:[],standalone:true}:null;
}
function unauthorized(req,res){
  return reply(res,401,{error:'Требуется вход в ИИ-маркетолог.'},operatorHash&&req.headers['x-forwarded-proto']==='https'?{'WWW-Authenticate':'Basic realm="PivMaster Marketing", charset="UTF-8"'}:{});
}
const canRead=(user,id)=>user.role==='guest'||user.role==='marketing'||user.role==='leadership'||user.stores.includes(id);
const canWrite=user=>user.role==='partner'||user.role==='marketing';
async function parse(req){
  if(!req.headers['content-type']?.toLowerCase().startsWith('application/json'))throw new Error('Ожидается JSON.');
  let size=0;const chunks=[];
  for await(const part of req){
    size+=part.length;
    if(size>96*1024)throw new Error('Слишком большой запрос.');
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function guestStore(store){
  const enriched=enrichStore(store);
  const view=projectMcpStore(enriched);
  const adultBloggers=(store.bloggers??[]).filter(row=>Number.isFinite(row.adult)&&row.adult>=80);
  // Гость видит витрину и реестр площадок (без ПДн). Раньше groups=[] ломал «Подобрать».
  return {
    id:view.id,name:view.name,city:view.city,asOf:view.asOf,metrics:view.metrics,mcp:view.mcp,analytics:view.analytics,
    demo:Boolean(store.demo||demoEnabled),
    margin:view.margin,conversion:view.conversion,revenuePerBuyer:view.revenuePerBuyer,
    revenueMonth:view.revenueMonth,budgetRate:view.budgetRate,spent:view.spent,
    funnel:view.funnel,ltv:view.ltv,bonuses:view.bonuses,warning:view.warning,bundles:view.bundles,
    kilbil:view.kilbil,
    daily:[],segments:view.segments??[],promos:view.promos??[],campaigns:view.campaigns??[],
    codes:view.codes??[],ideas:view.ideas??[],groups:view.groups??[],bloggers:adultBloggers,
    notifications:[],estimates:view.estimates??{},
  };
}

function storePayload(store){
  const view=projectMcpStore(enrichStore({...store,demo:store.demo||demoEnabled}));
  return {...view,daily:undefined,mcpBinding:undefined,notifications:notices(store.id)};
}

async function serve(req,res){
  const u=new URL(req.url,'http://local');
  if(prefix&&!u.pathname.startsWith(prefix+'/')&&u.pathname!==prefix)return reply(res,404,{error:'Страница недоступна.'});
  const path=u.pathname.slice(prefix.length);
  if(prefix&&path===''){res.writeHead(308,{Location:prefix+'/'});res.end();return;}
  if(path==='/health')return reply(res,200,{status:'ok'});
  if(!path.startsWith('/api/')){
    const name=path==='/'?'index.html':path.slice(1);
    if(!assets.has(name)||!['GET','HEAD'].includes(req.method))return reply(res,404,{error:'Страница недоступна.'});
    const file=await readFile(resolve(root,'public',name));
    res.writeHead(200,{...webHeaders,'Content-Type':contentTypes[extname(name)]});res.end(req.method==='HEAD'?undefined:file);return;
  }
  const user=profile(req)??{role:(demoEnabled||process.env.MARKETING_PUBLIC_STORES==='1')?(demoEnabled?'marketing':'guest'):'none',stores:[]};
  if(user.role==='none')return reply(res,401,{error:'Чтобы открыть доступные тебе магазины, войди на основном сайте.'});
  if(path==='/api/stores'&&req.method==='GET'){
    const stores=allStores().filter(s=>canRead(user,s.id)&&(!s.mcpBinding||demoEnabled||mcpStores.some(m=>m.id===s.id))).map(({id,name})=>({id,name}));
    return reply(res,200,{
      stores,role:roleNames[user.role],demoAvailable:demoEnabled,syncStatus,
      capabilities:{
        uk:['marketing','leadership'].includes(user.role)||demoEnabled,
        cluster:user.role==='cluster'||['marketing','leadership'].includes(user.role)||demoEnabled,
      },
    });
  }
  if(path==='/api/cluster'&&req.method==='GET'){
    if(user.role!=='cluster'&&!['marketing','leadership'].includes(user.role)&&!demoEnabled){
      return reply(res,403,{error:'Сравнение кластера доступно директору кластера и УК.'});
    }
    const visible=allStores().filter(s=>canRead(user,s.id)).map(enrichStore);
    const metricIds=['revenue','new','return30','check','frequency','cardShare'];
    const rows=visible.map(s=>{
      const metrics=Object.fromEntries(metricIds.map(id=>{
        const m=s.metrics?.find(x=>x.id===id);
        return [id,m?{value:m.value,peer:m.peer,unit:m.unit,label:m.label}:null];
      }));
      return {
        id:s.id,name:s.name,city:s.city,
        revenueMonth:s.revenueMonth??null,spent:s.spent??null,
        laggingGoal:identifyGoal(s),
        warningZone:s.analytics?.warning?.zone??s.warning?.zone??null,
        metrics,
        promosActive:(s.promos??[]).filter(p=>['Запущена','Идёт замер'].includes(p.status)).length,
      };
    });
    return reply(res,200,{stores:rows,asOf:iso(),document:'§ 2 / § 4 · Сравнение точек кластера'});
  }
  if(path==='/api/network'&&req.method==='GET'){
    if(!['marketing','leadership'].includes(user.role)&&!demoEnabled)return reply(res,403,{error:'Сетевая аналитика доступна УК.'});
    const visible=allStores().filter(s=>canRead(user,s.id));
    const enriched=visible.map(enrichStore);
    const zoneRank={red:0,yellow:1,green:2};
    const warnings=enriched.map(s=>s.analytics.warning).filter(Boolean).sort((a,b)=>zoneRank[a.zone]-zoneRank[b.zone]);
    const bundleRows=enriched.flatMap(s=>(s.analytics.bundles?.pairs??[]).map(p=>({...p,storeId:s.id,storeName:s.name})));
    const promos=enriched.flatMap(s=>(s.promos??[]).map(p=>({
      storeId:s.id,storeName:s.name,id:p.id,name:p.name,goal:p.goal,status:p.status,
      verdict:p.verdict,net:p.net,start:p.start,end:p.end,mechanic:p.mechanic,
    })));
    const campaigns=enriched.flatMap(s=>(s.campaigns??[]).map(c=>({
      storeId:s.id,storeName:s.name,id:c.id,name:c.name,tag:c.tag,channel:c.channel,start:c.start,
    })));
    return reply(res,200,{
      bonuses:buildNetworkBonuses(enriched),
      warnings,
      bundles:buildBundles(bundleRows,{margin:0.4}),
      promos,
      campaigns,
      stores:enriched.map(s=>({id:s.id,name:s.name,city:s.city})),
      tools:toolCatalog,
      systemPrompt,
    });
  }
  if(path==='/api/tools'&&req.method==='GET'){
    return reply(res,200,{tools:toolCatalog,systemPrompt,document:'Регламент · §11'});
  }
  if(path==='/api/tools'&&req.method==='POST'&&(demoEnabled||['marketing','leadership','partner','cluster'].includes(user.role))){
    let data; try{data=await parse(req);}catch{return reply(res,400,{error:'Проверьте формат запроса.'});}
    const store=readStore(data?.storeId);
    if(!store||!canRead(user,store.id))return reply(res,404,{error:'Точка недоступна.'});
    const writeTools=new Set(['create_promo','update_promo_status','evaluate_promo','create_promo_code']);
    if(writeTools.has(data.tool)&&!(canWrite(user)||demoEnabled))return reply(res,403,{error:'Эта роль только читает инструменты.'});
    try{
      const result=runTool(data.tool,enrichStore(store),data.args??{},{pushReports:await readPushReports(store.id)});
      if(result?.store&&writeTools.has(data.tool)){
        const saved=saveStore(result.store);
        return reply(res,200,{result:{...result,store:undefined},note:result.note,store:storePayload(saved)});
      }
      return reply(res,200,{result});
    }catch(e){return reply(res,400,{error:e.message});}
  }
  if(path==='/api/integrations'&&req.method==='GET'){
    return reply(res,200,{
      kilbil:kilbilConfigured(),
      vkSearch:vkSearchEnabled(),
      pvbd:mcpEnabled,
      deepseek:Boolean(process.env.DEEPSEEK_API_KEY),
    });
  }
  const match=path.match(/^\/api\/stores\/([\w-]{1,64})(?:\/(chat|change|search-platforms|sync-kilbil))?$/);
  if(!match||!canRead(user,match[1]))return reply(res,404,{error:'Точка недоступна.'});
  const [,id,action]=match,store=readStore(id);
  if(!store||(store.mcpBinding&&!demoEnabled&&!mcpStores.some(m=>m.id===store.id)))return reply(res,404,{error:'Точка недоступна.'});
  if(!action&&req.method==='GET'){
    const pushReports=(await readPushReports(id)).map(row=>({...row,reaction:row.reaction??summarizePushReaction(row)}));
    return reply(res,200,{
      store:user.role==='guest'?guestStore(store):storePayload(store),
      write:canWrite(user)||demoEnabled,
      pushReports,
      integrations:{kilbil:kilbilConfigured(),vkSearch:vkSearchEnabled(),pvbd:mcpEnabled},
    });
  }
  if(req.method!=='POST')return reply(res,405,{error:'Метод недоступен.'});
  if(req.headers['sec-fetch-site']==='cross-site')return reply(res,403,{error:'Откройте запрос из кабинета.'});
  if(action==='change'&&!(canWrite(user)||demoEnabled))return reply(res,403,{error:'Эта роль просматривает данные.'});
  let data;
  try {data=await parse(req);}catch{return reply(res,400,{error:'Проверьте формат запроса.'});}
  if(!data||typeof data!=='object'||Array.isArray(data))return reply(res,400,{error:'Проверьте формат запроса.'});
  if(action==='sync-kilbil'){
    if(!kilbilConfigured())return reply(res,400,{error:'Задайте KILBIL_API_KEY в marketing.env и перезапустите сервис.'});
    try{
      const result=await syncKilbilIntoStores({storeIds:[id]});
      const fresh=readStore(id);
      return reply(res,200,{
        note:'KilBil синхронизирован: программы и оценка методик по витрине.',
        result,
        store:user.role==='guest'?guestStore(fresh):storePayload(fresh),
      });
    }catch(e){return reply(res,400,{error:e.message});}
  }
  if(action==='search-platforms'){
    if(!vkSearchEnabled()){
      return reply(res,400,{error:'Для автопоиска задайте VK_ACCESS_TOKEN в marketing.env и перезапустите сервис. Токен: VK → приложение → access_token с доступом к groups.'});
    }
    const groupBudget=Number(data.groupBudget??data.group??3000);
    const bloggerBudget=Number(data.bloggerBudget??data.blogger??10000);
    const platform=typeof data.platform==='string'?data.platform:'Все площадки';
    if(!Number.isFinite(groupBudget)||groupBudget<0||!Number.isFinite(bloggerBudget)||bloggerBudget<0){
      return reply(res,400,{error:'Проверьте бюджеты подбора.'});
    }
    try{
      const found=await searchPlatforms({city:store.city,groupBudget,bloggerBudget,platform});
      const merged=saveStore({
        ...store,
        groups:mergePlatformRows(store.groups,found.groups),
        bloggers:mergePlatformRows(store.bloggers,found.bloggers),
      });
      return reply(res,200,{
        note:`Найдено групп: ${found.groups.length}, блогеров: ${found.bloggers.length} · ${found.city}`,
        found,
        store:user.role==='guest'?guestStore(merged):storePayload(merged),
      });
    }catch(e){return reply(res,400,{error:e.message});}
  }
  if(action==='chat'){
    const question=typeof data.question==='string'?data.question.trim():'';
    if(!question||question.length>1200)return reply(res,400,{error:'Введите вопрос до 1200 символов.'});
    const view=user.role==='guest'?guestStore(store):projectMcpStore(enrichStore(store));
    const pushReports=await readPushReports(store.id);
    let intent=null;
    try{intent=await routeQuestion(question);}catch{/* classify locally inside groundedReply */}
    const grounded=groundedReply(view,question,{pushReports,intent});
    if(demoEnabled||!process.env.DEEPSEEK_API_KEY)return reply(res,200,{reply:grounded});
    try{
      const polished=await analyzeStore(question,view,grounded);
      return reply(res,200,{reply:{...polished,toolsUsed:grounded.toolsUsed,grounded:true}});
    }catch{
      return reply(res,200,{reply:grounded});
    }
  }
  if(action==='change'){
    if(typeof data.action!=='string'||!data.input||typeof data.input!=='object')return reply(res,400,{error:'Проверьте параметры действия.'});
    try {
      const result=updateStore(id,data.action,data.input);
      return reply(res,200,{...result,store:storePayload(result.store)});
    }catch(e){return reply(res,400,{error:e.message});}
  }
  reply(res,404,{error:'Действие недоступно.'});
}
const server=http.createServer((req,res)=>serve(req,res).catch(()=>{
  if(!res.headersSent)reply(res,500,{error:'Внутренняя ошибка модуля.'});
  else res.end();
}));
server.requestTimeout=60000;
server.listen(port,host,()=>console.log('ПивМастер · http://'+host+':'+server.address().port+prefix+'/'));

let lastRun='', running=false, nextMcpAttempt=0, lastKilbilSync=0;
if(kilbilConfigured()){
  syncKilbilIntoStores().then(r=>console.log('KilBil sync · programs '+r.catalog.programs+' · stores '+r.stores.length))
    .catch(e=>console.error('KilBil sync · '+e.message));
}
const tz=process.env.MARKETING_TZ??'Asia/Yekaterinburg';
const localTime=new Intl.DateTimeFormat('sv-SE',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
async function schedule() {
  const local=localTime.format(new Date());
  const today=local.match(/^\d{4}-\d{2}-\d{2}/)?.[0]??iso();
  const hour=Number(local.slice(-2));
  if(running)return;
  running=true;
  try{
    if(mcpEnabled&&Date.now()>=nextMcpAttempt){
      try{
        if(Date.now()-catalogAt>3600000){
          const remote=await discoverStores();
          const bindings=new Map([...mcpStores,...allStores().filter(s=>s.mcpBinding).map(s=>({...s.mcpBinding,id:s.id}))].map(s=>[s.store_id,s.id]));
          mcpStores=remote.map(s=>({...s,id:bindings.get(s.store_id)??s.id}));
          registerMcpStores(mcpStores,latestClosedDay());
          catalogAt=Date.now();
          syncStatus=mcpStores.length?'Идёт загрузка отчётов MCP.':'MCP вернул пустой список торговых точек.';
        }
        const reports=await syncPVBD({stores:mcpStores,maxCalls:mcpMaxCalls});
        for(const report of reports.filter(r=>r.error))console.error('PVBD MCP · '+report.id+' · '+report.error);
        if(reports.some(r=>/quota|rate_limit|429/i.test(r.error??'')))nextMcpAttempt=Date.now()+60*60*1000;
      }catch(e){
        nextMcpAttempt=Date.now()+60*60*1000;
        syncStatus=e.message; console.error('PVBD MCP · '+e.message);
      }
    }
    if(kilbilConfigured()&&Date.now()-lastKilbilSync>6*60*60*1000){
      try{
        const result=await syncKilbilIntoStores();
        lastKilbilSync=Date.now();
        console.log('KilBil sync · programs '+result.catalog.programs);
      }catch(e){console.error('KilBil sync · '+e.message);}
    }
    if(lastRun===today||hour<3)return;
    if(feedUrl){
      const url=new URL(feedUrl);
      if(url.protocol!=='https:')throw new Error('Витрина должна быть доступна по HTTPS.');
      const headers=process.env.MARKETING_FEED_TOKEN?{Authorization:'Bearer '+process.env.MARKETING_FEED_TOKEN}:{};
      const response=await fetch(url,{headers,signal:AbortSignal.timeout(20000),redirect:'error'});
      if(!response.ok)throw new Error('HTTP '+response.status);
      const reader=response.body.getReader();
      const chunks=[];let size=0;
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        size+=value.byteLength;
        if(size>20*1024*1024){await reader.cancel();throw new Error('Витрина превышает 20 МБ.');}
        chunks.push(value);
      }
      importFeed(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    }
    runSchedule(today);lastRun=today;
  }catch(e){console.error('Не удалось обновить витрину или замеры:',e.message);}
  finally{running=false;}
}
void schedule();
setInterval(schedule,15*60*1000).unref();
