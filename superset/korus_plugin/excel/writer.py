from __future__ import annotations

import io
import pandas as pd
from typing import Any
from superset.constants import (
    EXCEL_EXPORT_COLUMN_WIDTH,
    EXCEL_EXPORT_FIRST_COLUMN_WIDTH,
    EXCEL_EXPORT_HISTOGRAM_COLOR,
    EXCEL_EXPORT_NUMBER_FORMAT,
    EXCEL_EXPORT_PARAMS_GAP_WIDTH,
    EXCEL_EXPORT_PARAMS_VALUE_MAX_WIDTH,
    EXCEL_EXPORT_PARAMS_VALUE_MIN_WIDTH,
    EXCEL_EXPORT_SHEET_ZOOM,
)
from xlsxwriter.utility import xl_rowcol_to_cell

from superset.utils.excel import quote_formulas
from superset.korus_plugin.excel.helpers import clean_sheet_name

# операторы условного форматирования из настроек чарта
CELL_CRITERIA = {
    ">": ">",
    "<": "<",
    "≥": ">=",
    "≤": "<=",
    "=": "==",
    "≠": "!=",
}
FIGURE_WIDTH_RESERVE = 2
INCLUSIVE_RANGE = "≤ x ≤"
RANGE_CRITERIA = {
    "< x <": (">", "<"),
    INCLUSIVE_RANGE: (">=", "<="),
    "≤ x <": (">=", "<"),
    "< x ≤": (">", "<="),
}

# css заменяет стиль ячейки целиком, поэтому повторяем оформление pandas
# и меняем только нужное
# заголовок в D1, подзаголовок в D2, таблица с D3: слева от неё
# остаётся блок параметров, он на положение таблицы не влияет
TITLE_ROWS = 2
TABLE_START_ROW = TITLE_ROWS
TABLE_START_COLUMN = 3

ROW_LABELS_STYLE = (
    "font-weight: normal; text-align: left; vertical-align: top; border: thin solid;"
)
COLUMN_HEADERS_STYLE = (
    "font-weight: bold; text-align: center; vertical-align: top;"
    " white-space: normal; border: thin solid;"
)


def _style_labels(style: str) -> Any:
    return lambda labels: [style] * len(labels)


def collapses_names_row(data_df: pd.DataFrame, data_df_index: bool) -> bool:
    # pandas отводит именам измерений строк отдельную строку, по ТЗ они
    # поднимаются в последнюю строку заголовка
    return data_df_index and data_df.columns.nlevels > 1


def write_data_df(
        writer: pd.ExcelWriter,
        data_df: pd.DataFrame,
        data_df_index: bool,
        start_row: int,
        start_column: int,
        **kwargs: Any
) -> None:
    # через Styler, чтобы pandas сам разбирался с объединёнными ячейками;
    # пустой набор меток он не переваривает
    collapse = collapses_names_row(data_df, data_df_index)
    styler = data_df.style

    if not collapse and not data_df.columns.empty:
        styler = styler.apply_index(
            _style_labels(COLUMN_HEADERS_STYLE), axis='columns'
        )
    if data_df_index and not data_df.empty:
        styler = styler.apply_index(_style_labels(ROW_LABELS_STYLE), axis='index')

    if not collapse:
        styler.to_excel(
            writer, index=data_df_index,
            startrow=start_row, startcol=start_column, **kwargs
        )
        return

    # заголовки пишет write_column_headers, тело поднимаем на строку,
    # зарезервированную pandas
    styler.to_excel(
        writer,
        index=True,
        header=False,
        startrow=start_row + data_df.columns.nlevels - 1,
        startcol=start_column,
        **kwargs
    )


def data_first_row(data_df: pd.DataFrame, data_df_index: bool, start_row: int) -> int:
    # по строке на каждый уровень колонок
    return start_row + data_df.columns.nlevels


def column_level_spans(columns: pd.MultiIndex, level: int) -> dict[int, int]:
    # объединяем соседние колонки, пока совпадают значения уровня и верхних
    keys = [tuple(column[:level + 1]) for column in columns]
    spans, span_start = {}, 0
    for position in range(1, len(keys) + 1):
        if position == len(keys) or keys[position] != keys[span_start]:
            spans[span_start] = position - span_start
            span_start = position

    return spans


