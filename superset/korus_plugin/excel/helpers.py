from __future__ import annotations

from superset.constants import (
    EXCEL_EXPORT_DEFAULT_REMOVE,
    EXCEL_EXPORT_DEFAULT_REPLACE,
    EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE,
    EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL,
    EXCEL_EXPORT_DEFAULT_REPLACE_WITH,
    EXCEL_EXPORT_FRONTAGG_TO_BACKAGG,
    EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF,
    EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF,
    SelectorKeys,
)
from superset.korus_plugin.excel.excel_typing import FormData
from superset.korus_plugin.excel.export_context import DataframeSorting
from superset.korus_plugin.excel.enums import ExcelExportVizTypes
from re import sub as re_sub
from typing import Any, TYPE_CHECKING

if TYPE_CHECKING:
    from pandas import DataFrame


def build_map(data : list[dict[str, str]], data_key: str) -> dict[str, int]:
    return {item[data_key] : i for i, item in enumerate(data)}


def metric_label(metric: dict[str, Any] | str) -> str:
    # сохранённая метрика датасета приходит строкой, adhoc - словарём
    return metric["label"] if isinstance(metric, dict) else metric


def metric_aggregate(metric: dict[str, Any] | str) -> str:
    # данные уже агрегированы запросом: count/nunique посчитали бы строки, а не взяли значение
    aggregate = metric.get("aggregate") if isinstance(metric, dict) else None
    if aggregate in ("COUNT", "COUNT_DISTINCT"):
        return "sum"
    return EXCEL_EXPORT_FRONTAGG_TO_BACKAGG.get(aggregate, "sum")


def rename_column_labels(df: DataFrame, mapping: dict[str, str]) -> DataFrame:
    # колонки и имена уровней (группировки в индексе пивота тоже показываются заголовками)
    if not mapping:
        return df
    df = df.rename(columns=mapping)
    df.columns.names = [mapping.get(name, name) for name in df.columns.names]
    df.index.names = [mapping.get(name, name) for name in df.index.names]
    return df


def check_for_selectors_in_string(
    original: str,
) -> str:
    new_original = original.lower()

    if EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[SelectorKeys.MARKETS.upper()] in new_original:
        return EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[SelectorKeys.MARKETS.upper()]
    elif EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[SelectorKeys.MARKETS.upper()] in new_original:
        return EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[SelectorKeys.MARKETS.upper()]
    elif EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[SelectorKeys.PRODUCTS.upper()] in new_original:
        return EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[SelectorKeys.PRODUCTS.upper()]
    elif "prod_name" in new_original:
        return EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[SelectorKeys.PRODUCTS.upper()]
    elif EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[SelectorKeys.PRODUCTS.upper()] in new_original:
        return EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[SelectorKeys.PRODUCTS.upper()]
    elif EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[SelectorKeys.PERIOD.upper()] in new_original:
        return EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[SelectorKeys.PERIOD.upper()]
    else:
        return original


def copy_sorting_from_selector_to_label(excel_sorting: DataframeSorting, items: list[dict]) -> None:
    # добавляем сортировку по названию колонки аналогичную селекторам
    if not excel_sorting:
        return

    # проходимся по колонкам
    for item in items:
        if not isinstance(item, dict):
            continue

        sql_expr = check_for_selectors_in_string(item["sqlExpression"])
        label = item["label"]
        # если с таким выражением есть сортировка, копируем её на label
        if sql_expr in excel_sorting:
            excel_sorting[label] = excel_sorting[sql_expr]


def extract_fulldesc_format_options(form_data: FormData) -> tuple[str, int]:
    customize_options = form_data.get("customizeOptions", {})
    last_n_options = customize_options.get("lastNOptions", {})
    column_format_options = last_n_options.get("chartLevel", {})

    format_type = column_format_options.get("type", EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE)

    try:
        format_level = int(column_format_options.get("customLevel", EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL))
    except ValueError:
        format_level = EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL

    return (format_type, format_level)


def extract_custom_chart_settings(form_data: FormData) -> list[dict] | None:
    customize_options = form_data.get("customizeOptions", {})
    chart_settings_list = customize_options.get("customChartSettings", [])
    slice_id = form_data.get("slice_id")
    viz_type = form_data.get("viz_type")
    # лениво заберем первый подходящий по slice_id и viz_type словарь.
    chart_settings = next(
        (item for item in chart_settings_list if item.get("sliceId") == slice_id and item.get("vizType") == viz_type),
        None
    )
    return chart_settings


