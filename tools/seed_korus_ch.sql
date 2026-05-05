-- =====================================================================
-- Korus BI mock data для ClickHouse — локальный дев без продовых данных.
--
-- Запуск внутри clickhouse-контейнера:
--   docker compose -f docker-compose.dev.yml cp tools/seed_korus_ch.sql clickhouse:/tmp/seed_korus_ch.sql
--   docker compose -f docker-compose.dev.yml exec clickhouse \
--       clickhouse-client --multiquery --queries-file /tmp/seed_korus_ch.sql
-- =====================================================================

DROP DATABASE IF EXISTS korus_bi;
CREATE DATABASE korus_bi;

-- -----------------------------------------------------------------------
-- 1. ORDER  (зарезервированное слово → backtick-кавычки)
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.`order` (
    ord_id UInt64,
    iddb   UInt64,
    name   String
) ENGINE = MergeTree() ORDER BY ord_id;

INSERT INTO korus_bi.`order` VALUES
    (1, 1001, 'Demo Order'),
    (2, 1002, 'ACME Pharma Q1'),
    (3, 1002, 'ACME Pharma Q2');

-- -----------------------------------------------------------------------
-- 2. PRODUCT — 3-уровневая иерархия: Итог → Категория → SKU
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.product (
    tag             String,
    fulldesc        String,
    hier_level_num  Int32,
    hier_level_name String,
    hier_num        Int32,
    parent_tag      Nullable(String),
    display_order   Int32,
    iddb            UInt64
) ENGINE = MergeTree() ORDER BY (iddb, tag);

INSERT INTO korus_bi.product
    (tag, fulldesc, hier_level_num, hier_level_name, hier_num, parent_tag, display_order, iddb)
VALUES
    ('TOTAL', 'Весь рынок',         1, 'Итог',      1, NULL,    10,  1001),
    ('CAT-A', 'Кардиология',        2, 'Категория', 1, 'TOTAL', 20,  1001),
    ('CAT-B', 'Антибиотики',        2, 'Категория', 1, 'TOTAL', 30,  1001),
    ('CAT-C', 'Витамины',           2, 'Категория', 1, 'TOTAL', 40,  1001),
    ('P-001', 'Кардиолекс 10 мг',   3, 'Продукт',  1, 'CAT-A', 50,  1001),
    ('P-002', 'Кардиолекс 20 мг',   3, 'Продукт',  1, 'CAT-A', 60,  1001),
    ('P-003', 'Бетамакс 500 мг',    3, 'Продукт',  1, 'CAT-B', 70,  1001),
    ('P-004', 'Бетамакс 750 мг',    3, 'Продукт',  1, 'CAT-B', 80,  1001),
    ('P-005', 'Витаплекс',          3, 'Продукт',  1, 'CAT-C', 90,  1001),
    ('P-006', 'Витаплекс Форте',    3, 'Продукт',  1, 'CAT-C', 100, 1001),
    ('TOTAL', 'Весь рынок',         1, 'Итог',      1, NULL,    10,  1002),
    ('CAT-A', 'Кардиология',        2, 'Категория', 1, 'TOTAL', 20,  1002),
    ('CAT-B', 'Онкология',          2, 'Категория', 1, 'TOTAL', 30,  1002),
    ('P-010', 'Хеартон 5 мг',       3, 'Продукт',  1, 'CAT-A', 40,  1002),
    ('P-011', 'Хеартон 10 мг',      3, 'Продукт',  1, 'CAT-A', 50,  1002),
    ('P-012', 'Онковикс',           3, 'Продукт',  1, 'CAT-B', 60,  1002),
    ('P-013', 'Онковикс Про',       3, 'Продукт',  1, 'CAT-B', 70,  1002);

-- -----------------------------------------------------------------------
-- 3. PRODUCT2 — вью с алиасами для SELECTOR_DATASOURCES['Product']
-- -----------------------------------------------------------------------
CREATE VIEW korus_bi.product2 AS
SELECT
    p.tag             AS prod_tag,
    p.fulldesc        AS prod_name,
    p.hier_level_num  AS prod_level,
    p.hier_level_name AS prod_level_name,
    p.hier_num        AS hier_num,
    p.parent_tag      AS prod_parent_tag,
    p.display_order   AS prod_display_order,
    o.ord_id          AS order_id
FROM korus_bi.product p
JOIN korus_bi.`order` o ON o.iddb = p.iddb;

-- -----------------------------------------------------------------------
-- 4. MARKET + MARKET_ORDER view
--    Level 1 = Весь рынок ("Рынок 100%", mkt_level=1)
--    Level 2 = Регион
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.market (
    mkt_tag           String,
    mkt_name          String,
    mkt_level         Int32,
    mkt_parent_tag    Nullable(String),
    mkt_display_order Int32,
    iddb              UInt64
) ENGINE = MergeTree() ORDER BY (iddb, mkt_tag);

