import {readFile, mkdir, writeFile, rename, rm} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importFeed, readStore, allStores, runSchedule, applyPeerMedians} from './storage.mjs';
import {db} from './storage.mjs';
import {summarize, reportFile} from './push.mjs';
import {demo} from './public/data.js';

const root = dirname(fileURLToPath(import.meta.url));
process.env.MARKETING_DEMO ??= '1';

const feed = JSON.parse(await readFile(resolve(root, 'examples/demo-feed.json'), 'utf8'));
const push = JSON.parse(await readFile(resolve(root, 'examples/push-buzdyak.json'), 'utf8'));

/** Полная точка Уфа из PDF-макетов + аналитика из demo-feed. */
const ufaFeed = feed.stores.find(s => s.id === 'ufa-demo') ?? {};
const ufa = {
  ...ufaFeed,
  ...demo,
  id: 'ufa-demo',
  demo: true,
  funnel: ufaFeed.funnel,
  ltv: ufaFeed.ltv,
  bonuses: ufaFeed.bonuses,
  bundles: ufaFeed.bundles,
  warning: ufaFeed.warning,
  holidays: ['2026-11-04'],
  forbiddenDays: [],
};

const storesPayload = {
  stores: [
    ufa,
    ...feed.stores.filter(s => s.id !== 'ufa-demo'),
  ],
};

const ids = importFeed(storesPayload);

/** Журнал / кампании / промокоды demo не приходят из витрины — дописываем. */
const upsert = db.prepare('INSERT INTO stores VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload');
function patch(id, extra) {
  const current = readStore(id);
  if (!current) return;
  upsert.run(id, JSON.stringify({...current, ...extra, demo: true}));
}

patch('ufa-demo', {
  promos: demo.promos,
  campaigns: demo.campaigns,
  codes: demo.codes,
  estimates: demo.estimates,
  groups: demo.groups,
  bloggers: demo.bloggers,
  ideas: demo.ideas,
  conversion: demo.conversion,
  revenuePerBuyer: demo.revenuePerBuyer,
});

/** Локальный реестр для демо-точек без своей выгрузки площадок. */
function localizePlatforms(city) {
  return {
    groups: demo.groups.map(g => ({...g, city, name: g.name.replace('Уфа', city)})),
    bloggers: demo.bloggers.map(b => ({...b, city})),
    ideas: demo.ideas,
    conversion: demo.conversion,
    revenuePerBuyer: demo.revenuePerBuyer,
    margin: demo.margin ?? 0.38,
  };
}
for (const id of ['buzdyak', 'mikhailovka']) {
  const current = readStore(id);
  if (!current) continue;
  if ((current.groups?.length ?? 0) === 0 || (current.bloggers?.length ?? 0) === 0) {
    patch(id, localizePlatforms(current.city || id));
  }
}

const report = summarize(push);
await mkdir(dirname(reportFile), {recursive: true, mode: 0o700});
const tmp = reportFile + '.seed';
await writeFile(tmp, JSON.stringify(report), {mode: 0o644});
await rename(tmp, reportFile).catch(async () => {
  await writeFile(reportFile, JSON.stringify(report), {mode: 0o644});
  await rm(tmp, {force: true});
});

try {
  applyPeerMedians(allStores());
  const schedule = runSchedule(demo.asOf || '2026-11-09');
  console.log('Планировщик: notices=' + schedule.notices + ', autoMeasures=' + schedule.autoMeasures);
} catch (e) {
  console.warn('Планировщик демо: ' + e.message);
}

console.log('Демо-точки: ' + allStores().map(s => s.id).join(', '));
console.log('Уфа · акций в журнале: ' + (readStore('ufa-demo')?.promos?.length ?? 0));
console.log('Пуш-отчёты: ' + Object.keys(report).join(', ') + ' → ' + reportFile);
void ids;
