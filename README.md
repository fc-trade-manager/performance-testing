# FC Trade Manager — Performance Tests

**English** | [Português (BR)](README.pt-BR.md)

![k6](https://img.shields.io/badge/k6-load%20testing-7D64FF?logo=k6&logoColor=white)
[![qa](https://github.com/fc-trade-manager/environment/actions/workflows/qa.yml/badge.svg)](https://github.com/fc-trade-manager/environment/actions/workflows/qa.yml)

**Performance tests** for the [FC Trade Manager](https://github.com/fc-trade-manager/backend) API, written with **k6**. They show that the API handles the expected usage of a portfolio demo and find the points that degrade first. They follow the performance section of the [test plan](https://github.com/fc-trade-manager/docs).

> **Unofficial fan project.** It is not affiliated with, endorsed by or connected to Electronic Arts. All data used by the tests is fictional.
>
> **Never run these tests against production.** Use the ephemeral environment with demo data.

---

## Table of contents

- [Scenarios](#scenarios)
- [Repository structure](#repository-structure)
- [Prerequisites](#prerequisites)
- [Running the tests](#running-the-tests)
- [Targets](#targets)
- [Environment variables](#environment-variables)
- [Reports](#reports)
- [How the suite works](#how-the-suite-works)
- [Known limitations](#known-limitations)
- [Continuous integration](#continuous-integration)
- [Related repositories](#related-repositories)

---

## Scenarios

| ID | Profile | Notes |
| --- | --- | --- |
| PF-01 | Smoke: 1 VU for 1 min, reads and writes; login and sign-up in a short scenario | Zero failures |
| PF-02 | Catalog load: 0→50 VUs in 2 min, 5 min steady | `variant` tag: page, deep-page, filter, search |
| PF-03 | Authenticated mix: 50 VUs for 10 min — 60% watchlist and history, 25% trades and dashboard, 10% price, 5% alerts | Probes: a user with 500 trades and a card with 10,000 snapshots |
| PF-04 | Stress and spike: ramp to 200 VUs; spike 0→150 in 10 s; recovery | Stress and spike limits only report; the recovery limit fails the run |
| PF-05 | Alert cycle: 50 users × 20 cards = 1,000 watchlist items; the prices cross the targets | Max delay ≤ service interval + 5 s; no missing or duplicated alert; API health probe |

## Repository structure

```text
performance-testing/
├── run.js                    # single entry point (SCENARIO=...)
├── scenarios/                # prep, pf01 ... pf05
├── helpers/                  # http, session (token refresh), users, catalog, mix
├── config/thresholds.js      # per-route limits from the test plan
├── scripts/seed-perf-volume.sql
└── reports/                  # JSON and HTML output
```

## Prerequisites

- [k6](https://k6.io) (`winget install k6`).
- The environment from the [environment](https://github.com/fc-trade-manager/environment) repository, in **test mode**:

```bash
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build --wait
```

  Test mode turns the price simulation off and sets the alert interval to 5 seconds. PF-05 reads `ALERT_INTERVAL_SEC` (default 5), which must match the API.
- The card catalog and the price history loaded (see the environment README).

## Running the tests

```powershell
# 1) Create (or check) the 200 pool users and the heavy user. Idempotent.
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PREP run.js

# 2) Volume: 10,000 snapshots on card cards-030, 20 watchlist items and 50 trades per user, 500 trades for the heavy user
Get-Content scripts/seed-perf-volume.sql -Raw | docker exec -i fc-trade-manager-db-1 psql -U postgres -d fctrademanager -v tag=perf -v hot_ref=cards-030

# 3) Scenarios (the hot card is found by ExternalRef; no GUID to copy)
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-01 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-02 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-03 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-04 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-05 run.js
```

PF-01, PF-02 and PF-05 do not depend on `PREP` or the SQL (PF-01 and PF-05 create unique users on every run). PF-03 and PF-04 need steps 1 and 2.

If `psql` rejects the piped file in your shell, run it from a Bash prompt with `< scripts/seed-perf-volume.sql`. The final query of the script prints a check of the totals: 200 users, 4,000 watchlist items, 10,000 trades, 500 trades for the heavy user and at least 10,000 snapshots on the hot card.

## Targets

| Metric | Target |
| --- | --- |
| p95 of `GET /api/cards` | < 300 ms |
| p95 of authenticated reads | < 500 ms |
| p95 of writes (price, trade, watchlist) | < 600 ms |
| p95 of login and sign-up | < 1,000 ms (BCrypt is expensive on purpose) |
| HTTP error rate | < 1% |
| k6 checks | > 99% |

The limits are set per route in `config/thresholds.js` and can be overridden (`-e T_READ=700`). They are subject to adjustment after the first baseline.

## Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `SCENARIO` | `PF-01` | `PREP`, `PF-01` ... `PF-05` |
| `BASE_URL` | `http://localhost:5041` | API |
| `USERS` | `200` | Pool size (PF-04 uses at least 200) |
| `POOL_TAG` | `perf` | Pool name; use the same value in the SQL (`-v tag=`) |
| `HOT_CARD_REF` / `HOT_CARD_ID` | `cards-030` / not set | Card with 10,000 snapshots |
| `ALERT_INTERVAL_SEC` | `5` | PF-05; must match `PriceAlert__CheckIntervalSeconds` |
| `ALERT_USERS` / `ALERT_CARDS` | `50` / `20` | PF-05 (users × cards = watchlist items) |
| `T_CATALOG` / `T_READ` / `T_WRITE` / `T_AUTH` | `300` / `500` / `600` / `1000` | p95 limits in ms |

## Reports

`reports/<scenario>-summary.json` and `reports/<scenario>-report.html` are written at the end of each run. To watch a run live and export the dashboard:

```powershell
$env:K6_WEB_DASHBOARD="true"; $env:K6_WEB_DASHBOARD_EXPORT="reports/PF-04-dashboard.html"
```

![report](docs/img/report.png)

## How the suite works

- **Tags by route.** The `name` tag is the route without ids (`GET /api/watchlist`), so the limits are per route and not only global. Setup requests use `setup ...` names and are outside the limits.
- **Pool of users.** `PREP` creates `k6_<tag>_u1 ... u200@perf.local` and `k6_<tag>_heavy@perf.local`. The scenarios log in to them in `setup()` and renew the 15-minute token when it is about to expire. Tokens are never stored.
- **Volume through SQL.** The SQL is idempotent: it does not duplicate snapshots, watchlist items or trades when run again.
- **No alerts in the mix.** The watchlist targets are outside the price range (buy 300+, sell 14M+) and the prices written by PF-03 and PF-04 stay between 45,000 and 55,000, so the mix does not create alerts. The alert cycle is measured in PF-05.
- **PF-05 is repeatable.** Before each run it sets the price above the buy target, then crosses it.

## Known limitations

- Do not run two scenarios at the same time on the same database: prices are global.
- The pool users are fixed accounts, an exception to the "no fixed accounts" rule of the functional tests, to allow the volume SQL.
- In the CI pipeline the scenarios run on a shared 2-vCPU GitHub runner, together with the API and the database. PF-01, PF-02, PF-03 and PF-05 run there; PF-04 (stress) does not, because the runner would be the bottleneck. If a limit was relaxed for the runner (`T_READ`, `T_WRITE`), the values are in the `perf` job of the `qa` workflow.

## Continuous integration

This suite runs in the `qa` workflow of the [environment](https://github.com/fc-trade-manager/environment#continuous-integration-qa-pipeline) repository, against a fresh test-mode stack on every run. See that README for how to trigger it and where the reports are.

## Related repositories

[backend](https://github.com/fc-trade-manager/backend) · [frontend](https://github.com/fc-trade-manager/frontend) · [environment](https://github.com/fc-trade-manager/environment) · [docs](https://github.com/fc-trade-manager/docs) · [api-testing](https://github.com/fc-trade-manager/api-testing) · [e2e-testing](https://github.com/fc-trade-manager/e2e-testing)
