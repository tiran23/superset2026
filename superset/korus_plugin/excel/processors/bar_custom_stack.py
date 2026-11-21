from __future__ import annotations

from typing import TYPE_CHECKING

from superset.constants import EXCEL_EXPORT_DEFAULT_REMOVE
from superset.korus_plugin.excel.excel_typing import FormData, VizParams
from superset.korus_plugin.excel.export_context import ExportContext
from superset.korus_plugin.excel.helpers import (
    build_map,
    check_for_selectors_in_string,
    extract_fulldesc_format_options,
)
from superset.korus_plugin.excel.processors.fact_limits import (
    extract_fact_limit,
    extract_fact_limit_by,
    limit_long_df_by_column,
)

if TYPE_CHECKING:
    from pandas import DataFrame, Series

# структурная заглушка на случай, когда экспорт вызван без korus_export_info
_EMPTY_EXPORT_INFO = {
    "selected_selectors": {
        "markets": {"items": [{"key": "", "label": ""}]},
        "products": {"items": [{"key": "", "label": ""}]},
    }
}


def _items_with_totals_first(selectors: dict, name: str) -> list[dict[str, str]]:
    # 100% элементы первыми, как в общей сортировке (headers.py)
    totals = selectors.get(f"{name}_100", {}).get("items", [])
    total_keys = {item["key"] for item in totals}
    return totals + [item for item in selectors.get(name, {}).get("items", []) if item["key"] not in total_keys]


def _process_viz_params_bar_custom_stack(form_data: FormData, context: ExportContext) -> VizParams:
    result = {
        "stackByDimension" : form_data["stackByDimension"],
        "stackDimension" : form_data["stackDimension"],
        "excelDataframeSorting" : context.sorting,
    }

    # обработка параметра x_axis. может быть строкой или словарем
    x_axis = form_data.get("x_axis")
    x_axis_label = x_axis["label"] if isinstance(x_axis, dict) else x_axis
    result["x_axis"] = x_axis_label

    # обработка параметра groupby
    group_by = form_data["groupby"]
    group_by_labels = [
        v["label"] if isinstance(v, dict) else v
        for v in group_by
    ]
    result["groupby"] = group_by_labels

    # форматирование fulldesc колонки
    format_type, format_level = extract_fulldesc_format_options(form_data)
    result["fulldescFormatType"] = format_type
    result["fulldescFormatLevel"] = format_level

    _korus_export_info = context.export_info or _EMPTY_EXPORT_INFO

    # добавляем сортировку по label аналогичную сортировке по sqlExpression
    excelDataframeSorting =  result["excelDataframeSorting"]
    # сначала соберем колонки в один список
    raw_columns = []
    if isinstance(x_axis, list):
        raw_columns.extend(x_axis)
    elif isinstance(x_axis, dict):
        raw_columns.append(x_axis)

    if isinstance(group_by, list):
        raw_columns.extend(group_by)
    elif isinstance(group_by, dict):
        raw_columns.append(group_by)

    # оставим только колонки которые являются словарями
    columns_list = [item for item in raw_columns if isinstance(item, dict)]

    # проходимся по колонкам
    for v in columns_list:
        sql_expression = check_for_selectors_in_string(v["sqlExpression"])
        label = v["label"]
        # если с таким выражением есть сортировка, копируем её на label
        if sql_expression in excelDataframeSorting:
            excelDataframeSorting[label] = excelDataframeSorting[sql_expression]

    # необязательные поля
    # stackDimensionSubstitute -> market
    stackDimensionSubstitute = form_data.get("stackDimensionSubstitute", None)
    if stackDimensionSubstitute:
        result["stackDimensionSubstitute"] = stackDimensionSubstitute

    market_items = _items_with_totals_first(_korus_export_info["selected_selectors"], "markets")
    product_items = _items_with_totals_first(_korus_export_info["selected_selectors"], "products")

    column_map_key = "key" if stackDimensionSubstitute else "label"
    result["excelDataframeSorting"]["columnSort"] = build_map(market_items, column_map_key)

    # dimensionSubstitute -> product
    dimensionSubstitute = form_data.get("dimensionSubstitute", None)
    if dimensionSubstitute:
        result["dimensionSubstitute"] = dimensionSubstitute

    index_map_key = "key" if dimensionSubstitute else "label"
    result["excelDataframeSorting"]["indexSort"] = build_map(product_items, index_map_key)

    # карты по тегу: значения вида "fulldesc|<--|prod_tag" сопоставляем по key
    result["indexSortByKey"] = build_map(product_items, "key")
    result["columnSortByKey"] = build_map(market_items, "key")

    useFacts = form_data.get("useFacts", False)
    if useFacts:
        result["groupbySeparator"] = " | "
    else:
        result["groupbySeparator"] = " , "

    result["factLimit"] = extract_fact_limit(form_data)
    result["factLimitBy"] = extract_fact_limit_by(form_data, default="dimensions")

    return result


