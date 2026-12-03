import { sleep } from 'k6';
import { requestJson } from '../helpers/http.js';
import { registerAndLogin, fetchCatalogCards } from '../helpers/seed.js';

export const options = {
  vus: 1,
  duration: '1m',
  thresholds: {
    http_req_failed: ['rate==0'],
    checks: ['rate==1.0'],
  },
};

export function setup() {
  const baseUrl = __ENV.BASE_URL || 'http://localhost:5041';
  const auth = registerAndLogin(baseUrl, 0, `${Date.now()}`);
  const cards = fetchCatalogCards(baseUrl, 20);
  return { baseUrl, token: auth.token, cardId: cards[0].id };
}

export default function (data) {
  const { baseUrl, token, cardId } = data;

  requestJson('GET', `${baseUrl}/api/cards?page=1&pageSize=20`, null, null, 'get_cards');
  requestJson('GET', `${baseUrl}/api/watchlist`, null, token, 'auth_read');
  requestJson('GET', `${baseUrl}/api/trades`, null, token, 'auth_read');
  requestJson('GET', `${baseUrl}/api/dashboard`, null, token, 'auth_read');
  requestJson('GET', `${baseUrl}/api/alerts`, null, token, 'auth_read');
  requestJson('GET', `${baseUrl}/api/cards/${cardId}/prices?period=24h`, null, token, 'auth_read');

  sleep(1);
}