// PF-02 Catalog load (public): ramp up 0→50 VUs in 2 min, 5 min stable
import { sleep } from 'k6';
import { requestJson } from '../helpers/http.js';
import { fetchAllCards } from '../helpers/catalog.js';
import { thresholdsFor } from '../config/thresholds.js';

export const options = {
  scenarios: {
    catalog: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },
        { duration: '5m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
      exec: 'catalog',
    },
  },
  // overall catalog limit + per-variant limit (pagination, filters and search cost)
  thresholds: thresholdsFor(['catalog'], {
    'http_req_duration{name:GET /api/cards,variant:page}': ['p(95)<300'],
    'http_req_duration{name:GET /api/cards,variant:deep-page}': ['p(95)<300'],
    'http_req_duration{name:GET /api/cards,variant:filter}': ['p(95)<300'],
    'http_req_duration{name:GET /api/cards,variant:search}': ['p(95)<300'],
  }),
};

const any = (a) => a[Math.floor(Math.random() * a.length)];
const enc = encodeURIComponent;
const TERMS = (__ENV.SEARCH_TERMS || 'a,er,on,ma,li,ar,sa').split(',');

export function setup() {
  // realistic combinations of position+rarity that exist in the catalog
  const cards = fetchAllCards();
  const combos = {};
  cards.forEach((c) => { combos[`${c.position}|${c.rarity}`] = { position: c.position, rarity: c.rarity }; });
  return {
    totalPages: Math.max(1, Math.ceil(cards.length / 20)),
    combos: Object.values(combos),
    rarities: [...new Set(cards.map((c) => c.rarity))],
    positions: [...new Set(cards.map((c) => c.position))],
  };
}

export function catalog(d) {
  const r = Math.random();
  const tag = (variant) => ({ tags: { variant } });
  if (r < 0.3) {
    requestJson('GET', `/api/cards?page=${1 + Math.floor(Math.random() * 3)}&pageSize=${any([10, 20, 50])}`, null, null, 'GET /api/cards', tag('page'));
  } else if (r < 0.5) {
    requestJson('GET', `/api/cards?page=${1 + Math.floor(Math.random() * d.totalPages)}&pageSize=20`, null, null, 'GET /api/cards', tag('deep-page'));
  } else if (r < 0.8) {
    const k = Math.random();
    let qs;
    if (k < 0.4) qs = `rarity=${enc(any(d.rarities))}`;
    else if (k < 0.6) qs = `position=${enc(any(d.positions))}`;
    else if (k < 0.8) qs = `overall=${80 + Math.floor(Math.random() * 12)}`;
    else { const c = any(d.combos); qs = `position=${enc(c.position)}&rarity=${enc(c.rarity)}&overall=${80 + Math.floor(Math.random() * 6)}`; }
    requestJson('GET', `/api/cards?${qs}&page=1&pageSize=20`, null, null, 'GET /api/cards', tag('filter'));
  } else {
    requestJson('GET', `/api/cards?name=${enc(any(TERMS))}&page=1&pageSize=20`, null, null, 'GET /api/cards', tag('search'));
  }
  sleep(0.5);
}