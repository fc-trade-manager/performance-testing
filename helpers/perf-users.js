import http from 'k6/http';
import { check, fail } from 'k6';

export function createPerfUsers(baseUrl, count = 200, runId = `${Date.now()}`) {
  const users = [];

  for (let i = 1; i <= count; i++) {
    const payload = JSON.stringify({
      email: `k6_${runId}_u${i}@perf.local`,
      username: `k6_${runId.slice(-5)}_${i}`.slice(0, 18),
      displayName: `Perf User ${i}`,
      password: 'PerfPassword#2026',
    });

    const res = http.post(`${baseUrl}/api/auth/register`, payload, {
      headers: { 'Content-Type': 'application/json' },
      tags: { name: 'auth_flow' },
    });

    const ok = check(res, {
      'register returned 200': (r) => r.status === 200,
    });

    if (!ok) {
      fail(`Failed to create user ${i}: ${res.status} - ${res.body}`);
    }

    const body = res.json();
    users.push({
      userId: body.userId,
      email: body.email,
      token: body.token,
    });
  }

  return users;
}