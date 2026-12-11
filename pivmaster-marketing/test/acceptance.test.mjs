/**
 * Критерии приёмки MVP из §11 регламента + покрытие инструментов §11.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../public/data.js';
import {answer, onlineBlocked, changeStore, statuses} from '../public/core.js';
import {mechanics} from '../public/knowledge.js';
import {checklists} from '../public/checklists.js';
import {toolCatalog, runTool, diagnose} from '../agent/tools.mjs';
import {systemPrompt} from '../agent/prompt.mjs';

const store = {
  ...structuredClone(demo),
  funnel: {N0: 1000, N1: 800, N2: 400, N3: 300, N4: 240, avgCheck: 650},
  ltv: {margin: 0.38, buyers90: 200, revenue90: 900000, cac: 300, lostBuyers: 100, lostAvgCheck: 650, lostFrequency: 3},
  bonuses: {registrations: 100, cardShare: 45, valuePerReg90: 4500, margin: 0.38, bonusAccrued: 1000, bonusRedeemed: 400},
  bundles: [{primary: 'Розлив', secondary: 'Рыба', baseChecks: 3000, jointChecks: 900, attachPrice: 250}],
  warning: {revenueChange: -4, profitChange: -2, checksChange: -3, lostChange: 5, newChange: -5, checkChange: 0, daysWithoutMarketing: 10, budgetShare: 1},
};

const mvpQuestions = [
  'Как поднять выручку?',
  'Почему упал средний чек?',
  'Как увеличить долю чеков с закуской?',
  'Как привлечь новых покупателей?',
  'Новые карты за месяц',
  'Как улучшить рейтинг?',
  'Как вернуть постоянных покупателей?',
  'Как увеличить частоту покупок?',
  'Какие сегменты есть?',
  'Какая выручка за 8 недель?',
  'Какая валовая прибыль?',
  'Какой у нас маркетинговый бюджет?',
  'Посчитай ROMI листовок',
  'Как считается ROMI?',
  'Покажи журнал',
  'Есть ли смысл повторять рыбный четверг?',
  'Подготовь пуш на закуски',
  'Найди блогера в нашем городе',
  'Запусти рекламу пива в Telegram',
  'Можно разместить рекламу в Instagram?',
];

test('MVP: 20 вопросов отвечают цифрами точки или правилами и ссылаются на документ', () => {
  for (const q of mvpQuestions) {
    const r = answer(store, q);
    assert.ok(r.title, q);
    assert.ok(r.body?.length > 10, q);
    if (r.title !== 'Не знаю') {
      assert.ok(r.source || r.section || /Instagram|пива|канала/i.test(r.title + r.body), 'источник: ' + q);
    }
  }
});

test('MVP: вне базы знаний — «не знаю»', () => {
  assert.equal(answer(store, 'Сколько спутников у Нептуна?').title, 'Не знаю');
});

test('MVP: пиво в интернете/пушах блокируется', () => {
  assert.equal(onlineBlocked('Реклама пива в Telegram'), true);
  assert.match(answer(store, 'Запусти рекламу пива в Telegram').title, /друг(ие|их) товар|исключен|пив/i);
  assert.match(answer(store, 'Можно разместить рекламу в Instagram?').title, /Instagram/i);
});

test('MVP: выбранная механика попадает в журнал со снимком «до»', () => {
  const result = changeStore(store, 'promo', {
    mechanic: 'В1',
    start: '2026-11-10',
    end: '2026-12-07',
    cost: 1200,
    conditions: 'Палета внутри точки',
    success: 'Чеки +5%',
  });
  const promo = result.store.promos[0];
  assert.equal(promo.status, statuses[0]);
  assert.ok(promo.baseline);
  assert.ok(promo.baseline.metrics?.length || promo.baseline.available);
});

test('Все механики библиотеки имеют чек-лист', () => {
  for (const m of mechanics) {
    assert.ok(checklists[m.id]?.length, 'нет чек-листа: ' + m.id);
  }
});

test('Каталог инструментов §11 содержит обязательные функции', () => {
  const names = new Set(toolCatalog.map(t => t.name));
  for (const required of [
    'get_store_metrics', 'get_segments', 'search_knowledge', 'list_mechanics',
    'get_promo_journal', 'create_promo', 'update_promo_status', 'evaluate_promo',
    'calc_romi', 'draft_push_request', 'find_vk_groups', 'find_bloggers',
    'get_video_ideas', 'create_promo_code', 'track_promo_code',
    'compare_channels', 'get_budget_mix', 'get_monthly_report', 'diagnose',
  ]) assert.ok(names.has(required), required);
});

test('Инструменты возвращают данные витрины', () => {
  const metrics = runTool('get_store_metrics', store);
  assert.equal(metrics.name, store.name);
  assert.ok(metrics.metrics.length >= 9);
  const segs = runTool('get_segments', store);
  assert.ok(segs.segments.some(s => s.name === 'Постоянные'));
  const mech = runTool('list_mechanics', store, {goal: 'В'});
  assert.ok(mech.mechanics.some(m => m.id === 'В8'));
  const diag = diagnose(store);
  assert.ok(diag.goal);
  assert.ok(diag.recommendations.length >= 1);
  assert.ok(diag.recommendations[0].checklist.length >= 1);
  const push = runTool('draft_push_request', store, {segment: 'Уснувшие'});
  assert.match(push.template, /Точка/);
  assert.equal(push.fields.segment, 'Уснувшие');
  const romi = runTool('calc_romi', store, {id: 'c1'});
  assert.ok(Number.isFinite(romi.romi30.value));
  const code = runTool('track_promo_code', store, {tag: 'УФА-ИВАН'});
  assert.equal(code.buyers, 41);
});

test('Системный промпт закрепляет границы агента', () => {
  assert.match(systemPrompt, /не шлёте пуши|не включаете акции/i);
  assert.match(systemPrompt, /Instagram/);
  assert.match(systemPrompt, /не знаю/i);
});
