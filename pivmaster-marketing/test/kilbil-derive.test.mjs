import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deriveAnalyticsFromMetrics, applyDerivedAnalytics} from '../kilbil-sync.mjs';

test('deriveAnalyticsFromMetrics строит воронку и LTV из показателей витрины', () => {
  const derived = deriveAnalyticsFromMetrics({
    asOf: '2026-12-05',
    margin: 0.38,
    spent: 15000,
    revenueMonth: 2000000,
    budgetRate: 0.02,
    metrics: [
      {id: 'new', value: 100, previous: 90},
      {id: 'return30', value: 40},
      {id: 'frequency', value: 2.5},
      {id: 'retention', value: 50},
      {id: 'check', value: 700},
      {id: 'atRisk', value: 120},
      {id: 'cardShare', value: 42},
      {id: 'bonusUsed', value: 8000},
    ],
  });
  assert.equal(derived.funnel.N0, 100);
  assert.ok(derived.funnel.estimated);
  assert.ok(derived.ltv.buyers90 > 0);
  assert.equal(derived.bonuses.cardShare, 42);
  assert.ok(derived.warning);
});

test('applyDerivedAnalytics не затирает готовый funnel и добавляет программы KilBil', () => {
  const store = applyDerivedAnalytics({
    id: 'x',
    funnel: {N0: 10, N1: 8, N2: 5, N3: 4, N4: 3},
    metrics: [{id: 'new', value: 100}],
  }, {
    connected: true,
    syncedAt: '2026-12-05T00:00:00Z',
    programs: [{id: '1', name: 'Бонусная', type: 'Бонусная', bonus_percent: '2', discount_percent: '0', is_default: 't'}],
    tags: [],
    tagGroups: [],
  });
  assert.equal(store.funnel.N0, 10);
  assert.equal(store.kilbil.connected, true);
});
