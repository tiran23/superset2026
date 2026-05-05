-- =====================================================================
-- Korus BI mock data — synthetic schema for local dev.
--
-- FIX vs v1:
--   • Monthly per_tag/per_name now use 'R YYYY MM' (selector looks for LEFT=R)
--   • Weekly  per_tag/per_name now use 'W YYYY WW' (selector looks for LEFT=W)
--   • Covers 2022-W01 … 2025-W52 (supports last_52_week + YTD selectors)
--   • datamart_postview seeded for both month and week periods
--
-- Target: examples Postgres DB.
--
-- Run INSIDE the db container:
--   docker compose -f docker-compose.dev.yml exec db \
--     psql -U examples -d examples -f /tmp/seed_korus_mock.sql
-- =====================================================================

DROP SCHEMA IF EXISTS korus_bi CASCADE;
CREATE SCHEMA korus_bi;
SET search_path TO korus_bi, public;

-- -----------------------------------------------------------------------
-- 1. ORDER
-- -----------------------------------------------------------------------
CREATE TABLE "order" (
    ord_id   BIGINT PRIMARY KEY,
    iddb     BIGINT NOT NULL,
    name     TEXT   NOT NULL
);

INSERT INTO "order" (ord_id, iddb, name) VALUES
    (1, 1001, 'Demo Order'),
    (2, 1002, 'ACME Pharma Q1'),
    (3, 1002, 'ACME Pharma Q2');

-- -----------------------------------------------------------------------
-- 2. PRODUCT (raw) — 3-level hierarchy:
--    Level 1 = Total | Level 2 = Category | Level 3 = SKU
-- -----------------------------------------------------------------------
CREATE TABLE product (
    tag              VARCHAR(32) NOT NULL,
    fulldesc         TEXT        NOT NULL,
    hier_level_num   INT         NOT NULL,
    hier_level_name  VARCHAR(64) NOT NULL,
    hier_num         INT         NOT NULL DEFAULT 1,
    parent_tag       VARCHAR(32),
    display_order    INT         NOT NULL,
    iddb             BIGINT      NOT NULL,
    PRIMARY KEY (tag, iddb)
);

INSERT INTO product
    (tag, fulldesc, hier_level_num, hier_level_name, hier_num, parent_tag, display_order, iddb)
VALUES
    -- Demo Order (iddb=1001) —— pharmaceutical hierarchy
    ('TOTAL',  'Весь рынок',          1, 'Итог',      1, NULL,    10,  1001),
    ('CAT-A',  'Кардиология',         2, 'Категория', 1, 'TOTAL', 20,  1001),
    ('CAT-B',  'Антибиотики',         2, 'Категория', 1, 'TOTAL', 30,  1001),
    ('CAT-C',  'Витамины',            2, 'Категория', 1, 'TOTAL', 40,  1001),
    ('P-001',  'Кардиолекс 10 мг',    3, 'Продукт',  1, 'CAT-A', 50,  1001),
    ('P-002',  'Кардиолекс 20 мг',    3, 'Продукт',  1, 'CAT-A', 60,  1001),
    ('P-003',  'Бетамакс 500 мг',     3, 'Продукт',  1, 'CAT-B', 70,  1001),
    ('P-004',  'Бетамакс 750 мг',     3, 'Продукт',  1, 'CAT-B', 80,  1001),
    ('P-005',  'Витаплекс',           3, 'Продукт',  1, 'CAT-C', 90,  1001),
    ('P-006',  'Витаплекс Форте',     3, 'Продукт',  1, 'CAT-C', 100, 1001),
    -- ACME (iddb=1002)
    ('TOTAL',  'Весь рынок',          1, 'Итог',      1, NULL,    10,  1002),
    ('CAT-A',  'Кардиология',         2, 'Категория', 1, 'TOTAL', 20,  1002),
    ('CAT-B',  'Онкология',           2, 'Категория', 1, 'TOTAL', 30,  1002),
    ('P-010',  'Хеартон 5 мг',        3, 'Продукт',  1, 'CAT-A', 40,  1002),
    ('P-011',  'Хеартон 10 мг',       3, 'Продукт',  1, 'CAT-A', 50,  1002),
    ('P-012',  'Онковикс',            3, 'Продукт',  1, 'CAT-B', 60,  1002),
    ('P-013',  'Онковикс Про',        3, 'Продукт',  1, 'CAT-B', 70,  1002);

