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
import { invert } from 'lodash';
import {
  AnnotationLayer,
  AXIS_ORIGINAL_VALUES,
  AXIS_POINTS_BY_INDEX,
  AxisType,
  buildCustomFormatters,
  createTotalsMatcher,
  CurrencyFormatter,
  ensureIsArray,
  GenericDataType,
  getCustomFormatter,
  getNumberFormatter,
  getValueAxisTickStep,
  getXAxisLabel,
  isDefined,
  isEventAnnotationLayer,
  isFormulaAnnotationLayer,
  isIntervalAnnotationLayer,
  isPhysicalColumn,
  isTimeseriesAnnotationLayer,
  QueryFormData,
  QueryFormMetric,
  TimeseriesChartDataResponseResult,
  TimeseriesDataRecord,
  ValueFormatter,
  getXAxisCategoryFormatter,
  applyCustomSettings,
  applySeriesLabelThreshold,
  getAxisLabelThreshold,
  isBelowLabelThreshold,
  DynamicAxisBoundsSpec,
  OTHERS_SERIES_NAME,
  getIsolatedColorScale,
  getStarredFactLabels,
  withFactStar,
} from '@superset-ui/core';
import { getOriginalSeries, SortSeriesType } from '@superset-ui/chart-controls';
import { EChartsCoreOption, SeriesOption } from 'echarts';
import {
  DEFAULT_FORM_DATA,
  EchartsMixedTimeseriesChartTransformedProps,
  EchartsMixedTimeseriesFormData,
  EchartsMixedTimeseriesProps,
} from './types';
import {
  EchartsTimeseriesSeriesType,
  ForecastSeriesEnum,
  LabelStep,
  LegendOrientation,
  Refs,
} from '../types';
import { parseAxisBound } from '../utils/controls';
import {
  dedupSeries,
  extractDataTotalValues,
  extractSeries,
  extractShowValueIndexes,
  extractStackedSignTotals,
  getAxisType,
  getColtypesMapping,
  getLegendProps,
  getMinAndMaxFromBounds,
  getOverMaxHiddenFormatter,
} from '../utils/series';
import {
  extractAnnotationLabels,
  getAnnotationData,
} from '../utils/annotation';
import {
  extractForecastSeriesContext,
  extractForecastValuesFromTooltipParams,
  formatForecastTooltipSeries,
  rebaseForecastDatum,
} from '../utils/forecast';
import { convertInteger } from '../utils/convertInteger';
import { defaultGrid, defaultYAxis } from '../defaults';
import {
  getPadding,
  transformEventAnnotation,
  transformFormulaAnnotation,
  transformIntervalAnnotation,
  transformSeries,
  transformTimeseriesAnnotation,
} from '../Timeseries/transformers';
import { TIMEGRAIN_TO_TIMESTAMP, TIMESERIES_CONSTANTS } from '../constants';
import { getDefaultTooltip } from '../utils/tooltip';
import {
  getTooltipTimeFormatter,
  getXAxisFormatter,
  getYAxisFormatter,
} from '../utils/formatters';
import { MANUAL_STEPS } from '../Timeseries/constants';

const getFormatter = (
  customFormatters: Record<string, ValueFormatter>,
  defaultFormatter: ValueFormatter,
  metrics: QueryFormMetric[],
  formatterKey: string,
  forcePercentFormat: boolean,
) => {
  if (forcePercentFormat) {
    return getNumberFormatter(',.0%');
  }
  return (
    getCustomFormatter(customFormatters, metrics, formatterKey) ??
    defaultFormatter
  );
};

const SHIFT_INFO_COLUMN_NAME = 'shift_info';

