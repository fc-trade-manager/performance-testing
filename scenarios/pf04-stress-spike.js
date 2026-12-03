import { sleep } from 'k6';
import { requestJson } from '../helpers/http.js';
import { registerAndLogin, fetchCatalogCards } from '../helpers/seed.js';
import { baseThresholds } from '../config/thresholds.js';

export const options = {
  scenarios: {
    ramp_to_200: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 100 },
        { duration: '2m', target: 200 },
        { duration: '1m', target: 200 },
        { duration: '1m', target: 20 }, // recovery
      ],
    },
    spike_150_in_10s: {
      executor: 'ramping-vus',
      startTime: '6m',
      startVUs: 0,
      stages: [
        { duration: '10s', target: 150 },
        { duration: '30s', target: 150 },
        { duration: '20s', target: 0 },
      ],
    },
  },
  thresholds: baseThresholds,
};

export function setup() {
  const baseUrl = __ENV.BASE_URL || 'http://localhost:5041';
  const auth = registerAndLogin(baseUrl, 0, `${Date.now()}`);
  const cards = fetchCatalogCards(baseUrl, 50);
  return { baseUrl, token: auth.token, cardId: cards[0].id };
}

export default function (data) {
  const { baseUrl, token, cardId } = data;
  requestJson('GET', `${baseUrl}/api/cards?page=1&pageSize=20`, null, null, 'get_cards');
  requestJson('GET', `${baseUrl}/api/watchlist`, null, token, 'auth_read');
  requestJson('GET', `${baseUrl}/api/cards/${cardId}/prices?period=24h`, null, token, 'auth_read');
  sleep(0.2);
}