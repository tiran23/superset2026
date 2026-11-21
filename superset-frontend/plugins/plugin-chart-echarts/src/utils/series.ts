/* eslint-disable no-underscore-dangle */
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
import { MetricsSeriesType, SortSeriesType } from '@superset-ui/chart-controls';
import {
  AxisType,
  ChartDataResponseResult,
  DataRecord,
  DataRecordValue,
  DTTM_ALIAS,
  ensureIsArray,
  findInCols,
  formatFulldesc,
  GenericDataType,
  LegendState,
  limitIndicesKeepingTotals,
  limitKeepingTotals,
  normalizeTimestamp,
  NumberFormats,
  NumberFormatter,
  pinTotalsFirst,
  reverseKeepingTotals,
  sortBySelector,
  SupersetTheme,
  t,
  TimeFormatter,
  TotalsRank,
  ValueFormatter,
} from '@superset-ui/core';
import { format, LegendComponentOption, SeriesOption } from 'echarts';
import { maxBy, meanBy, minBy, orderBy, sumBy } from 'lodash';
import {
  NULL_STRING,
  StackControlsValue,
  TIMESERIES_CONSTANTS,
} from '../constants';
import { defaultLegendPadding } from '../defaults';
import {
  EchartsTimeseriesSeriesType,
  LegendMode,
  LegendModeInput,
  LegendOrientation,
  LegendType,
  StackType,
} from '../types';

export function normalizeLegendMode(value: unknown): LegendMode {
  if (value === true || value === LegendMode.Shown) return LegendMode.Shown;
  if (value === LegendMode.Reserved) return LegendMode.Reserved;
  return LegendMode.Hidden;
}

export function isLegendShown(value: unknown): boolean {
  return normalizeLegendMode(value) !== LegendMode.Hidden;
}

export function isLegendReserved(value: unknown): boolean {
  return normalizeLegendMode(value) === LegendMode.Reserved;
}

function getReservedLegendOverrides(
  baseTextStyle?: LegendComponentOption['textStyle'],
): Partial<LegendComponentOption> {
  return {
    selectedMode: false,
    silent: true,
    itemStyle: { opacity: 0, borderColor: 'transparent' },
    lineStyle: { opacity: 0 },
    textStyle: { ...(baseTextStyle || {}), color: 'transparent' },
    inactiveColor: 'transparent',
    tooltip: { show: false },
    selector: false,
    pageIconColor: 'transparent',
    pageIconInactiveColor: 'transparent',
    pageTextStyle: { color: 'transparent' },
  } as unknown as Partial<LegendComponentOption>;
}

function isDefined<T>(value: T | undefined | null): boolean {
  return value !== undefined && value !== null;
}

export function extractDataTotalValues(
  data: DataRecord[],
  opts: {
    stack: StackType;
    percentageThreshold: number;
    xAxisCol: string;
    legendState?: LegendState;
  },
): {
  totalStackedValues: number[];
  thresholdValues: number[];
} {
  const totalStackedValues: number[] = [];
  const thresholdValues: number[] = [];
  const { stack, percentageThreshold, xAxisCol, legendState } = opts;
  if (stack) {
    data.forEach(datum => {
      const keys = Object.keys(datum).filter(curr => {
        if (curr === xAxisCol) {
          return false;
        }

        if (legendState && !legendState[curr]) {
          return false;
        }
        return true;
      });

      // сумма с плюсом и минусом для total
      const values = keys.reduce((prev, curr) => {
        const value = transformNumeric(datum[curr]) || 0;
        return prev + (value as number);
      }, 0);

      // сумма по модулю для расчета в фильтре "процентный порог"
      const absValues = keys.reduce((prev, curr) => {
        const value = transformNumeric(datum[curr]) || 0;
        return prev + Math.abs(value as number);
      }, 0);

      totalStackedValues.push(values);
      thresholdValues.push(((percentageThreshold || 0) / 100) * absValues);
    });
  }
  return {
    totalStackedValues,
    thresholdValues,
  };
}

function transformNumeric(value: any) {
  if (!value || typeof value === 'number') return value;
  const canBeNumber = !isNaN(value) && !isNaN(parseFloat(value));
  return canBeNumber ? +value : undefined;
}

/**
 * Visual stack edges for samesign stacking: positives grow up from 0,
 * negatives grow down. Algebraic total is not the label coordinate when
 * a bar mixes signs.
 */
