/**
 * Поиск групп ВК и блогеров по городу и бюджету (§9).
 * Нужен VK_ACCESS_TOKEN (пользовательский или сервисный с доступом к groups/database).
 */
import {platforms} from './public/core.js';

const apiVersion = process.env.VK_API_VERSION ?? '5.199';
const endpoint = 'https://api.vk.com/method/';

function token() {
  const value = process.env.VK_ACCESS_TOKEN;
  if (!value || value.length < 10) throw new Error('Задайте VK_ACCESS_TOKEN для автопоиска площадок.');
  return value;
}

async function vk(method, params = {}) {
  const body = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== '')),
    access_token: token(),
    v: apiVersion,
  });
  const response = await fetch(endpoint + method, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body,
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`VK ${method}: HTTP ${response.status}`);
  const data = await response.json();
  if (data.error) throw new Error(`VK ${method}: ${data.error.error_msg || data.error.error_code}`);
  return data.response;
}

export async function resolveCityId(city) {
  const q = String(city || '').trim();
  if (!q) throw new Error('Укажите город точки.');
  const response = await vk('database.getCities', {country_id: 1, q, count: 5, need_all: 0});
  const item = response?.items?.[0];
  if (!item?.id) throw new Error(`VK не нашёл город «${q}».`);
  return {id: item.id, title: item.title};
}

function estimatePrice(members, kind) {
  if (!Number.isFinite(members) || members <= 0) return null;
  if (kind === 'group') return Math.max(500, Math.round(members * 0.04));
  return Math.max(1500, Math.round(members * 0.25));
}

function estimateViews(members, engagement = 0.04) {
  if (!Number.isFinite(members)) return null;
  return Math.max(50, Math.round(members * engagement));
}

function mapGroup(item, city, budget) {
  const members = Number(item.members_count);
  const price = estimatePrice(members, 'group');
  if (!Number.isFinite(price) || price > budget) return null;
  const views = estimateViews(members, 0.05);
  return {
    name: item.name,
    platform: 'ВКонтакте',
    city,
    subs: members,
    views,
    local: 70,
    adult: 95,
    price,
    engagement: 4,
    fraud: members > 0 && views / members < 0.01,
    days: 7,
    source: 'vk',
    url: item.screen_name ? `https://vk.com/${item.screen_name}` : undefined,
    vkId: item.id,
  };
}

function mapBlogger(item, city, budget, platform = 'ВКонтакте') {
  const members = Number(item.members_count ?? item.followers_count ?? item.subscribers_count);
  const price = estimatePrice(members, 'blogger');
  if (!Number.isFinite(price) || price > budget) return null;
  const views = estimateViews(members, 0.12);
  return {
    name: item.name || item.screen_name || `id${item.id}`,
    platform,
    city,
    subs: members,
    views,
    local: 55,
    adult: 92,
    price,
    engagement: 5,
    fraud: false,
    source: 'vk',
    url: item.screen_name ? `https://vk.com/${item.screen_name}` : undefined,
    vkId: item.id,
  };
}

const groupQueries = city => [
  city,
  `подслушано ${city}`,
  `${city} новости`,
  `рыбалка ${city}`,
];

const bloggerQueries = city => [
  `блогер ${city}`,
  `${city} обзор`,
  `${city} еда`,
];

async function searchGroups(cityId, city, budget) {
  const found = new Map();
  for (const q of groupQueries(city)) {
    const response = await vk('groups.search', {
      q, city_id: cityId, type: 'group', sort: 2, count: 20,
    });
    for (const row of response?.items ?? []) {
      if (found.has(row.id)) continue;
      const mapped = mapGroup(row, city, budget);
      if (mapped) found.set(row.id, mapped);
    }
  }
  return [...found.values()];
}

async function searchBloggers(cityId, city, budget, platformFilter) {
  const found = new Map();
  const wantVk = platformFilter === 'Все площадки' || platformFilter === 'ВКонтакте';
  if (wantVk) {
    for (const q of bloggerQueries(city)) {
      const response = await vk('groups.search', {
        q, city_id: cityId, type: 'page', sort: 2, count: 20,
      });
      for (const row of response?.items ?? []) {
        if (found.has(row.id)) continue;
        const mapped = mapBlogger(row, city, budget, 'ВКонтакте');
        if (mapped) found.set(row.id, mapped);
      }
    }
  }
  // Telegram / Дзен / Rutube — без отдельных API в MVP помечаем как заявки на ручную проверку,
  // если пользователь явно выбрал такую площадку и VK что-то нашёл по тематике города.
  if (platformFilter !== 'Все площадки' && platformFilter !== 'ВКонтакте' && platforms.includes(platformFilter)) {
    return [...found.values()].slice(0, 5).map(row => ({
      ...row,
      platform: platformFilter,
      name: `${row.name} · перенос на ${platformFilter}`,
      note: 'Кандидат из ВК; размещение покупайте только на выбранной площадке, не в Instagram.',
    }));
  }
  return [...found.values()];
}

export async function searchPlatforms({
  city,
  groupBudget = 3000,
  bloggerBudget = 10000,
  platform = 'Все площадки',
} = {}) {
  const place = await resolveCityId(city);
  const [groups, bloggers] = await Promise.all([
    searchGroups(place.id, place.title, groupBudget),
    searchBloggers(place.id, place.title, bloggerBudget, platform),
  ]);
  return {
    city: place.title,
    cityId: place.id,
    groups: groups.sort((a, b) => (b.subs ?? 0) - (a.subs ?? 0)).slice(0, 25),
    bloggers: bloggers.sort((a, b) => (b.subs ?? 0) - (a.subs ?? 0)).slice(0, 25),
    document: '§ 9 · Автопоиск площадок VK',
  };
}

export const vkSearchEnabled = () => Boolean(process.env.VK_ACCESS_TOKEN && process.env.VK_ACCESS_TOKEN.length >= 10);
