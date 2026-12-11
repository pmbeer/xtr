import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFunnel, buildLtv, buildBonusEconomics, buildBundles, evaluateEarlyWarning,
  classifyPushTheme, summarizePushReaction, buildNetworkBonuses,
} from '../public/analytics.js';
import {summarize} from '../push.mjs';
import {readFile} from 'node:fs/promises';

test('Воронка считает потери на этапе 1→2', () => {
  const funnel = buildFunnel({N0: 1000, N1: 800, N2: 400, N3: 300, N4: 240, avgCheck: 650});
  assert.equal(funnel.stages[2].drop, 400);
  assert.equal(Math.round(funnel.stages[2].dropPct), 50);
  assert.equal(funnel.bottleneck.id, 'N2');
  assert.match(funnel.insight, /Вторая покупка/i);
});

test('LTV/CAC и допустимый CAC', () => {
  const ltv = buildLtv({
    margin: 0.38, buyers90: 200, revenue90: 900000, cac: 300, targetLtvCac: 3,
    lostBuyers: 100, lostAvgCheck: 650, lostFrequency: 3,
  });
  assert.equal(Math.round(ltv.windows[90].avgRevenue), 4500);
  assert.equal(Math.round(ltv.ltvCac * 100) / 100, 5.7);
  assert.match(ltv.band, /Высокая/);
  assert.equal(ltv.lost.monthRevenue, 195000);
});

test('Бонусная экономика точки', () => {
  const b = buildBonusEconomics({
    registrations: 100, cardShare: 45, avgCheckCard: 750, avgCheckNoCard: 550,
    valuePerReg90: 4500, margin: 0.38, targetRegistrations: 150,
    bonusAccrued: 1000, bonusRedeemed: 400,
  });
  assert.equal(Math.round(b.checkGap * 10) / 10, 36.4);
  assert.equal(b.potential.extraRegs, 50);
  assert.equal(b.potential.extraRevenue, 225000);
});

test('Товарные связки считают потенциал', () => {
  const bundles = buildBundles([
    {primary: 'Розлив', secondary: 'Рыба', baseChecks: 3500, jointChecks: 630, attachPrice: 250, attachMargin: 0.4},
  ], {targetShare: 30});
  assert.equal(bundles.pairs[0].potentialSales, 420);
  assert.equal(bundles.pairs[0].potentialRevenue, 105000);
});

test('Раннее предупреждение красит точку в красный', () => {
  const w = evaluateEarlyWarning({
    storeName: 'Михайловка', revenueChange: -16, profitChange: -12, checksChange: -18,
    lostChange: 23, newChange: -25, daysWithoutMarketing: 45, budgetShare: 0.4, revenueLoss: 400000,
  });
  assert.equal(w.zone, 'red');
  assert.ok(w.signals.some(s => s.level === 'red'));
});

test('Тема пуша и реакция', () => {
  assert.equal(classifyPushTheme('Рыбный четверг', 'Скидка на рыбу').id, 'fish_thursday');
  assert.equal(classifyPushTheme('1+1 на снеки', '').id, 'one_plus_one');
  const reaction = summarizePushReaction({
    topic: '300 бонусов', message: 'вернитесь', cost: 1000,
    groups: {
      active: {recipients: 10, buyers: 4, checks: 5, offerBuyers: 2},
      inactive: {recipients: 10, buyers: 3, checks: 4, offerBuyers: 2},
      unknown: {recipients: 0, buyers: 0, checks: 0, offerBuyers: 0},
    },
  });
  assert.equal(reaction.buyers, 7);
  assert.equal(reaction.recoveredBuyers, 3);
  assert.ok(reaction.responseRate > 30);
});

test('Импорт пушей Буздяка строит отчёт с темами', async () => {
  const payload = JSON.parse(await readFile(new URL('../examples/push-buzdyak.json', import.meta.url), 'utf8'));
  const stores = summarize(payload);
  assert.ok(stores.buzdyak.length >= 4);
  assert.equal(stores.buzdyak[0].theme, 'fish_thursday');
  assert.ok(stores.buzdyak[0].reaction.verdict);
});

test('Сетевые бонусы агрегируют точки', () => {
  const net = buildNetworkBonuses([
    {id: 'a', name: 'A', analytics: {bonuses: {registrations: 100, cardShare: 45, bonus: {balance: 10, accrued: 100, redeemed: 40}}}},
    {id: 'b', name: 'B', analytics: {bonuses: {registrations: 50, cardShare: 27, bonus: {balance: 5, accrued: 50, redeemed: 30}}}},
  ]);
  assert.equal(net.totals.registrations, 150);
  assert.equal(net.totals.balance, 15);
  assert.equal(net.byStore[0].name, 'B');
});
