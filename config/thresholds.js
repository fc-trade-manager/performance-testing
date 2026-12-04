// targets from the test plan (section 8)
// adjustable via environment variable after baseline
export const LIMITS = {
  catalog: Number(__ENV.T_CATALOG || 300),
  read: Number(__ENV.T_READ || 500),
  write: Number(__ENV.T_WRITE || 600),
  auth: Number(__ENV.T_AUTH || 1000),
};

// routes grouped by category, for thresholds and scenarios
export const ROUTES = {
  catalog: ['GET /api/cards'],
  read: [
    'GET /api/cards/{id}',
    'GET /api/cards/{id}/prices',
    'GET /api/cards/{id}/prices (10k)',
    'GET /api/watchlist',
    'GET /api/trades',
    'GET /api/trades (heavy)',
    'GET /api/dashboard',
    'GET /api/alerts',
  ],
  write: ['POST /api/cards/{id}/prices', 'POST /api/trades', 'POST /api/watchlist'],
  auth: ['POST /api/auth/login', 'POST /api/auth/register'],
};

// returns thresholds for the specified categories
export function thresholdsFor(categories, extra = {}) {
  const t = {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  };
  for (const cat of categories) {
    for (const route of ROUTES[cat]) {
      t[`http_req_duration{name:${route}}`] = [`p(95)<${LIMITS[cat]}`];
    }
  }
  return { ...t, ...extra };
}