-- -----------------------------------------------------------------------
-- 3. PRODUCT2 (virtual dataset) — aliases for SELECTOR_COLUMNS['Product']
-- -----------------------------------------------------------------------
CREATE VIEW product2 AS
SELECT
    p.tag             AS prod_tag,
    p.fulldesc        AS prod_name,
    p.hier_level_num  AS prod_level,
    p.hier_level_name AS prod_level_name,
    p.hier_num        AS hier_num,
    p.parent_tag      AS prod_parent_tag,
    p.display_order   AS prod_display_order,
    o.ord_id          AS order_id
FROM product p
JOIN "order" o ON o.iddb = p.iddb;

-- -----------------------------------------------------------------------
-- 4. MARKET (raw) + MARKET_ORDER view
--    Level 1 = Весь рынок (Total / "Рынок 100%")
--    Level 2 = Регион
-- -----------------------------------------------------------------------
CREATE TABLE market (
    mkt_tag           VARCHAR(32) NOT NULL,
    mkt_name          TEXT        NOT NULL,
    mkt_level         INT         NOT NULL,
    mkt_parent_tag    VARCHAR(32),
    mkt_display_order INT         NOT NULL,
    iddb              BIGINT      NOT NULL,
    PRIMARY KEY (mkt_tag, iddb)
);

INSERT INTO market
    (mkt_tag, mkt_name, mkt_level, mkt_parent_tag, mkt_display_order, iddb)
VALUES
    -- Demo Order
    ('M-ALL', 'Весь рынок',    1, NULL,    10, 1001),
    ('M-MSK', 'Москва',        2, 'M-ALL', 20, 1001),
    ('M-SPB', 'Санкт-Петербург',2,'M-ALL', 30, 1001),
    ('M-EKB', 'Екатеринбург',  2, 'M-ALL', 40, 1001),
    ('M-NSK', 'Новосибирск',   2, 'M-ALL', 50, 1001),
    -- ACME
    ('M-ALL', 'Весь рынок', 1, NULL,    10, 1002),
    ('M-RU',  'Россия',     2, 'M-ALL', 20, 1002),
    ('M-EU',  'Европа',     2, 'M-ALL', 30, 1002),
    ('M-APAC','АТР',        2, 'M-ALL', 40, 1002);

CREATE VIEW market_order AS
SELECT
    m.mkt_tag,
    m.mkt_name,
    m.mkt_level,
    m.mkt_parent_tag,
    m.mkt_display_order,
    o.ord_id AS order_id
FROM market m
JOIN "order" o ON o.iddb = m.iddb;

-- -----------------------------------------------------------------------
-- 5. PERIOD_ORDER
--
--   per_tag / per_name format MUST match KorusUtils._parse_period_timestamp:
--     granularity = timestamp[0]          — 'R' for months, 'W' for weeks
--     year        = int(timestamp[2:6])   — ISO year
--     value       = int(timestamp[7:])    — month number OR ISO week number
--
--   The selector code filters: LEFT(per_tag, 1) == 'R'  (months)
--                              LEFT(per_tag, 1) == 'W'  (weeks)
--
--   Monthly range: 2022-01 … 2025-12   (covers last_12_month + YTD)
--   Weekly  range: 2022-W01 … 2025-W52 (covers last_52_week + YTD)
-- -----------------------------------------------------------------------
CREATE TABLE period_order (
    per_tag  VARCHAR(16) NOT NULL,
    per_name VARCHAR(16) NOT NULL,
    order_id BIGINT      NOT NULL,
    PRIMARY KEY (per_tag, order_id)
);

-- Monthly periods: R YYYY MM
INSERT INTO period_order (per_tag, per_name, order_id)
SELECT
    'R ' || to_char(d, 'YYYY') || ' ' || to_char(d, 'MM') AS per_tag,
    'R ' || to_char(d, 'YYYY') || ' ' || to_char(d, 'MM') AS per_name,
    o.ord_id
