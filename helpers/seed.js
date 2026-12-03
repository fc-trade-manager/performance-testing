import http from 'k6/http';
import { check, fail } from 'k6';

export function registerAndLogin(baseUrl, index, runId) {
  const payload = JSON.stringify({
    email: `perf_${runId}_${index}@test.local`,
    username: `u_${runId.slice(-6)}_${index}`.slice(0, 18),
    displayName: `Perf User ${index}`,
    password: 'PerfUser#2026!',
  });

  const res = http.post(`${baseUrl}/api/auth/register`, payload, {
    headers: { 'Content-Type': 'application/json' },
    tags: { name: 'auth_flow' },
  });

  const ok = check(res, { 'register 200': (r) => r.status === 200 });
  if (!ok) {
    fail(`Failed to register user ${index}: ${res.status} ${res.body}`);
  }

  return res.json();
}

export function fetchCatalogCards(baseUrl, pageSize = 100) {
  const res = http.get(`${baseUrl}/api/cards?page=1&pageSize=${pageSize}`, {
    tags: { name: 'get_cards' },
  });
  if (res.status !== 200) {
    fail(`Failed to fetch catalog cards: ${res.status}`);
  }
  return res.json().items || [];
}