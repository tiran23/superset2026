from __future__ import annotations

from typing import TYPE_CHECKING

from superset.korus_plugin.excel.excel_typing import FormData, VizParams
from superset.korus_plugin.excel.helpers import (
    copy_sorting_from_selector_to_label, 
    extract_fulldesc_format_options,
)

if TYPE_CHECKING:
    from pandas import DataFrame


def _process_viz_params_echarts_timeseries_bar(form_data: FormData) -> VizParams:
    # обработка параметра group_by
    group_by = form_data.get("groupby")
    # приводим к единому типу. 
    # параметр может быть строкой, словарем или списком строк или словарей
    if isinstance(group_by, (str, dict)):
        group_by = [ group_by ]
    
    group_by_labels = [
        v["label"] if isinstance(v, dict) else v for v in group_by
    ]

    # обработка параметра x_axis
    x_axis = form_data["x_axis"]
    # приводим к единому типу. 
    # параметр может быть строкой, словарем или списком строк или словарей
    if isinstance(x_axis, (str, dict)):
        x_axis = [ x_axis ]
    
    x_axis_labels = [
        v["label"] if isinstance(v, dict) else v for v in x_axis
    ]

    # добавляем сортировку по названию колонки аналогичную селекторам
    columns_to_copy = group_by + x_axis
    copy_sorting_from_selector_to_label(form_data, columns_to_copy)
    excelDataframeSorting = form_data.get("excelDataframeSorting", {})

    # обработка флага transposeBarChart
    # если True - меняем местами группировку по колонкам и строкам
    group_by_columns = group_by_labels
    group_by_rows = x_axis_labels

    if form_data.get("transposeBarChart", False):
        group_by_rows, group_by_columns = group_by_columns, group_by_rows

    # форматирование fulldesc колонки
    format_type, format_level = extract_fulldesc_format_options(form_data)

    return {
        "groupbyRows" : group_by_rows,
        "groupbyColumns" : group_by_columns,
        "excelDataframeSorting" : excelDataframeSorting,
        "fulldescFormatType" : format_type,
        "fulldescFormatLevel" : format_level,
    }


def _process_viz_type_echarts_timeseries_bar(df: DataFrame, viz_params: VizParams) -> DataFrame:
    # забираем параметры для данного типа визуализации
    group_by_rows = viz_params["groupbyRows"]
    group_by_columns = viz_params["groupbyColumns"]
    dataframe_sorting = viz_params["excelDataframeSorting"]
    # подготовим данные, для корректного мелта
    all_columns = set(group_by_rows) | set(group_by_columns)
    all_existing_columns = [col for col in df.columns if col in all_columns]
    leftover_columns = [col for col in df.columns if col not in all_columns]
    leftover_column_names = [col for col in all_columns if col not in df.columns]

    print(f"are we even here? echarts")

    # превратим наши данные в длинную таблицу
    df = df.melt(
        id_vars = all_existing_columns, 
        value_vars = df[leftover_columns], 
        var_name = leftover_column_names, 
        value_name = "value"
    )

   # сформируем колонки по которым производится сортировка
    rows_sorting, columns_sorting, general_sorting  = [], [], []

    cols_to_sort = [col for col in df.columns if col in dataframe_sorting]
    for col in cols_to_sort:
        sort_col_name = f"{col}_sorting"

        df[sort_col_name] = df[col].map(dataframe_sorting[col])

        if col in group_by_columns:
            columns_sorting.append(sort_col_name)
        elif col in group_by_rows:
            rows_sorting.append(sort_col_name)
        else:
            general_sorting.append(sort_col_name)

    all_sort_cols = rows_sorting + columns_sorting + general_sorting
    df[all_sort_cols] = df[all_sort_cols].fillna(9999999)

    # пересобираем датафрейм
    index_columns = rows_sorting + group_by_rows
    column_columns = columns_sorting + group_by_columns

    df = df.pivot(
        index = index_columns,
        columns = column_columns,
        values = "value"
    )

    print(f"df is {df}")

    # сортировка для корректной последовательности заголовков и строк
    df = df.sort_index(level=rows_sorting, axis='index')
    df = df.sort_index(level=columns_sorting, axis='columns')

    # убираем лишние уровни
    df = df.droplevel(rows_sorting, axis='index')
    df = df.droplevel(columns_sorting, axis='columns')

    return df

