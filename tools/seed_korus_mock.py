"""
Регистрирует korus_bi-таблицы как Superset Datasets (против ClickHouse),
заполняет extra_meta (PostgreSQL) демо-данными и seeding-ит bi_facts / books.

Запуск ВНУТРИ контейнера `superset`:

    docker compose -f docker-compose.dev.yml exec superset \\
        python /tmp/korus_tools/seed_korus_mock.py

Предварительно: tools/seed_korus_ch.sql применён к ClickHouse (Шаг 2).
Идемпотентен: можно запускать повторно.
"""

from __future__ import annotations

import logging
import os
import sys
from typing import Iterable

from sqlalchemy import text

from superset.app import create_app  # noqa: E402

app = create_app()
app.app_context().push()

from superset import db, security_manager  # noqa: E402
from superset.connectors.sqla.models import SqlaTable, TableColumn  # noqa: E402
from superset.models.core import Database  # noqa: E402

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
log = logging.getLogger("seed_korus_mock")

# ClickHouse connection settings (из env, с дефолтами для docker-compose.dev.yml)
CH_NAME = os.environ.get("CLICKHOUSE_DWH_DB_CONN_NAME", "korus_clickhouse")
CH_HOST = os.environ.get("CLICKHOUSE_HOST", "clickhouse")
CH_PORT = os.environ.get("CLICKHOUSE_PORT", "8123")
CH_DB   = os.environ.get("CLICKHOUSE_DWH_DB", "korus_bi")
CH_USER = os.environ.get("CLICKHOUSE_USER", "default")
CH_PASS = os.environ.get("CLICKHOUSE_PASSWORD", "")

# Схема = ClickHouse-база (в SQLAlchemy ClickHouse schema = database)
KORUS_SCHEMA = CH_DB

# Column spec для каждого датасета (совпадает с SELECTOR_DATASOURCES в constants.py)
TABLES: dict[str, list[tuple[str, str, bool]]] = {
    "order": [
        ("ord_id", "UInt64",  False),
        ("iddb",   "UInt64",  False),
        ("name",   "String",  False),
    ],
    "product": [
        ("tag",             "String",  False),
        ("fulldesc",        "String",  False),
        ("hier_level_num",  "Int32",   False),
        ("hier_level_name", "String",  False),
        ("hier_num",        "Int32",   False),
        ("parent_tag",      "String",  False),
        ("display_order",   "Int32",   False),
        ("iddb",            "UInt64",  False),
    ],
    "product2": [
        ("prod_tag",           "String", False),
        ("prod_name",          "String", False),
        ("prod_level",         "Int32",  False),
        ("prod_level_name",    "String", False),
        ("hier_num",           "Int32",  False),
        ("prod_parent_tag",    "String", False),
        ("prod_display_order", "Int32",  False),
        ("order_id",           "UInt64", False),
    ],
    "market": [
        ("mkt_tag",           "String", False),
        ("mkt_name",          "String", False),
        ("mkt_level",         "Int32",  False),
        ("mkt_parent_tag",    "String", False),
        ("mkt_display_order", "Int32",  False),
        ("iddb",              "UInt64", False),
    ],
    "market_order": [
        ("mkt_tag",           "String", False),
        ("mkt_name",          "String", False),
        ("mkt_level",         "Int32",  False),
        ("mkt_parent_tag",    "String", False),
        ("mkt_display_order", "Int32",  False),
        ("order_id",          "UInt64", False),
    ],
    "period_order": [
        ("per_tag",  "String", False),
        ("per_name", "String", False),
        ("order_id", "UInt64", False),
    ],
    "prod_chars": [
        ("prod_tag",   "String", False),
        ("char_name",  "String", False),
        ("char_value", "String", False),
        ("order_id",   "UInt64", False),
    ],
    "datamart_postview": [
        ("order_id", "UInt64",  False),
        ("per_tag",  "String",  False),
        ("prod_tag", "String",  False),
        ("mkt_tag",  "String",  False),
        ("fulldesc", "String",  False),
        ("U",        "Float64", False),
        ("V",        "Float64", False),
        ("E",        "Float64", False),
    ],
}