export function extractStackedSignTotals(
  series: SeriesOption[],
  opts: {
    isHorizontal?: boolean;
    legendState?: LegendState;
  } = {},
): {
  positiveStackedValues: number[];
  negativeStackedValues: number[];
} {
  const { isHorizontal = false, legendState } = opts;
  const valueIndex = isHorizontal ? 0 : 1;
  const dataLength = ((series[0]?.data as unknown[]) || []).length;
  const positiveStackedValues = new Array(dataLength).fill(0);
  const negativeStackedValues = new Array(dataLength).fill(0);

  series.forEach(entry => {
    if (entry.id && legendState && !legendState[entry.id as string]) {
      return;
    }
    ((entry.data as unknown[]) || []).forEach((datum, dataIndex) => {
      const value = Array.isArray(datum) ? datum[valueIndex] : undefined;
      if (typeof value !== 'number') {
        return;
      }
      if (value > 0) {
        positiveStackedValues[dataIndex] += value;
      } else if (value < 0) {
        negativeStackedValues[dataIndex] += value;
      }
    });
  });

  return { positiveStackedValues, negativeStackedValues };
}

export function extractShowValueIndexes(
  series: SeriesOption[],
  opts: {
    stack: StackType;
    onlyTotal?: boolean;
    isHorizontal?: boolean;
    legendState?: LegendState;
  },
): number[] {
  const showValueIndexes: number[] = [];
  const { legendState, stack, isHorizontal, onlyTotal } = opts;
  if (stack) {
    series.forEach((entry, seriesIndex) => {
      const { data = [] } = entry;
      (data as [any, number][]).forEach((datum, dataIndex) => {
        if (entry.id && legendState && !legendState[entry.id]) {
          return;
        }
        if (!onlyTotal && datum[isHorizontal ? 0 : 1] !== null) {
          showValueIndexes[dataIndex] = seriesIndex;
        }
        if (onlyTotal) {
          if (datum[isHorizontal ? 0 : 1] > 0) {
            showValueIndexes[dataIndex] = seriesIndex;
          }
          if (
            !showValueIndexes[dataIndex] &&
            datum[isHorizontal ? 0 : 1] !== null
          ) {
            showValueIndexes[dataIndex] = seriesIndex;
          }
        }
      });
    });
  }
  return showValueIndexes;
}

export function sortAndFilterSeries(
  rows: DataRecord[],
  xAxis: string,
  extraMetricLabels: any[],
  sortSeriesType?: SortSeriesType,
  sortSeriesAscending?: boolean,
  selectedSelectors?: any,
  yAxis?: string,
  totalsRank?: TotalsRank | null,
): string[] {
  const seriesNames = Object.keys(rows[0])
    .filter(key => key !== xAxis)
    .filter(key => !extraMetricLabels.includes(key));

  let aggregator: (name: string) => { name: string; value: any };

  if (selectedSelectors && sortSeriesType === SortSeriesType.Name) {
    const formedMap: Record<string, string[]> = {};

    Object.keys(selectedSelectors)?.map(k => {
      if (Array.isArray(selectedSelectors[k])) return;
      const elem = selectedSelectors[k];
      if (Array.isArray(elem)) {
        formedMap[k] = elem.map(el => formatFulldesc(el, { type: 'full' }));
      }
    });

    const mappedNames = seriesNames.map(name => ({
      name,
      formdeName: formatFulldesc(name, { type: 'full' }),
    }));

    const sorted = findInCols(mappedNames, selectedSelectors, 'full').map(
      el => el.name,
    );

    // 100%-серии первыми; «Sort Series Ascending» разворачивает только остальные
    return sortSeriesAscending
      ? pinTotalsFirst(sorted, totalsRank)
      : reverseKeepingTotals(sorted, totalsRank);
  }
  switch (sortSeriesType) {
    case SortSeriesType.Sum:
      aggregator = name => ({ name, value: sumBy(rows, name) });
      break;
    case SortSeriesType.Min:
      aggregator = name => ({ name, value: minBy(rows, name)?.[name] });
      break;
    case SortSeriesType.Max:
      aggregator = name => ({ name, value: maxBy(rows, name)?.[name] });
      break;
    case SortSeriesType.Avg:
      aggregator = name => ({ name, value: meanBy(rows, name) });
      break;
    default:
      aggregator = name => ({ name, value: name.toLowerCase() });
      break;
  }

  const sortedValues = seriesNames.map(aggregator);

  return pinTotalsFirst(
    orderBy(
      sortedValues,
      ['value'],
      [sortSeriesAscending ? 'asc' : 'desc'],
    ).map(({ name }) => name),
    totalsRank,
  );
}

