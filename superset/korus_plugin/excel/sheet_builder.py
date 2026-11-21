from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable, TYPE_CHECKING

import pandas as pd

from superset.korus_plugin.excel.cell_formatting import (
    ColumnFormat,
    build_column_formats,
)
from superset.korus_plugin.excel.enums import ExcelExportHeaderKey
from superset.korus_plugin.excel.excel_typing import FormData
from superset.korus_plugin.excel.exceptions import ExportDataError
from superset.korus_plugin.excel.export_context import ExportContext
from superset.korus_plugin.excel.fact_star import (
    FACT_STAR_NOTE,
    add_fact_star,
    extract_starred_fact_labels,
    put_fact_star_note,
)
from superset.korus_plugin.excel.helpers import clean_sheet_name
from superset.korus_plugin.excel.dispatcher import (
    get_include_index,
    korus_excel_export_get_viz_params,
    korus_excel_export_get_data_df,
)
from superset.korus_plugin.excel.headers import (
    korus_extract_excel_headers_from_query_object,
    korus_extract_excel_title,
)

if TYPE_CHECKING:
    from pandas import DataFrame
    from superset.common.query_object import QueryObject
    from superset.connectors.sqla.models import BaseDatasource

FACT_FILTER_LABEL = "К списку продуктов применён фильтр"


@dataclass
class ExportSheet:
    sheet_name: str
    header_df: DataFrame
    data_df: DataFrame
    data_df_index: bool
    # заголовок и подзаголовок чарта: отдельные строки листа, не часть шапки
    title: str = ""
    subtitle: str = ""
    dashboard_title: str = ""
    # оформление колонок, унаследованное из настроек чарта
    column_formats: list[ColumnFormat] = field(default_factory=list)


def build_export_sheet(
    *,
    df: DataFrame,
    form_data: FormData,
    header_options: dict[str, Any],
    sheet_name: str | None = None,
    # доп. данные для процессоров (второй запрос пивота для "Новинок")
    extra_data: DataFrame | None = None,
    # вариант 1 (client_data чарта и дашборда): QueryObject собирается из кусочков запроса
    korus_export_info: dict[str, Any] | None = None,
    selectors: list[dict[str, Any]] | None = None,
    rls_restriction: dict[str, Any] | None = None,
    # вариант 2 (серверный /chart/data): готовый QueryObject из QueryContext
    query_object: QueryObject | None = None,
    # датасорс периодов: значением или фабрикой (ошибка фабрики попадает в шапку файла)
    period_datasource: BaseDatasource | None = None,
    period_datasource_factory: Callable[[], BaseDatasource] | None = None,
) -> ExportSheet:
    """
    Единая сборка листа Excel: шапка -> сортировка -> обработка данных по viz_type.
    Используется всеми тремя потоками экспорта (/chart/data, /chart/client_data,
    /dashboard/client_data). Если sheet_name не передан - берётся название чарта из шапки.
    """
    if query_object is None:
        from superset.common.query_object import QueryObject

        query_object = QueryObject(
            korus_export_info=korus_export_info,
            rls_restriction=rls_restriction,
            selectors=selectors,
        )

    starred_fact_labels = extract_starred_fact_labels(form_data)
    title, subtitle = korus_extract_excel_title(form_data)

    header_error = None
    try:
        if period_datasource_factory is not None:
            period_datasource = period_datasource_factory()
        headers, dataframe_sorting = korus_extract_excel_headers_from_query_object(
            query_object, header_options, period_datasource
        )
        # без оценочных фактов строка остаётся пустой, чтобы разметка не съезжала
        note_text = FACT_STAR_NOTE if starred_fact_labels else ""
        separator_sorts = {
            option["Sort"]
            for option in header_options.values()
            if option.get("Type") == ExcelExportHeaderKey.SEPARATOR
        }
        put_fact_star_note(headers, separator_sorts, note_text)
        # текст собирает фронт (factFilterText.ts), строка идёт последней в блоке
        fact_filter_text = (form_data or {}).get("excelFactFilterText")
        if fact_filter_text:
            headers.append({
                'Name': FACT_FILTER_LABEL,
                'Value': fact_filter_text,
                'Sort': max(header['Sort'] for header in headers) + 1,
            })
        header_df = pd.DataFrame(headers)
        if header_df['Sort'].isna().any():
            # строка шапки без Sort - битая структура, уходим в аварийный режим,
            # иначе она молча уедет в конец (NaN сортируется последним)
            raise ValueError("строка шапки без ключа Sort")
        header_df = header_df.sort_values(by='Sort')
    except Exception as err:
        header_error = err
        dataframe_sorting = {}
        header_df = pd.DataFrame([{
            'Name': "Ошибка:",
            'Value': (
                "Не удалось сформировать шапку файла, данные выгружены без обработки. "
                f"Передайте это сообщение в техподдержку: {err}"
            ),
        }])

    def header_value(option_key: str) -> str:
        label = (header_options.get(option_key) or {}).get("Label")
        if not label:
            return ""
        values = header_df.loc[header_df['Name'] == label, 'Value']

        return "" if values.empty else str(values.iloc[0])

    # по названию дашборда задаётся ширина столбца со значениями параметров
    dashboard_title = header_value("DASHBOARD")

    if sheet_name is None:
        # получим название графика из фрейма заголовков
        sheet_name = header_value("CHART") or "SupersetSheet"

    viz_type = form_data.get("viz_type", "none")

    if header_error is not None:
        # аварийный режим: без сортировок из шапки процессоры работать не могут
        # (прямой доступ к ключам, конвенция "рынок-100 первый") - отдаём данные как есть
        return ExportSheet(
            sheet_name=clean_sheet_name(sheet_name),
            header_df=header_df[['Name', 'Value']],
            data_df=df,
            data_df_index=False,
            title=title,
            subtitle=subtitle,
            dashboard_title=dashboard_title,
        )

    context = ExportContext(
        sorting=dataframe_sorting,
        extra_data=extra_data if extra_data is not None else pd.DataFrame(),
        export_info=query_object.korus_export_info or {},
    )

    try:
        viz_params = korus_excel_export_get_viz_params(viz_type, form_data, context)
        data_df = korus_excel_export_get_data_df(df, viz_type, viz_params)
        data_df = add_fact_star(data_df, starred_fact_labels)
    except ExportDataError as err:
        # нарушен контракт данных: файл отдаём, но с сообщением и сырыми данными
        error_row = pd.DataFrame([{
            'Name': "Ошибка:",
            'Value': f"{err}. Данные выгружены без обработки.",
        }])
        return ExportSheet(
            sheet_name=clean_sheet_name(sheet_name),
            header_df=pd.concat(
                [error_row, header_df[['Name', 'Value']]], ignore_index=True
            ),
            data_df=df,
            data_df_index=False,
            title=title,
            subtitle=subtitle,
            dashboard_title=dashboard_title,
        )

    return ExportSheet(
        sheet_name=clean_sheet_name(sheet_name),
        header_df=header_df[['Name', 'Value']],
        data_df=data_df,
        data_df_index=get_include_index(viz_type),
        title=title,
        subtitle=subtitle,
        dashboard_title=dashboard_title,
        column_formats=build_column_formats(form_data, data_df, viz_type, source_df=df),
    )
