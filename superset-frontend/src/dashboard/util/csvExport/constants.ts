// CSV-выгрузка исходных данных чарта (NIQ-1226)

export const CSV_RAW_SUPPORTED_VIZ_TYPES = new Set([
  'echarts_timeseries_bar',
  'echarts_timeseries_line',
  'mixed_timeseries',
  'pie',
  'bar-custom-stack',
  'bubble-custom',
  'big_number_total',
  'big_number',
  'table',
  'custom_pivot_table',
]);

// флаг дашборда в selector_configuration
export const CSV_RAW_EXPORT_SELECTOR_TYPE = 'csv_raw_export';

// служебные колонки: имена рынка и продукта нужны в CSV, даже если чарт их не группирует
export const CSV_FULLDESC_KEY = '__csv_fulldesc';
export const CSV_MKT_NAME_KEY = '__csv_mkt_name';

const CSV_RAW_COLUMNS = [
  { expressionType: 'SQL', sqlExpression: 'fulldesc', label: CSV_FULLDESC_KEY },
  { expressionType: 'SQL', sqlExpression: 'mkt_name', label: CSV_MKT_NAME_KEY },
];

// добавляет служебные колонки во все запросы payload, если включён флаг formData.csvRawExport
export const addCsvRawColumns = (payload: any, formData: any) => {
  if (!formData?.csvRawExport || !Array.isArray(payload?.queries)) {
    return payload;
  }
  payload.queries.forEach((query: any) => {
    // eslint-disable-next-line no-param-reassign
    query.columns = [...(query.columns || []), ...CSV_RAW_COLUMNS];
  });
  return payload;
};

export const isCsvRawSupported = (
  formData: any,
  groupsEnabled: boolean,
  csvRawExportEnabled: boolean,
) =>
  csvRawExportEnabled &&
  Boolean(formData?.useFacts) &&
  !groupsEnabled &&
  CSV_RAW_SUPPORTED_VIZ_TYPES.has(formData?.viz_type);
