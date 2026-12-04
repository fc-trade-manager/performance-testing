import { sleep } from 'k6';
import { requestJson } from './http.js';
import { tokenFor, userFor } from './session.js';

const any = (arr) => arr[Math.floor(Math.random() * arr.length)];
const rnd = (a, b) => Math.floor(a + Math.random() * (b - a + 1));

// prices written are in a narrow band and far from the SQL targets (buy 300+, sell 14M+): the mix does not generate alerts
// alert cycle in PF05
const priceBand = () => rnd(45000, 55000);

function watchlistAndHistory(d, token) {
  const r = Math.random();
  if (r < 0.4) {
    requestJson('GET', `/api/watchlist?sortBy=${any(['name', 'price', 'change'])}`, null, token, 'GET /api/watchlist');
  } else if (r < 0.97) {
    const hot = Math.random() < 0.3;
    const card = hot ? d.hotCard : any(d.cards);
    const period = any(['24h', '7d', '30d']);
    requestJson('GET', `/api/cards/${card.id}/prices?period=${period}`, null, token, hot ? 'GET /api/cards/{id}/prices (10k)' : 'GET /api/cards/{id}/prices', { tags: { period } });
  } else {
    // write to watchlist (409 = card already in list; expected)
    requestJson('POST', '/api/watchlist', { cardId: any(d.cards).id, targetBuyPrice: 300, targetSellPrice: 14000000 }, token, 'POST /api/watchlist', { expected: [200, 409] });
  }
}

function tradesAndDashboard(d, token) {
  const r = Math.random();
  if (r < 0.4) requestJson('GET', '/api/trades', null, token, 'GET /api/trades');
  else if (r < 0.8) requestJson('GET', '/api/dashboard', null, token, 'GET /api/dashboard');
  else requestJson('POST', '/api/trades', { cardId: any(d.cards).id, type: 'buy', price: rnd(10000, 60000), quantity: 1 }, token, 'POST /api/trades');
}

// 60% watchlist/history, 25% trades/dashboard, 10% price, 5% alerts
export function mixIteration(d) {
  const token = tokenFor(userFor(d.users));
  const roll = Math.random() * 100;
  if (roll < 60) watchlistAndHistory(d, token);
  else if (roll < 85) tradesAndDashboard(d, token);
  else if (roll < 95) requestJson('POST', `/api/cards/${any(d.cards).id}/prices`, { price: priceBand() }, token, 'POST /api/cards/{id}/prices');
  else requestJson('GET', '/api/alerts', null, token, 'GET /api/alerts');
  sleep(Math.random() * 0.7 + 0.3); // think time 0,3–1,0 s
}

// probe: 500 trades, 10k snapshots, 1k watchlist, 1k alerts
export function heavyTradesProbe(d) {
  requestJson('GET', '/api/trades', null, tokenFor(d.heavy), 'GET /api/trades (heavy)');
}

// probe: 10k snapshots card history
export function heavyHistoryProbe(d) {
  requestJson('GET', `/api/cards/${d.hotCard.id}/prices?period=30d`, null, tokenFor(d.users[0]), 'GET /api/cards/{id}/prices (10k)');
}
