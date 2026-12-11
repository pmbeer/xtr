import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {changeStore,addDays,monthlyReport} from './public/core.js';

const path=process.env.MARKETING_DB||'./var/marketing.sqlite';
if(path!==':memory:') mkdirSync(dirname(path),{recursive:true,mode:0o700});
export const db=new DatabaseSync(path);
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS stores (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS notices (store_id TEXT, id TEXT, due TEXT, text TEXT, PRIMARY KEY(store_id,id));
`);
const get=db.prepare('SELECT payload FROM stores WHERE id=?');
const all=db.prepare('SELECT payload FROM stores ORDER BY id');
const upsert=db.prepare('INSERT INTO stores VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload');
const putNotice=db.prepare('INSERT OR IGNORE INTO notices VALUES(?,?,?,?)');
const listNotices=db.prepare('SELECT due,text FROM notices WHERE store_id=? ORDER BY due DESC LIMIT 50');
export const readStore=id=>JSON.parse(get.get(id)?.payload??'null');
export const allStores=()=>all.all().map(x=>JSON.parse(x.payload));
const writeStore=store=>upsert.run(store.id,JSON.stringify(store));
export const saveStore=store=>{
  if(!store?.id)throw new Error('Нужен id точки.');
  writeStore(store);
  return readStore(store.id);
};
export const notices=id=>listNotices.all(id);

function transaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {const result=fn();db.exec('COMMIT');return result;}
  catch(e){db.exec('ROLLBACK');throw e;}
}
export function updateStore(id, action, input) {
  return transaction(()=>{
    const current=readStore(id);
    if(!current)throw new Error('Точка недоступна.');
    const date=current.asOf;
    const result=changeStore({...current,asOf:current.mcp?.end>date?current.mcp.end:date},action,input);
    result.store.asOf=date;
    writeStore(result.store);
    return result;
  });
}
const dayOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&addDays(x,0)===x;
const metricIds=new Set(['revenue','profit','checks','check','items','snacks','cardShare','new','return30','frequency','retention','atRisk','lost','rating','reviews','liters']);
function text(x,max=220){return typeof x==='string'&&x.trim()?x.trim().slice(0,max):null;}
function number(x,min=0,max=1e12){return typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:null;}
function list(x,max=2000){return Array.isArray(x)?x.slice(0,max):[];}
const fields={
  metrics:['id','goal','label','value','peer','previous','year','unit'],
  segments:['name','count','share'],
  daily:['day','revenue','profit','checks','items','draftChecks','snackChecks','cardChecks','liters','excluded'],
  groups:['name','platform','city','subs','views','local','adult','price','engagement','fraud','days','past'],
  bloggers:['name','platform','city','subs','views','local','adult','price','engagement','fraud','days','past'],
  ideas:['name','format','seconds','steps','videos','views','buyers','romi'],
};
const allowedStringFields=new Set(['id','goal','label','unit','name','day','platform','city','format']);
const signedKeys=new Set(['past','romi','profit','value','peer','previous','year']);
function project(obj,keys){
  return Object.fromEntries(keys.map(k=>{
    const v=obj?.[k];
    return [k,k==='steps'?list(v,12).map(s=>text(s,300)).filter(Boolean):
      ['fraud','excluded'].includes(k)?(typeof v==='boolean'?v:null):
      allowedStringFields.has(k)?text(v):number(v,signedKeys.has(k)?-1e12:0,['local','adult','share'].includes(k)?100:1e12)];
  }));
}
function deriveMetrics(daily,asOf,existing) {
  const aggregate=(from,to)=>{
    const rows=daily.filter(x=>x.day>=from&&x.day<=to&&x.excluded!==true);
    if(!rows.length)return {};
    const sum=k=>rows.every(x=>Number.isFinite(x[k]))?rows.reduce((s,x)=>s+x[k],0):null;
    const div=(a,b,m=1)=>Number.isFinite(a)&&b>0?a/b*m:null;
    const checks=sum('checks'), revenue=sum('revenue');
    return {revenue,profit:sum('profit'),checks,check:div(revenue,checks),items:div(sum('items'),checks),
      snacks:div(sum('snackChecks'),sum('draftChecks'),100),cardShare:div(sum('cardChecks'),checks,100),liters:div(sum('liters'),checks)};
  };
  const labels={revenue:['В','Выручка','₽'],profit:['В','Валовая прибыль','₽'],checks:['В','Количество чеков',''],check:['В','Средний чек','₽'],items:['В','Строк в чеке',''],snacks:['В','Чеков с закуской','%'],cardShare:['А','Доля чеков по карте','%'],liters:['В','Литров на чек','л']};
  const from=addDays(asOf,-55), now=aggregate(from,asOf), prev=aggregate(addDays(from,-28),addDays(asOf,-28)), year=aggregate(addDays(from,-364),addDays(asOf,-364));
  const result=[...existing];
  for(const [id,value] of Object.entries(now)){
    if(value==null)continue;
    const target=result.find(m=>m.id===id);
    if(target)continue;
    const [goal,label,unit]=labels[id];
    result.push({id,goal,label,unit,value,peer:null,previous:prev[id]??null,year:year[id]??null});
  }
  return result;
}
function makeStore(x,previous){
  const id=text(x?.id,64),name=text(x?.name),city=text(x?.city),asOf=x?.asOf;
  if(!id||!/^[-a-zA-Z0-9_]+$/.test(id)||!name||!city||!dayOK(asOf))throw new Error('Для витрины требуются id, name, city и корректная дата asOf.');
  if(previous&&asOf<previous.asOf)throw new Error('Витрина старше уже загруженной версии: '+id);
  const stores={id,name,city,asOf,demo:process.env.MARKETING_DEMO==='1'||previous?.demo===true};
  for(const [key,keys] of Object.entries(fields)){
    stores[key]=Array.isArray(x[key])?list(x[key]).map(row=>project(row,keys)):(previous?.[key]??[]);
  }
  const metrics=[...new Map(stores.metrics.filter(m=>metricIds.has(m.id)&&['А','Б','В'].includes(m.goal)&&m.label&&Number.isFinite(m.value)).map(m=>[m.id,m])).values()].map(m=>({...m,unit:m.unit??''}));
  stores.daily=[...new Map(stores.daily.filter(row=>dayOK(row.day)&&row.day<=asOf).map(row=>[row.day,row])).values()].sort((a,b)=>a.day.localeCompare(b.day));
  stores.metrics=deriveMetrics(stores.daily,asOf,metrics);
  stores.segments=stores.segments.filter(s=>s.name&&s.count!=null);
  for(const k of ['ideas','groups','bloggers'])stores[k]=stores[k].filter(row=>row.name);
  for(const [key,max] of Object.entries({revenueMonth:1e12,spent:1e12,budgetRate:1,margin:1,conversion:1,revenuePerBuyer:1e12})){
    stores[key]=x[key]===undefined?(previous?.[key]??null):number(x[key],0,max);
  }
  stores.estimates=x.estimates===undefined?previous?.estimates??{}:Object.fromEntries(Object.entries(x.estimates??{}).filter(([k])=>/^[АБВ][1-9]$/.test(k)).map(([k,v])=>[k,{cost:number(v?.cost),revenue:number(v?.revenue),audience:text(v?.audience,350),steps:list(v?.steps,15).map(s=>text(s,300)).filter(Boolean)}]));
  for (const key of ['funnel', 'ltv', 'bonuses', 'warning']) {
    if (x[key] === undefined) stores[key] = previous?.[key] ?? null;
    else if (x[key] && typeof x[key] === 'object' && !Array.isArray(x[key])) stores[key] = x[key];
    else stores[key] = null;
  }
  stores.bundles = Array.isArray(x.bundles) ? list(x.bundles, 200) : (previous?.bundles ?? []);
  stores.bonusAnomalies = Array.isArray(x.bonusAnomalies) ? list(x.bonusAnomalies, 100) : (previous?.bonusAnomalies ?? []);
  stores.mcp=previous?.mcp;
  stores.mcpBinding=previous?.mcpBinding;
  stores.promos=previous?.promos??[];
  stores.campaigns=previous?.campaigns??[];
  stores.codes=previous?.codes??[];
  const observations=new Map(list(x.attribution).filter(r=>typeof r?.tag==='string').map(r=>[r.tag.trim().normalize('NFKC').toUpperCase(),r]));
  stores.campaigns=stores.campaigns.map(c=>{
    const row=observations.get(c.tag);
    if(!row)return c;
    const updated={...c};
    for(const k of ['reach','buyers','returns','activations','rev0','rev7','rev14','rev30','ctrl0','ctrl7','ctrl14','ctrl30','treatmentSize','controlSize']){
      if(Object.hasOwn(row,k))updated[k]=number(row[k]);
    }
    if(updated.buyers!=null&&updated.returns!=null&&updated.returns>updated.buyers)throw new Error('Некорректная атрибуция кампании '+c.tag);
    return updated;
  });
  const measurements=list(x.measurements,1000);
  let result=stores;
  for(const m of measurements){
    const p=result.promos.find(p=>p.id===m.id);
    if(p&&['Запущена','Идёт замер','Завершена'].includes(p.status)){
      result=changeStore(result,'measure',m).store;
      if(p.final&&p.final<=asOf&&m.days>=28&&p.status!=='Завершена'){
        result=changeStore(result,'promo-status',{id:p.id,status:'Завершена'}).store;
        const finished=result.promos.find(record=>record.id===m.id);
        putNotice.run(id,'promo:'+p.id+':result',p.final,finished.name+' · '+finished.verdict+' · '+finished.effectText);
      }
    }
  }
  return result;
}
export function importFeed(payload){
  if(!Array.isArray(payload?.stores)||!payload.stores.length)throw new Error('Ожидается объект со списком stores.');
  return transaction(()=>payload.stores.map(x=>{
    const s=makeStore(x,readStore(x?.id??''));
    writeStore(s);return s.id;
  }));
}
/** Медиана peer-метрик по похожим точкам (город / размер выручки). */
export function applyPeerMedians(stores=allStores(),{inTransaction=false}={}) {
  const peerCache=new Map();
  const run=()=>{
    let changed=0;
    for(const store of stores){
      const peers=stores.filter(s=>s.id!==store.id&&(
        s.city===store.city||
        (Number.isFinite(s.revenueMonth)&&Number.isFinite(store.revenueMonth)&&
          Math.abs(s.revenueMonth-store.revenueMonth)/Math.max(store.revenueMonth,1)<0.45)
      ));
      const pool=peers.length>=2?peers:stores.filter(s=>s.id!==store.id);
      if(!pool.length)continue;
      let dirty=false;
      const metrics=(store.metrics??[]).map(m=>{
        if(Number.isFinite(m.peer))return m;
        const key=pool.map(s=>s.id).sort().join('|')+':'+m.id;
        let peer=peerCache.get(key);
        if(peer===undefined){
          const values=pool.map(s=>s.metrics?.find(x=>x.id===m.id)?.value).filter(Number.isFinite).sort((a,b)=>a-b);
          peer=values.length?(values.length%2?values[Math.floor(values.length/2)]:(values[Math.floor(values.length/2)-1]+values[Math.floor(values.length/2)])/2):null;
          peerCache.set(key,peer);
        }
        if(peer==null)return m;
        dirty=true;
        return {...m,peer};
      });
      if(dirty){
        writeStore({...store,metrics});
        changed+=1;
      }
    }
    return changed;
  };
  return inTransaction?run():transaction(run);
}

function metricValue(store,id){
  return store.metrics?.find(m=>m.id===id)?.value;
}

/** Автозамер §7: если есть база «до» и peer-контроль — выставляет evaluate_promo. */
function autoMeasurePromo(store,promo,today){
  if(promo.measured)return null;
  if(!['Запущена','Идёт замер'].includes(promo.status))return null;
  const due=[...(promo.measurements??[]),promo.final].filter(x=>x&&x<=today);
  if(!due.length)return null;
  const baseline=promo.baseline;
  const before=baseline?.totals?.checks??metricValue(store,promo.goal==='В'?'check':promo.goal==='А'?'new':'frequency');
  if(!Number.isFinite(before))return null;
  const peers=allStores().filter(s=>s.id!==store.id&&!s.promos?.some(p=>p.mechanic===promo.mechanic&&['Запущена','Идёт замер'].includes(p.status)));
  const peerMetric=id=>{
    const values=peers.map(s=>metricValue(s,id)).filter(Number.isFinite);
    if(!values.length)return null;
    return values.reduce((a,b)=>a+b,0)/values.length;
  };
  const afterId=promo.goal==='В'?'check':promo.goal==='А'?'new':'frequency';
  const after=metricValue(store,afterId);
  const controlBefore=peerMetric(afterId)??before;
  const controlAfter=peerMetric(afterId)??after;
  if(!Number.isFinite(after)||!Number.isFinite(controlAfter))return null;
  const days=Math.max(7,Math.round((Date.parse(today)-Date.parse(promo.start))/86400000)+1);
  const label=store.metrics?.find(m=>m.id===afterId)?.label??afterId;
  return {
    id:promo.id,
    label,
    control:'Похожие точки без этой механики',
    before,after,controlBefore,controlAfter,
    participants:Math.round(Math.abs(after)*10)||100,
    profitChange:Number.isFinite(promo.cost)?Math.round((after-before)*((store.revenuePerBuyer??700)*(store.margin??0.38))-promo.cost):0,
    romi:null,
    threshold:3,
    days:Math.min(days,90),
  };
}

export function runSchedule(today) {
  return transaction(()=>{
    const results={notices:0,autoMeasures:0};
    for(const s of allStores()){
      let store=s;
      for(const p of (store.promos??[]).filter(p=>['Запущена','Идёт замер'].includes(p.status))){
        for(const due of [...(p.measurements??[]),p.final].filter(x=>x&&x<=today)){
          putNotice.run(store.id,p.id+':'+due,due,'Наступил срок замера: '+p.name);
          results.notices+=1;
        }
        const measurement=autoMeasurePromo(store,p,today);
        if(measurement){
          try{
            const updated=changeStore(store,'measure',measurement);
            store=updated.store;
            writeStore(store);
            putNotice.run(store.id,p.id+':auto:'+today,today,
              `Автозамер «${p.name}»: ${updated.store.promos.find(x=>x.id===p.id)?.verdict??'—'} · ${updated.store.promos.find(x=>x.id===p.id)?.effectText??''}`);
            results.autoMeasures+=1;
            results.notices+=1;
          }catch{/* недостаточно данных — оставляем ручной замер */}
        }
      }
      const warning=store.warning??store.analytics?.warning;
      if(warning&&(warning.zone==='red'||warning.zone==='yellow'||(warning.revenueChange??0)<=-8)){
        putNotice.run(store.id,'warn:'+today,today,
          `Раннее предупреждение: ${warning.zone??'сигнал'} · отклонение выручки ${warning.revenueChange??'—'}%`);
        results.notices+=1;
      }
      const previousMonth=addDays(today.slice(0,7)+'-01',-1).slice(0,7);
      const report=monthlyReport(store,previousMonth);
      if(report.promos||report.campaigns){
        putNotice.run(store.id,'month:'+previousMonth,today.slice(0,7)+'-01',
          'Отчёт за '+previousMonth+': акций '+report.promos+', кампаний '+report.campaigns+', полный замер '+report.verified+
          (report.successful?.length?'; масштабировать: '+report.successful.join(', '):''));
        results.notices+=1;
      }
    }
    try{applyPeerMedians(allStores(),{inTransaction:true});}catch{/* peers best-effort */}
    return results;
  });
}

db.exec('CREATE TABLE IF NOT EXISTS mcp_work (store_id TEXT, end_date TEXT, work TEXT NOT NULL, PRIMARY KEY(store_id,end_date))');
const mcpWorkGet=db.prepare('SELECT work FROM mcp_work WHERE store_id=? AND end_date=?');
const mcpWorkPut=db.prepare('INSERT INTO mcp_work VALUES(?,?,?) ON CONFLICT(store_id,end_date) DO UPDATE SET work=excluded.work');
export function readMcpWork(id,end){return JSON.parse(mcpWorkGet.get(id,end)?.work??'null');}
export function writeMcpWork(id,end,work){mcpWorkPut.run(id,end,JSON.stringify(work));}
export function saveMcpSnapshot(meta,snapshot){
  transaction(()=>{
    const current=readStore(meta.id);
    if(current?.mcp?.end>snapshot.end)return;
    const store=current??makeStore({id:meta.id,name:meta.name,city:meta.city,asOf:snapshot.end});
    if(current?.mcpBinding&&(current.mcpBinding.store_id!==meta.store_id||current.mcpBinding.source_code!==meta.source_code))
      throw new Error('Идентификатор кабинета уже связан с другой точкой MCP.');
    writeStore({...store,mcp:snapshot,mcpBinding:{store_id:meta.store_id,source_code:meta.source_code}});
  });
}

export function registerMcpStores(stores,date){
  transaction(()=>{
    for(const meta of stores){
      const current=readStore(meta.id);
      if(current?.mcpBinding?.store_id!==undefined&&current.mcpBinding.store_id!==meta.store_id)throw new Error('Конфликт идентификаторов MCP.');
      const store=current??makeStore({...meta,asOf:date});
      writeStore({...store,name:meta.name,city:meta.city,mcpBinding:{store_id:meta.store_id,source_code:meta.source_code}});
    }
  });
}
