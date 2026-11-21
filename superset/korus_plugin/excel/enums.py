from superset.utils.backports import StrEnum


class ExcelExportHeaderKey(StrEnum):
    """
    Types of header rows during export to excel
    """
    SELECTOR_DATE = 'Selector_date'
    EXPORTDATA = 'korus_export_info'
    EXPORTDATA_SELECTOR = 'korus_export_info_selector'
    SEPARATOR = 'Separator'
    ADD_HEADER = 'additional_header'
    ADD_SUBHEADER = 'additional_subheader'


class ExcelExportDictKey(StrEnum):
    """
    Different option sets stored in EXCEL_EXPORT configuration variable
    """     
    ENGINE = 'Engine'
    HEADER = 'Header'


class ExcelExportVizTypes(StrEnum):
    """
    Различные viz_type для которых есть кастомная выгрузка в ексель
    """
    BAR_CUSTOM_STACK = 'bar-custom-stack'
    CUSTOM_PIVOT_TABLE = 'custom_pivot_table'
    TABLE = 'table'
    MIXED_TIMESERIES = 'mixed_timeseries'
    ECHARTS_TIMESERIES_BAR = 'echarts_timeseries_bar'