const addSeriesShift = (
  formData,
  series,
  formatter,
  axisLabelThresholds: number[],
) => {
  // return series.map((series, index) => {
  //   if (
  //     (formData.seriesLabelAutoIndentB || formData.seriesLabelAutoIndent) &&
  //     series.type === 'scatter'
  //   ) {
  //     return {
  //       ...series,
  //       type: 'custom',
  //       renderItem: function (params: any, api: any) {
  //         const xValue = api.value(0);
  //         if (xValue === 0) return null;
  //         const yValue = api.value(1);
  //         console.log(api.style());

  //         const formattedYValue = formatter(yValue);

  //         const yValueLengthInPixels = formattedYValue.toString().length * 7.5;
  //         const coords = api.coord([xValue, api.value(index)]);
  //         const previousCoords = api.coord([xValue - 1, api.value(index)]);

  //         const xCoordsDiff = coords[0] - previousCoords[0];
  //         const x = coords[0] - xCoordsDiff / 2;
  //         const y = coords[1];

  //         return {
  //           type: 'rect',
  //           shape: {
  //             x: x - yValueLengthInPixels / 2,
  //             y: y,
  //             width: 0,
  //             height: 0,
  //           },
  //           transition: ['x', 'y'],
  //           style: { ...api.style(), textFill: 'rgba(0,0,0,1)' },
  //           //   {
  //           //     "fill": "rgba(0,0,0,1)",
  //           //     "textPosition": [
  //           //         "-50%",
  //           //         "-50%"
  //           //     ],
  //           //     "textOffset": [
  //           //         0,
  //           //         0
  //           //     ],
  //           //     "textDistance": 5,
  //           //     "fontStyle": "normal",
  //           //     "fontWeight": "normal",
  //           //     "fontSize": 11,
  //           //     "fontFamily": "sans-serif",
  //           //     "textBackgroundColor": "rgba(224,224,224,0.7)",
  //           //     "textPadding": [
  //           //         4,
  //           //         4
  //           //     ],
  //           //     "textBorderRadius": 4,
  //           //     "textFill": "rgba(0,0,0,1)",
  //           //     "text": "10.78",
  //           //     "legacy": true
  //           // }
  //         };
  //       },
  //     };
  //   }

  //   return series;
  // });

  if (formData.seriesLabelAutoIndentB || formData.seriesLabelAutoIndent) {
    // the control is a TextControl, so clearing it yields '' rather than undefined
    const labelFontSize =
      Number(formData.seriesLabelAutoIndentFontSize) ||
      DEFAULT_FORM_DATA.seriesLabelAutoIndentFontSize;
    const scatterSeries = series.find(s => s.type === 'scatter');
    const data = scatterSeries?.data;
    const scatterIndex = series.indexOf(scatterSeries);
    series.push({
      type: 'custom',
      name: SHIFT_INFO_COLUMN_NAME,
      id: SHIFT_INFO_COLUMN_NAME,
      // eslint-disable-next-line object-shorthand
      renderItem: function (params: any, api: any) {
        const xValue = api.value(0);
        if (xValue === 0) return null;
        const yValue = api.value(1);
        if (
          scatterSeries?.stack &&
          isBelowLabelThreshold(
            yValue,
            axisLabelThresholds[scatterSeries.yAxisIndex ?? 0],
          )
        ) {
          return null;
        }
        const formattedYValue = formatter(yValue);

        const coords = api.coord([xValue, api.value(scatterIndex)]);
        const previousCoords = api.coord([xValue - 1, api.value(scatterIndex)]);

        const xCoordsDiff = coords[0] - previousCoords[0];
        const x = coords[0] - xCoordsDiff / 2;
        const y = coords[1];

        // console.log(coords, previousCoords, api.value(scatterIndex), xValue);

        return {
          type: 'text',
          transition: ['x', 'y'],
          x,
          y,
          z2: 1000,
          z: 1000,
          style: {
            // ...api.style(),
            fill: 'rgba(0,0,0,1)',
            textPosition: ['-50%', '-50%'],
            textOffset: [0, 0],
            textDistance: 5,
            fontStyle: 'normal',
            fontWeight: 'normal',
            textAlign: 'center',
            textVerticalAlign: 'center',
            fontSize: labelFontSize,
            fontFamily: 'sans-serif',
            textBackgroundColor: 'rgba(224,224,224,0.7)',
            textPadding: [4, 4],
            textBorderRadius: 4,
            textFill: 'rgba(0,0,0,1)',
            legacy: true,
            text: formattedYValue,
          },
        };
      },
      data,
    });
  }

  return series;
};