def _selector_positions(values: Series, label_map: dict[str, int], key_map: dict[str, int]) -> Series:
    # тег после "|<--|" надёжнее имени: имя форматируется уже после сортировки
    by_key = values.str.partition(EXCEL_EXPORT_DEFAULT_REMOVE)[2].map(key_map)
    return by_key.fillna(values.map(label_map)).fillna(9999999)


def _process_viz_type_bar_custom_stack(df: DataFrame, viz_params: VizParams) -> DataFrame:
    # забираем параметры для данного типа визуализации
    group_by = viz_params["groupby"]
    group_by_sep = viz_params["groupbySeparator"]
    period_column = viz_params["x_axis"]
    group_column_1 = viz_params["stackDimension"]
    group_column_1_sub = viz_params.get("stackDimensionSubstitute", "")
    group_column_2_sub = viz_params.get("dimensionSubstitute", "")
    index_sort_map = viz_params["excelDataframeSorting"]["indexSort"]
    column_sort_map = viz_params["excelDataframeSorting"]["columnSort"]
    period_sort_map = viz_params["excelDataframeSorting"][period_column]
    index_sort_name = "index_sort"
    column_sort_name = "column_sort"
    period_sort_name = "period_sort"
    # достаем название колонки которой нет в параметрах
    group_column_2 = [c for c in group_by if c not in [group_column_1, group_column_1_sub, group_column_2_sub]][0]

    # превратим наши данные в длинную таблицу
    long_df = df.melt(id_vars=period_column, var_name="metric", value_name="value")

    # разделим колонку с названием на отдельные колонки
    long_df[group_by] =  long_df["metric"].str.split(group_by_sep, expand=True, regex=False)
    long_df[group_by] =  long_df[group_by].apply(lambda x: x.str.strip())

    # сохраняем в переменную по какой колонке производится сортировка
    index_sort_column = group_column_2_sub if group_column_2_sub else group_column_2
    column_sort_column = group_column_1_sub if group_column_1_sub else group_column_1

    # добавим колонки сортировки
    long_df[index_sort_name] = _selector_positions(long_df[index_sort_column], index_sort_map, viz_params["indexSortByKey"])
    long_df[column_sort_name] = _selector_positions(long_df[column_sort_column], column_sort_map, viz_params["columnSortByKey"])
    long_df[period_sort_name] = long_df[period_column].map(period_sort_map).fillna(9999999)

    # ограничение количества элементов (Fact limits) по итоговому порядку: 100% стоят
    # первыми и всегда проходят. dimensions = серии-стеки, axis_level_1 = периоды, axis_level_2 = группы оси
    fact_limit = viz_params["factLimit"]
    if fact_limit:
        fact_limit_by = viz_params["factLimitBy"]
        if fact_limit_by == "axis_level_1":
            fact_limit_column, fact_limit_sort = period_column, period_sort_name
        elif fact_limit_by == "axis_level_2":
            fact_limit_column, fact_limit_sort = column_sort_column, column_sort_name
        else:
            fact_limit_column, fact_limit_sort = index_sort_column, index_sort_name
        long_df = limit_long_df_by_column(
            long_df.sort_values(fact_limit_sort, kind="stable"), fact_limit_column, fact_limit
        )

    long_df = long_df.sort_values(by=[index_sort_name, column_sort_name, period_sort_name], ascending=True)

    # разбиваем датафрейм
    if group_column_2_sub:
        index_list = [index_sort_name, group_column_2_sub, group_column_2]
        drop_index_list = [index_sort_name, group_column_2_sub]
    else:
        index_list = [index_sort_name, group_column_2]
        drop_index_list = [index_sort_name]

    if group_column_1_sub:
        column_list = [column_sort_name, group_column_1_sub, group_column_1, period_sort_name, period_column]
        drop_column_list = [column_sort_name, group_column_1_sub, period_sort_name]
    else:
        column_list = [column_sort_name, group_column_1, period_sort_name, period_column]
        drop_column_list = [column_sort_name, period_sort_name]

    # пересобираем датафрейм
    long_df = long_df.pivot(
        index = index_list,
        columns = column_list,
        values = "value"
    )

    # убираем лишние уровни
    long_df = long_df.droplevel(drop_index_list, axis='index')
    long_df = long_df.droplevel(drop_column_list, axis='columns')

    return long_df

