"""MCP-сервер (stdio) с двумя инструментами чтения данных из Superset.

Запускается агентным циклом в ``app.py`` через stdio и позволяет LLM получать
данные, необходимые для объяснения дашборда. Инструменты обращаются к REST API
Superset через служебную учётку — гарантированно работает с версией 4.0.2.
"""
import os

import httpx
from mcp.server.fastmcp import FastMCP

BASE_URL = os.environ.get("SUPERSET_BASE_URL", "http://superset:8088").rstrip("/")
USERNAME = os.environ.get("SUPERSET_USERNAME", "admin")
PASSWORD = os.environ.get("SUPERSET_PASSWORD", "admin")
# обрезаем большие выборки, чтобы контекст LLM оставался компактным
MAX_DATA_ROWS = int(os.environ.get("MCP_MAX_DATA_ROWS", "50"))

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
        if resp.status_code == 401:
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


@mcp.tool()
def get_dashboard_charts(dashboard_id: int) -> list[dict]:
    """Возвращает список графиков дашборда в виде
    ``{id, slice_name, viz_type}`` (``id`` — это id графика/среза)."""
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
def get_chart_data(chart_id: int) -> dict:
    """Возвращает данные запроса для графика (цифры, которые на нём отображаются).

    Сначала получает метаданные графика, чтобы взять сохранённый query_context;
    если он есть — выполняет запрос через POST /api/v1/chart/data и возвращает
    реальные строки. Графики без сохранённого query_context возвращают описание
    через form_data, чтобы LLM всё равно получил контекст о конфигурации графика.
    """
    import json as _json

    # Шаг 1: получаем метаданные графика (params = form_data, query_context)
    chart_detail = _get(f"/api/v1/chart/{chart_id}")
    chart = chart_detail.get("result", {})

    # Шаг 2: пробуем выполнить запрос, если query_context был сохранён
    query_context_raw = chart.get("query_context") or ""
    try:
        query_context = _json.loads(query_context_raw) if query_context_raw else None
    except _json.JSONDecodeError:
        query_context = None

    if query_context:
        query_context["result_format"] = "json"
        query_context["result_type"] = "full"
        data = _post("/api/v1/chart/data", query_context)
        return _truncate_rows(data)

    # Шаг 3: query_context не сохранён — возвращаем form_data как описание графика
    try:
        params = _json.loads(chart.get("params") or "{}")
    except _json.JSONDecodeError:
        params = {}

    return {
        "no_query_context": True,
        "chart_id": chart_id,
        "slice_name": chart.get("slice_name"),
        "viz_type": chart.get("viz_type") or params.get("viz_type"),
        "form_data": params,
    }


if __name__ == "__main__":
    # транспорт по умолчанию — stdio
    mcp.run()
