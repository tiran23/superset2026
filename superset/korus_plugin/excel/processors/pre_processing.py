from __future__ import annotations

from functools import partial
from typing import TYPE_CHECKING

from superset.constants import (
    EXCEL_EXPORT_DEFAULT_REPLACE,
    EXCEL_EXPORT_DEFAULT_REPLACE_WITH,
    EXCEL_EXPORT_DEFAULT_REMOVE,
    EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE,
    EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL,
)
from superset.korus_plugin.excel.excel_typing import VizParams
from superset.korus_plugin.excel.helpers import (
    format_column,
    remove_all_after_string,
)

if TYPE_CHECKING:
    from pandas import DataFrame


def df_replace_string(
    df: DataFrame,
    columns_to_replace_in: list[str],
    string_to_replace: str = EXCEL_EXPORT_DEFAULT_REPLACE,
    string_to_replace_with: str = EXCEL_EXPORT_DEFAULT_REPLACE_WITH
) -> DataFrame:
    
    for column in df.select_dtypes(include=["object"]).columns:
        if column in columns_to_replace_in:
            df[column] = df[column].str.replace(string_to_replace, string_to_replace_with)

    return df


def df_format_column(
    df: DataFrame,
    columns_to_replace_in: list[str],
    string_to_replace: str = EXCEL_EXPORT_DEFAULT_REPLACE,
    string_to_replace_with: str = EXCEL_EXPORT_DEFAULT_REPLACE_WITH,
    string_format_type: str = EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE,
    string_format_level: int = EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL
) -> DataFrame:

    for column in df.select_dtypes(include=["object"]).columns:
        if column in columns_to_replace_in:
            # если отображение как есть, то используем встроенный векторный метод для скорости
            if string_format_type == 'full':
                df[column] = df[column].str.replace(string_to_replace, string_to_replace_with)
            else:
                df[column] = df[column].apply(
                    format_column,
                    args=(string_to_replace, string_to_replace_with, string_format_type, string_format_level)
                )
    
    return df


def df_remove_all_after_string(
    df: DataFrame,
    columns_to_replace_in: list[str],
    remove_after: str = EXCEL_EXPORT_DEFAULT_REMOVE
) -> DataFrame:
    
    remove_after = remove_after.replace('|', '\|')
    regex_pattern = r'(.*)({}.*)'.format(remove_after)
    replacement = lambda x: x.group(1)

    for column in df.select_dtypes(include=["object"]).columns:
        if column in columns_to_replace_in:
            df[column] = df[column].str.replace(regex_pattern, replacement, regex=True)

    return df


def pre_process_data_df(df: DataFrame, viz_type: str, viz_params: VizParams) -> DataFrame:
    # доп. характеристики продукта форматируются всегда short (последний сегмент),
    # независимо от Last-N настройки строк — как в UI
    additional_product_levels = [
        col for col in viz_params.get("additionalProductLevels", []) if col in df.columns
    ]
    # обрабатываем все текстовые колонки
    pre_process_columns = [
        column for column in df.select_dtypes(include=["object"]).columns
        if column not in additional_product_levels
    ]
    # соберем параметры обработки текстовых колонок
    string_to_replace = EXCEL_EXPORT_DEFAULT_REPLACE
    string_to_replace_with = EXCEL_EXPORT_DEFAULT_REPLACE_WITH
    string_format_type = viz_params.get("fulldescFormatType", EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_TYPE)
    string_format_level = viz_params.get("fulldescFormatLevel", EXCEL_EXPORT_DEFAULT_REPLACE_FORMAT_LEVEL)

    # убираем спец символы в названии колонок
    df = df.rename(remove_all_after_string, axis='columns')
    df = df.rename(remove_all_after_string, axis='rows')
    # убираем спец символы в значениях
    df = df_remove_all_after_string(df, pre_process_columns + additional_product_levels)

    # создадим функцию чтобы использовать её в df.rename
    partial_function = partial(
        format_column,
        string_to_replace = string_to_replace,
        string_to_replace_with = string_to_replace_with,
        string_format_type = string_format_type,
        string_format_level = string_format_level
    )
    # убираем спец символы в названии колонок
    df = df.rename(partial_function, axis='columns')
    df = df.rename(partial_function, axis='rows')
    # убираем спец символы в значениях
    df = df_format_column(
        df,
        pre_process_columns,
        string_to_replace = string_to_replace,
        string_to_replace_with = string_to_replace_with,
        string_format_type = string_format_type,
        string_format_level = string_format_level
    )
    if additional_product_levels:
        df = df_format_column(
            df,
            additional_product_levels,
            string_to_replace = string_to_replace,
            string_to_replace_with = string_to_replace_with,
            string_format_type = 'short',
        )

    return df