export function sortRows(
  rows: DataRecord[],
  totalStackedValues: number[],
  xAxis: string,
  xAxisSortSeriesAscending: boolean,
  xAxisSortAsc: boolean,
  xAxisSort?: string,
  xAxisSortSeries?: SortSeriesType,
  selectedSelectors?: any,
) {
  const sortedRows = rows.map((row, idx) => {
    let sortKey: DataRecordValue = '';
    let aggregate: number | undefined;
    let entries = 0;

    Object.entries(row).forEach(([key, value]) => {
      const isValueDefined = isDefined(value);
      if (key === xAxis) {
        sortKey = value;
      }
      if (
        xAxisSortSeries === SortSeriesType.Name ||
        typeof value !== 'number'
      ) {
        return;
      }

      if (!(xAxisSortSeries === SortSeriesType.Avg && !isValueDefined)) {
        entries += 1;
      }

      switch (xAxisSortSeries) {
        case SortSeriesType.Avg:
        case SortSeriesType.Sum:
          if (aggregate === undefined) {
            aggregate = value;
          } else {
            aggregate += value;
          }
          break;
        case SortSeriesType.Min:
          aggregate =
            aggregate === undefined || (isValueDefined && value < aggregate)
              ? value
              : aggregate;
          break;
        case SortSeriesType.Max:
          aggregate =
            aggregate === undefined || (isValueDefined && value > aggregate)
              ? value
              : aggregate;
          break;
        default:
          break;
      }
    });

    if (
      xAxisSortSeries === SortSeriesType.Avg &&
      entries > 0 &&
      aggregate !== undefined
    ) {
      aggregate /= entries;
    }

    const value =
      xAxisSortSeries === SortSeriesType.Name
        ? typeof sortKey === 'string'
          ? sortKey.toLowerCase()
          : sortKey
        : aggregate;

    return {
      key: sortKey,
      value,
      row,
      totalStackedValue: totalStackedValues[idx],
    };
  });

  if (selectedSelectors) {
    const returnData = findInCols(sortedRows, selectedSelectors);
    // Преобразуем результат findInCols в нужный формат
    const result = xAxisSortSeriesAscending ? returnData : returnData.reverse();
    // .map((row: any) => {
    //   const found = sortedRows.find(
    //     ({ row: r }) =>
    //       JSON.stringify(r) === JSON.stringify(row) ||
    //       Object.keys(r).every(key => r[key] === row[key]),
    //   );
    //   return found || { row, totalStackedValue: 0 };
    // }) as Array<{ row: DataRecord; totalStackedValue: number }>;
    return result;
  }

  return orderBy(
    sortedRows,
    ['value'],
    [xAxisSortSeriesAscending ? 'asc' : 'desc'],
  ).map(({ row, totalStackedValue }) => ({ row, totalStackedValue }));
}

/**
 * Сортирует данные по выбранному правилу: по метрике, по оси X или по селекторам
 */
