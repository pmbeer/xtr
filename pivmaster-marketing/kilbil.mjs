/**
 * Клиент KilBil Loyalty API (https://docs.kilbil.ru/).
 * Кассовые методы работают с ПДн — модуль маркетинга запрашивает только
 * обезличенные агрегаты через витрину. Прямые вызовы getmovesbyclient
 * допустимы на сервере импорта при наличии ключа и согласованного контура.
 *
 * Базовый URL: https://bonus.kilbil.ru/load/{method}?h={ключ}
 */
const defaultBase = process.env.KILBIL_API_BASE ?? 'https://bonus.kilbil.ru/load';

function requireKey() {
  const key = process.env.KILBIL_API_KEY;
  if (!key || key.length < 8) throw new Error('Задайте KILBIL_API_KEY для запросов к KilBil.');
  return key;
}

export async function kilbilCall(method, body = {}, {timeoutMs = 20000, base = defaultBase} = {}) {
  if (!/^[a-z][a-z0-9_]*$/i.test(method)) throw new Error('Некорректный метод KilBil.');
  const key = requireKey();
  const url = `${base.replace(/\/$/, '')}/${method}?h=${encodeURIComponent(key)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`KilBil ${method}: HTTP ${response.status}`);
  const data = await response.json();
  const code = data?.result_code;
  if (code !== 0 && code !== '0') {
    throw new Error(`KilBil ${method}: ${data?.result_text ?? 'ошибка result_code=' + code}`);
  }
  return data;
}

/** История операций клиента — только для серверного импорта/сверки. */
export function getMovesByClient(clientId) {
  return kilbilCall('getmovesbyclient', {client_id: clientId});
}

export function getClientFullBalance(clientId) {
  return kilbilCall('getclientfullbalance', {client_id: clientId});
}

export function getPrograms() {
  return kilbilCall('getprograms', {});
}

/**
 * Сводка визитов получателей пуша по выгрузке чеков (без телефонов/ФИО).
 * recipients: [{id, lastPurchaseAt, checks:[{id, storeId, at, offerMatched, voided, refund}]}]
 */
export function classifyRecipientsForPush({sentAt, storeId, recipients, asOf}) {
  const sent = Date.parse(sentAt);
  const cutoff = Date.parse(asOf);
  const day = 86400000;
  const end = Math.min(sent + 7 * day, cutoff);
  const groups = {
    active: {ids: [], buyers: []},
    inactive: {ids: [], buyers: []},
    unknown: {ids: [], buyers: []},
  };
  for (const person of recipients ?? []) {
    const previous = person.lastPurchaseAt ? Date.parse(person.lastPurchaseAt) : null;
    const bucket = previous == null ? 'unknown' : sent - previous > 30 * day ? 'inactive' : 'active';
    groups[bucket].ids.push(person.id);
    const visited = (person.checks ?? []).some(check => {
      const at = Date.parse(check.at);
      return check.storeId === storeId && !check.voided && !check.refund && at > sent && at <= end;
    });
    if (visited) groups[bucket].buyers.push(person.id);
  }
  return groups;
}

export const kilbilContract = {
  docs: 'https://docs.kilbil.ru/',
  help: 'https://help.kilbil.ru/voprosy-po-rabote-s-api',
  note: 'Маркетинговый модуль потребляет агрегаты витрины. Прямой Loyalty API — для импортера и кассовых контуров.',
  methodsUsedForImport: ['getmovesbyclient', 'getclientfullbalance', 'getprograms'],
};
