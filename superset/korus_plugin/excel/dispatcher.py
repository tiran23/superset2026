from __future__ import annotations

from dataclasses import dataclass, field, replace
from itertools import chain
from typing import Any, Callable, TYPE_CHECKING

import pandas as pd

from superset.korus_plugin.excel.enums import ExcelExportVizTypes
from superset.korus_plugin.excel.excel_typing import FormData, VizParams
from superset.korus_plugin.excel.export_context import ExportContext
from superset.korus_plugin.excel.helpers import extract_fulldesc_format_options
from superset.korus_plugin.excel.processors import (
    _process_viz_params_bar_custom_stack,
    _process_viz_params_echarts_timeseries_bar,
    _process_viz_params_custom_pivot_table,
    _process_viz_params_table,
    _process_viz_type_bar_custom_stack,
    _process_viz_type_custom_pivot_table,
    _process_viz_type_echarts_timeseries_bar,
    _process_viz_type_table,
    pre_process_data_df,
)
from superset.korus_plugin.excel.processors.fact_limits import (
    extract_fact_limit,
    extract_fact_limit_by,
    limit_columns_keeping_totals,
    limit_df_rows_keeping_totals,
    total_values,
)

if TYPE_CHECKING:
    from pandas import DataFrame


@dataclass
class ClientExportData:
    """Нормализованные данные, присланные фронтом (потоки client_data)"""
    main: pd.DataFrame
    extra: pd.DataFrame = field(default_factory=pd.DataFrame)


# --- парсеры клиентских данных ---

def parse_default_client_data(responses: list[dict[str, Any]], _form_data: FormData) -> ClientExportData:
    data = responses[0].get("data", []) if responses else []
    return ClientExportData(main=pd.DataFrame(data))


def parse_mixed_client_data(responses: list[dict[str, Any]], _form_data: FormData) -> ClientExportData:
    # объединяем ответы запросов в один набор строк по общим ключам (ось X)
    data = list(chain.from_iterable(r.get("data", []) for r in (responses or [])))
    if not data:
        return ClientExportData(main=pd.DataFrame())

    group_keys = tuple(set.intersection(*(set(d.keys()) for d in data)))
    merged: dict[tuple[Any, ...], dict[str, Any]] = {}
    for row in data:
        merged.setdefault(tuple(row[k] for k in group_keys), {}).update(row)
    return ClientExportData(main=pd.DataFrame(list(merged.values())))


def parse_pivot_client_data(responses: list[dict[str, Any]], form_data: FormData) -> ClientExportData:
    main = responses[0].get("data", []) if responses else []
    extra: list[dict[str, Any]] = []
    # второй ответ содержит данные за расширенный период для расчёта "Новинок"
    if form_data.get("useTwoQueries", False) and len(responses) > 1:
        extra = responses[1].get("data", [])
    return ClientExportData(main=pd.DataFrame(main), extra=pd.DataFrame(extra))


# --- default-обработка (все незарегистрированные viz_type) ---

def _process_viz_params_default(
    form_data: FormData, context: ExportContext
) -> VizParams:
    # форматирование fulldesc колонки
    format_type, format_level = extract_fulldesc_format_options(form_data)

    result = {
        "excelDataframeSorting" : context.sorting,
        "fulldescFormatType" : format_type,
        "fulldescFormatLevel" : format_level,
    }

    # ограничение количества отображаемых элементов (Fact limits) для pie и mixed
    result["factLimit"] = extract_fact_limit(form_data)
    result["factLimitBy"] = extract_fact_limit_by(form_data)
    # колонки оси X и измерений не считаются сериями при factLimitBy=dimensions
    id_labels = []
    for key in ("x_axis", "groupby", "groupby_b"):
        value = form_data.get(key)
        if value is None:
            continue
        if isinstance(value, (str, dict)):
            value = [value]
        id_labels.extend(
            v["label"] if isinstance(v, dict) else v for v in value
        )
    result["factLimitIdColumns"] = id_labels
    result["factLimitTotals"] = total_values(context.export_info)

    return result


def _process_viztype_default(df: DataFrame, viz_params: VizParams) -> DataFrame:
    # ограничение количества отображаемых элементов (Fact limits)
    fact_limit = viz_params.get("factLimit")
    if not fact_limit:
        return df

    # 100% рынки и продукты проходят лимит всегда, как на графике
    totals = viz_params.get("factLimitTotals", set())
    id_columns = [
        col for col in df.columns
        if col in viz_params.get("factLimitIdColumns", [])
    ]
    if viz_params.get("factLimitBy") == "dimensions":
        series_columns = [col for col in df.columns if col not in id_columns]
        return df[id_columns + limit_columns_keeping_totals(series_columns, fact_limit, totals)]

    return limit_df_rows_keeping_totals(df, fact_limit, id_columns, totals)


