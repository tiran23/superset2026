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
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDispatch } from 'react-redux';
import { MinusSquareOutlined, PlusSquareOutlined } from '@ant-design/icons';
import {
  AdhocMetric,
  BinaryQueryObjectFilterClause,
  CurrencyFormatter,
  DataRecordValue,
  FeatureFlag,
  getColumnLabel,
  getNumberFormatter,
  getSelectedText,
  isAdhocColumn,
  isFeatureEnabled,
  isPhysicalColumn,
  makeFactStarDecorator,
  NumberFormatter,
  styled,
  t,
  useTheme,
  applyFactLimitsToPivotRows,
  filterHitParadeRows,
  findMarket100,
} from '@superset-ui/core';
import { setChartSetting } from 'src/dashboard/reducers/customizeSlice';
import { aggregatorTemplates, PivotTable, sortAs } from './react-pivottable';
import {
  FilterType,
  MetricsLayoutEnum,
  PivotTableProps,
  PivotTableStylesProps,
  SelectedFiltersType,
} from './types';
import { sortPivotData } from './utils';
import { buildHistogramMaxValues, HistogramMaxValues } from './histogram';
import getScrollBarSize from '../../../plugin-chart-table/src/DataTable/utils/getScrollBarSize';

const Styles = styled.div<PivotTableStylesProps>`
  ${({ height, width, margin }) => `
      margin: ${margin}px;
      height: ${height - margin * 2}px;
      width: ${
        typeof width === 'string' ? parseInt(width, 10) : width - margin * 2
      }px;
 `}
`;

const PivotTableWrapper = styled.div`
  height: 100%;
  max-width: inherit;
  overflow: auto;
`;

const METRIC_KEY = t('Metric');
const vals = ['value'];

const StyledPlusSquareOutlined = styled(PlusSquareOutlined)`
  stroke: ${({ theme }) => theme.colors.grayscale.light2};
  stroke-width: 16px;
`;

const StyledMinusSquareOutlined = styled(MinusSquareOutlined)`
  stroke: ${({ theme }) => theme.colors.grayscale.light2};
  stroke-width: 16px;
`;

const aggregatorsFactory = (formatter: NumberFormatter) => ({
  Count: aggregatorTemplates.count(formatter),
  'Count Unique Values': aggregatorTemplates.countUnique(formatter),
  'List Unique Values': aggregatorTemplates.listUnique(', ', formatter),
  Sum: aggregatorTemplates.sum(formatter),
  Average: aggregatorTemplates.average(formatter),
  Median: aggregatorTemplates.median(formatter),
  'Sample Variance': aggregatorTemplates.var(1, formatter),
  'Sample Standard Deviation': aggregatorTemplates.stdev(1, formatter),
  Minimum: aggregatorTemplates.min(formatter),
  Maximum: aggregatorTemplates.max(formatter),
  First: aggregatorTemplates.first(formatter),
  Last: aggregatorTemplates.last(formatter),
  'Sum as Fraction of Total': aggregatorTemplates.fractionOf(
    aggregatorTemplates.sum(),
    'total',
    formatter,
  ),
  'Sum as Fraction of Rows': aggregatorTemplates.fractionOf(
    aggregatorTemplates.sum(),
    'row',
    formatter,
  ),
  'Sum as Fraction of Columns': aggregatorTemplates.fractionOf(
    aggregatorTemplates.sum(),
    'col',
    formatter,
  ),
  'Count as Fraction of Total': aggregatorTemplates.fractionOf(
    aggregatorTemplates.count(),
    'total',
    formatter,
  ),
  'Count as Fraction of Rows': aggregatorTemplates.fractionOf(
    aggregatorTemplates.count(),
    'row',
    formatter,
  ),
  'Count as Fraction of Columns': aggregatorTemplates.fractionOf(
    aggregatorTemplates.count(),
    'col',
    formatter,
  ),
});

/* If you change this logic, please update the corresponding Python
 * function (https://github.com/apache/superset/blob/master/superset/charts/post_processing.py),
 * or reach out to @betodealmeida.
 */
