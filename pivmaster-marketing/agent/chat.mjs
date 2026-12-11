/**
 * Заземлённый ответ агента §11: цифры только через инструменты.
 */
import {classify, answer, goals, money, percent, num, signed} from '../public/core.js';
import {
  diagnose, get_store_metrics, get_segments, get_promo_journal, calc_romi_tool,
  draft_push_request, find_vk_groups, find_bloggers, get_video_ideas,
  get_funnel, get_ltv, get_bonus_economics, get_push_reports, get_early_warning,
  get_bundles, search_knowledge, compare_channels, get_budget_mix, get_monthly_report,
} from './tools.mjs';

function safe(fn) {
  try { return fn(); } catch { return null; }
}

function toolTrace(name, result) {
  return {tool: name, ok: result != null};
}

/** Собирает ответ с вызовом инструментов по intent. */
export function groundedReply(store, question, {pushReports = [], intent = null} = {}) {
  const resolvedIntent = intent || classify(question);
  const toolsUsed = [];
  const use = (name, fn) => {
    const result = safe(fn);
    toolsUsed.push(toolTrace(name, result));
    return result;
  };

  let reply = answer(store, question, resolvedIntent);

  if (['diagnosis', 'A', 'B', 'C'].includes(resolvedIntent)) {
    const diag = use('diagnose', () => diagnose(store));
    if (diag?.recommendations?.length) {
      reply = {
        ...reply,
        recommendations: diag.recommendations,
        title: reply.title || (diag.goalTitle ? `Диагностика · ${diag.goalTitle}` : reply.title),
      };
    }
    const metrics = use('get_store_metrics', () => get_store_metrics(store));
    if (metrics?.laggingGoal) {
      const weak = (metrics.metrics || []).filter(m => m.goal === metrics.laggingGoal).slice(0, 3);
      if (weak.length) {
        reply = {
          ...reply,
          body: (reply.body || '') + '\n\nПо витрине: ' + weak.map(m =>
            `${m.label} — ${num(m.value)}${m.unit || ''}` +
            (m.peer != null ? `, похожие ${num(m.peer)}` : '')
          ).join('; ') + '.',
        };
      }
    }
  }

  if (resolvedIntent === 'segments') use('get_segments', () => get_segments(store));

  if (resolvedIntent === 'journal') {
    const journal = use('get_promo_journal', () => get_promo_journal(store));
    if (journal?.promos?.length) {
      const latest = journal.promos.slice(0, 3).map(p =>
        `${p.name}: ${p.status}${p.verdict && p.verdict !== '—' ? ' · ' + p.verdict : ''}`
      ).join('\n');
      reply = {...reply, body: (reply.body || '') + '\n\nЖурнал:\n' + latest};
    }
  }

  if (resolvedIntent === 'romi') {
    const campaigns = store.campaigns ?? [];
    if (campaigns[0]) {
      const romi = use('calc_romi', () => calc_romi_tool(store, campaigns[0].id));
      if (romi) {
        reply = {
          ...reply,
          body: (reply.body || '') +
            `\n\nПример «${romi.name}»: CPA ${money(romi.cpa)}, ROMI 30 дн. ${signed(romi.romi30?.value)}.`,
        };
      }
    }
    const channels = use('compare_channels', () => compare_channels(store));
    if (channels?.bestCpa) {
      reply = {
        ...reply,
        body: (reply.body || '') +
          `\nЛучший канал по CPA: ${channels.bestCpa.channel} · ${money(channels.bestCpa.cpa)}.`,
      };
    }
  }

  if (resolvedIntent === 'budget') {
    const budget = use('get_budget_mix', () => get_budget_mix(store));
    if (budget) {
      reply = {
        ...reply,
        body: (reply.body || '') +
          `\n\nПлан ${money(budget.plan)}, факт ${money(budget.spent)}` +
          (budget.overHardCap ? '. План выше жёсткого потолка 2,5% выручки.' : '.') +
          '\n' + budget.buckets.map(b => `${b.label}: ${money(b.spent)} / ${money(b.plan)}`).join('\n'),
      };
    }
  }

  if (resolvedIntent === 'push') {
    use('draft_push_request', () => draft_push_request(store));
    const pushes = use('get_push_reports', () => get_push_reports(store, pushReports));
    if (Array.isArray(pushes) && pushes.length) {
      const last = pushes[0];
      const reaction = last.reaction;
      reply = {
        ...reply,
        body: (reply.body || '') +
          `\n\nПоследний пуш «${last.topic}»: отклик ${percent(reaction?.responseRate, 1)}, вердикт — ${reaction?.verdict || '—'}.`,
      };
    }
  }

  if (resolvedIntent === 'social') {
    const groups = use('find_vk_groups', () => find_vk_groups(store));
    const bloggers = use('find_bloggers', () => find_bloggers(store));
    use('get_video_ideas', () => get_video_ideas(store));
    const topG = groups?.groups?.[0];
    const topB = bloggers?.bloggers?.find(b => !b.rejected);
    reply = {
      ...reply,
      body: (reply.body || '') +
        (topG ? `\n\nТоп группа: ${topG.name} · балл ${topG.score ?? '—'} · ${money(topG.price)}.` : '') +
        (topB ? `\nТоп блогер: ${topB.name} · ${topB.platform} · ${money(topB.price)}.` : ''),
    };
  }

  if (resolvedIntent === 'funnel') {
    const funnel = use('get_funnel', () => get_funnel(store));
    if (funnel?.insight) reply = {...reply, body: (reply.body || '') + '\n\n' + funnel.insight, tab: 'funnel'};
  }
  if (resolvedIntent === 'ltv') {
    const ltv = use('get_ltv', () => get_ltv(store));
    if (ltv?.insight) reply = {...reply, body: (reply.body || '') + '\n\n' + ltv.insight, tab: 'ltv'};
  }
  if (resolvedIntent === 'bonus') {
    const bonus = use('get_bonus_economics', () => get_bonus_economics(store));
    if (bonus?.insight) reply = {...reply, body: (reply.body || '') + '\n\n' + bonus.insight, tab: 'bonuses'};
    use('search_knowledge', () => search_knowledge(question));
  }

  if (/предупрежд|красн|жёлт|сигнал/i.test(question)) {
    const warn = use('get_early_warning', () => get_early_warning(store));
    if (warn) {
      reply = {
        ...reply,
        body: (reply.body || '') + `\n\nЗона: ${warn.zone}. ` + (warn.recommendations || []).slice(0, 2).join(' '),
        tab: 'warning',
      };
    }
  }
  if (/связк|совместн/i.test(question)) {
    const bundles = use('get_bundles', () => get_bundles(store));
    if (bundles?.pairs?.[0]) {
      const p = bundles.pairs[0];
      reply = {
        ...reply,
        body: (reply.body || '') + `\n\nТоп связка: ${p.primary} + ${p.secondary}, потенциал ${money(p.potentialRevenue)}.`,
        tab: 'bundles',
      };
    }
  }

  if (/отчёт|итог месяц/i.test(question)) {
    const report = use('get_monthly_report', () => get_monthly_report(store));
    if (report?.narrative) reply = {...reply, body: report.narrative};
  }

  if (resolvedIntent === 'unknown' && (!reply?.body || /не знаю/i.test(reply.body))) {
    const diag = use('diagnose', () => diagnose(store));
    if (diag?.goal) {
      reply = {
        title: 'Диагностика точки',
        body: `По витрине отстаёт цель «${goals[diag.goal]}». Ниже — механики из библиотеки с чек-листами.`,
        document: diag.document,
        recommendations: diag.recommendations,
        tab: 'chat',
      };
    }
  }

  return {...reply, toolsUsed, grounded: true};
}
