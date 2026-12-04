import { requestJson, parseJson } from './http.js';

function toMs(iso) {
  const s = /([zZ]|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`; // o back envia UTC
  return Date.parse(s);
}

let session = null;

// valid access token (15 min): renews near expiration -> if refresh fails logs in
export function tokenFor(user) {
  if (!session || session.email !== user.email) {
    session = { email: user.email, token: user.token, refreshToken: user.refreshToken, expMs: toMs(user.expiresAt) };
  }
  if (Date.now() > session.expMs - 60000) {
    let res = requestJson('POST', '/api/auth/refresh', { refreshToken: session.refreshToken }, null, 'POST /api/auth/refresh');
    if (res.status !== 200) {
      res = requestJson('POST', '/api/auth/login', { email: user.email, password: user.password }, null, 'POST /api/auth/login');
    }
    const b = parseJson(res);
    if (b && b.token) session = { email: user.email, token: b.token, refreshToken: b.refreshToken, expMs: toMs(b.expiresAt) };
  }
  return session.token;
}

// one user per VU (pool >= # of VUs avoids concurrent refresh on the same user)
export function userFor(users) {
  return users[(__VU - 1) % users.length];
}
