from __future__ import annotations

from pandas import concat as pandas_concat
from typing import TYPE_CHECKING

from superset.korus_plugin.excel.excel_typing import FormData, VizParams
from superset.korus_plugin.excel.export_context import ExportContext
from superset.korus_plugin.excel.helpers import (
    extract_custom_table_sorting,
    extract_fulldesc_format_options,
    metric_label,
    sort_rows_like_react_table,
)
from superset.korus_plugin.excel.processors.fact_limits import (
    extract_fact_limit,
    limit_df_rows,
)

if TYPE_CHECKING:
    from pandas import DataFrame


def _process_viz_params_table(form_data: FormData, context: ExportContext) -> VizParams:
    # обработка списка словарей фактов
    metrics_keys = ["metrics", "metrics_b"]
    metrics = []
    for k, v in form_data.items():
        if k in metrics_keys:
            metrics.extend(v)
    
    metrics_sort = [ metric_label(v) for v in metrics ]

    # обработка списка строк или словарей
    groupby = form_data.get("groupby",[])
    groupby_sort = [ 
        v["label"] if isinstance(v, dict) else v
        for v in groupby
    ]

    # обработка параметров колонок
    column_index_config = form_data.get("column_index_config", [])
    cols_to_drop_0_based = [ int(a["columnIndex"]) for a in column_index_config if bool(a.get("hideColumn", False)) ]

    # дополнительная сортировка как в графике:
        # закрепление заголовка
    pin_first_row = form_data.get("pin_first_row", False)
        # сортировка по клику на заголовок
    prio_options  = extract_custom_table_sorting(form_data)
    if prio_options:
        prio_sort_enabled = True
        prio_sort_options = prio_options
    else:
        prio_sort_enabled = False
        prio_sort_options = []

    # форматирование fulldesc колонки
    format_type, format_level = extract_fulldesc_format_options(form_data)

    # доп. характеристики продукта вставляем после fulldesc — чтобы порядок совпадал с UI
    groupby_with_levels = list(groupby_sort)
    additional_levels = []
    if form_data.get("show_product_attribute_columns"):
        # плавающие характеристики приходят отдельным списком, но ведут себя так же
        additional_levels = [
            lvl
            for lvl in (form_data.get("additional_product_levels") or [])
            + (form_data.get("additional_soft_chars") or [])
            if lvl
        ]
        if additional_levels:
            fulldesc_idx = next(
                (i for i, c in enumerate(groupby_with_levels)
                 if str(c).lower().startswith("fulldesc")),
                None,
            )
            if fulldesc_idx is not None:
                groupby_with_levels = (
                    groupby_with_levels[: fulldesc_idx + 1]
                    + additional_levels
                    + groupby_with_levels[fulldesc_idx + 1 :]
                )
            else:
                groupby_with_levels = groupby_with_levels + additional_levels

    #последовательность колонок таблицы = сначала groupby, потом metrics
    result = {
        "columnList" : groupby_with_levels + metrics_sort,
        "colsToDrop" : cols_to_drop_0_based,
        "excelDataframeSorting" : context.sorting,
        "fulldescFormatType" : format_type,
        "fulldescFormatLevel" : format_level,
        "prioSortEnabled" : prio_sort_enabled,
        "prioSortOptions" : prio_sort_options,
        "pinFirstRow" : pin_first_row,
        "factLimit" : extract_fact_limit(form_data),
        "orderDesc" : form_data.get("order_desc", False),
        "additionalProductLevels" : additional_levels,
    }
    return result


def _process_viz_type_table(df: DataFrame, viz_params: VizParams) -> DataFrame:
    # забираем параметры для данного типа визуализации
    cols_to_drop = viz_params["colsToDrop"]
    column_list = viz_params["columnList"]
    prio_sort = viz_params["prioSortEnabled"]
    pin_first_row = viz_params["pinFirstRow"]

    # убираем колонки которые скрыли в визуализации
    cols_to_drop_cleaned = [col for col in cols_to_drop if 0 <= col < len(df.columns)]
    df = df.drop(df.columns[cols_to_drop_cleaned], axis='columns')

    # устанавливаем корректную последовательность колонок
    export_col_list = [ col for col in column_list if col in df.columns ]
    skipped_col_list = [col for col in df.columns if col not in export_col_list]
    df = df[export_col_list + skipped_col_list]

    # порядок строк как в UI: при order_desc таблица разворачивает данные запроса
    if viz_params.get("orderDesc"):
        df = df.iloc[::-1]

    # Fact limits до сортировки: сортируются только топ-N строк
    df = limit_df_rows(df, viz_params["factLimit"])

    # обрабатываем сортировку по столбикам при наличии
    if prio_sort:
        prio_sort_options = viz_params["prioSortOptions"]

        # Собираем данные только для валидных индексов колонок
        valid_sorts = [
            (df.columns[opt["prioSortByColumn"]], opt["prioSortByAsc"])
            for opt in prio_sort_options
            if 0 <= opt["prioSortByColumn"] < len(df.columns)
        ]

        if valid_sorts:
            # Распаковываем список кортежей в два отдельных списка: [названия колонок] и [флаг ascending]
            prio_sort_by, prio_sort_ascending = map(list, zip(*valid_sorts))
            # сортируем при наличии опции pin_first_row первая строка считается закрепленной
            # и должна идти первой, независимо от сортировки
            if pin_first_row:
                # используем slicing чтобы не было ошибок при отсутствии элементов
                pinned_row = df.iloc[:1]
                other_rows = sort_rows_like_react_table(
                    df.iloc[1:], prio_sort_by, prio_sort_ascending
                )
                df = pandas_concat([pinned_row, other_rows])
            else:
                df = sort_rows_like_react_table(df, prio_sort_by, prio_sort_ascending)

    return df

