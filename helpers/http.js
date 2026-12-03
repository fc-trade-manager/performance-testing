import http from 'k6/http';
import { check } from 'k6';

export function authHeaders(token) {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  };
}

export function requestJson(method, url, body, token, endpointTag, expectedStatuses = [200]) {
  const params = {
    ...(token ? authHeaders(token) : { headers: { 'Content-Type': 'application/json' } }),
    tags: { name: endpointTag },
  };

  const res = http.request(method, url, body ? JSON.stringify(body) : null, params);

  check(res, {
    [`${endpointTag}: expected status`]: (r) => expectedStatuses.includes(r.status),
    [`${endpointTag}: non-empty body`]: (r) => r.body && r.body.length > 0,
  });

  return res;
}