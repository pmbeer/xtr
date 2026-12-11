import {readFile} from 'node:fs/promises';
import {classifyPushTheme, summarizePushReaction} from './public/analytics.js';

export const reportFile = process.env.MARKETING_PUSH_REPORT
  ?? (process.env.MARKETING_DEMO === '1' ? './var/push-report.json' : '/var/lib/pivmaster-marketing/push-report.json');

const day = 86400000;

function time(value) {
  if (typeof value !== 'string' || !/(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw Error('Укажи даты ISO 8601 с часовым поясом');
  }
  return Date.parse(value);
}

export function summarize({asOf, campaigns}) {
  const cutoff = time(asOf);
  const stores = Object.create(null);
  for (const c of campaigns) {
    const sent = time(c.sentAt);
    if (!/^[-\w]{1,64}$/.test(c.storeId ?? '') || sent > cutoff) throw Error('Проверь ID точки и дату рассылки');
    const end = sent + 7 * day;
    const offerEnd = c.offerEndsAt ? Math.min(end, time(c.offerEndsAt)) : end;
    const groups = Object.fromEntries(['active', 'inactive', 'unknown'].map(key => [key, {
      recipients: 0, buyers: 0, checks: 0, offerBuyers: 0,
    }]));
    const recipients = new Set();
    for (const person of c.recipients) {
      if (typeof person.id !== 'string' || !person.id || recipients.has(person.id)) {
        throw Error('Получатели должны иметь уникальные обезличенные ID');
      }
      recipients.add(person.id);
      if (!['sent', 'delivered'].includes(person.status)) continue;
      const previous = person.lastPurchaseAt ? time(person.lastPurchaseAt) : null;
      if (previous !== null && previous >= sent) throw Error('Последняя покупка должна быть до отправки');
      const group = groups[previous === null ? 'unknown' : sent - previous > 30 * day ? 'inactive' : 'active'];
      group.recipients++;
      const checks = new Set();
      let offer = false;
      for (const check of person.checks) {
        const date = time(check.at);
        if (check.storeId !== c.storeId || check.voided || check.refund || date <= sent || date > end || date > cutoff) continue;
        if (!check.id) throw Error('Не указан ID чека');
        checks.add(check.id);
        if (check.offerMatched === true && date <= offerEnd) offer = true;
      }
      group.buyers += Number(checks.size > 0);
      group.checks += checks.size;
      group.offerBuyers += Number(offer);
    }
    const number = value => Number.isFinite(value) && value >= 0 ? value : null;
    const label = value => typeof value === 'string' ? value.slice(0, 1000) : '';
    const theme = classifyPushTheme(c.topic, c.message);
    const row = {
      sentAt: c.sentAt,
      topic: label(c.topic),
      message: label(c.message),
      segment: label(c.segment),
      channel: label(c.channel),
      sent: number(c.sent),
      delivered: number(c.delivered),
      errors: number(c.errors),
      cost: number(c.cost),
      recipients: recipients.size,
      partial: cutoff < end,
      groups,
      offerTracked: c.offerTracked === true,
      theme: theme.id,
      themeLabel: theme.label,
    };
    row.reaction = summarizePushReaction(row);
    (stores[c.storeId] ??= []).push(row);
  }
  for (const rows of Object.values(stores)) rows.sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));
  return stores;
}

export async function readPushReports(id) {
  try {
    const stores = JSON.parse(await readFile(reportFile, 'utf8'));
    return Object.hasOwn(stores, id) ? stores[id] : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}
