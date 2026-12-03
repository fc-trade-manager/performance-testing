import { sleep } from 'k6';
import { requestJson } from '../helpers/http.js';
import { baseThresholds } from '../config/thresholds.js';

export const options = {
  scenarios: {
    catalog_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '2m', target: 50 },
        { duration: '5m', target: 50 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: baseThresholds,
};

const positions = ['ST', 'CM', 'CB', 'GK', 'LW', 'RW'];
const rarities = ['Gold Common', 'Gold Rare', 'Hero', 'Icon'];

export default function () {
  const baseUrl = __ENV.BASE_URL || 'http://localhost:5041';
  const page = Math.floor(Math.random() * 5) + 1;
  const pageSize = [10, 20, 50][Math.floor(Math.random() * 3)];
  const overall = 80 + Math.floor(Math.random() * 12);
  const pos = positions[Math.floor(Math.random() * positions.length)];
  const rarity = rarities[Math.floor(Math.random() * rarities.length)];

  const query = `page=${page}&pageSize=${pageSize}&overall=${overall}&position=${pos}&rarity=${rarity}`;
  requestJson('GET', `${baseUrl}/api/cards?${query}`, null, null, 'get_cards');
  sleep(0.5);
}