BI_FACTS = [
    {
        "ext_code":             "U",
        "sdesc":                "Units",
        "sdesc_ru":             "Упаковки",
        "ldesc":                "Number of units sold",
        "ldesc_ru":             "Количество проданных упаковок",
        "calc_rule":            "U",
        "calc_rule_ru":         "Упаковки",
        "calc_rule_ecode":      "U",
        "calc_rule_sql":        "U",
        "calc_rule_sql_parsed": "U",
        "fact_type":            "Базовый",
        "definition":           "Base metric: units sold",
        "aggr_per":             "SUM",
        "aggr_prod":            "SUM",
        "aggr_mkt":             "SUM",
        "source_data_column":   "U",
    },
    {
        "ext_code":             "V",
        "sdesc":                "Value",
        "sdesc_ru":             "Стоимость",
        "ldesc":                "Sales value in rubles",
        "ldesc_ru":             "Стоимость продаж в рублях",
        "calc_rule":            "V",
        "calc_rule_ru":         "Стоимость",
        "calc_rule_ecode":      "V",
        "calc_rule_sql":        "V",
        "calc_rule_sql_parsed": "V",
        "fact_type":            "Базовый",
        "definition":           "Base metric: sales value",
        "aggr_per":             "SUM",
        "aggr_prod":            "SUM",
        "aggr_mkt":             "SUM",
        "source_data_column":   "V",
    },
    {
        "ext_code":             "E",
        "sdesc":                "Equiv Units",
        "sdesc_ru":             "ЭКУ",
        "ldesc":                "Equivalent units",
        "ldesc_ru":             "Эквивалентные кг",
        "calc_rule":            "E",
        "calc_rule_ru":         "ЭКУ",
        "calc_rule_ecode":      "E",
        "calc_rule_sql":        "E",
        "calc_rule_sql_parsed": "E",
        "fact_type":            "Базовый",
        "definition":           "Base metric: equivalent units",
        "aggr_per":             "SUM",
        "aggr_prod":            "SUM",
        "aggr_mkt":             "SUM",
        "source_data_column":   "E",
    },
    {
        "ext_code":             "PU",
        "sdesc":                "Price per Unit",
        "sdesc_ru":             "Цена за упаковку",
        "ldesc":                "Average price per unit (V / U)",
        "ldesc_ru":             "Средняя цена за упаковку",
        "calc_rule":            "V / U",
        "calc_rule_ru":         "Стоимость / Упаковки",
        "calc_rule_ecode":      "Vcur / Ucur",
        "calc_rule_sql":        "V / U",
        "calc_rule_sql_parsed": "V / U",
        "fact_type":            "Расчётный",
        "definition":           "Derived: average price per unit",
        "aggr_per":             "Расчёт переменных → расчёт формулы",
        "aggr_prod":            "Расчёт переменных → расчёт формулы",
        "aggr_mkt":             "Расчёт переменных → расчёт формулы",
        "source_data_column":   None,
    },
    {
        "ext_code":             "MS_U",
        "sdesc":                "Market Share Units",
        "sdesc_ru":             "Доля рынка (упаковки)",
        "ldesc":                "Market share by units",
        "ldesc_ru":             "Доля рынка в упаковках",
        "calc_rule":            "Ucur / Ucur_tp * 100",
        "calc_rule_ru":         "Упаковки тек / Упаковки 100% * 100",
        "calc_rule_ecode":      "Ucur / Ucur_tp * 100",
        "calc_rule_sql":        "U / U * 100",
        "calc_rule_sql_parsed": "U / U * 100",
        "fact_type":            "Расчётный",
        "definition":           "Derived: market share in units",
        "aggr_per":             "Расчёт переменных → расчёт формулы",
        "aggr_prod":            "Расчёт переменных → расчёт формулы",
        "aggr_mkt":             "Расчёт переменных → расчёт формулы",
        "source_data_column":   None,
    },
]


