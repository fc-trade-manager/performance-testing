-- volume for some of the scenarios (test plan sec 9), run AFTER prep
--
-- docker exec -i fc-postgres psql -U postgres -d fctrademanager -v tag=perf -v hot_ref=cards-030 < scripts/seed-perf-volume.sql
--
-- can be run again without creating duplicates (snapshots are only added if a card has < 10,000 entries
-- watchlist targets are set OUTSIDE the price range (buy 300+, sell 14M+): the PF-03/PF-04 mix does not trigger any alerts
\set ON_ERROR_STOP on
\if :{?tag}
\else
  \set tag perf
\endif
\if :{?hot_ref}
\else
  \set hot_ref cards-030
\endif

BEGIN;
-- 1. 10k snapshots on "hot card" (RNF04)
WITH target_card AS (
    SELECT c."Id"
    FROM "Cards" c
    WHERE c."ExternalRef" = :'hot_ref'
      AND (SELECT COUNT(*) FROM "PriceSnapshots" p WHERE p."CardId" = c."Id") < 10000
),
series_10k AS (
    SELECT ROW_NUMBER() OVER (ORDER BY gs) AS seq, gs AS ts
    FROM generate_series(NOW() - INTERVAL '10000 minutes', NOW() - INTERVAL '1 minute', INTERVAL '1 minute') AS gs
)
INSERT INTO "PriceSnapshots" ("Id", "CardId", "Price", "Source", "RecordedAt")
SELECT
    gen_random_uuid(),
    tc."Id",
    (15000 + ((s.seq * 37) % 12000) + CASE WHEN EXTRACT(ISODOW FROM s.ts) = 5 THEN 1500 ELSE 0 END)::int,
    'simulated',
    s.ts
FROM target_card tc
CROSS JOIN series_10k s;

-- 2. 20 watchlist items per user in the pool
WITH perf_users AS (
    SELECT u."Id" AS user_id
    FROM "Users" u
    WHERE u."Email" LIKE 'k6\_' || :'tag' || '\_u%@perf.local'
),
catalog_20 AS (
    SELECT t."Id" AS card_id, ROW_NUMBER() OVER (ORDER BY t."ExternalRef", t."Id") AS rn
    FROM (SELECT "Id", "ExternalRef" FROM "Cards" ORDER BY "ExternalRef", "Id" LIMIT 20) t
)
INSERT INTO "WatchlistItems" ("Id", "UserId", "CardId", "BuyTarget", "SellTarget", "BuyAlertTriggered", "SellAlertTriggered", "CreatedAt")
SELECT
    gen_random_uuid(),
    u.user_id,
    c.card_id,
    (300 + c.rn)::int,
    (14000000 + c.rn * 1000)::int,
    FALSE,
    FALSE,
    NOW() - INTERVAL '2 days'
FROM perf_users u
CROSS JOIN catalog_20 c
ON CONFLICT ("UserId", "CardId") DO NOTHING;

-- 3. 50 valid trades per user in the pool (30 buys of 2 units + 20 sells of 1 unit, sells after buys)
WITH perf_users AS (
    SELECT u."Id" AS user_id
    FROM "Users" u
    WHERE u."Email" LIKE 'k6\_' || :'tag' || '\_u%@perf.local'
      AND NOT EXISTS (SELECT 1 FROM "Trades" t WHERE t."UserId" = u."Id")
),
cards_pool AS (
    SELECT t."Id" AS card_id, ROW_NUMBER() OVER (ORDER BY t."Id") AS c_idx
    FROM (SELECT "Id" FROM "Cards" ORDER BY "Id" LIMIT 10) t
),
buys AS (
    SELECT u.user_id, cp.card_id, 'buy'::text AS trade_type,
           (12000 + ((s * 130) % 4000))::int AS price, 2::int AS quantity,
           (NOW() - INTERVAL '10 days' + (s * INTERVAL '10 minutes')) AS executed_at
    FROM perf_users u
    CROSS JOIN generate_series(1, 30) AS s
    JOIN cards_pool cp ON cp.c_idx = ((s - 1) % 10) + 1
),
sells AS (
    SELECT u.user_id, cp.card_id, 'sell'::text AS trade_type,
           (15000 + ((s * 170) % 5000))::int AS price, 1::int AS quantity,
           (NOW() - INTERVAL '5 days' + (s * INTERVAL '10 minutes')) AS executed_at
    FROM perf_users u
    CROSS JOIN generate_series(1, 20) AS s
    JOIN cards_pool cp ON cp.c_idx = ((s - 1) % 10) + 1
)
INSERT INTO "Trades" ("Id", "UserId", "CardId", "Type", "Price", "Quantity", "ExecutedAt")
SELECT gen_random_uuid(), user_id, card_id, trade_type, price, quantity, executed_at
FROM (SELECT * FROM buys UNION ALL SELECT * FROM sells) all_trades;

-- 4. heavy user: 500 trades (350 buys of 3 units + 150 sells of 1 unit in 25 cards)
WITH heavy_user AS (
    SELECT u."Id" AS user_id
    FROM "Users" u
    WHERE u."Email" = 'k6_' || :'tag' || '_heavy@perf.local'
      AND NOT EXISTS (SELECT 1 FROM "Trades" t WHERE t."UserId" = u."Id")
),
cards_heavy AS (
    SELECT t."Id" AS card_id, ROW_NUMBER() OVER (ORDER BY t."Id") AS c_idx
    FROM (SELECT "Id" FROM "Cards" ORDER BY "Id" LIMIT 25) t
),
heavy_buys AS (
    SELECT hu.user_id, ch.card_id, 'buy'::text AS trade_type,
           (10000 + ((s * 90) % 5000))::int AS price, 3::int AS quantity,
           (NOW() - INTERVAL '15 days' + (s * INTERVAL '5 minutes')) AS executed_at
    FROM heavy_user hu
    CROSS JOIN generate_series(1, 350) AS s
    JOIN cards_heavy ch ON ch.c_idx = ((s - 1) % 25) + 1
),
heavy_sells AS (
    SELECT hu.user_id, ch.card_id, 'sell'::text AS trade_type,
           (14000 + ((s * 110) % 6000))::int AS price, 1::int AS quantity,
           (NOW() - INTERVAL '5 days' + (s * INTERVAL '5 minutes')) AS executed_at
    FROM heavy_user hu
    CROSS JOIN generate_series(1, 150) AS s
    JOIN cards_heavy ch ON ch.c_idx = ((s - 1) % 25) + 1
)
INSERT INTO "Trades" ("Id", "UserId", "CardId", "Type", "Price", "Quantity", "ExecutedAt")
SELECT gen_random_uuid(), user_id, card_id, trade_type, price, quantity, executed_at
FROM (SELECT * FROM heavy_buys UNION ALL SELECT * FROM heavy_sells) all_heavy;

COMMIT;

-- check-up
SELECT 'usuarios_pool' AS item, COUNT(*) AS total FROM "Users" WHERE "Email" LIKE 'k6\_' || :'tag' || '\_u%@perf.local'
UNION ALL SELECT 'watchlist_pool', COUNT(*) FROM "WatchlistItems" w JOIN "Users" u ON u."Id" = w."UserId" WHERE u."Email" LIKE 'k6\_' || :'tag' || '\_u%@perf.local'
UNION ALL SELECT 'trades_pool', COUNT(*) FROM "Trades" t JOIN "Users" u ON u."Id" = t."UserId" WHERE u."Email" LIKE 'k6\_' || :'tag' || '\_u%@perf.local'
UNION ALL SELECT 'trades_heavy', COUNT(*) FROM "Trades" t JOIN "Users" u ON u."Id" = t."UserId" WHERE u."Email" = 'k6_' || :'tag' || '_heavy@perf.local'
UNION ALL SELECT 'snapshots_carta_quente', COUNT(*) FROM "PriceSnapshots" p JOIN "Cards" c ON c."Id" = p."CardId" WHERE c."ExternalRef" = :'hot_ref';