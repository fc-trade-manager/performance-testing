// PREP: creates (or checks) the 200 pool users and the heavy user
// runs BEFORE the SQL script
//   k6 run -e SCENARIO=PREP run.js
import { ensureUsers, HEAVY_EMAIL, PASSWORD, poolIdentities, TAG } from '../helpers/perf-users.js';

export const options = {
  scenarios: { prep: { executor: 'shared-iterations', vus: 1, iterations: 1, maxDuration: '10m', exec: 'prepare' } },
};

export function prep() {
  const heavy = { email: HEAVY_EMAIL, username: `k6${TAG}heavy`.slice(0, 18), displayName: 'Perf Heavy', password: PASSWORD };
  ensureUsers([...poolIdentities(), heavy]);
  console.log(`Pool "${TAG}" pronto. Agora rode o SQL: psql -v tag=${TAG} -f scripts/seed-perf-volume.sql`);
}
