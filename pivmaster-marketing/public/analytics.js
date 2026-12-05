/** Методики KilBil: воронка, LTV, бонусы, связки, раннее предупреждение. */

export const funnelStages = [
  {id: 'N0', label: 'Регистрация', windowDays: 0},
  {id: 'N1', label: 'Первая покупка', windowDays: 30},
  {id: 'N2', label: 'Вторая покупка', windowDays: 30},
  {id: 'N3', label: 'Третья покупка', windowDays: 60},
  {id: 'N4', label: 'Постоянный покупатель', windowDays: 90},
];

export const ltvWindows = [30, 90, 180, 365];
export const ltvCacBands = [
  {max: 1, label: 'Не окупилось'},
  {max: 2, label: 'Низкая эффективность'},
  {max: 3, label: 'Умеренная эффективность'},
  {max: 5, label: 'Хорошая эффективность'},
  {max: Infinity, label: 'Высокая эффективность'},
];

export const pushThemes = [
  {id: 'fish_thursday', label: 'Рыбный четверг', pattern: /рыбн|рыб[аыуе]/iu},
  {id: 'one_plus_one', label: '1+1 / 2+1', pattern: /1\s*\+\s*1|2\s*\+\s*1|3\s*=\s*4|два по цене/iu},
  {id: 'liquidation', label: 'Ликвидация остатков', pattern: /ликвидац|уценк|распродаж|остатк/iu},
  {id: 'new_arrival', label: 'Новое поступление', pattern: /поступлен|новинк|новый сорт|новое пиво/iu},
  {id: 'bonus_return', label: 'Бонусы на возврат', pattern: /бонус|верн|потеряш|не был[аи]/iu},
  {id: 'snack_combo', label: 'Закуски / комбо', pattern: /закуск|снек|сухар|к пиву|комбо/iu},
  {id: 'birthday', label: 'День рождения', pattern: /день рождения|\bдр\b|именин/iu},
  {id: 'other', label: 'Другое предложение', pattern: /./iu},
];

const ratio = (a, b) => Number.isFinite(a) && b > 0 ? a / b : null;
const pct = (a, b) => {
  const v = ratio(a, b);
  return v == null ? null : 100 * v;
};
const money = v => Number.isFinite(v) ? v : null;

export function classifyPushTheme(topic = '', message = '') {
  const text = `${topic} ${message}`;
  return pushThemes.find(t => t.id !== 'other' && t.pattern.test(text)) ?? pushThemes.at(-1);
}

/** Воронка по когортным агрегатам (без ПДн). */
export function buildFunnel(input = {}) {
  const targets = input.targets ?? {N1: 80, N2: 65, N3: 75, N4: 80};
  const stages = funnelStages.map((stage, index) => {
    const count = Number(input[stage.id]);
    const prev = index === 0 ? count : Number(input[funnelStages[index - 1].id]);
    const conversion = index === 0 ? 100 : pct(count, prev);
    const drop = index === 0 || !Number.isFinite(prev) || !Number.isFinite(count) ? null : prev - count;
    const dropPct = index === 0 ? null : pct(drop, prev);
    const target = targets[stage.id] ?? null;
    return {
      ...stage,
      count: Number.isFinite(count) ? count : null,
      conversion,
      drop,
      dropPct,
      target,
      gap: conversion != null && target != null ? target - conversion : null,
    };
  });
  const n0 = stages[0].count;
  const n4 = stages.at(-1).count;
  const overall = pct(n4, n0);
  const bottleneck = stages.slice(1).filter(s => Number.isFinite(s.dropPct)).sort((a, b) => (b.dropPct ?? 0) - (a.dropPct ?? 0))[0];
  const check = Number(input.avgCheck);
  const frequency = Number(input.targetFrequency ?? 1);
  const potential = bottleneck && Number.isFinite(bottleneck.gap) && bottleneck.gap > 0 && Number.isFinite(bottleneck.count)
    ? {
        stage: bottleneck.id,
        extraBuyers: Math.round((stages[funnelStages.findIndex(s => s.id === bottleneck.id) - 1]?.count ?? 0) * bottleneck.gap / 100),
        revenue: null,
      }
    : null;
  if (potential && Number.isFinite(check)) {
    potential.revenue = potential.extraBuyers * frequency * check;
  }
  return {
    period: input.period ?? null,
    stages,
    overall,
    lostPermanent: pct(input.lostFromN4, n4),
    bottleneck: bottleneck ? {id: bottleneck.id, label: bottleneck.label, dropPct: bottleneck.dropPct} : null,
    potential,
    insight: bottleneck
      ? `Основная потеря — переход «${stages[funnelStages.findIndex(s => s.id === bottleneck.id) - 1]?.label} → ${bottleneck.label}»: уходит ${Math.round(bottleneck.dropPct)}%.`
      : 'Недостаточно данных для диагностики воронки.',
  };
}