export default function PivotTableChart(props: PivotTableProps) {
  const dispatch = useDispatch();
  const {
    data: unsortedData,
    height,
    width,
    groupbyRows: groupbyRowsRaw,
    groupbyColumns: groupbyColumnsRaw,
    metrics,
    colOrder,
    rowOrder,
    aggregateFunction,
    transposePivot,
    combineMetric,
    pinFirstRow,
    excludePinnedRowFromHistogram = false,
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
    pageSize,
    noPeriodData,
    showItems,
    showNulls,
    useTwoMetrics,
    useForProducts,
    dropMetricsCount,
    colsToDrop,
    columnIndexConfig,
    textColumnIndexConfig,
    disableLineWrap,
    sliceId,
    vizType,
    sortKeys,
    factRowLimit,
    starredFactLabels,
    rotateHeadersStartIndex,
    totalsRank,
    rowTotalsRank,
  } = props;

  const theme = useTheme();
  const defaultFormatter = useMemo(
    () =>
      currencyFormat?.symbol
        ? new CurrencyFormatter({
            currency: currencyFormat,
            d3Format: valueFormat,
          })
        : getNumberFormatter(valueFormat),
    [valueFormat, currencyFormat],
  );
  const formatTooltipOriginalValue = useCallback(
    (value: number) =>
      new Intl.NumberFormat('en-US', {
        useGrouping: true,
        maximumFractionDigits: 20,
      }).format(value),
    [],
  );

  // Звёздочка для фактов из estimatedFacts. Вешаем на dateFormatters, а не на
  // namesMapping: headerCellFormattedValue уходит и в видимый текст заголовка,
  // и в его native-тултип (title), а namesMapping читает только первый.
  // METRIC_KEY добавляем отдельно - оси «Метрика» нет в colnames, поэтому
  // transformProps форматтер для неё не строит.
  const starredDateFormatters = useMemo(() => {
    if (!starredFactLabels?.length) {
      return dateFormatters;
    }
    const factStar = makeFactStarDecorator(new Set(starredFactLabels));
    const withStar: typeof dateFormatters = {
      [METRIC_KEY]: (value: any) => factStar(value),
    };
    Object.entries(dateFormatters).forEach(([col, formatter]) => {
      // undefined сохраняем как есть: TableRenderers считает «есть функция»
      // за «использовать её результат» и иначе затрёт значение заголовка
      withStar[col] = formatter
        ? (value: any) => factStar(formatter(value))
        : formatter;
    });
    return withStar;
  }, [dateFormatters, starredFactLabels]);
  const defaultTooltipFormatter = useMemo(() => {
    const effectiveFormat = tooltipValueFormat || '~g';
    if (effectiveFormat === '~g') {
      return formatTooltipOriginalValue;
    }
    return getNumberFormatter(effectiveFormat);
  }, [formatTooltipOriginalValue, tooltipValueFormat]);

  const firstMetric = metrics.map((metric: string | AdhocMetric) =>
    typeof metric === 'string' ? metric : (metric.label as string),
  )[0];
  const secondMetric =
    metrics.map((metric: string | AdhocMetric) =>
      typeof metric === 'string' ? metric : (metric.label as string),
    )[1] || firstMetric;

  const firstColumn = groupbyColumnsRaw.map(getColumnLabel)[0];
  const firstRow = groupbyRowsRaw.map(getColumnLabel)[0];

  const toFind = useForProducts
    ? selectedSelectors.selectedProducts100?.[0]
    : selectedSelectors.selectedMarkets100?.[0];

  const market100 = useMemo(
    () => findMarket100(unsortedData, firstColumn, toFind),
    [unsortedData],
  );
  const hasColumnIndexDefaultSort = useMemo(
    () =>
      (columnIndexConfig ?? []).some(
        config => config.defaultSort === 'asc' || config.defaultSort === 'desc',
      ),
    [columnIndexConfig],
  );

  const [selectedSort, setSelectedSort] = useState<
    | undefined
    | {
        columnValue: string;
        columnName: string;
        sortOrder: 'desc' | 'asc';
        metricName: string;
      }
  >(
    !hasColumnIndexDefaultSort && firstColumn && market100 && firstMetric
      ? {
          columnName: firstColumn,
          columnValue: market100,
          sortOrder: 'desc',
          metricName: firstMetric,
        }
      : undefined,
  );
  const defaultSortResolvedRef = useRef(false);

  const defaultSortDispatched = useRef(false);
  useEffect(() => {
    if (
      !hasColumnIndexDefaultSort &&
      !defaultSortDispatched.current &&
      sliceId &&
      firstColumn &&
      market100 &&
      firstMetric
    ) {
      defaultSortDispatched.current = true;
      dispatch(
        setChartSetting({
          sliceId,
          vizType: vizType || 'custom_pivot_table',
          settings: {
            sortColumns: [
              {
                column: firstMetric,
                order: 'desc',
                columnName: firstColumn,
                columnValue: String(market100),
              },
            ],
          },
          immediate: true,
        }),
      );
    }
  }, [
    hasColumnIndexDefaultSort,
    sliceId,
    firstColumn,
    market100,
    firstMetric,
    vizType,
    dispatch,
  ]);

  const customFormatsArray = useMemo(
    () =>
      Array.from(
        new Set([
          ...Object.keys(columnFormats || {}),
          ...Object.keys(currencyFormats || {}),
        ]),
      ).map(metricName => [
        metricName,
        columnFormats[metricName] || valueFormat,
        currencyFormats[metricName] || currencyFormat,
      ]),
    [columnFormats, currencyFormat, currencyFormats, valueFormat],
  );

  const hasCustomMetricFormatters = customFormatsArray.length > 0;

  const metricFormatters = useMemo(
    () =>
      hasCustomMetricFormatters
        ? {
            [METRIC_KEY]: Object.fromEntries(
              customFormatsArray.map(([metric, d3Format, currency]) => [
                metric,
                currency
                  ? new CurrencyFormatter({
                      currency,
                      d3Format,
                    })
                  : getNumberFormatter(d3Format),
              ]),
            ),
          }
        : undefined,
    [customFormatsArray, hasCustomMetricFormatters],
  );

  const metricNames = useMemo(
    () =>
      metrics.map((metric: string | AdhocMetric) =>
        typeof metric === 'string' ? metric : (metric.label as string),
      ),
    [metrics],
  );

  if (showNulls) {
    unsortedData.forEach(item => {
      Object.keys(item).forEach(key => {
        if (metricNames.includes(key)) {
          item[key] = item[key] ? item[key] : 0;
        }
      });
      return item;
    });
    noPeriodData.forEach(item => {
      Object.keys(item).forEach(key => {
        if (metricNames.includes(key)) {
          item[key] = item[key] ? item[key] : 0;
        }
      });
      return item;
    });
  }

  const unpivotedData = useMemo(() => {
    const start = Date.now();

    const data = filterHitParadeRows(unsortedData, noPeriodData, {
      ...showItems,
      firstColumn,
      firstRow,
      firstMetric,
      secondMetric,
      useTwoMetrics,
      market100,
    });

    const setData = [...new Set(data)];

    // Limit by original ranking first, then sort only within that top-N set.
    const rowGroupKeys = groupbyRowsRaw.map(getColumnLabel);
    const limitedData = applyFactLimitsToPivotRows(
      setData,
      factRowLimit,
      rowGroupKeys,
      rowTotalsRank,
    );
    const sortedData = sortPivotData(
      limitedData,
      selectedSort?.columnName,
      selectedSort?.metricName,
      selectedSort?.columnValue,
      selectedSort?.sortOrder,
    );
    const limitedSourceData = (selectedSort ? sortedData : limitedData) || [];
    const resultData: Record<string, any>[] = [];

    for (const record of limitedSourceData) {
      for (const name of metricNames) {
        const value = record[name];
        if (value !== null && value !== undefined) {
          resultData.push({
            ...record,
            [METRIC_KEY]: name,
            value,
          });
        }
      }
    }

    const end = Date.now();
    console.log(`[unpivotedData] Time: ${end - start}ms`);

    return resultData;
  }, [
    unsortedData,
    metricNames,
    selectedSort,
    showItems,
    factRowLimit,
    groupbyRowsRaw,
    rowTotalsRank,
  ]);

  const groupbyRows = useMemo(
    () => groupbyRowsRaw.map(getColumnLabel),
    [groupbyRowsRaw],
  );
  const groupbyColumns = useMemo(
    () => groupbyColumnsRaw.map(getColumnLabel),
    [groupbyColumnsRaw],
  );

  const maxValuesMap = useMemo(() => {
    const start = Date.now();
    const valuesMap = buildHistogramMaxValues(unsortedData, {
      metricNames,
      metricKey: METRIC_KEY,
      groupbyColumns,
      combineMetric,
    });
    const end = Date.now();
    console.log(`[maxValuesMap] Time: ${end - start}ms`);

    return valuesMap;
  }, [unsortedData, metricNames, groupbyColumns, combineMetric]);

  const sorters = useMemo(
    () => ({
      [METRIC_KEY]: sortAs(metricNames),
    }),
    [metricNames],
  );

  const [rows, cols] = useMemo(() => {
    let [rows_, cols_] = transposePivot
      ? [groupbyColumns, groupbyRows]
      : [groupbyRows, groupbyColumns];

    if (metricsLayout === MetricsLayoutEnum.ROWS) {
      rows_ = combineMetric ? [...rows_, METRIC_KEY] : [METRIC_KEY, ...rows_];
    } else {
      cols_ = combineMetric ? [...cols_, METRIC_KEY] : [METRIC_KEY, ...cols_];
    }
    return [rows_, cols_];
  }, [
    combineMetric,
    groupbyColumns,
    groupbyRows,
    metricsLayout,
    transposePivot,
  ]);

  // шкала без закреплённой строки: какая строка закреплена, знает только рендерер,
  // поэтому отдаём ему функцию; результат кэшируется по ключу строки
  const getMaxValuesMapWithoutRow = useMemo(() => {
    const cache = new Map<string, HistogramMaxValues>();
    return (rowKey: DataRecordValue[]) => {
      const cacheKey = JSON.stringify(rowKey);
      let valuesMap = cache.get(cacheKey);
      if (!valuesMap) {
        valuesMap = buildHistogramMaxValues(unsortedData, {
          metricNames,
          metricKey: METRIC_KEY,
          groupbyColumns,
          combineMetric,
          excludedRow: { attrs: rows, rowKey },
        });
        cache.set(cacheKey, valuesMap);
      }
      return valuesMap;
    };
  }, [unsortedData, metricNames, groupbyColumns, combineMetric, rows]);

  const handleChange = useCallback(
    (filters: SelectedFiltersType) => {
      const filterKeys = Object.keys(filters);
      const groupby = [...groupbyRowsRaw, ...groupbyColumnsRaw];
      setDataMask({
        extraFormData: {
          filters:
            filterKeys.length === 0
              ? undefined
              : filterKeys.map(key => {
                  const val = filters?.[key];
                  const col =
                    groupby.find(item => {
                      if (isPhysicalColumn(item)) {
                        return item === key;
                      }
                      if (isAdhocColumn(item)) {
                        return item.label === key;
                      }
                      return false;
                    }) ?? '';
                  if (val === null || val === undefined)
                    return {
                      col,
                      op: 'IS NULL',
                    };
                  return {
                    col,
                    op: 'IN',
                    val: val as (string | number | boolean)[],
                  };
                }),
        },
        filterState: {
          value:
            filters && Object.keys(filters).length
              ? Object.values(filters)
              : null,
          selectedFilters:
            filters && Object.keys(filters).length ? filters : null,
        },
      });
    },
    [groupbyColumnsRaw, groupbyRowsRaw, setDataMask],
  );

  const getCrossFilterDataMask = useCallback(
    (value: { [key: string]: string }) => {
      const isActiveFilterValue = (key: string, val: DataRecordValue) =>
        !!selectedFilters && selectedFilters[key]?.includes(val);

      if (!value) {
        return undefined;
      }

      const [key, val] = Object.entries(value)[0];
      let values = { ...selectedFilters };
      if (isActiveFilterValue(key, val)) {
        values = {};
      } else {
        values = { [key]: [val] };
      }

      const filterKeys = Object.keys(values);
      const groupby = [...groupbyRowsRaw, ...groupbyColumnsRaw];
      return {
        dataMask: {
          extraFormData: {
            filters:
              filterKeys.length === 0
                ? undefined
                : filterKeys.map(key => {
                    const val = values?.[key];
                    const col =
                      groupby.find(item => {
                        if (isPhysicalColumn(item)) {
                          return item === key;
                        }
                        if (isAdhocColumn(item)) {
                          return item.label === key;
                        }
                        return false;
                      }) ?? '';
                    if (val === null || val === undefined)
                      return {
                        col,
                        op: 'IS NULL' as const,
                      };
                    return {
                      col,
                      op: 'IN' as const,
                      val: val as (string | number | boolean)[],
                    };
                  }),
          },
          filterState: {
            value:
              values && Object.keys(values).length
                ? Object.values(values)
                : null,
            selectedFilters:
              values && Object.keys(values).length ? values : null,
          },
        },
        isCurrentValueSelected: isActiveFilterValue(key, val),
      };
    },
    [groupbyColumnsRaw, groupbyRowsRaw, selectedFilters],
  );

  const toggleFilter = useCallback(
    (
      e: MouseEvent,
      value: string,
      filters: FilterType,
      pivotData: Record<string, any>,
      isSubtotal: boolean,
      isGrandTotal: boolean,
    ) => {
      if (
        filters &&
        Object.prototype.hasOwnProperty.call(filters, METRIC_KEY)
      ) {
        const foundColName = Object.keys(filters).find(
          key => key !== METRIC_KEY,
        );
        const foundColValue = filters[foundColName];
        const foundMetricName = Object.keys(filters).find(
          key => key === METRIC_KEY,
        );
        const foundMetricValue = filters[foundMetricName];

        // Вычисляем новое значение сортировки до setState и dispatch
        const computeNextSort = (prev: typeof selectedSort) => {
          if (
            !prev ||
            prev.columnName !== foundColName ||
            prev.columnValue !== foundColValue ||
            prev.metricName !== foundMetricValue
          ) {
            return {
              columnName: foundColName,
              columnValue: foundColValue,
              sortOrder: 'desc' as const,
              metricName: foundMetricValue,
            };
          }
          if (prev.sortOrder === 'desc') {
            return { ...prev, sortOrder: 'asc' as const };
          }
          if (prev.sortOrder === 'asc') {
            return undefined;
          }
          return prev;
        };

        const nextSort = computeNextSort(selectedSort);
        setSelectedSort(nextSort);

        // Сохраняем состояние сортировки в customChartSettings
        if (sliceId) {
          dispatch(
            setChartSetting({
              sliceId,
              vizType: vizType || 'custom_pivot_table',
              settings: {
                sortColumns: nextSort
                  ? [
                      {
                        column: nextSort.metricName,
                        order: nextSort.sortOrder,
                        columnName: nextSort.columnName,
                        columnValue: nextSort.columnValue,
                      },
                    ]
                  : [],
              },
              immediate: true,
            }),
          );
        }

        return;
      }

      if (isSubtotal || isGrandTotal || !emitCrossFilters) {
        return;
      }

      // allow selecting text in a cell
      if (getSelectedText()) {
        return;
      }

      const isActiveFilterValue = (key: string, val: DataRecordValue) =>
        !!selectedFilters && selectedFilters[key]?.includes(val);

      const filtersCopy = { ...filters };
      delete filtersCopy[METRIC_KEY];

      const filtersEntries = Object.entries(filtersCopy);
      if (filtersEntries.length === 0) {
        return;
      }

      const [key, val] = filtersEntries[filtersEntries.length - 1];

      let updatedFilters = { ...(selectedFilters || {}) };
      // multi select
      // if (selectedFilters && isActiveFilterValue(key, val)) {
      //   updatedFilters[key] = selectedFilters[key].filter((x: DataRecordValue) => x !== val);
      // } else {
      //   updatedFilters[key] = [...(selectedFilters?.[key] || []), val];
      // }
      // single select
      if (selectedFilters && isActiveFilterValue(key, val)) {
        updatedFilters = {};
      } else {
        updatedFilters = {
          [key]: [val],
        };
      }
      if (
        Array.isArray(updatedFilters[key]) &&
        updatedFilters[key].length === 0
      ) {
        delete updatedFilters[key];
      }
      handleChange(updatedFilters);
    },
    [
      dispatch,
      emitCrossFilters,
      handleChange,
      selectedFilters,
      selectedSort,
      sliceId,
      vizType,
    ],
  );

  const handleResolveDefaultSort = useCallback(
    (nextSort: {
      columnValue: string;
      columnName: string;
      sortOrder: 'desc' | 'asc';
      metricName: string;
    }) => {
      if (defaultSortResolvedRef.current) {
        return;
      }
      defaultSortResolvedRef.current = true;
      setSelectedSort(nextSort);
      // Сохраняем состояние сортировки в customChartSettings
      if (sliceId) {
        dispatch(
          setChartSetting({
            sliceId,
            vizType: vizType || 'custom_pivot_table',
            settings: {
              sortColumns: nextSort
                ? [
                    {
                      column: nextSort.metricName,
                      order: nextSort.sortOrder,
                      columnName: nextSort.columnName,
                      columnValue: nextSort.columnValue,
                    },
                  ]
                : [],
            },
            immediate: true,
          }),
        );
      }
    },
    [sliceId],
  );

  const tableOptions = useMemo(
    () => ({
      clickRowHeaderCallback: toggleFilter,
      clickColumnHeaderCallback: toggleFilter,
      pinFirstRow,
      excludePinnedRowFromHistogram,
      pinFirstCol,
      disableLineWrap,
      colTotals,
      colSubTotals,
      rowTotals,
      rowSubTotals,
      highlightHeaderCellsOnHover:
        emitCrossFilters ||
        isFeatureEnabled(FeatureFlag.DrillBy) ||
        isFeatureEnabled(FeatureFlag.DrillToDetail),
      highlightedHeaderCells: selectedFilters,
      omittedHighlightHeaderGroups: [METRIC_KEY],
      cellColorFormatters: { [METRIC_KEY]: metricColorFormatters },
      dateFormatters: starredDateFormatters,
      defaultTooltipFormatter,
    }),
    [
      pinFirstRow,
      excludePinnedRowFromHistogram,
      pinFirstCol,
      disableLineWrap,
      colTotals,
      colSubTotals,
      starredDateFormatters,
      defaultTooltipFormatter,
      emitCrossFilters,
      metricColorFormatters,
      rowTotals,
      rowSubTotals,
      selectedFilters,
      toggleFilter,
    ],
  );

  const subtotalOptions = useMemo(
    () => ({
      colSubtotalDisplay: { displayOnTop: colSubtotalPosition },
      rowSubtotalDisplay: { displayOnTop: rowSubtotalPosition },
      arrowCollapsed: <StyledPlusSquareOutlined />,
      arrowExpanded: <StyledMinusSquareOutlined />,
    }),
    [colSubtotalPosition, rowSubtotalPosition],
  );

  const handleContextMenu = useCallback(
    (
      e: MouseEvent,
      colKey: (string | number | boolean)[] | undefined,
      rowKey: (string | number | boolean)[] | undefined,
      dataPoint: { [key: string]: string },
    ) => {
      if (onContextMenu) {
        e.preventDefault();
        e.stopPropagation();
        const drillToDetailFilters: BinaryQueryObjectFilterClause[] = [];
        if (colKey && colKey.length > 1) {
          colKey.forEach((val, i) => {
            const col = cols[i];
            const formatter = dateFormatters[col];
            const formattedVal = formatter?.(val as number) || String(val);
            if (i > 0) {
              drillToDetailFilters.push({
                col,
                op: '==',
                val,
                formattedVal,
                grain: formatter ? timeGrainSqla : undefined,
              });
            }
          });
        }
        if (rowKey) {
          rowKey.forEach((val, i) => {
            const col = rows[i];
            const formatter = dateFormatters[col];
            const formattedVal = formatter?.(val as number) || String(val);
            drillToDetailFilters.push({
              col,
              op: '==',
              val,
              formattedVal,
              grain: formatter ? timeGrainSqla : undefined,
            });
          });
        }

        onContextMenu(e.clientX, e.clientY, {
          drillToDetail: drillToDetailFilters,
          crossFilter: getCrossFilterDataMask(dataPoint),
          drillBy: dataPoint && {
            filters: [
              {
                col: Object.keys(dataPoint)[0],
                op: '==',
                val: Object.values(dataPoint)[0],
              },
            ],
            groupbyFieldName: rowKey ? 'groupbyRows' : 'groupbyColumns',
          },
        });
      }
    },
    [
      cols,
      dateFormatters,
      getCrossFilterDataMask,
      onContextMenu,
      rows,
      timeGrainSqla,
    ],
  );

  return (
    <Styles height={height} width={width} margin={theme.gridUnit * 4}>
      <PivotTableWrapper>
        <PivotTable
          // Remount when layout axes / metrics change so TableRenderer does
          // not keep collapsed columns / sort state from the previous shape
          // (BYOD slot moves, selector quantity, custom facts).
          key={[...rows, ...cols, ...vals].join('|')}
          data={unpivotedData}
          rows={rows}
          cols={cols}
          aggregatorsFactory={aggregatorsFactory}
          defaultFormatter={defaultFormatter}
          customFormatters={metricFormatters}
          aggregatorName={aggregateFunction}
          vals={vals}
          colOrder={colOrder}
          rowOrder={rowOrder}
          sorters={sorters}
          selectedSort={selectedSort}
          onResolveDefaultSort={handleResolveDefaultSort}
          maxValuesMap={maxValuesMap}
          getMaxValuesMapWithoutRow={getMaxValuesMapWithoutRow}
          tableOptions={tableOptions}
          subtotalOptions={subtotalOptions}
          namesMapping={verboseMap}
          onContextMenu={handleContextMenu}
          selectedSelectors={selectedSelectors}
          orderDesc={orderDesc}
          pageSize={pageSize}
          useForProducts={useForProducts}
          dropMetricsCount={dropMetricsCount}
          colsToDrop={colsToDrop}
          combineMetric={combineMetric}
          columnIndexConfig={columnIndexConfig}
          textColumnIndexConfig={textColumnIndexConfig}
          columnWidthOptions={{
            // Контейнер таблицы прокручивается по вертикали. Там, где полоса
            // прокрутки занимает место (Windows), она сужает видимую ширину,
            // и без вычета таблица уходит в горизонтальный скролл. На macOS
            // полосы накладываются поверх, getScrollBarSize() вернёт 0.
            availableWidth:
              (typeof width === 'number'
                ? width
                : parseInt(String(width), 10)) -
              theme.gridUnit * 4 * 2 -
              theme.gridUnit -
              getScrollBarSize(),
            fontSize: theme.typography.sizes.s,
            fontFamily: theme.typography.families.sansSerif,
            fontWeight: theme.typography.weights.normal,
            boldFontWeight: theme.typography.weights.bold,
            cellPadding: theme.gridUnit,
          }}
          sortKeys={sortKeys}
          rotateHeadersStartIndex={rotateHeadersStartIndex}
          totalsRank={totalsRank}
        />
      </PivotTableWrapper>
    </Styles>
  );
}
