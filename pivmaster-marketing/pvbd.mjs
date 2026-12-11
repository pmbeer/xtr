import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {addDays} from './public/core.js';

export const endpoint='https://pvbd.ru/mcp/';
export const mcpMetricIds=['revenue','profit','checks','check','cardShare','bonusUsed','discountPct'];
const definitions=[
  ['revenue','В','Выручка 1С','₽','revenue','sales'],
  ['profit','В','Валовая прибыль 1С','₽','gross_profit','sales'],
  ['checks','В','Чеков KilBil','', 'checks','kilbil'],
  ['check','В','Средний чек KilBil','₽','avg_check','kilbil'],
  ['cardShare','А','Доля чеков с лояльностью','%','bonus_share','kilbil'],
  ['bonusUsed','Б','Списано бонусов','₽','bonus_used','kilbil'],
  ['discountPct','Б','Списанные бонусы / выручка 1С','%','discount_pct','both'],
];
const dayValid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&addDays(s,0)===s;
const numeric=v=>typeof v==='number'&&Number.isFinite(v)?v:null;

export function parseStores(raw) {
  const values=JSON.parse(raw||'[]');
  if(!Array.isArray(values)||values.length>100)throw new Error('PVBD_MCP_STORES должен содержать массив до 100 точек.');
  if(new Set(values.map(s=>s?.id)).size!==values.length||new Set(values.map(s=>s?.store_id)).size!==values.length)throw new Error('В настройке MCP повторяются точки.');
  for(const s of values){
    if(!/^[-a-zA-Z0-9_]{1,64}$/.test(s?.id??'')||!Number.isSafeInteger(s.store_id)||s.store_id<1||
      typeof s.name!=='string'||!s.name.trim()||typeof s.city!=='string'||!s.city.trim()||
      typeof s.source_code!=='string'||!/^[-a-zA-Z0-9_]{1,80}$/.test(s.source_code))throw new Error('Для точки MCP нужны id, store_id, source_code, name и city.');
  }
  return values;
}

export async function connectPVBD(key=process.env.PVBD_MCP_TOKEN, fetcher=fetch) {
  if(!key)throw new Error('Укажите PVBD_MCP_TOKEN.');
  const client=new Client({name:'pivmaster-marketing',version:'1.1.0'});
  const transport=new StreamableHTTPClientTransport(new URL(endpoint),{
    requestInit:{headers:{Authorization:'Bearer '+key}},
    fetch:(input,options)=>fetcher(input,{...options,redirect:'error'}),
  });
  const close=()=>client.close();
  try{await client.connect(transport,{timeout:15000});}catch{await close();throw new Error('Не удалось подключиться к PVBD MCP. Проверьте сеть и доступ токена.');}
  async function tool(name,args){
    let result;
    try{result=await client.callTool({name,arguments:args},undefined,{timeout:25000});}
    catch{throw new Error('PVBD MCP не ответил на '+name+'.');}
    let value=result.structuredContent;
    if(!value)try{value=JSON.parse(result.content?.find(x=>x.type==='text')?.text??'');}catch{}
    if(result.isError||!value||value.code){
      const code=typeof value?.code==='string'&&/^[a-z0-9_]{1,64}$/.test(value.code)?' · '+value.code:'';
      throw new Error('PVBD MCP отклонил '+name+code+'.');
    }
    return value;
  }
  return {tool,close};
}

export const configuredWindow = end => {
  if(!dayValid(end))throw new Error('Ожидается дата окончания в формате YYYY-MM-DD.');
  return {start:addDays(end,-27),end};
};

export function buildSnapshot(store,period,report){
  const {start,end}=period;
  if(report.report!=='ipr'||report.store_id!==store.store_id||report.source_code!==store.source_code||
    report.period?.start!==start||report.period?.end!==end||!report.kpis)
    throw new Error('Отчёт MCP не соответствует точке или запрошенному периоду.');
  const expected=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
  const sales=report.coverage?.sales??{}, kilbil=report.coverage?.kilbil??{};
  const kbDays=[...new Set((kilbil.saved_days??[]).filter(day=>dayValid(day)&&day>=start&&day<=end))].sort();
  const ranges=(sales.confirmed_sales_ranges??[]).filter(r=>Array.isArray(r)&&dayValid(r[0])&&dayValid(r[1]));
  const salesDays=Array.from({length:expected},(_,i)=>addDays(start,i)).filter(day=>ranges.some(([a,b])=>day>=a&&day<=b));
  const salesComplete=salesDays.length===expected&&sales.status==='complete'&&(sales.missing_ranges?.length??0)===0;
  const kilbilComplete=kbDays.length===expected&&kilbil.status==='complete';
  const dateTime=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T[\d:.+-]+Z?$/.test(x)?x:null;
  const snapshot={start,end,salesDays:salesDays.length,kilbilDays:kbDays.length,expected,
    salesComplete,kilbilComplete,salesPublished:dateTime(sales.sales_published_at),kilbilPublished:dateTime(kilbil.updated_at),
    newestSalesDay:salesDays.at(-1)??null,newestKilbilDay:kbDays.at(-1)??null,metrics:[]};
  for(const [id,goal,label,unit,key,origin] of definitions){
    const metric=report.kpis[key];
    const value=numeric(metric?.value);
    const complete=metric?.status==='complete'&&(origin==='sales'?salesComplete:origin==='kilbil'?kilbilComplete:salesComplete&&kilbilComplete);
    const present=origin==='sales'?salesDays.length:origin==='kilbil'?kbDays.length:Math.min(salesDays.length,kbDays.length);
    if(value==null||present===0||!['complete','partial'].includes(metric?.status))continue;
    snapshot.metrics.push({id,goal,label,unit,value,peer:null,previous:null,year:null,source:'PVBD MCP',
      from:start,to:end,coverage:complete?'complete':'partial',coverageDays:present,expectedDays:expected});
  }
  return snapshot;
}

export function unwrapReport(response) {
  for(const item of [response,response?.result,response?.page,response?.first_page,response?.result?.first_page,response?.result?.page,response?.data]){
    if(item?.report==='ipr'&&item.kpis)return item;
  }
  return null;
}

export async function discoverStores(connect=connectPVBD){
  const client=await connect();
  const stores=new Map(), cursors=new Set();
  try{
    let cursor;
    do{
      const page=await client.tool('list_stores',{page_size:200,...(cursor?{cursor}:{})});
      if(!Array.isArray(page.rows))throw new Error('В ответе list_stores отсутствует список точек.');
      for(const row of page.rows.filter(row=>row.enabled!==false)){
        const store={id:'pvbd-'+row.id,store_id:row.id,name:row.name,city:row.city||'Город не указан',source_code:row.source_code};
        parseStores(JSON.stringify([store]));
        stores.set(store.store_id,store);
      }
      cursor=page.next_cursor;
      if(cursor&&cursors.has(cursor))throw new Error('MCP вернул повтор страницы.');
      cursors.add(cursor);
    }while(cursor);
    return [...stores.values()];
  }finally{await client.close();}
}