export function sortDataByCustomRule(
  sortedRows: Array<{ row: DataRecord; totalStackedValue: number }>,
  opts: {
    enableCustomSort?: boolean;
    customSortBy?: 'metric' | 'xAxis' | 'selectors';
    customSortMetric?: string;
    customSortAscending?: boolean;
    xAxis?: string;
    selectedSelectors?: any;
    useSortByFact?: boolean;
    totalsRank?: TotalsRank | null;
    // колонка, по которой опознаются 100% на оси, если ось подменена
    // (x_axis_substitute); по умолчанию — сама ось
    totalsKey?: string;
  },
): Array<{ row: DataRecord; totalStackedValue: number }> {
  const {
    enableCustomSort = false,
    customSortBy,
    customSortMetric,
    customSortAscending = true,
    xAxis = DTTM_ALIAS,
    selectedSelectors,
    useSortByFact,
    totalsRank,
    totalsKey = xAxis,
  } = opts;

  // Если флаг выключен, возвращаем данные без изменений
  if (!enableCustomSort || !customSortBy || useSortByFact) {
    return sortedRows;
  }

  // 100% на оси не участвуют в сортировке и стоят первыми, а «X/Y-Axis Sort
  // Ascending» зеркалит итоговый порядок целиком — вместе с ними
  const rowTotalsRank = totalsRank
    ? ({ row }: { row: DataRecord }) =>
        totalsRank(
          totalsKey === xAxis ? row[xAxis] : [row[xAxis], row[totalsKey]],
        )
    : null;
  const placeTotals = (
    rows: Array<{ row: DataRecord; totalStackedValue: number }>,
  ) => {
    if (!rowTotalsRank) {
      return rows;
    }
    const totals = pinTotalsFirst(
      rows.filter(item => rowTotalsRank(item) !== -1),
      rowTotalsRank,
    );
    const rest = rows.filter(item => rowTotalsRank(item) === -1);
    return customSortAscending
      ? [...totals, ...rest]
      : [...rest, ...totals.reverse()];
  };

  // Сортировка по селекторам
  if (customSortBy === 'selectors' && selectedSelectors) {
    const pinned = pinTotalsFirst(sortedRows, rowTotalsRank);
    return customSortAscending ? pinned : [...pinned].reverse();
    // Определяем, какой массив селекторов использовать
    // Проверяем, какой из массивов повторяет все значения по оси X
    const xAxisValues = sortedRows.map(({ row }) => String(row[xAxis] || ''));

    // Проверяем selectedMarkets и selectedProducts
    const selectorsMap: Record<string, string[]> = {};

    if (
      selectedSelectors.selectedMarkets &&
      Array.isArray(selectedSelectors.selectedMarkets)
    ) {
      selectorsMap.mkt_name = selectedSelectors.selectedMarkets.map((el: any) =>
        formatFulldesc(el, { type: 'full' }),
      );
    }

    if (
      selectedSelectors.selectedProducts &&
      Array.isArray(selectedSelectors.selectedProducts)
    ) {
      selectorsMap.fulldesc = selectedSelectors.selectedProducts.map(
        (el: any) => formatFulldesc(el, { type: 'full' }),
      );
    }

    // Проверяем, какой массив соответствует значениям по оси X
    const matchingKey = Object.keys(selectorsMap).find(key => {
      const selectorValues = selectorsMap[key];
      return xAxisValues.every(xVal =>
        selectorValues.some(
          selVal =>
            formatFulldesc(xVal, { type: 'full' }).includes(selVal) ||
            selVal.includes(formatFulldesc(xVal, { type: 'full' })),
        ),
      );
    });

    if (matchingKey && selectorsMap[matchingKey]) {
      // Используем sortBySelector для сортировки по найденному селектору
      const sortedXAxisValues = sortBySelector(xAxisValues, {
        [matchingKey]: selectorsMap[matchingKey],
      });

      // Сортируем строки в соответствии с отсортированными значениями X
      const sortedData = sortedXAxisValues
        .map(xVal =>
          sortedRows.find(
            ({ row }) =>
              formatFulldesc(String(row[xAxis] || ''), { type: 'full' }) ===
              formatFulldesc(xVal, { type: 'full' }),
          ),
        )
        .filter(Boolean) as Array<{
        row: DataRecord;
        totalStackedValue: number;
      }>;

      // Добавляем оставшиеся строки, которые не попали в селектор
      const remainingRows = sortedRows.filter(
        ({ row }) =>
          !sortedXAxisValues.some(
            xVal =>
              formatFulldesc(String(row[xAxis] || ''), { type: 'full' }) ===
              formatFulldesc(xVal, { type: 'full' }),
          ),
      );

      return customSortAscending
        ? [...sortedData, ...remainingRows]
        : [...sortedData.reverse(), ...remainingRows];
    }

    // Если не нашли совпадение, используем findInCols и преобразуем результат
    const foundRows = findInCols(sortedRows, selectedSelectors);
    // Преобразуем результат findInCols в нужный формат
    // return foundRows.map(
    //   (row: any) =>
    //     sortedRows.find(
    //       ({ row: r }) =>
    //         JSON.stringify(r) === JSON.stringify(row) ||
    //         Object.keys(r).every(key => r[key] === row[key]),
    //     ) || { row, totalStackedValue: 0 },
    // ) as Array<{ row: DataRecord; totalStackedValue: number }>;
    return customSortAscending ? foundRows : foundRows.reverse();
  }

  // Сортировка по метрике
  if (customSortBy === 'metric' && customSortMetric) {
    return placeTotals(
      orderBy(
        sortedRows,
        [
          ({ row }) => {
            const value = row[customSortMetric];
            return typeof value === 'number' ? value : 0;
          },
        ],
        [customSortAscending ? 'asc' : 'desc'],
      ),
    );
  }

  // Сортировка по оси X
  if (customSortBy === 'xAxis') {
    return placeTotals(
      orderBy(
        sortedRows,
        [
          ({ row }) => {
            const value = row[xAxis];
            if (typeof value === 'string') {
              return value.toLowerCase();
            }
            if (typeof value === 'number') {
              return value;
            }
            return String(value || '');
          },
        ],
        [customSortAscending ? 'asc' : 'desc'],
      ),
    );
  }

  return sortedRows;
}