def extract_custom_table_sorting(form_data: FormData) -> list[dict] | None:
    combine_metric = form_data.get("combineMetric", True)
    chart_settings = extract_custom_chart_settings(form_data)

    # возвращаем, если не нашли подходящий словарь
    if not chart_settings:
        return None
    
    try:
        result = []
        # Извлекаем значения. .get() вернет None, если ключа нет, 
        # и str(None) вызовут исключения, которые мы поймаем ниже
        for sort_column in chart_settings.get("sortColumns", []):
            # проверим, что сортировка в корректном формате
            raw_order = str(sort_column.get("order")).lower()
            if raw_order not in ("asc", "desc"):
                return None
            # обработка в зависимости от viz_type
            if chart_settings.get("vizType") == ExcelExportVizTypes.TABLE:
                column_name = int(sort_column.get("column"))
            elif chart_settings.get("vizType") == ExcelExportVizTypes.CUSTOM_PIVOT_TABLE:
                # этот флаг задает последовательность колонок в заголовке.
                # true -> (columnValue, column)
                # false -> (column, columnValue)
                if combine_metric:
                    column_name = (
                        remove_all_after_string(str(sort_column.get("columnValue"))),
                        str(sort_column.get("column"))
                    )
                else:
                    column_name = (
                        str(sort_column.get("column")),
                        remove_all_after_string(str(sort_column.get("columnValue")))
                    )
            result.append({"prioSortByColumn" : column_name, "prioSortByAsc" : raw_order == "asc"})

        return result
    
    except (ValueError, TypeError):
        return None


def extract_custom_table_show_items(form_data: FormData) -> tuple[bool, bool]:
    chart_settings = extract_custom_chart_settings(form_data)

    # возвращаем, если не нашли подходящий словарь
    if not chart_settings:
        return None

    show_items = chart_settings.get("showItems", {})
    return (
        show_items.get("showNewItems", False),  
        show_items.get("showHiddenItems", False)
    )


def remove_all_after_string(
    original: str,
    remove_after: str = EXCEL_EXPORT_DEFAULT_REMOVE
) -> str:
    return original.split(remove_after)[0] if isinstance(original, str) and remove_after in original else original


def format_column(
    original: str,
    string_to_replace: str = EXCEL_EXPORT_DEFAULT_REPLACE,
    string_to_replace_with: str = EXCEL_EXPORT_DEFAULT_REPLACE_WITH,
    string_format_type: str = EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE,
    string_format_level: int = EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL
) -> str:
    # работаем только со строками
    if not isinstance(original, str):
        return original
    
    if string_format_type == 'full':
        return original.replace(string_to_replace, string_to_replace_with)

    # Для остальных опций нам нужен список частей
    splited_values = original.split(string_to_replace)

    if string_format_type == 'short':
        return splited_values[-1]

    if string_format_type == 'custom' and isinstance(string_format_level, int):
        clean_level = max(1, min(string_format_level, len(splited_values)))
        # Срез последних N элементов и объединение
        return string_to_replace_with.join(splited_values[-clean_level:])

    return original


def replace_string(
    original: str,
    string_to_replace: str = EXCEL_EXPORT_DEFAULT_REPLACE,
    string_to_replace_with: str = EXCEL_EXPORT_DEFAULT_REPLACE_WITH
) -> str:
    return original.replace(string_to_replace, string_to_replace_with) if isinstance(original, str) else original


def sort_rows_like_react_table(
    df: DataFrame, sort_by: list[Any], ascending: list[bool]
) -> DataFrame:
    # react-table при desc разрешает ничьи обратным порядком строк
    if not sort_by:
        return df
    if not ascending[0]:
        df = df.iloc[::-1]
    return df.sort_values(by=sort_by, ascending=ascending, kind="stable")


def clean_sheet_name(original_sheet_name : str) -> str:
    max_sheet_base_length = 28
    forbidden_characters = r'[\\/*?:\[\]]'
    default_sheet_name = "SupersetSheet"

    if not original_sheet_name:
        return default_sheet_name

    cleaned_name = re_sub(forbidden_characters, '_', original_sheet_name)
    cleaned_name = cleaned_name[:max_sheet_base_length]

    if not cleaned_name:
        cleaned_name = default_sheet_name 

    return cleaned_name
