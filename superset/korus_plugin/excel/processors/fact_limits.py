from __future__ import annotations

from typing import TYPE_CHECKING

from superset.korus_plugin.excel.excel_typing import FormData

if TYPE_CHECKING:
    from pandas import DataFrame

FACT_LIMIT_BY_DEFAULT = "axis"


def extract_fact_limit(form_data: FormData) -> int | None:
    # логика повторяет getFactLimit с фронта (customSettingsHelpers.ts)
    enabled = form_data.get(
        "factLimitsEnabled", form_data.get("fact_limits_enabled", False)
    )
    if not enabled:
        return None

    raw_limit = form_data.get("factLimit", form_data.get("fact_limit"))
    try:
        limit = int(float(raw_limit))
    except (TypeError, ValueError):
        return None

    if limit <= 0:
        return None
    return limit


def extract_fact_limit_by(
    form_data: FormData, default: str = FACT_LIMIT_BY_DEFAULT
) -> str:
    return form_data.get(
        "factLimitBy", form_data.get("fact_limit_by", default)
    )


def limit_long_df_by_column(
    df: DataFrame, column: str, limit: int | None
) -> DataFrame:
    # оставляет строки первых N уникальных значений колонки в порядке появления,
    # как limitSeriesByDimensions с фронта - до сортировки, по порядку данных
    if not limit or limit <= 0 or column not in df.columns:
        return df

    allowed = df[column].drop_duplicates().head(limit)
    return df[df[column].isin(allowed)]


def total_values(export_info: dict | None) -> set[str]:
    # имена и коды выбранных 100% продуктов и рынков
    selectors = (export_info or {}).get("selected_selectors", {})
    items = [
        item
        for name in ("products_100", "markets_100")
        for item in selectors.get(name, {}).get("items", [])
    ]
    return {item[field] for item in items for field in ("key", "label") if item.get(field)}


def limit_df_rows(df: DataFrame, limit: int | None) -> DataFrame:
    if not limit or limit <= 0:
        return df
    return df.head(limit)


def limit_df_rows_keeping_totals(
    df: DataFrame, limit: int | None, columns: list[str], totals: set[str]
) -> DataFrame:
    # первые N строк, но 100% строки проходят всегда; порядок строк не меняется
    columns = [col for col in columns if col in df.columns]
    if not limit or limit <= 0 or not columns or not totals:
        return limit_df_rows(df, limit)

    is_total = df[columns].isin(totals).any(axis="columns")
    kept_totals = is_total & (is_total.cumsum() <= limit)
    kept_rest = ~is_total & ((~is_total).cumsum() <= limit - kept_totals.sum())
    return df[kept_totals | kept_rest]


def limit_columns_keeping_totals(
    columns: list[str], limit: int, totals: set[str]
) -> list[str]:
    # первые N series-колонок, 100% проходят всегда; имя может быть "<метрика>, <значение>"
    def is_total(name) -> bool:
        return name in totals or any(part.strip() in totals for part in str(name).split(","))

    total_columns = [col for col in columns if is_total(col)][:limit]
    rest_columns = [col for col in columns if not is_total(col)][:limit - len(total_columns)]
    kept = set(total_columns) | set(rest_columns)
    return [col for col in columns if col in kept]


def limit_df_rows_by_keys(
    df: DataFrame,
    key_columns: list[str],
    limit: int | None,
    totals: set[str] | None = None,
) -> DataFrame:
    # первые N уникальных комбинаций ключей в порядке появления,
    # как applyFactLimitsToPivotRows с фронта; 100% строки проходят всегда
    columns = [col for col in key_columns if col in df.columns]
    if not limit or limit <= 0 or df.empty:
        return df
    if not columns:
        return limit_df_rows(df, limit)

    keys = df[columns].astype(str).agg("\0".join, axis="columns")
    is_total = df[columns].isin(totals or set()).any(axis="columns")
    allowed_totals = keys[is_total].drop_duplicates().head(limit)
    allowed_rest = keys[~is_total].drop_duplicates().head(limit - len(allowed_totals))
    return df[keys.isin(allowed_totals) | keys.isin(allowed_rest)]


def limit_df_level_values(
    df: DataFrame,
    limit: int | None,
    axis: str = "columns",
    levels: list[str] | None = None,
) -> DataFrame:
    # оставляет строки/колонки первых N уникальных комбинаций значений уровней
    if not limit or limit <= 0:
        return df

    index = df.columns if axis == "columns" else df.index
    level_names = [lvl for lvl in (levels or []) if lvl in (index.names or [])]
    if level_names:
        key_values = list(
            zip(*[index.get_level_values(lvl) for lvl in level_names])
        )
    else:
        key_values = list(index)

    allowed: set = set()
    mask = []
    for value in key_values:
        if value not in allowed and len(allowed) < limit:
            allowed.add(value)
        mask.append(value in allowed)

    if axis == "columns":
        return df.loc[:, mask]
    return df.loc[mask]