export default function transformProps(
  chartProps: EchartsMixedTimeseriesProps,
): EchartsMixedTimeseriesChartTransformedProps {
  const {
    width,
    height,
    formData,
    queriesData,
    hooks,
    filterState,
    legendState,
    datasource,
    theme,
    inContextMenu,
    emitCrossFilters,
    selectedSelectors,
  } = chartProps;

  const isAxisAligned = Boolean(formData.axisAlignKey);
  let focusedSeries: string | null = null;

  const {
    verboseMap = {},
    currencyFormats = {},
    columnFormats = {},
  } = datasource;
  const { label_map: labelMap } =
    queriesData[0] as TimeseriesChartDataResponseResult;
  const { label_map: labelMapB } =
    queriesData[1] as TimeseriesChartDataResponseResult;
  const data1 = (queriesData[0].data || []) as TimeseriesDataRecord[];
  const data2 = (queriesData[1].data || []) as TimeseriesDataRecord[];
  const annotationData = getAnnotationData(chartProps);
  const coltypeMapping = {
    ...getColtypesMapping(queriesData[0]),
    ...getColtypesMapping(queriesData[1]),
  };
  const {
    area,
    areaB,
    annotationLayers,
    colorScheme,
    contributionMode,
    legendOrientation,
    legendType,
    legendMaxHeight,
    legendMaxWidth,
    legendMargin,
    logAxis,
    logAxisSecondary,
    markerEnabled,
    markerEnabledB,
    markerSize,
    markerSizeB,
    opacity,
    opacityB,
    minorSplitLine,
    minorTicks,
    seriesType,
    seriesTypeB,
    showLegend,
    showValue,
    showValueB,
    stack,
    stackB,
    truncateXAxis,
    truncateYAxis,
    dynamicYAxisMin,
    dynamicYAxisMax,
    tooltipTimeFormat,
    yAxisFormat,
    currencyFormat,
    yAxisFormatSecondary,
    currencyFormatSecondary,
    xAxisTimeFormat,
    yAxisBounds,
    yAxisBoundsSecondary,
    yAxisIndex,
    yAxisIndexB,
    yAxisTitleSecondary,
    zoomable,
    richTooltip,
    tooltipSortByMetric,
    xAxisBounds,
    xAxisLabelRotation,
    hideXAxisLabels,
    hideXAxisLine,
    groupby,
    groupbyB,
    xAxis: xAxisOrig,
    xAxisForceCategorical,
    xAxisTitle,
    yAxisTitle,
    xAxisTitleMargin,
    yAxisTitleMargin,
    yAxisTitlePosition,
    sliceId,
    timeGrainSqla,
    percentageThreshold,
    metrics = [],
    metricsB = [],
    valueFontSize: valueFontSizeRaw,
    labelCountHideMode,
    labelHideThreshold,
  }: EchartsMixedTimeseriesFormData = { ...DEFAULT_FORM_DATA, ...formData };

  // the control is a TextControl, so clearing it yields '' rather than undefined
  const valueFontSize =
    Number(valueFontSizeRaw) || DEFAULT_FORM_DATA.valueFontSize;

  const { chartLevel } = formData.customizeOptions?.lastNOptions || {
    chartLevel: undefined,
  };

  // Подписи фактов из estimatedFacts помечаем звёздочкой в легенде и тултипах.
  // estimatedFacts одинаков для обоих запросов, но берём оба на случай частичного ответа.
  const seriesNameFormatter = withFactStar(
    getXAxisCategoryFormatter(true, chartLevel) ?? String,
    getStarredFactLabels(
      [
        ...((queriesData[0] as any)?.estimatedFacts || []),
        ...((queriesData[1] as any)?.estimatedFacts || []),
      ],
      formData.customizeOptions?.externalCodes,
    ),
  );

  const substituteColumn =
    typeof formData.xAxisSubstitute === 'string'
      ? formData.xAxisSubstitute
      : undefined;

  const refs: Refs = {};
  const colorScale = getIsolatedColorScale(colorScheme as string);

  let xAxisLabel = getXAxisLabel(
    chartProps.rawFormData as QueryFormData,
  ) as string;
  if (
    isPhysicalColumn(chartProps.rawFormData?.x_axis) &&
    isDefined(verboseMap[xAxisLabel])
  ) {
    xAxisLabel = verboseMap[xAxisLabel];
  }

  // 100%-серии первыми: порядок серий здесь всегда «по убыванию», и он
  // разворачивает только обычные серии
  const totalsRank =
    createTotalsMatcher({ formData: chartProps.rawFormData })?.rank ?? null;

  const rebasedDataA = rebaseForecastDatum(data1, verboseMap);
  const [rawSeriesA, , , rowOrderA] = extractSeries(
    rebasedDataA,
    {
      fillNeighborValue: stack ? 0 : undefined,
      xAxis: substituteColumn || xAxisLabel,
      sortSeriesType: SortSeriesType.Name,
      sortSeriesAscending: false,
      useSortByFact: (chartProps.rawFormData as any)?.use_sort_by_fact,
      totalsRank,
    },
    selectedSelectors,
  );

  const rebasedDataB = rebaseForecastDatum(data2, verboseMap);
  const [rawSeriesB, , , rowOrderB] = extractSeries(
    rebasedDataB,
    {
      fillNeighborValue: stackB ? 0 : undefined,
      xAxis: substituteColumn || xAxisLabel,
      sortSeriesType: SortSeriesType.Name,
      sortSeriesAscending: false,
      useSortByFact: (chartProps.rawFormData as any)?.use_sort_by_fact,
      totalsRank,
    },
    selectedSelectors,
  );

  // по оси x собираем точки от A и B
  const xKeyOf = (p: any) => String(Array.isArray(p) ? p[0] : p?.value?.[0]);
  const xKeys: string[] = [];
  const seenX = new Set<string>();
  [...rawSeriesA, ...rawSeriesB].forEach(
    s =>
      s.data?.forEach((p: any) => {
        const k = xKeyOf(p);
        if (!seenX.has(k)) {
          seenX.add(k);
          xKeys.push(k);
        }
      }),
  );

  // хронологически упорядочиваем времена (которые приходят числами)
  if (xKeys.every(k => k !== '' && !Number.isNaN(Number(k))))
    xKeys.sort((a, b) => Number(a) - Number(b));
  const xRank = new Map(xKeys.map((k, i) => [k, i]));

  const xAxisPointCount = xKeys.length;
  const dataTypes = getColtypesMapping(queriesData[0]);
  const xAxisDataType = dataTypes?.[xAxisLabel] ?? dataTypes?.[xAxisOrig];
  const xAxisType = getAxisType(stack, xAxisForceCategorical, xAxisDataType);
  const series: SeriesOption[] = [];
  const valueAxisTickStep = getValueAxisTickStep(yAxisFormat, {
    forcePercent: !!contributionMode,
    logAxis,
  });
  const valueAxisTickStepSecondary = getValueAxisTickStep(
    yAxisFormatSecondary,
    {
      forcePercent: !!contributionMode,
      logAxis: logAxisSecondary,
    },
  );
  const formatter = contributionMode
    ? getNumberFormatter(',.0%')
    : currencyFormat?.symbol
      ? new CurrencyFormatter({
          d3Format: yAxisFormat,
          currency: currencyFormat,
        })
      : getNumberFormatter(yAxisFormat);
  const formatterSecondary = contributionMode
    ? getNumberFormatter(',.0%')
    : currencyFormatSecondary?.symbol
      ? new CurrencyFormatter({
          d3Format: yAxisFormatSecondary,
          currency: currencyFormatSecondary,
        })
      : getNumberFormatter(yAxisFormatSecondary);
  const customFormatters = buildCustomFormatters(
    [...ensureIsArray(metrics), ...ensureIsArray(metricsB)],
    currencyFormats,
    columnFormats,
    yAxisFormat,
    currencyFormat,
  );
  const customFormattersSecondary = buildCustomFormatters(
    [...ensureIsArray(metrics), ...ensureIsArray(metricsB)],
    currencyFormats,
    columnFormats,
    yAxisFormatSecondary,
    currencyFormatSecondary,
  );

  const primarySeries = new Set<string>();
  const secondarySeries = new Set<string>();
  const mapSeriesIdToAxis = (
    seriesOption: SeriesOption,
    index?: number,
  ): void => {
    if (index === 1) {
      secondarySeries.add(seriesOption.id as string);
    } else {
      primarySeries.add(seriesOption.id as string);
    }
  };
  rawSeriesA.forEach(seriesOption =>
    mapSeriesIdToAxis(seriesOption, yAxisIndex),
  );
  rawSeriesB.forEach(seriesOption =>
    mapSeriesIdToAxis(seriesOption, yAxisIndexB),
  );
  const showValueIndexesA = extractShowValueIndexes(rawSeriesA, {
    stack,
  });
  const showValueIndexesB = extractShowValueIndexes(rawSeriesB, {
    stack,
  });
  const {
    positiveStackedValues: positiveStackedValuesA,
    negativeStackedValues: negativeStackedValuesA,
  } = extractStackedSignTotals(rawSeriesA);
  const {
    positiveStackedValues: positiveStackedValuesB,
    negativeStackedValues: negativeStackedValuesB,
  } = extractStackedSignTotals(rawSeriesB);
  const { totalStackedValues } = extractDataTotalValues(rebasedDataA, {
    stack,
    xAxisCol: xAxisLabel,
  });
  const { totalStackedValues: totalStackedValuesB } = extractDataTotalValues(
    rebasedDataB,
    { stack: Boolean(stackB), xAxisCol: xAxisLabel },
  );

  annotationLayers
    .filter((layer: AnnotationLayer) => layer.show)
    .forEach((layer: AnnotationLayer) => {
      if (isFormulaAnnotationLayer(layer))
        series.push(
          transformFormulaAnnotation(
            layer,
            data1,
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
            data1,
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
            data1,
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
            data1,
            annotationData,
            colorScale,
            sliceId,
          ),
        );
      }
    });

  // yAxisBounds need to be parsed to replace incompatible values with undefined
  const [xAxisMin, xAxisMax] = (xAxisBounds || []).map(parseAxisBound);
  let [yAxisMin, yAxisMax] = (yAxisBounds || []).map(parseAxisBound);
  let [minSecondary, maxSecondary] = (yAxisBoundsSecondary || []).map(
    parseAxisBound,
  );

  const lastIndex = xAxisPointCount - 1;

  const valuesOf = (series: typeof rawSeriesA) =>
    series.flatMap(s =>
      (s.data ?? [])
        .map((p: any) => (Array.isArray(p) ? p[1] : p?.value?.[1]))
        .filter((v: unknown): v is number => typeof v === 'number' && v !== 0),
    );
  const maxChars = (vals: number[], formatter: (v: number) => string) =>
    vals.reduce((m, v) => Math.max(m, String(formatter(v)).length), 0);

  const valsA = valuesOf(rawSeriesA);
  const valsB = valuesOf(rawSeriesB);
  const maxLabelChars = Math.max(
    maxChars(valsA, formatter),
    maxChars(valsB, formatterSecondary),
  );

  const CHAR_W = Number(valueFontSize ?? 12) * 0.6;
  const axisPx = (vals: number[], formatter: (v: number) => string) =>
    maxChars([Math.max(0, ...vals.map(Math.abs))], formatter) * CHAR_W + 10;

  const hasSecondAxis = rawSeriesB.length > 0 && yAxisIndex !== yAxisIndexB;
  const yAxisPx =
    axisPx(valsA, formatter) +
    (hasSecondAxis ? axisPx(valsB, formatterSecondary) : 0);

  // метод по вычитыванию ширины ед графа (расстояние между ними)
  // при более чем 3 ед.
  let cachedStep: LabelStep | undefined;
  const computeLabelStep = (): LabelStep => {
    if (labelCountHideMode && labelCountHideMode !== 'auto')
      return MANUAL_STEPS[labelCountHideMode] ?? 1;
    if (xAxisPointCount < 3) return 1;

    const plot =
      width -
      Number(chartPadding.left ?? 0) -
      Number(chartPadding.right ?? 0) -
      yAxisPx;

    // есть ли бары в графике (или только чистые линии)
    const hasBars =
      seriesType === EchartsTimeseriesSeriesType.Bar ||
      seriesTypeB === EchartsTimeseriesSeriesType.Bar;
    const slot = Math.max(plot, 0) / (hasBars ? xAxisPointCount : lastIndex);

    const step = Math.ceil((maxLabelChars * CHAR_W + 16) / slot);
    return step <= 1 ? 1 : step <= 4 ? (step as LabelStep) : 'edges';
  };

  // присваиваем кэшированному шагу только если !== undefined
  const resolveStep = () => {
    cachedStep ??= computeLabelStep();
    return cachedStep;
  };

  const labelsHidden =
    labelHideThreshold != null &&
    labelHideThreshold !== '' &&
    xAxisPointCount > Number(labelHideThreshold);

  const isLabelVisible = (i: number, x?: unknown): boolean => {
    if (labelsHidden) return !labelsHidden;
    const pos = x !== undefined ? xRank.get(String(x)) ?? i : i;
    const step = resolveStep();
    return step === 'edges'
      ? pos === 0 || pos === lastIndex
      : (lastIndex - pos) % step === 0;
  };

  const array = ensureIsArray(chartProps.rawFormData?.time_compare);
  const inverted = invert(verboseMap);

  rawSeriesA.forEach(entry => {
    const entryName = String(entry.name || '');
    const seriesName = inverted[entryName] || entryName;
    const colorScaleKey = getOriginalSeries(seriesName, array);

    const seriesFormatter = getFormatter(
      customFormatters,
      formatter,
      metrics,
      labelMap?.[seriesName]?.[0],
      !!contributionMode,
    );

    const transformedSeries = transformSeries(
      entry,
      colorScale,
      colorScaleKey,
      {
        area,
        markerEnabled,
        markerSize,
        areaOpacity: opacity,
        seriesType,
        showValue,
        isLabelVisible,
        stack: Boolean(stack),
        stackIdSuffix: '\na',
        yAxisIndex,
        filterState,
        seriesKey: entry.name,
        sliceId,
        queryIndex: 0,
        formatter:
          seriesType === EchartsTimeseriesSeriesType.Bar
            ? getOverMaxHiddenFormatter({
                max: yAxisIndex === 1 ? maxSecondary : yAxisMax,
                formatter: seriesFormatter,
              })
            : seriesFormatter,
        showValueIndexes: showValueIndexesA,
        totalStackedValues,
        positiveStackedValues: positiveStackedValuesA,
        negativeStackedValues: negativeStackedValuesA,
        valueFontSize,
      },
    );
    if (transformedSeries) series.push(transformedSeries);
  });

  rawSeriesB.forEach(entry => {
    const entryName = String(entry.name || '');
    const seriesEntry = inverted[entryName] || entryName;
    const seriesName = `${seriesEntry} (1)`;
    const colorScaleKey = getOriginalSeries(seriesEntry, array);

    const seriesFormatter = getFormatter(
      customFormattersSecondary,
      formatterSecondary,
      metricsB,
      labelMapB?.[seriesName]?.[0],
      !!contributionMode,
    );

    const transformedSeries = transformSeries(
      entry,
      colorScale,
      colorScaleKey,
      {
        area: areaB,
        markerEnabled: markerEnabledB,
        markerSize: markerSizeB,
        areaOpacity: opacityB,
        seriesType: seriesTypeB,
        showValue: showValueB,
        isLabelVisible,
        stack: Boolean(stackB),
        stackIdSuffix: '\nb',
        yAxisIndex: yAxisIndexB,
        filterState,
        seriesKey: primarySeries.has(entry.name as string)
          ? `${entry.name} (1)`
          : entry.name,
        sliceId,
        queryIndex: 1,
        formatter:
          seriesTypeB === EchartsTimeseriesSeriesType.Bar
            ? getOverMaxHiddenFormatter({
                max: yAxisIndexB === 1 ? maxSecondary : yAxisMax,
                formatter: seriesFormatter,
              })
            : seriesFormatter,
        showValueIndexes: showValueIndexesB,
        totalStackedValues: totalStackedValuesB,
        positiveStackedValues: positiveStackedValuesB,
        negativeStackedValues: negativeStackedValuesB,
        valueFontSize,
      },
    );
    if (transformedSeries) series.push(transformedSeries);
  });

  // default to 0-100% range when doing row-level contribution chart
  if (contributionMode === 'row' && stack) {
    if (yAxisMin === undefined) yAxisMin = 0;
    if (yAxisMax === undefined) yAxisMax = 1;
    if (minSecondary === undefined) minSecondary = 0;
    if (maxSecondary === undefined) maxSecondary = 1;
  }

  const applyDynamicMin = Boolean(dynamicYAxisMin) && yAxisMin === undefined;
  const applyDynamicMax = Boolean(dynamicYAxisMax) && yAxisMax === undefined;

  // transformSeries strips the forecast suffix off `name` but keeps it on `id`
  const seriesKey = (s: any) => String(s?.id ?? s?.name ?? '');
  const plottedSeriesIds = new Set(
    [...rawSeriesA, ...rawSeriesB].map(seriesKey),
  );
  const dynamicAxisBounds: DynamicAxisBoundsSpec | undefined =
    applyDynamicMin || applyDynamicMax
      ? {
          axisKey: 'yAxis',
          axisIndex: 0,
          valueIndex: 1,
          stacked: Boolean(stack),
          applyMin: applyDynamicMin,
          applyMax: applyDynamicMax,
          // this chart draws its value labels inside the datum
          labelHeadroom: false,
          tickStep: valueAxisTickStep,
          seriesPredicate: (s: any) =>
            (s?.yAxisIndex ?? 0) === 0 &&
            // annotation layers are drawn on the same axis but must not scale it
            (plottedSeriesIds.has(seriesKey(s)) ||
              s?.name === OTHERS_SERIES_NAME) &&
            extractForecastSeriesContext(seriesKey(s)).type ===
              ForecastSeriesEnum.Observation,
        }
      : undefined;

  // Серии, у которых нулевые значения скрываются в тултипе:
  // только точечные серии с включённым «Series label auto indent».
  // Контрол доступен только для типа серии 'scatter', но значение
  // остаётся в formData после смены типа, поэтому тип проверяем явно.
  const zeroHiddenSeries = new Set<string>();
  const collectZeroHiddenSeries = (
    rawSeries: SeriesOption[],
    enabled: boolean,
  ) => {
    if (!enabled) return;
    rawSeries.forEach(entry => {
      const seriesId = (entry.id ?? entry.name ?? '') as string;
      zeroHiddenSeries.add(extractForecastSeriesContext(seriesId).name);
    });
  };
  collectZeroHiddenSeries(
    rawSeriesA,
    Boolean(formData.seriesLabelAutoIndent) &&
      seriesType === EchartsTimeseriesSeriesType.Scatter,
  );
  collectZeroHiddenSeries(
    rawSeriesB,
    Boolean(formData.seriesLabelAutoIndentB) &&
      seriesTypeB === EchartsTimeseriesSeriesType.Scatter,
  );

  const tooltipFormatter =
    xAxisDataType === GenericDataType.Temporal
      ? getTooltipTimeFormatter(tooltipTimeFormat)
      : getXAxisCategoryFormatter(true, chartLevel);
  const xAxisFormatter =
    xAxisDataType === GenericDataType.Temporal
      ? getXAxisFormatter(xAxisTimeFormat)
      : getXAxisCategoryFormatter(true, chartLevel);

  const addYAxisTitleOffset = !!(yAxisTitle || yAxisTitleSecondary);
  const addXAxisTitleOffset = !!xAxisTitle;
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
        : legendMargin || null;

  const chartPadding = getPadding(
    showLegend,
    legendOrientation,
    addYAxisTitleOffset,
    zoomable,
    effectiveLegendMargin,
    undefined,
    addXAxisTitleOffset,
    yAxisTitlePosition,
    convertInteger(yAxisTitleMargin),
    convertInteger(xAxisTitleMargin),
  );

  const { setDataMask = () => {}, onContextMenu, onLegendStateChanged } = hooks;
  // alignTicks rescales the secondary axis onto the primary axis' tick grid.
  // The dynamic bounds pin a non-nice min/max on the primary axis only, and
  // ECharts then shifts the secondary extent by the same fraction of an
  // interval (the t0/t1 correction in coord/axisAlignTicks), which can pull
  // its top below its own data max and clip the series. The two features are
  // mutually exclusive: data-hugging bounds win, alignment is dropped.
  // Заданные выравниванием границы также не должны сдвигать вторичную шкалу.
  const hasAlignedBounds =
    isAxisAligned && (yAxisMin !== undefined || yAxisMax !== undefined);
  const alignTicks =
    yAxisIndex !== yAxisIndexB &&
    !(applyDynamicMin || applyDynamicMax || hasAlignedBounds);

  const xAxisData = substituteColumn
    ? series[0]?.data?.map(r => r[0])
    : undefined;
  // исходные значения подменённой оси по позициям категорий — по ним
  // факт-лимит узнаёт 100% (ось строится из первой серии: запрос A, если есть)
  const xAxisOriginalValues = substituteColumn
    ? rawSeriesA.length
      ? rowOrderA.map(index => rebasedDataA[index]?.[xAxisLabel])
      : rowOrderB.map(index => rebasedDataB[index]?.[xAxisLabel])
    : undefined;

  const axisLabelThresholds: number[] = [];
  const echartOptions: EChartsCoreOption = {
    useUTC: true,
    __dynamicAxisBounds: dynamicAxisBounds,
    ...(substituteColumn
      ? {
          [AXIS_ORIGINAL_VALUES]: xAxisOriginalValues,
          [AXIS_POINTS_BY_INDEX]: true,
        }
      : {}),
    grid: {
      ...defaultGrid,
      ...chartPadding,
    },
    xAxis: {
      type: xAxisType,
      data: xAxisData,
      name: xAxisTitle,
      nameGap: convertInteger(xAxisTitleMargin),
      nameLocation: 'middle',
      axisLabel: {
        formatter: xAxisFormatter,
        rotate: xAxisLabelRotation,
        // скрываем подписи в зависимости от флага
        show: !hideXAxisLabels,
      },
      // «Hide X axis line» гасит только линию и засечки: подписи элементов
      // остаются, поэтому саму ось не выключаем
      axisLine: { show: !hideXAxisLine },
      axisTick: { show: !hideXAxisLine },
      minorTick: { show: minorTicks && !hideXAxisLine },
      minInterval:
        xAxisType === AxisType.Time && timeGrainSqla
          ? TIMEGRAIN_TO_TIMESTAMP[timeGrainSqla]
          : 0,
      ...getMinAndMaxFromBounds(
        xAxisType,
        truncateXAxis,
        xAxisMin,
        xAxisMax,
        seriesType === EchartsTimeseriesSeriesType.Bar ||
          seriesTypeB === EchartsTimeseriesSeriesType.Bar
          ? EchartsTimeseriesSeriesType.Bar
          : undefined,
      ),
    },
    yAxis: [
      {
        ...defaultYAxis,
        type: logAxis ? 'log' : 'value',
        min: yAxisMin,
        max: yAxisMax,
        minInterval: valueAxisTickStep,
        minorTick: { show: minorTicks },
        minorSplitLine: { show: minorSplitLine },
        axisLabel: {
          formatter: getYAxisFormatter(
            metrics,
            !!contributionMode,
            customFormatters,
            formatter,
            yAxisFormat,
          ),
        },
        scale: truncateYAxis,
        name: yAxisTitle,
        nameGap: convertInteger(yAxisTitleMargin),
        nameLocation: yAxisTitlePosition === 'Left' ? 'middle' : 'end',
        alignTicks,
      },
      {
        ...defaultYAxis,
        type: logAxisSecondary ? 'log' : 'value',
        min: minSecondary,
        max: maxSecondary,
        minInterval: valueAxisTickStepSecondary,
        minorTick: { show: minorTicks },
        splitLine: { show: false },
        minorSplitLine: { show: minorSplitLine },
        axisLabel: {
          formatter: getYAxisFormatter(
            metricsB,
            !!contributionMode,
            customFormattersSecondary,
            formatterSecondary,
            yAxisFormatSecondary,
          ),
        },
        // Выравнивание первичной Y не должно менять масштаб вторичной оси.
        scale: isAxisAligned
          ? formData.axisAlignOriginalTruncateYAxis ?? truncateYAxis
          : truncateYAxis,
        name: yAxisTitleSecondary,
        alignTicks,
      },
    ],
    tooltip: {
      ...getDefaultTooltip(refs),
      show: !inContextMenu,
      trigger: richTooltip ? 'axis' : 'item',
      formatter: (params: any) => {
        const xValue: number = richTooltip
          ? params[0].value[0]
          : params.value[0];
        const forecastValue: any[] = richTooltip ? params : [params];

        if (richTooltip && tooltipSortByMetric) {
          forecastValue.sort((a, b) => b.data[1] - a.data[1]);
        }

        const rows: Array<string> = [
          `${
            substituteColumn
              ? tooltipFormatter(xAxisData?.[+xValue])
              : tooltipFormatter(xValue)
          }`,
        ];
        const forecastValues =
          extractForecastValuesFromTooltipParams(forecastValue);

        Object.keys(forecastValues)
          .filter(key => key !== SHIFT_INFO_COLUMN_NAME)
          .filter(
            key =>
              !zeroHiddenSeries.has(key) ||
              forecastValues[key].observation !== 0,
          )
          .forEach(key => {
            const value = forecastValues[key];
            // if there are no dimensions, key is a verbose name of a metric,
            // otherwise it is a comma separated string where the first part is metric name
            let formatterKey;
            if (primarySeries.has(key)) {
              formatterKey =
                groupby.length === 0 ? inverted[key] : labelMap[key]?.[0];
            } else {
              formatterKey =
                groupbyB.length === 0 ? inverted[key] : labelMapB[key]?.[0];
            }
            const tooltipFormatter = getFormatter(
              customFormatters,
              formatter,
              metrics,
              formatterKey,
              !!contributionMode,
            );
            const tooltipFormatterSecondary = getFormatter(
              customFormattersSecondary,
              formatterSecondary,
              metricsB,
              formatterKey,
              !!contributionMode,
            );
            const content = formatForecastTooltipSeries({
              ...value,
              seriesName: seriesNameFormatter(key),
              formatter: primarySeries.has(key)
                ? tooltipFormatter
                : tooltipFormatterSecondary,
            });
            const contentStyle =
              key === focusedSeries ? 'font-weight: 700' : 'opacity: 0.7';
            rows.push(`<span style="${contentStyle}">${content}</span>`);
          });
        return rows.join('<br />');
      },
    },
    legend: {
      ...getLegendProps(
        legendType,
        legendOrientation,
        showLegend,
        theme,
        zoomable,
        legendState,
      ),
      formatter: v => seriesNameFormatter(v),
      // @ts-ignore
      data: rawSeriesA
        .concat(rawSeriesB)
        .filter(
          entry =>
            extractForecastSeriesContext((entry.name || '') as string).type ===
            ForecastSeriesEnum.Observation,
        )
        .map(entry => entry.name || '')
        .concat(extractAnnotationLabels(annotationLayers, annotationData)),
    },
    series: addSeriesShift(
      formData,
      substituteColumn
        ? dedupSeries(series)
            .filter(s => s.name !== substituteColumn)
            .map(s => ({
              ...s,
              data: s.data.map((r, i) => [i, r[1]]),
            }))
        : dedupSeries(series),
      formData.seriesLabelAutoIndentB
        ? getYAxisFormatter(
            metricsB,
            !!contributionMode,
            customFormattersSecondary,
            formatterSecondary,
            yAxisFormatSecondary,
          )
        : getYAxisFormatter(
            metrics,
            !!contributionMode,
            customFormatters,
            formatter,
            yAxisFormat,
          ),
      axisLabelThresholds,
    ),
    toolbox: {
      show: zoomable,
      top: TIMESERIES_CONSTANTS.toolboxTop,
      right: TIMESERIES_CONSTANTS.toolboxRight,
      feature: {
        dataZoom: {
          yAxisIndex: false,
          title: {
            zoom: 'zoom area',
            back: 'restore zoom',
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
          },
        ]
      : [],
  };

  const onFocusedSeries = (seriesName: string | null) => {
    focusedSeries = seriesName;
  };

  const customizedOptions = applyCustomSettings(
    echartOptions,
    formData,
    chartProps,
  );
  const percentage = Number(percentageThreshold);
  if (
    percentage > 0 &&
    !labelsHidden &&
    ((stack && showValue) || (stackB && showValueB))
  ) {
    // queryIndex есть у серий обоих запросов и у «Прочего», которое наследует серию запроса.
    const finalSeries: {
      queryIndex?: number;
      yAxisIndex?: number;
      name?: string;
      stack?: string;
      data?: unknown[];
    }[] = customizedOptions.series;
    const dataSeries = finalSeries.filter(
      entry =>
        entry.queryIndex !== undefined &&
        legendState?.[entry.name ?? ''] !== false,
    );
    [0, 1].forEach(axisIndex => {
      const axisSeries = dataSeries.filter(
        entry => Number(entry.yAxisIndex ?? 0) === axisIndex,
      );
      axisLabelThresholds[axisIndex] = getAxisLabelThreshold(
        axisSeries,
        percentage,
      );
    });
    customizedOptions.series = finalSeries.map(entry =>
      entry.queryIndex !== undefined
        ? applySeriesLabelThreshold(
            entry,
            axisLabelThresholds[entry.yAxisIndex ?? 0],
          )
        : entry,
    );
  }

  return {
    formData,
    width,
    height,
    echartOptions: customizedOptions,
    setDataMask,
    emitCrossFilters,
    labelMap,
    labelMapB,
    groupby,
    groupbyB,
    seriesBreakdown: rawSeriesA.length,
    selectedValues: filterState.selectedValues || [],
    onContextMenu,
    onLegendStateChanged,
    onFocusedSeries,
    xValueFormatter: tooltipFormatter,
    xAxis: {
      label: xAxisLabel,
      type: xAxisType,
    },
    refs,
    coltypeMapping,
  };
}
