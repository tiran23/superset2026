/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import {
  createTotalsMatcher,
  CurrencyFormatter,
  DataRecord,
  ensureIsArray,
  extractTimegrain,
  GenericDataType,
  getMetricLabel,
  getNumberFormatter,
  getStarredFactLabels,
  getTimeFormatter,
  getTimeFormatterForGranularity,
  getTotalsDimensionKeys,
  getXAxisCategoryFormatter,
  limitKeepingTotals,
  makeFactStarDecorator,
  NumberFormats,
  QueryMode,
  reverseRowsKeepingTotals,
  smartDateFormatter,
  t,
  TimeFormats,
  TimeFormatter,
  getFactLimit,
} from '@superset-ui/core';
import {
  ColorFormatters,
  getColorFormatters,
} from '@superset-ui/chart-controls';
import DateWithFormatter from './utils/DateWithFormatter';
import {
  DataColumnMeta,
  TableChartProps,
  TableChartTransformedProps,
} from './types';

const { PERCENT_3_POINT } = NumberFormats;
const { DATABASE_DATETIME } = TimeFormats;
const PROD_NAME = 'fulldesc';
// const PROD_NAME = 'prod_full_name';
// const PROD_NAME = 'contact_first_name';
const MKT_NAME = 'mkt_name';

function isNumeric(key: string, data: DataRecord[] = []) {
  return data.every(
    x => x[key] === null || x[key] === undefined || typeof x[key] === 'number',
  );
}

const processDataRecords = function processDataRecords(
  data: DataRecord[] | undefined,
  columns: DataColumnMeta[],
) {
  if (!data?.[0]) {
    return data || [];
  }
  const timeColumns = columns.filter(
    column => column.dataType === GenericDataType.Temporal,
  );

  if (timeColumns.length > 0) {
    return data.map(x => {
      const datum = { ...x };
      timeColumns.forEach(({ key, formatter }) => {
        // Convert datetime with a custom date class so we can use `String(...)`
        // formatted value for global search, and `date.getTime()` for sorting.
        datum[key] = new DateWithFormatter(x[key], {
          formatter: formatter as TimeFormatter,
        });
      });
      return datum;
    });
  }
  return data;
};

