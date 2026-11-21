from __future__ import annotations

from dataclasses import dataclass
from typing import Any, TYPE_CHECKING

import pandas as pd

from superset.korus_plugin.excel.enums import ExcelExportVizTypes
from superset.korus_plugin.excel.excel_typing import FormData

if TYPE_CHECKING:
    from pandas import DataFrame

FORMATTED_VIZ_TYPES = frozenset({
    ExcelExportVizTypes.CUSTOM_PIVOT_TABLE,
    ExcelExportVizTypes.TABLE,
})


FIGURE_MARKS = {
    "triangle-up": "▲",
    "triangle-down": "▼",
    "dash": "–",
}
DEFAULT_FIGURE_COLOR = "#666666"
NO_OPERATOR = "None"


@dataclass(frozen=True)
class Histogram:
    minimum: float
    maximum: float


@dataclass(frozen=True)
class ConditionalRule:
    mark: str
    color: str
    operator: str
    value: float | None = None
    left: float | None = None
    right: float | None = None


@dataclass(frozen=True)
class ColumnFormat:
    position: int
    histogram: Histogram | None = None
    rules: tuple[ConditionalRule, ...] = ()


METRICS_LEVEL_NAME = "metrics"


def _numeric_values(values: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(values):
        return pd.Series(dtype='float64')

    return pd.to_numeric(values, errors='coerce').dropna()


def _scale_values(
    data_df: DataFrame,
    position: int,
    source_df: DataFrame | None,
    is_pivot: bool,
) -> pd.Series:
    """
    Значения, по которым график строит шкалу гистограммы.

    Обе визуализации считают её до применения Fact limits, поэтому берём
    исходные данные: иначе отрезанный лимитом максимум растянет полосы в файле.
    Если сопоставить колонку с исходными данными не вышло, работаем по тому,
    что попало в файл - полосы будут длиннее, но столбец не останется пустым.
    """
    column_values = data_df.iloc[:, position]
    if source_df is None or source_df.empty:
        return column_values

    column = data_df.columns[position]
    if not is_pivot:
        return source_df[column] if column in source_df.columns else column_values

    names = list(data_df.columns.names)
    key = column if isinstance(column, tuple) else (column,)
    metric, mask = None, pd.Series(True, index=source_df.index)
    for name, value in zip(names, key):
        if name == METRICS_LEVEL_NAME:
            metric = value
        elif name in source_df.columns:
            mask &= source_df[name] == value

    if metric is None or metric not in source_df.columns:
        return column_values

    source_values = source_df.loc[mask, metric]

    return source_values if not source_values.empty else column_values


def _pivot_histogram(values: pd.Series) -> Histogram | None:
    # PivotTableChart.tsx: доля от максимума колонки
    numbers = _numeric_values(values)
    if numbers.empty or numbers.max() <= 0:
        return None

    return Histogram(minimum=0, maximum=float(numbers.max()))


def _table_histogram(values: pd.Series, align_positive_negative: bool) -> Histogram | None:
    # TableChart.tsx, cellWidth/cellOffset: шкала всегда включает ноль,
    # отрицательные значения растут от него влево
    numbers = _numeric_values(values)
    if numbers.empty:
        return None

    if align_positive_negative:
        maximum = float(numbers.abs().max())
        return Histogram(minimum=0, maximum=maximum) if maximum > 0 else None

    minimum = min(float(numbers.min()), 0)
    maximum = max(float(numbers.max()), 0)

    return Histogram(minimum=minimum, maximum=maximum) if minimum < maximum else None


def _figure_color(color: Any) -> str:
    if not isinstance(color, dict):
        return DEFAULT_FIGURE_COLOR

    try:
        return "#{:02X}{:02X}{:02X}".format(
            int(color["r"]), int(color["g"]), int(color["b"])
        )
    except (KeyError, TypeError, ValueError):
        return DEFAULT_FIGURE_COLOR


def _number(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _build_rules(conditional_formatting: Any) -> tuple[ConditionalRule, ...]:
    # график рисует значок только для правил с заданной фигурой и оператором
    if not isinstance(conditional_formatting, list):
        return ()

    rules = []
    for rule in conditional_formatting:
        if not isinstance(rule, dict):
            continue

        mark = FIGURE_MARKS.get(rule.get("figure"))
        operator = rule.get("operator")
        if mark is None or not operator or operator == NO_OPERATOR:
            continue

        rules.append(ConditionalRule(
            mark=mark,
            color=_figure_color(rule.get("figureColor")),
            operator=operator,
            value=_number(rule.get("targetValue")),
            left=_number(rule.get("targetValueLeft")),
            right=_number(rule.get("targetValueRight")),
        ))

    return tuple(rules)


def _hidden_positions(column_index_config: list[dict]) -> list[int]:
    return sorted(
        int(config["columnIndex"])
        for config in column_index_config
        if config.get("hideColumn") and config.get("columnIndex") is not None
    )


def _position_after_hiding(column_index: int, hidden: list[int]) -> int:
    return column_index - len([position for position in hidden if position < column_index])


def _pivot_position(column_index: int, hidden: list[int], data_df: DataFrame) -> int | None:
    position = _position_after_hiding(column_index, hidden)

    return position if 0 <= position < len(data_df.columns) else None


def _table_position(
    column_index: int,
    form_data: FormData,
    data_df: DataFrame,
    source_df: DataFrame | None,
) -> int | None:
    """
    В таблице номера колонок не сдвигаются при скрытии (TableChart.tsx,
    logicalIndexByRaw), зато из нумерации выпадают доп. характеристики продукта.
    Поэтому по номеру находим имя колонки в исходных данных, а уже имя ищем
    в готовом датафрейме - он успел растерять скрытые колонки и сменить порядок.
    """
    if source_df is None:
        return None

    additional_levels = set(form_data.get("additional_product_levels") or []) | set(
        form_data.get("additional_soft_chars") or []
    )
    logical_columns = [
        column for column in source_df.columns if column not in additional_levels
    ]
    if not 0 <= column_index < len(logical_columns):
        return None

    column = logical_columns[column_index]
    positions = [
        position
        for position, name in enumerate(data_df.columns)
        if name == column
    ]

    return positions[0] if positions else None


def build_column_formats(
    form_data: FormData,
    data_df: DataFrame,
    viz_type: str,
    source_df: DataFrame | None = None,
) -> list[ColumnFormat]:
    """
    Оформление колонок из настроек чарта, приведённое к позициям в data_df.

    Способ пересчёта позиций у сводной и таблицы разный, а данные для гистограмм
    считаются так же, как их считает соответствующий график.
    """
    if viz_type not in FORMATTED_VIZ_TYPES:
        return []

    is_pivot = viz_type == ExcelExportVizTypes.CUSTOM_PIVOT_TABLE
    column_index_config = form_data.get("column_index_config") or []
    hidden = _hidden_positions(column_index_config)
    # общий выключатель гистограмм таблицы, поверх него работает showHistogram
    cell_bars = form_data.get("show_cell_bars", True)
    align_positive_negative = bool(form_data.get("align_positive_negative"))

    formats = []
    for config in column_index_config:
        column_index = config.get("columnIndex")
        if column_index is None or config.get("hideColumn"):
            continue

        rules = _build_rules(config.get("conditionalFormatting"))
        wants_histogram = bool(config.get("showHistogram")) and (is_pivot or cell_bars)
        if not rules and not wants_histogram:
            continue

        if is_pivot:
            position = _pivot_position(int(column_index), hidden, data_df)
        else:
            position = _table_position(int(column_index), form_data, data_df, source_df)

        if position is None:
            continue

        histogram = None
        if wants_histogram:
            values = _scale_values(data_df, position, source_df, is_pivot)
            histogram = (
                _pivot_histogram(values) if is_pivot
                else _table_histogram(values, align_positive_negative)
            )

        if histogram is not None or rules:
            formats.append(ColumnFormat(
                position=position, histogram=histogram, rules=rules
            ))

    return formats