/** LTV по готовым агрегатам витрины. */
export function buildLtv(input = {}) {
  const margin = Number(input.margin ?? 0.38);
  const windows = Object.fromEntries(ltvWindows.map(days => {
    const revenue = Number(input[`revenue${days}`]);
    const buyers = Number(input[`buyers${days}`]);
    const avgRevenue = ratio(revenue, buyers);
    const avgProfit = money(avgRevenue == null ? null : avgRevenue * margin);
    return [days, {
      days,
      buyers: Number.isFinite(buyers) ? buyers : null,
      revenue: Number.isFinite(revenue) ? revenue : null,
      avgRevenue,
      avgProfit,
      mature: input[`mature${days}`] !== false,
    }];
  }));
  const cac = Number(input.cac);
  const ltv90 = windows[90]?.avgProfit;
  const ltvCac = ratio(ltv90, cac);
  const band = Number.isFinite(ltvCac) ? ltvCacBands.find(b => ltvCac < b.max)?.label : null;
  const targetRatio = Number(input.targetLtvCac ?? 3);
  const allowedCac = ratio(ltwSafe(ltv90), targetRatio);
  const lost = Number(input.lostBuyers);
  const lostCheck = Number(input.lostAvgCheck);
  const lostFreq = Number(input.lostFrequency);
  const lostMonthRevenue = Number.isFinite(lost) && Number.isFinite(lostCheck) && Number.isFinite(lostFreq)
    ? lost * lostCheck * lostFreq : null;
  return {
    margin,
    windows,
    cac: Number.isFinite(cac) ? cac : null,
    ltvCac,
    band,
    targetRatio,
    allowedCac,
    valueTiers: input.valueTiers ?? null,
    lost: {
      buyers: Number.isFinite(lost) ? lost : null,
      monthRevenue: lostMonthRevenue,
      monthProfit: money(lostMonthRevenue == null ? null : lostMonthRevenue * margin),
    },
    insight: Number.isFinite(ltvCac)
      ? `LTV/CAC за 90 дней = ${ltvCac.toFixed(2)} (${band}). Допустимый CAC при цели ≥${targetRatio}: ${Number.isFinite(allowedCac) ? Math.round(allowedCac) + ' ₽' : '—'}.`
      : 'Для LTV/CAC нужны средний LTV по валовой прибыли и стоимость привлечения.',
  };
}

function ltwSafe(v) {
  return Number.isFinite(v) ? v : null;
}

