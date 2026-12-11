import {addDays,iso} from './public/core.js';
import {allStores,readStore,saveMcpSnapshot,readMcpWork,writeMcpWork} from './storage.mjs';
import {buildSnapshot,configuredWindow,connectPVBD,parseStores,unwrapReport} from './pvbd.mjs';

export function storeDate(now=new Date()){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:process.env.MARKETING_TZ??'Asia/Yekaterinburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export const latestClosedDay=()=>addDays(storeDate()||iso(),-1);

export async function syncPVBD({
  stores=parseStores(process.env.PVBD_MCP_STORES), end=latestClosedDay(), connect=connectPVBD, maxCalls=8, force=false,
}={}){
  const period=configuredWindow(end);
  if(!stores.length)return [];
  const at=Date.now();
  const work=stores.map(store=>{
    const existing=readMcpWork(store.id,end);
    return {store,existing};
  }).filter(({existing,store})=>{
    if(readStore(store.id)?.mcp?.end>end)return false;
    return force||!existing||['waiting','error'].includes(existing.state)&&existing.nextAt<=at;
  }).sort((a,b)=>Number(b.existing?.state==='waiting')-Number(a.existing?.state==='waiting')).slice(0,maxCalls);
  if(!work.length)return [];
  const client=await connect();
  const results=[];
  try{
    for(const {store,existing} of work){
      const params={store_id:store.store_id,start:period.start,end:period.end};
      const currentJob=existing?.jobId;
      try{
        const response=currentJob?await client.tool('report_status',{job_id:currentJob}):await client.tool('ipr_report',params);
        const ready=unwrapReport(response);
        if(ready){
          const snapshot=buildSnapshot(store,period,ready);
          saveMcpSnapshot(store,snapshot);
          writeMcpWork(store.id,end,{state:'ready'});
          results.push({id:store.id,state:'ready',metrics:snapshot.metrics.length,salesDays:snapshot.salesDays,kilbilDays:snapshot.kilbilDays,expected:snapshot.expected});
          continue;
        }
        const state=response.status??response.job?.status;
        const jobId=response.job_id??response.job?.job_id??response.job?.id??currentJob;
        if(!['queued','pending','running','working','processing','accepted'].includes(state)||typeof jobId!=='string'||
          !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(jobId)){
          if(currentJob&&['failed','expired','cancelled','canceled','error'].includes(state)){
            writeMcpWork(store.id,end,{state:'failed'});
            results.push({id:store.id,state:'failed',error:'Отчёт завершился ошибкой. Для повтора запустите ручную синхронизацию с --force.'});
            continue;
          }
          throw new Error('PVBD MCP вернул неподдерживаемый статус отчёта.');
        }
        writeMcpWork(store.id,end,{state:'waiting',jobId,nextAt:Date.now()+15*60*1000});
        results.push({id:store.id,state:'waiting'});
      }catch(e){
        writeMcpWork(store.id,end,{state:'error',jobId:currentJob,nextAt:Date.now()+60*60*1000});
        results.push({id:store.id,state:'error',error:e.message});
        if(/quota|rate_limit|429/i.test(e.message))break;
      }
    }
  }finally{await client.close();}
  return results;
}

export function projectMcpStore(store){
  const {mcp}=store;
  if(!mcp)return store;
  if(mcp.end<store.asOf)return {...store,mcp:undefined};
  const seen=new Set(mcp.metrics.map(m=>m.id));
  const metrics=[...store.metrics.filter(m=>!seen.has(m.id)),...mcp.metrics];
  return {...store,metrics,asOf:mcp.end};
}

export function listMcpCoverage(stores=allStores()){
  return stores.filter(x=>x.mcp).map(({id,mcp})=>({id,start:mcp.start,end:mcp.end,salesDays:mcp.salesDays,kilbilDays:mcp.kilbilDays,expected:mcp.expected}));
}
