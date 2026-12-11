/**
 * Инструменты ИИ-агента по §11 регламента (TABLE 11).
 * LLM не считает «в уме» — все цифры идут через эти функции.
 */
import {
  goals, calcRomi, evaluatePromo, findPlatforms, changeStore,
  searchKnowledge, recommend, identifyGoal, addDays,
  compareChannels, budgetMix, monthlyReportRich,
} from '../public/core.js';
import {mechanics, source} from '../public/knowledge.js';
import {checklists} from '../public/checklists.js';
import {
  buildFunnel, buildLtv, buildBonusEconomics, buildBundles, evaluateEarlyWarning,
  summarizePushReaction, buildNetworkBonuses,
} from '../public/analytics.js';

export const toolCatalog = [
  {name: 'get_store_metrics', description: 'Показатели §4 с сравнением: прошлый год, прошлый месяц, похожие точки'},
  {name: 'get_segments', description: 'Размеры сегментов и доля выручки'},
  {name: 'search_knowledge', description: 'Поиск по базе знаний с документом и датой версии'},
  {name: 'list_mechanics', description: 'Механики библиотеки под цель А, Б или В'},
  {name: 'get_promo_journal', description: 'История акций точки и вердикты'},
  {name: 'create_promo', description: 'Запись в журнал со статусом «Запланирована» и снимок «до»'},
  {name: 'update_promo_status', description: 'Запущена / Остановлена / Завершена / Идёт замер'},
  {name: 'evaluate_promo', description: 'Замер §7: эффект против контроля, вердикт'},
  {name: 'calc_romi', description: 'ROMI §8 на 7, 14 и 30 дней'},
  {name: 'draft_push_request', description: 'Заявка на пуш из 7 полей, без отправки'},
  {name: 'find_vk_groups', description: 'Бот групп ВК: балл 0–100, топ-10'},
  {name: 'find_bloggers', description: 'Бот блогеров: ВК, Telegram, Дзен, Rutube'},
  {name: 'get_video_ideas', description: 'Идеи роликов из банка с прошлыми результатами'},
  {name: 'create_promo_code', description: 'Уникальный промокод и заявка в KilBil'},
  {name: 'track_promo_code', description: 'Активации, покупки, выручка, ВП, ROMI 7/14/30'},
  {name: 'get_funnel', description: 'Воронка новых покупателей KilBil'},
  {name: 'get_ltv', description: 'LTV / CAC / потери оттока'},
  {name: 'get_bonus_economics', description: 'Экономика бонусной программы точки'},
  {name: 'get_push_reports', description: 'История пушей точки и отклик'},
  {name: 'get_early_warning', description: 'Сигналы раннего предупреждения'},
  {name: 'get_bundles', description: 'Товарные связки'},
  {name: 'compare_channels', description: 'Сравнение каналов привлечения по CPA и ROMI 30'},
  {name: 'get_budget_mix', description: 'Бюджет маркетинга 40/30/20/10'},
  {name: 'get_monthly_report', description: 'Месячный отчёт точки: акции, ROMI, следующие шаги'},
  {name: 'diagnose', description: 'Полная диагностика точки с рекомендациями TABLE 4'},
];

export function get_store_metrics(store, period = '8w') {
  const live = store.mcp && store.mcp.end >= store.asOf ? store.mcp : null;
  return {
    storeId: store.id,
    name: store.name,
    asOf: store.asOf,
    period,
    source: live ? 'PVBD MCP' : (store.demo ? 'demo' : 'витрина'),
    laggingGoal: identifyGoal(store),
    metrics: (store.metrics ?? []).filter(m => !m.hidden).map(m => ({
      id: m.id, goal: m.goal, label: m.label, value: m.value, unit: m.unit,
      previous: m.previous, year: m.year, peer: m.peer,
      coverage: m.coverage, coverageDays: m.coverageDays, expectedDays: m.expectedDays,
    })),
    document: source,
  };
}

export function get_segments(store) {
  return {
    storeId: store.id,
    segments: store.segments ?? [],
    note: 'Сегменты по 5 факторам: что покупает, частота, давность, сумма, дни недели. Служебные карты исключены.',
    document: source,
  };
}

export function search_knowledge(query) {
  return {
    query,
    hits: searchKnowledge(query).map(k => ({section: k.section, text: k.text.slice(0, 500), version: source})),
    document: source,
  };
}

export function list_mechanics(goal) {
  if (!['А', 'Б', 'В'].includes(goal)) throw new Error('Укажите цель А, Б или В.');
  return {
    goal,
    goalTitle: goals[goal],
    mechanics: mechanics.filter(m => m.goal === goal).map(m => ({
      ...m,
      checklist: checklists[m.id] ?? ['Согласовать условия с маркетологом УК', 'Передать настройку в KilBil', 'Отметить запуск в журнале'],
    })),
    document: source,
  };
}