INSERT INTO korus_bi.market
    (mkt_tag, mkt_name, mkt_level, mkt_parent_tag, mkt_display_order, iddb)
VALUES
    ('M-ALL', 'Весь рынок',      1, NULL,    10, 1001),
    ('M-MSK', 'Москва',          2, 'M-ALL', 20, 1001),
    ('M-SPB', 'Санкт-Петербург', 2, 'M-ALL', 30, 1001),
    ('M-EKB', 'Екатеринбург',    2, 'M-ALL', 40, 1001),
    ('M-NSK', 'Новосибирск',     2, 'M-ALL', 50, 1001),
    ('M-ALL',  'Весь рынок', 1, NULL,    10, 1002),
    ('M-RU',   'Россия',     2, 'M-ALL', 20, 1002),
    ('M-EU',   'Европа',     2, 'M-ALL', 30, 1002),
    ('M-APAC', 'АТР',        2, 'M-ALL', 40, 1002);

CREATE VIEW korus_bi.market_order AS
SELECT
    m.mkt_tag,
    m.mkt_name,
    m.mkt_level,
    m.mkt_parent_tag,
    m.mkt_display_order,
    o.ord_id AS order_id
FROM korus_bi.market m
JOIN korus_bi.`order` o ON o.iddb = m.iddb;

-- -----------------------------------------------------------------------
-- 5. PERIOD_ORDER
--   per_tag формат совпадает с KorusUtils._parse_period_timestamp:
--     'R YYYY MM'  — месяцы (LEFT=R)
--     'W YYYY WW'  — недели (LEFT=W)
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.period_order (
    per_tag  String,
    per_name String,
    order_id UInt64
) ENGINE = MergeTree() ORDER BY (order_id, per_tag);

-- Месяцы: R YYYY MM  (2022-01 … 2025-12, 48 месяцев × 3 ордера)
INSERT INTO korus_bi.period_order (per_tag, per_name, order_id)
SELECT
    concat('R ', toString(toYear(d)), ' ', leftPad(toString(toMonth(d)), 2, '0')) AS per_tag,
    concat('R ', toString(toYear(d)), ' ', leftPad(toString(toMonth(d)), 2, '0')) AS per_name,
    ord_id
FROM (
    SELECT addMonths(toDate('2022-01-01'), number) AS d
    FROM numbers(48)
) AS months
CROSS JOIN (SELECT ord_id FROM korus_bi.`order`) AS orders;

-- Недели: W IYYY IW  (2022-W01 … 2025-W52, ISO-год + ISO-неделя)
INSERT INTO korus_bi.period_order (per_tag, per_name, order_id)
SELECT
    concat('W ', toString(toISOYear(d)), ' ', leftPad(toString(toISOWeek(d)), 2, '0')) AS per_tag,
    concat('W ', toString(toISOYear(d)), ' ', leftPad(toString(toISOWeek(d)), 2, '0')) AS per_name,
    ord_id
FROM (
    SELECT addWeeks(toDate('2022-01-03'), number) AS d
    FROM numbers(210)
    WHERE toISOYear(d) BETWEEN 2022 AND 2025
) AS weeks
CROSS JOIN (SELECT ord_id FROM korus_bi.`order`) AS orders;

-- -----------------------------------------------------------------------
-- 6. PROD_CHARS — характеристики продуктов
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.prod_chars (
    prod_tag   String,
    char_name  String,
    char_value String,
    order_id   UInt64
) ENGINE = MergeTree() ORDER BY (order_id, prod_tag, char_name);

INSERT INTO korus_bi.prod_chars (prod_tag, char_name, char_value, order_id) VALUES
    ('P-001', 'Форма', 'Таблетки', 1),
    ('P-001', 'Доза',  '10 мг',   1),
    ('P-002', 'Форма', 'Таблетки', 1),
    ('P-002', 'Доза',  '20 мг',   1),
    ('P-003', 'Форма', 'Капсулы',  1),
    ('P-003', 'Доза',  '500 мг',  1),
    ('P-004', 'Форма', 'Капсулы',  1),
    ('P-004', 'Доза',  '750 мг',  1),
    ('P-005', 'Форма', 'Сироп',    1),
    ('P-006', 'Форма', 'Сироп',    1),
    ('P-010', 'Форма', 'Таблетки', 2),
    ('P-011', 'Форма', 'Таблетки', 2),
    ('P-012', 'Форма', 'Инъекция', 2),
    ('P-013', 'Форма', 'Инъекция', 2);

