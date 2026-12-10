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
/* eslint-disable camelcase */
import {
  extractExtraMetrics,
  getOriginalSeries,
  getTimeOffset,
  isDerivedSeries,
} from '@superset-ui/chart-controls';
import {
  AdhocColumn,
  AnnotationLayer,
  applyStackedLabelThreshold,
  applyCustomSettings,
  AXIS_ORIGINAL_VALUES,
  AXIS_POINTS_BY_INDEX,
  AxisType,
  buildCustomFormatters,
  createTotalsMatcher,
  CurrencyFormatter,
  DynamicAxisBoundsSpec,
  ensureIsArray,
  findInCols,
  GenericDataType,
  getCustomFormatter,
  getIsolatedColorScale,
  getMetricLabel,
  getNumberFormatter,
  getStarredFactLabels,
  getValueAxisTickStep,
  getXAxisCategoryFormatter,
  getXAxisLabel,
  isDefined,
  isEventAnnotationLayer,
  isFormulaAnnotationLayer,
  isIntervalAnnotationLayer,
  isPhysicalColumn,
  isTimeseriesAnnotationLayer,
  isTotalWithinHideRange,
  normalizeBarSeriesToPercent,
  pinTotalsFirst,
  reverseKeepingTotals,
  NumberFormatter,
  sortBySelector,
  t,
  TimeseriesChartDataResponseResult,
  withFactStar,
} from '@superset-ui/core';
import { EChartsCoreOption, SeriesOption } from 'echarts';
import { LineStyleOption } from 'echarts/types/src/util/types';
import { invert } from 'lodash';
import {
  StackControlsValue,
  TIMEGRAIN_TO_TIMESTAMP,
  TIMESERIES_CONSTANTS,
} from '../constants';
import { defaultGrid, defaultYAxis } from '../defaults';
import {
  EchartsTimeseriesChartProps,
  EchartsTimeseriesFormData,
  ForecastSeriesEnum,
  ForecastValue,
  LegendOrientation,
  OrientationType,
  Refs,
  TimeseriesChartTransformedProps,
} from '../types';
import {
  extractAnnotationLabels,
  getAnnotationData,
} from '../utils/annotation';
import { parseAxisBound } from '../utils/controls';
import { convertInteger } from '../utils/convertInteger';
import {
  extractForecastSeriesContext,
  extractForecastSeriesContexts,
  extractForecastValuesFromTooltipParams,
  formatForecastTooltipSeries,
  rebaseForecastDatum,
} from '../utils/forecast';
import {
  getPercentFormatter,
  getTooltipTimeFormatter,
  getXAxisFormatter,
  getYAxisFormatter,
} from '../utils/formatters';
import {
  calculateLowerLogTick,
  extractDataTotalValues,
  extractSeries,
  extractShowValueIndexes,
  extractStackedSignTotals,
  getAdvancedLegendProps,
  getAxisType,
  getColtypesMapping,
  getMinAndMaxFromBounds,
} from '../utils/series';
import { getDefaultTooltip } from '../utils/tooltip';
import { DEFAULT_FORM_DATA } from './constants';
import {
  getBaselineSeriesForStream,
  getPadding,
  transformEventAnnotation,
  transformFormulaAnnotation,
  transformIntervalAnnotation,
  transformSeries,
  transformTimeseriesAnnotation,
} from '../Timeseries/transformers';
import { applyPercentTransform, computeStackAggregates } from './utils';
import { applyCompactMarketGroupsPostProcess } from './compactMarketGroupsGrid';

const rightSideRemoveSeaprator = '|<<==|';

const ORIGINAL_VALUE_FORMAT = '~g';
const DOUBLE_EXACT_DIGITS = 15;

const formatOriginalValue = (value: number) => {
  const integerDigits = String(Math.trunc(Math.abs(value))).length;
  return value.toLocaleString('en-US', {
    maximumFractionDigits: Math.max(0, DOUBLE_EXACT_DIGITS - integerDigits),
  });
};

const getTooltipNumberFormatter = (format?: string) => {
  if (!format) {
    return undefined;
  }
  if (format === ORIGINAL_VALUE_FORMAT) {
    return new NumberFormatter({
      id: ORIGINAL_VALUE_FORMAT,
      formatFunc: formatOriginalValue,
    });
  }
  return getNumberFormatter(format);
};