const processColumns = function processColumns(
  props: TableChartProps,
  chartLevel: any,
) {
  const {
    datasource: { columnFormats, currencyFormats, verboseMap },
    rawFormData: {
      table_timestamp_format: tableTimestampFormat,
      metrics: metrics_,
      percent_metrics: percentMetrics_,
      column_config: columnConfig = {},
      show_product_attribute_columns: showProductAttributeColumns = false,
      additional_product_levels: additionalProductLevels = [],
      additional_soft_chars: additionalSoftChars = [],
    },
    queriesData,
  } = props;
  const additionalProductLevelSet = new Set<string>(
    showProductAttributeColumns 
      ? [...additionalProductLevels, ...additionalSoftChars]
      : [],
  );
  const granularity = extractTimegrain(props.rawFormData);
  const { data: records, colnames, coltypes } = queriesData[0] || {};
  // Звёздочку ставим только в заголовках колонок: значения ячеек размерностей
  // идут через тот же getXAxisCategoryFormatter, их помечать нельзя
  const factStar = makeFactStarDecorator(
    getStarredFactLabels(
      (queriesData[0] as any)?.estimatedFacts,
      props.rawFormData?.customizeOptions?.externalCodes,
    ),
  );
  // convert `metrics` and `percentMetrics` to the key names in `data.records`
  const metrics = (metrics_ ?? []).map(getMetricLabel);
  const rawPercentMetrics = (percentMetrics_ ?? []).map(getMetricLabel);
  // column names for percent metrics always starts with a '%' sign.
  const percentMetrics = rawPercentMetrics.map((x: string) => `%${x}`);
  const metricsSet = new Set(metrics);
  const percentMetricsSet = new Set(percentMetrics);
  const rawPercentMetricsSet = new Set(rawPercentMetrics);

  const columns: DataColumnMeta[] = (colnames || [])
    .filter(
      key =>
        // if a metric was only added to percent_metrics, they should not show up in the table.
        !(rawPercentMetricsSet.has(key) && !metricsSet.has(key)),
    )
    .map((key: string, i) => {
      const dataType = coltypes[i];
      const config = columnConfig[key] || {};
      // for the purpose of presentation, only numeric values are treated as metrics
      // because users can also add things like `MAX(str_col)` as a metric.
      const isMetric = metricsSet.has(key) && isNumeric(key, records);
      const isPercentMetric = percentMetricsSet.has(key);
      const label =
        isPercentMetric && verboseMap?.hasOwnProperty(key.replace('%', ''))
          ? `%${verboseMap[key.replace('%', '')]}`
          : verboseMap?.[key] || key;
      const isTime = dataType === GenericDataType.Temporal;
      const isNumber = dataType === GenericDataType.Numeric;
      const savedFormat = columnFormats?.[key];
      const savedCurrency = currencyFormats?.[key];
      const numberFormat = config.d3NumberFormat || savedFormat;
      const currency = config.currencyFormat?.symbol
        ? config.currencyFormat
        : savedCurrency;

      let formatter;

      if (isTime || config.d3TimeFormat) {
        // string types may also apply d3-time format
        // pick adhoc format first, fallback to column level formats defined in
        // datasource
        const customFormat = config.d3TimeFormat || savedFormat;
        const timeFormat = customFormat || tableTimestampFormat;
        // When format is "Adaptive Formatting" (smart_date)
        if (timeFormat === smartDateFormatter.id) {
          if (granularity) {
            // time column use formats based on granularity
            formatter = getTimeFormatterForGranularity(granularity);
          } else if (customFormat) {
            // other columns respect the column-specific format
            formatter = getTimeFormatter(customFormat);
          } else if (isNumeric(key, records)) {
            // if column is numeric values, it is considered a timestamp64
            formatter = getTimeFormatter(DATABASE_DATETIME);
          } else {
            // if no column-specific format, print cell as is
            formatter = getXAxisCategoryFormatter(true, chartLevel);
          }
        } else if (timeFormat) {
          formatter = getTimeFormatter(timeFormat);
        }
      } else if (isPercentMetric) {
        // percent metrics have a default format
        formatter = getNumberFormatter(numberFormat || PERCENT_3_POINT);
      } else if (isMetric || (isNumber && (numberFormat || currency))) {
        formatter = currency
          ? new CurrencyFormatter({
              d3Format: numberFormat,
              currency,
            })
          : getNumberFormatter(numberFormat);
      }

      const isAdditionalProductColumn = additionalProductLevelSet.has(key);

      return {
        key,
        label: factStar(
          isAdditionalProductColumn
            ? label
            : getXAxisCategoryFormatter(true, chartLevel)
              ? getXAxisCategoryFormatter(true, chartLevel)?.(label)
              : label,
        ),
        dataType,
        isNumeric: dataType === GenericDataType.Numeric,
        isMetric,
        isPercentMetric,
        formatter: isAdditionalProductColumn
          ? getXAxisCategoryFormatter(true, { type: 'short' })
          : formatter || getXAxisCategoryFormatter(true, chartLevel),
        config,
      };
    });
  return [metrics, percentMetrics, columns, chartLevel] as [
    typeof metrics,
    typeof percentMetrics,
    typeof columns,
    typeof chartLevel,
  ];
};

/**
 * Automatically set page size based on number of cells.
 */
const getPageSize = (
  pageSize: number | string | null | undefined,
  numRecords: number,
  numColumns: number,
) => {
  if (typeof pageSize === 'number') {
    // NaN is also has typeof === 'number'
    return pageSize || 0;
  }
  if (typeof pageSize === 'string') {
    return Number(pageSize) || 0;
  }
  // when pageSize not set, automatically add pagination if too many records
  return numRecords * numColumns > 5000 ? 200 : 0;
};

const defaultServerPaginationData = {};
const defaultColorFormatters = [] as ColorFormatters;
const formatTooltipOriginalValue = (value: number) =>
  new Intl.NumberFormat('en-US', {
    useGrouping: true,
    maximumFractionDigits: 20,
  }).format(value);

const getTooltipFormatter = (format?: string) => {
  const effectiveFormat = format || '~g';
  if (effectiveFormat === '~g') {
    return formatTooltipOriginalValue;
  }
  return getNumberFormatter(effectiveFormat);
};