/**
 * Индексы строк, попадающих в факт-лимит по оси. Повторяет отбор, который
 * делал limitByAxis (customSettingsHelpers.ts) — у него две разные ветки, и
 * ветка выбирается по тому, задан ли `data` у категориальной оси. Для бара это
 * ровно признак «есть ли x_axis_substitute»: только при нём transformProps
 * заполняет xAxis.data (xAxisRaw).
 *
 * `hasExplicitAxisData = false` — ветка `filter((point, index) => index < limit)`:
 * позиционный срез первых N строк.
 *
 * `hasExplicitAxisData = true` — ветка с `allowed = new Set(axisLabels.slice(0, limit))`
 * и фильтром точек по вхождению: множество строится по первым N *позициям*
 * (а не по N уникальным значениям), затем проходят все строки с такими
 * значениями. При дублях внутри первых N позиций уникальных категорий
 * получается меньше, чем limit, — это и есть прежнее поведение.
 *
 * Возвращает null, если лимит не применяется, — вызывающая сторона по этому
 * же признаку понимает, что трогать ничего не нужно.
 */
export function getFactLimitedIndices(
  axisValues: unknown[],
  factRowLimit?: number | null,
  hasExplicitAxisData = false,
  totalsRankAt?: ((index: number) => number) | null,
): number[] | null {
  if (!factRowLimit || factRowLimit <= 0) {
    return null;
  }

  // 100% на оси всегда проходят лимит и занимают первые из N мест
  const keptPositions = limitIndicesKeepingTotals(
    axisValues.length,
    factRowLimit,
    totalsRankAt,
  );

  if (!hasExplicitAxisData) {
    return keptPositions;
  }

  const allowed = new Set<unknown>(
    keptPositions.map(index => axisValues[index]),
  );
  const indices: number[] = [];
  axisValues.forEach((value, index) => {
    if (allowed.has(value)) {
      indices.push(index);
    }
  });

  return indices;
}

/**
 * Оставляет строки с указанными индексами и зеркалит остаток, если включён
 * `x_axis_sort_asc`.
 *
 * Применяется до сборки серий, а не в applyFactLimitsToOptions, потому что
 * зеркалить порядок можно только здесь: showValueIndexes, totalStackedValues
 * и thresholdValues захватываются форматтерами лейблов и адресуются по
 * dataIndex.
 *
 * Дженерик, потому что отбор нужно применить ко всем позиционным массивам,
 * выровненным по строкам оси, а не только к самим строкам.
 */
export function applyFactSortLimitAndMirror<T>(
  items: T[],
  opts: {
    keptIndices?: number[] | null;
    xAxisSortAsc?: boolean;
  },
): T[] {
  const { keptIndices, xAxisSortAsc } = opts;

  if (!keptIndices) {
    return items;
  }

  const limited = keptIndices.map(index => items[index]);
  return xAxisSortAsc ? limited.reverse() : limited;
}

