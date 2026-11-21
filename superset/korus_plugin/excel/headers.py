from __future__ import annotations

from typing import Any, TYPE_CHECKING

from superset.connectors.sqla.models import BaseDatasource
from superset.constants import (
    NO_SELECTOR,
    PERIOD_MAPPING_SELECTOR,
    COMPARISON_PERIOD_TYPES,
    PERIOD_COLUMN_NAME,
    EXCEL_EXPORT_PERIOD_COL_NAME,
    EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF,
    EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF,
    SelectorKeys,
)
from superset.korus_plugin.excel.enums import ExcelExportHeaderKey
from superset.korus_plugin.excel.excel_typing import FormData
from superset.korus_plugin.excel.helpers import (
    remove_all_after_string,
    replace_string,
)

if TYPE_CHECKING:
    from superset.common.query_object import QueryObject


def korus_extract_excel_headers_from_query_object(
        query: QueryObject, 
        header_options: dict, 
        period_datasource: BaseDatasource
    ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    selectors_header_keys_upper = [
        key.upper() for key in header_options.keys() if header_options[key]["Type"] == ExcelExportHeaderKey.SELECTOR_DATE 
    ]
    export_data_header_keys_upper = [
        key.upper() for key in header_options.keys() if header_options[key]["Type"] == ExcelExportHeaderKey.EXPORTDATA
    ]
    separator_header_keys_upper = [
        key.upper() for key in header_options.keys() if header_options[key]["Type"] == ExcelExportHeaderKey.SEPARATOR
    ]
    headers = []
    headers_sorting = {}
    headers_sorting_helper = {}
    period_list = []
    selector_filters = []
    has_comparison_period = False

    if query.rls_restriction:
        if "value" in query.rls_restriction and "column" in query.rls_restriction: 
            selector_filters = [{
                'col' : query.rls_restriction["column"],
                'val' : query.rls_restriction["value"]
            }]

    period_selector_value = None
    # добавляем в заголовки информацию о периодах
    for selector in query.selectors:
        type_selector_upper = selector["type_selector"].upper()
        # Обрабатываем только селекторы по периодам
        
        if type_selector_upper in selectors_header_keys_upper:
            header_option = header_options[type_selector_upper]

            if header_option["Location"] in selector:
                selector_value = selector[header_option["Location"]]
                cleaned_selector_value = ''

                # проверяем селекторы на наличие значений
                if isinstance(selector_value, list) and selector_value[0] != NO_SELECTOR:
                    cleaned_selector_value = selector_value
                elif isinstance(selector_value, str) and selector_value != NO_SELECTOR:
                    cleaned_selector_value = selector_value

                if cleaned_selector_value:
                    if type_selector_upper == 'PERIOD':
                        period_selector_value = selector_value
                        period_selector_type = selector["period_selector_type"]
                        period_list = []
                        period_list_export = []
                        if period_selector_type == 'Predefined':
                            if selector_value in PERIOD_MAPPING_SELECTOR:
                                period_df = period_datasource.get_periods_by_selected_value(
                                    selected_period = selector_value,
                                    period_column_name = PERIOD_COLUMN_NAME.upper(),
                                    selector_filters = selector_filters,
                                    column_to_return = EXCEL_EXPORT_PERIOD_COL_NAME.upper()
                                )
                                period_list = period_df[PERIOD_COLUMN_NAME.upper()].tolist()
                                period_list_export = period_df[EXCEL_EXPORT_PERIOD_COL_NAME.upper()].tolist()

                        elif period_selector_type == 'Custom':
                            period_df = period_datasource.get_custom_periods_by_selected_value(
                                selected_period = selector_value,
                                period_column_name = PERIOD_COLUMN_NAME.upper(),
                                selector_filters = selector_filters,
                                column_to_return = EXCEL_EXPORT_PERIOD_COL_NAME.upper()
                            )
                            period_list = period_df[PERIOD_COLUMN_NAME.upper()].tolist()
                            period_list_export = period_df[EXCEL_EXPORT_PERIOD_COL_NAME.upper()].tolist()
                        
                        if period_list_export:
                            period_set = set(period_list_export)
                            if len(period_set) > 1:
                                start_period, *_, end_period = period_list_export
                                header_value = f"{start_period} - {end_period}"
                            else:
                                header_value = ", ".join(period_set)
                            
                            # добавляем к списку заголовков
                            headers.append({
                                'Name' : selector["label_selector"],
                                'Value' : header_value,
                                'Sort' : header_option["Sort"],
                            })
                            # добавляем к словарю сортировки заголовков
                            headers_sorting[EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[type_selector_upper]] = { 
                                item : i for i, item in enumerate(period_list) 
                            }
                    
                    elif type_selector_upper == 'COMPARISON PERIOD':
                        has_comparison_period = True
                        comparison_period_type_selector_upper = type_selector_upper
                        comparison_period_value = selector_value
                        comparison_period_selector_type = selector["comparison_period_selector_type"]
                        comparison_period_name = selector["label_selector"]
                        comparison_period_sort = header_option["Sort"]
        
    # обрабатываем сравнительный период при наличии
    if has_comparison_period and period_list:
        comparison_period_list = []
        comparison_period_list_export = []

        if comparison_period_selector_type == 'Predefined':
            if comparison_period_value == COMPARISON_PERIOD_TYPES["ANALOGOUS"]["value"]:
                comparison_period_df = period_datasource.get_comparison_periods_year_analogous(
                    selected_periods = period_list,
                    period_column_name = PERIOD_COLUMN_NAME.upper(),
                    selector_filters = selector_filters,
                    column_to_return = EXCEL_EXPORT_PERIOD_COL_NAME.upper()
                )
                comparison_period_list = comparison_period_df[PERIOD_COLUMN_NAME.upper()].tolist()
                comparison_period_list_export = comparison_period_df[EXCEL_EXPORT_PERIOD_COL_NAME.upper()].tolist()

            elif comparison_period_value == COMPARISON_PERIOD_TYPES["PREVIOUS"]["value"]:
                group_by_period = getattr(query, 'group_by_period', False)
                if group_by_period and period_selector_value in ('YTD_month', 'YTD_week'):
                    comparison_period_df = period_datasource.get_comparison_periods_year_analogous(
                        selected_periods=period_list,
                        period_column_name=PERIOD_COLUMN_NAME.upper(),
                        selector_filters=selector_filters,
                        column_to_return=EXCEL_EXPORT_PERIOD_COL_NAME.upper()
                    )
                else:
                    comparison_period_df = period_datasource.get_comparison_periods_previous(
                        selected_periods=period_list,
                        period_column_name=PERIOD_COLUMN_NAME.upper(),
                        selector_filters=selector_filters,
                        column_to_return=EXCEL_EXPORT_PERIOD_COL_NAME.upper(),
                        group_by_period=group_by_period
                    )
                comparison_period_list = comparison_period_df[PERIOD_COLUMN_NAME.upper()].tolist()
                comparison_period_list_export = comparison_period_df[EXCEL_EXPORT_PERIOD_COL_NAME.upper()].tolist() 

        elif comparison_period_selector_type == 'Custom':
            comparison_period_df = period_datasource.get_custom_periods_by_selected_value(
                selected_period = comparison_period_value,
                period_column_name = PERIOD_COLUMN_NAME.upper(),
                selector_filters = selector_filters,
                column_to_return = EXCEL_EXPORT_PERIOD_COL_NAME.upper()
            )
            comparison_period_list = comparison_period_df[PERIOD_COLUMN_NAME.upper()].tolist()
            comparison_period_list_export = comparison_period_df[EXCEL_EXPORT_PERIOD_COL_NAME.upper()].tolist()

        if comparison_period_list_export:
            comparison_period_set = set(comparison_period_list_export)
            if len(comparison_period_set) > 1:
                start_period, *_, end_period = comparison_period_list_export
                header_value = f"{start_period} - {end_period}"
            else:
                header_value = ", ".join(comparison_period_set)
            
            # добавляем к списку заголовков
            headers.append({
                'Name' : comparison_period_name,
                'Value' : header_value,
                'Sort' : comparison_period_sort,
            })
            # добавляем к словарю сортировки заголовков
            headers_sorting[EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[comparison_period_type_selector_upper]] = { 
                item : i for i, item in enumerate(comparison_period_list + period_list)
            }

    # добавляем в заголовки название дашборда, графика, компанию и ордер
    if query.korus_export_info:
        for key, value in query.korus_export_info.items():
            if key.upper() in export_data_header_keys_upper:
                # добавляем к списку заголовков
                header_option = header_options[key.upper()]
                headers.append({
                    'Name' : header_option["Label"],
                    'Value' : value[header_option["Location"]],
                    'Sort' : header_option["Sort"],
                })
            elif key == 'selected_selectors':
                for key_item, value_item in value.items():
                    key_item_upper = key_item.upper()
                    if value_item["items"]:
                        # добавляем к списку заголовков
                        header_option = header_options[key_item_upper]
                        headers.append({
                            'Name' : header_option["Label"],
                            'Value' : ", ".join(
                                replace_string(remove_all_after_string(i[header_option["Location"]])) for i in value_item["items"]
                            ),
                            'Sort' : header_option["Sort"],
                        })

                        # подготовим словари для сортировки заголовков
                        headers_sorting_helper[f"{key_item_upper}_key"] = {item["key"]: i for i, item in enumerate(value_item["items"])}
                        headers_sorting_helper[f"{key_item_upper}_label"] = {item["label"]: i for i, item in enumerate(value_item["items"])}

        # добавляем к словарю сортировки заголовков - рынки100 и рынки надо объединить в один
        markets_100 = SelectorKeys.MARKETS_100.upper()
        markets = SelectorKeys.MARKETS.upper()
        markets_100_key = headers_sorting_helper.get(f"{markets_100}_key", {})
        markets_100_label = headers_sorting_helper.get(f"{markets_100}_label", {})
        markets_key = headers_sorting_helper.get(f"{markets}_key", {})
        markets_label = headers_sorting_helper.get(f"{markets}_label", {})

        headers_sorting[EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[markets]] = _merge_headers_sorting(markets_100_key, markets_key)
        headers_sorting[EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[markets]] = _merge_headers_sorting(markets_100_label, markets_label)
        
        # добавляем к словарю сортировки заголовков - продукты100 и продукты надо объединить в один
        products_100 = SelectorKeys.PRODUCTS_100.upper()
        products = SelectorKeys.PRODUCTS.upper()
        products_100_key = headers_sorting_helper.get(f"{products_100}_key", {})
        products_100_label = headers_sorting_helper.get(f"{products_100}_label", {})
        products_key = headers_sorting_helper.get(f"{products}_key", {})
        products_label = headers_sorting_helper.get(f"{products}_label", {})

        headers_sorting[EXCEL_EXPORT_MAPPING_SEL_KEYS_TO_DF[products]] = _merge_headers_sorting(products_100_key, products_key)
        headers_sorting[EXCEL_EXPORT_MAPPING_SEL_LABELS_TO_DF[products]] = _merge_headers_sorting(products_100_label, products_label)        

    # добавляем в заголовки разделители
    for header in separator_header_keys_upper:
        header_option = header_options[header]
        headers.append({
            'Name' : header_option["Label"],
            'Value' : "",
            'Sort' : header_option["Sort"],
        })

    return (headers, headers_sorting)


def korus_extract_excel_title(form_data: FormData) -> tuple[str, str]:
    """
    Заголовок/подзаголовок приходят с фронтенда готовыми строками (chartHeader.ts).
    Обе строки резервируются всегда, даже пустые: разметка файла не должна съезжать.
    """
    form_data = form_data or {}

    return (
        form_data.get("excelAdditionalHeader") or "",
        form_data.get("excelAdditionalSubheader") or "",
    )


def _merge_headers_sorting(first: dict[str, int], second: dict[str, int]) -> dict[str, int]:
    if first.values():
        second_dict_sort_start = max(first.values()) + 1
    else:
        second_dict_sort_start = 0

    new_second = {
        k: second_dict_sort_start + v for k, v in second.items() if k not in first
    }
    return first | new_second

