/**
 * Планировщик: peer-медианы, notices, автозамер.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {demo} from '../public/data.js';

const dir = mkdtempSync(join(tmpdir(), 'pivmaster-schedule-'));
process.env.MARKETING_DB = join(dir, 'db.sqlite');

const {saveStore, readStore, applyPeerMedians, runSchedule, notices, allStores} = await import('../storage.mjs');

test('applyPeerMedians заполняет peer у похожих точек', () => {
  const a = structuredClone(demo);
  a.id = 'peer-a';
  a.name = 'A';
  a.city = 'Уфа';
  a.revenueMonth = 1_000_000;
  a.metrics = a.metrics.map(m => ({...m, peer: undefined}));

  const b = structuredClone(demo);
  b.id = 'peer-b';
  b.name = 'B';
  b.city = 'Уфа';
  b.revenueMonth = 1_050_000;
  b.metrics = b.metrics.map(m => ({...m, peer: undefined, value: (m.value ?? 10) * 1.1}));

  saveStore(a);
  saveStore(b);
  const changed = applyPeerMedians(allStores().filter(s => s.id.startsWith('peer-')));
  assert.ok(changed >= 1);
  const refreshed = readStore('peer-a');
  assert.ok(refreshed.metrics.some(m => Number.isFinite(m.peer)));
});

test('runSchedule пишет notices и может автозамерить', () => {
  const store = structuredClone(demo);
  store.id = 'sched-1';
  store.asOf = '2026-11-09';
  store.promos = [{
    id: 'auto-1',
    name: 'Тест автозамера',
    mechanic: 'В1',
    goal: 'В',
    start: '2026-10-01',
    end: '2026-10-28',
    status: 'Идёт замер',
    cost: 1000,
    measurements: ['2026-11-01'],
    final: '2026-11-08',
    baseline: {from: '2026-09-01', to: '2026-09-28', totals: {checks: 100, revenue: 70000}, complete: true},
    measured: null,
  }];
  saveStore(store);
  const result = runSchedule('2026-11-09');
  assert.ok(result.notices >= 1);
  const notes = notices('sched-1');
  assert.ok(notes.length >= 1);
  assert.ok(notes.some(n => /замер|предупрежд|Отчёт/i.test(n.text)));
});

test('очистка временной БД', () => {
  rmSync(dir, {recursive: true, force: true});
  assert.ok(true);
});
