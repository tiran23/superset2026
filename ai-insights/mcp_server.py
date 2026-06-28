"""MCP-сервер (stdio) с двумя инструментами чтения данных из Superset.

Запускается агентным циклом в ``app.py`` через stdio и позволяет LLM получать
данные, необходимые для объяснения дашборда. Инструменты обращаются к REST API
Superset через служебную учётку — гарантированно работает с версией 4.0.2.
"""
import json
import logging
import os
import time
from http import HTTPStatus
from typing import Annotated

import httpx
from mcp.server.fastmcp import FastMCP
from pydantic import Field

logger = logging.getLogger("ai-insights.mcp")

BASE_URL = os.environ.get("SUPERSET_BASE_URL", "http://superset:8088").rstrip("/")
USERNAME = os.environ.get("SUPERSET_USERNAME", "admin")
PASSWORD = os.environ.get("SUPERSET_PASSWORD", "admin")
# обрезаем большие выборки, чтобы контекст LLM оставался компактным
MAX_DATA_ROWS = int(os.environ.get("MCP_MAX_DATA_ROWS", "50"))
# опрос результата async-запроса (GLOBAL_ASYNC_QUERIES=True): /chart/data отдаёт 202 +
# result_url, данные забираем опросом. Задачи Celery завершаются за ~0.1–1.6с.
ASYNC_POLL_ATTEMPTS = int(os.environ.get("MCP_ASYNC_POLL_ATTEMPTS", "12"))
ASYNC_POLL_DELAY = float(os.environ.get("MCP_ASYNC_POLL_DELAY", "0.6"))

mcp = FastMCP("superset-ai-insights")

# кэшированный токен доступа Superset (на уровне модуля — сервер однопроцессный)
_token: dict[str, str | None] = {"value": None}


def _login(client: httpx.Client) -> str:
    resp = client.post(
        "/api/v1/security/login",
        json={
            "username": USERNAME,
            "password": PASSWORD,
            "provider": "db",
            "refresh": True,
        },
    )
    resp.raise_for_status()
    return resp.json()["access_token"]


def _client() -> httpx.Client:
    return httpx.Client(base_url=BASE_URL, timeout=60)


def _auth_headers(client: httpx.Client) -> dict[str, str]:
    if not _token["value"]:
        _token["value"] = _login(client)
    return {"Authorization": f"Bearer {_token['value']}"}


def _request(method: str, path: str, **kwargs) -> dict:
    """Аутентифицированный запрос с автоматическим обновлением токена при 401."""
    with _client() as client:
        headers = _auth_headers(client)
        resp = client.request(method, path, headers=headers, **kwargs)
        if resp.status_code == HTTPStatus.UNAUTHORIZED:
            _token["value"] = _login(client)
            headers = {"Authorization": f"Bearer {_token['value']}"}
            resp = client.request(method, path, headers=headers, **kwargs)
        resp.raise_for_status()
        return resp.json()


def _get(path: str) -> dict:
    return _request("GET", path)


def _post(path: str, json_body: dict) -> dict:
    return _request("POST", path, json=json_body)


def _truncate_rows(data: dict) -> dict:
    for query in data.get("result", []) or []:
        rows = query.get("data")
        if isinstance(rows, list) and len(rows) > MAX_DATA_ROWS:
            query["data"] = rows[:MAX_DATA_ROWS]
            query["data_truncated"] = True
    return data


# Явный сигнал «нет фактических данных». Без него пустой результат или конфиг-фолбэк
# выглядят для модели как «данные», и она «помогает», выдумывая правдоподобные
# имена/значения из общих знаний (см. 08-agent-eval-findings.md, D6).
_NO_DATA_NOTE = (
    "НЕТ фактических строк данных для этого графика — НЕ придумывай значения, имена "
    "или категории. Сообщи пользователю, что точные цифры по этому графику недоступны, "
    "и предложи посмотреть сам график на дашборде."
)


