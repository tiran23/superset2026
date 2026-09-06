"""Семантический слой AI Insights (демо-данные + виртуальный датасет + дашборд).

Идея: «семантический слой» реализован как виртуальный SQL-датасет «Прибыль»,
посчитанный поверх демо-таблиц-источников (доход / расходы / клиенты). Реальных
исходных данных нет, поэтому источники генерируются детерминированно (фикс. seed),
а сам датасет — виртуальный (``SqlaTable.sql``), без отдельной физической витрины и
без миграций БД.

Запуск (внутри контейнера Superset):
    superset ai-insights seed-semantic [--force]
или:
    flask shell -c "from superset.ai_insights.semantic import seed_semantic_layer; \
        seed_semantic_layer()"

Опирается на образцы ``superset/examples/birth_names.py`` и ``energy.py``.
"""
import json
import logging

from sqlalchemy import inspect
from sqlalchemy.types import Boolean, Date, Float, Integer

from superset import db
from superset.connectors.sqla.models import SqlaTable, SqlMetric
from superset.examples.helpers import update_slice_ids
from superset.models.dashboard import Dashboard
from superset.models.slice import Slice
from superset.utils.core import DatasourceType
from superset.utils.database import get_example_database

logger = logging.getLogger(__name__)

INCOME_TABLE = "demo_income"
EXPENSES_TABLE = "demo_expenses"
CLIENTS_TABLE = "demo_clients"
PROFIT_DATASET = "Прибыль"
PROFIT_DASHBOARD_SLUG = "profit"
PROFIT_DASHBOARD_TITLE = "Прибыль"

# Кол-во месяцев демо-ряда.
_MONTHS = 24


def _demo_frames():
    """Детерминированно генерирует демо-источники (доход/расходы/клиенты).

    Возвращает три ``pandas.DataFrame``. Импорты pandas/numpy локальные, чтобы
    модуль импортировался без них (нужны только при фактическом сидинге).
    """
    import numpy as np
    import pandas as pd

    rng = np.random.default_rng(42)
    dates = pd.date_range("2024-01-01", periods=_MONTHS, freq="MS")

    income = 1_000_000 + np.cumsum(rng.normal(40_000, 15_000, _MONTHS))
    income = np.clip(income, 500_000, None)
    expenses = income * rng.uniform(0.55, 0.8, _MONTHS)

    df_income = pd.DataFrame({"date": dates, "amount": income.round(2)})
    df_expenses = pd.DataFrame({"date": dates, "amount": expenses.round(2)})

    rows = []
    for d in dates:
        n_clients = int(rng.integers(80, 160))
        for client_id in range(n_clients):
            rows.append((d, client_id, bool(rng.random() < 0.6)))
    df_clients = pd.DataFrame(rows, columns=["date", "client_id", "is_paying"])

    return df_income, df_expenses, df_clients


def _seed_source_tables(database, schema, force: bool) -> None:
    """Пишет демо-источники в аналитическую БД через ``df.to_sql``."""
    df_income, df_expenses, df_clients = _demo_frames()
    specs = [
        (INCOME_TABLE, df_income, {"date": Date(), "amount": Float()}),
        (EXPENSES_TABLE, df_expenses, {"date": Date(), "amount": Float()}),
        (
            CLIENTS_TABLE,
            df_clients,
            {"date": Date(), "client_id": Integer(), "is_paying": Boolean()},
        ),
    ]
    with database.get_sqla_engine_with_context() as engine:
        for name, frame, dtype in specs:
            if not force and database.has_table_by_name(name, schema=schema):
                logger.info("Демо-таблица %s уже существует — пропускаю", name)
                continue
            logger.info("Создаю демо-таблицу %s (%d строк)", name, len(frame))
            frame.to_sql(
                name,
                engine,
                schema=schema,
                if_exists="replace",
                index=False,
                method="multi",
                chunksize=500,
                dtype=dtype,
            )


_PROFIT_SQL = (
    "SELECT i.date AS date,\n"
    "       (i.amount - e.amount) AS profit,\n"
    "       c.paying_clients AS paying_clients\n"
    f"FROM {INCOME_TABLE} i\n"
    f"JOIN {EXPENSES_TABLE} e ON e.date = i.date\n"
    "JOIN (\n"
    "    SELECT date, COUNT(DISTINCT client_id) AS paying_clients\n"
    f"    FROM {CLIENTS_TABLE}\n"
    "    WHERE is_paying\n"
    "    GROUP BY date\n"
    ") c ON c.date = i.date"
)


def _register_profit_dataset(database, schema) -> SqlaTable:
    """Создаёт/обновляет виртуальный SQL-датасет «Прибыль»."""
    tbl = (
        db.session.query(SqlaTable)
        .filter_by(table_name=PROFIT_DATASET, schema=schema, database_id=database.id)
        .first()
    )
    if not tbl:
        tbl = SqlaTable(table_name=PROFIT_DATASET, schema=schema)
        db.session.add(tbl)

    tbl.database = database
    tbl.sql = _PROFIT_SQL  # ← делает датасет виртуальным
    tbl.main_dttm_col = "date"
    tbl.description = (
        "Семантическая витрина «Прибыль». Помесячная прибыль (доход − расходы) и "
        "число платящих клиентов. Источники: demo_income, demo_expenses, demo_clients. "
        "Используй этот датасет для вопросов про прибыль, маржу и платящих клиентов."
    )
    db.session.commit()

    # подтянуть колонки из SQL (для виртуального датасета — через интроспекцию запроса)
    tbl.fetch_metadata()

    for col in tbl.columns:
        if col.column_name == "date":
            col.is_dttm = True

    existing_metrics = {m.metric_name for m in tbl.metrics}
    if "sum__profit" not in existing_metrics:
        tbl.metrics.append(
            SqlMetric(
                metric_name="sum__profit",
                expression="SUM(profit)",
                description="Суммарная прибыль за период",
            )
        )
    if "avg__paying_clients" not in existing_metrics:
        tbl.metrics.append(
            SqlMetric(
                metric_name="avg__paying_clients",
                expression="AVG(paying_clients)",
                description="Среднее число платящих клиентов",
            )
        )
    db.session.commit()
    return tbl


