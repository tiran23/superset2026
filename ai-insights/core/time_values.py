"""Временные значения в данных Superset: epoch-миллисекунды -> ISO-строка.

Superset отдаёт время числом, и модель, увидев голое число, называет месяцы без
года («Январь … Декабрь, Январь»). Модуль чистый (без сети и SDK): им пользуется
и MCP-сервер, и разбор данных, присланных фронтендом.
"""
from datetime import datetime, time, timezone

# Имена колонок, которыми Superset отдаёт время без явной оси (legacy-виз).
TIME_COLUMN_NAMES = frozenset({"__timestamp", "ds", "date", "dttm"})
# Порог отделяет метку времени от обычной целой метрики: 1e11 мс = 1973 год.
_EPOCH_MS_MIN = 10**11


def epoch_ms_to_iso(value):
    """epoch-миллисекунды -> ``YYYY-MM-DD``; всё остальное возвращается как есть.

    Если время суток в UTC не полночь, отдаём ``YYYY-MM-DD HH:MM``: иначе
    внутридневной ряд (например PT1H) схлопывается в 24 одинаковые даты.
    """
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return value
    if abs(value) < _EPOCH_MS_MIN:
        return value
    try:
        moment = datetime.fromtimestamp(value / 1000, tz=timezone.utc)
    except (OverflowError, OSError, ValueError):
        return value
    fmt = "%Y-%m-%d" if moment.time() == time.min else "%Y-%m-%d %H:%M"
    return moment.strftime(fmt)


def time_axis_labels(query_context: dict) -> set:
    """Метки колонок, построенных как ось времени (BASE_AXIS из x_axis/granularity_sqla)."""
    labels = set()
    for query in query_context.get("queries", []) or []:
        for col in query.get("columns", []) or []:
            if isinstance(col, dict) and col.get("columnType") == "BASE_AXIS":
                label = col.get("label") or col.get("sqlExpression")
                if isinstance(label, str):
                    labels.add(label)
    return labels


def isoformat_time_columns(data: dict, time_columns) -> dict:
    """Колонки ``time_columns`` в ответе /chart/data -> ISO-строки (на месте).

    ``time_columns`` — точный набор имён: вызывающий знает, что в его случае
    время (ось графика, ``is_dttm`` датасета, типичные имена Superset)."""
    for query in data.get("result", []) or []:
        for row in query.get("data") or []:
            if not isinstance(row, dict):
                continue
            for col in time_columns & row.keys():
                row[col] = epoch_ms_to_iso(row[col])
    return data


def _epoch_ms_columns(rows: list) -> set:
    """Колонки, все ненулевые значения которых — целые epoch-миллисекунды."""
    verdict: dict = {}
    for row in rows:
        for col, value in row.items():
            if value is None:
                continue
            is_epoch = (
                isinstance(value, int)
                and not isinstance(value, bool)
                and abs(value) >= _EPOCH_MS_MIN
            )
            verdict[col] = verdict.get(col, True) and is_epoch
    return {col for col, ok in verdict.items() if ok}


def isoformat_rows(rows):
    """Строки графика с экрана -> те же строки с ISO-строками во времени (на месте).

    Схемы у этих строк нет — фронт присылает то, что нарисовано, — поэтому
    временной считается колонка с типичным для Superset именем либо та, все
    ненулевые значения которой выглядят как epoch-миллисекунды. Дробные метрики
    под это не подходят, а целые проходят порог только начиная с 1e11."""
    dict_rows = [row for row in rows or [] if isinstance(row, dict)]
    columns = TIME_COLUMN_NAMES | _epoch_ms_columns(dict_rows)
    for row in dict_rows:
        for col in columns & row.keys():
            row[col] = epoch_ms_to_iso(row[col])
    return rows