export function extractSeries(
  data: DataRecord[],
  opts: {
    fillNeighborValue?: number;
    xAxis?: string;
    yAxis?: string;
    extraMetricLabels?: string[];
    removeNulls?: boolean;
    stack?: StackType;
    totalStackedValues?: number[];
    isHorizontal?: boolean;
    xAxisSortAsc?: boolean;
    sortSeriesType?: SortSeriesType;
    sortSeriesAscending?: boolean;
    xAxisSort?: string;
    xAxisSortSeries?: SortSeriesType;
    xAxisSortSeriesAscending?: boolean;
    enableCustomSort?: boolean;
    useSortByFact?: boolean;
    factLimitedIndices?: number[] | null;
    totalsRank?: TotalsRank | null;
    totalsKey?: string;
    axisRowLimit?: number | null;
  } = {},
  selectedSelectors: any,
): [SeriesOption[], number[], number | undefined, number[]] {
  const {
    fillNeighborValue,
    xAxis = DTTM_ALIAS,
    yAxis,
    extraMetricLabels = [],
    removeNulls = false,
    stack = false,
    totalStackedValues = [],
    isHorizontal = false,
    sortSeriesType,
    sortSeriesAscending,
    xAxisSort,
    xAxisSortAsc,
    enableCustomSort,
    useSortByFact,
    factLimitedIndices,
    totalsRank,
    totalsKey,
    axisRowLimit,
  } = opts;
  if (data.length === 0) return [[], [], undefined, []];
  const rows: DataRecord[] = data.map(datum => ({
    ...datum,
    [xAxis]: datum[xAxis],
  }));
  const sortedSeries = sortAndFilterSeries(
    rows,
    xAxis,
    extraMetricLabels,
    sortSeriesType,
    sortSeriesAscending,
    selectedSelectors,
    yAxis,
    totalsRank,
  );
  let sortedRows: Array<{ row: DataRecord; totalStackedValue: number }> =
    rows.map((row, idx) => ({
      row,
      totalStackedValue: totalStackedValues[idx],
    }));
  // selectedSelectors ||
  // (isDefined(xAxisSortSeries) && isDefined(xAxisSortSeriesAscending))
  //   ? sortRows(
  //       rows,
  //       totalStackedValues,
  //       xAxis,
  //       xAxisSortSeriesAscending || false,
  //       xAxisSortAsc || false,
  //       xAxisSort,
  //       xAxisSortSeries,
  //       selectedSelectors,
  //     )
  //   : rows.map((row, idx) => ({
  //       row,
  //       totalStackedValue: totalStackedValues[idx],
  //     }));

  // Применяем кастомную сортировку по флагу
  const customSortBy =
    xAxisSort === ('selectors_sort' as any)
      ? 'selectors'
      : xAxisSort === xAxis
        ? 'xAxis'
        : 'metric';
  const customSortMetric =
    xAxisSort === (('selectors_sort' as any) || xAxisSort === xAxis)
      ? undefined
      : xAxisSort;
  const customSortAscending = xAxisSortAsc;

  sortedRows = sortDataByCustomRule(sortedRows, {
    enableCustomSort,
    customSortBy,
    customSortMetric,
    customSortAscending,
    xAxis,
    selectedSelectors,
    useSortByFact,
    totalsRank,
    totalsKey,
  });

  // при сортировке по факту режем ось по факт-лимиту и зеркалим порядок
  sortedRows = applyFactSortLimitAndMirror(sortedRows, {
    keptIndices: factLimitedIndices,
    xAxisSortAsc,
  });

  // Лимит по оси без сортировки по факту: режем строки уже в итоговом порядке
  // (после сортировки и зеркала), оставляя 100% как одно из N. Делаем это здесь,
  // а не в applyFactLimitsToOptions: подписи стека читают итоги и пороги по
  // dataIndex, и при вырезе не первых N позиций они уехали бы на соседей.
  const axisRowLimited = Boolean(axisRowLimit) && !factLimitedIndices;
  if (axisRowLimited) {
    sortedRows = limitKeepingTotals(
      sortedRows,
      axisRowLimit as number,
      totalsRank
        ? ({ row }) =>
            totalsRank(
              totalsKey && totalsKey !== xAxis
                ? [row[xAxis], row[totalsKey]]
                : row[xAxis],
            )
        : null,
    );
  }

  // «Сосед» для fillNeighborValue — это соседняя точка в итоговом порядке оси.
  // Факт-лимит порядок и длину меняет гарантированно, поэтому
  // для него берём итоговые строки; в остальных случаях — прежняя ссылка,
  // чтобы не задеть поведение других графиков.
  const neighborRows =
    factLimitedIndices || axisRowLimited
      ? sortedRows.map(({ row }) => row)
      : rows;

  let minPositiveValue: number | undefined;
  const finalSeries = sortedSeries.map(name => ({
    id: name,
    name,
    data: sortedRows
      .map(({ row, totalStackedValue }, idx) => {
        const currentValue = row[name];
        if (
          typeof currentValue === 'number' &&
          currentValue > 0 &&
          (minPositiveValue === undefined || minPositiveValue > currentValue)
        ) {
          minPositiveValue = currentValue;
        }
        const isNextToDefinedValue =
          isDefined(neighborRows[idx - 1]?.[name]) ||
          isDefined(neighborRows[idx + 1]?.[name]);
        const isFillNeighborValue =
          !isDefined(currentValue) &&
          isNextToDefinedValue &&
          fillNeighborValue !== undefined;
        let value: DataRecordValue | undefined = currentValue;
        if (isFillNeighborValue) {
          value = fillNeighborValue;
        } else if (
          stack === StackControlsValue.Expand &&
          totalStackedValue !== undefined
        ) {
          value = ((value || 0) as number) / totalStackedValue;
        }
        return [row[xAxis], value];
      })
      .filter(obs => !removeNulls || (obs[0] !== null && obs[1] !== null))
      .map(obs => (isHorizontal ? [obs[1], obs[0]] : obs)),
  }));
  // Итоговый порядок строк в индексах исходных данных: по нему выравниваются
  // позиционные массивы, которые не проходят через extractSeries
  // (thresholdValues в Timeseries)
  const rowIndex = new Map(rows.map((row, index) => [row, index]));
  return [
    finalSeries,
    sortedRows.map(({ totalStackedValue }) => totalStackedValue),
    minPositiveValue,
    sortedRows.map(({ row }) => rowIndex.get(row) ?? -1),
  ];
}

