
import {mechanics,source} from './knowledge.js';
import {checklists} from './checklists.js';
import {goals,statuses,platforms,windows,num,money,percent,signed,date,addDays,calcRomi,evaluatePromo,answer,findPlatforms,changeStore,monthlyReportRich,budgetMix,compareChannels,onlineBlocked} from './core.js';
import {summarizePushReaction} from './analytics.js';

const $=(s,root=document)=>root.querySelector(s);
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tag=(text,color='')=>'<span class="pm-tag '+color+'">'+h(text)+'</span>';
const tone=v=>v==null?'':v<0?'pm-bad':v>0?'pm-good':'';
const button=(text,action,value='',secondary=false)=>'<button type="button" class="pm-btn '+(secondary?'pm-secondary':'')+'" data-action="'+action+'" data-value="'+h(value)+'">'+h(text)+'</button>';
const blank=text=>'<div class="pm-empty">'+h(text)+'</div>';
const detail=rows=>'<dl class="pm-detail">'+rows.map(([k,v])=>'<dt>'+h(k)+'</dt><dd>'+h(v)+'</dd>').join('')+'</dl>';
const panel=(title,body,sub='',action='')=>'<section class="pm-panel"><div class="pm-panelhead"><div><h2>'+h(title)+'</h2>'+(sub?'<div class="pm-muted">'+h(sub)+'</div>':'')+'</div>'+action+'</div>'+body+'</section>';
const kpis=cards=>'<div class="pm-kpis">'+cards.map(([label,value,note,cls])=>'<section class="pm-panel pm-kpi"><span>'+h(label)+'</span><strong class="'+(cls??'')+'">'+h(value)+'</strong><div class="pm-muted">'+h(note??'')+'</div></section>').join('')+'</div>';
const table=(heads,rows)=>'<div class="pm-tablewrap"><table class="pm-table"><thead><tr>'+heads.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr'+(r.featured?' class="pm-featured"':'')+'>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const link=(text,action,value)=>'<button type="button" class="linkish" data-action="'+action+'" data-value="'+h(value)+'">'+h(text)+'</button>';
const select=(name,options,value,cls='')=>'<select name="'+name+'" class="'+cls+'">'+options.map(o=>{
  const [v,label]=Array.isArray(o)?o:[o,o];
  return '<option value="'+h(v)+'"'+(v===value?' selected':'')+'>'+h(label)+'</option>';
}).join('')+'</select>';
const field=(label,name,value='',type='text',opts={})=>{
  const input=Array.isArray(type)?select(name,type,value):type==='textarea'?'<textarea name="'+name+'" maxlength="600"'+(opts.optional?'':' required')+'>'+h(value)+'</textarea>':
    '<input name="'+name+'" type="'+type+'" value="'+h(value)+'"'+(opts.optional?'':' required')+(type==='number'?' step="'+(opts.integer?'1':'any')+'"'+(opts.signed?'':' min="0"'):'')+(opts.min?' min="'+opts.min+'"':'')+(opts.max?' max="'+opts.max+'"':'')+'>';
  return '<label class="pm-field'+(opts.wide?' pm-field-wide':'')+'">'+h(label)+input+'</label>';
};
const check=(label,name,checked=false)=>'<label class="pm-check"><input type="checkbox" name="'+name+'"'+(checked?' checked':'')+'>'+h(label)+'</label>';
const localKey='pivmaster-agent-v1';
const configured=true;
let store, stores=[], role='Кабинет партнёра', write=true, history=[], tab='', busy=false, noticeTimer, selectedPromo, budgetGroup=3000, budgetBlogger=10000, platform='Все площадки', modalSave, ukEnabled=false, clusterEnabled=false, network=null, cluster=null;
const partnerTabs=[
  ['chat','Чат с агентом','Показатели точки и механики из базы знаний сети'],
  ['library','Библиотека механик','Все механики А/Б/В с чек-листами внедрения'],
  ['journal','Журнал акций','План внедрения, базовые показатели и замеры эффекта'],
  ['pushes','Пуши точки','История рассылок магазина и отклик по KilBil'],
  ['funnel','Воронка','Конверсия новых покупателей по методике KilBil'],
  ['ltv','LTV','Ценность покупателя, CAC и потери от оттока'],
  ['bonuses','Бонусы','Экономика бонусной программы точки'],
  ['romi','ROMI рекламы','Затраты, привлечение, каналы и бюджет 40/30/20/10'],
  ['social','Соцсети и блогеры','Локальные площадки, идеи и отслеживание размещений'],
];
const clusterTabs=[
  ['cluster','Кластер','Сравнение точек директора кластера по ключевым метрикам'],
];
const ukTabs=[
  ['bundles','Товарные связки','Совместные покупки и потенциал среднего чека'],
  ['warning','Раннее предупреждение','Сигналы падения выручки и клиентской базы'],
  ['network','Бонусы сети','Клиентская база и бонусы по точкам'],
  ['uk-journal','Сводка акций сети','Что сработало по точкам · масштаб для УК'],
];
const tabs=()=>[
  ...partnerTabs,
  ...(clusterEnabled?clusterTabs:[]),
  ...(ukEnabled?ukTabs:[]),
];
const defaultPrompts=['Как поднять выручку?','Как привлечь новых покупателей?','Посчитай ROMI листовок','Какой у нас маркетинговый бюджет?','Покажи эффективность пушей'];