/** Экономика бонусной программы точки. */
export function buildBonusEconomics(input = {}) {
  const margin = Number(input.margin ?? 0.38);
  const registrations = Number(input.registrations);
  const cardShare = Number(input.cardShare);
  const avgCheckCard = Number(input.avgCheckCard);
  const avgCheckNoCard = Number(input.avgCheckNoCard);
  const checkGap = Number.isFinite(avgCheckCard) && Number.isFinite(avgCheckNoCard) && avgCheckNoCard > 0
    ? 100 * (avgCheckCard - avgCheckNoCard) / avgCheckNoCard : null;
  const frequency = Number(input.frequency);
  const return30 = Number(input.return30);
  const valuePerReg = Number(input.valuePerReg90);
  const profitPerReg = money(valuePerReg == null ? null : valuePerReg * margin);
  const accrued = Number(input.bonusAccrued);
  const redeemed = Number(input.bonusRedeemed);
  const burned = Number(input.bonusBurned);
  const balance = Number(input.bonusBalance);
  const redeemShare = pct(redeemed, accrued);
  const upliftRegs = Number(input.targetRegistrations);
  const extraRegs = Number.isFinite(upliftRegs) && Number.isFinite(registrations) ? Math.max(0, upliftRegs - registrations) : null;
  const extraRevenue = extraRegs == null || valuePerReg == null ? null : extraRegs * valuePerReg;
  return {
    period: input.period ?? null,
    registrations: Number.isFinite(registrations) ? registrations : null,
    cardShare: Number.isFinite(cardShare) ? cardShare : null,
    avgCheckCard: Number.isFinite(avgCheckCard) ? avgCheckCard : null,
    avgCheckNoCard: Number.isFinite(avgCheckNoCard) ? avgCheckNoCard : null,
    checkGap,
    frequency: Number.isFinite(frequency) ? frequency : null,
    return30: Number.isFinite(return30) ? return30 : null,
    valuePerReg: Number.isFinite(valuePerReg) ? valuePerReg : null,
    profitPerReg,
    bonus: {
      accrued: Number.isFinite(accrued) ? accrued : null,
      redeemed: Number.isFinite(redeemed) ? redeemed : null,
      burned: Number.isFinite(burned) ? burned : null,
      balance: Number.isFinite(balance) ? balance : null,
      redeemShare,
      positiveBalance: Number(input.positiveBalance) || null,
    },
    levels: input.levels ?? [],
    programs: input.programs ?? [],
    estimated: Boolean(input.estimated),
    potential: {
      extraRegs,
      extraRevenue,
      extraProfit: money(extraRevenue == null ? null : extraRevenue * margin),
    },
    insight: Number.isFinite(valuePerReg)
      ? `Одна регистрация за 90 дней приносит ≈ ${Math.round(valuePerReg)} ₽ выручки и ≈ ${Math.round(profitPerReg)} ₽ ВП.`
      : 'Загрузите ценность регистрации и долю чеков с картой.',
  };
}

/** Товарные связки. */
export function buildBundles(pairs = [], opts = {}) {
  const target = Number(opts.targetShare ?? 30);
  const rows = pairs.map(row => {
    const base = Number(row.baseChecks);
    const joint = Number(row.jointChecks);
    const share = pct(joint, base);
    const avgAttach = Number(row.attachPrice);
    const attachMargin = Number(row.attachMargin ?? opts.margin ?? 0.4);
    const extraSales = Number.isFinite(share) && Number.isFinite(base) && share < target
      ? Math.round(base * (target - share) / 100) : 0;
    return {
      id: row.id ?? `${row.primary}+${row.secondary}`,
      primary: row.primary,
      secondary: row.secondary,
      baseChecks: Number.isFinite(base) ? base : null,
      jointChecks: Number.isFinite(joint) ? joint : null,
      share,
      buyersPrimary: Number(row.buyersPrimary) || null,
      buyersBoth: Number(row.buyersBoth) || null,
      buyerShare: pct(row.buyersBoth, row.buyersPrimary),
      potentialSales: extraSales,
      potentialRevenue: Number.isFinite(avgAttach) ? extraSales * avgAttach : null,
      potentialProfit: Number.isFinite(avgAttach) ? extraSales * avgAttach * attachMargin : null,
      storeId: row.storeId ?? null,
      storeName: row.storeName ?? null,
    };
  }).sort((a, b) => (a.share ?? 100) - (b.share ?? 100));
  return {
    targetShare: target,
    pairs: rows,
    insight: rows[0]
      ? `Наибольший потенциал: ${rows[0].primary} + ${rows[0].secondary} — сейчас ${rows[0].share == null ? '—' : Math.round(rows[0].share) + '%'}, цель ${target}%.`
      : 'Нет данных по товарным связкам.',
  };
}