def write_column_headers(
        worksheet: Any,
        data_df: pd.DataFrame,
        start_row: int,
        start_column: int,
        header_format: Any
) -> None:
    columns = data_df.columns
    index_columns = start_column + data_df.index.nlevels

    for level in range(columns.nlevels):
        row = start_row + level
        values = columns.get_level_values(level)

        level_name = columns.names[level]
        if level_name is not None:
            worksheet.write(row, index_columns - 1, level_name, header_format)

        for position, span in column_level_spans(columns, level).items():
            column = index_columns + position
            if span > 1:
                worksheet.merge_range(
                    row, column, row, column + span - 1, values[position], header_format
                )
            else:
                worksheet.write(row, column, values[position], header_format)


def write_index_names(
        worksheet: Any,
        data_df: pd.DataFrame,
        start_row: int,
        start_column: int,
        header_format: Any
) -> None:
    # тоже заголовки колонок, но их pandas печатает мимо Styler
    index_names = list(data_df.index.names)
    if not any(name is not None for name in index_names):
        return

    names_row = data_first_row(data_df, True, start_row) - 1
    for position, name in enumerate(index_names):
        worksheet.write(names_row, start_column + position, name, header_format)


def numeric_values(values: pd.Series) -> pd.Series:
    # из client data числа приходят строками, поэтому приводим явно
    if pd.api.types.is_datetime64_any_dtype(values):
        return pd.Series(dtype='float64')

    return pd.to_numeric(values, errors='coerce').dropna()


def data_column_width(values: pd.Series) -> float:
    # число шире столбца Excel показывает решётками, а не переносит,
    # поэтому под длинные числа столбец расширяем
    numbers = numeric_values(values)
    if numbers.empty:
        return EXCEL_EXPORT_COLUMN_WIDTH

    longest = len(f"{numbers.abs().max():,.1f}") + int(numbers.min() < 0)

    return max(EXCEL_EXPORT_COLUMN_WIDTH, longest + 1)


def first_number_column(data_df: pd.DataFrame, index_columns: int) -> int:
    # столбцы с подписями идут до числовых: продукт, рынок, доп. характеристики
    for position in range(len(data_df.columns)):
        if not numeric_values(data_df.iloc[:, position]).empty:
            return index_columns + position

    return index_columns


def build_formats(writer: pd.ExcelWriter) -> dict[str, Any]:
    return {
        "data": writer.book.add_format({"num_format": EXCEL_EXPORT_NUMBER_FORMAT}),
        "first_column": writer.book.add_format({
            "align": "left",
            "num_format": EXCEL_EXPORT_NUMBER_FORMAT,
        }),
        "headers": writer.book.add_format({
            "bold": True,
            "align": "center",
            "valign": "top",
            "border": 1,
            "text_wrap": True,
        }),
    }


def apply_sheet_format(
        worksheet: Any,
        data_df: pd.DataFrame,
        data_df_index: bool,
        start_row: int,
        start_column: int,
        formats: dict[str, Any],
        column_formats: list[Any] | None = None
) -> None:
    worksheet.set_zoom(EXCEL_EXPORT_SHEET_ZOOM)

    index_columns = data_df.index.nlevels if data_df_index else 0
    # значок дописывается к числу, поэтому столбцу нужен запас ширины
    figure_columns = {
        column_format.position
        for column_format in (column_formats or [])
        if column_format.rules
    }

    worksheet.set_column(
        start_column, start_column,
        EXCEL_EXPORT_FIRST_COLUMN_WIDTH, formats["first_column"],
    )

    for position in range(len(data_df.columns)):
        column = start_column + index_columns + position
        if column > start_column:
            width = data_column_width(data_df.iloc[:, position])
            if position in figure_columns:
                width += FIGURE_WIDTH_RESERVE
            worksheet.set_column(column, column, width, formats["data"])

    # столбцы индекса кроме первого: чисел в них нет
    if index_columns > 1:
        worksheet.set_column(
            start_column + 1, start_column + index_columns - 1, EXCEL_EXPORT_COLUMN_WIDTH
        )

    # закрепляем всё выше и левее первой числовой ячейки
    worksheet.freeze_panes(
        data_first_row(data_df, data_df_index, start_row),
        start_column + first_number_column(data_df, index_columns),
    )

    if collapses_names_row(data_df, data_df_index):
        write_column_headers(
            worksheet, data_df, start_row, start_column, formats["headers"]
        )

    if data_df_index:
        write_index_names(
            worksheet, data_df, start_row, start_column, formats["headers"]
        )


