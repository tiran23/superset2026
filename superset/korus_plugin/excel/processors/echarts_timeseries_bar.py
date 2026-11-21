from __future__ import annotations

from pandas import Series, MultiIndex, Index, concat
from typing import TYPE_CHECKING

from superset.korus_plugin.excel.excel_typing import FormData, VizParams
from superset.korus_plugin.excel.export_context import ExportContext
from superset.korus_plugin.excel.helpers import (
    copy_sorting_from_selector_to_label,
    extract_fulldesc_format_options,
    metric_aggregate,
    metric_label,
)
from superset.korus_plugin.excel.processors.fact_limits import (
    FACT_LIMIT_BY_DEFAULT,
    extract_fact_limit,
    extract_fact_limit_by,
    limit_df_level_values,
    limit_df_rows,
)

if TYPE_CHECKING:
    from pandas import DataFrame


def _process_viz_params_echarts_timeseries_bar(form_data: FormData, context: ExportContext) -> VizParams:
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
    copy_sorting_from_selector_to_label(context.sorting, columns_to_copy)
    excelDataframeSorting = context.sorting

    # обработка фактов
    metrics = form_data.get("metrics", [])
    metric_labels = []
    metric_agg = {}
    for i, v in enumerate(metrics):
        metric_labels.append(metric_label(v))
        metric_agg[metric_label(v)] = metric_aggregate(v)

    fact_sort_enabled = bool(
        form_data.get("use_sort_by_fact") and form_data.get("sort_by_fact")
    )

    # обработка флага transposeBarChart
    # если True - меняем местами группировку по колонкам и строкам
    transpose_chart = form_data.get("transposeBarChart", False)

    group_by_columns = group_by_labels
    group_by_rows = x_axis_labels

    if transpose_chart:
        group_by_rows, group_by_columns = group_by_columns, group_by_rows

    # форматирование fulldesc колонки
    format_type, format_level = extract_fulldesc_format_options(form_data)

    fact_limit = extract_fact_limit(form_data)
    fact_limit_by = extract_fact_limit_by(form_data, default="")

    # как applyFactSortLimitAndMirror на фронте
    fact_sort_reverse = bool(
        fact_sort_enabled
        and fact_limit
        and (not fact_limit_by or fact_limit_by == FACT_LIMIT_BY_DEFAULT)
        and form_data.get("x_axis_sort_asc", True)
    )

    return {
        "groupbyRows" : group_by_rows,
        "groupbyColumns" : group_by_columns,
        "metricList" : metric_labels,
        "transposeBarChart" : transpose_chart,
        "metricAggregateFunctions" : metric_agg,
        "excelDataframeSorting" : excelDataframeSorting,
        "factSortEnabled" : fact_sort_enabled,
        "xAxisLabels" : x_axis_labels,
        "fulldescFormatType" : format_type,
        "fulldescFormatLevel" : format_level,
        "factLimit" : fact_limit,
        "factLimitBy" : fact_limit_by or FACT_LIMIT_BY_DEFAULT,
        "factSortReverse" : fact_sort_reverse,
        "xAxisOrder" : None if form_data.get("useFacts") else _x_axis_order(
            form_data, x_axis_labels, group_by_labels
        ),
        "isHorizontal" : form_data.get("orientation") == "horizontal",
        "axisSelectorsSortDesc" : (
            not fact_sort_enabled
            and form_data.get("x_axis_sort") == "selectors_sort"
            and not form_data.get("x_axis_sort_asc", True)
        ),
    }


def _x_axis_order(form_data: FormData, x_axis_labels: list[str], group_by_labels: list[str]) -> dict:
    # как sortDataByCustomRule на фронте: без карт селекторов ось идёт в порядке данных запроса
    x_axis_sort = form_data.get("x_axis_sort")
    ascending = form_data.get("x_axis_sort_asc", True)
    if x_axis_sort == "selectors_sort":
        return {"by": "data", "ascending": ascending}
    if x_axis_sort and x_axis_sort in x_axis_labels:
        return {"by": "xAxis", "ascending": ascending}
    # с группировкой строки фронта широкие, колонки метрики в них нет - порядок не меняется
    if x_axis_sort and not group_by_labels:
        return {"by": "metric", "metric": x_axis_sort, "ascending": ascending}
    return {"by": "data", "ascending": True}