/** Система раннего предупреждения по точке. */
export function evaluateEarlyWarning(input = {}) {
  const rules = [
    {id: 'revenue', label: 'Выручка', value: input.revenueChange, warn: -10, critical: -20, unit: '%'},
    {id: 'profit', label: 'Валовая прибыль', value: input.profitChange, warn: -5, critical: -15, unit: '%'},
    {id: 'checks', label: 'Количество чеков', value: input.checksChange, warn: -10, critical: -20, unit: '%'},
    {id: 'lost', label: 'Потерянные покупатели', value: input.lostChange, warn: 15, critical: 25, unit: '%', invert: true},
    {id: 'newBuyers', label: 'Новые покупатели', value: input.newChange, warn: -20, critical: -35, unit: '%'},
    {id: 'avgCheck', label: 'Средний чек', value: input.checkChange, warn: -5, critical: -10, unit: '%'},
    {id: 'marketingGap', label: 'Дней без маркетинга', value: input.daysWithoutMarketing, warn: 30, critical: 45, unit: 'дн', invert: true},
    {id: 'budget', label: 'Доля маркетинга в выручке', value: input.budgetShare, warn: 2.5, critical: 3.5, unit: '%', invert: true},
  ];
  const signals = rules.map(rule => {
    const v = Number(rule.value);
    let level = 'green';
    if (Number.isFinite(v)) {
      if (rule.invert) {
        if (v >= rule.critical) level = 'red';
        else if (v >= rule.warn) level = 'yellow';
      } else {
        if (v <= rule.critical) level = 'red';
        else if (v <= rule.warn) level = 'yellow';
      }
    } else level = 'unknown';
    return {...rule, value: Number.isFinite(v) ? v : null, level};
  }).filter(s => s.level !== 'unknown');
  const red = signals.filter(s => s.level === 'red');
  const yellow = signals.filter(s => s.level === 'yellow');
  const zone = red.length ? 'red' : yellow.length ? 'yellow' : 'green';
  const revenueLoss = Number(input.revenueLoss);
  return {
    storeId: input.storeId ?? null,
    storeName: input.storeName ?? null,
    period: input.period ?? '30 дней',
    zone,
    signals,
    revenueLoss: Number.isFinite(revenueLoss) ? revenueLoss : null,
    causes: input.causes ?? signals.filter(s => s.level !== 'green').map(s => s.label),
    recommendations: input.recommendations ?? defaultWarningAdvice(signals),
    status: input.status ?? 'open',
  };
}

function defaultWarningAdvice(signals) {
  const advice = [];
  if (signals.some(s => s.id === 'lost' && s.level !== 'green')) {
    advice.push('Сегментировать потеряшек и вернуть высокоценных бонусами с контролем 20%.');
  }
  if (signals.some(s => s.id === 'newBuyers' && s.level !== 'green')) {
    advice.push('Запустить локальное привлечение с меткой KilBil и учётом ROMI.');
  }
  if (signals.some(s => s.id === 'marketingGap' && s.level !== 'green')) {
    advice.push('Запланировать механику из библиотеки и зафиксировать базу «до» в журнале.');
  }
  if (signals.some(s => ['avgCheck', 'checks'].includes(s.id) && s.level !== 'green')) {
    advice.push('Проверить товарные связки розлив + закуска/рыба и палетную выкладку.');
  }
  return advice.slice(0, 3);
}