def write_histogram(
        worksheet: Any,
        histogram: Any,
        first_row: int,
        last_row: int,
        column: int
) -> None:
    # шкалу задаём явно, её границы посчитаны по правилам графика; отрицательные
    # значения красим тем же цветом - график их тоже не выделяет
    worksheet.conditional_format(first_row, column, last_row, column, {
        "type": "data_bar",
        "bar_color": EXCEL_EXPORT_HISTOGRAM_COLOR,
        "bar_negative_color": EXCEL_EXPORT_HISTOGRAM_COLOR,
        "bar_solid": True,
        "bar_no_border": True,
        "bar_axis_position": "automatic",
        "min_type": "num",
        "min_value": histogram.minimum,
        "max_type": "num",
        "max_value": histogram.maximum,
    })


def figure_format(book: Any, cache: dict[Any, Any], rule: Any) -> Any:
    # как показать сработавшее правило: фигура приписана к числовому формату,
    # цвет ложится на всю ячейку - в Excel его нельзя применить к части значения
    key = (rule.mark, rule.color)
    if key not in cache:
        cache[key] = book.add_format({
            "num_format": f'{EXCEL_EXPORT_NUMBER_FORMAT}" {rule.mark}"',
            "font_color": rule.color,
        })

    return cache[key]


def rule_options(rule: Any, first_row: int, column: int) -> dict[str, Any] | None:
    if rule.operator in CELL_CRITERIA:
        if rule.value is None:
            return None

        return {
            "type": "cell",
            "criteria": CELL_CRITERIA[rule.operator],
            "value": rule.value,
        }

    bounds = RANGE_CRITERIA.get(rule.operator)
    if bounds is None or rule.left is None or rule.right is None:
        return None

    if rule.operator == INCLUSIVE_RANGE:
        return {
            "type": "cell",
            "criteria": "between",
            "minimum": rule.left,
            "maximum": rule.right,
        }

    # between в Excel включает границы, строгие интервалы задаём формулой
    left_operator, right_operator = bounds
    cell = xl_rowcol_to_cell(first_row, column)

    return {
        "type": "formula",
        "criteria": (
            f"=AND({cell}{left_operator}{rule.left},{cell}{right_operator}{rule.right})"
        ),
    }


def write_rules(
        worksheet: Any,
        book: Any,
        cache: dict[Any, Any],
        rules: tuple[Any, ...],
        first_row: int,
        last_row: int,
        column: int
) -> None:
    # на графике побеждает последнее сработавшее правило, в Excel - первое
    for rule in reversed(rules):
        options = rule_options(rule, first_row, column)
        if options is None:
            continue

        options["format"] = figure_format(book, cache, rule)
        worksheet.conditional_format(first_row, column, last_row, column, options)


def apply_column_formats(
        worksheet: Any,
        book: Any,
        data_df: pd.DataFrame,
        data_df_index: bool,
        start_row: int,
        start_column: int,
        column_formats: list[Any]
) -> None:
    # оформление, унаследованное из настроек чарта: позиции колонок уже
    # пересчитаны под data_df, здесь остаётся перевести их в столбцы листа
    if not column_formats or data_df.empty:
        return

    index_columns = data_df.index.nlevels if data_df_index else 0
    first_row = data_first_row(data_df, data_df_index, start_row)
    last_row = first_row + len(data_df) - 1
    figure_formats: dict[Any, Any] = {}

    for column_format in column_formats:
        column = start_column + index_columns + column_format.position
        if column_format.histogram is not None:
            write_histogram(
                worksheet, column_format.histogram, first_row, last_row, column
            )
        write_rules(
            worksheet, book, figure_formats, column_format.rules,
            first_row, last_row, column,
        )


def apply_params_format(worksheet: Any, dashboard_title: str) -> None:
    # блок параметров: подписи, значения и зазор до таблицы. группируется целиком,
    # включая зазор - иначе после сворачивания он останется висеть пустым столбцом
    value_width = min(
        max(len(dashboard_title) + 1, EXCEL_EXPORT_PARAMS_VALUE_MIN_WIDTH),
        EXCEL_EXPORT_PARAMS_VALUE_MAX_WIDTH,
    )
    group = {"level": 1}

    worksheet.set_column(0, 0, EXCEL_EXPORT_FIRST_COLUMN_WIDTH, None, group)
    worksheet.set_column(1, 1, value_width, None, group)
    worksheet.set_column(2, 2, EXCEL_EXPORT_PARAMS_GAP_WIDTH, None, group)


