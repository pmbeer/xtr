/**
 * Заземлённый чат §11, каналы/бюджет, пиры и автозамер.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo} from '../public/data.js';
import {budgetMix, compareChannels, monthlyReportRich} from '../public/core.js';
import {runTool} from '../agent/tools.mjs';
import {groundedReply} from '../agent/chat.mjs';

const store = structuredClone(demo);

test('compareChannels и budgetMix считают срез кампаний', () => {
  const channels = compareChannels(store);
  assert.ok(channels.channels.length >= 1);
  assert.ok(channels.bestCpa?.channel);
  const mix = budgetMix(store);
  assert.equal(mix.buckets.length, 4);
  assert.ok(Number.isFinite(mix.plan));
  assert.ok(mix.buckets.every(b => b.share > 0));
});

test('get_budget_mix / compare_channels / get_monthly_report через runTool', () => {
  const mix = runTool('get_budget_mix', store);
  assert.equal(mix.document.includes('40/30/20/10'), true);
  const channels = runTool('compare_channels', store);
  assert.ok(channels.channels.length);
  const report = runTool('get_monthly_report', store, {month: '2026-10'});
  assert.match(report.narrative, /Месяц 2026-10/);
  assert.ok(report.promos >= 1);
});

test('groundedReply вызывает инструменты и помечает grounded', () => {
  const diagnosis = groundedReply(store, 'Как поднять выручку?');
  assert.equal(diagnosis.grounded, true);
  assert.ok(diagnosis.toolsUsed.some(t => t.tool === 'diagnose' && t.ok));
  assert.ok(diagnosis.recommendations?.length >= 1);

  const budget = groundedReply(store, 'Какой у нас маркетинговый бюджет?');
  assert.ok(budget.toolsUsed.some(t => t.tool === 'get_budget_mix' && t.ok));
  assert.match(budget.body, /План|бюджет|40%/i);

  const romi = groundedReply(store, 'Посчитай ROMI листовок');
  assert.ok(romi.toolsUsed.some(t => t.tool === 'calc_romi' || t.tool === 'compare_channels'));
});

test('monthlyReportRich включает нарратив и вердикты', () => {
  const report = monthlyReportRich(store, '2026-10');
  assert.ok(report.narrative.includes('Месяц 2026-10'));
  assert.ok(Array.isArray(report.successful));
});
