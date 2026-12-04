import http from 'k6/http';
import { check } from 'k6';

export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:5041').replace(/\/$/, '');

// only 2xx responses count as success for http_req_failed
// expected responses outside this range (e.g., 409) are declared in the call with `expected`
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }));

export function authHeaders(token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return { headers };
}

export function requestJson(method, path, body, token, name, opts = {}) {
  const { expected = [200], tags = {}, checkBody = true } = opts;
  const params = { ...authHeaders(token), tags: { name, ...tags } };
  const extra = expected.filter((s) => s < 200 || s > 299);
  if (extra.length) params.responseCallback = http.expectedStatuses({ min: 200, max: 299 }, ...extra);

  const res = http.request(method, `${BASE_URL}${path}`, body === undefined || body === null ? null : JSON.stringify(body), params);

  check(res, { [`${name}: expected status`]: (r) => expected.includes(r.status) }, { name });
  if (checkBody && expected.includes(200)) {
    check(res, { [`${name}: non-empty body`]: (r) => !!r.body && r.body.length > 0 }, { name });
  }
  return res;
}

// parallel batch of requests (setup)
// items: [{method, path, body, token, name}] -> responses
export function batchJson(items, expected = [200]) {
  const reqs = items.map((i) => [
    i.method,
    `${BASE_URL}${i.path}`,
    i.body === undefined ? null : JSON.stringify(i.body),
    { ...authHeaders(i.token), tags: { name: i.name || 'setup' } },
  ]);
  const res = http.batch(reqs);
  res.forEach((r, k) => check(r, { [`${items[k].name || 'setup'}: expected status`]: (x) => expected.includes(x.status) }));
  return res;
}

export function parseJson(res) {
  try {
    return res.json();
  } catch (e) {
    return null;
  }
}
