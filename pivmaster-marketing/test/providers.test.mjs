import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeQuestion} from '../deepseek.mjs';
import {buildSnapshot,configuredWindow,connectPVBD,parseStores} from '../pvbd.mjs';

const meta={id:'pilot',store_id:123,source_code:'fake_source',name:'Тестовая точка',city:'Город'};
const period={start:'2026-11-28',end:'2026-11-30'};
const sample=()=>({
  report:'ipr',store_id:123,source_code:'fake_source',status:'ready',period,
  coverage:{sales:{status:'complete',confirmed_sales_ranges:[[period.start,period.end]]},
    kilbil:{status:'complete',saved_days:['2026-11-28','2026-11-29','2026-11-29'],expected_days:3}},
  kpis:{revenue:{status:'complete',value:100000},gross_profit:{status:'complete',value:40000},checks:{status:'complete',value:130},
    avg_check:{status:'complete',value:600},bonus_share:{status:'complete',value:72},bonus_used:{status:'complete',value:2100},
    discount_pct:{status:'unavailable',value:2.1}},
});
test('DeepSeek получает запрос классификации, JSON и выбранную модель',async ()=>{
  const result=await routeQuestion('Другое предложение',{apiKey:'test-deepseek',fetcher:async(url,request)=>{
    assert.equal(url,'https://api.deepseek.com/chat/completions');
    assert.equal(request.headers.Authorization,'Bearer test-deepseek');
    const body=JSON.parse(request.body);
    assert.equal(body.model,'deepseek-flash');
    assert.equal(body.messages.length,2);
    assert.equal(body.messages[1].content,'Другое предложение');
    assert.deepEqual(body.response_format,{type:'json_object'});
    return Response.json({choices:[{finish_reason:'stop',message:{content:'{"intent":"social"}'}}]});
  }});
  assert.equal(result,'social');
  const fallback=await routeQuestion('Покажи журнал',{apiKey:'test-deepseek',fetcher:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"intent":"nonexistent"}'}}]})});
  assert.equal(fallback,'journal');
});
test('Клиент SDK использует Bearer, session ID и JSON/SSE на фиксированном адресе',async ()=>{
  const calls=[];
  const conn=await connectPVBD('test-pvbd',async(url,options)=>{
    assert.equal(String(url),'https://pvbd.ru/mcp/');
    assert.equal(options.redirect,'error');
    const h=new Headers(options.headers);
    assert.equal(h.get('authorization'),'Bearer test-pvbd');
    const payload=JSON.parse(options.body);
    calls.push(payload.method);
    if(payload.method==='initialize'){
      assert.match(h.get('accept'),/text\/event-stream/);
      return Response.json({jsonrpc:'2.0',id:payload.id,result:{protocolVersion:'2025-11-25',serverInfo:{name:'mock',version:'1'},capabilities:{tools:{}}}},{headers:{'mcp-session-id':'test-session'}});
    }
    assert.equal(h.get('mcp-session-id'),'test-session');
    if(payload.method==='notifications/initialized')return new Response(null,{status:202});
    const result={jsonrpc:'2.0',id:payload.id,result:{content:[{type:'text',text:JSON.stringify(sample())}]}};
    return new Response('event: message\ndata: '+JSON.stringify(result)+'\n\n',{headers:{'Content-Type':'text/event-stream'}});
  });
  const result=await conn.tool('ipr_report',{store_id:meta.store_id,...period});
  await conn.close();
  assert.equal(result.store_id,123);
  assert.deepEqual(calls,['initialize','notifications/initialized','tools/call']);
});
test('Покрытие считается по опубликованным дням и значение недоступного KPI скрывается',()=>{
  const snap=buildSnapshot(meta,period,sample());
  assert.equal(snap.salesDays,3);
  assert.equal(snap.kilbilDays,2);
  assert.equal(snap.metrics.find(m=>m.id==='checks').coverage,'partial');
  assert.equal(snap.metrics.find(m=>m.id==='revenue').coverage,'complete');
  assert.equal(snap.metrics.find(m=>m.id==='discountPct'),undefined);
  assert.throws(()=>buildSnapshot({...meta,store_id:124},period,sample()),/не соответствует/);
  assert.throws(()=>parseStores(JSON.stringify([meta,{...meta,id:'other'}])),/повторяются/);
  assert.throws(()=>configuredWindow('2026-02-31'),/дата окончания/);
});
test('Отложенный отчёт возобновляется по сохранённому job_id, витрина доступна чату',async ()=>{
  process.env.MARKETING_DB=':memory:';
  const {syncPVBD,projectMcpStore}=await import('../pvbd-sync.mjs');
  const {readStore,readMcpWork}=await import('../storage.mjs');
  const {answer}=await import('../public/core.js');
  const end='2026-11-30';
  const {start}=configuredWindow(end);
  const jobId='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const calls=[];
  const connect=async()=>({close:async()=>{},tool:async(name,args)=>{
    calls.push([name,args]);
    if(name==='ipr_report')return {status:'queued',job_id:jobId};
    return {status:'ready',result:{first_page:{...sample(),period:{start,end}}}};
  }});
  assert.equal((await syncPVBD({stores:[meta],end,connect}))[0].state,'waiting');
  assert.equal(readMcpWork(meta.id,end).jobId,jobId);
  assert.deepEqual(await syncPVBD({stores:[meta],end,connect}),[]);
  assert.equal((await syncPVBD({stores:[meta],end,connect,force:true}))[0].state,'ready');
  assert.deepEqual(calls.map(x=>x[0]),['ipr_report','report_status']);
  assert.deepEqual(calls[1][1],{job_id:jobId});
  assert.deepEqual(await syncPVBD({stores:[meta],end,connect}),[]);
  const reply=answer(projectMcpStore(readStore(meta.id)),'Сколько было чеков?', 'diagnosis');
  assert.match(reply.body,/130/);
  assert.match(reply.body,/2 из 28/);
  assert.match(reply.section,/PVBD MCP/);
});