def _x_axis_positions(df: DataFrame, x_axis_labels: list[str], order: dict) -> Series:
    keys = df[x_axis_labels].drop_duplicates()
    if order["by"] == "metric" and order["metric"] in df.columns:
        keys = df.groupby(x_axis_labels, sort=False, dropna=False, as_index=False)[order["metric"]].sum()
        keys = keys.sort_values(order["metric"], ascending=order["ascending"], kind="stable")
    elif order["by"] == "xAxis":
        keys = keys.sort_values(
            x_axis_labels, ascending=order["ascending"], kind="stable",
            key=lambda col: col.astype(str).str.lower() if col.dtype == object else col,
        )
    elif not order["ascending"]:
        keys = keys.iloc[::-1]
    positions = keys[x_axis_labels].assign(__pos=range(len(keys)))
    merged = df[x_axis_labels].merge(positions, on=x_axis_labels, how="left")
    return Series(merged["__pos"].to_numpy(), index=df.index)


def _process_viz_type_echarts_timeseries_bar(df: DataFrame, viz_params: VizParams) -> DataFrame:
    # забираем параметры для данного типа визуализации
    group_by_rows = viz_params["groupbyRows"]
    group_by_columns = viz_params["groupbyColumns"]
    metrics_labels = viz_params["metricList"]
    metrics_aggregate = viz_params["metricAggregateFunctions"]
    transpose_chart = viz_params["transposeBarChart"]
    dataframe_sorting = viz_params["excelDataframeSorting"]

    all_group_by_columns = set(group_by_rows) | set(group_by_columns)
    all_existing_group_by_columns = [col for col in df.columns if col in all_group_by_columns]
    all_columns = set(group_by_rows) | set(group_by_columns) | set (metrics_labels)

    # колонка группировки которая есть в списке, но нет в датафрейме.
    # в этих колонках находятся значения метрик
    leftover_columns = [col for col in all_group_by_columns if col not in df.columns]

    # посмотрим есть ли у нас колонки в фрейме которых нет в списке колонок (колонки/строки/метрики)
    missing_columns = [col for col in all_columns if col not in df.columns]
    if missing_columns:
        # колонки которых нет в списке сгруппированных колонок, но они есть в датафрейме
        # - скорее всего наши колонки в которых хранится метрика
        value_columns = [col for col in df.columns if col not in all_columns]
        if value_columns and leftover_columns:
            target_dim = leftover_columns[0]

            # имя value-колонки: "<метрика>, <группа>". Резать по запятой нельзя -
            # лейблы метрик сами содержат запятые, поэтому матчим по лейблам, длинные первыми
            unique_metrics = list(dict.fromkeys(metrics_labels))
            metrics_longest_first = sorted(unique_metrics, key=len, reverse=True)

            def split_value_column(column: str) -> tuple[str, str] | None:
                for metric in metrics_longest_first:
                    if column == metric:
                        return metric, ""
                    if column.startswith(f"{metric}, "):
                        return metric, column[len(metric) + 2:]
                # при единственной метрике её имя в колонки не дописывается
                if len(unique_metrics) == 1:
                    return unique_metrics[0], column
                return None

            long_frames = []
            for column in value_columns:
                parsed = split_value_column(column)
                if parsed is None:
                    continue
                metric, dim_value = parsed
                frame = df[all_existing_group_by_columns].copy()
                frame[target_dim] = dim_value
                frame[metric] = df[column]
                long_frames.append(frame)

            if long_frames:
                df = concat(long_frames, ignore_index=True)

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

    x_axis_labels = viz_params.get("xAxisLabels", [])
    if (
        viz_params.get("factSortEnabled")
        and x_axis_labels
        and all(column in df.columns for column in x_axis_labels)
    ):
        fact_sort_target = None
        if set(x_axis_labels).issubset(group_by_rows):
            fact_sort_target = rows_sorting
        elif set(x_axis_labels).issubset(group_by_columns):
            fact_sort_target = columns_sorting

        if fact_sort_target is not None:
            fact_sort_col = "__fact_sort_order"
            df[fact_sort_col] = df.groupby(
                x_axis_labels, sort=False, dropna=False
            ).ngroup()
            fact_sort_target.insert(0, fact_sort_col)

    x_axis_order = viz_params.get("xAxisOrder")
    if (
        x_axis_order
        and not viz_params.get("factSortEnabled")
        and x_axis_labels
        and all(column in df.columns for column in x_axis_labels)
        and not any(column in dataframe_sorting for column in x_axis_labels)
    ):
        x_axis_target = rows_sorting if set(x_axis_labels).issubset(group_by_rows) else columns_sorting
        df["__x_axis_order"] = _x_axis_positions(df, x_axis_labels, x_axis_order)
        x_axis_target.insert(0, "__x_axis_order")

    all_sort_cols = rows_sorting + columns_sorting + general_sorting
    df[all_sort_cols] = df[all_sort_cols].fillna(9999999)

    # пересобираем датафрейм; при нескольких группировках восстановлена только
    # первая колонка (значения остальных склеены в ней), отсутствующие не передаём
    index_columns = [
        col for col in rows_sorting + group_by_rows if col in df.columns
    ]
    column_columns = [
        col for col in columns_sorting + group_by_columns if col in df.columns
    ]

    # пересобираем датафрейм
    df = df.pivot_table(
        index = index_columns,
        columns = column_columns,
        values=metrics_labels,
        aggfunc=metrics_aggregate,
        fill_value=0
    )

    # сортировка для корректной последовательности заголовков и строк
    df = df.sort_index(level=rows_sorting, axis='index')
    df = df.sort_index(level=columns_sorting, axis='columns')

    # убираем лишние уровни
    if isinstance(df.index, MultiIndex):
        index_levels = [lvl for lvl in all_sort_cols if lvl in df.index.names]
        df = df.droplevel(index_levels, axis='index')

    if isinstance(df.columns, MultiIndex):
        column_levels = [lvl for lvl in all_sort_cols if lvl in df.columns.names]
        df = df.droplevel(column_levels, axis='columns')

    # удаление оставшихся колонок
    df = df.drop(index=all_sort_cols,columns=all_sort_cols, errors="ignore")

    # переименуем колонку метрик, если у неё нет названия и уровня выше
    if transpose_chart and not group_by_rows:
        df.index.name = "Показатель"

    # ограничение количества отображаемых элементов (Fact limits)
    fact_limit = viz_params["factLimit"]
    if fact_limit:
        if viz_params["factLimitBy"] == "dimensions":
            df = limit_df_level_values(
                df, fact_limit, axis="columns", levels=group_by_columns,
            )
        else:
            df = limit_df_rows(df, fact_limit)

    if viz_params.get("factSortReverse"):
        df = _mirror_x_axis(df, transpose_chart)

    # горизонтальный бар ECharts рисует категории снизу вверх - зеркалим ось X
    # (после факт-лимита), чтобы порядок в файле совпал с видимым на графике
    if viz_params.get("isHorizontal") and not viz_params.get("axisSelectorsSortDesc"):
        df = _mirror_x_axis(df, transpose_chart)

    return df


def _mirror_x_axis(df: DataFrame, transpose_chart: bool) -> DataFrame:
    if not transpose_chart:
        return df.iloc[::-1]

    # одна метрика - pivot_table схлопывает её уровень
    if not isinstance(df.columns, MultiIndex):
        return df.iloc[:, ::-1]

    # колонки зеркалим внутри блока каждой метрики
    top_level = list(df.columns.get_level_values(0))
    order: list[int] = []
    for metric in dict.fromkeys(top_level):
        positions = [i for i, name in enumerate(top_level) if name == metric]
        order.extend(positions[::-1])
    return df.iloc[:, order]

