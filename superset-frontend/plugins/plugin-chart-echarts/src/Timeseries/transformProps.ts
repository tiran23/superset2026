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
  applyCustomSettings,
  AXIS_ORIGINAL_VALUES,
  AXIS_POINTS_BY_INDEX,
  AxisType,
  DynamicAxisBoundsSpec,
  OTHERS_SERIES_NAME,
  buildCustomFormatters,
  createTotalsMatcher,
  CurrencyFormatter,
  ensureIsArray,
  GenericDataType,
  getCustomFormatter,
  getFactLimit,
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
  limitIndicesKeepingTotals,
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
  ForecastSeriesEnum,
  ForecastValue,
  LegendOrientation,
  Refs,
} from '../types';
import {
  extractAnnotationLabels,
  getAnnotationData,
} from '../utils/annotation';
import { parseAxisBound } from '../utils/controls';
import { convertInteger } from '../utils/convertInteger';
// import {
//   LABEL_AUTO_FIT_KEY,
//   resolveLabelAutoFitBounds,
// } from '../utils/labelAutoFit';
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
  applyFactSortLimitAndMirror,
  calculateLowerLogTick,
  dedupSeries,
  extractDataTotalValues,
  extractSeries,
  extractShowValueIndexes,
  getFactLimitedIndices,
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
} from './transformers';
import {
  EchartsTimeseriesChartProps,
  EchartsTimeseriesFormData,
  LabelStep,
  OrientationType,
  TimeseriesChartTransformedProps,
} from './types';

const inQuotesReplace = (text: string) => {
  if (!text) {
    return text;
  }

  const openIdx = text.indexOf('(');
  const closeIdx = text.indexOf(')');

  // Если есть обе скобки и они в правильном порядке
  if (openIdx !== -1 && closeIdx !== -1 && openIdx < closeIdx) {
    return text.substring(openIdx + 1, closeIdx);
  }
  return text;
};