export function formatSeriesName(
  name: DataRecordValue | undefined,
  {
    numberFormatter,
    timeFormatter,
    coltype,
  }: {
    numberFormatter?: ValueFormatter;
    timeFormatter?: TimeFormatter;
    coltype?: GenericDataType;
  } = {},
): string {
  if (name === undefined || name === null) {
    return NULL_STRING;
  }
  if (typeof name === 'boolean') {
    return name.toString();
  }
  if (name instanceof Date || coltype === GenericDataType.Temporal) {
    const normalizedName =
      typeof name === 'string' ? normalizeTimestamp(name) : name;
    const d =
      normalizedName instanceof Date
        ? normalizedName
        : new Date(normalizedName);

    return timeFormatter ? timeFormatter(d) : d.toISOString();
  }
  if (typeof name === 'number') {
    return numberFormatter ? numberFormatter(name) : name.toString();
  }
  return name;
}

export const getColtypesMapping = ({
  coltypes = [],
  colnames = [],
}: Pick<ChartDataResponseResult, 'coltypes' | 'colnames'>): Record<
  string,
  GenericDataType
> =>
  colnames.reduce(
    (accumulator, item, index) => ({ ...accumulator, [item]: coltypes[index] }),
    {},
  );

export function extractGroupbyLabel({
  datum = {},
  groupby,
  numberFormatter,
  timeFormatter,
  coltypeMapping = {},
}: {
  datum?: DataRecord;
  groupby?: string[] | null;
  numberFormatter?: NumberFormatter;
  timeFormatter?: TimeFormatter;
  coltypeMapping?: Record<string, GenericDataType>;
}): string {
  return ensureIsArray(groupby)
    .map(val =>
      formatSeriesName(datum[val], {
        numberFormatter,
        timeFormatter,
        ...(coltypeMapping[val] && { coltype: coltypeMapping[val] }),
      }),
    )
    .join(', ');
}

export function getLegendProps(
  type: LegendType,
  orientation: LegendOrientation,
  show: LegendModeInput,
  theme: SupersetTheme,
  zoomable = false,
  legendState?: LegendState,
): LegendComponentOption | LegendComponentOption[] {
  const legend: LegendComponentOption | LegendComponentOption[] = {
    orient: [LegendOrientation.Top, LegendOrientation.Bottom].includes(
      orientation,
    )
      ? 'horizontal'
      : 'vertical',
    show: isLegendShown(show),
    type,
    selected: legendState,
    selector: [
      {
        type: 'all',
        title: t('All'),
      },
      {
        type: 'inverse',
        title: t('Inv.'),
      },
    ],
    selectorLabel: {
      fontFamily: theme.typography.families.sansSerif,
      fontSize: theme.typography.sizes.s,
      color: theme.colors.grayscale.base,
      borderColor: theme.colors.grayscale.base,
    },
  };
  switch (orientation) {
    case LegendOrientation.Left:
      legend.left = 0;
      break;
    case LegendOrientation.Right:
      legend.right = 0;
      legend.top = zoomable ? TIMESERIES_CONSTANTS.legendRightTopOffset : 0;
      break;
    case LegendOrientation.Bottom:
      legend.bottom = 0;
      legend.left = TIMESERIES_CONSTANTS.gridOffsetLeft;
      break;
    case LegendOrientation.Top:
    default:
      legend.top = 0;
      legend.left = TIMESERIES_CONSTANTS.gridOffsetLeft;
      break;
  }
  if (isLegendReserved(show)) {
    Object.assign(
      legend,
      getReservedLegendOverrides(
        (legend as LegendComponentOption).textStyle as
          | LegendComponentOption['textStyle']
          | undefined,
      ),
    );
  }
  return legend;
}

export function getAdvancedLegendProps(
  type: LegendType,
  fontSize: number,
  orientation: LegendOrientation,
  show: LegendModeInput,
  theme: SupersetTheme,
  zoomable = false,
  legendState?: LegendState,
): LegendComponentOption | LegendComponentOption[] {
  const legend: LegendComponentOption | LegendComponentOption[] = {
    orient: [LegendOrientation.Top, LegendOrientation.Bottom].includes(
      orientation,
    )
      ? 'horizontal'
      : 'vertical',
    show: isLegendShown(show),
    textStyle: {
      fontSize,
    },
    type,
    selected: legendState,
    selector: [
      {
        type: 'all',
        title: t('All'),
      },
      {
        type: 'inverse',
        title: t('Inv.'),
      },
    ],
    selectorLabel: {
      fontFamily: theme.typography.families.sansSerif,
      fontSize,
      color: theme.colors.grayscale.base,
      borderColor: theme.colors.grayscale.base,
    },
  };
  switch (orientation) {
    case LegendOrientation.Left:
      legend.left = 0;
      break;
    case LegendOrientation.Right:
      legend.right = 0;
      legend.top = zoomable ? TIMESERIES_CONSTANTS.legendRightTopOffset : 0;
      break;
    case LegendOrientation.Bottom:
      legend.bottom = 0;
      legend.left = TIMESERIES_CONSTANTS.gridOffsetLeft;
      break;
    case LegendOrientation.Top:
    default:
      legend.top = 0;
      legend.left = TIMESERIES_CONSTANTS.gridOffsetLeft;
      break;
  }
  if (isLegendReserved(show)) {
    Object.assign(
      legend,
      getReservedLegendOverrides(
        (legend as LegendComponentOption).textStyle as
          | LegendComponentOption['textStyle']
          | undefined,
      ),
    );
  }
  return legend;
}

