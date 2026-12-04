// PF-04 Stress and spike: ramp up to 200 VUs -> spike 0→150 VUs in 10 s -> recovery with low load
// goal: find the point where p95/errors exceed the limit
// can use the dashboard (K6_WEB_DASHBOARD=true) to see errors over time
import { requestJson } from '../helpers/http.js';
import { fetchAllCards, findHotCard, slim } from '../helpers/catalog.js';
import { mixIteration } from '../helpers/mix.js';
import { loginPool, poolIdentities } from '../helpers/perf-users.js';
import { tokenFor } from '../helpers/session.js';
import { LIMITS } from '../config/thresholds.js';

const soft = (t) => [{ threshold: t, abortOnFail: false }];

export const options = {
  setupTimeout: '10m',
  scenarios: {
    stress: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },
        { duration: '2m', target: 200 },
        { duration: '3m', target: 200 },
        { duration: '1m', target: 0 },
      ],
      exec: 'mix',
    },
    // starts after stress ends (8 min) + 1 min of breathing
    spike: {
      executor: 'ramping-vus',
      startTime: '9m',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 150 },
        { duration: '1m', target: 150 },
        { duration: '10s', target: 0 },
      ],
      exec: 'mix',
    },
    // recovery: low load right after the spike (spike ends at 10m20s)
    recovery: { executor: 'constant-vus', vus: 2, duration: '3m', startTime: '10m30s', exec: 'recovery' },
  },
  thresholds: {
    'http_req_failed{scenario:stress}': soft('rate<0.01'),
    'http_req_duration{scenario:stress}': soft(`p(95)<${LIMITS.read}`),
    'http_req_failed{scenario:spike}': soft('rate<0.05'),
    'http_req_duration{scenario:spike}': soft(`p(95)<${LIMITS.read * 2}`),
    // after the spike the system must return to normal limits
    'http_req_failed{scenario:recovery}': ['rate<0.01'],
    'http_req_duration{scenario:recovery}': [`p(95)<${LIMITS.read}`],
  },
};

export function setup() {
  // pool of at least 200 users: no VU shares a user (refresh token)
  const users = loginPool(poolIdentities(Math.max(200, Number(__ENV.USERS || 200))));
  const cards = fetchAllCards();
  const hotCard = findHotCard(cards);
  return { users, cards: slim(cards), hotCard: { id: hotCard.id, name: hotCard.name } };
}

export const mix = mixIteration;

export function recovery(d) {
  const token = tokenFor(d.users[0]);
  requestJson('GET', '/api/watchlist', null, token, 'GET /api/watchlist');
  requestJson('GET', '/api/dashboard', null, token, 'GET /api/dashboard');
}
