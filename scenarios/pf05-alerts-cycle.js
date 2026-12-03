import { check, sleep } from 'k6';
import { requestJson } from '../helpers/http.js';
import { registerAndLogin, fetchCatalogCards } from '../helpers/seed.js';

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

export function setup() {
  const baseUrl = __ENV.BASE_URL || 'http://localhost:5041';
  const runId = `${Date.now()}`;
  const cards = fetchCatalogCards(baseUrl, 100);

  // Ex.: 50 usuários x 20 cartas = 1.000 itens de watchlist
  const seeded = [];
  for (let uIdx = 0; uIdx < 50; uIdx++) {
    const auth = registerAndLogin(baseUrl, uIdx, runId);
    for (let cIdx = 0; cIdx < 20; cIdx++) {
      const card = cards[(uIdx * 20 + cIdx) % cards.length];
      requestJson(
        'POST',
        `${baseUrl}/api/watchlist`,
        { cardId: card.id, targetBuyPrice: 5000, targetSellPrice: 10000 },
        auth.token,
        'auth_write',
        [200, 409]
      );
    }
    seeded.push({ token: auth.token, cardId: cards[(uIdx * 20) % cards.length].id });
  }

  return { baseUrl, seeded };
}

export default function (data) {
  const { baseUrl, seeded } = data;
  const intervalSec = Number(__ENV.ALERT_INTERVAL_SEC || 10);
  const maxWaitSec = intervalSec + 5;

  const t0 = Date.now();
  for (let i = 0; i < seeded.length; i++) {
    requestJson(
      'POST',
      `${baseUrl}/api/cards/${seeded[i].cardId}/prices`,
      { price: 4000 },
      seeded[i].token,
      'auth_write'
    );
  }

  let detected = false;
  let elapsedSec = 0;

  while (elapsedSec <= maxWaitSec + 5) {
    const res = requestJson('GET', `${baseUrl}/api/alerts`, null, seeded[0].token, 'auth_read');
    const alerts = res.json() || [];
    if (alerts.some((a) => a.kind === 'buy' && a.triggeredPrice === 4000)) {
      detected = true;
      elapsedSec = (Date.now() - t0) / 1000;
      break;
    }
    sleep(1);
    elapsedSec = (Date.now() - t0) / 1000;
  }

  check(null, {
    'alert shown within interval + 5s': () => detected && elapsedSec <= maxWaitSec,
  });
}