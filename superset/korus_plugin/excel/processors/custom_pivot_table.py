from __future__ import annotations

from numpy import isclose as numpy_isclose
from pandas import MultiIndex, concat as pandas_concat
from typing import TYPE_CHECKING

from superset.constants import (
    MKT_NAME_COLUMN,
    PERIOD_COLUMN_NAME,
)
from superset.korus_plugin.excel.excel_typing import FormData, VizParams
from superset.korus_plugin.excel.export_context import ExportContext
from superset.korus_plugin.excel.processors.pre_processing import pre_process_data_df as korus_excel_export_pre_process_data_df
from superset.korus_plugin.excel.helpers import (
    copy_sorting_from_selector_to_label, 
    check_for_selectors_in_string,
    extract_custom_table_show_items,
    extract_custom_table_sorting,
    extract_fulldesc_format_options,
    metric_aggregate,
    metric_label,
)
from superset.korus_plugin.excel.processors.fact_limits import (
    extract_fact_limit,
    limit_df_rows_by_keys,
    total_values,
)
from superset.korus_plugin.excel.enums import ExcelExportVizTypes
from superset.korus_plugin.excel.exceptions import ExportDataError

if TYPE_CHECKING:
    from pandas import DataFrame


def _process_viz_params_custom_pivot_table(form_data: FormData, context: ExportContext) -> VizParams:
    # обработка параметров колонок
    column_index_config = form_data.get("column_index_config", [])
    cols_to_drop_0_based = [ int(a["columnIndex"]) for a in column_index_config if bool(a.get("hideColumn", False)) ]

    group_by_rows = form_data["groupbyRows"]
    group_by_rows_labels = [
        v["label"] if isinstance(v, dict) else v
        for v in group_by_rows
    ]
    # ключи строк для Fact limits: как в UI - без доп. характеристик и transposePivot
    fact_limit_row_keys = list(group_by_rows_labels)

    additional_levels = []
    if form_data.get("show_product_attribute_columns"):
        # плавающие характеристики приходят отдельным списком, но ведут себя так же
        raw_levels = []
        for source in ("additional_product_levels", "additional_soft_chars"):
            value = form_data.get(source)
            if isinstance(value, list):
                raw_levels.extend(value)
        additional_levels = [lvl for lvl in raw_levels if lvl]
        group_by_rows_labels.extend(additional_levels)

    group_by_columns = form_data["groupbyColumns"]
    group_by_columns_labels = [
        v["label"] if isinstance(v, dict) else v
        for v in group_by_columns
    ]

    # обработка флага transposePivot, меняем местами группировку по колонкам и строкам
    transpose_chart = form_data.get("transposePivot", False)
    if transpose_chart:
        group_by_rows_labels, group_by_columns_labels = group_by_columns_labels, group_by_rows_labels

    # обработка фактов
    combine_metric = form_data.get("combineMetric", True)
    metrics = form_data.get("metrics", [])
    metric_labels = []
    metric_sort = {}
    metric_agg = {}
    for i, v in enumerate(metrics):
        metric_labels.append(metric_label(v))
        metric_sort[metric_label(v)] = i
        metric_agg[metric_label(v)] = metric_aggregate(v)

    # добавляем сортировку по label аналогичную сортировке по sqlExpression
    columns_to_copy = group_by_columns + group_by_rows
    copy_sorting_from_selector_to_label(context.sorting, columns_to_copy)
    excelDataframeSorting = context.sorting
    # копируем и сортировку по метрикам
    excelDataframeSorting["metrics"] = metric_sort

    # найдем колонку в которой находится селектор рынков
    mkt_column_name = MKT_NAME_COLUMN.lower()
    for v in group_by_columns + group_by_rows:
        if isinstance(v, dict):
            sql_expression = check_for_selectors_in_string(v["sqlExpression"])
            if sql_expression.lower() == mkt_column_name:
                market_column_name = v["label"]
        elif isinstance(v, str):
            if v.lower() == mkt_column_name:
                market_column_name = v

    # найдем колонки с периодом
    period_column_names = []
    period_db_column = PERIOD_COLUMN_NAME.lower()
    for v in group_by_columns + group_by_rows:
        if isinstance(v, dict):
            sql_expression = check_for_selectors_in_string(v["sqlExpression"])
            if sql_expression.lower() == period_db_column:
                period_column_names.append(v["label"])
        elif isinstance(v, str):
            if v.lower() == period_db_column:
                period_column_names.append(v)

    # забираем флаги showNewItems и showHiddenItems
    result_tuple = extract_custom_table_show_items(form_data)
    if result_tuple:
        show_new_items, show_hidden_items = result_tuple
    else:
        show_new_items, show_hidden_items = False, False

    # форматирование fulldesc колонки
    format_type, format_level = extract_fulldesc_format_options(form_data)

    # дополнительная сортировка как в графике:
        # закрепление заголовка
    pin_first_row = form_data.get("pinFirstRow", False)
        # сортировка по клику на заголовок
    prio_options  = extract_custom_table_sorting(form_data)
    if prio_options:
        prio_sort_enabled = True
        prio_sort_options = prio_options
    else:
        prio_sort_enabled = False
        prio_sort_options = []

    use_two_queries = form_data.get("useTwoQueries", False)
    use_two_metrics = form_data.get("useTwoMetrics", False)
    second_query = context.extra_data

    result = {
        "colsToDrop" : cols_to_drop_0_based,
        "combineMetric" : combine_metric,
        "metricList" : metric_labels,
        "metricAggregateFunctions" : metric_agg,
        "groupbyRows" : group_by_rows_labels,
        "groupbyColumns" : group_by_columns_labels,
        "transposePivot": transpose_chart,
        "marketColumnName" : market_column_name,
        "periodColumnNames" : period_column_names,
        "excelDataframeSorting" : excelDataframeSorting,
        "fulldescFormatType" : format_type,
        "fulldescFormatLevel" : format_level,
        "prioSortEnabled" : prio_sort_enabled,
        "prioSortOptions" : prio_sort_options,
        "pinFirstRow" : pin_first_row,
        "showHiddenItems" : show_hidden_items,
        "showNewItems" : show_new_items,
        "useTwoQueries" : use_two_queries,
        "useTwoMetrics" : use_two_metrics,
        "secondQuery" : second_query,
        "additionalProductLevels" : additional_levels,
        "factLimit" : extract_fact_limit(form_data),
        "factLimitRowKeys" : fact_limit_row_keys,
        "factLimitTotals" : total_values(context.export_info),
    }

    return result


