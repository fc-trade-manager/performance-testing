import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.1/index.js';

import * as pf01 from './scenarios/pf01-smoke.js';
import * as pf02 from './scenarios/pf02-catalog.js';
import * as pf03 from './scenarios/pf03-auth-mix.js';
import * as pf04 from './scenarios/pf04-stress-spike.js';
import * as pf05 from './scenarios/pf05-alerts-cycle.js';

const scenarios = {
  'PF-01': pf01,
  'PF-02': pf02,
  'PF-03': pf03,
  'PF-04': pf04,
  'PF-05': pf05,
};

const selected = scenarios[__ENV.SCENARIO || 'PF-01'];

export const options = selected.options;
export default selected.default;

export function setup() {
  if (typeof selected.setup === 'function') {
    return selected.setup();
  }
}

export function teardown(data) {
  if (typeof selected.teardown === 'function') {
    return selected.teardown(data);
  }
}

export function handleSummary(data) {
  const name = __ENV.SCENARIO || 'PF-01';
  return {
    [`reports/${name}-summary.json`]: JSON.stringify(data, null, 2),
    [`reports/${name}-report.html`]: htmlReport(data),
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
  };
}