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
  ChartProps,
  createTotalsMatcher,
  DataRecord,
  ensureIsArray,
  extractTimegrain,
  findInCols,
  formatFulldesc,
  GenericDataType,
  getStarredFactLabels,
  getTimeFormatter,
  getTimeFormatterForGranularity,
  getXAxisCategoryFormatter,
  QueryFormData,
  reverseRowsKeepingTotals,
  smartDateFormatter,
  TimeFormats,
  getFactLimit,
} from '@superset-ui/core';
import { getColorFormatters } from '@superset-ui/chart-controls';
import { DateFormatter } from '../types';

const { DATABASE_DATETIME } = TimeFormats;

const PROD_NAME = 'fulldesc';
const MKT_NAME = 'mkt_name';

function isNumeric(key: string, data: DataRecord[] = []) {
  return data.every(
    record =>
      record[key] === null ||
      record[key] === undefined ||
      typeof record[key] === 'number',
  );
}

export default function transformProps(chartProps: ChartProps<QueryFormData>) {
  /**
   * This function is called after a successful response has been
   * received from the chart data endpoint, and is used to transform
   * the incoming data prior to being sent to the Visualization.
   *
   * The transformProps function is also quite useful to return
   * additional/modified props to your data viz component. The formData
   * can also be accessed from your PivotTableChart.tsx file, but
   * doing supplying custom props here is often handy for integrating third
   * party libraries that rely on specific props.
   *
   * A description of properties in `chartProps`:
   * - `height`, `width`: the height/width of the DOM element in which
   *   the chart is located
   * - `formData`: the chart data request payload that was sent to the
   *   backend.
   * - `queriesData`: the chart data response payload that was received
   *   from the backend. Some notable properties of `queriesData`:
   *   - `data`: an array with data, each row with an object mapping
   *     the column/alias to its value. Example:
   *     `[{ col1: 'abc', metric1: 10 }, { col1: 'xyz', metric1: 20 }]`
   *   - `rowcount`: the number of rows in `data`
   *   - `query`: the query that was issued.
   *
   * Please note: the transformProps function gets cached when the
   * application loads. When making changes to the `transformProps`
   * function during development with hot reloading, changes won't
   * be seen until restarting the development server.
   */
  const {
    width,
    height,
    queriesData,
    formData,
    rawFormData,
    hooks: { setDataMask = () => {}, onContextMenu },
    filterState,
    datasource: { verboseMap = {}, columnFormats = {}, currencyFormats = {} },
    emitCrossFilters,
    selectedSelectors = {
      // selectedProducts: ['Activision'],
      // selectedProducts100: ['Ubisoft'],
      selectedMarkets100: ['Activision'],
      selectedMarkets: ['Ubisoft'],
    },
  } = chartProps;
  const { colnames, coltypes } = queriesData[0];
  // Never mutate queriesData in place — ChartRenderer reuses the same cloned
  // payload across re-renders (context menu, etc.), and data.push() would
  // accumulate phantom pivot columns on every transformProps call.
  const sourceData = queriesData[0].data || [];
  let data = sourceData;
  const { data: noPeriodData = [] } = queriesData[1] || {};

  const addNullData = formData.addNullData || false;

  const fd: any = formData;
  const showProductAttributeColumns = Boolean(
    fd.showProductAttributeColumns ?? fd.show_product_attribute_columns,
  );
  const additionalProductLevels: string[] = Array.isArray(
    fd.additionalProductLevels ?? fd.additional_product_levels,
  )
    ? fd.additionalProductLevels ?? fd.additional_product_levels
    : [];
  const additionalSoftChars: string[] = Array.isArray(
    fd.additionalSoftChars ?? fd.additional_soft_chars,
  )
    ? fd.additionalSoftChars ?? fd.additional_soft_chars
    : [];

  const sortKeys = {
    market: MKT_NAME,
    product: PROD_NAME,
  };

  formData.groupbyRows?.map(row => {
    if (row.sqlExpression) {
      if (row.sqlExpression.includes(MKT_NAME)) {
        sortKeys.market = row.label;
      } else if (row.sqlExpression.includes(PROD_NAME)) {
        sortKeys.product = row.label;
      }
    }
  });
  formData.groupbyColumns?.map(column => {
    if (column.sqlExpression) {
      if (column.sqlExpression.includes(MKT_NAME)) {
        sortKeys.market = column.label;
      } else if (column.sqlExpression.includes(PROD_NAME)) {
        sortKeys.product = column.label;
      }
    }
  });

  // if (addNullData) {
  //   const coordinateKeys = {
  //     product:
  //       formData.groupbyRows[0]?.label || formData.groupbyRows[0] || 'prod_tag',
  //     market:
  //       formData.groupbyColumns[0]?.label ||
  //       formData.groupbyColumns[0] ||
  //       'mkt_tag',
  //     periodTypes: {
  //       current: '_CUR',
  //       previous: '_COMP',
  //     },
  //   };

  //   const currentItemsMap = new Map<string, any>();
  //   const keys = Object.keys(data[0]);

  //   let selectedMarkets100 = [];
  //   let selectedMarkets = [];

  //   data.forEach(inner => {
  //     const product = inner[coordinateKeys.product] || '';
  //     const market = inner[coordinateKeys.market] || '';
  //     currentItemsMap.set(`${product}|||${market}`, inner);

  //     if (
  //       formatFulldesc(inner[coordinateKeys.market]) ===
  //       selectedSelectors.selectedMarkets100[0]
  //     ) {
  //       selectedMarkets100.push(inner[coordinateKeys.market]);
  //     } else {
  //       selectedMarkets.push(inner[coordinateKeys.market]);
  //     }
  //   });

  //   // const { selectedMarkets100 = [], selectedMarkets = [] } = selectedSelectors;

  //   const productsIn100Market = new Set(
  //     data
  //       .filter(item => selectedMarkets100[0] === item[coordinateKeys.market])
  //       .map(item => item[coordinateKeys.product]),
  //   );
  //   const addititons = [];

  //   selectedMarkets.forEach(market => {
  //     productsIn100Market.forEach(product => {
  //       if (!currentItemsMap.has(`${product}|||${market}`)) {
  //         const newItem = {
  //           ...keys.reduce((acc, key) => {
  //             acc[key] = 0;
  //             return acc;
  //           }, {}),
  //           [coordinateKeys.product]: product,
  //           [coordinateKeys.market]: market,
  //         };
  //         addititons.push(newItem);
  //       }
  //     });
  //   });

  //   data.push(...addititons);
  // }

  if (addNullData) {
    // BYOD can place product/market on either axis — resolve by sqlExpression,
    // not by assuming rows[0]=product and columns[0]=market.
    const allGroupby = [
      ...ensureIsArray(formData.groupbyRows),
      ...ensureIsArray(formData.groupbyColumns),
    ];
    const labelFor = (
      predicate: (sql: string) => boolean,
      fallback: string,
    ) => {
      const match = allGroupby.find(
        (col: any) =>
          typeof col?.sqlExpression === 'string' &&
          predicate(col.sqlExpression),
      );
      return match?.label || match || fallback;
    };
    const coordinateKeys = {
      product: labelFor(
        sql => sql.includes(PROD_NAME) || sql.includes('prod_tag'),
        formData.groupbyRows?.[0]?.label ||
          formData.groupbyRows?.[0] ||
          'prod_tag',
      ),
      market: labelFor(
        sql => sql.includes(MKT_NAME) || sql.includes('mkt_tag'),
        formData.groupbyColumns?.[0]?.label ||
          formData.groupbyColumns?.[0] ||
          'mkt_tag',
      ),
      periodTypes: {
        current: '_CUR',
        previous: '_COMP',
      },
    };

    if (sourceData.length) {
      // Copy so pushes never mutate ChartRenderer's mutableQueriesResponse.
      data = [...sourceData];
      const currentItemsMap = new Map<string, true>();
      const keys = Object.keys(data[0]);
      const attributeKeys = showProductAttributeColumns
        ? [...additionalProductLevels, ...additionalSoftChars].filter(level =>
            keys.includes(level),
          )
        : [];
      const zeroItemBase = Object.fromEntries(
        keys
          .filter(
            key =>
              key !== coordinateKeys.market &&
              key !== coordinateKeys.product &&
              !attributeKeys.includes(key),
          )
          .map(key => [key, 0]),
      );

      const selectedMarket100Name = (
        selectedSelectors as { selectedMarkets100?: string[] }
      ).selectedMarkets100?.[0];

      const productsIn100Market = new Set<unknown>();
      const selectedMarkets = new Set<unknown>();
      const productAttributes = new Map<unknown, DataRecord>();

      data.forEach((inner: DataRecord) => {
        const product = inner[coordinateKeys.product] || '';
        const market = inner[coordinateKeys.market] || '';
        currentItemsMap.set(`${product}|||${market}`, true);

        if (attributeKeys.length && !productAttributes.has(product)) {
          productAttributes.set(
            product,
            Object.fromEntries(
              attributeKeys.map(level => [level, inner[level]]),
            ),
          );
        }

        if (
          selectedMarket100Name &&
          formatFulldesc(String(market)) === selectedMarket100Name
        ) {
          productsIn100Market.add(product);
          return;
        }

        selectedMarkets.add(market);
      });

      const addititons: DataRecord[] = [];
      selectedMarkets.forEach(market => {
        productsIn100Market.forEach(product => {
          const compositeKey = `${product}|||${market}`;
          if (!currentItemsMap.has(compositeKey)) {
            currentItemsMap.set(compositeKey, true);
            addititons.push({
              [coordinateKeys.product]: product,
              [coordinateKeys.market]: market,
              ...zeroItemBase,
              ...(productAttributes.get(product) ?? {}),
            });
          }
        });
      });

      if (addititons.length) {
        data = data.concat(addititons);
      }
    }
  }
  const {
    groupbyRows,
    groupbyColumns,
    metrics,
    tableRenderer,
    colOrder,
    rowOrder,
    aggregateFunction,
    transposePivot,
    combineMetric,
    pinFirstRow,
    excludePinnedRowFromHistogram,
    pinFirstCol,
    rowSubtotalPosition,
    colSubtotalPosition,
    colTotals,
    colSubTotals,
    rowTotals,
    rowSubTotals,
    valueFormat,
    tooltipValueFormat,
    dateFormat,
    metricsLayout,
    conditionalFormatting,
    timeGrainSqla,
    currencyFormat,
    orderDesc,
    customPageSize,
    showNulls,
    useTwoMetrics,
    useForProducts,
    dropMetricsCount,
    useShowNewItems,
    useShowMissingItems,
    colsToDrop,
    columnIndexConfig,
    textColumnIndexConfig,
    rotateHeadersStartIndex,
    disableLineWrap,
  } = formData;

  const { selectedFilters } = filterState;
  const { slice_id: sliceId, viz_type: vizType } = rawFormData;
  const granularity = extractTimegrain(rawFormData);

  const { chartLevel } = formData.customizeOptions?.lastNOptions || {
    chartLevel: undefined,
  };

  const dateFormatters = colnames
    // .filter(
    //   (colname: string, index: number) =>
    //     coltypes[index] === GenericDataType.Temporal,
    // )
    .reduce(
      (
        acc: Record<string, DateFormatter | undefined>,
        temporalColname: string,
      ) => {
        if (
          coltypes[colnames.indexOf(temporalColname)] !==
          GenericDataType.Temporal
        ) {
          acc[temporalColname] = (v: string) =>
            getXAxisCategoryFormatter(true, chartLevel)(v);
          return acc;
        }

        let formatter: DateFormatter | undefined;
        if (dateFormat === smartDateFormatter.id) {
          if (granularity) {
            // time column use formats based on granularity
            formatter = getTimeFormatterForGranularity(granularity);
          } else if (isNumeric(temporalColname, data)) {
            formatter = getTimeFormatter(DATABASE_DATETIME);
          } else {
            // if no column-specific format, print cell as is
            formatter = String;
          }
        } else if (dateFormat) {
          formatter = getTimeFormatter(dateFormat);
        }
        if (formatter) {
          acc[temporalColname] = formatter;
        }
        return acc;
      },
      {},
    );
  const metricColorFormatters = getColorFormatters(conditionalFormatting, data);

  // 100% рынок/продукт в строках сводной: Sort Descending разворачивает только
  // обычные строки, факт-лимит всегда их оставляет. Сортировка по колонке
  // (автосортировка, настройка колонок, клик) сортирует их наравне со всеми
  const totalsRank =
    createTotalsMatcher({ formData: rawFormData })?.rank ?? null;
  const groupbyRowLabels = (groupbyRows || []).map((row: any) =>
    typeof row === 'string' ? row : row?.label,
  );
  const rowTotalsKeys = totalsRank
    ? [sortKeys.market, sortKeys.product].filter(key =>
        groupbyRowLabels.includes(key),
      )
    : [];
  const rowTotalsRank =
    totalsRank && rowTotalsKeys.length
      ? (record: DataRecord) =>
          totalsRank(rowTotalsKeys.map(key => record[key]))
      : null;

  let newData = findInCols(data, selectedSelectors);
  if (orderDesc) {
    newData = reverseRowsKeepingTotals(
      data,
      rowTotalsKeys,
      rowTotalsRank ? totalsRank : null,
    );
  }

  const extendedGroupbyRows =
    showProductAttributeColumns &&
    additionalProductLevels.length + additionalSoftChars.length > 0
      ? [
          ...(groupbyRows || []),
          ...additionalProductLevels,
          ...additionalSoftChars,
        ]
      : groupbyRows;

  if (
    showProductAttributeColumns &&
    additionalProductLevels.length + additionalSoftChars.length > 0
  ) {
    const normalizeLevelValue = (v: any) =>
      v == null ? '' : formatFulldesc(String(v), { type: 'short' });

    [data, newData].forEach(arr => {
      if (!Array.isArray(arr)) return;
      arr.forEach((row: any) => {
        [...additionalProductLevels, ...additionalSoftChars].forEach(level => {
          if (level in row) {
            row[level] = normalizeLevelValue(row[level]);
          } else {
            row[level] = '';
          }
        });
      });
    });
  }

  if (showProductAttributeColumns) {
    // eslint-disable-next-line no-console
    console.log('[NIQ-876 transformProps]', {
      additionalProductLevels,
      additionalProductAttributesLen: Array.isArray(
        fd.additionalProductAttributes ?? fd.additional_product_attributes,
      )
        ? (fd.additionalProductAttributes ?? fd.additional_product_attributes)
            .length
        : null,
      originalGroupbyRows: groupbyRows,
      extendedGroupbyRows,
      sampleDataKeys: data && data[0] ? Object.keys(data[0]) : null,
    });
  }
  console.log(data, newData);

  return {
    customPageSize,
    width,
    height,
    data: formData.seriesLimitMetric ? data : newData,
    noPeriodData,
    groupbyRows: extendedGroupbyRows,
    groupbyColumns,
    metrics,
    tableRenderer,
    colOrder,
    rowOrder,
    aggregateFunction,
    transposePivot,
    combineMetric,
    pinFirstRow,
    excludePinnedRowFromHistogram,
    pinFirstCol,
    rowSubtotalPosition,
    colSubtotalPosition,
    colTotals,
    colSubTotals,
    rowTotals,
    rowSubTotals,
    valueFormat,
    tooltipValueFormat,
    currencyFormat,
    emitCrossFilters,
    setDataMask,
    selectedFilters,
    verboseMap,
    columnFormats,
    currencyFormats,
    metricsLayout,
    metricColorFormatters,
    dateFormatters,
    onContextMenu,
    timeGrainSqla,
    selectedSelectors,
    orderDesc,
    showNulls,
    useTwoMetrics,
    useForProducts,
    dropMetricsCount,
    useShowNewItems,
    useShowMissingItems,
    colsToDrop,
    columnIndexConfig,
    textColumnIndexConfig,
    rotateHeadersStartIndex,
    disableLineWrap,
    sliceId,
    vizType,
    sortKeys,
    // Подписи фактов из estimatedFacts - звёздочку навешивает PivotTableChart,
    // там же в области видимости METRIC_KEY (ось «Метрика» не входит в colnames)
    starredFactLabels: Array.from(
      getStarredFactLabels(
        (queriesData[0] as any)?.estimatedFacts,
        formData.customizeOptions?.externalCodes,
      ),
    ),
    factRowLimit: getFactLimit(formData),
    totalsRank: rowTotalsRank ? totalsRank : null,
    rowTotalsRank,
  };
}