def ensure_clickhouse_database() -> Database:
    """Регистрирует ClickHouse как Superset Database (идемпотентно)."""
    ch_db = db.session.query(Database).filter_by(database_name=CH_NAME).one_or_none()
    if ch_db is None:
        password_part = f":{CH_PASS}" if CH_PASS else ""
        uri = f"clickhouse+connect://{CH_USER}{password_part}@{CH_HOST}:{CH_PORT}/{CH_DB}"
        ch_db = Database(
            database_name=CH_NAME,
            sqlalchemy_uri=uri,
            expose_in_sqllab=True,
            allow_run_async=True,
        )
        db.session.add(ch_db)
        db.session.flush()
        log.info("Registered ClickHouse database '%s' (id=%s) uri=%s", CH_NAME, ch_db.id, uri)
    else:
        log.info("ClickHouse database '%s' already registered (id=%s)", CH_NAME, ch_db.id)
    return ch_db


def ensure_dataset(
    database: Database,
    table_name: str,
    columns: Iterable[tuple[str, str, bool]],
) -> SqlaTable:
    admin_user = security_manager.find_user(username="admin")

    ds = (
        db.session.query(SqlaTable)
        .filter_by(database_id=database.id, schema=KORUS_SCHEMA, table_name=table_name)
        .one_or_none()
    )
    if ds is None:
        ds = SqlaTable(
            table_name=table_name,
            schema=KORUS_SCHEMA,
            database_id=database.id,
            owners=[admin_user] if admin_user else [],
        )
        db.session.add(ds)
        db.session.flush()
        log.info("Created dataset %s.%s (id=%s)", KORUS_SCHEMA, table_name, ds.id)
    else:
        log.info("Dataset %s.%s already exists (id=%s)", KORUS_SCHEMA, table_name, ds.id)

    existing_cols = {c.column_name.lower() for c in ds.columns}
    for col_name, col_type, is_dttm in columns:
        if col_name.lower() in existing_cols:
            continue
        db.session.add(
            TableColumn(
                table_id=ds.id,
                column_name=col_name,
                type=col_type,
                is_dttm=is_dttm,
                groupby=True,
                filterable=True,
            )
        )
        log.info("  + column %s %s", col_name, col_type)

    return ds


def seed_extra_meta() -> None:
    """Заполняет extra_meta.* (PostgreSQL) демо-данными."""
    stmts = [
        # "ALTER TABLE extra_meta.orders ADD COLUMN IF NOT EXISTS color_palette JSONB;",

        "INSERT INTO extra_meta.companies (id, name) VALUES "
        "  (1, 'Demo Company'), (2, 'ACME Pharma') "
        "ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name;",

        "INSERT INTO extra_meta.orders (id, name, is_actual, id_company) VALUES "
        "  (1, 'Demo Order',      true,  1), "
        "  (2, 'ACME Pharma Q1', true,  2), "
        "  (3, 'ACME Pharma Q2', false, 2) "
        "ON CONFLICT (id) DO UPDATE SET "
        "  name = EXCLUDED.name, is_actual = EXCLUDED.is_actual, "
        "  id_company = EXCLUDED.id_company;",

        "INSERT INTO extra_meta.lnk_user_company (id_user, id_company) "
        "SELECT 1, c.id FROM extra_meta.companies c "
        "ON CONFLICT DO NOTHING;",

        "INSERT INTO extra_meta.lnk_user_company (id_user, id_company) "
        "SELECT 1, 2 "
        "ON CONFLICT DO NOTHING;",

        "INSERT INTO extra_meta.lnk_dashboard_orders (id_dashboard, id_order) "
        "SELECT id, 1 FROM dashboards "
        "ON CONFLICT DO NOTHING;",

        "INSERT INTO extra_meta.lnk_dashboard_orders (id_dashboard, id_order) "
        "SELECT id, 2 FROM dashboards "
        "ON CONFLICT DO NOTHING;",

        "INSERT INTO extra_meta.lnk_dashboard_orders (id_dashboard, id_order) "
        "SELECT id, 3 FROM dashboards "
        "ON CONFLICT DO NOTHING;",
    ]
    for s in stmts:
        db.session.execute(text(s))
    log.info("extra_meta seeded (2 companies, 3 orders, admin links, dashboard-order links)")


