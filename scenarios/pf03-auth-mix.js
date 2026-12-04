// PF-03 Authenticated mix: 50 VUs for 10 min — 60% watchlist/history, 25% trades/dashboard, 10% price, 5% alerts
// prerequisites: SCENARIO=PREP + scripts/seed-perf-volume.sql
import { fail } from 'k6';
import { fetchAllCards, findHotCard, slim } from '../helpers/catalog.js';
import { heavyHistoryProbe, heavyTradesProbe, mixIteration } from '../helpers/mix.js';
import { HEAVY_EMAIL, loginPool, PASSWORD, poolIdentities } from '../helpers/perf-users.js';
import { thresholdsFor } from '../config/thresholds.js';

export const options = {
  setupTimeout: '10m',
  scenarios: {
    mix: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 50 },
        { duration: '10m', target: 50 },
        { duration: '10s', target: 0 },
      ],
      exec: 'mix',
    },
    // fixed output probes: user with 500 trades and card with 10,000 snapshots
    heavy_trades: { executor: 'constant-arrival-rate', rate: 1, timeUnit: '1s', duration: '10m', preAllocatedVUs: 2, maxVUs: 5, startTime: '30s', exec: 'heavyTrades' },
    heavy_history: { executor: 'constant-arrival-rate', rate: 1, timeUnit: '1s', duration: '10m', preAllocatedVUs: 2, maxVUs: 5, startTime: '30s', exec: 'heavyHistory' },
  },
  thresholds: thresholdsFor(['read', 'write']),
};

export function setup() {
  const users = loginPool(poolIdentities());
  const [heavy] = loginPool([{ email: HEAVY_EMAIL, password: PASSWORD }]);
  const cards = fetchAllCards();
  const hotCard = findHotCard(cards);
  if (!users.length) fail('pool vazio');
  return { users, heavy, cards: slim(cards), hotCard: { id: hotCard.id, name: hotCard.name } };
}

export const mix = mixIteration;
export const heavyTrades = heavyTradesProbe;
export const heavyHistory = heavyHistoryProbe;
