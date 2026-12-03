BEGIN;

-- 1. Escolhe uma carta alvo (ex.: cards-030 ou a primeira disponível) e insere 10.000 snapshots (RNF04)
WITH target_card AS (
    SELECT "Id"
    FROM "Cards"
    WHERE "ExternalRef" = 'cards-030'
    LIMIT 1
),
series_10k AS (
    SELECT
        ROW_NUMBER() OVER (ORDER BY gs) AS seq,
        gs AS ts
    FROM generate_series(
        NOW() - INTERVAL '10000 minutes',
        NOW() - INTERVAL '1 minute',
        INTERVAL '1 minute'
    ) AS gs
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

-- 2. Para cada um dos 200 usuários do run atual, insere 20 itens de watchlist distintos
WITH perf_users AS (
    SELECT "Id" AS user_id
    FROM "Users"
    WHERE "Email" LIKE 'k6_%@perf.local'
      AND "Email" NOT LIKE '%_heavy%'
),
catalog_20 AS (
    SELECT "Id" AS card_id, ROW_NUMBER() OVER (ORDER BY "ExternalRef", "Id") AS rn
    FROM "Cards"
    LIMIT 20
)
INSERT INTO "WatchlistItems" (
    "Id", "UserId", "CardId", "BuyTarget", "SellTarget",
    "BuyAlertTriggered", "SellAlertTriggered", "CreatedAt"
)
SELECT
    gen_random_uuid(),
    u.user_id,
    c.card_id,
    (10000 + (c.rn * 500))::int,
    (25000 + (c.rn * 1000))::int,
    FALSE,
    FALSE,
    NOW() - INTERVAL '2 days'
FROM perf_users u
CROSS JOIN catalog_20 c
ON CONFLICT ("UserId", "CardId") DO NOTHING;

-- 3. Para cada um dos 200 usuários, insere 50 trades válidos (30 compras + 20 vendas em sequência cronológica)
WITH perf_users AS (
    SELECT "Id" AS user_id
    FROM "Users"
    WHERE "Email" LIKE 'k6_%@perf.local'
      AND "Email" NOT LIKE '%_heavy%'
),
cards_pool AS (
    SELECT "Id" AS card_id, ROW_NUMBER() OVER (ORDER BY "Id") AS c_idx
    FROM "Cards"
    LIMIT 10
),
-- 30 compras por usuário (saldo acumulado cresce de forma previsível)
buys_50_base AS (
    SELECT
        u.user_id,
        cp.card_id,
        s AS step_num,
        'buy'::text AS trade_type,
        (12000 + ((s * 130) % 4000))::int AS price,
        2::int AS quantity,
        (NOW() - INTERVAL '10 days' + (s * INTERVAL '10 minutes')) AS executed_at
    FROM perf_users u
    CROSS JOIN generate_series(1, 30) AS s
    JOIN cards_pool cp ON cp.c_idx = ((s - 1) % 10) + 1
),
-- 20 vendas por usuário (executadas após as compras, com quantidade 1 para não estourar posição)
sells_50_base AS (
    SELECT
        u.user_id,
        cp.card_id,
        (30 + s) AS step_num,
        'sell'::text AS trade_type,
        (15000 + ((s * 170) % 5000))::int AS price,
        1::int AS quantity,
        (NOW() - INTERVAL '5 days' + (s * INTERVAL '10 minutes')) AS executed_at
    FROM perf_users u
    CROSS JOIN generate_series(1, 20) AS s
    JOIN cards_pool cp ON cp.c_idx = ((s - 1) % 10) + 1
),
all_200_trades AS (
    SELECT * FROM buys_50_base
    UNION ALL
    SELECT * FROM sells_50_base
)
INSERT INTO "Trades" ("Id", "UserId", "CardId", "Type", "Price", "Quantity", "ExecutedAt")
SELECT
    gen_random_uuid(),
    user_id,
    card_id,
    trade_type,
    price,
    quantity,
    executed_at
FROM all_200_trades;

-- 4. Usuário pesado: 500 trades (350 compras + 150 vendas)
WITH heavy_user AS (
    SELECT "Id" AS user_id
    FROM "Users"
    WHERE "Email" LIKE 'k6_%_heavy%'
    LIMIT 1
),
cards_heavy AS (
    SELECT "Id" AS card_id, ROW_NUMBER() OVER (ORDER BY "Id") AS c_idx
    FROM "Cards"
    LIMIT 25
),
heavy_buys AS (
    SELECT
        hu.user_id,
        ch.card_id,
        'buy'::text AS trade_type,
        (10000 + ((s * 90) % 5000))::int AS price,
        3::int AS quantity,
        (NOW() - INTERVAL '15 days' + (s * INTERVAL '5 minutes')) AS executed_at
    FROM heavy_user hu
    CROSS JOIN generate_series(1, 350) AS s
    JOIN cards_heavy ch ON ch.c_idx = ((s - 1) % 25) + 1
),
heavy_sells AS (
    SELECT
        hu.user_id,
        ch.card_id,
        'sell'::text AS trade_type,
        (14000 + ((s * 110) % 6000))::int AS price,
        1::int AS quantity,
        (NOW() - INTERVAL '5 days' + (s * INTERVAL '5 minutes')) AS executed_at
    FROM heavy_user hu
    CROSS JOIN generate_series(1, 150) AS s
    JOIN cards_heavy ch ON ch.c_idx = ((s - 1) % 25) + 1
),
all_heavy_trades AS (
    SELECT * FROM heavy_buys
    UNION ALL
    SELECT * FROM heavy_sells
)
INSERT INTO "Trades" ("Id", "UserId", "CardId", "Type", "Price", "Quantity", "ExecutedAt")
SELECT
    gen_random_uuid(),
    user_id,
    card_id,
    trade_type,
    price,
    quantity,
    executed_at
FROM all_heavy_trades;

COMMIT;