def seed_bi_facts() -> None:
    """Добавляет базовые BI Facts в extra_meta.bi_fact_list (идемпотентно)."""
    from superset.korus_plugin.custom_models import BiFactList

    for f in BI_FACTS:
        existing = (
            db.session.query(BiFactList)
            .filter_by(ext_code=f["ext_code"])
            .one_or_none()
        )
        if existing is None:
            db.session.add(BiFactList(**f))
            log.info("  + bi_fact %s (%s)", f["ext_code"], f["sdesc_ru"])
        else:
            log.info("  bi_fact %s already exists – skipping", f["ext_code"])
    log.info("bi_facts seeded (%d facts)", len(BI_FACTS))


def seed_books_and_chapters() -> None:
    """Создаёт структуру Books → Chapters → Dashboards для /api/v1/books/tree/."""
    from superset.korus_plugin.custom_models import Book, Chapter, lnk_chapter_dashboard
    from superset.models.dashboard import Dashboard

    book = db.session.query(Book).filter_by(name="Фармацевтика").one_or_none()
    if book is None:
        book = Book(name="Фармацевтика", display_order=10)
        db.session.add(book)
        db.session.flush()
        log.info("Created Book: %s (id=%s)", book.name, book.id)
    else:
        log.info("Book '%s' already exists (id=%s)", book.name, book.id)

    chapter = (
        db.session.query(Chapter)
        .filter_by(name="Обзор рынка", id_book=book.id)
        .one_or_none()
    )
    if chapter is None:
        chapter = Chapter(name="Обзор рынка", display_order=10, id_book=book.id)
        db.session.add(chapter)
        db.session.flush()
        log.info("Created Chapter: %s (id=%s)", chapter.name, chapter.id)
    else:
        log.info("Chapter '%s' already exists (id=%s)", chapter.name, chapter.id)

    dashboards = db.session.query(Dashboard).all()
    linked = 0
    for dash in dashboards:
        exists = db.session.execute(
            text(
                "SELECT 1 FROM extra_meta.lnk_chapter_dashboard "
                "WHERE id_chapter = :ch AND id_dashboard = :ds"
            ),
            {"ch": chapter.id, "ds": dash.id},
        ).fetchone()
        if not exists:
            db.session.execute(
                lnk_chapter_dashboard.insert().values(
                    id_chapter=chapter.id,
                    id_dashboard=dash.id,
                    display_order=0,
                )
            )
            linked += 1
    log.info("Linked %d dashboards to chapter '%s'", linked, chapter.name)


def main() -> None:
    log.info("--- Registering ClickHouse database ---")
    ch_db = ensure_clickhouse_database()

    log.info("--- Registering korus_bi datasets (ClickHouse) ---")
    for table_name, columns in TABLES.items():
        ensure_dataset(ch_db, table_name, columns)

    log.info("--- Seeding extra_meta (companies / orders / links) ---")
    seed_extra_meta()

    log.info("--- Seeding bi_facts ---")
    seed_bi_facts()

    log.info("--- Seeding Books / Chapters ---")
    seed_books_and_chapters()

    db.session.commit()
    log.info("DONE. Datasets registered on ClickHouse '%s', schema '%s'.", CH_NAME, KORUS_SCHEMA)


if __name__ == "__main__":
    main()