-- -----------------------------------------------------------------------
-- 7. DATAMART_POSTVIEW — факты (U=упаковки, V=стоимость, E=ЭКУ)
--    Листовые продукты × листовые рынки × все периоды
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.datamart_postview (
    order_id UInt64,
    per_tag  String,
    prod_tag String,
    mkt_tag  String,
    fulldesc String,
    U        Float64,
    V        Float64,
    E        Float64
) ENGINE = MergeTree() ORDER BY (order_id, per_tag, prod_tag, mkt_tag);

-- order_id=1: все листья × все периоды (месяц + неделя)
INSERT INTO korus_bi.datamart_postview
SELECT
    per.order_id,
    per.per_tag,
    lp.tag    AS prod_tag,
    lm.mkt_tag,
    lp.fulldesc,
    round(toFloat64(100 + (rand() % 900)), 2)                                                             AS U,
    round(toFloat64(100 + (rand() % 900)) * toFloat64(50 + sipHash64(lp.tag) % 200) / 100.0, 2)          AS V,
    round(toFloat64(100 + (rand() % 900)) * 1.2, 2)                                                      AS E
FROM korus_bi.period_order per
JOIN (
    SELECT p.tag, p.fulldesc, o.ord_id AS order_id
    FROM korus_bi.product p
    JOIN korus_bi.`order` o ON o.iddb = p.iddb
    WHERE p.hier_level_num = 3 AND o.ord_id = 1
) lp ON lp.order_id = per.order_id
JOIN (
    SELECT m.mkt_tag, o.ord_id AS order_id
    FROM korus_bi.market m
    JOIN korus_bi.`order` o ON o.iddb = m.iddb
    WHERE m.mkt_level = 2 AND o.ord_id = 1
) lm ON lm.order_id = per.order_id
WHERE per.order_id = 1;

-- orders 2-3 (ACME): все периоды (месяц + неделя)
INSERT INTO korus_bi.datamart_postview
SELECT
    per.order_id,
    per.per_tag,
    lp.tag    AS prod_tag,
    lm.mkt_tag,
    lp.fulldesc,
    round(toFloat64(100 + (rand() % 900)), 2)                                                             AS U,
    round(toFloat64(100 + (rand() % 900)) * toFloat64(50 + sipHash64(lp.tag) % 150) / 100.0, 2)          AS V,
    round(toFloat64(100 + (rand() % 900)) * 1.2, 2)                                                      AS E
FROM korus_bi.period_order per
JOIN (
    SELECT p.tag, p.fulldesc, o.ord_id AS order_id
    FROM korus_bi.product p
    JOIN korus_bi.`order` o ON o.iddb = p.iddb
    WHERE p.hier_level_num = 3 AND o.ord_id IN (2, 3)
) lp ON lp.order_id = per.order_id
JOIN (
    SELECT m.mkt_tag, o.ord_id AS order_id
    FROM korus_bi.market m
    JOIN korus_bi.`order` o ON o.iddb = m.iddb
    WHERE m.mkt_level = 2 AND o.ord_id IN (2, 3)
) lm ON lm.order_id = per.order_id
WHERE per.order_id IN (2, 3);

-- -----------------------------------------------------------------------
-- 8. DB_FACT_LIST — какие ext_codes доступны для каждого iddb
--    Используется DbFactsRepository.get_ext_codes_by_order_id()
-- -----------------------------------------------------------------------
CREATE TABLE korus_bi.db_fact_list (
    ext_code String,
    iddb     UInt64
) ENGINE = MergeTree() ORDER BY (iddb, ext_code);

INSERT INTO korus_bi.db_fact_list VALUES
    ('U',    1001), ('V', 1001), ('E', 1001), ('PU', 1001), ('MS_U', 1001),
    ('U',    1002), ('V', 1002), ('E', 1002);

-- -----------------------------------------------------------------------
-- Summary
-- -----------------------------------------------------------------------
SELECT 'order'               AS tbl, count() FROM korus_bi.`order`
UNION ALL SELECT 'product',            count() FROM korus_bi.product
UNION ALL SELECT 'product2 (view)',    count() FROM korus_bi.product2
UNION ALL SELECT 'market',             count() FROM korus_bi.market
UNION ALL SELECT 'market_order (view)',count() FROM korus_bi.market_order
UNION ALL SELECT 'period_order (R)',   count() FROM korus_bi.period_order WHERE left(per_tag, 1) = 'R'
UNION ALL SELECT 'period_order (W)',   count() FROM korus_bi.period_order WHERE left(per_tag, 1) = 'W'
UNION ALL SELECT 'prod_chars',         count() FROM korus_bi.prod_chars
UNION ALL SELECT 'datamart_postview',  count() FROM korus_bi.datamart_postview
UNION ALL SELECT 'db_fact_list',       count() FROM korus_bi.db_fact_list;