FROM generate_series('2022-01-01'::date, '2025-12-01'::date, '1 month') d
CROSS JOIN (SELECT ord_id FROM "order") o;

-- Weekly periods: W IYYY IW  (ISO year + ISO week, zero-padded)
INSERT INTO period_order (per_tag, per_name, order_id)
SELECT
    'W ' || to_char(d, 'IYYY') || ' ' || to_char(d, 'IW') AS per_tag,
    'W ' || to_char(d, 'IYYY') || ' ' || to_char(d, 'IW') AS per_name,
    o.ord_id
FROM (
    -- generate every Monday from 2022-01-03 through 2025-12-29
    SELECT d::date
    FROM generate_series('2022-01-03'::date, '2025-12-29'::date, '7 days') d
) w(d)
CROSS JOIN (SELECT ord_id FROM "order") o
ON CONFLICT (per_tag, order_id) DO NOTHING;

-- -----------------------------------------------------------------------
-- 6. PROD_CHARS — floating characteristics per product / order
-- -----------------------------------------------------------------------
CREATE TABLE prod_chars (
    prod_tag   VARCHAR(32)  NOT NULL,
    char_name  VARCHAR(64)  NOT NULL,
    char_value VARCHAR(128) NOT NULL,
    order_id   BIGINT       NOT NULL,
    PRIMARY KEY (prod_tag, char_name, order_id)
);

INSERT INTO prod_chars (prod_tag, char_name, char_value, order_id)
SELECT prod_tag, char_name, char_value, order_id FROM (VALUES
    ('P-001', 'Форма',    'Таблетки',    1),
    ('P-001', 'Доза',     '10 мг',       1),
    ('P-002', 'Форма',    'Таблетки',    1),
    ('P-002', 'Доза',     '20 мг',       1),
    ('P-003', 'Форма',    'Капсулы',     1),
    ('P-003', 'Доза',     '500 мг',      1),
    ('P-004', 'Форма',    'Капсулы',     1),
    ('P-004', 'Доза',     '750 мг',      1),
    ('P-005', 'Форма',    'Сироп',       1),
    ('P-006', 'Форма',    'Сироп',       1),
    ('P-010', 'Форма',    'Таблетки',    2),
    ('P-011', 'Форма',    'Таблетки',    2),
    ('P-012', 'Форма',    'Инъекция',    2),
    ('P-013', 'Форма',    'Инъекция',    2)
) AS t(prod_tag, char_name, char_value, order_id);

-- -----------------------------------------------------------------------
-- 7. DATAMART_POSTVIEW — fact table (U=units, V=value, E=equiv-units)
--
--    Seeded for leaf products × leaf markets × ALL periods (week+month)
--    for order_id=1 so charts actually render. Smaller subset for orders 2-3.
-- -----------------------------------------------------------------------
CREATE TABLE datamart_postview (
    order_id BIGINT       NOT NULL,
    per_tag  VARCHAR(16)  NOT NULL,
    prod_tag VARCHAR(32)  NOT NULL,
    mkt_tag  VARCHAR(32)  NOT NULL,
    fulldesc TEXT,
    "U"      NUMERIC(18,4) NOT NULL,
    "V"      NUMERIC(18,4) NOT NULL,
    "E"      NUMERIC(18,4) NOT NULL,
    PRIMARY KEY (order_id, per_tag, prod_tag, mkt_tag)
);