const findExtKey = (key: string, externalCodes: ExternalCode[]): string => {
  const formedLabel = inQuotesReplace(key);
  return externalCodes.find(e => e.ext_code === formedLabel)?.sdesc_ru || key;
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
      f: ['Misc|<--|some text', 'Shooter', 'Adventure'],
      a: ['Ubisoft|<--|fuck', 'Electronic Arts', 'Activision'],
    },
  } = chartProps;

  let focusedSeries: string | null = null;

  const {
    verboseMap = {},
    columnFormats = {},
    currencyFormats = {},
  } = datasource;
  const [queryData] = queriesData;

  // TODO korus: переписать по уточнению требований

  const substituteColumn =
    typeof formData.xAxisSubstitute === 'string'
      ? formData.xAxisSubstitute
      : undefined;

  const { data = [], label_map = {} } =
    queryData as TimeseriesChartDataResponseResult;

  const dataTypes = getColtypesMapping(queryData);
  const annotationData = getAnnotationData(chartProps);

  const {
    area,
    annotationLayers,
    colorScheme,
    contributionMode,
    forecastEnabled,
    groupby,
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
    paddingRight = 0,
    percentageThreshold,
    richTooltip,
    seriesType,
    showLegend,
    showValue,
    sliceId,
    sortSeriesType,
    sortSeriesAscending,
    timeGrainSqla,
    timeCompare,
    stack,
    tooltipTimeFormat,
    tooltipSortByMetric,
    truncateXAxis,
    truncateYAxis,
    dynamicYAxisMin,
    dynamicYAxisMax,
    xAxis: xAxisOrig,
    xAxisBounds,
    xAxisForceCategorical,
    xAxisLabelRotation,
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
    valueFontSize,
    labelAutoFit,
    labelFontSizeMin,
    labelFontSizeMax,
    stackedValueLabelsMode,
    dynamicTotalHide,
    labelHideThreshold,
    labelCountHideMode,
    labelCountHideThreshold,
    labelCountHideCharRules,
  }: EchartsTimeseriesFormData = { ...DEFAULT_FORM_DATA, ...formData };
  const resolvedStackedValueLabelsMode =
    stackedValueLabelsMode || (onlyTotalLegacy ? 'total' : 'segments');
  const onlyTotal = resolvedStackedValueLabelsMode === 'total';
  const refs: Refs = {};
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
  const isHorizontal = orientation === OrientationType.Horizontal;
  const { totalStackedValues, thresholdValues } = extractDataTotalValues(
    rebasedData,
    {
      stack,
      percentageThreshold,
      xAxisCol: xAxisLabel,
      legendState,
    },
  );
  const extraMetricLabels = extractExtraMetrics(chartProps.rawFormData).map(
    getMetricLabel,
  );

  const isMultiSeries = false;
  // const isMultiSeries = groupBy.length || metrics?.length > 1;

  const selectorsMap = {
    fulldesc: selectedSelectors ? selectedSelectors.selectedProducts : [],
    mkt_name: selectedSelectors ? selectedSelectors.selectedMarkets : [],
  };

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

  // Факт-лимит по оси применяется к строкам до сборки серий, чтобы
  // «Y-Axis Sort Ascending» мог зеркалить уже урезанный порядок.
  // Только для бар-чарта и только когда лимит режет ось, а не серии.
  const rawFormData = chartProps.rawFormData as any;
  const factSortEnabled = Boolean(
    rawFormData?.use_sort_by_fact && rawFormData?.sort_by_fact,
  );
  const factLimitBy = rawFormData?.factLimitBy ?? rawFormData?.fact_limit_by;
  const factRowLimit =
    rawFormData?.viz_type === 'echarts_timeseries_bar' &&
    factSortEnabled &&
    (!factLimitBy || factLimitBy === 'axis')
      ? getFactLimit(rawFormData)
      : null;
  // одно выражение на extractSeries и на выравнивание thresholdValues ниже —
  // иначе они разъедутся, если isMultiSeries снова станет вычисляемым
  const effectiveXAxisSortAsc = isMultiSeries ? undefined : xAxisSortAsc;
  // индексы считаются по rebasedData: extractSeries строит свои строки из него
  // в том же порядке, и thresholdValues выровнен по нему же.
  // substituteColumn — тот же признак, по которому ниже заполняется xAxis.data,
  // то есть по нему же limitByAxis выбирал свою ветку отбора
  const factLimitAxisValues = rebasedData.map(
    row => row[substituteColumn || xAxisLabel],
  );
  // 100% рынок/продукт: вне сортировки, первыми и всегда внутри лимита.
  // Опознаём по самой оси, а не по подмене (x_axis_substitute)
  const totalsRank =
    createTotalsMatcher({ formData: rawFormData })?.rank ?? null;
  const totalsRankAt = totalsRank
    ? (index: number) =>
        totalsRank([
          rebasedData[index]?.[xAxisLabel],
          rebasedData[index]?.[substituteColumn || xAxisLabel],
        ])
    : null;
  const factLimitedIndices = getFactLimitedIndices(
    factLimitAxisValues,
    factRowLimit,
    Boolean(substituteColumn),
    totalsRankAt,
  );
  // Лимит по оси без сортировки по факту при закреплении 100% тоже режем до
  // сборки серий — уже по итоговому порядку (см. extractSeries). Без
  // закрепления — прежний путь через applyFactLimitsToOptions
  const axisRowLimit =
    totalsRank && !factRowLimit && (!factLimitBy || factLimitBy === 'axis')
      ? getFactLimit(rawFormData)
      : null;
  // В ветке с явной осью limitByAxis выставлял axis.data = axisLabels.slice(0, limit)
  // отдельно от фильтра серий по вхождению — при дублях меток на оси остаётся
  // меньше, чем точек в сериях.
  const factLimitedAxisLabels =
    factLimitedIndices && substituteColumn && factRowLimit
      ? applyFactSortLimitAndMirror(factLimitAxisValues, {
          keptIndices: limitIndicesKeepingTotals(
            factLimitAxisValues.length,
            factRowLimit,
            totalsRankAt,
          ),
          xAxisSortAsc: effectiveXAxisSortAsc,
        })
      : null;

  const extractedSeries = extractSeries(
    rebasedData,
    {
      fillNeighborValue: stack && !forecastEnabled ? 0 : undefined,
      xAxis: substituteColumn || xAxisLabel,
      yAxis: yAxisLabel,
      extraMetricLabels,
      stack,
      totalStackedValues,
      isHorizontal,
      xAxisSort: findExtKey(
        xAxisSort,
        formData.customizeOptions?.externalCodes || [],
      ),
      xAxisSortAsc: effectiveXAxisSortAsc,
      sortSeriesType,
      sortSeriesAscending,
      xAxisSortSeries: isMultiSeries ? xAxisSortSeries : undefined,
      xAxisSortSeriesAscending: isMultiSeries
        ? xAxisSortSeriesAscending
        : undefined,
      enableCustomSort: true,
      // formData здесь в camelCase, snake_case-флаг есть только в rawFormData
      useSortByFact: rawFormData?.use_sort_by_fact,
      factLimitedIndices,
      totalsRank,
      totalsKey: xAxisLabel,
      axisRowLimit,
    },
    selectedSelectors,
  );
  const [rawSeries, sortedTotalValues, minPositiveValue, rowOrder] =
    extractedSeries;

  const xAxisPointCount = Math.max(
    0,
    ...rawSeries.map(s => s.data?.length ?? 0),
  );
  const labelsHidden =
    labelHideThreshold != null &&
    labelHideThreshold !== '' &&
    (rawSeries[0]?.data?.length ?? 0);

  // thresholdValues выровнен по строкам rebasedData и читается форматтером как
  // thresholdValues[dataIndex], но через extractSeries не проходит — переносим
  // на него итоговый порядок строк (сортировка, закрепление 100%, факт-лимит,
  // зеркало), иначе пороги скрытия подписей уедут на чужие категории.
  // (showValueIndexes считается ниже уже по переупорядоченным rawSeries, ему
  // правка не нужна.)
  const alignedThresholdValues = thresholdValues.length
    ? rowOrder.map(index => thresholdValues[index])
    : thresholdValues;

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
  const seriesContexts = extractForecastSeriesContexts(
    Object.values(rawSeries).map(series => series.name as string),
  );
  const isAreaExpand = stack === StackControlsValue.Expand;
  const xAxisDataType = dataTypes?.[xAxisLabel] ?? dataTypes?.[xAxisOrig];

  const xAxisType = getAxisType(stack, xAxisForceCategorical, xAxisDataType);
  const series: SeriesOption[] = [];

  const forcePercentFormatter = Boolean(contributionMode || isAreaExpand);
  const valueAxisTickStep = getValueAxisTickStep(yAxisFormat, {
    forcePercent: forcePercentFormatter,
    logAxis,
  });
  const percentFormatter = getPercentFormatter(yAxisFormat);
  const defaultFormatter = currencyFormat?.symbol
    ? new CurrencyFormatter({ d3Format: yAxisFormat, currency: currencyFormat })
    : getNumberFormatter(yAxisFormat);
  const customFormatters = buildCustomFormatters(
    metrics,
    currencyFormats,
    columnFormats,
    yAxisFormat,
    currencyFormat,
  );

  const maxAbs = Math.max(0, ...sortedTotalValues.map(Math.abs));
  const maxLabelChars = String(defaultFormatter(maxAbs)).length;

  const MANUAL_STEPS: Record<string, LabelStep> = {
    all: 1,
    skip_1: 2,
    skip_2: 3,
    skip_3: 4,
    edges: 'edges',
  };

  // значение при настройках по умолчанию у чарта
  const Y_AXIS_LABEL_PX = 24;

  let cachedStep: LabelStep | undefined;
  const resolveStep = (): LabelStep => {
    if (cachedStep === undefined) {
      cachedStep = computeLabelStepWidthMode();
    }
    return cachedStep;
  };

  // определение шага по режиму (в случае с по краям пока 99)
  const stepRank = (s: LabelStep) => (s === 'edges' ? 99 : s);
  const getMaxLabelChars = (): number => {
    let max = 0;
    rawSeries.forEach(
      s =>
        s.data?.forEach((point: any) => {
          const v = Array.isArray(point) ? point[1] : point?.value;
          if (typeof v !== 'number' || v === 0) return;
          max = Math.max(max, String(defaultFormatter(v)).length);
        }),
    );
    return max;
  };

  const getCharStep = (maxChars: number): LabelStep | null => {
    const rules = (labelCountHideCharRules ?? [])
      .filter(r => Number.isFinite(r?.maxChars) && r?.step in MANUAL_STEPS)
      .sort((a, b) => a.maxChars - b.maxChars);
    if (!rules.length) return 1;
    const rule = rules.find(r => maxChars <= r.maxChars);
    return rule ? MANUAL_STEPS[rule.step] : null;
  };

  // старый алгоритм "авто" определение ширины шага
  const computeWidthStep = (): LabelStep => {
    const size = isHorizontal
      ? height - Number(padding.top ?? 0) - Number(padding.bottom ?? 0)
      : width -
        Number(padding.left ?? 0) -
        Number(padding.right ?? 0) -
        Y_AXIS_LABEL_PX;

    const slot = Math.max(size, 0) / xAxisPointCount;
    const labelSize = isHorizontal
      ? valueFontSize + 6
      : maxLabelChars * valueFontSize + 9;

    const step = Math.ceil(labelSize / slot);
    return step <= 1 ? 1 : step <= 4 ? (step as LabelStep) : 'edges';
  };

  const computeLabelStep = (): LabelStep => {
    if (labelCountHideMode && labelCountHideMode !== 'auto') {
      return MANUAL_STEPS[labelCountHideMode];
    }
    if (!xAxisPointCount) return 1;

    const widthStep = computeWidthStep();
    if (xAxisPointCount < Number(labelCountHideThreshold ?? 0))
      return widthStep;

    // новая реализация через символы
    const charStep = getCharStep(getMaxLabelChars());
    // todo:
    // fallback (хотя не могу разобрать возможен ли)
    if (charStep === null) return widthStep;
    // decide: выбирается более строгий из двух возможных
    // это на условии чтобы не стало хуже если что, так как вдруг будут очень узкие бары
    return stepRank(charStep) > stepRank(widthStep) ? charStep : widthStep;
  };

  // тестовый метод по вычитыванию ширины баров (расстояние между ними)
  // при более чем 3 барах
  const computeLabelStepWidthMode = (): LabelStep => {
    if (labelCountHideMode && labelCountHideMode !== 'auto')
      return MANUAL_STEPS[labelCountHideMode];
    if (xAxisPointCount < 3) return MANUAL_STEPS.all;
    const yAxisPx =
      String(defaultFormatter(maxAbs)).length *
        (Number(valueFontSize ?? 0) * 0.6) +
      10;
    const size = !isHorizontal
      ? width - Number(padding.right ?? 0) - Number(padding.left ?? 0) - yAxisPx
      : height - Number(padding.top ?? 0) - Number(padding.bottom ?? 0);
    const slot = Math.max(size, 0) / xAxisPointCount;
    const step = Math.ceil(
      (maxLabelChars * (Number(valueFontSize ?? 0) * 0.6) + 8 + 8) / slot,
    );
    return step <= 1 ? 1 : step <= 4 ? (step as LabelStep) : 'edges';
  };

  const lastIndex = xAxisPointCount - 1;

  const isLabelVisible = (i: number) => {
    const step = resolveStep();
    return step === 'edges'
      ? i === 0 || i === lastIndex
      : (lastIndex - i) % step === 0;
  };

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
        isLabelVisible,
        onlyTotal,
        stackedValueLabelsMode: resolvedStackedValueLabelsMode,
        dynamicTotalHide,
        percentScaledTotals: forcePercentFormatter,
        totalStackedValues: sortedTotalValues,
        positiveStackedValues,
        negativeStackedValues,
        showValueIndexes,
        thresholdValues: alignedThresholdValues,
        richTooltip,
        sliceId,
        isHorizontal,
        lineStyle,
        seriesIndex,
        valueFontSize,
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

  const applyDynamicMin = Boolean(dynamicYAxisMin) && yAxisMin === undefined;
  const applyDynamicMax =
    Boolean(dynamicYAxisMax) &&
    yAxisMax === undefined &&
    stack !== StackControlsValue.Stream;

  // transformSeries strips the forecast suffix off `name` but keeps it on `id`
  const seriesKey = (s: any) => String(s?.id ?? s?.name ?? '');
  const plottedSeriesIds = new Set(rawSeries.map(seriesKey));
  const dynamicAxisBounds: DynamicAxisBoundsSpec | undefined =
    applyDynamicMin || applyDynamicMax
      ? {
          axisKey: isHorizontal ? 'xAxis' : 'yAxis',
          valueIndex: isHorizontal ? 0 : 1,
          stacked: Boolean(stack),
          applyMin: applyDynamicMin,
          applyMax: applyDynamicMax,
          labelHeadroom:
            Boolean(showValue) && resolvedStackedValueLabelsMode !== 'segments',
          tickStep: valueAxisTickStep,
          seriesPredicate: (s: any) =>
            // annotation layers are drawn on the same axis but must not scale it
            (plottedSeriesIds.has(seriesKey(s)) ||
              s?.name === OTHERS_SERIES_NAME) &&
            extractForecastSeriesContext(seriesKey(s)).type ===
              ForecastSeriesEnum.Observation,
        }
      : undefined;

  const { chartLevel } = formData.customizeOptions?.lastNOptions || {
    chartLevel: undefined,
  };

  // Подписи фактов из estimatedFacts помечаем звёздочкой в легенде и тултипах.
  // Значения оси X через этот форматтер не проходят - там только категории.
  const seriesNameFormatter = withFactStar(
    getXAxisCategoryFormatter(true, chartLevel) ?? String,
    getStarredFactLabels(
      queryData?.estimatedFacts,
      formData.customizeOptions?.externalCodes,
    ),
  );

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
    paddingRight,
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

  const xAxisRaw =
    factLimitedAxisLabels ??
    (substituteColumn
      ? series[0]?.data?.map(r => (isHorizontal ? r[1] : r[0]))
      : undefined);

  // const xAxisData = xAxisRaw
  //   ? sortBySelector(xAxisRaw, selectorsMap)
  //   : undefined;

  let xAxis: any = {
    type: xAxisType,
    // data: xAxisData,
    data: xAxisRaw,
    name: xAxisTitle,
    nameGap: convertInteger(xAxisTitleMargin),
    nameLocation: 'middle',
    axisLabel: {
      hideOverlap: true,
      formatter: (value: string, index: number) =>
        // if (substituteColumn) {
        //   return formattedValue(data[index][substituteColumn]);
        // }

        formattedValue(value),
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
    ...defaultYAxis,
    type: logAxis ? AxisType.Log : AxisType.Value,
    min: yAxisMin,
    max: yAxisMax,
    minInterval: valueAxisTickStep,
    minorTick: { show: minorTicks },
    minorSplitLine: { show: minorSplitLine },
    axisLabel: {
      formatter: getYAxisFormatter(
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

  const echartOptions: EChartsCoreOption = {
    useUTC: true,
    grid: {
      ...defaultGrid,
      ...padding,
    },
    xAxis,
    yAxis,
    __dynamicAxisBounds: dynamicAxisBounds,
    // Факт-лимит уже применён к строкам выше
    __factLimitApplied: factLimitedIndices !== null,
    // при подменённой оси: исходные значения оси по позициям категорий и
    // признак, что точки адресуют категорию индексом (для limitByAxis)
    ...(substituteColumn
      ? {
          [AXIS_ORIGINAL_VALUES]: rowOrder.map(
            index => rebasedData[index]?.[xAxisLabel],
          ),
          [AXIS_POINTS_BY_INDEX]: true,
        }
      : {}),
    tooltip: {
      ...getDefaultTooltip(refs),
      show: !inContextMenu,
      trigger: richTooltip ? 'axis' : 'item',
      formatter: (params: any) => {
        const [xIndex, yIndex] = isHorizontal ? [1, 0] : [0, 1];
        const xValue: number = richTooltip
          ? params[0].value[xIndex]
          : params.value[xIndex];
        const forecastValue: any[] = richTooltip ? params : [params];

        if (richTooltip && tooltipSortByMetric) {
          forecastValue.sort((a, b) => b.data[yIndex] - a.data[yIndex]);
        }

        const rows: string[] = [];
        const forecastValues: Record<string, ForecastValue> =
          extractForecastValuesFromTooltipParams(forecastValue, isHorizontal);

        Object.keys(forecastValues).forEach(key => {
          const value = forecastValues[key];
          if (value.observation === 0 && stack) {
            return;
          }
          const originalNumberFormatter = getNumberFormatter(',d');
          // if there are no dimensions, key is a verbose name of a metric,
          // otherwise it is a comma separated string where the first part is metric name
          const formatterKey =
            groupBy.length === 0 ? inverted[key] : labelMap[key]?.[0];
          const content = formatForecastTooltipSeries({
            ...value,
            seriesName: seriesNameFormatter(key),
            formatter:
              yAxisFormat === 'treshold-billion'
                ? originalNumberFormatter
                : forcePercentFormatter
                  ? percentFormatter
                  : getCustomFormatter(
                      customFormatters,
                      metrics,
                      formatterKey,
                    ) ?? defaultFormatter,
          });
          const contentStyle =
            key === focusedSeries ? 'font-weight: 700' : 'opacity: 0.7';
          rows.push(
            `<span style="${contentStyle}">${content.replaceAll(
              ',',
              ' ',
            )}</span>`,
          );
        });
        if (stack) {
          rows.reverse();
        }
        rows.unshift(
          `${
            substituteColumn
              ? tooltipFormatter(xAxisRaw?.[+xValue])
              : tooltipFormatter(xValue)
          }`,
        );
        return rows.join('<br />');
      },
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
      data: legendData.filter(el => el !== substituteColumn) as string[],
      formatter: value => {
        const val = seriesNameFormatter(value);
        return val.length > 80 ? `${val.slice(0, 80)}...` : val;
      },
    },
    series: substituteColumn
      ? dedupSeries(series)
          .filter(s => s.name !== substituteColumn)
          .map(s => ({
            ...s,
            data: s.data.map((r, i) => (isHorizontal ? [r[0], i] : [i, r[1]])),
          }))
      : dedupSeries(series),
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
  // Автоподбор размера подписей — только Bar Chart; размер считает Echart.tsx
  // по раскладке после отрисовки
  const labelAutoFitSpec =
    formData.vizType === 'echarts_timeseries_bar' &&
    showValue &&
    labelAutoFit &&
    !labelsHidden
      ? {
          ...resolveLabelAutoFitBounds(labelFontSizeMin, labelFontSizeMax),
          onlyTotal: Boolean(stack) && onlyTotal,
        }
      : undefined;

  const customizedOptions = applyCustomSettings(
    echartOptions,
    formData,
    chartProps,
  );

  return {
    echartOptions: labelAutoFitSpec
      ? { ...customizedOptions, [LABEL_AUTO_FIT_KEY]: labelAutoFitSpec }
      : customizedOptions,
    emitCrossFilters,
    formData,
    groupby: groupBy,
    height,
    labelMap,
    selectedValues,
    setDataMask,
    setControlValue,
    width,
    legendData,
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
