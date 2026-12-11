import { knowledge, mechanics, source } from './knowledge.js';
import { checklists } from './checklists.js';

export const goals = {А:'Новые покупатели', Б:'Возвращаемость', В:'Средний чек и строки'};
export const statuses = ['Запланирована','Запущена','Идёт замер','Завершена','Остановлена'];
export const platforms = ['ВКонтакте','Telegram','Дзен','Rutube'];
export const windows = [0,7,14,30];
export const num = (v, digits = 1) => Number.isFinite(v) ? v.toLocaleString('ru-RU',{maximumFractionDigits:digits}) : '—';
export const money = (v, digits=0) => Number.isFinite(v) ? num(v,digits)+' ₽' : '—';
export const percent = (v, digits=1) => Number.isFinite(v) ? num(v,digits)+'%' : '—';
export const signed = (v, unit='%', digits=1) => Number.isFinite(v) ? (v>0?'+':'')+num(v,digits)+unit : '—';
export const date = v => v ? v.slice(8,10)+'.'+v.slice(5,7)+'.'+v.slice(0,4) : '—';
export const iso = () => new Date().toISOString().slice(0,10);
export const addDays = (v,n) => new Date(Date.parse(v+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const between = (start,end) => Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
const clamp = (v,a=0,b=100) => Math.max(a,Math.min(b,v));
const ratio = (a,b) => Number.isFinite(a) && b>0 ? a/b : null;
const scale = (value,factor) => Number.isFinite(value) && Number.isFinite(factor)?value*factor:null;
const clean = v => String(v ?? '').trim();
const codeKey = v => clean(v).normalize('NFKC').toUpperCase();
const validDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && addDays(v,0)===v;
const fail = message => {throw new Error(message);};
const alcohol = /(?:^|[^а-яё])(?:пив(?:о|а|у|ом|е|ко|н[а-яё]+)|алкогол[а-яё]*|лагер[а-яё]*|эль|сидр[а-яё]*|разлив|розлив)(?![а-яё])|\b(?:beer|alcohol|lager|cider)\b/iu;
export function onlineBlocked(text) {
  return alcohol.test(clean(text).replace(/безалкогольн[а-яё]*\s+(?:пив[а-яё]*|сидр[а-яё]*)/giu,'безалкогольный напиток')) && !/^без алкоголя$/iu.test(clean(text));
}

function numeric(v,label,optional=false,{max=1e12, integer=false, signedValue=false}={}) {
  if(v==='' || v==null) return optional ? null : fail('Заполните поле «'+label+'».');
  const n=Number(String(v).replace(',', '.'));
  if(!Number.isFinite(n)||(!signedValue&&n<0)||Math.abs(n)>max||(integer&&!Number.isSafeInteger(n))) fail('Проверьте поле «'+label+'».');
  return n;
}
function required(v,label,max=220) {
  const value=clean(v);
  if(!value||value.length>max) fail('Проверьте поле «'+label+'».');
  return value;
}
function period(input) {
  const {start,end}=input;
  if(!validDay(start)||!validDay(end)||start>end||between(start,end)>366) fail('Укажите даты и период до 366 дней.');
  return {start,end};
}
const titleCompare = (a,b) => (a.value ?? -Infinity)-(b.value ?? -Infinity);
const codeRequired = tag => {
  const value=codeKey(tag);
  if(!value || value.length>48) fail('Укажите метку: промокод, купон или отдельную акцию KilBil.');
  return value;
};

export function calcRomi(c) {
  const cost=['materials','work','product','other'].reduce((sum,k)=>sum+(c[k]??0),0);
  const result={cost,cpa:ratio(cost,c.buyers),cpm:scale(ratio(cost,c.reach),1000),
    contact:ratio(cost,c.reach),conversion:scale(ratio(c.buyers,c.reach),100),
    retention:scale(ratio(c.returns,c.buyers),100),payback:null};
  for(const days of windows){
    const raw=c['rev'+days], control=c['ctrl'+days];
    const controlFactor=ratio(c.treatmentSize,c.controlSize);
    const revenue=c.existing ? (Number.isFinite(raw)&&Number.isFinite(control)&&controlFactor!=null?raw-control*controlFactor:null) : raw;
    const profit=scale(revenue,c.margin);
    const value=profit!=null && cost>0 ? 100*(profit-cost)/cost : null;
    result[days]={revenue,profit,value};
    if(result.payback===null && cost>0 && profit>=cost) result.payback=days;
  }
  return result;
}

export function evaluatePromo(m, weeks, goal) {
  if(!m) return null;
  const store=ratio(m.after,m.before), control=ratio(m.controlAfter,m.controlBefore);
  const effect=store!=null&&control!=null?(store-control)*100:null;
  const sufficient=effect!=null&&weeks>=4&&m.participants>=100;
  let verdict='Мало данных — повторить';
  if(sufficient) {
    if(effect<=0) verdict='Не работает — снять';
    else if(m.profitChange<0||m.romi<0) verdict='Работает частично — изменить';
    else if(effect>=m.threshold&&m.profitChange>=0&&(m.romi>0||(goal==='В'&&m.romi==null))) verdict='Работает — масштабировать';
    else verdict='Работает частично — изменить';
  }
  return {effect,store:store==null?null:100*(store-1),control:control==null?null:100*(control-1),verdict};
}

export function recommend(store, goal) {
  const unavailable = new Set((store.promos??[]).filter(p=>['Запущена','Идёт замер','Запланирована'].includes(p.status)||/снять|частично/i.test(p.verdict??'')).map(p=>p.mechanic));
  const order={А:['А1','А3','А2','А6','А7'],Б:['Б2','Б1','Б3','Б6'],В:['В8','В1','В5','В3']};
  const worst=(store.metrics??[]).filter(m=>m.goal===goal&&m.peer>0&&Number.isFinite(m.value)).sort((a,b)=>a.value/a.peer-b.value/b.peer)[0];
  return (order[goal]??[]).filter(id=>!unavailable.has(id)).slice(0,3).map(id => {
    const item=mechanics.find(m=>m.id===id);
    const estimate=store.estimates?.[id]??{};
    const gross=scale(estimate.revenue,store.margin);
    const profit=Number.isFinite(gross)&&Number.isFinite(estimate.cost)?gross-estimate.cost:null;
    const warnProfit=/1\+1|рыбный четверг/i.test(item.name+' '+(item.note??''));
    return {
      ...item,...estimate,
      profit,breakEven:ratio(estimate.cost,store.margin),
      problem:worst?`${worst.label}: ${num(worst.value)}${worst.unit} против ${num(worst.peer)}${worst.unit} у похожих точек`:item.when,
      evidence:item.note==='—'?'Гипотеза · данных сети мало':`Разбор сети: ${item.note}`,
      howWeCheck:'4 недели против «до» и контроля (20% / похожие точки / год назад)',
      steps:estimate.steps?.length?estimate.steps:(checklists[id]??[]),
      checklist:checklists[id]??estimate.steps??[],
      mark:warnProfit?'разбор сети · риск ВП':'гипотеза',
      warnProfit,
    };
  });
}
export function identifyGoal(store) {
  const comparable=store.metrics.filter(m=>!m.hidden&&m.peer>0&&Number.isFinite(m.value));
  if(!comparable.length) return null;
  const gaps=Object.keys(goals).map(goal=>{
    const group=comparable.filter(m=>m.goal===goal);
    return {goal,value:group.length?group.reduce((sum,m)=>sum+(m.value-m.peer)/m.peer,0)/group.length:null};
  }).filter(x=>x.value!=null).sort(titleCompare);
  return gaps[0]?.goal??null;
}
export function findPlatforms(store, type, budget=Infinity, platform='Все площадки') {
  const rows=(type==='groups'?store.groups:store.bloggers)??[];
  return rows.filter(x=>x.city?.toLowerCase()===store.city?.toLowerCase() && platforms.includes(x.platform)&&
    (platform==='Все площадки'||platform===x.platform)&&Number.isFinite(x.price)&&x.price<=budget&&
    (type!=='groups'||(Number.isFinite(x.days)&&x.days<=30))).map(x=>{
    const cpm=scale(ratio(x.price,x.views),1000);
    const fraud=x.fraud===true || (x.subs>0&&x.views/x.subs<.01);
    const rejected=type==='bloggers'&&(!Number.isFinite(x.adult)||x.adult<80);
    const score=cpm==null?null:Math.round(clamp(100-cpm/10)*.30+clamp(x.local??0)*.25+(fraud?0:x.fraud===false?100:50)*.15+clamp((x.engagement??0)*18)*.15+(x.past==null?50:clamp(50+x.past))*.15);
    const buyers=Number.isFinite(store.conversion) ? Math.round((x.views??0)*store.conversion) : null;
    const gross=scale(scale(buyers,store.revenuePerBuyer),store.margin);
    return {...x,cpm,fraud,rejected,score:rejected?null:score,buyers,cpa:ratio(x.price,buyers),projection:!rejected&&x.price>0&&gross!=null?100*(gross-x.price)/x.price:null};
  }).sort((a,b)=>(b.score??-1)-(a.score??-1)).slice(0,10);
}

const intentMap = [
  ['romi',/romi|роми|(?:^|[^а-яё])окуп|стоимость привлеч|листовк/i],
  ['push',/пуш|рассылк|обзвон|эффективност[ьи] пуш/i],
  ['funnel',/воронк|регистрац.{0,12}покуп|конверси.{0,12}постоян/i],
  ['ltv',/\bltv\b|lifetime|ценност[ьи] покупател|ltv\/cac|cac\b/i],
  ['social',/блогер|вконтакте|групп[ыу]|соцсет|ролик|площадк|промокод/i],
  ['journal',/журнал|результат акци|какие акции|рыбный четверг|1\s*\+\s*1/i],
  ['segments',/сегмент|потеряш|уснувш|вахтовик/i],
  ['bonus',/день рождения|дн[её]м рождения|(?:^|[^а-яё])др(?:$|[^а-яё])|бонусн.{0,5} программ|[1235]\s*% бонус/i],
  ['budget',/бюджет|сколько потрач/i],
  ['A',/нов[ыоаие]{1,3}\s+(?:клиент|покупател|карт)|привлечь|геосервис|новых|рейтинг|отзыв/i],
  ['B',/возврат|возвращ|повтор|частот|удерж|вернуть|отток/i],
  ['C',/средн|закуск|снек|литр|строк|сумм.{0,3} чек/i],
  ['diagnosis',/выручк|валов|состояние точки|диагностик|акци|показател|поднят|улучш|количество чеков/i],
];
export const intents=['romi','push','funnel','ltv','social','journal','segments','bonus','budget','A','B','C','diagnosis','unknown'];
export function classify(question) {
  return intentMap.find(([,pattern])=>pattern.test(question))?.[0]??'unknown';
}
const digital = /пуш|интернет|онлайн|соцсет|блогер|telegram|телеграм|вк|вконтакте|инстаграм|instagram|рассылк|дзен|rutube/iu;
export function answer(store,question,intent=classify(question)) {
  const out=(title,body,section,more={})=>({title,body,section,source:section?source:null,...more});
  if(/инстаграм|instagram/iu.test(question)&&/реклам|продвиж|размещ|пост/i.test(question)) return out('Размещение в Instagram исключено','По правилам сети для рекламных размещений используйте ВКонтакте, Telegram, Дзен или Rutube. Перед запуском подготовьте метку и ERID.','§ 9–10 · Каналы и ограничения',{tab:'social'});
  if(digital.test(question)&&onlineBlocked(question)) return out('Для этого канала нужны другие товары','По правилам сети пиво и его бренды исключены из онлайн-рекламы и пушей. Для размещения можно рассмотреть закуски, рыбу, кухню или бонусную карту.','§ 9–10 · Каналы и ограничения',{tab:'social'});
  const questionKey=question.toLowerCase();
  const requested=(/бонус.{0,8} дол|доля.{0,16}(?:бонус|лояльност|по карт)/.test(questionKey)?'cardShare':
    /списа.{0,20}бонус|бонус.{0,20}списа/.test(questionKey)?'bonusUsed':
    /процент скидки|% скидки/.test(questionKey)?'discountPct':
    /сколько (?:было )?чеков|чеков было|число чеков|количество чеков/.test(questionKey)?'checks':
    /средн(?:ий|его|ему) чек/.test(questionKey)?'check':
    /валовая прибыль|валовой прибыли/.test(questionKey)?'profit':
    /какая выручка|сколько выручки|выручка за/.test(questionKey)?'revenue':null);
  if(store.mcp&&requested&&!['romi','push','social','journal'].includes(intent)){
    const metric=store.metrics.find(m=>m.id===requested&&m.source==='PVBD MCP');
    const period=date(store.mcp.start)+' — '+date(store.mcp.end);
    if(!metric)return out('Показатель недоступен','В сохранённом отчёте PVBD MCP за '+period+' нет подтверждённого значения.','§ 4 · PVBD MCP');
    return out(metric.label,'Доступный срез PVBD MCP: '+period+'. '+num(metric.value,2)+(metric.unit?' '+metric.unit:'')+
      '. Покрытие '+metric.coverageDays+' из '+metric.expectedDays+' дн.'+(metric.coverage==='partial'?' Значение за неполный период.':'')+
      (/вчера|сегодня|прошл.{0,8} недел|прошл.{0,8} месяц|позавчера|\d{4}-\d{2}-\d{2}/.test(questionKey)?' Для указанного в вопросе периода здесь доступен только этот срез.':''),'§ 4 · PVBD MCP');
  }
  if(intent==='romi') {
    const list=store.campaigns??[];
    const item=list.find(x=>question.toLowerCase().includes(x.tag.toLowerCase())||question.toLowerCase().includes(x.name.toLowerCase()))??( /листов/i.test(question)?list.find(x=>/листов/i.test(x.name)):null);
    if(!item) return out('ROMI по валовой прибыли','ROMI = (валовая прибыль − вложения) / вложения × 100%. Откройте кампании, чтобы посмотреть расчёты за 7, 14 и 30 дней. Для новой кампании нужны вложения и метка.','§ 8 · ROMI кампаний',{tab:'romi'});
    const r=calcRomi(item);
    const values=windows.slice(1).map(d=>d+' дн. '+signed(r[d].value)).join(' · ');
    return out(item.name, 'Данные точки. Вложения '+money(r.cost)+', стоимость привлечения '+money(r.cpa)+'. За 30 дней выручка '+money(r[30].revenue)+', валовая прибыль '+money(r[30].profit,2)+'. ROMI: '+values+'. '+(r.payback===null?'Подтверждённого срока окупаемости пока нет.':r.payback===0?'Окупилась в день первой покупки.':'Окупилась за '+r.payback+' дн.'),'§ 8 · ROMI кампаний',{tab:'romi'});
  }
  if(intent==='push') {
    const rows=store.pushReports??[];
    if(rows.length){
      const last=rows[0];
      const reaction=last.reaction;
      return out('Эффективность пушей точки','По точке «'+store.name+'» в журнале '+num(rows.length)+' пуш(ей). Последний: «'+last.topic+'» · '+date(last.sentAt.slice(0,10))+'. '+(reaction?'Отклик '+percent(reaction.responseRate,1)+', вернулось потеряшек '+num(reaction.recoveredBuyers)+', действующих '+num(reaction.activeBuyers)+'. '+reaction.verdict+'. ':'')+'Откройте раздел «Пуши точки» для полной разбивки.','§ 7–8 · Пуши и KilBil',{tab:'pushes'});
    }
    return out('Черновик заявки на пуш','Проверьте согласия и сетевой календарь. Для кампании по базе оставьте 20% в контроле и не превышайте одно рекламное сообщение в неделю. Стоимость бонусов учитывайте по списанию.','§ 6, 8, 10 · Кампании по базе',{action:'push'});
  }
  if(intent==='funnel') {
    const f=store.analytics?.funnel;
    return out('Воронка новых покупателей',f?f.insight+' Общая конверсия регистрации → постоянный: '+percent(f.overall,1)+'.':'Когортные этапы N0–N4 ещё не загружены в витрину точки.','Методика KilBil · воронка',{tab:'funnel'});
  }
  if(intent==='ltv') {
    const l=store.analytics?.ltv;
    return out('LTV покупателя',l?l.insight:'Загрузите агрегаты LTV за 30/90/180/365 дней и CAC кампаний.','Методика KilBil · LTV',{tab:'ltv'});
  }
  if(intent==='social') {
    const best=findPlatforms(store,/блогер|ролик/i.test(question)?'bloggers':'groups')[0];
    return out('Локальные площадки для точки',best?.score!=null?best.name+' · '+best.platform+', '+money(best.price)+' за размещение, '+num(best.views)+' просмотров. Предложение: закуски, кухня или бонусная карта. Закрепите отдельный промокод, получите ERID и оцените ROMI через 30 дней.':'По этой точке нет подходящих площадок в реестре. Укажите город и загрузите статистику площадок.','§ 9 · Привлечение в соцсетях',{tab:'social'});
  }
  if(intent==='journal') {
    const item=(store.promos??[]).find(p=>/рыбный четверг|1\+1/.test(question.toLowerCase())&&question.toLowerCase().includes(p.name.toLowerCase().split(' −')[0].split(' на ')[0]));
    return out('Журнал акций точки',item?item.name+' · '+item.verdict+'. Изменение валовой прибыли '+money(item.net)+'. Рассмотрите другую механику из библиотеки.':'Записей в журнале: '+num(store.promos?.length??0)+'. Откройте акцию, чтобы увидеть базовый период, эффект и вердикт.','§ 7 · Журнал и замер',{tab:'journal'});
  }
  if(intent==='segments') return out('Сегменты покупателей',(store.segments??[]).map(s=>s.name+' — '+num(s.count)+' ('+percent(s.share)+' выручки)').join('\n')||'Сегменты за этот период не загружены.','§ 4 · Данные точки');
  if(intent==='bonus') return out('Правила бонусной программы','Регламент указывает приоритет действующей версии 1.0. Для дня рождения в ней указаны ×2 бонуса в неделю ДР, но в регламенте отмечено противоречие со старыми правилами. Перед запуском подтвердите действующую редакцию у маркетолога УК.','§ 3 · Приоритет базы знаний');
  if(intent==='budget') {
    const budget=scale(store.revenueMonth,store.budgetRate);
    return out('Бюджет маркетинга','Месячный план '+money(budget)+', учтено '+money(store.spent)+'. По регламенту ориентир — 1,5–2,5% выручки, в том числе 40% на работу с базой, 30% на локальное привлечение, 20% на стимулы, 10% на тесты.','§ 8 · Маркетинговый бюджет',{tab:'romi'});
  }
  if(intent==='diagnosis'&&/валовая прибыль|сколько чеков|чеков было|какая выручка|сколько выручки|доля чеков по карт/.test(question.toLowerCase())){
    const wanted=/валовая/.test(question)?['profit','profit8']:/выруч/.test(question)?['revenue','revenue8']:/по карт/.test(question)?['cardShare']:['checks'];
    const metric=store.metrics.find(m=>wanted.includes(m.id));
    if(metric) return out(metric.label, 'Данные точки на '+date(store.asOf)+'. Значение '+num(metric.value)+' '+metric.unit+'. Прошлый месяц '+num(metric.previous)+', прошлый год '+num(metric.year)+', похожие точки '+num(metric.peer)+'.','§ 4 · Витрина точки');
    return out('Значение пока недоступно','Показатель отсутствует в витрине точки.','§ 4 · Витрина точки');
  }
  const goal={A:'А',B:'Б',C:'В',diagnosis:identifyGoal(store)}[intent];
  if(goal) {
    const metrics=store.metrics.filter(m=>m.goal===goal&&!m.hidden);
    const worst=metrics.filter(m=>m.peer>0&&Number.isFinite(m.value)).sort((a,b)=>a.value/a.peer-b.value/b.peer)[0];
    const headline=worst&&worst.value<worst.peer?'Данные точки. Основное отставание — «'+worst.label.toLowerCase()+'»: '+num(worst.value)+worst.unit+' против '+num(worst.peer)+worst.unit+' у похожих точек.\n':'';
    return out(goals[goal],metrics.length?headline+metrics.map(m=>m.label+' — '+num(m.value)+m.unit+'; прошлый месяц '+num(m.previous)+', год назад '+num(m.year)+', похожие точки '+num(m.peer)+'.').join('\n'):'Данные точки для этого направления ещё не загружены.','§ 4–6 · Диагностика и библиотека',{recommendations:recommend(store,goal)});
  }
  return out('Не знаю','В доступной базе знаний и данных точки ответа нет. Уточните вопрос или обратитесь к маркетологу УК.',null);
}
export function searchKnowledge(q) {
  const words=q.toLowerCase().match(/[а-яёa-z0-9]{4,}/giu)??[];
  return knowledge.map(k=>({...k,score:words.filter(w=>(k.section+' '+k.text).toLowerCase().includes(w.slice(0,Math.max(4,w.length-2)))).length})).filter(k=>k.score).sort((a,b)=>b.score-a.score).slice(0,5);
}

export function changeStore(store, action, input) {
  const next=structuredClone(store);
  const budgetMax=scale(next.revenueMonth,.025);
  const id=()=>crypto.randomUUID();
  let note='';
  if(action==='promo') {
    const mechanic=mechanics.find(x=>x.id===input.mechanic);
    if(!mechanic) fail('Выберите механику из библиотеки.');
    if(next.promos.some(x=>x.mechanic===mechanic.id && (statuses.slice(0,3).includes(x.status)||/снять|частично/i.test(x.verdict??'')))) fail('Эта механика уже в плане, идёт или ранее не сработала.');
    const {start,end}=period(input);
    const cost=numeric(input.cost,'Затраты');
    const online=['А1','А7'].includes(mechanic.id);
    const conditions=required(input.conditions,'Условия',600);
    if(online&&onlineBlocked(conditions)) fail('Выберите предложение без рекламы пива.');
    const trackingTag=online?codeRequired(input.trackingTag):null;
    const beforeDays=Math.max(28,between(start,end));
    const baselineTo=next.asOf<start?next.asOf:addDays(start,-1);
    const startBaseline=addDays(start,-beforeDays);
    const baselineDays=(next.daily??[]).filter(x=>x.day>=startBaseline&&x.day<=baselineTo);
    const mcpRange=next.mcp?.start===startBaseline&&next.mcp?.end===baselineTo?next.mcp:null;
    const mcpRevenue=mcpRange?.metrics.find(x=>x.id==='revenue'&&x.coverage==='complete')?.value;
    const mcpChecks=mcpRange?.metrics.find(x=>x.id==='checks'&&x.coverage==='complete')?.value;
    const mcpComplete=Number.isFinite(mcpRevenue)&&Number.isFinite(mcpChecks);
    const available=next.demo&&next.asOf>=startBaseline&&baselineTo>=startBaseline||baselineDays.some(x=>Number.isFinite(x.revenue)&&Number.isFinite(x.checks))||Boolean(mcpRange?.metrics.length);
    const fullDaily=baselineDays.length===beforeDays&&baselineDays.every(x=>Number.isFinite(x.revenue)&&Number.isFinite(x.checks));
    const baseline={from:startBaseline,to:baselineTo,expectedTo:addDays(start,-1),snapshotDate:next.asOf,
      metrics:available&&next.demo?structuredClone(next.metrics):structuredClone(mcpRange?.metrics??[]),
      totals:baselineDays.length&&baselineDays.every(x=>Number.isFinite(x.revenue)&&Number.isFinite(x.checks))?{
        revenue:baselineDays.reduce((sum,x)=>sum+x.revenue,0),checks:baselineDays.reduce((sum,x)=>sum+x.checks,0),
      }:mcpComplete?{revenue:mcpRevenue,checks:mcpChecks}:null,complete:(fullDaily||mcpComplete)&&baselineTo===addDays(start,-1),available};
    if(!baseline.available&&!next.demo) fail('Нет базовых данных за период до старта. Загрузите дневную витрину точки.');
    if(baseline.to<baseline.from)baseline.to=null;
    next.promos.unshift({id:id(),mechanic:mechanic.id,name:mechanic.name,goal:mechanic.goal,start,end,status:statuses[0],
      cost,conditions,online,trackingTag,success:required(input.success,'Критерий успеха',260),
      baseline,measurements:[addDays(start,7),addDays(start,14)],final:addDays(end,mechanic.goal==='В'?1:31),
      effectText:baseline.complete?'База «до» зафиксирована':'Базовый снимок сохранён · период неполный',verdict:'—'});
    note=(budgetMax!=null&&Number.isFinite(next.spent)&&next.spent+cost>budgetMax?'План превышает 2,5% месячной выручки. ':'')+'Акция добавлена в журнал.';
  } else if(action==='promo-status'||action==='measure') {
    const p=next.promos.find(x=>x.id===input.id);
    if(!p) fail('Акция недоступна.');
    if(action==='promo-status') {
      const current=statuses.indexOf(p.status), target=statuses.indexOf(input.status);
      if(![...statuses.slice(current+1,4),...(current<3?[statuses[4]]:[])].includes(input.status)||target<0) fail('Этот переход статуса недоступен.');
      if(p.online&&[statuses[1],statuses[2],statuses[3]].includes(input.status)){
        const valid=[...next.codes,...next.campaigns].some(c=>c.tag===p.trackingTag&&c.erid);
        if(!valid)fail('Для запуска онлайн-акции зарегистрируйте метку и ERID в промокодах или ROMI.');
      }
      p.status=input.status;
      if(input.comment) p.comment=required(input.comment,'Комментарий',600);
    } else {
      if(p.status===statuses[0]||p.status===statuses[4]) fail('Замер доступен после запуска акции.');
      const m={label:required(input.label,'Показатель'),control:required(input.control,'Контроль'),
        before:numeric(input.before,'Точка до'),after:numeric(input.after,'Точка после'),
        controlBefore:numeric(input.controlBefore,'Контроль до'),controlAfter:numeric(input.controlAfter,'Контроль после'),
        participants:numeric(input.participants,'Участники',false,{integer:true}),
        profitChange:numeric(input.profitChange,'Изменение ВП',false,{signedValue:true}),
        romi:numeric(input.romi,'ROMI',true,{signedValue:true}),threshold:numeric(input.threshold,'Порог эффекта'),
        days:numeric(input.days,'Дней наблюдения',false,{integer:true,max:366})};
      const r=evaluatePromo(m,m.days/7,p.goal);
      p.measured=m;
      p.net=m.profitChange;
      p.effectText=signed(r.effect,' п.п.')+' · '+m.label;
      p.verdict=r.verdict;
      p.status=[statuses[1],statuses[2]].includes(p.status)?statuses[2]:p.status;
    }
    note='Журнал обновлён.';
  } else if(action==='campaign') {
    const existingCampaign=next.campaigns.find(x=>x.id===input.id);
    if(input.id&&!existingCampaign) fail('Кампания недоступна.');
    const {start,end}=period(input), tag=codeRequired(input.tag);
    const channel=required(input.channel,'Канал'), name=required(input.name,'Кампания');
    if(!['Офлайн','Пуш',...platforms].includes(channel)) fail('Выберите разрешённый канал.');
    if(channel!=='Офлайн'&&onlineBlocked(name+' '+clean(input.offer))) fail('По правилам сети в этом канале используйте предложение без рекламы пива.');
    if(next.campaigns.some(x=>x.id!==input.id&&x.tag===tag)) fail('Эта метка уже используется в кампании.');
    const existing=input.existing===true||input.existing==='on'||channel==='Пуш';
    const erid=clean(input.erid);
    const tracking=next.codes.find(x=>x.tag===tag);
    const campaign={id:existingCampaign?.id??id(),name,offer:clean(input.offer).slice(0,600),start,end,tag,channel,
      existing,erid,margin:existingCampaign?existingCampaign.margin:next.margin,launched:Boolean(existingCampaign?.launched)};
    if(input.launch===true||input.launch==='on') {
      if(platforms.includes(channel)&&!erid&&!tracking?.erid) fail('Перед запуском добавьте ERID.');
      campaign.launched=true;
    }
    if(campaign.launched&&platforms.includes(channel)&&!erid&&!tracking?.erid) fail('Для запущенной кампании нужен ERID.');
    for(const k of ['materials','work','product','other']) campaign[k]=numeric(input[k],k,true)??0;
    for(const k of ['reach','buyers','returns','activations']) campaign[k]=numeric(input[k],k,true,{integer:true});
    if(campaign.returns!=null&&campaign.buyers!=null&&campaign.returns>campaign.buyers) fail('Повторных покупателей больше, чем привлечённых.');
    if(existing) {
      campaign.treatmentSize=numeric(input.treatmentSize,'Группа кампании',true,{integer:true});
      campaign.controlSize=numeric(input.controlSize,'Контрольная группа',true,{integer:true});
      if(campaign.launched&&!(campaign.treatmentSize>0&&campaign.controlSize>0&&campaign.controlSize/(campaign.controlSize+campaign.treatmentSize)>=.2)) fail('Для запуска оставьте не менее 20% покупателей в контроле.');
    }
    for(const d of windows){
      campaign['rev'+d]=numeric(input['rev'+d],'Выручка за '+d+' дн.',true);
      if(existing) campaign['ctrl'+d]=numeric(input['ctrl'+d],'Контроль за '+d+' дн.',true);
    }
    if(existingCampaign) next.campaigns[next.campaigns.indexOf(existingCampaign)]=campaign;
    else next.campaigns.unshift(campaign);
    const added=calcRomi(campaign).cost-(existingCampaign?calcRomi(existingCampaign).cost:0);
    note=(budgetMax!=null&&Number.isFinite(next.spent)&&next.spent+Math.max(0,added)>budgetMax?'План превышает 2,5% месячной выручки. ':'')+'Кампания сохранена.';
  } else if(action==='code') {
    const prev=next.codes.find(x=>x.id===input.id);
    if(input.id&&!prev) fail('Промокод недоступен.');
    const {start,end}=period(input),tag=codeRequired(input.tag);
    if(between(start,end)<14||between(start,end)>30) fail('Срок промокода — от 14 до 30 дней.');
    if(next.codes.some(x=>x.id!==prev?.id&&x.tag===tag)) fail('Этот промокод уже закреплён за размещением.');
    const placement=required(input.placement,'Площадка'),offer=required(input.offer,'Предложение',400);
    if(/instagram|инстаграм/i.test(placement)||onlineBlocked(offer)) fail('Выберите разрешённую площадку и предложение без рекламы пива.');
    const erid=clean(input.erid), status=input.status||statuses[0];
    if(!statuses.includes(status)) fail('Выберите статус.');
    if(status===statuses[1]&&!erid&&!prev?.offline) fail('Для запуска размещения укажите ERID.');
    const code={id:prev?.id??id(),tag,start,end,placement,offer,erid,status,offline:prev?.offline??false};
    if(prev) next.codes[next.codes.indexOf(prev)]=code;
    else next.codes.unshift(code);
    note='Промокод и черновик настройки сохранены.';
  } else {
    fail('Действие недоступно.');
  }
  return {store:next,note};
}

export function monthlyReport(store,month) {
  const promos=store.promos.filter(p=>p.end.startsWith(month)||p.start.startsWith(month));
  const campaigns=store.campaigns.filter(c=>c.start.startsWith(month)||c.end.startsWith(month));
  const measured=campaigns.map(calcRomi).filter(r=>r[30].value!=null);
  const cost=measured.reduce((sum,r)=>sum+r.cost,0), profit=measured.reduce((sum,r)=>sum+r[30].profit,0);
  return {month,promos:promos.length,campaigns:campaigns.length,verified:measured.length,romi:cost>0?(profit-cost)/cost*100:null,
    successful:promos.filter(p=>p.verdict==='Работает — масштабировать').map(p=>p.name),
    due:store.promos.filter(p=>p.status===statuses[1]||p.status===statuses[2]).flatMap(p=>[...(p.measurements??[]),p.final].filter(d=>d&&d<=store.asOf&&d.startsWith(month)).map(day=>({name:p.name,day})))};
}

/** Сводка каналов привлечения по CPA и ROMI 30 (§8). */
export function compareChannels(store) {
  const rows=(store.campaigns??[]).map(c=>{
    const r=calcRomi(c);
    return {
      id:c.id,name:c.name,channel:c.channel,tag:c.tag,
      cost:r.cost,cpa:r.cpa,retention:r.retention,
      romi30:r[30]?.value??null,buyers:c.buyers??null,
    };
  });
  const byChannel={};
  for(const row of rows){
    const key=row.channel||'Прочее';
    byChannel[key]??={channel:key,campaigns:0,cost:0,buyers:0,returns:0,romiSamples:[]};
    const bucket=byChannel[key];
    bucket.campaigns+=1;
    bucket.cost+=row.cost||0;
    bucket.buyers+=row.buyers||0;
    if(Number.isFinite(row.retention)&&Number.isFinite(row.buyers))bucket.returns+=row.buyers*row.retention/100;
    if(Number.isFinite(row.romi30))bucket.romiSamples.push(row.romi30);
  }
  const channels=Object.values(byChannel).map(b=>({
    channel:b.channel,
    campaigns:b.campaigns,
    cost:b.cost,
    buyers:b.buyers||null,
    cpa:b.buyers>0?b.cost/b.buyers:null,
    retention30:b.buyers>0?100*b.returns/b.buyers:null,
    avgRomi30:b.romiSamples.length?b.romiSamples.reduce((s,v)=>s+v,0)/b.romiSamples.length:null,
  })).sort((a,b)=>(a.cpa??Infinity)-(b.cpa??Infinity));
  return {
    channels,
    bestCpa:channels.find(c=>c.cpa!=null)??null,
    document:'§ 8 · Сравнение каналов привлечения',
  };
}

/** Бюджет 40/30/20/10 (§8). */
export function budgetMix(store) {
  const plan=Number.isFinite(store.revenueMonth)&&Number.isFinite(store.budgetRate)
    ?store.revenueMonth*store.budgetRate:null;
  const buckets={
    acquisition:{label:'Привлечение (40%)',share:0.4,spent:0},
    retention:{label:'Удержание (30%)',share:0.3,spent:0},
    check:{label:'Средний чек (20%)',share:0.2,spent:0},
    test:{label:'Тесты (10%)',share:0.1,spent:0},
  };
  for(const p of store.promos??[]){
    const key=p.goal==='А'?'acquisition':p.goal==='Б'?'retention':p.goal==='В'?'check':'test';
    buckets[key].spent+=Number(p.cost)||0;
  }
  for(const c of store.campaigns??[]){
    const cost=['materials','work','product','other'].reduce((s,k)=>s+(Number(c[k])||0),0);
    const key=c.channel==='Пуш'||c.existing?'retention'
      :['ВКонтакте','Telegram','Дзен','Rutube'].includes(c.channel)?'acquisition':'test';
    buckets[key].spent+=cost;
  }
  const spent=Object.values(buckets).reduce((s,b)=>s+b.spent,0);
  return {
    plan,spent,rate:store.budgetRate??null,revenueMonth:store.revenueMonth??null,
    overPlan:plan!=null?spent>plan:null,
    overHardCap:plan!=null&&store.revenueMonth?spent>store.revenueMonth*0.025:null,
    buckets:Object.entries(buckets).map(([id,b])=>({
      id,label:b.label,share:b.share,
      plan:plan!=null?plan*b.share:null,
      spent:b.spent,
      gap:plan!=null?plan*b.share-b.spent:null,
    })),
    document:'§ 8 · Бюджет 40/30/20/10',
  };
}

/** Расширенный месячный отчёт с нарративом для партнёра/УК. */
export function monthlyReportRich(store,month) {
  const ym=month||store.asOf?.slice(0,7);
  const base=monthlyReport(store,ym);
  const promos=(store.promos??[]).filter(p=>(p.start||'').startsWith(ym)||(p.end||'').startsWith(ym));
  const campaigns=(store.campaigns??[]).filter(c=>(c.start||'').startsWith(ym)||(c.end||'').startsWith(ym));
  const successful=promos.filter(p=>/масштабировать/i.test(p.verdict||''));
  const failed=promos.filter(p=>/снять|не работает/i.test(p.verdict||''));
  const measuring=promos.filter(p=>p.status==='Идёт замер');
  const romiRows=campaigns.map(c=>({name:c.name,channel:c.channel,...calcRomi(c)}));
  const totalCost=romiRows.reduce((s,r)=>s+(r.cost||0),0);
  const totalProfit=romiRows.reduce((s,r)=>s+(r[30]?.profit||0),0);
  const narrative=[
    `Месяц ${ym}: акций ${promos.length}, рекламных кампаний ${campaigns.length}.`,
    successful.length?`Масштабировать: ${successful.map(p=>p.name).join(', ')}.`:'Пока нет акций со вердиктом «масштабировать».',
    failed.length?`Снять или пересмотреть: ${failed.map(p=>p.name).join(', ')}.`:null,
    measuring.length?`Идёт замер: ${measuring.map(p=>p.name).join(', ')}.`:null,
    romiRows.length
      ?`ROMI рекламы за 30 дней: вложено ${money(totalCost)}, ВП ${money(totalProfit)}, сводный ROMI ${signed(totalCost?100*(totalProfit-totalCost)/totalCost:null)}.`
      :'Рекламных кампаний в месяце нет.',
    'Следующий шаг: закрыть замеры «после», проверить ERID у онлайн-размещений и не превышать 2,5% выручки.',
  ].filter(Boolean).join('\n');
  return {
    ...base,month:ym,
    successful:successful.map(p=>p.name),
    failed:failed.map(p=>p.name),
    measuring:measuring.map(p=>p.name),
    romiNet:totalCost?100*(totalProfit-totalCost)/totalCost:null,
    narrative,
    document:'§ 5 / § 7 · Месячный отчёт',
  };
}