async function api(path,body) {
  const response=await fetch('./api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await response.json();
  if(!response.ok) throw new Error(data.error||'Ошибка сервера.');
  return data;
}
function notify(text) {
  const n=$('#notice');
  n.textContent=text; n.hidden=false;
  clearTimeout(noticeTimer);
  noticeTimer=setTimeout(()=>{n.hidden=true;},4500);
}
async function initialize() {
  const profile=await api('stores');
  stores=profile.stores; role=profile.role;
  ukEnabled=Boolean(profile.capabilities?.uk);
  clusterEnabled=Boolean(profile.capabilities?.cluster);
  if(!stores.length)throw new Error(profile.syncStatus||'Нет доступных точек MCP.');
  const preferred=stores.find(s=>s.id==='buzdyak')??stores[0];
  const data=await api('stores/'+encodeURIComponent(preferred.id));
  store={...data.store,pushReports:data.pushReports??[]}; write=data.write;
  if(ukEnabled){
    try{network=await api('network');}catch{network=null;}
  }
  if(clusterEnabled){
    try{cluster=await api('cluster');}catch{cluster=null;}
  }
  $('#store-select').innerHTML=stores.map(s=>'<option value="'+h(s.id)+'"'+(s.id===preferred.id?' selected':'')+'>'+h(s.name)+'</option>').join('');
  $('#mode').textContent=store.demo||profile.demoAvailable?'Демо-данные':'Данные сети';
  $('#mode').className='pm-tag '+(store.demo||profile.demoAvailable?'amber':'green');
  resetChat();
  render();
}
function resetChat() {
  history=[{reply:{title:'Какую задачу разберём?',body:'Могу разобрать показатели вашей точки, подобрать акцию или посчитать окупаемость рекламы.'}}];
  if(store.demo) history.push({question:'Как поднять выручку?'},{reply:answer(store,'Как поднять выручку?')});
  selectedPromo=null;
  $('#profile-store').textContent=store.name;
  const profileStrong=document.querySelector('.pm-profile strong');
  if(profileStrong) profileStrong.textContent=role;
}
function noticesStrip(){
  const items=(store.notifications??[]).slice(0,6);
  if(!items.length)return '';
  return '<aside class="pm-alerts" aria-label="Уведомления плана">'+
    '<div class="pm-alerts-head"><strong>Уведомления</strong><span class="pm-muted">замеры · предупреждения · месячный отчёт</span></div>'+
    '<ul class="pm-alerts-list">'+items.map(n=>'<li><time>'+h(date(n.due))+'</time><span>'+h(n.text)+'</span></li>').join('')+
    '</ul></aside>';
}
function render() {
  const list=tabs();
  const next=location.hash.slice(1);
  tab=list.some(x=>x[0]===next)?next:'chat';
  $('#subtitle').textContent=list.find(x=>x[0]===tab)[2];
  $('#tabs').innerHTML=list.map(([id,label])=>'<button type="button" data-action="tab" data-value="'+id+'" aria-selected="'+(id===tab)+'">'+label+'</button>').join('');
  const views={
    chat:renderChat,
    library:renderLibrary,
    journal:renderJournal,
    pushes:renderPushReports,
    funnel:renderFunnel,
    ltv:renderLtv,
    bonuses:renderBonuses,
    romi:renderRomi,
    social:renderSocial,
    cluster:renderCluster,
    bundles:renderBundles,
    warning:renderWarning,
    network:renderNetwork,
    'uk-journal':renderUkJournal,
  };
  $('#view').innerHTML=noticesStrip()+(views[tab]??renderChat)();
}
function metricPanel() {
  const m=store.metrics.filter(x=>!x.hidden);
  const live=store.mcp&&store.mcp.end>=store.asOf?store.mcp:null;
  const gap = e => {
    const group=m.filter(x=>x.goal===e&&x.peer>0);
    const v=group.length?group.reduce((sum,x)=>sum+(x.value-x.peer)/x.peer,0)/group.length:0;
    if(!group.length)return tag('нет сравнения');
    return v<-.15?tag('отстаёт','red'):v<-.035?tag('ниже ориентира','amber'):tag('в норме','green');
  };
  return '<section class="pm-panel pm-metrics"><div class="pm-panelhead"><div><h2>Показатели точки</h2><div class="pm-muted">'+(live?'PVBD MCP · '+h(date(live.start))+' – '+h(date(live.end)):'Последние 8 недель · к похожим точкам')+'</div></div></div>'+
    (m.length?Object.entries(goals).map(([id,title])=>'<div class="pm-group"><div class="pm-row"><span class="pm-goal">'+id+' · '+title+'</span>'+gap(id)+'</div>'+m.filter(x=>x.goal===id).map(x=>
      '<div class="pm-metric" title="'+h('Прошлый месяц '+num(x.previous)+' · год назад '+num(x.year))+'"><span>'+h(x.label)+(x.coverage==='partial'?' <small>('+h(x.coverageDays)+'/'+h(x.expectedDays)+' дн.)</small>':'')+'</span><strong>'+h(num(x.value)+(x.value==null?'':x.unit==='₽'?' ₽':x.unit))+'</strong><span>к '+h(num(x.peer)+(x.peer==null?'':x.unit))+'</span></div>').join('')+'</div>').join(''):blank('Показатели ещё не загружены.'))+
    '<footer class="pm-muted">'+(live?'1С · '+h(live.salesDays)+'/'+h(live.expected)+' дн. · KilBil · '+h(live.kilbilDays)+'/'+h(live.expected)+' дн.<br>Последние данные: 1С '+h(date(live.newestSalesDay))+', KilBil '+h(date(live.newestKilbilDay)):(store.demo?'Демонстрационная витрина':'Витрина 1С / iiko и KilBil')+' · '+h(date(store.asOf)))+'</footer></section>';
}
function recommendation(m) {
  return '<article class="pm-rec"><div class="pm-row">'+tag(m.goal+' · '+goals[m.goal],m.goal==='Б'?'green':'blue')+tag(m.mark??'гипотеза',m.warnProfit?'amber':'')+'</div><h3>'+h(m.name)+'</h3>'+
    '<dl>'+
    '<dt>Проблема</dt><dd>'+h(m.problem??m.when)+'</dd>'+
    '<dt>Доказательство</dt><dd>'+h(m.evidence??m.note)+'</dd>'+
    (m.audience?'<dt>Аудитория</dt><dd>'+h(m.audience)+'</dd>':'')+
    '<dt>Затраты</dt><dd>'+h(money(m.cost))+'</dd>'+
    '<dt>Как проверяем</dt><dd>'+h(m.howWeCheck??'4 недели против «до» и контроля')+'</dd>'+
    '<dt>Успех, если</dt><dd>'+h(m.kpi)+'</dd>'+
    '<dt>Риски</dt><dd>'+h(m.note==='—'?'Данных нет':m.note)+'</dd>'+
    '</dl>'+
    '<div class="pm-estimate">'+(m.cost==null&&m.revenue==null?'Прогноз пока недоступен':(m.warnProfit?'⚠ Риск для ВП · ':'')+'Затраты '+h(money(m.cost))+'<br>Выручка '+h(signed(m.revenue,' ₽',0))+' · ВП за вычетом затрат '+h(signed(m.profit,' ₽',0))+'<br>Порог выручки '+h(money(m.breakEven)))+'</div>'+
    (m.checklist?.length?'<details class="pm-checklist"><summary>Чек-лист внедрения</summary><ol class="pm-list">'+m.checklist.map(s=>'<li>'+h(s)+'</li>').join('')+'</ol></details>':'')+
    (write?'<div class="pm-inline">'+button('Внедрить','promo',m.id)+'</div>':'')+'</article>';
}
function renderReply(r) {
  const tools=(r.toolsUsed??[]).filter(t=>t.ok).map(t=>t.tool);
  return '<article class="pm-reply"><strong>'+h(r.title)+'</strong><p>'+h(r.body)+'</p>'+
    (r.knowledgeSources?.length?'<div class="pm-muted">Найдено в Outline<ul>'+r.knowledgeSources.map(({title,url})=>'<li><a href="'+h(url)+'" target="_blank" rel="noopener noreferrer">'+h(title)+'</a></li>').join('')+'</ul></div>':'')+
    (r.section?'<span title="'+h(r.source)+'">'+tag(r.section,'blue')+'</span><span class="pm-muted"> · '+h(r.source)+'</span>':'')+
    (tools.length?'<div class="pm-tools"><span class="pm-muted">Инструменты §11:</span> '+tools.map(t=>tag(t,'blue')).join(' ')+'</div>':'')+
    (r.recommendations?.length?'<div class="pm-recs">'+r.recommendations.map(recommendation).join('')+'</div>':'')+
    (r.steps?.length?'<ul class="pm-list">'+r.steps.map(s=>'<li>'+h(s)+'</li>').join('')+'</ul>':'')+
    (r.tab||r.action?'<div class="pm-inline">'+(r.tab?button((tabs().find(x=>x[0]===r.tab)??[r.tab,r.tab])[1],'tab',r.tab,true):button('Подготовить черновик','push','',true))+'</div>':'')+'</article>';
}
function renderChat() {
  return '<div class="pm-grid pm-chatgrid">'+metricPanel()+'<section class="pm-panel pm-chat"><div class="pm-panelhead pm-chathead"><div class="pm-agent"><span class="pm-agent-icon" aria-hidden="true">✦</span><div><h2>ИИ-маркетолог</h2><div class="pm-muted">Новые покупатели · возвращаемость · средний чек</div></div></div>'+tag('База знаний сети','green')+'</div>'+
    '<div class="pm-chatlog" id="chatlog" role="log">'+history.map(x=>x.question?'<div class="pm-bubble">'+h(x.question)+'</div>':renderReply(x.reply)).join('')+(busy?'<div class="pm-muted">Обрабатываю запрос…</div>':'')+'</div>'+
    '<div class="pm-compose"><div class="pm-quick">'+defaultPrompts.map(x=>'<button type="button" class="pm-chip" data-action="ask" data-value="'+h(x)+'">'+h(x)+'</button>').join('')+'</div>'+
    '<form id="chat-form"><input name="question" aria-label="Вопрос агенту" placeholder="Спросите маркетолога…" maxlength="1200" autocomplete="off" required><button class="pm-send" type="submit" aria-label="Отправить" '+(busy?'disabled':'')+'>↑</button></form></div></section></div>';
}
async function ask(question) {
  question=question.trim();
  if(!question||busy)return;
  const id=store.id;
  busy=true; history.push({question}); render(); scrollChat();
  try {
    const reply=configured?(await api('stores/'+encodeURIComponent(id)+'/chat',{question})).reply:answer(store,question);
    if(store.id===id) history.push({reply});
  } catch(e) {if(store.id===id)history.push({reply:{title:'Запрос не выполнен',body:e.message}});}
  finally {busy=false;render();scrollChat();}
}
function scrollChat(){
  const log=$('#chatlog');
  if(log) log.scrollTop=log.scrollHeight;
}
const statusTone=s=>({'Запланирована':'','Запущена':'green','Идёт замер':'blue','Завершена':'green','Остановлена':'red'}[s]??'');
const dateRange=(a,b)=>a&&b?date(a).slice(0,5)+' – '+date(b).slice(0,5):'—';
function renderPushReports(){
  const rows=(store.pushReports??[]).map(row=>({...row,reaction:row.reaction??summarizePushReaction(row)}));
  const buyers=rows.reduce((s,r)=>s+(r.reaction?.buyers??0),0);
  const recovered=rows.reduce((s,r)=>s+(r.reaction?.recoveredBuyers??0),0);
  const active=rows.reduce((s,r)=>s+(r.reaction?.activeBuyers??0),0);
  const costs=rows.reduce((s,r)=>s+(r.cost??0),0);
  return kpis([
    ['Пушей по точке',num(rows.length),'После выбора магазина — вся история'],
    ['Отреагировали',num(buyers),'Покупки в окне 7 дней','pm-good'],
    ['Вернули потеряшек',num(recovered),'Не были >30 дней'],
    ['Действующие откликнулись',num(active),'Были в точке недавно'],
  ])+
  panel('Пуш-рассылки · '+store.name,rows.length?rows.map(row=>{
    const r=row.reaction;
    const {active:a,inactive:i,unknown:u}=row.groups;
    const values=[
      ['Тема предложения',r.themeLabel],
      ['Сегмент',row.segment||'—'],
      ['Канал',row.channel||'—'],
      ['База / отправлено / доставлено',num(row.recipients)+' / '+num(row.sent)+' / '+num(row.delivered)],
      ['Ошибки',num(row.errors)],
      ['Расходы',money(row.cost)],
      ['Отклик',percent(r.responseRate,1)],
      ['Возврат потеряшек',percent(r.recoveryRate,1)],
      ['Визитов на откликнувшегося',num(r.visitsPerBuyer,2)],
      ['Стоимость отклика',money(r.costPerBuyer)],
      ['Вердикт Ишки',r.verdict],
    ];
    return '<details class="pm-push"'+(row===rows[0]?' open':'')+'><summary><span>'+h(date(row.sentAt.slice(0,10))+' · '+row.topic)+'</span>'+tag(r.themeLabel,'blue')+tag(r.verdict,(r.responseRate??0)>=12?'green':(r.responseRate??0)<5?'red':'amber')+(row.partial?tag('Идёт наблюдение','amber'):'')+'</summary><div class="pm-pad"><p>'+h(row.message)+'</p>'+detail(values)+
      '<div class="pm-kpis pm-kpis-tight">'+[
        ['Действующие',num(a.buyers)+' / '+num(a.recipients),'купили после пуша'],
        ['Потеряшки',num(i.buyers)+' / '+num(i.recipients),'вернулись'],
        ['Без прошлой покупки',num(u.buyers)+' / '+num(u.recipients),'первая фиксация'],
        ['Оффер',row.offerTracked?num((a.offerBuyers??0)+(i.offerBuyers??0)+(u.offerBuyers??0)):'—','совпало с механикой'],
      ].map(([label,value,note])=>'<section class="pm-panel pm-kpi"><span>'+h(label)+'</span><strong>'+h(value)+'</strong><div class="pm-muted">'+h(note)+'</div></section>').join('')+'</div>'+
      '<div class="pm-callout">Ишка смотрит тему («'+h(r.themeLabel)+'»), базу, доставки, ошибки и расходы, затем по ID получателей в KilBil отделяет, кто ходит сейчас и кто не был больше месяца. Итог: '+h(num(r.activeBuyers))+' действующих откликнулись, '+h(num(r.recoveredBuyers))+' потеряшек вернулись, чеков после пуша '+h(num(r.checks))+'.</div></div></details>';
  }).join(''):blank('Для этой точки ещё нет импортированных пуш-отчётов. Загрузите выгрузку через import-push.mjs.'),'Источники: рассылка + визиты KilBil · без телефонов и ФИО',write?button('Черновик пуша','push'):'')+
  (rows.length?'<div class="pm-callout" style="margin-top:15px">Суммарно по точке вложено в пуши '+h(money(costs))+'. Смотрите смысловую нагрузку: 1+1, рыбный четверг, ликвидация, бонусы на возврат — и масштабируйте то, что реально возвращает людей.</div>':'');
}
function renderFunnel(){
  const f=store.analytics?.funnel;
  if(!f)return panel('Воронка новых покупателей',blank('Нет данных воронки. Нажмите «Синхронизировать KilBil» или дождитесь PVBD MCP / когортной выгрузки.'))+
    '<div class="pm-inline" style="margin-top:12px">'+button('Синхронизировать KilBil','sync-kilbil')+'</div>';
  const rows=f.stages.map(s=>[h(s.label),h(num(s.count)),h(percent(s.conversion,1)),h(s.drop==null?'—':num(s.drop)+' · '+percent(s.dropPct,1)),h(s.target==null?'—':percent(s.target,0)),'<span class="'+(s.gap>0?'pm-bad':s.gap<0?'pm-good':'')+'">'+(s.gap==null?'—':signed(s.gap,' п.п.',1))+'</span>']);
  return (store.funnel?.estimated?'<div class="pm-callout amber">Оценка по витрине точки (не когортная выгрузка KilBil). Для точных N0–N4 загрузите когортный отчёт.</div>':'')+
    kpis([['Общая конверсия в постоянных',percent(f.overall,1),f.period??'когорта'],['Узкое место',f.bottleneck?.label??'—','потери '+percent(f.bottleneck?.dropPct,0),'pm-bad'],['Потенциал выручки',money(f.potential?.revenue),'если дотянуть целевую конверсию'],['Потерянные из постоянных',percent(f.lostPermanent,1),'из N4']])+
    panel('Этапы воронки',table(['Этап','Покупатели','Конверсия','Потери','Цель','Разрыв'],rows),f.insight)+
    '<div class="pm-callout">'+h(f.insight)+(f.potential?.extraBuyers?' Потенциал: +'+h(num(f.potential.extraBuyers))+' покупателей и ≈ '+h(money(f.potential.revenue))+'.':'')+'</div>';
}
function renderLtv(){
  const l=store.analytics?.ltv;
  if(!l)return panel('LTV',blank('Нет агрегатов LTV. Синхронизируйте KilBil или загрузите витрину с LTV.'))+
    '<div class="pm-inline" style="margin-top:12px">'+button('Синхронизировать KilBil','sync-kilbil')+'</div>';
  const rows=Object.values(l.windows).map(w=>[h(w.days+' дн.'),h(num(w.buyers)),h(money(w.avgRevenue)),h(money(w.avgProfit)),w.mature===false?tag('незрелая когорта','amber'):tag('полная','green')]);
  return kpis([['LTV 90 дн. · выручка',money(l.windows[90]?.avgRevenue),'на покупателя когорты'],['LTV 90 дн. · ВП',money(l.windows[90]?.avgProfit),'маржа '+percent(l.margin*100,0)],['CAC',money(l.cac),'стоимость привлечения'],['LTV/CAC',num(l.ltvCac,2),l.band??'',tone(l.ltvCac>=3?1:l.ltvCac<1?-1:0)]])+
    panel('Окна LTV',table(['Окно','Покупатели','Средний LTV','LTV по ВП','Зрелость'],rows),l.insight)+
    '<div class="pm-grid pm-columns">'+panel('Потери от оттока',detail([['Потерянных постоянных',num(l.lost.buyers)],['Выручка / мес. потенциал',money(l.lost.monthRevenue)],['ВП / мес. потенциал',money(l.lost.monthProfit)],['Допустимый CAC',money(l.allowedCac)]]))
    +panel('Сегменты ценности',l.valueTiers?detail([['VIP 5%',num(l.valueTiers.vip)],['Высокоценные 15%',num(l.valueTiers.high)],['Средние 30%',num(l.valueTiers.mid)],['Низкие 50%',num(l.valueTiers.low)]]):blank('Нет распределения по процентилям.'))+'</div>';
}
function renderBonuses(){
  const b=store.analytics?.bonuses;
  const programs=b?.programs?.length?b.programs:(store.kilbil?.programs??[]);
  if(!b&&!programs.length)return panel('Бонусная программа',blank('Нет экономики бонусов. Проверьте KILBIL_API_KEY и нажмите синхронизацию.'))+
    '<div class="pm-inline" style="margin-top:12px">'+button('Синхронизировать KilBil','sync-kilbil')+'</div>';
  const programPanel=programs.length?panel('Программы KilBil (API)',table(['Название','Тип','Бонус %','Скидка %','По умолчанию'],programs.map(p=>[h(p.name),h(p.type),h(num(p.bonusPercent??Number(p.bonus_percent),1)),h(num(p.discountPercent??Number(p.discount_percent),1)),h((p.isDefault||p.is_default==='t')?'да':'нет')])),store.kilbil?.connected?'подключено · '+h(store.kilbil?.syncedAt?.slice(0,16)??''):'ключ задан'):'';
  if(!b)return programPanel+'<div class="pm-inline" style="margin-top:12px">'+button('Синхронизировать KilBil','sync-kilbil')+'</div>';
  return (b.estimated?'<div class="pm-callout amber">Часть цифр оценена по витрине. Когортная экономика появится после полной выгрузки.</div>':'')+
    kpis([['Новых регистраций',num(b.registrations),b.period??''],['Доля чеков с картой',percent(b.cardShare,1),'KilBil + 1С'],['Выручка на регистрацию 90 дн.',money(b.valuePerReg),'факт когорты'],['ВП на регистрацию',money(b.profitPerReg),'маржа точки']])+
    '<div class="pm-grid pm-columns">'+panel('Ценность карты',detail([['Средний чек с картой',money(b.avgCheckCard)],['Средний чек без карты',money(b.avgCheckNoCard)],['Разница чека',percent(b.checkGap,1)],['Частота',num(b.frequency,1)+' / мес'],['Возврат новых 30 дн.',percent(b.return30,0)]]))
    +panel('Бонусный баланс',detail([['Начислено',money(b.bonus.accrued)],['Списано',money(b.bonus.redeemed)],['Сгорело',money(b.bonus.burned)],['Баланс на руках',money(b.bonus.balance)],['Доля списания',percent(b.bonus.redeemShare,1)],['С положительным балансом',num(b.bonus.positiveBalance)]]))+'</div>'+
    programPanel+
    (b.levels?.length?panel('Уровни программы',table(['Уровень','Покупатели','Средний чек','Частота','Отток'],b.levels.map(x=>[h(x.name),h(num(x.buyers)),h(money(x.avgCheck)),h(num(x.frequency,1)),h(percent(x.churn,0))]))):'')+
    '<div class="pm-callout green">'+h(b.insight)+(b.potential.extraRegs?' Цель +'+h(num(b.potential.extraRegs))+' регистраций → +'+h(money(b.potential.extraRevenue))+' выручки и +'+h(money(b.potential.extraProfit))+' ВП за 90 дней.':'')+'</div>'+
    '<div class="pm-inline" style="margin-top:12px">'+button('Синхронизировать KilBil','sync-kilbil')+'</div>';
}
function renderBundles(){
  const source=network?.bundles??store.analytics?.bundles;
  if(!source?.pairs?.length)return panel('Товарные связки',blank('Нет данных 1С по совместным покупкам.'));
  const rows=source.pairs.slice(0,40).map(p=>[
    h((p.storeName?p.storeName+' · ':'')+p.primary+' + '+p.secondary),
    h(num(p.baseChecks)),h(num(p.jointChecks)),h(percent(p.share,1)),
    h(percent(p.buyerShare,1)),h(num(p.potentialSales)),h(money(p.potentialRevenue)),h(money(p.potentialProfit)),
  ]);
  return kpis([['Связок в срезе',num(source.pairs.length),'сеть / точка'],['Цель совместных покупок',percent(source.targetShare,0),'ориентир УК'],['Топ потенциал',money(source.pairs[0]?.potentialRevenue),source.pairs[0]?source.pairs[0].primary+' + '+source.pairs[0].secondary:''],['ВП потенциал',money(source.pairs[0]?.potentialProfit),'при дотягивании до цели']])+
    panel('Матрица связок',table(['Связка','Чеки базы','Совместные','Доля в чеке','Доля покупателей','+ продажи','+ выручка','+ ВП'],rows),source.insight);
}
function renderWarning(){
  const list=network?.warnings??(store.analytics?.warning?[store.analytics.warning]:[]);
  if(!list.length)return panel('Раннее предупреждение',blank('Нет сигналов по доступным точкам.'));
  const zoneTone={red:'red',yellow:'amber',green:'green'};
  const zoneLabel={red:'Красная зона',yellow:'Жёлтая зона',green:'Зелёная зона'};
  return kpis([['Точек в красной',num(list.filter(x=>x.zone==='red').length),'нужно вмешательство УК','pm-bad'],['Точек в жёлтой',num(list.filter(x=>x.zone==='yellow').length),'нужна диагностика'],['В норме',num(list.filter(x=>x.zone==='green').length),'без эскалации','pm-good'],['Потери выручки',money(list.reduce((s,x)=>s+(x.revenueLoss??0),0)),'к сопоставимому периоду']])+
    list.map(w=>panel(w.storeName??store.name,
      '<div class="pm-pad">'+tag(zoneLabel[w.zone],zoneTone[w.zone])+'<span class="pm-muted"> · '+h(w.period)+'</span>'+
      detail(w.signals.map(s=>[s.label,(Number.isFinite(s.value)?(s.unit==='%'?signed(s.value,'%',1):num(s.value)+' '+s.unit):'—')+' · '+s.level]))+
      (w.revenueLoss!=null?'<p>Отклонение выручки: <strong class="pm-bad">'+h(money(w.revenueLoss))+'</strong></p>':'')+
      (w.recommendations?.length?'<strong>Рекомендации Ишки</strong><ul class="pm-list">'+w.recommendations.map(x=>'<li>'+h(x)+'</li>').join('')+'</ul>':'')+
      '</div>','Сигналы 7/14/30 дней · сопоставимые периоды')).join('');
}
function renderNetwork(){
  const n=network?.bonuses;
  if(!n)return panel('Бонусы сети',blank('Сетевая аналитика недоступна для роли или ещё не загружена.'));
  const t=n.totals;
  return kpis([['Регистраций',num(t.registrations),'по доступным точкам'],['Активных',num(t.active),'покупают сейчас'],['Баланс бонусов',money(t.balance),'на руках'],['Доля списания',percent(t.redeemShare,1),'списано / начислено']])+
    panel('Сравнение точек',table(['Точка','Регистрации','Доля карт','Возврат 30 дн.','Частота','Списания'],n.byStore.map(s=>[h(s.name),h(num(s.registrations)),h(percent(s.cardShare,1)),h(percent(s.return30,0)),h(num(s.frequency,1)),h(percent(s.redeemShare,1))])))+
    (n.anomalies?.length?panel('Аномалии бонусов',table(['Точка','Тип','Описание','Значение','День'],n.anomalies.map(a=>[h(a.storeName),h(a.type),h(a.description??'—'),h(num(a.value)),h(a.day??'—')]))):'');
}
function renderLibrary(){
  return '<div class="pm-stack">'+Object.entries(goals).map(([goal,title])=>{
    const rows=mechanics.filter(m=>m.goal===goal);
    return panel(goal+' · '+title, '<div class="pm-cardgrid pm-libgrid">'+rows.map(m=>{
      const e=store.estimates?.[m.id];
      const steps=checklists[m.id]??e?.steps??[];
      return '<article class="pm-mini"><div class="pm-row"><h3>'+h(m.name)+'</h3>'+tag(m.id,'blue')+'</div>'+
        detail([['Когда',m.when],['KPI',m.kpi],['Опыт сети',m.note],['Оценка затрат',money(e?.cost)],['Ожид. выручка',money(e?.revenue)]])+
        (steps.length?'<details><summary>Чек-лист</summary><ol class="pm-list">'+steps.map(s=>'<li>'+h(s)+'</li>').join('')+'</ol></details>':'')+
        (write?'<div class="pm-inline">'+button('Запланировать','promo',m.id,true)+'</div>':'')+
        '</article>';
    }).join('')+'</div>','Библиотека §6 · только эти механики');
  }).join('')+'</div>';
}
function renderUkJournal(){
  const rows=network?.promos??[];
  if(!rows.length)return panel('Сводка акций сети',blank('Нет акций по доступным точкам.'));
  const ok=rows.filter(p=>p.verdict==='Работает — масштабировать');
  const bad=rows.filter(p=>/снять|частично/i.test(p.verdict??''));
  return kpis([['Акций в срезе',num(rows.length),'все доступные точки'],['Масштабировать',num(ok.length),'вердикт положительный','pm-good'],['Снять / изменить',num(bad.length),'съедали ВП или без эффекта','pm-bad'],['Кампаний ROMI',num(network?.campaigns?.length??0),'с метками']])+
    panel('Журнал сети',table(['Точка','Механика','Цель','Статус','ВП','Вердикт'],rows.map(p=>[
      h(p.storeName),h(p.name),h(p.goal),tag(p.status,statusTone(p.status)),
      '<strong class="'+tone(p.net)+'">'+h(signed(p.net,' ₽',0))+'</strong>',h(p.verdict??'—'),
    ])),'Раз в месяц маркетолог УК получает сводку: какие механики дали эффект');
}
function renderJournal() {
  const list=store.promos;
  const last6=list.filter(x=>x.end>=addDays(store.asOf,-183));
  const ok=list.filter(p=>p.verdict==='Работает — масштабировать');
  const removed=list.filter(p=>/снять|частично/i.test(p.verdict??'')||p.status===statuses[4]);
  const active=list.filter(p=>p.status===statuses[2]);
  const rows=list.map(p=>[link(p.name,'view-promo',p.id),h(p.goal),h(dateRange(p.start,p.end)),tag(p.status,statusTone(p.status)),h(p.effectText??'—'),'<strong class="'+tone(p.net)+'">'+h(signed(p.net,' ₽',0))+'</strong>',h(p.verdict??'—')]);
  const current=list.find(p=>p.id===selectedPromo)??list.find(p=>p.measured)??list[0];
  return kpis([['Акций за 6 месяцев',num(last6.length),'Механики в журнале'],['Работают',num(ok.length),'Достигнут критерий успеха','pm-good'],['Идёт замер',num(active.length),'Акции под наблюдением'],['Сняты или изменены',num(removed.length),'По итогам проверки','pm-bad']])+
    '<div class="pm-stack">'+panel('Акции точки',rows.length?table(['Механика','Цель','Даты','Статус','Эффект к контролю','ВП','Вердикт агента'],rows):blank('Добавьте первую акцию.'),'Эффект = рост точки − рост контроля',write?button('+ Новая акция','promo'): '')+
    (current?'<div class="pm-grid pm-columns">'+panel(current.name,chart(current),current.measured?.label??'Базовый период и условия',button('Карточка акции','view-promo',current.id,true))+
    panel('Совет по журналу','<div class="pm-pad pm-stack">'+(ok[0]?'<div class="pm-callout green"><strong>'+h(ok[0].name)+'</strong><br>Критерий успеха достигнут. Можно проверить механику на другой позиции.</div>':'')+
    (removed[0]?'<div class="pm-callout red"><strong>'+h(removed[0].name)+'</strong><br>'+h(removed[0].verdict??'Акция остановлена')+'</div>':'')+
    (active[0]?'<div class="pm-callout"><strong>'+h(active[0].name)+'</strong><br>'+h(active[0].effectText??'Идёт накопление результатов.')+'</div>':'')+
    (!ok.length&&!removed.length&&!active.length?'<div class="pm-muted">Совет появится после первых замеров.</div>':'')+'</div>')+'</div>':'')+'</div>';
}
function chart(p){
  const m=p.measured;
  if(!m)return '<div class="pm-pad">'+detail([['База',p.baseline?dateRange(p.baseline.from,p.baseline.to):'—'],['Критерий',p.success??'—'],['Финальный замер',date(p.final)]])+'</div>';
  const max=Math.max(m.before,m.after,m.controlBefore,m.controlAfter,1);
  const set=(name,a,b)=>'<div class="pm-barset"><strong>'+h(name)+'</strong><div class="pm-barsrow">'+[a,b].map(n=>'<div class="pm-bar" style="height:'+Math.max(1,100*n/max)+'%"><b>'+h(num(n))+'</b></div>').join('')+'</div><div class="pm-barlabel pm-muted"><span>до</span><span>после</span></div></div>';
  const r=evaluatePromo(m,(m.days??28)/7,p.goal);
  return '<div class="pm-pad"><div class="pm-bars">'+set('Ваша точка',m.before,m.after)+set('Контроль',m.controlBefore,m.controlAfter)+'</div><div class="pm-callout '+(r.effect>0?'green':'')+'">Точка '+h(signed(r.store))+' · контроль '+h(signed(r.control))+' · эффект <b>'+h(signed(r.effect,' п.п.'))+'</b><br>Изменение валовой прибыли '+h(signed(m.profitChange,' ₽',0))+'</div></div>';
}
function renderRomi(){
  const items=store.campaigns.map(c=>[c,calcRomi(c)]);
  const costs=items.reduce((s,[,r])=>s+r.cost,0), buyers=items.reduce((s,[c])=>s+(c.buyers??0),0);
  const completed=items.filter(([,r])=>r[30].value!=null);
  const validCost=completed.reduce((s,[,r])=>s+r.cost,0);
  const validProfit=completed.reduce((s,[,r])=>s+r[30].profit,0);
  const net=validCost?100*(validProfit-validCost)/validCost:null;
  const budget=Number.isFinite(store.revenueMonth)&&Number.isFinite(store.budgetRate)?store.revenueMonth*store.budgetRate:null;
  const row=(name,fn)=>[h(name),...items.map(([c,r])=>fn(c,r))];
  const numbers=[row('Вложения',(_,r)=>h(money(r.cost))),row('Охват',c=>h(num(c.reach))),row('Пришли и купили',c=>h(num(c.buyers))),row('Конверсия охват → покупка',(_,r)=>h(percent(r.conversion,2))),row('Стоимость контакта',(_,r)=>h(money(r.contact,2))),row('Стоимость привлечения',(_,r)=>'<strong>'+h(money(r.cpa))+'</strong>'),row('Вернулись за 30 дней',(_,r)=>h(percent(r.retention,0))),row('Выручка за 30 дней',(_,r)=>h(money(r[30].revenue))),row('Валовая прибыль за 30 дней',(_,r)=>h(money(r[30].profit)))];
  for(const d of windows.slice(1)) numbers.push(row('ROMI · '+d+' дней',(_,r)=>'<span class="'+tone(r[d].value)+'">'+h(signed(r[d].value,'%',0))+'</span>'));
  numbers.at(-1).featured=true;
  numbers.push(row('Окупилась',(_,r)=>h(r.payback===0?'В день покупки':r.payback!=null?'За '+r.payback+' дн.':r[30].value!=null?'Не окупилась':'Идёт сбор данных')));
  const best=items.filter(([,r])=>r.cpa!=null).sort((a,b)=>a[1].cpa-b[1].cpa)[0];
  const example=items.find(([,r])=>r[30].value!=null);
  return kpis([['Бюджет маркетинга',money(budget),percent(store.budgetRate*100)+' выручки · потрачено '+money(store.spent)],['Вложения в кампании',money(costs),num(items.length)+' кампаний · '+num(buyers)+' покупателей'],['Стоимость привлечения',money(buyers?items.filter(([c])=>c.buyers!=null).reduce((s,[,r])=>s+r.cost,0)/buyers:null),'Кампании с данными о покупках'],['ROMI за 30 дней',signed(net,'%',0),num(completed.length)+' кампаний с полным замером',tone(net)]])+
    '<div class="pm-stack">'+panel('Рекламные кампании',items.length?table(['Показатель',...items.map(([c])=>link(c.name,'campaign',c.id)+'<small>'+h(c.tag)+' · '+h(date(c.start).slice(0,5))+'</small>')],numbers):blank('Добавьте кампанию с купоном или промокодом.'),'Последняя валовая рентабельность точки · '+percent(store.margin*100),write?button('+ Новая кампания','campaign'):'')+
    '<div class="pm-grid pm-columns">'+panel('Как считается ROMI','<div class="pm-pad"><div class="pm-formula">(Валовая прибыль − вложения) / вложения × 100%</div>'+
    (example?'<p>'+h(example[0].name)+'. '+h(money(example[1][30].revenue))+' выручки × '+h(percent(example[0].margin*100))+' = '+h(money(example[1][30].profit))+' валовой прибыли. Вложено '+h(money(example[1].cost))+'. ROMI '+h(signed(example[1][30].value,'%',0))+'.</p>':'')+
    '<p class="pm-muted">0% означает, что валовая прибыль покрыла вложения. Для кампаний по базе берём прирост выручки относительно контроля.</p></div>')+
    panel('Вывод агента','<div class="pm-pad pm-stack">'+(best?'<div class="pm-callout green"><strong>'+h(best[0].name)+'</strong><br>Самая низкая стоимость привлечения: '+h(money(best[1].cpa))+'. Возврат за 30 дней '+h(percent(best[1].retention,0))+'.</div>':'')+
    (completed.some(([,r])=>r[30].value<0)?'<div class="pm-callout red">'+h(completed.filter(([,r])=>r[30].value<0).map(([c])=>c.name).join(', '))+' · проверьте механику или смените канал.</div>':'')+
    (!best?'<div class="pm-muted">Вывод появится после загрузки результатов.</div>':'')+'</div>')+'</div>'+
    renderBudgetMix()+renderChannelCompare()+'</div>';
}
function renderBudgetMix(){
  const mix=budgetMix(store);
  const bars=mix.buckets.map(b=>{
    const pct=b.plan>0?Math.min(140,100*b.spent/b.plan):0;
    const over=b.gap!=null&&b.gap<0;
    return '<div class="pm-budget-row"><div class="pm-row"><strong>'+h(b.label)+'</strong><span>'+h(money(b.spent))+' / '+h(money(b.plan))+'</span></div>'+
      '<div class="pm-budget-track"><span class="pm-budget-fill'+(over?' is-over':'')+'" style="width:'+pct+'%"></span></div></div>';
  }).join('');
  return panel('Бюджет 40 / 30 / 20 / 10',
    '<div class="pm-pad">'+
    (mix.overHardCap?'<div class="pm-callout red">Факт выше жёсткого потолка 2,5% выручки.</div>':
      mix.overPlan?'<div class="pm-callout amber">Факт выше планового бюджета месяца.</div>':'')+
    bars+
    '<p class="pm-muted">План '+h(money(mix.plan))+' · учтено '+h(money(mix.spent))+' · ориентир 1,5–2,5% выручки.</p></div>',
    '§ 8 · структура маркетингового бюджета');
}
function renderChannelCompare(){
  const cmp=compareChannels(store);
  if(!cmp.channels.length)return panel('Сравнение каналов',blank('Добавьте кампании с каналом и результатом.'));
  return panel('Сравнение каналов',
    table(['Канал','Кампаний','Вложения','Покупатели','CPA','Возврат 30 дн.','ROMI 30'],
      cmp.channels.map(c=>[
        h(c.channel),h(num(c.campaigns,0)),h(money(c.cost)),h(num(c.buyers,0)),
        '<strong>'+h(money(c.cpa))+'</strong>',h(percent(c.retention30,0)),
        '<span class="'+tone(c.avgRomi30)+'">'+h(signed(c.avgRomi30,'%',0))+'</span>',
      ])),
    cmp.bestCpa?'Лучший CPA: '+cmp.bestCpa.channel+' · '+money(cmp.bestCpa.cpa):'§ 8');
}
function renderCluster(){
  const rows=cluster?.stores??[];
  if(!rows.length)return panel('Кластер',blank('Нет точек для сравнения или срез ещё не загружен.'));
  const zoneTone={red:'red',yellow:'amber',green:'green'};
  return kpis([
    ['Точек в срезе',num(rows.length),'доступны директору / УК'],
    ['Отстают по цели',num(rows.filter(r=>r.laggingGoal).length),'identifyGoal по витрине'],
    ['Красная зона',num(rows.filter(r=>r.warningZone==='red').length),'раннее предупреждение','pm-bad'],
    ['Активных акций',num(rows.reduce((s,r)=>s+(r.promosActive??0),0)),'запущена / идёт замер'],
  ])+panel('Сравнение точек кластера',
    table(['Точка','Город','Выручка мес.','Новые','Возврат 30','Чек','Цель','Зона','Акции'],
      rows.map(r=>[
        h(r.name),h(r.city),h(money(r.revenueMonth)),
        h(num(r.metrics?.new?.value)),h(percent(r.metrics?.return30?.value,0)),
        h(money(r.metrics?.check?.value)),
        r.laggingGoal?tag(r.laggingGoal+' · '+goals[r.laggingGoal],'amber'):tag('в норме','green'),
        r.warningZone?tag(r.warningZone,zoneTone[r.warningZone]??''):'—',
        h(num(r.promosActive,0)),
      ])),
    'Медианы peer заполняются планировщиком · похожие точки');
}
function renderSocial(){
  const groups=findPlatforms(store,'groups',budgetGroup);
  const bloggers=findPlatforms(store,'bloggers',budgetBlogger,platform).filter(row=>!row.rejected);
  const groupRows=groups.map(x=>[tag(num(x.score),x.score>=70?'green':x.score>=50?'amber':'red'),'<strong>'+h(x.name)+'</strong>',h(num(x.subs)),h(num(x.views)),h(percent(x.local,0)),h(x.fraud?'Есть признаки':x.fraud===false?'Не выявлена':'Нет данных'),h(money(x.price)),h(money(x.cpm)),h(x.past!=null?signed(x.past):'—'),button('Бриф','brief',x.name,true)]);
  const ideas=[...store.ideas].sort((a,b)=>(b.romi??-4)-(a.romi??-4));
  return '<div class="pm-stack"><div class="pm-callout amber"><strong>Правила онлайн-размещений</strong> · каналы из реестра, отдельная метка на каждое размещение и ERID до запуска. В предложении используйте закуски, кухню или бонусную карту.</div>'+
    panel('Группы ВКонтакте',groups.length?table(['Балл','Группа','Подписчики','Охват поста','Местные','Накрутка','Цена','За 1 000 показов','ROMI сети',''],groupRows):blank('В реестре нет подходящих групп.'),store.city+' · до '+money(budgetGroup)+' за размещение',button('Параметры подбора','filters','',true))+
    panel('Рекомендуемые блогеры',bloggers.length?'<div class="pm-cardgrid">'+bloggers.map(x=>'<article class="pm-mini"><div class="pm-row"><h3>'+h(x.name)+'</h3>'+tag(x.rejected?'Отсеян':num(x.score),x.rejected?'red':'blue')+'</div><p class="pm-muted">'+h(x.platform)+'</p>'+detail([['Подписчики',num(x.subs)],['Просмотры',num(x.views)],['Из города',percent(x.local,0)],['Аудитория 18+',percent(x.adult,0)],['Вовлечённость',percent(x.engagement,1)],['Накрутка',x.fraud?'Есть признаки':x.fraud===false?'Не выявлена':'Нет данных'],['Цена / CPM',money(x.price)+' / '+money(x.cpm)],['Прогноз CPA',x.rejected?'—':money(x.cpa)],['ROMI · гипотеза',signed(x.projection,'%',0)]])+
    (x.rejected?'<p class="pm-bad">Недостаточная подтверждённая доля 18+</p>':'<div class="pm-inline">'+button('Подготовить бриф','brief',x.name,true)+'</div>')+'</article>').join('')+'</div>':blank('В реестре пока нет кандидатов с подтверждённой аудиторией 18+ и ценой в пределах бюджета.'),'Средние просмотры · последние 10 публикаций')+
    '<div class="pm-grid pm-columns">'+panel('Банк идей роликов',ideas.length?table(['Идея','Ролики','Просмотры','Приходы','ROMI'],ideas.map(i=>[link(i.name,'idea',i.name)+'<small>'+h(i.format)+' · '+i.seconds+' с</small>',h(num(i.videos)),h(num(i.views)),h(num(i.buyers)),'<span class="'+tone(i.romi)+'">'+h(signed(i.romi,'%',0))+'</span>'])):blank('Банк идей пока пуст.'))+
    panel('Промокоды','<div class="pm-pad">'+(store.codes.length?store.codes.map(x=>{
      const c=store.campaigns.find(c=>c.tag===x.tag), r=c&&calcRomi(c);
      return '<div class="pm-code"><div class="pm-row"><strong>'+h(x.tag)+'</strong>'+tag(x.status,statusTone(x.status))+'</div><div class="pm-muted">'+h(x.placement)+' · '+h(x.offer)+'</div><div class="pm-muted">'+(r?h(num(c.buyers))+' покупок · ROMI 30 дн. '+h(signed(r[30].value,'%',0)):x.erid?'ERID сохранён':'Ожидает ERID или данные кампании')+'</div><div class="pm-inline">'+button('Карточка','code',x.id,true)+'</div></div>';
    }).join(''):blank('Промокодов пока нет.'))+'</div>','Один код на размещение',write?button('+ Создать промокод','code'):'')+'</div></div>';
}
const dialog=$('#dialog');
function show(title,html,form=null) {
  modalSave=form?.save;
  dialog.innerHTML='<div class="pm-dialog-head"><h2 id="modal-title">'+h(title)+'</h2><button type="button" class="pm-iconbtn" data-action="close" aria-label="Закрыть">×</button></div><div class="pm-dialog-body">'+
    (form?'<form id="modal-form" class="pm-form">'+html+'<p class="pm-error pm-field-wide" id="form-error" role="alert"></p><div class="pm-field-wide"><button class="pm-btn" type="submit">'+h(form.label??'Сохранить')+'</button></div></form>':html)+'</div>';
  dialog.setAttribute('aria-labelledby','modal-title');
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
}
async function mutate(action,input){
  const before=store.id;
  const result=configured?await api('stores/'+encodeURIComponent(before)+'/change',{action,input}):changeStore(store,action,input);
  if(!configured) localStorage.setItem(localKey,JSON.stringify(result.store));
  if(store.id===before)store=result.store;
  dialog.close(); render(); notify(result.note);
  return result.store;
}
function promoForm(mechanic){
  if(!write)return;
  const start=addDays(store.asOf,1), end=addDays(start,27);
  const item=mechanics.find(m=>m.id===mechanic);
  const options=mechanics.map(m=>[m.id,m.goal+' · '+m.name]);
  const m=item??mechanics[0], e=store.estimates?.[m.id];
  show('Новая акция',field('Механика','mechanic',m.id,options,{wide:true})+field('Старт','start',start,'date')+field('Окончание','end',end,'date')+
    field('Затраты, ₽','cost',e?.cost??'','number')+field('Метка для онлайн-механики','trackingTag','','text',{optional:true})+field('Критерий успеха','success',m.kpi)+field('Условия: товар, предложение, аудитория','conditions',e?.audience??m.when,'textarea',{wide:true})+
    '<div class="pm-callout pm-field-wide">Перед запуском проверьте остатки, бюджет и условия механики. Базовый снимок сохранится вместе с записью.</div>',{label:'Добавить в журнал',save:async input=>{
      await mutate('promo',input);
      const mechanic=mechanics.find(m=>m.id===input.mechanic);
      const steps=store.estimates?.[mechanic.id]?.steps??['Проверить ассортимент и наличие','Согласовать условия с маркетологом УК','Передать настройку ответственному за KilBil','Отметить запуск в журнале'];
      if(tab==='chat'){
        history.push({reply:{title:'Акция добавлена в журнал',body:mechanic.name+' · '+dateRange(input.start,input.end)+'. Статус «Запланирована».',section:'§ 7 · Чек-лист подготовки',source,steps,tab:'journal'}});
        render();scrollChat();
      }
    }});
}
function promoDetails(id){
  const p=store.promos.find(x=>x.id===id);
  if(!p)return;
  selectedPromo=id;
  const nextStatus=[...statuses.slice(statuses.indexOf(p.status)+1,4),...(!['Завершена','Остановлена'].includes(p.status)?[statuses[4]]:[])];
  const baseline=p.baseline;
  const totals=baseline?.totals;
  show(p.name,detail([['Цель',goals[p.goal]],['Статус',p.status],['Период',dateRange(p.start,p.end)],['База «до»',baseline?dateRange(baseline.from,baseline.to)+(baseline.complete===false?' · неполная':''):'—'],['Критерий',p.success??'—'],['Условия',p.conditions??'—'],['Затраты',money(p.cost)],['Метка',p.trackingTag??'—'],['Чеки базы',num(totals?.checks)],['Выручка базы',money(totals?.revenue)],['Замеры',(p.measurements??[]).map(date).join(', ')||'—'],['Финальный замер',date(p.final)],['Вердикт',p.verdict??'—'],['Комментарий',p.comment??'—']])+
    (baseline?.metrics?.length?'<div class="pm-callout">'+baseline.metrics.filter(m=>m.goal===p.goal&&!m.hidden).map(m=>h(m.label)+': '+h(num(m.value))+' '+h(m.unit)).join(' · ')+'</div>':'')+
    (write?'<div class="pm-inline">'+(nextStatus.length?button('Изменить статус','promo-status',p.id,true):'')+(p.status!==statuses[0]&&p.status!==statuses[4]?button('Внести замер','measure',p.id):'')+'</div>':''));
}
function statusForm(id) {
  const p=store.promos.find(x=>x.id===id);
  if(!p||!write)return;
  const next=[...statuses.slice(statuses.indexOf(p.status)+1,4),...(!['Завершена','Остановлена'].includes(p.status)?[statuses[4]]:[])];
  show('Статус акции',field('Новый статус','status',next[0],next)+field('Комментарий','comment',p.comment??'','textarea',{optional:true,wide:true}),{save:input=>mutate('promo-status',{...input,id})});
}
function measureForm(id) {
  const p=store.promos.find(x=>x.id===id), m=p?.measured??{};
  if(!p||!write)return;
  const f=(label,name,opts={})=>field(label,name,m[name]??'','number',opts);
  show('Замер акции',field('Целевой показатель','label',m.label??'')+field('Источник контроля','control',m.control??'Похожие точки',['Контроль 20% покупателей','Похожие точки','Та же точка год назад'])+
    f('Точка · до','before')+f('Точка · после','after')+f('Контроль · до','controlBefore')+f('Контроль · после','controlAfter')+
    f('Дней наблюдения','days',{integer:true})+f('Участники','participants',{integer:true})+f('Изменение валовой прибыли, ₽','profitChange',{signed:true})+f('ROMI, %','romi',{optional:true,signed:true})+f('Критерий эффекта, п.п.','threshold')+
    '<div class="pm-callout pm-field-wide">Сравнивайте те же дни недели. Отдельно отметьте праздники, дни без товара и дни без акций.</div>',{save:input=>mutate('measure',{...input,id})});
}
function campaignForm(id){
  const c=store.campaigns.find(x=>x.id===id)??{};
  const start=c.start??store.asOf, e=c.end??addDays(start,13);
  const f=(label,name,integer=false)=>field(label,name,c[name]??'','number',{optional:true,integer});
  const form=field('Название кампании','name',c.name??'')+field('Канал','channel',c.channel??'Офлайн',['Офлайн','Пуш',...platforms])+
    field('Купон, промокод или метка KilBil','tag',c.tag??'')+field('ERID для онлайн-размещения','erid',c.erid??'','text',{optional:true})+
    field('Начало','start',start,'date')+field('Окончание','end',e,'date')+field('Предложение','offer',c.offer??'','textarea',{optional:true,wide:true})+
    f('Материалы, ₽','materials')+f('Работа, ₽','work')+f('Продукция по себестоимости, ₽','product')+f('Прочее, ₽','other')+f('Охват','reach',true)+f('Активации промокода','activations',true)+f('Пришли и купили','buyers',true)+f('Повторная покупка за 30 дней','returns',true)+
    check('Кампания по действующей базе','existing',c.existing)+windows.map(d=>f(d===0?'Выручка первой покупки, ₽':'Выручка за '+d+' дней, ₽','rev'+d)).join('')+
    '<details class="pm-field-wide"><summary>Контрольная группа для кампаний по базе</summary><div class="pm-form">'+f('Размер группы кампании','treatmentSize',true)+f('Размер контроля','controlSize',true)+windows.map(d=>f('Выручка контроля · '+d+' дн., ₽','ctrl'+d)).join('')+'</div></details>'+
    check('Отметить размещение запущенным','launch',c.launched);
  show(c.name??'Новая рекламная кампания',write?form:detail([['Метка',c.tag],['Канал',c.channel],['Период',dateRange(c.start,c.end)],['Вложения',money(calcRomi(c).cost)]]),write?{save:input=>mutate('campaign',{...input,id:c.id})}:null);
}
function codeForm(value={},id){
  const c=store.codes.find(x=>x.id===id)??value;
  const start=c.start??store.asOf;
  const cta=c.id?'Карточка промокода':'Новый промокод';
  const campaign=store.campaigns.find(x=>x.tag===c.tag), results=campaign&&calcRomi(campaign);
  const stats=results?'<div class="pm-callout pm-field-wide">Результаты · '+h(num(campaign.activations))+' активаций · '+h(num(campaign.buyers))+' первых покупок · '+h(percent(results.retention,0))+' повторных · CPA '+h(money(results.cpa))+'<br>'+[7,14,30].map(d=>h(d+' дн. · '+money(results[d].revenue)+' выручки · '+money(results[d].profit)+' ВП · ROMI '+signed(results[d].value))).join('<br>')+'</div>':'';
  show(cta,write?field('Промокод','tag',c.tag??'')+field('Площадка или блогер','placement',c.placement??'')+
    field('Начало','start',start,'date')+field('Окончание','end',c.end??addDays(start,20),'date')+
    field('Предложение','offer',c.offer??'','textarea',{wide:true})+field('Статус','status',c.status??statuses[0],statuses)+field('ERID','erid',c.erid??'','text',{optional:true})+stats+
    '<div class="pm-callout pm-field-wide">Это заявка на настройку. После сохранения ответственный настраивает предложение в KilBil. Для замера укажите этот же код в ROMI-кампании.</div>':
    detail([['Промокод',c.tag],['Площадка',c.placement],['Условия',c.offer],['Статус',c.status],['ERID',c.erid||'—']])+stats,write?{save:input=>mutate('code',{...input,id:c.id})}:null);
}
function brief(name) {
  const x=[...findPlatforms(store,'groups'),...findPlatforms(store,'bloggers')].find(x=>x.name===name&&!x.rejected);
  if(!x)return;
  const i=[...(store.ideas??[])].filter(item=>!Number.isFinite(item.romi)||item.romi>0).sort((a,b)=>(b.romi??0)-(a.romi??0))[0];
  const offer='Закуски и кухня точки';
  show('Бриф · '+name,detail([['Канал',x.platform],['Город',store.city],['Бюджет',money(x.price)],['Средний охват',num(x.views)],['Прогноз приходов',num(x.buyers)+' · гипотеза'],['Предложение',offer],['Тема',i?.name??offer],['Формат',i?`${i.format}, ${i.seconds} с`:'Пост или ролик'],['Призыв','Попросите назвать промокод при покупке'],['Маркировка','Получить ERID перед публикацией']])+
    '<ol class="pm-list">'+(i?.steps??[]).map(step=>'<li>'+h(step)+'</li>').join('')+'</ol>'+
    '<div class="pm-callout">Текст для согласования. Собираешься за закусками? Загляни в магазин в своём районе. Назови промокод из публикации на кассе. Условия предложения уточнит магазин.</div>'+
    (write?button('Подготовить промокод','code-from-brief',name):''));
}
function pushForm(){
  show('Заявка на пуш · 7 полей',field('Цель','goal','Возврат покупателей')+field('Торговая точка','store',store.name)+field('Сегмент','segment','Под угрозой ухода')+
    field('Дата отправки','send',addDays(store.asOf,1),'date')+field('Условия предложения','offer','Бонусы за повторный визит','textarea',{wide:true})+
    field('Текст сообщения','text','','textarea',{wide:true})+field('Контроль и критерий успеха','control','20% без сообщения; возврат выше контроля','textarea',{wide:true})+
    '<div class="pm-callout pm-field-wide">Проверьте согласие на рассылку, возраст и частоту сообщений с учётом сетевых пушей.</div>',{label:'Сформировать заявку',save:input=>{
      if(onlineBlocked(input.offer+' '+input.text))throw new Error('В пуше используйте предложение без рекламы пива.');
      const text=Object.entries(input).map(([k,v])=>({goal:'Цель',store:'Точка',segment:'Сегмент',send:'Дата',offer:'Условия',text:'Текст',control:'Контроль'}[k]||k)+': '+v).join('\n');
      show('Заявка готова',field('Скопируйте для ответственного','copy',text,'textarea',{wide:true})+button('Скачать заявку','download-push'));
    }});
}
function reportForm(month=store.asOf.slice(0,7)) {
  const report=monthlyReportRich(store,month);
  show('Отчёт за месяц',field('Месяц','month',month,'month',{wide:true})+
    detail([
      ['Акций',report.promos],
      ['Рекламных кампаний',report.campaigns],
      ['С замером за 30 дней',report.verified],
      ['Сводный ROMI',signed(report.romiNet??report.romi)],
      ['Масштабировать',report.successful.join(', ')||'—'],
      ['Снять / пересмотреть',(report.failed??[]).join(', ')||'—'],
      ['Идёт замер',(report.measuring??[]).join(', ')||'—'],
    ])+
    '<div class="pm-callout">'+h(report.narrative).replace(/\n/g,'<br>')+'</div>'+
    ((store.notifications??[]).some(n=>n.due.startsWith(month))?'<strong>Уведомления</strong><ul class="pm-list">'+store.notifications.filter(n=>n.due.startsWith(month)).map(n=>'<li>'+h(date(n.due))+' · '+h(n.text)+'</li>').join('')+'</ul>':'')+
    '<strong>Наступившие даты замеров</strong><ul class="pm-list">'+(report.due.map(p=>'<li>'+h(date(p.day))+' · '+h(p.name)+'</li>').join('')||'<li>Нет</li>')+'</ul>',
    {label:'Показать',save:input=>reportForm(input.month)});
}
const actions={
  tab:value=>{if(location.hash!=='#'+value)location.hash=value;else render();},ask,
  promo:promoForm,'view-promo':promoDetails,'promo-status':statusForm,measure:measureForm,campaign:campaignForm,code:id=>codeForm({},id),brief,
  'code-from-brief':name=>{
    const x=[...(store.groups??[]),...(store.bloggers??[])].find(x=>x.name===name);
    if(!x)return;
    const prefix=(store.city+'-'+x.name).toUpperCase().replace(/[^А-ЯЁA-Z0-9-]+/g,'-').slice(0,36).replace(/-$/,'');
    let candidate=prefix,n=2;
    while(store.codes.some(c=>c.tag===candidate))candidate=prefix+'-'+n++;
    codeForm({tag:candidate,placement:x.name+' · '+x.platform,offer:'Закуски и кухня точки'});
  },
  idea:name=>{
    const i=store.ideas.find(x=>x.name===name);
    if(i)show(i.name,detail([['Формат',i.format],['Хронометраж',i.seconds+' с'],['Роликов',i.videos],['ROMI',signed(i.romi)]])+'<ol class="pm-list">'+i.steps.map(x=>'<li>'+h(x)+'</li>').join('')+'</ol>');
  },
  filters:()=>show('Параметры подбора',
    field('Бюджет на пост ВК, ₽','groupBudget',budgetGroup,'number')+
    field('Бюджет на блогера, ₽','bloggerBudget',budgetBlogger,'number')+
    field('Площадка блогера','platform',platform,['Все площадки',...platforms],{wide:true})+
    '<div class="pm-callout pm-field-wide">Автопоиск по городу «'+h(store.city)+'» через VK API (группы и паблики). Нужен VK_ACCESS_TOKEN на сервере. Instagram исключён.</div>',
    {label:'Подобрать',save:async input=>{
      const nextGroup=Number(String(input.groupBudget??'').replace(',','.'));
      const nextBlogger=Number(String(input.bloggerBudget??'').replace(',','.'));
      if(!Number.isFinite(nextGroup)||nextGroup<0)throw new Error('Проверьте бюджет на пост ВК.');
      if(!Number.isFinite(nextBlogger)||nextBlogger<0)throw new Error('Проверьте бюджет на блогера.');
      budgetGroup=nextGroup;
      budgetBlogger=nextBlogger;
      platform=input.platform||'Все площадки';
      notify('Ищем площадки в «'+store.city+'»…');
      try{
        const result=await api('stores/'+encodeURIComponent(store.id)+'/search-platforms',{
          groupBudget:budgetGroup,bloggerBudget:budgetBlogger,platform,
        });
        store=result.store;
        dialog.close();
        render();
        notify(result.note||'Подбор завершён.');
      }catch(e){
        // fallback: локальный реестр, если VK ещё не настроен
        const groupsFound=findPlatforms(store,'groups',budgetGroup).length;
        const bloggersFound=findPlatforms(store,'bloggers',budgetBlogger,platform).filter(row=>!row.rejected).length;
        if(groupsFound||bloggersFound){
          dialog.close();
          render();
          notify(e.message+' Показан локальный реестр: групп '+groupsFound+', блогеров '+bloggersFound+'.');
          return;
        }
        throw e;
      }
    }}),
  'sync-kilbil':async ()=>{
    try{
      notify('Синхронизация KilBil…');
      const result=await api('stores/'+encodeURIComponent(store.id)+'/sync-kilbil',{});
      store=result.store;
      render();
      notify(result.note||'KilBil обновлён.');
    }catch(e){notify(e.message);}
  },
  push:pushForm,'download-push':()=>{
    const url=URL.createObjectURL(new Blob([$('textarea[name=copy]',dialog).value],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='push-request.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  },
  close:()=>{dialog.close();if(tab==='journal')render();},
};
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-action]');
  if(target)actions[target.dataset.action]?.(target.dataset.value);
});
document.addEventListener('submit',async e=>{
  if(e.target.id==='chat-form'){
    e.preventDefault();await ask(new FormData(e.target).get('question'));return;
  }
  if(e.target.id!=='modal-form')return;
  e.preventDefault();
  const submit=$('button[type=submit]',e.target);
  const error=$('#form-error');
  submit.disabled=true;error.textContent='';
  try{await modalSave?.(Object.fromEntries(new FormData(e.target)));}
  catch(e){error.textContent=e.message;}
  finally{submit.disabled=false;}
});
$('#report').addEventListener('click',()=>{if(store)reportForm();});
$('#store-select').addEventListener('change',async e=>{
  const id=e.target.value;
  try {
    const data=await api('stores/'+encodeURIComponent(id));
    store={...data.store,pushReports:data.pushReports??[]};write=data.write;
    if(ukEnabled){try{network=await api('network');}catch{/* keep previous */}}
    if(clusterEnabled){try{cluster=await api('cluster');}catch{/* keep previous */}}
    resetChat();render();
    if((store.pushReports??[]).length)location.hash='#pushes';
  }
  catch(e){notify(e.message);$('#store-select').value=store.id;}
});
window.addEventListener('hashchange',()=>{if(store)render();});
initialize().catch(e=>{$('#view').innerHTML=panel('ИИ-маркетолог',blank(e.message));});
