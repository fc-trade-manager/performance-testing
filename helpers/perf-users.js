// fixed pool of performance users (volume), shared between PREP, SQL and scenarios
// password not the same and tokens are not stored (each run logs in at setup())
import { fail } from 'k6';
import { batchJson, parseJson, requestJson } from './http.js';

export const TAG = __ENV.POOL_TAG || 'perf';
export const POOL_SIZE = Number(__ENV.USERS || 200);
export const PASSWORD = 'PerfPassword#2026';
const CHUNK = 20; // BCrypt is expensive: don't register/login hundreds in parallel

export function poolEmail(i) { return `k6_${TAG}_u${i}@perf.local`; }
export const HEAVY_EMAIL = `k6_${TAG}_heavy@perf.local`;

function identity(email, label) {
  const local = email.split('@')[0];
  return { email, username: local.replace('k6_', 'k6').slice(0, 18), displayName: `Perf ${label}`, password: PASSWORD };
}

export function poolIdentities(count = POOL_SIZE) {
  const list = [];
  for (let i = 1; i <= count; i++) list.push(identity(poolEmail(i), `User ${i}`));
  return list;
}

// PREP: creates the pool (if it already exists, just check login)
export function ensureUsers(identities) {
  for (let s = 0; s < identities.length; s += CHUNK) {
    const part = identities.slice(s, s + CHUNK);
    const res = batchJson(part.map((u) => ({ method: 'POST', path: '/api/auth/register', body: u, name: 'prep register' })), [200, 400, 409]);
    res.forEach((r, k) => {
      if (r.status === 200) return;
      const l = requestJson('POST', '/api/auth/login', { email: part[k].email, password: part[k].password }, null, 'prep login');
      if (l.status !== 200) fail(`usuário ${part[k].email} não existe e não pôde ser criado: ${r.status} ${r.body}`);
    });
  }
}

// login in batch; returns [{email,password,token,refreshToken,expiresAt}]
export function loginPool(identities) {
  const out = [];
  for (let s = 0; s < identities.length; s += CHUNK) {
    const part = identities.slice(s, s + CHUNK);
    const res = batchJson(part.map((u) => ({ method: 'POST', path: '/api/auth/login', body: { email: u.email, password: u.password }, name: 'setup login' })));
    res.forEach((r, k) => {
      const b = parseJson(r);
      if (!b || !b.token) fail(`login falhou para ${part[k].email} (${r.status}). Rode antes: SCENARIO=PREP e o SQL.`);
      out.push({ email: part[k].email, password: part[k].password, token: b.token, refreshToken: b.refreshToken, expiresAt: b.expiresAt });
    });
  }
  return out;
}

// new and unique users (PF-01 and PF-05: no fixed accounts)
export function createFreshUsers(prefix, count) {
  const ids = [];
  for (let i = 1; i <= count; i++) {
    ids.push({ email: `k6_${prefix}_${i}@perf.local`, username: `k6${prefix.slice(-6)}${i}`.slice(0, 18), displayName: `Perf ${prefix} ${i}`, password: PASSWORD });
  }
  const out = [];
  for (let s = 0; s < ids.length; s += CHUNK) {
    const part = ids.slice(s, s + CHUNK);
    const res = batchJson(part.map((u) => ({ method: 'POST', path: '/api/auth/register', body: u, name: 'setup register' })));
    res.forEach((r, k) => {
      const b = parseJson(r);
      if (!b || !b.token) fail(`cadastro falhou (${r.status}): ${r.body}`);
      out.push({ email: part[k].email, password: part[k].password, token: b.token, refreshToken: b.refreshToken, expiresAt: b.expiresAt });
    });
  }
  return out;
}
