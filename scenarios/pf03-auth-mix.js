import { sleep } from 'k6';
import { requestJson } from '../helpers/http.js';
import { registerAndLogin, fetchCatalogCards } from '../helpers/seed.js';
import { baseThresholds } from '../config/thresholds.js';

export const options = {
  vus: 50,
  duration: '10m',
  thresholds: baseThresholds,
};

export function setup() {
  const baseUrl = __ENV.BASE_URL || 'http://localhost:5041';
  const runId = `${Date.now()}`;
  const cards = fetchCatalogCards(baseUrl, 100);
  const hotCardId = __ENV.HOT_CARD_ID || cards[0].id;
  const heavyTradesToken = __ENV.HEAVY_TRADES_TOKEN || null;

  const users = [];
  for (let i = 0; i < 50; i++) {
    const u = registerAndLogin(baseUrl, i, runId);
    users.push({ token: u.token });
  }

  return { baseUrl, users, cards, hotCardId, heavyTradesToken };
}

export default function (data) {
  const { baseUrl, users, cards, hotCardId, heavyTradesToken } = data;
  const user = users[__VU % users.length];
  const roll = Math.random() * 100;

  if (roll < 60) {
    // 60%: watchlist + historical prices
    const targetCardId = Math.random() < 0.3 ? hotCardId : cards[__ITER % cards.length].id;
    const period = ['24h', '7d', '30d'][__ITER % 3];
    requestJson('GET', `${baseUrl}/api/watchlist?sortBy=change`, null, user.token, 'auth_read');
    requestJson(
      'GET',
      `${baseUrl}/api/cards/${targetCardId}/prices?period=${period}`,
      null,
      user.token,
      'auth_read'
    );
  } else if (roll < 85) {
    // 25%: trades + dashboard
    const tokenForTrades = heavyTradesToken && __VU === 1 ? heavyTradesToken : user.token;
    requestJson('GET', `${baseUrl}/api/trades`, null, tokenForTrades, 'auth_read');
    requestJson('GET', `${baseUrl}/api/dashboard`, null, tokenForTrades, 'auth_read');
  } else if (roll < 95) {
    // 10%: price update
    const cardId = cards[(__VU + __ITER) % cards.length].id;
    const price = 1000 + Math.floor(Math.random() * 50000);
    requestJson(
      'POST',
      `${baseUrl}/api/cards/${cardId}/prices`,
      { price },
      user.token,
      'auth_write'
    );
  } else {
    // 5%: alerts
    requestJson('GET', `${baseUrl}/api/alerts`, null, user.token, 'auth_read');
  }

  sleep(0.3);
}