const transformProps = (
  chartProps: TableChartProps,
): TableChartTransformedProps => {
  const {
    height,
    width,
    rawFormData: formData,
    queriesData = [],
    filterState,
    ownState: serverPaginationData,
    hooks: {
      onAddFilter: onChangeFilter,
      setDataMask = () => {},
      onContextMenu,
    },
    emitCrossFilters,
    selectedSelectors = {
      genre: ['Misc|<--|some text', 'Action', 'Shooter', 'Sports', 'Racing'],
    },
  } = chartProps;

  const {
    align_pn: alignPositiveNegative = true,
    color_pn: colorPositiveNegative = true,
    show_cell_bars: showCellBars = true,
    include_search: includeSearch = false,
    page_length: pageLength,
    server_pagination: serverPagination = false,
    server_page_length: serverPageLength = 10,
    order_desc: sortDesc = false,
    query_mode: queryMode,
    show_totals: showTotals,
    conditional_formatting: conditionalFormatting,
    allow_rearrange_columns: allowRearrangeColumns,
    pin_first_row: pinFirstRow,
    exclude_pinned_row_from_histogram: excludePinnedRowFromHistogram = false,
    pin_first_col: pinFirstCol,
    disable_line_wrap: disableLineWrap,
    groupby = [],
    all_columns: allColumns = [],
    colsToDrop = [],
    column_index_config: columnIndexConfig = [],
    table_value_format: tableValueFormat,
    table_tooltip_value_format: tableTooltipValueFormat,
    show_product_attribute_columns: showProductAttributeColumns = false,
    additional_product_levels: additionalProductLevels = [],
    additional_soft_chars: additionalSoftChars = [],
  } = formData;

  const { chartLevel } = formData.customizeOptions?.lastNOptions || {
    chartLevel: undefined,
  };

  const timeGrain = extractTimegrain(formData);

  const [metrics, percentMetrics, columns] = processColumns(
    chartProps,
    chartLevel,
  );

  let baseQuery;
  let countQuery;
  let totalQuery;
  let rowCount;
  if (serverPagination) {
    [baseQuery, countQuery, totalQuery] = queriesData;
    rowCount = (countQuery?.data?.[0]?.rowcount as number) ?? 0;
  } else {
    [baseQuery, totalQuery] = queriesData;
    rowCount = baseQuery?.rowcount ?? 0;
  }
  let data = processDataRecords(baseQuery?.data, columns);
  const totals =
    showTotals && queryMode === QueryMode.Aggregate
      ? totalQuery?.data[0]
      : undefined;
  const columnColorFormatters =
    getColorFormatters(conditionalFormatting, data) ?? defaultColorFormatters;
  // 100% рынок/продукт (по колонкам рынка и продукта): Sort Descending
  // разворачивает только обычные строки, факт-лимит всегда оставляет
  // 100%-строки — они занимают первые из N мест. Сортировка по колонке
  // (по умолчанию и кликом) сортирует их наравне со всеми
  const totalsRank = createTotalsMatcher({ formData })?.rank ?? null;
  const totalsKeys = totalsRank
    ? getTotalsDimensionKeys([
        ...ensureIsArray(groupby),
        ...ensureIsArray(allColumns),
      ])
    : [];
  const rowTotalsRank =
    totalsRank && totalsKeys.length
      ? (row: DataRecord) => totalsRank(totalsKeys.map(key => row[key]))
      : null;
  if (sortDesc) {
    data = reverseRowsKeepingTotals(
      data,
      totalsKeys,
      rowTotalsRank ? totalsRank : null,
    );
  }
  const factRowLimit = getFactLimit(formData);
  if (factRowLimit && rowTotalsRank && !serverPagination) {
    // DataTable режет первые N строк ещё раз — после отбора это ничего не меняет
    data = limitKeepingTotals(data, factRowLimit, rowTotalsRank);
  }

  // При подмене фактов, неправиль высчитывается тип колонки для фактов, поэтому ручками меняем тип колонки на числовой (для корректной сортировки)
  columns.forEach(column => {
    const isFact = formData?.customizeOptions?.externalCodes?.some(
      code => code.sdesc_ru === column.key,
    );
    if (isFact) {
      column.isMetric = true;
      column.isNumeric = true;
      column.dataType = GenericDataType.Numeric;
    }
    if (formData.useGroups && column.label === 'fulldesc') {
      column.label = t('Segment');
    }
  });

  return {
    height,
    width,
    isRawRecords: queryMode === QueryMode.Raw,
    data,
    totals,
    // columns: colsToDrop
    //   ? columns.filter((_, index) => !colsToDrop.includes(index + 1))
    //   : columns,
    columns,
    columnIndexConfig,
    showProductAttributeColumns,
    additionalProductLevels,
    additionalSoftChars,
    serverPagination,
    metrics,
    percentMetrics,
    serverPaginationData: serverPagination
      ? serverPaginationData
      : defaultServerPaginationData,
    setDataMask,
    alignPositiveNegative,
    colorPositiveNegative,
    showCellBars,
    sortDesc,
    includeSearch,
    rowCount,
    pageSize: serverPagination
      ? serverPageLength
      : getPageSize(pageLength, data.length, columns.length),
    filters: filterState.filters,
    emitCrossFilters,
    onChangeFilter,
    columnColorFormatters,
    timeGrain,
    allowRearrangeColumns,
    pinFirstRow,
    excludePinnedRowFromHistogram,
    pinFirstCol,
    disableLineWrap,
    onContextMenu,
    tableValueFormatter: getNumberFormatter(tableValueFormat || ''),
    tableTooltipFormatter: getTooltipFormatter(tableTooltipValueFormat),
    sliceId: formData.slice_id,
    vizType: formData.viz_type,
    factRowLimit,
  };
};

export default transformProps;
