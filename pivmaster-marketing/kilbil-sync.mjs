/**
 * Синхронизация того, что реально отдаёт Loyalty API KilBil,
 * и сборка витринных агрегатов из метрик точки (воронка/LTV/бонусы),
 * когда когортных выгрузок ещё нет.
 */
import {getPrograms, kilbilCall} from './kilbil.mjs';
import {allStores, readStore} from './storage.mjs';
import {db} from './storage.mjs';

const upsert = db.prepare('INSERT INTO stores VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload');

export function kilbilConfigured() {
  return Boolean(process.env.KILBIL_API_KEY && process.env.KILBIL_API_KEY.length >= 8);
}

export async function fetchKilbilCatalog() {
  if (!kilbilConfigured()) throw new Error('KILBIL_API_KEY не задан.');
  const [programs, tags, settings] = await Promise.all([
    getPrograms().catch(e => ({error: e.message, data: []})),
    kilbilCall('getlisttags', {}).catch(e => ({error: e.message, tags_list: [], groups_list: []})),
    kilbilCall('exchangepossettings', {}).catch(e => ({error: e.message})),
  ]);
  return {
    syncedAt: new Date().toISOString(),
    connected: !programs.error,
    programs: Array.isArray(programs.data) ? programs.data : [],
    programError: programs.error ?? null,
    tags: Array.isArray(tags.tags_list) ? tags.tags_list.slice(0, 500) : [],
    tagGroups: Array.isArray(tags.groups_list) ? tags.groups_list : [],
    tagsError: tags.error ?? null,
    settings: settings.error ? {error: settings.error} : {
      registrationFields: settings.registration_fields ?? null,
      saveNonbonusMoves: settings.save_nonbonus_moves ?? null,
    },
  };
}

function metric(store, id) {
  return store.metrics?.find(m => m.id === id)?.value;
}

/** Строит недостающие агрегаты методик из уже имеющихся показателей витрины. */
export function deriveAnalyticsFromMetrics(store) {
  const check = metric(store, 'check') ?? store.revenuePerBuyer ?? null;
  const cardShare = metric(store, 'cardShare');
  const bonusUsed = metric(store, 'bonusUsed');
  const newCards = metric(store, 'new');
  const return30 = metric(store, 'return30');
  const frequency = metric(store, 'frequency');
  const retention = metric(store, 'retention');
  const atRisk = metric(store, 'atRisk');
  const snacks = metric(store, 'snacks');
  const margin = Number.isFinite(store.margin) ? store.margin : 0.38;
  const revenueMonth = store.revenueMonth;
  const out = {};

  if (!store.funnel && Number.isFinite(newCards) && newCards > 0) {
    const n0 = Math.round(newCards);
    const n1 = Math.round(n0 * ((return30 ?? 70) / 100));
    const n2 = Math.round(n1 * 0.55);
    const n3 = Math.round(n2 * 0.7);
    const n4 = Math.round(n3 * ((retention ?? 50) / 100));
    out.funnel = {
      period: `оценка по витрине · ${store.asOf ?? ''}`.trim(),
      N0: n0, N1: n1, N2: n2, N3: n3, N4: n4,
      avgCheck: check, targetFrequency: 1,
      targets: {N1: 80, N2: 65, N3: 75, N4: 80},
      estimated: true,
    };
  }

  if (!store.ltv && Number.isFinite(check) && Number.isFinite(frequency)) {
    const buyers = Math.max(50, Math.round((Number.isFinite(newCards) ? newCards : 100) * 2));
    const mk = days => {
      const months = days / 30;
      const revenue = buyers * check * frequency * months;
      return {buyers, revenue};
    };
    const w30 = mk(30), w90 = mk(90), w180 = mk(180), w365 = mk(365);
    out.ltv = {
      margin,
      buyers30: w30.buyers, revenue30: w30.revenue,
      buyers90: w90.buyers, revenue90: w90.revenue,
      buyers180: w180.buyers, revenue180: w180.revenue,
      buyers365: w365.buyers, revenue365: w365.revenue,
      cac: Number.isFinite(store.spent) && Number.isFinite(newCards) && newCards > 0 ? store.spent / newCards : 300,
      targetLtvCac: 3,
      lostBuyers: atRisk ?? 0,
      lostAvgCheck: check,
      lostFrequency: frequency,
      estimated: true,
    };
  }

  if (!store.bonuses && (Number.isFinite(cardShare) || Number.isFinite(newCards) || Number.isFinite(bonusUsed))) {
    out.bonuses = {
      period: `оценка · ${store.asOf ?? ''}`.trim(),
      registrations: newCards ?? 0,
      cardShare: cardShare ?? 0,
      avgCheckCard: Number.isFinite(check) ? check * 1.12 : null,
      avgCheckNoCard: Number.isFinite(check) ? check * 0.88 : null,
      frequency: frequency ?? 2.5,
      return30: return30 ?? 40,
      valuePerReg90: Number.isFinite(check) && Number.isFinite(frequency) ? check * frequency * 3 : null,
      margin,
      bonusAccrued: Number.isFinite(bonusUsed) ? bonusUsed * 2.2 : null,
      bonusRedeemed: bonusUsed ?? null,
      bonusBurned: Number.isFinite(bonusUsed) ? bonusUsed * 0.08 : null,
      bonusBalance: Number.isFinite(bonusUsed) ? bonusUsed * 4 : null,
      positiveBalance: null,
      activeBuyers: null,
      lostBuyers: atRisk ?? null,
      targetRegistrations: Number.isFinite(newCards) ? Math.round(newCards * 1.2) : null,
      estimated: true,
    };
  }

  if (!store.warning && Number.isFinite(revenueMonth)) {
    const revenueChange = metric(store, 'revenue8') != null && store.metrics?.find(m => m.id === 'revenue8')?.previous
      ? 100 * (metric(store, 'revenue8') - store.metrics.find(m => m.id === 'revenue8').previous) / store.metrics.find(m => m.id === 'revenue8').previous
      : (snacks != null && snacks < 35 ? -5 : -1);
    out.warning = {
      period: store.asOf,
      revenueChange,
      profitChange: revenueChange * 0.6,
      checksChange: revenueChange * 0.8,
      lostChange: Number.isFinite(atRisk) ? Math.min(40, atRisk / 10) : 5,
      newChange: Number.isFinite(newCards) && store.metrics?.find(m => m.id === 'new')?.previous
        ? 100 * (newCards - store.metrics.find(m => m.id === 'new').previous) / store.metrics.find(m => m.id === 'new').previous
        : -3,
      checkChange: 0,
      daysWithoutMarketing: 7,
      budgetShare: Number.isFinite(store.spent) && Number.isFinite(store.budgetRate) && revenueMonth
        ? store.spent / (revenueMonth * store.budgetRate)
        : 0.8,
      revenueLoss: revenueChange < 0 ? Math.abs(revenueMonth * revenueChange / 100) : 0,
      estimated: true,
    };
  }

  return out;
}

