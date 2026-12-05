import {readFile, mkdir, writeFile, rename, rm} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {importFeed} from './storage.mjs';
import {summarize, reportFile} from './push.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const feed = JSON.parse(await readFile(resolve(root, 'examples/demo-feed.json'), 'utf8'));
const push = JSON.parse(await readFile(resolve(root, 'examples/push-buzdyak.json'), 'utf8'));

process.env.MARKETING_DEMO ??= '1';
const ids = importFeed(feed);
const report = summarize(push);
await mkdir(dirname(reportFile), {recursive: true, mode: 0o700});
const tmp = reportFile + '.seed';
await writeFile(tmp, JSON.stringify(report), {mode: 0o644});
await rename(tmp, reportFile).catch(async () => {
  await writeFile(reportFile, JSON.stringify(report), {mode: 0o644});
  await rm(tmp, {force: true});
});
console.log('Демо-точки: ' + ids.join(', '));
console.log('Пуш-отчёты: ' + Object.keys(report).join(', ') + ' → ' + reportFile);
