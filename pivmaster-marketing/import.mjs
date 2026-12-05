import {readFile} from 'node:fs/promises';
import {importFeed} from './storage.mjs';

const path=process.argv[2];
if(!path)throw new Error('Укажите путь к JSON-выгрузке: npm run import -- feed.json');
console.log('Обновлены точки:',importFeed(JSON.parse(await readFile(path,'utf8'))).join(', '));