# --- реестр: всё экспортное поведение viz_type в одной записи ---

ParamsBuilder = Callable[[FormData, ExportContext], VizParams]
DataProcessor = Callable[["DataFrame", VizParams], "DataFrame"]
ClientDataParser = Callable[[list[dict[str, Any]], FormData], ClientExportData]


@dataclass(frozen=True)
class VizExportSpec:
    build_params: ParamsBuilder
    process_data: DataProcessor
    preprocess_before: bool = True     # False - сначала reshape, потом чистка строк
    include_index: bool = False        # писать ли индекс df в файл
    parse_client_data: ClientDataParser = parse_default_client_data


# неизвестный viz_type = стандартная обработка (чистка строк, fulldesc,
# fact limits) без специального reshape, index=False
DEFAULT_SPEC = VizExportSpec(
    build_params=_process_viz_params_default,
    process_data=_process_viztype_default,
)

PROCESSORS: dict[str, VizExportSpec] = {
    ExcelExportVizTypes.TABLE: VizExportSpec(
        build_params=_process_viz_params_table,
        process_data=_process_viz_type_table,
    ),
    ExcelExportVizTypes.CUSTOM_PIVOT_TABLE: VizExportSpec(
        build_params=_process_viz_params_custom_pivot_table,
        process_data=_process_viz_type_custom_pivot_table,
        include_index=True,
        parse_client_data=parse_pivot_client_data,
    ),
    ExcelExportVizTypes.ECHARTS_TIMESERIES_BAR: VizExportSpec(
        build_params=_process_viz_params_echarts_timeseries_bar,
        process_data=_process_viz_type_echarts_timeseries_bar,
        include_index=True,
    ),
    ExcelExportVizTypes.BAR_CUSTOM_STACK: VizExportSpec(
        build_params=_process_viz_params_bar_custom_stack,
        process_data=_process_viz_type_bar_custom_stack,
        preprocess_before=False,
        include_index=True,
    ),
    ExcelExportVizTypes.MIXED_TIMESERIES: replace(
        DEFAULT_SPEC,
        parse_client_data=parse_mixed_client_data,
    ),
}


def _get_spec(viz_type: str) -> VizExportSpec:
    return PROCESSORS.get(viz_type, DEFAULT_SPEC)


# --- публичный интерфейс диспетчера ---

def korus_excel_export_get_viz_params(
    viz_type: str, form_data: FormData, context: ExportContext
) -> VizParams:
    return _get_spec(viz_type).build_params(form_data, context)


def korus_excel_export_get_data_df(df: DataFrame, viz_type: str, viz_params: VizParams) -> DataFrame:
    spec = _get_spec(viz_type)
    if spec.preprocess_before:
        df = pre_process_data_df(df, viz_type, viz_params)
        df = spec.process_data(df, viz_params)
    else:
        df = spec.process_data(df, viz_params)
        df = pre_process_data_df(df, viz_type, viz_params)
    return df


def get_include_index(viz_type: str) -> bool:
    return _get_spec(viz_type).include_index


def parse_client_data(
    viz_type: str, responses: list[dict[str, Any]], form_data: FormData
) -> ClientExportData:
    parsed = _get_spec(viz_type).parse_client_data(responses, form_data)
    if form_data.get("useFacts"):
        return parsed
    temporal = _temporal_columns(responses)
    return replace(
        parsed,
        main=_epoch_ms_to_datetime(parsed.main, temporal),
        extra=_epoch_ms_to_datetime(parsed.extra, temporal),
    )


TEMPORAL_COLTYPE = 2


def _temporal_columns(responses: list[dict[str, Any]]) -> set[str]:
    # json-ответ отдаёт даты числом epoch ms, тип колонки знает только coltypes
    columns: set[str] = set()
    for response in responses or []:
        names = response.get("colnames") or []
        types = response.get("coltypes") or []
        columns.update(name for name, kind in zip(names, types) if kind == TEMPORAL_COLTYPE)
    return columns


def _epoch_ms_to_datetime(df: DataFrame, columns: set[str]) -> DataFrame:
    to_convert = [col for col in columns if col in df.columns and pd.api.types.is_numeric_dtype(df[col])]
    if not to_convert:
        return df
    df = df.copy()
    for col in to_convert:
        df[col] = pd.to_datetime(df[col], unit="ms")
    return df