def _has_rows(data: dict) -> bool:
    """Есть ли в результате /chart/data хотя бы одна строка данных."""
    if not isinstance(data, dict):
        return False
    for query in data.get("result", []) or []:
        rows = query.get("data")
        if isinstance(rows, list) and rows:
            return True
    return False


def _annotate_if_empty(data: dict) -> dict:
    """Помечает результат явным сигналом «нет данных», если строк нет (см. _NO_DATA_NOTE).

    Это останавливает галлюцинации: модель видит no_data=True и обязана сказать
    «данных нет», а не подставлять значения по памяти."""
    if isinstance(data, dict) and not _has_rows(data):
        data["no_data"] = True
        data["note"] = _NO_DATA_NOTE
    return data


def _charts_for_dashboard(dashboard_id: int) -> list[dict]:
    """Список графиков дашборда ``{id, slice_name, viz_type}``."""
    data = _get(f"/api/v1/dashboard/{dashboard_id}/charts")
    charts = []
    for chart in data.get("result", []):
        # эндпоинт /charts оставляет viz_type на верхнем уровне null;
        # реальный тип графика лежит в form_data.viz_type
        form_data = chart.get("form_data") or {}
        charts.append(
            {
                "id": chart.get("id"),
                "slice_name": chart.get("slice_name"),
                "viz_type": chart.get("viz_type") or form_data.get("viz_type"),
            }
        )
    return charts


@mcp.tool()
def get_dashboard(
    dashboard_id: Annotated[int, Field(description="id дашборда")],
) -> dict:
    """Состав дашборда: ``{id, title, charts:[{id, slice_name, viz_type}], datasets}``.
    ВЫЗЫВАЙ ПЕРВЫМ для любого вопроса про текущий дашборд — чтобы узнать список графиков
    и их ``id``, а затем вызвать get_chart_data(<id>) нужного графика за конкретными
    цифрами (по фазе, стране, стадии и т.п.)."""
    overview: dict = {"id": dashboard_id, "title": None, "charts": [], "datasets": []}
    try:
        detail = _get(f"/api/v1/dashboard/{dashboard_id}").get("result", {})
        overview["title"] = detail.get("dashboard_title")
    except Exception:  # noqa: BLE001
        pass
    try:
        overview["charts"] = _charts_for_dashboard(dashboard_id)
    except Exception:  # noqa: BLE001
        pass
    try:
        data = _get(f"/api/v1/dashboard/{dashboard_id}/datasets")
        overview["datasets"] = [
            {"id": x.get("id"), "name": x.get("name") or x.get("datasource_name")}
            for x in data.get("result", [])
            if isinstance(x, dict)
        ]
    except Exception:  # noqa: BLE001
        pass
    return overview


def _viz_dims(fd: dict) -> list:
    """Разрезы для виз-типов, не использующих groupby/columns/all_columns:
    world_map (``entity`` — страна), heatmap (``all_columns_x``/``all_columns_y``),
    некоторые — ``series``. Без этого get_chart_data возвращал АГРЕГАТ без разбивки
    (например, по странам) → ассистент честно отвечал «данных нет» (08-..., D6)."""
    dims: list = []
    for key in ("entity", "all_columns_x", "all_columns_y", "series"):
        val = fd.get(key)
        if isinstance(val, str) and val:
            dims.append(val)
        elif isinstance(val, list):
            dims.extend(v for v in val if isinstance(v, str) and v)
    return dims


