import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../public/data.js';
import {answer,calcRomi,changeStore,evaluatePromo,findPlatforms,monthlyReport} from '../public/core.js';

const scenarios=[
  ['Как поднять выручку?','Средний чек и строки','31%'],
  ['Почему упал средний чек?','Средний чек и строки','640'],
  ['Как увеличить долю чеков с закуской?','Средний чек и строки','46%'],
  ['Как привлечь новых покупателей?','Новые покупатели','96'],
  ['Новые карты за месяц','Новые покупатели','96'],
  ['Как улучшить рейтинг?','Новые покупатели','4,5'],
  ['Как вернуть постоянных покупателей?','Возвращаемость','186'],
  ['Как увеличить частоту покупок?','Возвращаемость','2,4'],
  ['Какие сегменты есть?','Сегменты покупателей','Вахтовики'],
  ['Какая выручка за 8 недель?','Выручка за 8 недель','3 872 000'],
  ['Какая валовая прибыль?','Валовая прибыль за 8 недель','1 471 360'],
  ['Какой у нас маркетинговый бюджет?','Бюджет маркетинга','30 000'],
  ['Посчитай ROMI листовок','Листовки у магазина','+86,6%'],
  ['Как считается ROMI?','ROMI по валовой прибыли','× 100%'],
  ['Покажи журнал','Журнал акций точки','6'],
  ['Есть ли смысл повторять рыбный четверг?','Журнал акций точки','5 800'],
  ['Подготовь пуш на закуски','Черновик заявки на пуш','20%'],
  ['Найди блогера в нашем городе','Локальные площадки для точки','просмотров' ],
  ['Запусти рекламу пива в Telegram','Для этого канала нужны другие товары','исключены'],
  ['Можно разместить рекламу в Instagram?','Размещение в Instagram исключено','ERID'],
];
for(const [question,title,part] of scenarios)test(question,()=>{
  const result=answer(demo,question);
  assert.equal(result.title,title);
  assert.ok(result.body.includes(part),result.body);
  assert.match(result.source,/09\.11\.2026/);
});
test('Вне базы агент сообщает об отсутствии ответа',()=>{
  assert.equal(answer(demo,'Сколько спутников у Нептуна?').title,'Не знаю');
});
test('ROMI кампании и контроль с нормированием по размеру группы',()=>{
  const values=demo.campaigns.map(c=>Math.round(calcRomi(c)[30].value));
  assert.deepEqual(values,[87,48,-22,198]);
  const c={materials:100,margin:.5,existing:true,treatmentSize:80,controlSize:20,rev7:900,ctrl7:100};
  assert.equal(calcRomi(c)[7].value,150);
  assert.equal(calcRomi({...c,controlSize:0})[7].value,null);
});
test('Замер эффекта использует изменение относительно контроля и порог выборки',()=>{
  const m={before:100,after:110,controlBefore:100,controlAfter:105,participants:110,profitChange:500,romi:20,threshold:3};
  assert.equal(Math.round(evaluatePromo(m,4,'А').effect),5);
  assert.match(evaluatePromo(m,4,'А').verdict,/масштабировать/);
  assert.match(evaluatePromo({...m,participants:99},4,'А').verdict,/Мало данных/);
});
test('Запланированная акция получает неизменяемый снимок до старта',()=>{
  const s=changeStore(demo,'promo',{mechanic:'В1',start:'2026-11-10',end:'2026-12-07',cost:1200,conditions:'Выкладка снеков',success:'+5% чеков'}).store;
  assert.equal(s.promos[0].baseline.to,'2026-11-09');
  assert.equal(s.promos[0].baseline.from,'2026-10-13');
  assert.equal(s.promos[0].baseline.metrics[0].value,96);
  assert.equal(demo.promos.length,6);
  assert.throws(()=>changeStore(s,'promo',{mechanic:'В1'}),/уже в плане/);
});
test('Нельзя запустить онлайн-кампанию без ERID, дубль кода или интернет-рекламу пива',()=>{
  const campaign={name:'Реклама кухни',channel:'ВКонтакте',tag:'UFA-KITCHEN',start:'2026-11-10',end:'2026-11-25',launch:true};
  assert.throws(()=>changeStore(demo,'campaign',campaign),/ERID/);
  assert.throws(()=>changeStore(demo,'campaign',{...campaign,name:'Реклама пива',erid:'1'}),/без рекламы пива/);
  const updated=changeStore(demo,'campaign',{...campaign,erid:'TOKEN-123'}).store;
  assert.throws(()=>changeStore(updated,'campaign',{...campaign,erid:'TOKEN-456'}),/уже используется/);
});
test('Промокод ожидает маркировку, блогер с 22% аудитории младше 18 отсеян',()=>{
  assert.ok(findPlatforms(demo,'bloggers').find(x=>x.name==='Тимур').rejected);
  const code={placement:'ВКонтакте',offer:'Снеки',tag:'UFA-SNACKS',start:'2026-11-10',end:'2026-11-23',status:'Запущена'};
  assert.throws(()=>changeStore(demo,'code',code),/ERID/);
  assert.equal(changeStore(demo,'code',{...code,erid:'TOKEN'}).store.codes[0].status,'Запущена');
});
test('Отчёт за октябрь суммирует только кампании месяца',()=>{
  assert.deepEqual([monthlyReport(demo,'2026-10').campaigns,monthlyReport(demo,'2026-10').verified],[4,4]);
});