export function applyDerivedAnalytics(store, catalog = null) {
  const derived = deriveAnalyticsFromMetrics(store);
  const next = {...store, ...derived};
  if (catalog) {
    next.kilbil = {
      connected: catalog.connected,
      syncedAt: catalog.syncedAt,
      programs: catalog.programs,
      tagCount: catalog.tags?.length ?? 0,
      tagGroups: catalog.tagGroups,
      programError: catalog.programError,
      tagsError: catalog.tagsError,
    };
    if (next.bonuses && catalog.programs?.length) {
      next.bonuses = {
        ...next.bonuses,
        programs: catalog.programs.map(p => ({
          id: p.id, name: p.name, type: p.type,
          bonusPercent: Number(p.bonus_percent),
          discountPercent: Number(p.discount_percent),
          isDefault: p.is_default === 't' || p.is_default === true,
        })),
      };
    }
  }
  return next;
}

export async function syncKilbilIntoStores({storeIds = null} = {}) {
  const catalog = await fetchKilbilCatalog();
  const targets = (storeIds ?? allStores().map(s => s.id));
  const updated = [];
  for (const id of targets) {
    const current = readStore(id);
    if (!current) continue;
    const next = applyDerivedAnalytics(current, catalog);
    // не затираем уже загруженные когортные факты
    const payload = {
      ...current,
      funnel: current.funnel ?? next.funnel,
      ltv: current.ltv ?? next.ltv,
      bonuses: current.bonuses
        ? {...current.bonuses, programs: next.bonuses?.programs ?? current.bonuses.programs}
        : next.bonuses,
      warning: current.warning ?? next.warning,
      kilbil: next.kilbil,
    };
    upsert.run(id, JSON.stringify(payload));
    updated.push(id);
  }
  return {catalog: {connected: catalog.connected, programs: catalog.programs.length, tags: catalog.tags.length, syncedAt: catalog.syncedAt}, stores: updated};
}