def _query_context_from_form_data(chart: dict) -> dict | None:
    """Строит query_context из настроек графика (form_data), если он не сохранён.

    Покрывает частые случаи (таблицы/столбчатые/big-number/карты/тепловые карты):
    разрезы (groupby/columns/all_columns, а также entity/all_columns_x/y для карт и
    heatmap), метрики, сортировку (order_desc) и лимит. Для нестандартных виз может
    вернуть None — тогда вызывающий откатывается к описанию по form_data.
    """
    try:
        fd = json.loads(chart.get("params") or "{}")
    except json.JSONDecodeError:
        return None
    ds = chart.get("datasource")
    ds_id = chart.get("datasource_id") or (ds.get("id") if isinstance(ds, dict) else None)
    ds_type = chart.get("datasource_type") or "table"
    if not ds_id:
        # фолбэк: datasource из form_data в формате "<id>__<type>" ("20__table").
        # У карт/тепловых/sunburst в детали графика часто НЕТ datasource_id — без этого
        # query_context не строился и get_chart_data возвращал «нет данных».
        ds_raw = fd.get("datasource")
        if isinstance(ds_raw, str) and "__" in ds_raw:
            sid, _, stype = ds_raw.partition("__")
            if sid.isdigit():
                ds_id = int(sid)
                ds_type = stype or ds_type
    if not ds_id:
        return None
    dimensions = (
        fd.get("groupby")
        or fd.get("columns")
        or fd.get("all_columns")
        or _viz_dims(fd)
        or []
    )
    metrics = fd.get("metrics") or ([fd["metric"]] if fd.get("metric") else [])
    if not dimensions and not metrics:
        return None
    row_limit = min(int(fd.get("row_limit") or MAX_DATA_ROWS), MAX_DATA_ROWS)
    query: dict = {"row_limit": row_limit, "orderby": []}
    if dimensions:
        query["columns"] = dimensions
    if metrics:
        query["metrics"] = metrics
        # топ-N: сортируем только по СОХРАНЁННОЙ метрике (строка-имя). Для adhoc-метрик
        # (dict) orderby не строим — иначе /chart/data может отклонить запрос.
        if isinstance(metrics[0], str):
            order_desc = bool(fd.get("order_desc", True))
            query["orderby"] = [[metrics[0], not order_desc]]
    return {
        "datasource": {"id": ds_id, "type": ds_type},
        "queries": [query],
        "result_format": "json",
        "result_type": "full",
    }


def _dataset_column_names(dataset_id) -> set:
    """Имена реальных колонок датасета — для валидации разрезов перед запросом."""
    try:
        d = _get(f"/api/v1/dataset/{dataset_id}").get("result", {})
        return {
            c.get("column_name")
            for c in d.get("columns", []) or []
            if c.get("column_name")
        }
    except Exception:  # noqa: BLE001
        return set()


def _run_query_context(query_context: dict) -> dict:
    """Прогоняет query_context через /chart/data с ограничением числа строк.

    GLOBAL_ASYNC_QUERIES=True: на некэшированный запрос /chart/data отдаёт 202 (задача в
    очереди) без поля ``result``, причём ``result_url`` приходит пустым (результат — через
    события/кэш). Celery считает и КЭШИРУЕТ результат, поэтому мы просто ПОВТОРЯЕМ тот же
    POST: как только результат в кэше, Superset вернёт его синхронно (200 + ``result``).
    Если не дождались — деградируем в исходный ответ (→ no_data выше)."""
    query_context["result_format"] = "json"
    query_context["result_type"] = "full"
    for query in query_context.get("queries", []) or []:
        existing = query.get("row_limit")
        query["row_limit"] = min(existing, MAX_DATA_ROWS) if existing else MAX_DATA_ROWS
    data = _post("/api/v1/chart/data", query_context)
    attempts = 0
    while (
        isinstance(data, dict)
        and "result" not in data
        and attempts < ASYNC_POLL_ATTEMPTS
    ):
        if attempts == 0:
            logger.info(
                "chart/data: async-ответ (ключи=%s) — жду кэш и повторяю запрос",
                list(data.keys()),
            )
        time.sleep(ASYNC_POLL_DELAY)
        data = _post("/api/v1/chart/data", query_context)
        attempts += 1
    if isinstance(data, dict) and "result" not in data:
        logger.warning(
            "chart/data: данные не готовы за %d повторов (async)", ASYNC_POLL_ATTEMPTS
        )
    return _truncate_rows(data if isinstance(data, dict) else {})