def write_title(worksheet: Any, start_column: int, title: str, subtitle: str) -> None:
    # обе строки занимаем всегда, даже пустые: иначе таблица съезжает
    worksheet.write(0, start_column, title)
    worksheet.write(1, start_column, subtitle)


def df_to_excel(
        data_df: pd.DataFrame,
        header_df: pd.DataFrame,
        title: str = "",
        subtitle: str = "",
        dashboard_title: str = "",
        column_formats: list[Any] | None = None,
        **kwargs: Any
) -> Any:
    
    output = io.BytesIO()

    # make sure formulas are quoted, to prevent malicious injections
    # (copy - чтобы не мутировать переданные датафреймы)
    header_df = quote_formulas(header_df.copy())
    data_df = quote_formulas(data_df.copy())
    data_df_index = kwargs.get("data_df_index", False)
    # убираем кастомный ключ, чтобы не падала выгрузка.
    kwargs.pop("data_df_index", None)

    # timezones are not supported
    for column in data_df.select_dtypes(include=["datetimetz"]).columns:
        data_df[column] = data_df[column].astype(str)

    with pd.ExcelWriter(output, engine="xlsxwriter") as writer:
        header_df.to_excel(writer, header=False, index=False, **kwargs)

        write_data_df(
            writer, data_df, data_df_index,
            TABLE_START_ROW, TABLE_START_COLUMN, **kwargs
        )

        sheet_name = kwargs.get("sheet_name", "Sheet1")
        write_title(writer.sheets[sheet_name], TABLE_START_COLUMN, title, subtitle)
        apply_params_format(writer.sheets[sheet_name], dashboard_title)
        apply_sheet_format(
            writer.sheets[sheet_name],
            data_df,
            data_df_index,
            TABLE_START_ROW,
            TABLE_START_COLUMN,
            build_formats(writer),
            column_formats or [],
        )
        apply_column_formats(
            writer.sheets[sheet_name],
            writer.book,
            data_df,
            data_df_index,
            TABLE_START_ROW,
            TABLE_START_COLUMN,
            column_formats or [],
        )

    return output.getvalue()


def multi_df_to_excel(
    excel_dict: dict[str, Any],
    **kwargs: Any      
) -> Any:
    
    output = io.BytesIO()

    with pd.ExcelWriter(output, engine="xlsxwriter") as writer:
        formats = build_formats(writer)

        for sheet in excel_dict["sheets"]:
            base_name = clean_sheet_name(sheet["sheet_name"])
            sheet_name = base_name
            
            # добавляем _номер к странице, если есть уже страница с таким же названием
            counter = 1
            while sheet_name in writer.sheets:
                suffix = f"_{counter}"
                # Обрезаем базу еще сильнее, если суффикс длинный (напр. _10)
                # больше 31 символа не может быть название страницы в екселе
                sheet_name = base_name[:(31 - len(suffix))] + suffix
                counter += 1

            header_df = sheet["header_df"]
            data_df = sheet["data_df"]
            data_df_index = sheet["data_df_index"]
            title = sheet.get("title", "")
            subtitle = sheet.get("subtitle", "")
            dashboard_title = sheet.get("dashboard_title", "")
            column_formats = sheet.get("column_formats") or []
            

            # make sure formulas are quoted, to prevent malicious injections
            # (copy - чтобы не мутировать переданные датафреймы)
            header_df = quote_formulas(header_df.copy())
            data_df = quote_formulas(data_df.copy())

            # timezones are not supported
            for column in data_df.select_dtypes(include=["datetimetz"]).columns:
                data_df[column] = data_df[column].astype(str)

            header_df.to_excel(writer, sheet_name=sheet_name, header=False, index=False, **kwargs)

            write_data_df(
                writer, data_df, data_df_index,
                TABLE_START_ROW, TABLE_START_COLUMN,
                sheet_name=sheet_name, **kwargs
            )

            write_title(writer.sheets[sheet_name], TABLE_START_COLUMN, title, subtitle)
            apply_params_format(writer.sheets[sheet_name], dashboard_title)
            apply_sheet_format(
                writer.sheets[sheet_name], data_df, data_df_index,
                TABLE_START_ROW, TABLE_START_COLUMN, formats, column_formats,
            )
            apply_column_formats(
                writer.sheets[sheet_name], writer.book, data_df, data_df_index,
                TABLE_START_ROW, TABLE_START_COLUMN, column_formats,
            )

    return output.getvalue()

