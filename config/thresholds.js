export const baseThresholds = {
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],

  'http_req_duration{name:get_cards}': ['p(95)<300'],
  'http_req_duration{name:auth_read}': ['p(95)<500'],
  'http_req_duration{name:auth_write}': ['p(95)<600'],
  'http_req_duration{name:auth_flow}': ['p(95)<1000'],
};