export function get_promo_journal(store) {
  return {
    storeId: store.id,
    promos: (store.promos ?? []).map(p => ({
      id: p.id, name: p.name, mechanic: p.mechanic, goal: p.goal,
      start: p.start, end: p.end, status: p.status, cost: p.cost,
      success: p.success, effectText: p.effectText, verdict: p.verdict, net: p.net,
      baseline: p.baseline ? {from: p.baseline.from, to: p.baseline.to, complete: p.baseline.complete} : null,
    })),
  };
}

export function create_promo(store, input) {
  return changeStore(store, 'promo', input);
}

export function update_promo_status(store, id, status, comment) {
  return changeStore(store, 'promo-status', {id, status, comment});
}

export function evaluate_promo(store, id, measurement) {
  if (measurement) return changeStore(store, 'measure', {...measurement, id});
  const p = (store.promos ?? []).find(x => x.id === id);
  if (!p?.measured) throw new Error('Нет данных замера. Передайте measurement или внесите замер в журнал.');
  const r = evaluatePromo(p.measured, (p.measured.days ?? 28) / 7, p.goal);
  return {promoId: id, name: p.name, ...r, net: p.net, document: '§ 7 · Журнал и замер'};
}

export function calc_romi_tool(store, campaignId) {
  const c = (store.campaigns ?? []).find(x => x.id === campaignId || x.tag === campaignId);
  if (!c) throw new Error('Кампания не найдена.');
  const r = calcRomi(c);
  return {
    id: c.id, name: c.name, tag: c.tag, channel: c.channel,
    cost: r.cost, cpa: r.cpa, conversion: r.conversion, retention: r.retention,
    romi7: r[7], romi14: r[14], romi30: r[30], payback: r.payback,
    document: '§ 8 · ROMI',
  };
}

export function draft_push_request(store, {goal, segment, send, offer, text, control} = {}) {
  const fields = {
    goal: goal ?? 'Возврат покупателей',
    store: store.name,
    segment: segment ?? 'Под угрозой ухода',
    send: send ?? addDays(store.asOf, 1),
    offer: offer ?? 'Бонусы за повторный визит',
    text: text ?? '',
    control: control ?? '20% без сообщения; возврат выше контроля на 10 п.п.',
  };
  return {
    fields,
    template: Object.entries(fields).map(([k, v]) => ({
      goal: 'Цель', store: 'Точка', segment: 'Сегмент', send: 'Дата',
      offer: 'Условия', text: 'Текст', control: 'Контроль',
    }[k]) + ': ' + v).join('\n'),
    rules: [
      'Только покупатели с согласием на рассылку',
      'Не больше 1 рекламного сообщения в неделю с учётом сетевых пушей по пятницам',
      'Контрольная группа 20%',
      'Пиво в пушах не рекламируем',
      'Агент не отправляет пуш — только готовит заявку',
    ],
    document: '§ 6, 8, 10 · Шаблон пуша',
  };
}

export function find_vk_groups(store, budget = 3000) {
  return {storeId: store.id, city: store.city, budget, groups: findPlatforms(store, 'groups', budget), document: '§ 9 · Бот групп ВК'};
}

export function find_bloggers(store, platformsFilter = 'Все площадки', budget = 10000) {
  return {
    storeId: store.id, city: store.city, budget,
    bloggers: findPlatforms(store, 'bloggers', budget, platformsFilter),
    document: '§ 9 · Бот блогеров',
  };
}

export function get_video_ideas(store) {
  const ideas = [...(store.ideas ?? [])].sort((a, b) => (b.romi ?? -4) - (a.romi ?? -4));
  return {ideas, document: '§ 9 · Банк идей роликов'};
}

export function create_promo_code(store, input) {
  return changeStore(store, 'code', input);
}

export function track_promo_code(store, tag) {
  const code = (store.codes ?? []).find(c => c.tag === String(tag).toUpperCase());
  const campaign = (store.campaigns ?? []).find(c => c.tag === String(tag).toUpperCase());
  if (!code && !campaign) throw new Error('Промокод не найден.');
  const romi = campaign ? calcRomi(campaign) : null;
  return {
    tag: code?.tag ?? campaign?.tag,
    placement: code?.placement,
    offer: code?.offer ?? campaign?.offer,
    status: code?.status,
    erid: code?.erid || campaign?.erid || null,
    activations: campaign?.activations ?? null,
    buyers: campaign?.buyers ?? null,
    returns: campaign?.returns ?? null,
    romi: romi && {
      cpa: romi.cpa,
      d7: romi[7],
      d14: romi[14],
      d30: romi[30],
      payback: romi.payback,
    },
    document: '§ 9 · Промокод и отслеживание',
  };
}