export default function transformProps(
  chartProps: EchartsTimeseriesChartProps,
): TimeseriesChartTransformedProps {
  const {
    width,
    height,
    filterState,
    legendState,
    formData,
    hooks,
    queriesData,
    datasource,
    theme,
    inContextMenu,
    emitCrossFilters,
    selectedSelectors = {
      selectedMarkets: [],
      selectedProducts: [],
    },
  } = chartProps;

  let focusedSeries: string | null = null;

  const {
    verboseMap = {},
    columnFormats = {},
    currencyFormats = {},
  } = datasource;
  const [queryData] = queriesData;
  const {
    data = [],
    old_label_map = {},
    label_map: regular_label_map = {},
  } = queryData as TimeseriesChartDataResponseResult;

  const label_map = formData.useFacts ? old_label_map : regular_label_map;

  const dataTypes = getColtypesMapping(queryData);
  const annotationData = getAnnotationData(chartProps);

  const {
    area,
    annotationLayers,
    colorScheme,
    contributionMode,
    forecastEnabled,
    groupby,
    showFullXaxis: showXaxis,
    showYaxis,
    legendOrientation,
    legendType,
    legendFontSize = 12,
    legendMargin,
    legendMaxHeight,
    legendMaxWidth,
    logAxis,
    markerEnabled,
    markerSize,
    metrics,
    minorSplitLine,
    minorTicks,
    onlyTotal: onlyTotalLegacy,
    opacity,
    orientation,
    percentageThreshold,
    richTooltip,
    seriesType,
    showLegend,
    showValue,
    sliceId,
    sortSeriesType,
    sortSeriesAscending,
    sortSubSeriesAscending,
    timeGrainSqla,
    timeCompare,
    stack,
    tooltipTimeFormat,
    tooltipNumberFormat,
    tooltipSortByMetric,
    truncateXAxis,
    truncateYAxis,
    xAxis: xAxisOrigOld,
    xAxisMargin,
    xAxisBounds,
    xAxisForceCategorical,
    xAxisLabelRotation,
    xAxisLabelFontSize,
    xAxisSort,
    xAxisSortAsc,
    xAxisSortSeries,
    xAxisSortSeriesAscending,
    xAxisTimeFormat,
    xAxisTitle,
    xAxisTitleMargin,
    yAxisBounds,
    yAxisFormat,
    currencyFormat,
    yAxisTitle,
    yAxisTitleMargin,
    yAxisTitlePosition,
    zoomable,
    stackByDimension,
    compactMarketGroups,
    compactMarketGroupsGapPct,
    showPercent,
    dynamicYAxisMax,
    stackDimension,
    stackDimensionSubstitute,
    dimensionSubstitute,
    stackedValueLabelsMode,
    dynamicTotalHide,
  }: EchartsTimeseriesFormData = { ...DEFAULT_FORM_DATA, ...formData };

  const xAxisOrig = xAxisOrigOld.label || xAxisOrigOld;

  const resolvedStackedValueLabelsMode =
    stackedValueLabelsMode || (onlyTotalLegacy ? 'total' : 'segments');
  const onlyTotal = resolvedStackedValueLabelsMode === 'total';
  const refs: Refs = {};

  const { chartLevel } = formData.customizeOptions?.lastNOptions || {
    chartLevel: undefined,
  };

  // Подписи фактов из estimatedFacts помечаем звёздочкой в легенде и тултипах
  const seriesNameFormatter = withFactStar(
    getXAxisCategoryFormatter(true, chartLevel) ?? String,
    getStarredFactLabels(
      (queryData as any)?.estimatedFacts,
      formData.customizeOptions?.externalCodes,
    ),
  );

  const substituteColumn =
    typeof formData.xAxisSubstitute === 'string'
      ? formData.xAxisSubstitute
      : undefined;

  const groupBy = ensureIsArray(groupby);
  const labelMap = Object.entries(label_map).reduce((acc, entry) => {
    if (
      entry[1].length > groupBy.length &&
      Array.isArray(timeCompare) &&
      timeCompare.includes(entry[1][0])
    ) {
      entry[1].shift();
    }
    return { ...acc, [entry[0]]: entry[1] };
  }, {});
  const colorScale = getIsolatedColorScale(colorScheme as string);
  const rebasedData = rebaseForecastDatum(data, verboseMap);
  let xAxisLabel = getXAxisLabel(chartProps.rawFormData) as string;
  const yAxisLabel = String(formData.groupby?.[0]);
  if (
    isPhysicalColumn(chartProps.rawFormData?.x_axis) &&
    isDefined(verboseMap[xAxisLabel])
  ) {
    xAxisLabel = verboseMap[xAxisLabel];
  }
  const groupByLabels = ensureIsArray(chartProps.rawFormData.groupby).map(
    (column: { label?: string } | string) =>
      column && typeof column === 'object' ? column.label || column : column,
  );
  // Вторая ось X только когда stackDimension — одно из измерений.
  // Иначе серии строятся как у обычного барчарта, измерений может быть сколько угодно.
  const useGroup =
    Boolean(stackByDimension) &&
    Boolean(stackDimension) &&
    groupByLabels.includes(stackDimension) &&
    [1, 2, 3, 4].includes(groupByLabels.length);

  // Групповой стек строит обе категориальные оси по X и хранит точки как [позиция, значение].
  const barOrientation = useGroup ? OrientationType.Vertical : orientation;
  const isHorizontal = barOrientation === OrientationType.Horizontal;
  const { totalStackedValues } = extractDataTotalValues(rebasedData, {
    stack,
    xAxisCol: xAxisLabel,
    legendState,
  });
  const extraMetricLabels = extractExtraMetrics(chartProps.rawFormData).map(
    getMetricLabel,
  );

  const isMultiSeries = groupBy.length || metrics?.length > 1;

  const selectorsMap = {
    prod_name: selectedSelectors ? selectedSelectors.selectedProducts : [],
    mkt_name: selectedSelectors ? selectedSelectors.selectedMarkets : [],
  };

  // 100% рынок/продукт вне сортировки: первыми на осях и в стеке. Зеркалит их
  // только «X-Axis Sort Ascending»; остальные флаги направления разворачивают
  // лишь обычные элементы
  const totalsRank =
    createTotalsMatcher({ formData: chartProps.rawFormData })?.rank ?? null;

  const getKeyLabel = (key: string | AdhocColumn) => {
    if (typeof key === 'string') {
      return key;
    }
    if ('label' in key && typeof key.label === 'string') {
      return key.label;
    }
    return null;
  };

  const getSelectedSelectors = (key: string | AdhocColumn) => {
    const label = getKeyLabel(key);
    return label ? selectorsMap[label] : [];
  };

  const getSelectedSelectorsByXAxis = () => getSelectedSelectors(xAxisLabel);

  const getSelectedSelectorsByGroup = () => {
    const key = groupBy.find(k => {
      const label = getKeyLabel(k);
      return label ? selectorsMap[label] : [];
    });
    return key ? getSelectedSelectors(key) : [];
  };

  const [rawSeries, sortedTotalValues, minPositiveValue, rowOrder] =
    extractSeries(
      rebasedData,
      {
        fillNeighborValue: stack && !forecastEnabled ? 0 : undefined,
        xAxis: substituteColumn || xAxisLabel,
        yAxis: yAxisLabel,
        extraMetricLabels,
        stack,
        totalStackedValues,
        isHorizontal,
        xAxisSort,
        xAxisSortAsc: isMultiSeries ? undefined : xAxisSortAsc,
        sortSeriesType,
        sortSeriesAscending,
        xAxisSortSeries: isMultiSeries ? xAxisSortSeries : undefined,
        xAxisSortSeriesAscending: isMultiSeries
          ? xAxisSortSeriesAscending
          : undefined,
        totalsRank,
      },
      // В обычном баре серии — это значения измерения. Им нужен весь набор
      // селекторов, а не список оси X: иначе порядок серий становится алфавитным.
      useGroup ? getSelectedSelectorsByXAxis() : selectorsMap,
      getSelectedSelectorsByGroup(),
    );

  const showValueIndexes = extractShowValueIndexes(rawSeries, {
    stack,
    onlyTotal,
    isHorizontal,
    legendState,
  });
  const { positiveStackedValues, negativeStackedValues } =
    extractStackedSignTotals(rawSeries, {
      isHorizontal,
      legendState,
    });

  const xAxisPointCount = rawSeries[0]?.data?.length ?? 0;
  const labelHideThreshold = formData.label_hide_threshold;
  const labelsHidden =
    labelHideThreshold != null &&
    labelHideThreshold !== '' &&
    xAxisPointCount > Number(labelHideThreshold);
  const seriesContexts = extractForecastSeriesContexts(
    Object.values(rawSeries).map(series => series.name as string),
  );
  const isAreaExpand = stack === StackControlsValue.Expand;
  const xAxisDataType = dataTypes?.[xAxisLabel] ?? dataTypes?.[xAxisOrig];

  const xAxisType = getAxisType(stack, xAxisForceCategorical, xAxisDataType);
  const series: SeriesOption[] = [];

  const forcePercentFormatter = Boolean(contributionMode || isAreaExpand);
  const valueAxisTickStep = showPercent
    ? undefined
    : getValueAxisTickStep(yAxisFormat, {
        forcePercent: forcePercentFormatter,
        logAxis,
      });
  const percentFormatter = getPercentFormatter(yAxisFormat);
  const tooltipNumberFormatter = getTooltipNumberFormatter(tooltipNumberFormat);
  const defaultFormatter = currencyFormat?.symbol
    ? new CurrencyFormatter({ d3Format: yAxisFormat, currency: currencyFormat })
    : getNumberFormatter(yAxisFormat);

  const isTotalHidden = (totalValue: unknown) =>
    Boolean(dynamicTotalHide) &&
    isTotalWithinHideRange(totalValue, forcePercentFormatter);
  const formatStackValue = (value: number) =>
    !showPercent
      ? getYAxisFormatter(
          [formData.metric],
          forcePercentFormatter,
          customFormatters,
          defaultFormatter,
          yAxisFormat,
        )(value)
      : `${value.toFixed(1)} %`;
  const customFormatters = buildCustomFormatters(
    metrics,
    currencyFormats,
    columnFormats,
    yAxisFormat,
    currencyFormat,
  );

  const array = ensureIsArray(chartProps.rawFormData?.time_compare);
  const inverted = invert(verboseMap);

  const offsetLineWidths = {};

  rawSeries.forEach((entry, seriesIndex) => {
    const derivedSeries = isDerivedSeries(entry, chartProps.rawFormData);
    const lineStyle: LineStyleOption = {};
    if (derivedSeries) {
      const offset = getTimeOffset(
        entry,
        ensureIsArray(chartProps.rawFormData?.time_compare),
      )!;
      if (!offsetLineWidths[offset]) {
        offsetLineWidths[offset] = Object.keys(offsetLineWidths).length + 1;
      }
      lineStyle.type = 'dashed';
      lineStyle.width = offsetLineWidths[offset];
    }

    const entryName = String(entry.name || '');
    const seriesName = inverted[entryName] || entryName;
    const colorScaleKey = getOriginalSeries(seriesName, array);

    const transformedSeries = transformSeries(
      entry,
      colorScale,
      colorScaleKey,
      {
        area,
        connectNulls: derivedSeries,
        filterState,
        seriesContexts,
        markerEnabled,
        markerSize,
        areaOpacity: opacity,
        seriesType,
        legendState,
        stack,
        formatter: forcePercentFormatter
          ? percentFormatter
          : getCustomFormatter(
              customFormatters,
              metrics,
              labelMap?.[seriesName]?.[0],
            ) ?? defaultFormatter,
        showValue,
        onlyTotal,
        stackedValueLabelsMode: resolvedStackedValueLabelsMode,
        dynamicTotalHide,
        percentScaledTotals: forcePercentFormatter,
        totalStackedValues: sortedTotalValues,
        positiveStackedValues,
        negativeStackedValues,
        showValueIndexes,
        richTooltip,
        sliceId,
        isHorizontal,
        lineStyle,
        seriesIndex,
      },
    );

    if (transformedSeries) {
      if (stack === StackControlsValue.Stream) {
        // bug in Echarts - `stackStrategy: 'all'` doesn't work with nulls, so we cast them to 0
        series.push({
          ...transformedSeries,
          data: (transformedSeries.data as any).map(
            (row: [string | number, number]) => [row[0], row[1] ?? 0],
          ),
        });
      } else {
        series.push(transformedSeries);
      }
    }
  });

  if (stack === StackControlsValue.Stream) {
    const baselineSeries = getBaselineSeriesForStream(
      series.map(entry => entry.data) as [string | number, number][][],
      seriesType,
    );

    series.unshift(baselineSeries);
  }
  const selectedValues = (filterState.selectedValues || []).reduce(
    (acc: Record<string, number>, selectedValue: string) => {
      const index = series.findIndex(({ name }) => name === selectedValue);
      return {
        ...acc,
        [index]: selectedValue,
      };
    },
    {},
  );

  annotationLayers
    .filter((layer: AnnotationLayer) => layer.show)
    .forEach((layer: AnnotationLayer) => {
      if (isFormulaAnnotationLayer(layer))
        series.push(
          transformFormulaAnnotation(
            layer,
            data,
            xAxisLabel,
            xAxisType,
            colorScale,
            sliceId,
          ),
        );
      else if (isIntervalAnnotationLayer(layer)) {
        series.push(
          ...transformIntervalAnnotation(
            layer,
            data,
            annotationData,
            colorScale,
            theme,
            sliceId,
          ),
        );
      } else if (isEventAnnotationLayer(layer)) {
        series.push(
          ...transformEventAnnotation(
            layer,
            data,
            annotationData,
            colorScale,
            theme,
            sliceId,
          ),
        );
      } else if (isTimeseriesAnnotationLayer(layer)) {
        series.push(
          ...transformTimeseriesAnnotation(
            layer,
            markerSize,
            data,
            annotationData,
            colorScale,
            sliceId,
          ),
        );
      }
    });

  // axis bounds need to be parsed to replace incompatible values with undefined
  const [xAxisMin, xAxisMax] = (xAxisBounds || []).map(parseAxisBound);
  let [yAxisMin, yAxisMax] = (yAxisBounds || []).map(parseAxisBound);

  // default to 0-100% range when doing row-level contribution chart
  if ((contributionMode === 'row' || isAreaExpand) && stack) {
    if (yAxisMin === undefined) yAxisMin = 0;
    if (yAxisMax === undefined) yAxisMax = 1;
  } else if (
    logAxis &&
    yAxisMin === undefined &&
    minPositiveValue !== undefined
  ) {
    yAxisMin = calculateLowerLogTick(minPositiveValue);
  }

  const tooltipFormatter =
    xAxisDataType === GenericDataType.Temporal
      ? getTooltipTimeFormatter(tooltipTimeFormat)
      : getXAxisCategoryFormatter(true, chartLevel);
  const xAxisFormatter =
    xAxisDataType === GenericDataType.Temporal
      ? getXAxisFormatter(xAxisTimeFormat)
      : getXAxisCategoryFormatter(true, chartLevel);

  const formattedValue = value => {
    const result = xAxisFormatter?.(value);
    if (typeof result === 'string') {
      return result.length > 80 ? `${result.slice(0, 80)}...` : result;
    }
    return result;
  };

  const {
    setDataMask = () => {},
    setControlValue = () => {},
    onContextMenu,
    onLegendStateChanged,
  } = hooks;

  const addYAxisLabelOffset = !!yAxisTitle;
  const addXAxisLabelOffset = !!xAxisTitle;
  const isTopBottomLegend = [
    LegendOrientation.Top,
    LegendOrientation.Bottom,
  ].includes(legendOrientation);
  const LEGEND_RIGHT_GAP = 16;
  const extraMargin = Number(legendMargin) || 0;
  const effectiveLegendMargin =
    isTopBottomLegend && legendMaxHeight
      ? Number(legendMaxHeight) + extraMargin
      : !isTopBottomLegend && legendMaxWidth
        ? Number(legendMaxWidth) +
          (legendOrientation === LegendOrientation.Right
            ? LEGEND_RIGHT_GAP
            : 0) +
          extraMargin
        : legendMargin;
  const padding = getPadding(
    showLegend,
    legendOrientation,
    addYAxisLabelOffset,
    zoomable,
    effectiveLegendMargin,
    undefined,
    addXAxisLabelOffset,
    yAxisTitlePosition,
    convertInteger(yAxisTitleMargin),
    convertInteger(xAxisTitleMargin),
    isHorizontal,
  );

  const legendData = rawSeries
    .filter(
      entry =>
        extractForecastSeriesContext(entry.name || '').type ===
        ForecastSeriesEnum.Observation,
    )
    .map(entry => entry.name || '')
    .concat(extractAnnotationLabels(annotationLayers, annotationData));

  const xAxisData = substituteColumn
    ? series[0]?.data?.map(r => (isHorizontal ? r[1] : r[0]))
    : undefined;

  let xAxis: any = {
    show: showXaxis,
    data: xAxisData,
    type: xAxisType,
    name: xAxisTitle,
    nameGap: convertInteger(xAxisTitleMargin),
    nameLocation: 'middle',
    axisLabel: {
      hideOverlap: true,
      formatter: formattedValue,
      rotate: xAxisLabelRotation,
    },
    minorTick: { show: minorTicks },
    minInterval:
      xAxisType === AxisType.Time && timeGrainSqla
        ? TIMEGRAIN_TO_TIMESTAMP[timeGrainSqla]
        : 0,
    ...getMinAndMaxFromBounds(
      xAxisType,
      truncateXAxis,
      xAxisMin,
      xAxisMax,
      seriesType,
    ),
  };

  let yAxis: any = {
    show: showYaxis,
    ...defaultYAxis,
    type: logAxis ? AxisType.Log : AxisType.Value,
    min: showPercent ? 0 : yAxisMin,
    max: showPercent ? 100 : yAxisMax,
    minInterval: valueAxisTickStep,
    minorTick: { show: minorTicks },
    minorSplitLine: { show: minorSplitLine },
    axisLabel: {
      formatter: showPercent
        ? v => `${v} %`
        : getYAxisFormatter(
            metrics,
            forcePercentFormatter,
            customFormatters,
            defaultFormatter,
            yAxisFormat,
          ),
    },
    scale: truncateYAxis,
    name: yAxisTitle,
    nameGap: convertInteger(yAxisTitleMargin),
    nameLocation: yAxisTitlePosition === 'Left' ? 'middle' : 'end',
  };

  if (isHorizontal) {
    [xAxis, yAxis] = [yAxis, xAxis];
    [padding.bottom, padding.left] = [padding.left, padding.bottom];
  }

  const useGroup =
    stackByDimension &&
    stackDimension &&
    chartProps.rawFormData.groupby &&
    [1, 2, 3, 4].includes(chartProps.rawFormData.groupby?.length);

  const useCompactMarketGroups =
    compactMarketGroups && useGroup && !isHorizontal;

  const rowByX = new Map<any, Record<string, any>>();
  if (!substituteColumn) {
    for (let i = 0; i < data.length; i += 1) {
      const row = data[i];
      const xKey = row?.[xAxisOrig];
      if (!rowByX.has(xKey)) {
        rowByX.set(xKey, row);
      }
    }
  }

  const keyDelimiter = formData.useFacts ? ' | ' : ', ';
  const normalizedColKeyCache = new Map<string, string>();
  const rowNormalizedIndexCache = new WeakMap<
    Record<string, any>,
    Map<string, any>
  >();

  const getRowNormalizedIndex = (
    dataRecord: Record<string, any>,
  ): Map<string, any> => {
    const cached = rowNormalizedIndexCache.get(dataRecord);
    if (cached) return cached;

    const index = new Map<string, { value: any; count: number }>();
    const keys = Object.keys(dataRecord);
    for (let i = 0; i < keys.length; i += 1) {
      const rawKey = keys[i];
      let normKey = normalizedColKeyCache.get(rawKey);
      if (normKey === undefined) {
        normKey = rawKey.split(keyDelimiter).sort().join();
        normalizedColKeyCache.set(rawKey, normKey);
      }
      const existing = index.get(normKey);
      if (!existing) {
        index.set(normKey, { value: dataRecord[rawKey], count: 1 });
      } else {
        existing.value =
          (existing.count === 1 ? existing.value || 0 : existing.value) +
          (dataRecord[rawKey] || 0);
        existing.count += 1;
      }
    }

    const flat = new Map<string, any>();
    index.forEach((entry, k) => {
      flat.set(k, entry.value);
    });
    rowNormalizedIndexCache.set(dataRecord, flat);
    return flat;
  };

  const getDataRecordForSlot = (xVal: any, order: number) => {
    if (substituteColumn) {
      return data.length ? data[order % data.length] || {} : {};
    }
    return rowByX.get(xVal) || {};
  };

  const buildSerParts = (serNames: any[]) =>
    serNames.map(ser => {
      const sers = Array.isArray(ser) ? ser : [ser];
      const parts: string[] = [];
      for (let i = 0; i < sers.length; i += 1) {
        const splitParts = String(sers[i]).split(', ');
        for (let j = 0; j < splitParts.length; j += 1) {
          parts.push(splitParts[j]);
        }
      }
      return parts;
    });

  const buildDimPartsMap = (dims: string[]) => {
    const map = new Map<string, string[]>();
    for (let i = 0; i < dims.length; i += 1) {
      const dim = dims[i];
      if (map.has(dim)) continue;
      const subs = dim?.split?.(rightSideRemoveSeaprator);
      const parts: string[] = [];
      if (subs) {
        for (let j = 0; j < subs.length; j += 1) {
          const splitParts = String(subs[j]).split(', ');
          for (let k = 0; k < splitParts.length; k += 1) {
            parts.push(splitParts[k]);
          }
        }
      }
      map.set(dim, parts);
    }
    return map;
  };

  // вспомогательная функция для формирования разбитых по осям Х данных
  const formSeriesData = (
    rawDataInfo: {
      x: string;
      dim: string;
    }[],
    serNames: any[],
    serPartsList?: string[][],
    dimPartsMap?: Map<string, string[]>,
  ) => {
    const serParts = serPartsList ?? buildSerParts(serNames);
    const dimParts =
      dimPartsMap ?? buildDimPartsMap(rawDataInfo.map(info => info.dim));
    const slotRowIndexes = rawDataInfo.map((info, order) =>
      getRowNormalizedIndex(getDataRecordForSlot(info.x, order)),
    );
      
    const preparedSeries = serNames.map((ser, serIdx) => {
      const isSerArray = Array.isArray(ser);
      const currentSerParts = serParts[serIdx];
      const targetKeyByDim = new Map<string, string>();
      dimParts.forEach((dParts, dim) => {
        targetKeyByDim.set(dim, [...currentSerParts, ...dParts].sort().join());
      });

      return {
        id: isSerArray
          ? ser.join(rightSideRemoveSeaprator) +
            rightSideRemoveSeaprator +
            serIdx
          : ser + rightSideRemoveSeaprator + serIdx,
        name: isSerArray
          ? ser.join(rightSideRemoveSeaprator)
          : ser || (formData.metric ? getMetricLabel(formData.metric) : ''),
        type: 'bar',
        label: {
          show: showValue && !labelsHidden,
          position:
            resolvedStackedValueLabelsMode === 'total'
              ? isHorizontal
                ? 'right'
                : 'top'
              : 'inside',
          formatter: v => {
            const value = v.value?.[1];
            if (onlyTotal || typeof value !== 'number' || value === 0) {
              return '';
            }
            return formatStackValue(value);
          },
        },
        stack: 'one',
        data: rawDataInfo.map((info, order) => {
          const targetKey = targetKeyByDim.get(info.dim) ?? '';
          return [order, slotRowIndexes[order].get(targetKey)];
        }),
      };
    });
    const aggregates = computeStackAggregates(preparedSeries);
    const {
      totals: totalsByDataIndex,
      absTotals: absTotalsByDataIndex,
      topSeriesIndex: topSeriesIndexByDataIndex,
    } = aggregates;

    const decoratedSeries = preparedSeries.map((seriesItem, seriesIndex) => ({
    const totalsByDataIndex: number[] = [];
    const topSeriesIndexByDataIndex: number[] = [];
    const dataLength = preparedSeries[0]?.data?.length || 0;

    for (let dataIndex = 0; dataIndex < dataLength; dataIndex += 1) {
      let total = 0;
      let topSeriesIndex = 0;
      preparedSeries.forEach((seriesItem, seriesIndex) => {
        const rawValue = seriesItem.data?.[dataIndex]?.[1];
        if (typeof rawValue === 'number') {
          total += rawValue;
          topSeriesIndex = seriesIndex;
        }
      });
      totalsByDataIndex[dataIndex] = total;
      topSeriesIndexByDataIndex[dataIndex] = topSeriesIndex;
    }

    return preparedSeries.map((seriesItem, seriesIndex) => ({
      ...seriesItem,
      markPoint:
        resolvedStackedValueLabelsMode !== 'segments'
          ? {
              symbol: 'circle',
              symbolSize: 1,
              itemStyle: { color: 'transparent' },
              silent: true,
              data: seriesItem.data.reduce<
                {
                  name: string;
                  coord: (string | number)[];
                  value: number;
                  label?: { position: 'left' | 'right' | 'top' | 'bottom' };
                }[]
              >((acc, record, dataIndex) => {
                if (seriesIndex !== topSeriesIndexByDataIndex[dataIndex]) {
                  return acc;
                }
                const totalValue = totalsByDataIndex[dataIndex];
                if (typeof totalValue !== 'number') {
                  return acc;
                }
                const axisValue = record[0];
                // Outside placement for negative totals is paired with
                // expandValueAxisMinForOutsideLabels (axis-align only).
                const alignOutsideLabels = Boolean(formData?.__axisAlignKey);
                const isNegativeTotal = totalValue < 0;
                acc.push({
                  name: '',
                  coord: isHorizontal
                    ? [totalValue, axisValue]
                    : [axisValue, totalValue],
                  value: totalValue,
                  ...(alignOutsideLabels
                    ? {
                        label: {
                          position: isHorizontal
                            ? isNegativeTotal
                              ? 'left'
                              : 'right'
                            : isNegativeTotal
                              ? 'bottom'
                              : 'top',
                        },
                      }
                    : {}),
                });
                return acc;
              }, []),
              label: {
                show: !labelsHidden,
                position: isHorizontal ? 'right' : 'top',
                distance: 6,
                fontSize: 11,
                color: 'black',
                formatter: (params: { value: number }) =>
                  isTotalHidden(params.value)
                    ? ''
                    : formatStackValue(params.value),
              },
            }
          : undefined,
    }));

    return { series: decoratedSeries, aggregates };
  };

  // вспомогательная функция сортировки тиков оси Х (O(M * S * P) без лишнего построения серий)
  const formXAxisOrder = (
    xAxisUnsorted: string[],
    xAxisLabels: any[],
    serParts: string[][],
    dimPartsMap: Map<string, string[]>,
  ) => {
    if (
      xAxisSortSeries === 'max' ||
      xAxisSortSeries === 'min' ||
      xAxisSortSeries === 'sum' ||
      xAxisSortSeries === 'avg'
    ) {
      const productCount = xAxisLabels.length;
      const productRowIndexes = substituteColumn
        ? null
        : xAxisLabels.map(x => getRowNormalizedIndex(rowByX.get(x) || {}));

      const scored = xAxisUnsorted.map((tick, tickIdx) => {
        const dParts = dimPartsMap.get(tick) ?? [];
        const targetKeys = serParts.map(sParts =>
          [...sParts, ...dParts].sort().join(),
        );

        let maxVal = -Infinity;
        let minVal = Infinity;
        let sumVal = 0;
        let hasNumeric = false;

        for (let pIdx = 0; pIdx < productCount; pIdx += 1) {
          const order = tickIdx * productCount + pIdx;
          const rowIndex = productRowIndexes
            ? productRowIndexes[pIdx]
            : getRowNormalizedIndex(
                getDataRecordForSlot(xAxisLabels[pIdx], order),
              );
          for (let sIdx = 0; sIdx < targetKeys.length; sIdx += 1) {
            const val = rowIndex.get(targetKeys[sIdx]);
            const num =
              typeof val === 'number'
                ? val
                : val !== '' && val !== null && val !== undefined
                  ? Number(val)
                  : NaN;
            if (Number.isFinite(num)) {
              hasNumeric = true;
              if (num > maxVal) maxVal = num;
              if (num < minVal) minVal = num;
              sumVal += num;
            }
          }
        }

        let value = 0;
        if (xAxisSortSeries === 'max') value = hasNumeric ? maxVal : -Infinity;
        else if (xAxisSortSeries === 'min')
          value = hasNumeric ? minVal : Infinity;
        else if (xAxisSortSeries === 'sum') value = sumVal;
        else value = productCount > 0 ? sumVal / productCount : 0;

        return { name: tick, value };
      });

      scored.sort((a, b) =>
        xAxisSortSeries === 'min' ? b.value - a.value : a.value - b.value,
      );
      return scored.map(e => e.name);
    }

    if (xAxisSortSeries === 'name') {
      return = findInCols(
        xAxisUnsorted.map(s => ({
          name: s,
          copyName: (s as any).name,
        })),
        selectorsMap,
        'full',
      ).map(s => s?.name);
    }

    return xAxisUnsorted;
  };

  const formSeries = (series?: SeriesOption[]) => {
    if (useGroup) {
      const groupBy =
        chartProps.rawFormData.groupby?.map(el => el.label || el) || [];

      const idxSelectedDimension = +groupBy.indexOf(stackDimension);
      const idxStackDimensionSubstitute = +groupBy.indexOf(
        stackDimensionSubstitute,
      );
      const idxDimensionSubstitute = +groupBy.indexOf(dimensionSubstitute);
      const idxNotSelectedDimension = +groupBy.indexOf(
        groupBy?.filter(
          (el, i) =>
            ![
              idxSelectedDimension,
              idxDimensionSubstitute,
              idxStackDimensionSubstitute,
            ].includes(i),
        )[0],
      );

      const idx = [];

      // eslint-disable-next-line no-restricted-syntax
      for (const s of series) {
        if (s.id) {
          const columnsArr = labelMap[s.id] || s.id.split(' | ');

          idx.push({
            id: s.id,
            key: columnsArr[idxSelectedDimension],
            stackDimSub: columnsArr[idxStackDimensionSubstitute],
            dimSub: columnsArr[idxDimensionSubstitute],
          });
        }
      }

      const hasSeriesDimension = idxNotSelectedDimension !== -1;
      const serNames = hasSeriesDimension
        ? [
            ...new Set(
              series
                ?.map(s => {
                  if (s.id) {
                    const columnsArr = labelMap[s.id] || s.id.split(' | ');

                    const hasSubCol = idxDimensionSubstitute !== -1;

                    return hasSubCol
                      ? [
                          columnsArr[idxNotSelectedDimension],
                          columnsArr[idxDimensionSubstitute],
                        ]
                      : columnsArr[idxNotSelectedDimension];
                  }
                  return '';
                })
                .map(e => JSON.stringify(e)),
            ),
          ].map(e => JSON.parse(e))
        : [''];

      const unsortedNewSeriesDim = [
        ...new Set(
          idx.map(i =>
            stackDimensionSubstitute
              ? `${i.key}${rightSideRemoveSeaprator}${i.stackDimSub}`
              : i.key,
          ),
        ),
      ].sort((a, b) => +a - +b);

      const labels = sortBySelector(
        data.map(d => d[substituteColumn || xAxisOrig]),
        selectorsMap,
      );
      // при подмене оси 100% опознаём по исходному значению оси
      const xAxisValueByLabel = new Map(
        data.map(d => [d[substituteColumn || xAxisOrig], d[xAxisOrig]]),
      );
      const xAxisLabelTotalsRank = totalsRank
        ? (label: any) => totalsRank([label, xAxisValueByLabel.get(label)])
        : null;
      // «Sort Sub Series Ascending» не зеркало: 100% остаются первыми
      const xAxisLabels = sortSubSeriesAscending
        ? pinTotalsFirst(labels, xAxisLabelTotalsRank)
        : reverseKeepingTotals(labels, xAxisLabelTotalsRank);

      const serParts = buildSerParts(serNames);
      const dimPartsMap = buildDimPartsMap(unsortedNewSeriesDim);

      // «X-Axis Sort Ascending» зеркалит внешнюю ось целиком, вместе с 100%
      const pinnedXAxisOrder = pinTotalsFirst(
        formXAxisOrder(
          unsortedNewSeriesDim,
          xAxisLabels,
          serParts,
          dimPartsMap,
        ),
        totalsRank,
      );

      const newSeriesDim = xAxisSortSeriesAscending
        ? pinnedXAxisOrder
        : [...pinnedXAxisOrder].reverse();

      const othersDataMap = newSeriesDim.flatMap(el =>
        xAxisLabels.map(x => ({ xAxisPrimary: x, xAxisSecondary: el })),
      );

      // исходные значения оси L1 (при подмене на ней — значения подменной
      // колонки) по позициям, в том же порядке, что и данные оси ниже
      const level1OriginalValues = substituteColumn
        ? newSeriesDim.flatMap(() =>
            xAxisLabels.map(label => xAxisValueByLabel.get(label)),
          )
        : undefined;

      const newXAxis = [
        {
          show: showXaxis,
          nameLocation: 'middle',
          type: 'category',
          axisLabel: {
            hideOverlap: true,
            formatter: formattedValue,
            rotate: xAxisLabelRotation,
          },

          data: newSeriesDim.flatMap(() => xAxisLabels),
        },
        {
          show: showXaxis,
          position: 'bottom',
          offset: 30,
          type: 'category',
          axisLabel: {
            hideOverlap: true,
            formatter: formattedValue,
            rotate: xAxisLabelRotation,
          },
          axisLine: {
            show: false,
          },
          axisTick: {
            show: false,
          },
          data: newSeriesDim,
        },
      ];

      const rawDataInfo = newSeriesDim.flatMap(s =>
        xAxisLabels.map(x => ({ x, dim: s })),
      );

      const { series: unsortedSeries, aggregates: stackAggregates } =
        formSeriesData(rawDataInfo, serNames, serParts, dimPartsMap);

      const seriesOrder = () => {
        // console.log('series order', sortSeriesType);
        if (sortSeriesType === 'max') {
          return unsortedSeries
            .map(s => ({
              name: s.name,
              value: Math.max(...s.data.map(d => d[1])),
            }))
            .sort((a, b) => a.value - b.value)
            .map(s => s.name);
        }
        if (sortSeriesType === 'min') {
          return unsortedSeries
            .map(s => ({
              name: s.name,
              value: Math.min(...s.data.map(d => d[1])),
            }))
            .sort((a, b) => b.value - a.value)
            .map(s => s.name);
        }
        if (sortSeriesType === 'sum') {
          return unsortedSeries
            .map(s => ({
              name: s.name,
              value: s.data.reduce((pv, cv) => pv + cv[1], 0),
            }))
            .sort((a, b) => a.value - b.value)
            .map(s => s.name);
        }
        if (sortSeriesType === 'avg') {
          return unsortedSeries
            .map(s => ({
              name: s.name,
              value: s.data.reduce((pv, cv) => pv + cv[1], 0) / s.data.length,
            }))
            .sort((a, b) => a.value - b.value)
            .map(s => s.name);
        }
        if (sortSeriesType === 'name') {
          const res = findInCols(
            unsortedSeries.map(s => ({
              ...s,
              copyName: s.name,
            })),
            selectorsMap,
            'full',
          ).map(s => s?.name);

          // return sortBySelector(
          //   unsortedSeries.map(s => s.name),
          //   selectorsMap,
          // );
          return res;
          // .reverse();
        }

        return unsortedSeries.map(s => s.name);
      };

      // «Sort Series Ascending» не зеркало: 100%-серии остаются первыми
      const seriesOrders = sortSeriesAscending
        ? pinTotalsFirst(seriesOrder(), totalsRank)
        : reverseKeepingTotals(seriesOrder(), totalsRank);

      // console.log('final series order', seriesOrders);

      const sortedColorScale = getIsolatedColorScale(colorScheme as string);

      const seriesOrderMap = new Map<any, number>();
      seriesOrders.forEach((name, orderIdx) => {
        seriesOrderMap.set(name, orderIdx);
      });

      const newSeries = unsortedSeries
        .map(s => ({ ...s, order: seriesOrderMap.get(s.name) ?? -1 }))
        .sort((a, b) => a.order - b.order)
        .map(s => ({
          ...s,
          itemStyle: {
            color: sortedColorScale(s.name),
          },
        }));

      return {
        series:
          showPercent && !formData.addOthersInResult
            ? normalizeBarSeriesToPercent(newSeries)
            : newSeries,
            stackAggregates.totals,
            isHorizontal,
        xAxis: newXAxis,
        dataMap: rawDataInfo,
        othersDataMap,
        xAxisOriginalValues: level1OriginalValues,
      };
    }

    // исходные значения подменённой оси по позициям категорий (строки в
    // итоговом порядке extractSeries)
    return {
      series,
      xAxis,
      dataMap: undefined,
      othersDataMap: undefined,
      xAxisOriginalValues: substituteColumn
        ? rowOrder.map(index => rebasedData[index]?.[xAxisLabel])
        : undefined,
    };
  };

  const {
    xAxis: newXaxis,
    series: newSeries,
    dataMap,
    othersDataMap,
    xAxisOriginalValues,
  } = formSeries(series);

  const dynamicAxisBounds: DynamicAxisBoundsSpec | undefined =
    dynamicYAxisMax &&
    !showPercent &&
    yAxisMax === undefined &&
    stack !== StackControlsValue.Stream
      ? {
          axisKey: isHorizontal ? 'xAxis' : 'yAxis',
          valueIndex: isHorizontal ? 0 : 1,
          // useGroup series are hardcoded stack: 'one', so they are always stacked
          stacked: Boolean(stack) || Boolean(useGroup),
          applyMax: true,
          labelHeadroom:
            Boolean(showValue) &&
            !labelsHidden &&
            resolvedStackedValueLabelsMode !== 'segments',
          tickStep: valueAxisTickStep,
        }
      : undefined;

 const categoryTooltipFormatter = getXAxisCategoryFormatter(true, chartLevel);

  const buildTooltipFormatter =
    (compactCtx?: {
      markets: any[];
      products: any[];
      resolveGridIndex: (param: any) => number;
    }) =>
    (params: any) => {
      const [xIndex, yIndex] = isHorizontal ? [1, 0] : [0, 1];
      const primaryParam = richTooltip ? params?.[0] : params;
      if (!primaryParam) return '';
      const rawValue = primaryParam.value ?? primaryParam.data;
      const xValue: number = Array.isArray(rawValue)
        ? rawValue[xIndex]
        : primaryParam.dataIndex;
      const forecastValue: any[] = richTooltip
        ? Array.isArray(params)
          ? [...params]
          : [params]
        : [params];

      if (richTooltip && tooltipSortByMetric) {
        forecastValue.sort((a, b) => {
          const aVal = Array.isArray(a?.data)
            ? a.data[yIndex]
            : Array.isArray(a?.value)
              ? a.value[yIndex]
              : -Infinity;
          const bVal = Array.isArray(b?.data)
            ? b.data[yIndex]
            : Array.isArray(b?.value)
              ? b.value[yIndex]
              : -Infinity;
          return (Number(bVal) || 0) - (Number(aVal) || 0);
        });
      }

      const rows: string[] = [];
      const forecastValues: Record<string, ForecastValue> =
        extractForecastValuesFromTooltipParams(
          forecastValue.map(v => ({
            ...v,
            seriesId: v.seriesName || v.seriesName,
          })),
          isHorizontal,
        );

      Object.keys(forecastValues).forEach(key => {
        const value = forecastValues[key];
        if (value.observation === 0 && stack) {
          return;
        }
        // if there are no dimensions, key is a verbose name of a metric,
        // otherwise it is a comma separated string where the first part is metric name
        const formatterKey =
          groupBy.length === 0 ? inverted[key] : labelMap[key]?.[0];
        const content = formatForecastTooltipSeries({
          ...value,
          seriesName: seriesNameFormatter(key),
          formatter:
            tooltipNumberFormatter ??
            (forcePercentFormatter
              ? percentFormatter
              : getCustomFormatter(customFormatters, metrics, formatterKey) ??
                defaultFormatter),
        });
        const contentStyle =
          key === focusedSeries ? 'font-weight: 700' : 'opacity: 0.7';
        rows.push(
          `<span style="${contentStyle}">${content} ${
            showPercent ? '%' : ''
          }</span>`,
        );
      });

      if (useGroup) {
        let dimLabel: any;
        let prodLabel: any;
        if (compactCtx) {
          const gridIdx = compactCtx.resolveGridIndex(primaryParam);
          dimLabel = compactCtx.markets[gridIdx];
          prodLabel = compactCtx.products[+xValue];
        } else {
          dimLabel = dataMap?.[+xValue]?.dim;
          prodLabel = dataMap?.[+xValue]?.x;
        }
        rows.unshift(
          `${categoryTooltipFormatter?.(dimLabel)} ${categoryTooltipFormatter?.(
            prodLabel,
          )}`,
        );
      } else {
        rows.unshift(`${tooltipFormatter(xValue)}`);
      }
      return rows.join('<br />');
    };

  const echartOptions: EChartsCoreOption = {
    useUTC: true,
    grid: {
      ...defaultGrid,
      ...padding,
    },
    xAxis: newXaxis,
    yAxis,
    __dynamicAxisBounds: dynamicAxisBounds,
    // для факт-лимита: исходные значения подменённой оси (L1 в режиме стека)
    // и признак, что точки адресуют категорию индексом
    ...(substituteColumn
      ? {
          [AXIS_ORIGINAL_VALUES]: xAxisOriginalValues,
          [AXIS_POINTS_BY_INDEX]: true,
        }
      : {}),
    tooltip: {
      ...getDefaultTooltip(refs),
      show: !inContextMenu,
      trigger: richTooltip ? 'axis' : 'item',
      formatter: buildTooltipFormatter(),
    },
    legend: {
      ...getAdvancedLegendProps(
        legendType,
        legendFontSize,
        legendOrientation,
        showLegend,
        theme,
        zoomable,
        legendState,
      ),
      padding: [5, 0, 0, 0],
      data: useGroup
        ? newSeries?.map(s => s.name)
        : // .reverse()
          (legendData as string[]),
      formatter: (value: string) => {
        const val = seriesNameFormatter(value);
        return val.length > 80 ? `${val.slice(0, 80)}...` : val;
      },
    },
    series: substituteColumn
      ? newSeries
          ?.filter(s => s.name !== substituteColumn)
          .map(s => ({
            ...s,
            data: s.data.map((r, i) => (isHorizontal ? [r[0], i] : [i, r[1]])),
          }))
      : newSeries,
    toolbox: {
      show: zoomable,
      top: TIMESERIES_CONSTANTS.toolboxTop,
      right: TIMESERIES_CONSTANTS.toolboxRight,
      feature: {
        dataZoom: {
          ...(stack ? { yAxisIndex: false } : {}), // disable y-axis zoom for stacked charts
          title: {
            zoom: t('zoom area'),
            back: t('restore zoom'),
          },
        },
      },
    },
    dataZoom: zoomable
      ? [
          {
            type: 'slider',
            start: TIMESERIES_CONSTANTS.dataZoomStart,
            end: TIMESERIES_CONSTANTS.dataZoomEnd,
            bottom: TIMESERIES_CONSTANTS.zoomBottom,
            yAxisIndex: isHorizontal ? 0 : undefined,
          },
        ]
      : [],
  };

  const onFocusedSeries = (seriesName: string | null) => {
    focusedSeries = seriesName;
  };
  
  const customizedOptions = applyCustomSettings(
    echartOptions,
    { ...formData, orientation: barOrientation, othersDataMap },
    chartProps,
  );
  // Others и итоги рассчитываются в абсолютных значениях до перевода в проценты.
  if (showPercent && useGroup && formData.addOthersInResult) {
    customizedOptions.series = normalizeBarSeriesToPercent(
      customizedOptions.series,
    );
  }
  if (
    (stack || useGroup) &&
    showValue &&
    !labelsHidden &&
    !onlyTotal &&
    Number(percentageThreshold) > 0
  ) {
    customizedOptions.series = applyStackedLabelThreshold(
      customizedOptions.series,
      Number(percentageThreshold),
      isHorizontal,
      legendState,
    );
  }

  const compactYAxisFormatter =
    (showPercent
      ? (v: number | string) => `${v} %`
      : getYAxisFormatter(
          metrics,
          forcePercentFormatter,
          customFormatters,
          defaultFormatter,
          yAxisFormat,
        )) ??
    defaultFormatter ??
    ((value: number | string) => String(value));

  const finalEchartOptions = useCompactMarketGroups
    ? applyCompactMarketGroupsPostProcess(customizedOptions, {
        chartWidth: width,
        chartHeight: height,
        groupGapPct: compactMarketGroupsGapPct,
        xAxisLabelRotation,
        xAxisLabelFontSize,
        xAxisMargin,
        showXaxis: Boolean(showXaxis),
        showYaxis: formData.showYAxis !== false && Boolean(showYaxis),
        minorTicks: Boolean(minorTicks),
        yAxisTitle,
        yAxisFormatter: compactYAxisFormatter,
        formatXValue: formattedValue,
        showPercent: Boolean(showPercent),
        percentageThreshold,
        resolvedStackedValueLabelsMode,
        formatStackValue,
        legendState,
        legendOrientation,
        rightSideRemoveSeparator: rightSideRemoveSeaprator,
        buildTooltipFormatter,
      })
    : customizedOptions;

  return {
    echartOptions: finalEchartOptions,
    emitCrossFilters,
    formData,
    groupby: groupBy,
    height,
    labelMap,
    selectedValues,
    setDataMask,
    setControlValue,
    width,
    legendData: Array.isArray((finalEchartOptions as any).legend?.data)
      ? ((finalEchartOptions as any).legend.data as string[])
      : legendData,
    onContextMenu,
    onLegendStateChanged,
    onFocusedSeries,
    xValueFormatter: tooltipFormatter,
    xAxis: {
      label: xAxisLabel,
      type: xAxisType,
    },
    refs,
    coltypeMapping: dataTypes,
  };
}

// как работчают подстановочные
// по Х - как обычно
// Dimension to stack by substitute - разворачивет вторую ось Х по тому что в нее выберешь
// Dimension substitut - нужно выбрать если используешь 4 измерения (тоесть выбираешь 4тое чтобы доразвернуть 3е) и чтобы показывались названия точно из 3го нужно выбрать 4е в селекторе