export function getChartPadding(
  show: LegendModeInput,
  orientation: LegendOrientation,
  margin?: string | number | null,
  padding?: { top?: number; bottom?: number; left?: number; right?: number },
  isHorizontal?: boolean,
): {
  bottom: number;
  left: number;
  right: number;
  top: number;
} {
  let legendMargin;
  if (!isLegendShown(show)) {
    legendMargin = 0;
  } else if (
    margin === null ||
    margin === undefined ||
    typeof margin === 'string'
  ) {
    legendMargin = defaultLegendPadding[orientation];
  } else {
    legendMargin = margin;
  }

  const { bottom = 0, left = 0, right = 0, top = 0 } = padding || {};

  if (isHorizontal) {
    return {
      left:
        left + (orientation === LegendOrientation.Bottom ? legendMargin : 0),
      right:
        right + (orientation === LegendOrientation.Right ? legendMargin : 0),
      top: top + (orientation === LegendOrientation.Top ? legendMargin : 0),
      bottom:
        bottom + (orientation === LegendOrientation.Left ? legendMargin : 0),
    };
  }

  return {
    left: left + (orientation === LegendOrientation.Left ? legendMargin : 0),
    right: right + (orientation === LegendOrientation.Right ? legendMargin : 0),
    top: top + (orientation === LegendOrientation.Top ? legendMargin : 0),
    bottom:
      bottom + (orientation === LegendOrientation.Bottom ? legendMargin : 0),
  };
}

export function dedupSeries(series: SeriesOption[]): SeriesOption[] {
  const counter = new Map<string, number>();
  return series.map(row => {
    let { id } = row;
    if (id === undefined) return row;
    id = String(id);
    const count = counter.get(id) || 0;
    const suffix = count > 0 ? ` (${count})` : '';
    counter.set(id, count + 1);
    return {
      ...row,
      id: `${id}${suffix}`,
    };
  });
}

export function sanitizeHtml(text: string): string {
  return format.encodeHTML(text);
}

export function getAxisType(
  stack: StackType,
  forceCategorical?: boolean,
  dataType?: GenericDataType,
): AxisType {
  if (forceCategorical) {
    return AxisType.Category;
  }
  if (dataType === GenericDataType.Temporal) {
    return AxisType.Time;
  }
  if (dataType === GenericDataType.Numeric && !stack) {
    return AxisType.Value;
  }
  return AxisType.Category;
}

export function getOverMaxHiddenFormatter(
  config: {
    max?: number;
    formatter?: ValueFormatter;
  } = {},
) {
  const { max, formatter } = config;
  // Only apply this logic if there's a MAX set in the controls
  const shouldHideIfOverMax = !!max || max === 0;

  return new NumberFormatter({
    formatFunc: value =>
      `${
        shouldHideIfOverMax && value > max
          ? ''
          : formatter?.format(value) || value
      }`,
    id: NumberFormats.OVER_MAX_HIDDEN,
  });
}

export function calculateLowerLogTick(minPositiveValue: number) {
  const logBase10 = Math.floor(Math.log10(minPositiveValue));
  return Math.pow(10, logBase10);
}

type BoundsType = {
  min?: number | 'dataMin';
  max?: number | 'dataMax';
  scale?: true;
};

export function getMinAndMaxFromBounds(
  axisType: AxisType,
  truncateAxis: boolean,
  min?: number,
  max?: number,
  seriesType?: EchartsTimeseriesSeriesType,
): BoundsType | {} {
  if (axisType === AxisType.Value && truncateAxis) {
    const ret: BoundsType = {};
    if (seriesType === EchartsTimeseriesSeriesType.Bar) {
      ret.scale = true;
    }
    if (min !== undefined) {
      ret.min = min;
    } else if (seriesType !== EchartsTimeseriesSeriesType.Bar) {
      ret.min = 'dataMin';
    }
    if (max !== undefined) {
      ret.max = max;
    } else if (seriesType !== EchartsTimeseriesSeriesType.Bar) {
      ret.max = 'dataMax';
    }
    return ret;
  }
  return {};
}