export function get_funnel(store) {
  if (!store.funnel && !store.analytics?.funnel) throw new Error('Воронка не загружена.');
  return store.analytics?.funnel ?? buildFunnel(store.funnel);
}

export function get_ltv(store) {
  if (!store.ltv && !store.analytics?.ltv) throw new Error('LTV не загружен.');
  return store.analytics?.ltv ?? buildLtv(store.ltv);
}

export function get_bonus_economics(store) {
  if (!store.bonuses && !store.analytics?.bonuses) throw new Error('Бонусная экономика не загружена.');
  return store.analytics?.bonuses ?? buildBonusEconomics(store.bonuses);
}

export function get_push_reports(store, pushReports = []) {
  return (pushReports.length ? pushReports : store.pushReports ?? []).map(row => ({
    ...row,
    reaction: row.reaction ?? summarizePushReaction(row),
  }));
}

export function get_early_warning(store) {
  if (!store.warning && !store.analytics?.warning) throw new Error('Нет сигналов предупреждения.');
  return store.analytics?.warning ?? evaluateEarlyWarning({...store.warning, storeId: store.id, storeName: store.name});
}

export function get_bundles(store) {
  if (!(store.bundles?.length || store.analytics?.bundles)) throw new Error('Нет товарных связок.');
  return store.analytics?.bundles ?? buildBundles(store.bundles, {margin: store.margin});
}

export function compare_channels(store) {
  return compareChannels(store);
}

export function get_budget_mix(store) {
  return budgetMix(store);
}

export function get_monthly_report(store, month) {
  return monthlyReportRich(store, month);
}

export function diagnose(store) {
  const goal = identifyGoal(store);
  const metrics = get_store_metrics(store);
  const cards = goal ? recommend(store, goal).map(enrichRecommendation) : [];
  return {
    goal,
    goalTitle: goal ? goals[goal] : null,
    metrics,
    segments: get_segments(store),
    recommendations: cards,
    document: source,
  };
}

export function enrichRecommendation(m) {
  const checklist = checklists[m.id] ?? m.steps ?? [];
  return {
    id: m.id,
    goal: m.goal,
    goalTitle: goals[m.goal],
    name: m.name,
    problem: m.when,
    evidence: m.note === '—' ? 'Данных сети недостаточно' : m.note,
    audience: m.audience ?? null,
    cost: m.cost ?? null,
    expectedRevenue: m.revenue ?? null,
    expectedProfit: m.profit ?? null,
    breakEven: m.breakEven ?? null,
    risks: m.note,
    howWeCheck: '4 недели против «до» и контроля (20% / похожие точки / год назад)',
    success: m.kpi,
    checklist,
    mark: 'гипотеза',
    document: source,
  };
}

export function runTool(name, store, args = {}, extras = {}) {
  switch (name) {
    case 'get_store_metrics': return get_store_metrics(store, args.period);
    case 'get_segments': return get_segments(store);
    case 'search_knowledge': return search_knowledge(args.query ?? '');
    case 'list_mechanics': return list_mechanics(args.goal);
    case 'get_promo_journal': return get_promo_journal(store);
    case 'create_promo': return create_promo(store, args);
    case 'update_promo_status': return update_promo_status(store, args.id, args.status, args.comment);
    case 'evaluate_promo': return evaluate_promo(store, args.id, args.measurement);
    case 'calc_romi': return calc_romi_tool(store, args.id ?? args.tag);
    case 'draft_push_request': return draft_push_request(store, args);
    case 'find_vk_groups': return find_vk_groups(store, args.budget);
    case 'find_bloggers': return find_bloggers(store, args.platform, args.budget);
    case 'get_video_ideas': return get_video_ideas(store);
    case 'create_promo_code': return create_promo_code(store, args);
    case 'track_promo_code': return track_promo_code(store, args.tag ?? args.code);
    case 'get_funnel': return get_funnel(store);
    case 'get_ltv': return get_ltv(store);
    case 'get_bonus_economics': return get_bonus_economics(store);
    case 'get_push_reports': return get_push_reports(store, extras.pushReports);
    case 'get_early_warning': return get_early_warning(store);
    case 'get_bundles': return get_bundles(store);
    case 'diagnose': return diagnose(store);
    case 'compare_channels': return compare_channels(store);
    case 'get_budget_mix': return get_budget_mix(store);
    case 'get_monthly_report': return get_monthly_report(store, args.month);
    default: throw new Error('Неизвестный инструмент: ' + name);
  }
}

export {buildNetworkBonuses, recommend, enrichRecommendation as formatRecommendation};
