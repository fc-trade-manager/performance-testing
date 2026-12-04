// PF-01 Smoke: 1 VU for 1 min on all main endpoints (read and write) + login/register in a short scenario
import { sleep } from 'k6';
import http from 'k6/http';
import { BASE_URL, requestJson, parseJson } from '../helpers/http.js';
import { createFreshUsers, PASSWORD } from '../helpers/perf-users.js';
import { fetchAllCards, slim } from '../helpers/catalog.js';
import { tokenFor } from '../helpers/session.js';

export const options = {
  setupTimeout: '2m',
  scenarios: {
    smoke: { executor: 'constant-vus', vus: 1, duration: '1m', exec: 'smoke' },
    // separate scenario for login and registration (BCrypt is expensive so its outside the load mix)
    auth: { executor: 'constant-vus', vus: 2, duration: '30s', exec: 'auth' },
  },
  thresholds: {
    http_req_failed: ['rate==0'], // zero failed requests
    checks: ['rate==1.0'],
    'http_req_duration{name:GET /api/cards}': ['p(95)<300'],
    'http_req_duration{name:GET /api/cards/{id}}': ['p(95)<500'],
    'http_req_duration{name:GET /api/cards/{id}/prices}': ['p(95)<500'],
    'http_req_duration{name:GET /api/watchlist}': ['p(95)<500'],
    'http_req_duration{name:GET /api/trades}': ['p(95)<500'],
    'http_req_duration{name:GET /api/dashboard}': ['p(95)<500'],
    'http_req_duration{name:GET /api/alerts}': ['p(95)<500'],
    'http_req_duration{name:POST /api/cards/{id}/prices}': ['p(95)<600'],
    'http_req_duration{name:POST /api/watchlist}': ['p(95)<600'],
    'http_req_duration{name:POST /api/trades}': ['p(95)<600'],
    'http_req_duration{name:POST /api/auth/login}': ['p(95)<1000'],
    'http_req_duration{name:POST /api/auth/register}': ['p(95)<1000'],
  },
};

export function setup() {
  const runId = `${Date.now()}`.slice(-8);
  const [user] = createFreshUsers(`smoke${runId}`, 1);
  const cards = slim(fetchAllCards());
  return { user, cards, runId };
}

export function smoke(d) {
  const token = tokenFor(d.user);
  const card = d.cards[(__ITER * 3) % d.cards.length];
  const watchCard = d.cards[(__ITER + 40) % d.cards.length]; // distinct cards each iteration

  http.get(`${BASE_URL}/health`, { tags: { name: 'GET /health' } });
  http.get(`${BASE_URL}/health/ready`, { tags: { name: 'GET /health/ready' } });

  requestJson('GET', '/api/cards?page=1&pageSize=20', null, null, 'GET /api/cards');
  requestJson('GET', `/api/cards?name=${encodeURIComponent(card.name.split(' ')[0])}&page=1&pageSize=20`, null, null, 'GET /api/cards');
  requestJson('GET', `/api/cards/${card.id}`, null, token, 'GET /api/cards/{id}');
  requestJson('GET', `/api/cards/${card.id}/prices?period=24h`, null, token, 'GET /api/cards/{id}/prices');
  requestJson('POST', `/api/cards/${card.id}/prices`, { price: 50000 + (__ITER % 10) * 100 }, token, 'POST /api/cards/{id}/prices');
  requestJson('POST', '/api/watchlist', { cardId: watchCard.id, targetBuyPrice: 300, targetSellPrice: 14000000 }, token, 'POST /api/watchlist', { expected: [200, 409] });
  requestJson('GET', '/api/watchlist', null, token, 'GET /api/watchlist');
  requestJson('POST', '/api/trades', { cardId: card.id, type: 'buy', price: 20000, quantity: 1 }, token, 'POST /api/trades');
  requestJson('GET', '/api/trades', null, token, 'GET /api/trades');
  requestJson('GET', '/api/dashboard', null, token, 'GET /api/dashboard');
  requestJson('GET', '/api/alerts', null, token, 'GET /api/alerts');
  sleep(1);
}

export function auth(d) {
  const id = `${d.runId}_${__VU}_${__ITER}`;
  const u = { email: `k6_auth_${id}@perf.local`, username: `k6a${id}`.slice(0, 18), displayName: `Auth ${id}`, password: PASSWORD };
  const reg = requestJson('POST', '/api/auth/register', u, null, 'POST /api/auth/register');
  if (parseJson(reg)) requestJson('POST', '/api/auth/login', { email: u.email, password: u.password }, null, 'POST /api/auth/login');
  sleep(1);
}