-- order_id=1: all leaf combos, all periods (months + weeks 2022-2025)
WITH
leaf_products AS (
    SELECT p.tag AS prod_tag, p.fulldesc, o.ord_id AS order_id
    FROM product p
    JOIN "order" o ON o.iddb = p.iddb
    WHERE p.hier_level_num = 3 AND o.ord_id = 1
),
leaf_markets AS (
    SELECT m.mkt_tag, o.ord_id AS order_id
    FROM market m
    JOIN "order" o ON o.iddb = m.iddb
    WHERE m.mkt_level = 2 AND o.ord_id = 1
),
periods AS (
    SELECT per_tag, order_id FROM period_order WHERE order_id = 1
)
INSERT INTO datamart_postview (order_id, per_tag, prod_tag, mkt_tag, fulldesc, "U", "V", "E")
SELECT
    per.order_id,
    per.per_tag,
    lp.prod_tag,
    lm.mkt_tag,
    lp.fulldesc,
    -- Units: seasonal sine wave + noise (weeks are smaller scale than months)
    CASE
        WHEN LEFT(per.per_tag, 1) = 'W'
        THEN ROUND((random() * 90 + 5  + 15 * sin(extract(epoch from now()) / 604800))::numeric, 2)
        ELSE ROUND((random() * 900 + 50 + 100 * sin(extract(epoch from now()) / 2592000))::numeric, 2)
    END AS "U",
    -- Value: units × price band per product
    CASE
        WHEN LEFT(per.per_tag, 1) = 'W'
        THEN ROUND((random() * 90 + 5)::numeric  * (50 + abs(hashtext(lp.prod_tag)) % 200)::numeric / 100, 2)
        ELSE ROUND((random() * 900 + 50)::numeric * (50 + abs(hashtext(lp.prod_tag)) % 200)::numeric / 100, 2)
    END AS "V",
    -- Equivalent units ≈ units × 1.2 with noise
    CASE
        WHEN LEFT(per.per_tag, 1) = 'W'
        THEN ROUND((random() * 90 + 5)::numeric  * 1.2, 2)
        ELSE ROUND((random() * 900 + 50)::numeric * 1.2, 2)
    END AS "E"
FROM periods per
JOIN leaf_products lp ON lp.order_id = per.order_id
JOIN leaf_markets  lm ON lm.order_id = per.order_id;

-- orders 2-3: month periods only (ACME)
WITH
leaf_products AS (
    SELECT p.tag AS prod_tag, p.fulldesc, o.ord_id AS order_id
    FROM product p
    JOIN "order" o ON o.iddb = p.iddb
    WHERE p.hier_level_num = 3 AND o.ord_id IN (2, 3)
),
leaf_markets AS (
    SELECT m.mkt_tag, o.ord_id AS order_id
    FROM market m
    JOIN "order" o ON o.iddb = m.iddb
    WHERE m.mkt_level = 2 AND o.ord_id IN (2, 3)
),
periods AS (
    SELECT per_tag, order_id FROM period_order
    WHERE order_id IN (2, 3)
)
INSERT INTO datamart_postview (order_id, per_tag, prod_tag, mkt_tag, fulldesc, "U", "V", "E")
SELECT
    per.order_id, per.per_tag, lp.prod_tag, lm.mkt_tag, lp.fulldesc,
    ROUND((random() * 900 + 50)::numeric, 2),
    ROUND((random() * 900 + 50)::numeric * (50 + abs(hashtext(lp.prod_tag)) % 150)::numeric / 100, 2),
    ROUND((random() * 900 + 50)::numeric * 1.2, 2)
FROM periods per
JOIN leaf_products lp ON lp.order_id = per.order_id
JOIN leaf_markets  lm ON lm.order_id = per.order_id;

-- Indexes for realistic query plans
CREATE INDEX ix_datamart_order_per  ON datamart_postview (order_id, per_tag);
CREATE INDEX ix_datamart_order_prod ON datamart_postview (order_id, prod_tag);
CREATE INDEX ix_datamart_order_mkt  ON datamart_postview (order_id, mkt_tag);

-- -----------------------------------------------------------------------
-- Summary
-- -----------------------------------------------------------------------
SELECT 'order'                  AS tbl, COUNT(*) FROM "order"
UNION ALL SELECT 'product',            COUNT(*) FROM product
UNION ALL SELECT 'product2 (view)',    COUNT(*) FROM product2
UNION ALL SELECT 'market',             COUNT(*) FROM market
UNION ALL SELECT 'market_order (view)',COUNT(*) FROM market_order
UNION ALL SELECT 'period_order (R)',   COUNT(*) FROM period_order WHERE LEFT(per_tag,1) = 'R'
UNION ALL SELECT 'period_order (W)',   COUNT(*) FROM period_order WHERE LEFT(per_tag,1) = 'W'
UNION ALL SELECT 'prod_chars',         COUNT(*) FROM prod_chars
UNION ALL SELECT 'datamart_postview',  COUNT(*) FROM datamart_postview;