def _upsert_slice(slc: Slice) -> Slice:
    """Upsert чарта по имени В ПРЕДЕЛАХ сидируемого датасета.

    Область поиска сужена до датасета намеренно: ``merge_slice`` из examples ищет
    по одному лишь ``slice_name`` и УДАЛЯЕТ найденное, то есть на живом инстансе
    снёс бы одноимённый график пользователя.
    """
    existing = (
        db.session.query(Slice)
        .filter_by(
            slice_name=slc.slice_name,
            datasource_id=slc.datasource_id,
            datasource_type=slc.datasource_type,
        )
        .first()
    )
    if existing is None:
        db.session.add(slc)
        db.session.commit()
        return slc
    existing.viz_type = slc.viz_type
    existing.params = slc.params
    db.session.commit()
    return existing


def _profit_slices(tbl: SqlaTable) -> list[Slice]:
    """Создаёт (upsert по имени) набор чартов для дашборда «Прибыль»."""
    base = {
        "datasource_id": tbl.id,
        "datasource_type": DatasourceType.TABLE,
        "owners": [],
    }
    datasource = f"{tbl.id}__table"
    slices = [
        Slice(
            **base,
            slice_name="Прибыль по месяцам",
            viz_type="line",
            params=json.dumps(
                {
                    "datasource": datasource,
                    "viz_type": "line",
                    "granularity_sqla": "date",
                    "time_range": "No filter",
                    "metrics": ["sum__profit"],
                    "groupby": [],
                    "row_limit": 1000,
                }
            ),
        ),
        Slice(
            **base,
            slice_name="Платящие клиенты по месяцам",
            viz_type="line",
            params=json.dumps(
                {
                    "datasource": datasource,
                    "viz_type": "line",
                    "granularity_sqla": "date",
                    "time_range": "No filter",
                    "metrics": ["avg__paying_clients"],
                    "groupby": [],
                    "row_limit": 1000,
                }
            ),
        ),
        Slice(
            **base,
            slice_name="Итоговая прибыль",
            viz_type="big_number_total",
            params=json.dumps(
                {
                    "datasource": datasource,
                    "viz_type": "big_number_total",
                    "metric": "sum__profit",
                    "time_range": "No filter",
                }
            ),
        ),
    ]
    return [_upsert_slice(slc) for slc in slices]


def _build_position(slices: list[Slice]) -> dict:
    """Простейший layout: заголовок + один ряд с равными по ширине чартами."""
    row_id = "ROW-profit-1"
    position: dict = {
        "DASHBOARD_VERSION_KEY": "v2",
        "ROOT_ID": {"type": "ROOT", "id": "ROOT_ID", "children": ["GRID_ID"]},
        "GRID_ID": {
            "type": "GRID",
            "id": "GRID_ID",
            "children": [row_id],
            "parents": ["ROOT_ID"],
        },
        "HEADER_ID": {
            "type": "HEADER",
            "id": "HEADER_ID",
            "meta": {"text": PROFIT_DASHBOARD_TITLE},
        },
        row_id: {
            "type": "ROW",
            "id": row_id,
            "children": [],
            "meta": {"background": "BACKGROUND_TRANSPARENT"},
            "parents": ["ROOT_ID", "GRID_ID"],
        },
    }
    width = max(12 // max(len(slices), 1), 2)
    for idx, slc in enumerate(slices):
        chart_id = f"CHART-profit-{idx}"
        position[row_id]["children"].append(chart_id)
        position[chart_id] = {
            "type": "CHART",
            "id": chart_id,
            "children": [],
            "meta": {
                "chartId": slc.id,
                "sliceName": slc.slice_name,
                "width": width,
                "height": 50,
            },
            "parents": ["ROOT_ID", "GRID_ID", row_id],
        }
    return position


def _create_profit_dashboard(slices: list[Slice]) -> Dashboard:
    dash = (
        db.session.query(Dashboard)
        .filter_by(slug=PROFIT_DASHBOARD_SLUG)
        .first()
    )
    if not dash:
        dash = Dashboard()
        db.session.add(dash)

    position = _build_position(slices)
    update_slice_ids(position)  # проставит реальные chartId/uuid по именам

    dash.dashboard_title = PROFIT_DASHBOARD_TITLE
    dash.slug = PROFIT_DASHBOARD_SLUG
    dash.published = True
    dash.slices = slices
    dash.position_json = json.dumps(position, indent=2)
    db.session.commit()
    return dash


def seed_semantic_layer(force: bool = False) -> dict:
    """Полный сид: демо-источники → виртуальный датасет → дашборд «Прибыль».

    Идемпотентно: без ``force`` существующие таблицы не пересоздаются, датасет и
    дашборд обновляются на месте.
    """
    database = get_example_database()
    with database.get_sqla_engine_with_context() as engine:
        schema = inspect(engine).default_schema_name

    _seed_source_tables(database, schema, force=force)
    tbl = _register_profit_dataset(database, schema)
    slices = _profit_slices(tbl)
    dash = _create_profit_dashboard(slices)

    logger.info(
        "Семантический слой готов: датасет id=%s, дашборд slug=%s",
        tbl.id,
        dash.slug,
    )
    return {
        "dataset_id": tbl.id,
        "dataset_name": tbl.table_name,
        "dashboard_id": dash.id,
        "dashboard_slug": dash.slug,
    }