@mcp.tool()
def get_chart_data(
    chart_id: Annotated[
        int, Field(description="id графика из поля charts дашборда (get_dashboard)")
    ],
) -> dict:
    """Фактические данные одного графика (строки и значения). ВЫЗЫВАЙ ВСЕГДА, когда
    вопрос про конкретные числа: топ-N, агрегаты, доли, ИЛИ значение по отдельной
    стране/категории/сущности («сколько X в Y», «какое значение у Z», «сравни по
    странам/стадиям»). Верни цифры из этих строк, НЕ отсылай «посмотрите на график».
    ``chart_id`` бери из списка графиков дашборда (поле charts у get_dashboard). Если
    данных нет — в ответе поле ``no_data``: тогда честно скажи, что точных цифр нет."""
    chart_detail = _get(f"/api/v1/chart/{chart_id}")
    chart = chart_detail.get("result", {})

    # 1) сохранённый query_context
    query_context_raw = chart.get("query_context") or ""
    try:
        query_context = json.loads(query_context_raw) if query_context_raw else None
    except json.JSONDecodeError:
        query_context = None
    if query_context:
        logger.info("get_chart_data(%s): сохранённый query_context", chart_id)
        return _annotate_if_empty(_run_query_context(query_context))

    # 2) строим query_context из form_data (чтобы всё равно вернуть реальные цифры)
    built = _query_context_from_form_data(chart)
    if built:
        cols = [c for c in (built["queries"][0].get("columns") or []) if isinstance(c, str)]
        real = _dataset_column_names(built["datasource"]["id"])
        # разрезы графика, не зарегистрированные как колонки датасета: Superset отклонит
        # запрос ("Columns missing"), да ещё уронит async-задачу — не стреляем впустую
        missing = [c for c in cols if real and c not in real]
        if missing:
            logger.info(
                "get_chart_data(%s): колонки %s НЕ зарегистрированы в датасете %s — "
                "запрос не шлём, отдаём no_data",
                chart_id, missing, built["datasource"]["id"],
            )
        else:
            logger.info(
                "get_chart_data(%s): построен запрос columns=%s metrics=%s",
                chart_id,
                built["queries"][0].get("columns"),
                built["queries"][0].get("metrics"),
            )
            try:
                return _annotate_if_empty(_run_query_context(built))
            except Exception as ex:  # noqa: BLE001
                # не вышло — логируем и отдаём описание ниже (видимый сигнал в логах)
                logger.warning(
                    "Построенный query_context отклонён для графика %s: %s", chart_id, ex
                )

    # 3) совсем не получилось — отдаём конфигурацию графика
    try:
        params = json.loads(chart.get("params") or "{}")
    except json.JSONDecodeError:
        params = {}
    logger.info(
        "get_chart_data(%s): НЕТ данных (no_query_context), viz=%s",
        chart_id,
        chart.get("viz_type") or params.get("viz_type"),
    )
    return {
        "no_query_context": True,
        "note": _NO_DATA_NOTE,
        "chart_id": chart_id,
        "slice_name": chart.get("slice_name"),
        "viz_type": chart.get("viz_type") or params.get("viz_type"),
        "form_data": params,
    }


def _substr_filter(items: list[dict], search: str, *keys: str) -> list[dict]:
    """Фильтрует список словарей по подстроке в указанных ключах (без учёта регистра)."""
    if not search:
        return items
    needle = search.lower()
    out = []
    for item in items:
        haystack = " ".join(str(item.get(k) or "") for k in keys).lower()
        if needle in haystack:
            out.append(item)
    return out


