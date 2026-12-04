import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/2.4.0/dist/bundle.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

import * as prep from './scenarios/prep.js';
import * as pf01 from './scenarios/pf01-smoke.js';
import * as pf02 from './scenarios/pf02-catalog.js';
import * as pf03 from './scenarios/pf03-auth-mix.js';
import * as pf04 from './scenarios/pf04-stress-spike.js';
import * as pf05 from './scenarios/pf05-alerts-cycle.js';

const scenarios = { PREP: prep, 'PF-01': pf01, 'PF-02': pf02, 'PF-03': pf03, 'PF-04': pf04, 'PF-05': pf05 };
const name = __ENV.SCENARIO || 'PF-01';
const selected = scenarios[name];
if (!selected) throw new Error(`SCENARIO inválido: ${name}. Use PREP, PF-01, PF-02, PF-03, PF-04 ou PF-05.`);

export const options = selected.options;

// "exec" functions referenced by each scenario's options: delegate to the selected scenario
const run = (fn) => (data) => (selected[fn] ? selected[fn](data) : undefined);
export const prepare = run('prep');
export const smoke = run('smoke');
export const auth = run('auth');
export const catalog = run('catalog');
export const mix = run('mix');
export const heavyTrades = run('heavyTrades');
export const heavyHistory = run('heavyHistory');
export const recovery = run('recovery');
export const cycle = run('cycle');
export const probe = run('probe');

export function setup() {
  return typeof selected.setup === 'function' ? selected.setup() : undefined;
}
export function teardown(data) {
  if (typeof selected.teardown === 'function') selected.teardown(data);
}

export function handleSummary(data) {
  return {
    [`reports/${name}-summary.json`]: JSON.stringify(data, null, 2),
    [`reports/${name}-report.html`]: htmlReport(data),
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
  };
}