def _process_viz_type_custom_pivot_table(df: DataFrame, viz_params: VizParams) -> DataFrame:
    # забираем параметры для данного типа визуализации
    cols_to_drop = viz_params["colsToDrop"]
    combine_metric = viz_params["combineMetric"]
    show_new_items = viz_params["showNewItems"]
    show_hidden_items = viz_params["showHiddenItems"]
    prio_sort = viz_params["prioSortEnabled"]
    pin_first_row = viz_params["pinFirstRow"]
    use_two_queries = viz_params["useTwoQueries"]
    metrics_labels = viz_params["metricList"]
    metrics_aggregate = viz_params["metricAggregateFunctions"]
    group_by_rows = viz_params["groupbyRows"]
    group_by_columns = viz_params["groupbyColumns"]
    transpose_chart = viz_params["transposePivot"]
    market_column_name = viz_params["marketColumnName"]
    dataframeSorting = viz_params["excelDataframeSorting"]
    metrics_name = "metrics"
    metrics_sorting_name = f"{metrics_name}_sorting"
    metrics_sorting = dataframeSorting[metrics_name]

    # порядок периодов наследуем из данных (как на визуализации), а не из
    # справочника; фиксируем до "Новинок"/"Скрытых" - они пересобирают df
    for period_column in viz_params["periodColumnNames"]:
        if period_column in df.columns:
            period_order = {
                value: i
                for i, value in enumerate(df[period_column].drop_duplicates())
            }
            if period_order:
                dataframeSorting[period_column] = period_order

    # обработаем флаг show_hidden_items и show_new_items
    # Получаем значение рынок_100 (идет первым в сортировке)
    market_100 =  { "key" : k for k, v in dataframeSorting[market_column_name].items() if v == 0 }
    market_100_value = market_100.get("key", "Нет значения")
    # Получаем значение метрики по которой будем фильтровать (идет первой в сортировке)
    metric = { "key" : k for k, v in metrics_sorting.items() if v == 0 }
    metric_value = metric.get("key", "Нет значения")
    # в режиме двух метрик нули ищутся по второй
    zero_metric_value = (
        metrics_labels[1]
        if viz_params["useTwoMetrics"] and len(metrics_labels) > 1
        else metric_value
    )
    # график сравнивает продукты по первому измерению строк
    product_column_name = group_by_rows[0] if group_by_rows else market_column_name
    # обработаем флаг show_new_items
    if use_two_queries and show_new_items and not df.empty:
        # без второго ответа (полный рынок) фильтрацию посчитать нельзя;
        # молча выгружать всё - хуже явной ошибки
        if viz_params["secondQuery"].empty:
            raise ExportDataError(
                "Фильтр 'Новинки' не может быть применён: "
                "отсутствуют данные второго запроса"
            )
        # у пивота preprocess_before=True: к этому моменту основные данные уже
        # прошли чистку строк, поэтому вспомогательные прогоняем безусловно
        full_df = korus_excel_export_pre_process_data_df(
            viz_params["secondQuery"], ExcelExportVizTypes.CUSTOM_PIVOT_TABLE, viz_params
        )

        full_columns = group_by_rows + group_by_columns
        # 1. Находим продукты, которые соответствуют условию (рынок 100 и значение > 0)
        target_products_mask = (df[market_column_name] == market_100_value) & (df[metric_value] > 0)
        target_products_mask_full = (full_df[market_column_name] == market_100_value) & (full_df[metric_value] > 0)
        # Получаем уникальные комбинации ключей
        valid_keys = df.loc[target_products_mask, full_columns].drop_duplicates()
        valid_keys_full = full_df.loc[target_products_mask_full, full_columns].drop_duplicates()
        # 2. Фильтруем оба датафрейма через merge
        # merge оставит в df и full_df только те строки, чьи ключи есть в valid_keys
        filtered_df = df.merge(valid_keys, on=full_columns)
        filtered_full_df = full_df.merge(valid_keys_full, on=full_columns)
        # 3. Объединяем для сравнения
        comparison_columns = group_by_rows + [metric_value]
        comparison_df = filtered_full_df[comparison_columns].merge(filtered_df[comparison_columns], on=group_by_rows, suffixes=("_part", "_full"))
        # 4. Векторное сравнение метрик с помощью numpy для ускорения
        vals_full = comparison_df[f"{metric_value}_full"].values
        vals_part = comparison_df[f"{metric_value}_part"].values
        vals_match = numpy_isclose(vals_full, vals_part, rtol=1e-05, atol=1e-08, equal_nan=True)
        # 5. Получаем финальные ключи, где разница 0
        result_keys = comparison_df.loc[vals_match, group_by_rows].drop_duplicates()
        # 6. Итоговая фильтрация исходного df
        df = df.merge(result_keys, on=group_by_rows)

    # обработаем флаг show_hidden_items
    # фильтруем пришедшие строки как график (PivotTableChart.tsx, unpivotedData),
    # а не достраиваем полную сетку: нули подставляет фронт опцией "add null data"
    if show_hidden_items and not df.empty:
        zero_metric_values = df[zero_metric_value].fillna(0)
        on_market_100 = df[market_column_name] == market_100_value
        # продукты, у которых хотя бы на одном обычном рынке метрика нулевая
        hidden_products = (
            df.loc[~on_market_100 & (zero_metric_values == 0), [product_column_name]]
                .drop_duplicates()
        )
        df = df.merge(hidden_products, on=product_column_name)
        zero_metric_values = df[zero_metric_value].fillna(0)
        on_market_100 = df[market_column_name] == market_100_value
        df = df[
            (on_market_100 & (df[metric_value].fillna(0) != 0))
            | (~on_market_100 & (zero_metric_values == 0))
        ].copy()

    # Fact limits до сортировки: топ-N по исходному порядку данных, 100% строки всегда
    df = limit_df_rows_by_keys(
        df, viz_params["factLimitRowKeys"], viz_params["factLimit"], viz_params["factLimitTotals"]
    )

    # сформируем колонки по которым производится сортировка
    rows_sorting, columns_sorting, general_sorting  = [], [], []

    cols_to_sort = [col for col in df.columns if col in dataframeSorting]
    for col in cols_to_sort:
        sort_col_name = f"{col}_sorting"

        df[sort_col_name] = df[col].map(dataframeSorting[col])

        if col in group_by_columns:
            columns_sorting.append(sort_col_name)
        elif col in group_by_rows:
            rows_sorting.append(sort_col_name)
        else:
            general_sorting.append(sort_col_name)

    all_sort_cols = rows_sorting + columns_sorting + general_sorting
    df[all_sort_cols] = df[all_sort_cols].fillna(9999999)

    index_columns = rows_sorting + group_by_rows
    column_columns = columns_sorting + group_by_columns

    # пересобираем датафрейм
    df = df.pivot_table(
        index = index_columns,
        columns = column_columns,
        values=metrics_labels,
        aggfunc=metrics_aggregate,
        fill_value=0
    )

    if not isinstance(df.columns, MultiIndex):
        df.columns = MultiIndex.from_arrays([df.columns])

    # присвоим имя объединенному столбцу фактов и создадим столбец сортировки для него
    df.columns = df.columns.set_names(metrics_name, level=0)

    # получаем позицию столбца фактов.
    metrics_level_index = df.columns.names.index(metrics_name)
    # получаем значения для столбца сортировки
    sorting_values = df.columns.get_level_values(metrics_name).map(metrics_sorting).fillna(9999999) 
    # создаём новый колоночный мультииндекс из текущего
    current_index = df.columns.to_frame()
    current_index.insert(metrics_level_index, metrics_sorting_name, sorting_values)
    new_index = MultiIndex.from_frame(current_index)
    # заменим индекс в датафрейме
    df.columns = new_index
    
    # флаг combineMetric если True, то факты идут последним уровнем, если False, то факты идут первым уровнем
    if combine_metric:
        df.columns = df.columns.reorder_levels(order=column_columns + [metrics_sorting_name, metrics_name])
    else:
        df.columns = df.columns.reorder_levels(order=[metrics_sorting_name, metrics_name] + column_columns)

    # сортировка для корректной последовательности заголовков и строк
    df = df.sort_index(level=rows_sorting, axis='index')
    df = df.sort_index(level=columns_sorting + [metrics_sorting_name], axis='columns')

    # убираем лишние уровни
    df = df.droplevel(rows_sorting, axis='index')
    df = df.droplevel(columns_sorting + [metrics_sorting_name], axis='columns')

    # сортировка по конкретному заголовку
    if prio_sort:
        prio_sort_options = viz_params["prioSortOptions"]
        # Собираем данные только для валидных названий колонок
        valid_sorts = [
            (opt["prioSortByColumn"], opt["prioSortByAsc"])
            for opt in prio_sort_options
            if opt["prioSortByColumn"] in df.columns
        ]

        if valid_sorts:
            # Распаковываем список кортежей в два отдельных списка: [названия колонок] и [флаг ascending]
            prio_sort_by, prio_sort_ascending = map(list, zip(*valid_sorts))
            # сортируем при наличии опции pin_first_row первая строка считается закрепленной 
            # и должна идти первой, независимо от сортировки
            # kind=stable: ничьи сохраняют исходный порядок, как в UI
            if pin_first_row and not (show_hidden_items or show_new_items):
                # используем slicing чтобы не было ошибок при отсутствии элементов
                pinned_row = df.iloc[:1]
                other_rows = df.iloc[1:]
                other_rows = other_rows.sort_values(by=prio_sort_by, ascending=prio_sort_ascending, kind='stable')
                df = pandas_concat([pinned_row, other_rows])
            else:
                df = df.sort_values(by=prio_sort_by, ascending=prio_sort_ascending, kind='stable')

    # убираем колонки которые скрыли в визуализации
    cols_to_drop_cleaned = [col for col in cols_to_drop if 0 <= col < len(df.columns)]
    df = df.drop(df.columns[cols_to_drop_cleaned], axis='columns')

    return df