@mcp.tool()
def list_datasets(
    search: Annotated[
        str, Field(description="подстрока-фильтр по имени/схеме (пусто = все)")
    ] = "",
) -> list[dict]:
    """Список датасетов Superset: ``{id, name, schema, database, kind}``.

    ``kind`` = "virtual" (датасет задан SQL) или "physical". ``search`` —
    необязательная подстрока для фильтра по имени/схеме. Используй, чтобы понять,
    какие данные вообще есть в системе (включая семантические витрины)."""
    data = _get("/api/v1/dataset/?q=(page_size:100)")
    result = data.get("result", [])
    if len(result) >= 100:
        logger.warning("list_datasets: каталог обрезан до 100 — часть датасетов не видна")
    datasets = []
    for d in result:
        datasets.append(
            {
                "id": d.get("id"),
                "name": d.get("table_name"),
                "schema": d.get("schema"),
                "database": (d.get("database") or {}).get("database_name"),
                "kind": "virtual" if d.get("kind") == "virtual" else "physical",
            }
        )
    return _substr_filter(datasets, search, "name", "schema")


@mcp.tool()
def get_dataset(
    dataset_id: Annotated[int, Field(description="id датасета")],
) -> dict:
    """Подробности датасета: описание, колонки, метрики, SQL (если виртуальный).

    Возвращает ``{id, name, description, sql, columns:[{name,type,is_dttm}],
    metrics:[{name,expression}]}``. Описание датасета и колонок несёт бизнес-смысл —
    опирайся на него, чтобы сопоставить вопрос пользователя с данными."""
    d = _get(f"/api/v1/dataset/{dataset_id}").get("result", {})
    return {
        "id": dataset_id,
        "name": d.get("table_name"),
        "description": d.get("description"),
        "sql": d.get("sql"),
        "columns": [
            {
                "name": c.get("column_name"),
                "type": c.get("type"),
                "is_dttm": c.get("is_dttm"),
                "description": c.get("description"),
            }
            for c in d.get("columns", [])
        ],
        "metrics": [
            {"name": m.get("metric_name"), "expression": m.get("expression")}
            for m in d.get("metrics", [])
        ],
    }


@mcp.tool()
def list_dashboards(
    search: Annotated[
        str, Field(description="подстрока по названию дашборда (пусто = все)")
    ] = "",
) -> list[dict]:
    """Список дашбордов: ``{id, title, slug}``. ``search`` — подстрока по названию.

    Нужен, чтобы в ответе указать пользователю конкретный дашборд («смотрите на
    дашборде "Прибыль"»). По slug строится ссылка ``/superset/dashboard/<slug>/``."""
    data = _get("/api/v1/dashboard/?q=(page_size:100)")
    result = data.get("result", [])
    if len(result) >= 100:
        logger.warning("list_dashboards: каталог обрезан до 100 — часть дашбордов не видна")
    dashboards = [
        {
            "id": d.get("id"),
            "title": d.get("dashboard_title"),
            "slug": d.get("slug"),
            # авторитетный URL из API (как его строит сам Superset) — для ссылок
            "url": d.get("url"),
        }
        for d in result
    ]
    return _substr_filter(dashboards, search, "title", "slug")


@mcp.tool()
def query_dataset(
    dataset_id: Annotated[int, Field(description="id датасета")],
    limit: Annotated[int, Field(description="сколько строк вернуть (макс. ограничен)")] = 50,
) -> dict:
    """Фактические строки датасета (выборка, без записи), не более ``limit`` строк.
    Используй, чтобы достать цифры из датасета/семантической витрины напрямую, когда
    подходящего графика нет; НЕ выдумывай значения — бери их отсюда."""
    detail = _get(f"/api/v1/dataset/{dataset_id}").get("result", {})
    # ограничиваем число колонок, чтобы широкие таблицы не раздували payload/контекст
    columns = [c.get("column_name") for c in detail.get("columns", [])][:50]
    row_limit = min(int(limit or MAX_DATA_ROWS), MAX_DATA_ROWS)
    query_context = {
        "datasource": {"id": dataset_id, "type": "table"},
        "queries": [{"columns": columns, "row_limit": row_limit, "orderby": []}],
        "result_format": "json",
        "result_type": "full",
    }
    data = _post("/api/v1/chart/data", query_context)
    return _annotate_if_empty(_truncate_rows(data))


if __name__ == "__main__":
    # транспорт по умолчанию — stdio
    mcp.run()