/** Итог отклика на пуш по группам active / inactive / unknown. */
export function summarizePushReaction(campaign) {
  const theme = classifyPushTheme(campaign.topic, campaign.message);
  const groups = campaign.groups ?? {};
  const active = groups.active ?? {recipients: 0, buyers: 0, checks: 0, offerBuyers: 0};
  const inactive = groups.inactive ?? {recipients: 0, buyers: 0, checks: 0, offerBuyers: 0};
  const unknown = groups.unknown ?? {recipients: 0, buyers: 0, checks: 0, offerBuyers: 0};
  const reached = (active.recipients ?? 0) + (inactive.recipients ?? 0) + (unknown.recipients ?? 0);
  const buyers = (active.buyers ?? 0) + (inactive.buyers ?? 0) + (unknown.buyers ?? 0);
  const checks = (active.checks ?? 0) + (inactive.checks ?? 0) + (unknown.checks ?? 0);
  const offerBuyers = (active.offerBuyers ?? 0) + (inactive.offerBuyers ?? 0) + (unknown.offerBuyers ?? 0);
  const responseRate = pct(buyers, reached);
  const recoveryRate = pct(inactive.buyers, inactive.recipients);
  const activeRate = pct(active.buyers, active.recipients);
  let verdict = 'Мало данных';
  if (reached >= 20) {
    if ((inactive.buyers ?? 0) > 0 && (recoveryRate ?? 0) >= 8 && (responseRate ?? 0) >= 10) {
      verdict = 'Пуш вернул потеряшек и стимулировал визиты';
    } else if ((responseRate ?? 0) >= 12) {
      verdict = 'Хороший отклик действующих покупателей';
    } else if ((recoveryRate ?? 0) >= 8) {
      verdict = 'Сильнее сработал возврат потеряшек';
    } else if ((responseRate ?? 0) < 5) {
      verdict = 'Слабый отклик — сменить сегмент или предложение';
    } else {
      verdict = 'Умеренный отклик — проверить смысловую нагрузку';
    }
  }
  return {
    theme: theme.id,
    themeLabel: theme.label,
    reached,
    buyers,
    checks,
    offerBuyers,
    responseRate,
    recoveryRate,
    activeRate,
    activeBuyers: active.buyers ?? 0,
    recoveredBuyers: inactive.buyers ?? 0,
    unknownBuyers: unknown.buyers ?? 0,
    visitsPerBuyer: ratio(checks, buyers),
    costPerBuyer: ratio(campaign.cost, buyers),
    verdict,
  };
}

export function buildNetworkBonuses(stores = []) {
  const totals = stores.reduce((acc, s) => {
    const b = s.analytics?.bonuses ?? s.bonuses ?? {};
    acc.registrations += b.registrations ?? 0;
    acc.active += b.activeBuyers ?? 0;
    acc.lost += b.lostBuyers ?? 0;
    acc.balance += b.bonus?.balance ?? b.bonusBalance ?? 0;
    acc.accrued += b.bonus?.accrued ?? b.bonusAccrued ?? 0;
    acc.redeemed += b.bonus?.redeemed ?? b.bonusRedeemed ?? 0;
    acc.cardShareSum += b.cardShare ?? 0;
    acc.cardShareN += Number.isFinite(b.cardShare) ? 1 : 0;
    return acc;
  }, {registrations: 0, active: 0, lost: 0, balance: 0, accrued: 0, redeemed: 0, cardShareSum: 0, cardShareN: 0});
  const byStore = stores.map(s => {
    const b = s.analytics?.bonuses ?? s.bonuses ?? {};
    return {
      id: s.id,
      name: s.name,
      registrations: b.registrations ?? null,
      cardShare: b.cardShare ?? null,
      return30: b.return30 ?? null,
      frequency: b.frequency ?? null,
      redeemShare: b.bonus?.redeemShare ?? pct(b.bonusRedeemed, b.bonusAccrued),
    };
  }).sort((a, b) => (a.cardShare ?? 100) - (b.cardShare ?? 100));
  return {
    totals: {
      ...totals,
      cardShare: totals.cardShareN ? totals.cardShareSum / totals.cardShareN : null,
      redeemShare: pct(totals.redeemed, totals.accrued),
      netBase: totals.active - totals.lost,
    },
    byStore,
    anomalies: stores.flatMap(s => (s.analytics?.bonusAnomalies ?? s.bonusAnomalies ?? []).map(a => ({...a, storeId: s.id, storeName: s.name}))),
  };
}
