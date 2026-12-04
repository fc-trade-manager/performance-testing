// PF-05 Alerts cycle: 1,000 watchlist items (50 users × 20 cards)
import { sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { batchJson, parseJson, requestJson } from '../helpers/http.js';
import { fetchAllCards } from '../helpers/catalog.js';
import { createFreshUsers } from '../helpers/perf-users.js';

const INTERVAL = Number(__ENV.ALERT_INTERVAL_SEC || 5);
const MAX_DELAY_MS = (INTERVAL + 5) * 1000;
const USERS = Number(__ENV.ALERT_USERS || 50);
const CARDS = Number(__ENV.ALERT_CARDS || 20); // USERS × CARDS = 1.000 items
const ABOVE = 50000; // price before crossing (above the buy target)
const BELOW = 35000; // price that crosses the buy target (40.000)

const alertDelay = new Trend('alert_delay_ms', true);
const alertsMissing = new Counter('alerts_missing');
const alertsDuplicated = new Counter('alerts_duplicated');

export const options = {
  setupTimeout: '10m',
  scenarios: {
    cycle: { executor: 'shared-iterations', vus: 1, iterations: 1, maxDuration: '10m', exec: 'cycle' },
    // the API cannot crash during the cycle
    api_probe: { executor: 'constant-arrival-rate', rate: 2, timeUnit: '1s', duration: '1m', preAllocatedVUs: 2, maxVUs: 5, startTime: '5s', exec: 'probe' },
  },
  thresholds: {
    alert_delay_ms: [`max<${MAX_DELAY_MS}`], // delay <= service interval + 5 s (all alerts)
    alerts_missing: ['count==0'],
    alerts_duplicated: ['count==0'],
    'http_req_duration{name:probe GET /api/cards}': ['p(95)<500'],
    'http_req_duration{name:probe GET /health/ready}': ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  const cards = fetchAllCards().slice(60, 60 + CARDS);
  const users = createFreshUsers(`alert${`${Date.now()}`.slice(-8)}`, USERS);

  // 1. repeatability: the price starts ABOVE the buy target regardless of the card state
  batchJson(cards.map((c) => ({ method: 'POST', path: `/api/cards/${c.id}/prices`, body: { price: ABOVE }, token: users[0].token, name: 'setup price' })));
  // 2. 1.000 items: buy 40.000 / sell 90.000
  cards.forEach((c) => {
    batchJson(users.map((u) => ({ method: 'POST', path: '/api/watchlist', body: { cardId: c.id, targetBuyPrice: 40000, targetSellPrice: 90000 }, token: u.token, name: 'setup watchlist' })));
  });
  // 3. lets the service observe the "above target" state before crossing
  sleep(INTERVAL * 2 + 1);

  return { users: users.map((u) => ({ token: u.token })), cards: cards.map((c) => ({ id: c.id, name: c.name })) };
}

function readAlerts(users) {
  const res = batchJson(users.map((u) => ({ method: 'GET', path: '/api/alerts', token: u.token, name: 'poll GET /api/alerts' })));
  return res.map((r) => parseJson(r) || []);
}

export function cycle(d) {
  const expected = d.cards.length;
  const done = new Array(d.users.length).fill(false);

  // 4. crosses the buy target for all cards
  const t0 = Date.now();
  batchJson(d.cards.map((c) => ({ method: 'POST', path: `/api/cards/${c.id}/prices`, body: { price: BELOW }, token: d.users[0].token, name: 'POST /api/cards/{id}/prices' })));

  // 5. polling every 1 s: when each user received all their alerts
  const deadline = t0 + MAX_DELAY_MS + 30000;
  while (Date.now() < deadline && done.some((x) => !x)) {
    readAlerts(d.users).forEach((list, i) => {
      if (!done[i] && list.filter((a) => a.kind === 'buy').length >= expected) {
        done[i] = true;
        alertDelay.add(Date.now() - t0);
      }
    });
    sleep(1);
  }
  alertsMissing.add(done.filter((x) => !x).length);

  // 6. waits more service cycles and checks for duplicates (1 alert per card and user)
  sleep(INTERVAL * 2 + 1);
  readAlerts(d.users).forEach((list) => {
    const perCard = {};
    list.forEach((a) => { perCard[a.cardName] = (perCard[a.cardName] || 0) + 1; });
    if (list.length > expected || Object.values(perCard).some((n) => n > 1)) alertsDuplicated.add(1);
  });
}

export function probe() {
  requestJson('GET', '/api/cards?page=1&pageSize=20', null, null, 'probe GET /api/cards');
  requestJson('GET', '/health/ready', null, null, 'probe GET /health/ready', { checkBody: false });
}
