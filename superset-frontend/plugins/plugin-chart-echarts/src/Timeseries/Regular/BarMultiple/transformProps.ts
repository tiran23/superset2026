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
  isDerivedSeries,
} from '@superset-ui/chart-controls';
import {
  AnnotationLayer,
  AxisType,
  buildCustomFormatters,
  CategoricalColorNamespace,
  CurrencyFormatter,
  ensureIsArray,
  GenericDataType,
  getAxisLabelThreshold,
  getCustomFormatter,
  getMetricLabel,
  getNumberFormatter,
  getStarredFactLabels,
  getXAxisCategoryFormatter,
  getXAxisLabel,
  getXAxisColumn,
  makeFactStarDecorator,
  isBelowLabelThreshold,
  isDefined,
  isEventAnnotationLayer,
  isFormulaAnnotationLayer,
  isIntervalAnnotationLayer,
  isPhysicalColumn,
  isTimeseriesAnnotationLayer,
  t,
  TimeseriesDataRecord,
  ValueFormatter,
  getColumnLabel,
} from '@superset-ui/core';
import {
  BarSeriesOption,
  EChartsCoreOption,
  ScatterSeriesOption,
  SeriesOption,
} from 'echarts';
import { LineStyleOption } from 'echarts/types/src/util/types';
import { invert, isEmpty, isNumber } from 'lodash';
import {
  StackControlsValue,
  TIMEGRAIN_TO_TIMESTAMP,
  TIMESERIES_CONSTANTS,
} from '../../../constants';
import { defaultGrid, defaultYAxis } from '../../../defaults';
import { ForecastSeriesEnum, ForecastValue, Refs } from '../../../types';
import {
  extractAnnotationLabels,
  getAnnotationData,
} from '../../../utils/annotation';
import { parseAxisBound } from '../../../utils/controls';
import { convertInteger } from '../../../utils/convertInteger';
import {
  extractForecastSeriesContext,
  extractForecastSeriesContexts,
  extractForecastValuesFromTooltipParams,
  formatForecastTooltipSeries,
  rebaseForecastDatum,
} from '../../../utils/forecast';
import {
  getPercentFormatter,
  getTooltipTimeFormatter,
  getXAxisFormatter,
  getYAxisFormatter,
} from '../../../utils/formatters';
import {
  calculateLowerLogTick,
  dedupSeries,
  extractDataTotalValues,
  extractSeries,
  extractShowValueIndexes,
  extractStackedSignTotals,
  getAdvancedLegendProps,
  getAxisType,
  getColtypesMapping,
  getMinAndMaxFromBounds,
} from '../../../utils/series';
import { getDefaultTooltip } from '../../../utils/tooltip';
import { DEFAULT_FORM_DATA } from '../../constants';
import {
  getBaselineSeriesForStream,
  getPadding,
  transformEventAnnotation,
  transformFormulaAnnotation,
  transformIntervalAnnotation,
  transformSeries,
  transformTimeseriesAnnotation,
} from '../../transformers';
import {
  EchartsTimeseriesChartProps,
  EchartsTimeseriesFormData,
  OrientationType,
  TimeseriesChartTransformedProps,
} from '../../types';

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
  const [firstQueryData] = queriesData;
  const dataTypes = getColtypesMapping(firstQueryData);
  const annotationData = getAnnotationData(chartProps);

  // TODO korus: переписать по уточнению требований

  const substituteColumn =
    typeof formData.xAxisSubstitute === 'string'
      ? formData.xAxisSubstitute
      : undefined;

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
    logAxis,
    markerEnabled,
    markerSize,
    /**
     * metrics: [{metrics: [{ value: 'metric1', label: 'metric1' }, { value: 'metric2', label: 'metric2' }, { value: 'metric3', label: 'metric3' }]}, {metrics: [{ value: 'metric4', label: 'metric4' }, { value: 'metric5', label: 'metric5' }, { value: 'metric6', label: 'metric6' }}]}]
     */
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
    xAxis: xAxisOrig,
    xAxisBounds,
    xAxisForceCategorical,
    xAxisLabelRotation,
    xAxisSortSeries,
    xAxisSortSeriesAscending,
    xAxisTimeFormat,
    xAxisSort,
    xAxisSortAsc,
    xAxisTitle,
    xAxisTitleMargin,
    yAxisBounds,
    yAxisFormat,
    currencyFormat,
    yAxisTitle,
    yAxisTitleMargin,
    yAxisTitlePosition,
    zoomable,
    columnFormatting,
    xAxisShow,
    yAxisShow,
    xAxisLabelMaxLength,
    yAxisLabelMaxLength,
    valueFontSize,
    stackedValueLabelsMode,
  }: EchartsTimeseriesFormData = { ...DEFAULT_FORM_DATA, ...formData };
  const resolvedStackedValueLabelsMode =
    stackedValueLabelsMode || (onlyTotalLegacy ? 'total' : 'segments');
  const onlyTotal = resolvedStackedValueLabelsMode === 'total';

  const truncateLabel = (label: string, maxLength: number): string => {
    if (
      !isNumber(maxLength) ||
      maxLength <= 0 ||
      !label ||
      label.length <= maxLength
    ) {
      return label;
    }
    return `${label.substring(0, maxLength)}...`;
  };

  const getColumnFormatter = (
    seriesName: string,
    columnFormatting: any,
    fallbackFormatter: ValueFormatter,
  ): ValueFormatter => {
    if (!columnFormatting || !columnFormatting[seriesName]) {
      return fallbackFormatter;
    }

    const config = columnFormatting[seriesName] || {};

    if (config.d3NumberFormat) {
      return getNumberFormatter(config.d3NumberFormat);
    }

    if (config.currencyFormat?.symbol) {
      return new CurrencyFormatter({
        d3Format: config.d3NumberFormat || yAxisFormat,
        currency: config.currencyFormat,
      });
    }

    return fallbackFormatter;
  };

  const getTooltipFormatter = (
    seriesNameForDisplay: string,
    formatterKey: string,
    columnFormatting: any,
    fallbackFormatter: ValueFormatter,
  ): ValueFormatter => {
    const cleanKey = seriesNameForDisplay.replace(/\s*\(\d+\)$/, '');
    const cleanFormatterKey = formatterKey
      ? formatterKey.replace(/\s*\(\d+\)$/, '')
      : formatterKey;

    const seriesFormatter = getColumnFormatter(
      cleanKey,
      columnFormatting,
      fallbackFormatter,
    );

    if (seriesFormatter === fallbackFormatter && cleanFormatterKey) {
      return getColumnFormatter(
        cleanFormatterKey,
        columnFormatting,
        fallbackFormatter,
      );
    }

    return seriesFormatter;
  };

  const refs: Refs = {};
  const groupBy = ensureIsArray(groupby);
  const labelMapArray: { [key: string]: string[] }[] = queriesData.map(
    queryData =>
      Object.entries(
        (queryData as any).label_map as { [key: string]: string[] },
      ).reduce((acc, entry) => {
        if (
          entry[1].length > groupBy.length &&
          Array.isArray(timeCompare) &&
          timeCompare.includes(entry[1][0])
        ) {
          entry[1].shift();
        }
        return { ...acc, [entry[0]]: entry[1] };
      }, {}),
  );

  const colorScale = CategoricalColorNamespace.getScale(colorScheme as string);
  let rebasedDataArray = queriesData.map(queryData =>
    rebaseForecastDatum(queryData.data as TimeseriesDataRecord[], verboseMap),
  );

  const xAxisLabelArray = metrics.map(metricCollection => {
    const collectionMetrics = Array.isArray(metricCollection)
      ? metricCollection
      : (metricCollection as any)?.metrics || [];
    const xAxisLabel = getXAxisLabel({
      ...chartProps.rawFormData,
      metrics: collectionMetrics,
    }) as string;
    if (
      isPhysicalColumn(chartProps.rawFormData?.x_axis) &&
      isDefined(verboseMap[xAxisLabel])
    ) {
      return verboseMap[xAxisLabel];
    }
    return xAxisLabel;
  });

  // Apply unified sorting for multi-collection mode
  if (
    isDefined(xAxisSort) &&
    isDefined(xAxisSortAsc) &&
    isEmpty(groupby) &&
    rebasedDataArray.length > 0
  ) {
    const sortKeyRaw = xAxisSort;
    const sortKey = verboseMap[sortKeyRaw] || sortKeyRaw;
    const ascending = xAxisSortAsc;

    // Get the x-axis label for comparison
    const xAxisLabel = xAxisLabelArray[0];

    // Find reference data that has the sort key
    let referenceData = rebasedDataArray[0];
    if (sortKey !== xAxisLabel) {
      // Try to find the query data that contains this metric
      const metricIndex = queriesData.findIndex(qd => {
        const firstRow = qd.data?.[0];
        return firstRow && Object.keys(firstRow).includes(sortKeyRaw);
      });
      if (metricIndex >= 0) {
        referenceData = rebasedDataArray[metricIndex];
      }
    }

    // Create sorted order map
    if (referenceData && referenceData.length > 0) {
      let sortedData: TimeseriesDataRecord[];

      if (sortKey === xAxisLabel) {
        // Sort by x-axis index
        sortedData = [...referenceData].sort((a, b) => {
          const aVal = a[xAxisLabel];
          const bVal = b[xAxisLabel];
          if (aVal === bVal) return 0;
          const result = aVal > bVal ? 1 : -1;
          return ascending ? result : -result;
        });
      } else {
        // Sort by metric value
        sortedData = [...referenceData].sort((a, b) => {
          const aVal = a[sortKey];
          const bVal = b[sortKey];
          // Handle null/undefined values
          if (aVal == null && bVal == null) return 0;
          if (aVal == null) return ascending ? 1 : -1;
          if (bVal == null) return ascending ? -1 : 1;
          const result = aVal > bVal ? 1 : -1;
          return ascending ? result : -result;
        });
      }

      // Create order map based on x-axis values
      const orderMap = new Map(
        sortedData.map((row, idx) => [row[xAxisLabel], idx]),
      );

      // Apply order to all data arrays
      rebasedDataArray = rebasedDataArray.map(data =>
        [...data].sort((a, b) => {
          const aOrder = orderMap.get(a[xAxisLabel]);
          const bOrder = orderMap.get(b[xAxisLabel]);
          // Handle cases where x-axis value is not in the order map
          if (aOrder === undefined && bOrder === undefined) return 0;
          if (aOrder === undefined) return 1;
          if (bOrder === undefined) return -1;
          return aOrder - bOrder;
        }),
      );
    }
  }

  // const yAxisLabel = String(formData.groupby?.[0]);

  const isHorizontal = orientation === OrientationType.Horizontal;

  // axis bounds need to be parsed to replace incompatible values with undefined
  const [xAxisMin, xAxisMax] = (xAxisBounds || []).map(parseAxisBound);
  let [yAxisMin, yAxisMax] = (yAxisBounds || []).map(parseAxisBound);

  const extraMetricLabelsArray = metrics.map(metricCollection => {
    const collectionMetrics = Array.isArray(metricCollection)
      ? metricCollection
      : (metricCollection as any)?.metrics || [];
    return extractExtraMetrics({
      ...chartProps.rawFormData,
      metrics: collectionMetrics,
    }).map(getMetricLabel);
  });

  const isMultiSeriesArray = metrics.map(metricCollection => {
    const collectionMetrics = Array.isArray(metricCollection)
      ? metricCollection
      : (metricCollection as any)?.metrics || [];
    return groupBy.length || collectionMetrics?.length > 0;
  });

  const addYAxisLabelOffset = !!yAxisTitle;
  const addXAxisLabelOffset = !!xAxisTitle;
  const padding = getPadding(
    showLegend,
    legendOrientation,
    addYAxisLabelOffset,
    zoomable,
    legendMargin,
    paddingRight,
    addXAxisLabelOffset,
    yAxisTitlePosition,
    convertInteger(yAxisTitleMargin),
    convertInteger(xAxisTitleMargin),
    isHorizontal,
  );

  // Initialize arrays to collect data from all queries
  const allSeries: SeriesOption[] = [];
  const allRawSeries: any[] = [];
  let allXAxes: any[] = [];
  let allYAxes: any[] = [];
  const allGrids: any[] = [];
  let allMinPositiveValue: number | undefined;
  let finalXAxisType: string | undefined;
  let finalXAxisDataType: GenericDataType | undefined;
  let finalXAxisLabel: string | undefined;
  let currentSeriesOffset = 0; // Track series offset for showValueIndexes

  // Get inverted verboseMap for series name processing
  const inverted = invert(verboseMap);

  rebasedDataArray.forEach((rebasedData, index) => {
    const { totalStackedValues } = extractDataTotalValues(rebasedData, {
      stack,
      xAxisCol: xAxisLabelArray[index],
      legendState,
    });
    const [rawSeries, sortedTotalValues, minPositiveValue] = extractSeries(
      rebasedData,
      {
        fillNeighborValue: stack && !forecastEnabled ? 0 : undefined,
        xAxis: substituteColumn || xAxisLabelArray[index],
        extraMetricLabels: extraMetricLabelsArray[index],
        stack,
        totalStackedValues,
        isHorizontal,
        sortSeriesType,
        sortSeriesAscending,
        xAxisSortSeries: isMultiSeriesArray[index]
          ? xAxisSortSeries
          : undefined,
        xAxisSortSeriesAscending: isMultiSeriesArray[index]
          ? xAxisSortSeriesAscending
          : undefined,
      },
      selectedSelectors,
    );

    // Modify series names to include metric name when we have multiple collections
    const hasMultipleCollections = metrics.length > 1;
    const currentMetricCollection = metrics[index];
    const currentMetrics = Array.isArray(currentMetricCollection)
      ? currentMetricCollection
      : (currentMetricCollection as any)?.metrics || [];

    if (hasMultipleCollections && currentMetrics.length === 1) {
      const metricLabel = getMetricLabel(currentMetrics[0]);
      rawSeries.forEach(series => {
        const originalName = String(series.name || '');
        const processedName = inverted[originalName] || originalName;

        // If series name doesn't already contain metric name, prepend it
        if (!processedName.includes(metricLabel)) {
          const newName =
            groupBy.length > 0
              ? `${metricLabel}, ${processedName}`
              : metricLabel;
          // Create a new series object instead of mutating
          Object.assign(series, { name: newName });
        }
      });
    }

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

    // Adjust showValueIndexes to account for series offset in the global series array
    const adjustedShowValueIndexes = showValueIndexes.map(idx =>
      idx !== undefined ? idx + currentSeriesOffset : idx,
    );

    const seriesContexts = extractForecastSeriesContexts(
      rawSeries.map(series => series.name as string),
    );
    const isAreaExpand = stack === StackControlsValue.Expand;
    // const xAxisDataType = dataTypes?.[xAxisLabelArray[index]] ?? dataTypes?.[xAxisOrig];

    // const xAxisType = getAxisType(stack, xAxisForceCategorical, xAxisDataType);
    const series: SeriesOption[] = [];

    const forcePercentFormatter = Boolean(contributionMode || isAreaExpand);
    const percentFormatter = forcePercentFormatter
      ? getPercentFormatter(yAxisFormat)
      : getPercentFormatter('PERCENT_2_POINT');
    const defaultFormatter = currencyFormat?.symbol
      ? new CurrencyFormatter({
          d3Format: yAxisFormat,
          currency: currencyFormat,
        })
      : getNumberFormatter(yAxisFormat);
    const customFormatters = buildCustomFormatters(
      metrics,
      currencyFormats,
      columnFormats,
      yAxisFormat,
      currencyFormat,
    );

    const array = ensureIsArray(chartProps.rawFormData?.time_compare);

    let patternIncrement = 0;

    // Store values for later use
    allRawSeries.push(...rawSeries);
    if (minPositiveValue !== undefined) {
      allMinPositiveValue = allMinPositiveValue
        ? Math.min(allMinPositiveValue, minPositiveValue)
        : minPositiveValue;
    }

    // Use the first query's axis settings as default
    if (index === 0) {
      finalXAxisLabel = xAxisLabelArray[index];
      finalXAxisDataType =
        dataTypes?.[xAxisLabelArray[index]] ?? dataTypes?.[xAxisOrig];
      finalXAxisType = getAxisType(
        stack,
        xAxisForceCategorical,
        finalXAxisDataType,
      );
    }

    rawSeries.forEach((entry, seriesIndex) => {
      const derivedSeries = isDerivedSeries(entry, chartProps.rawFormData);
      const lineStyle: LineStyleOption = {};
      if (derivedSeries) {
        patternIncrement += 1;
        // use a combination of dash and dot for the line style
        lineStyle.type = [
          (patternIncrement % 5) + 1,
          (patternIncrement % 3) + 1,
        ];
        lineStyle.opacity = 0.7;
      }

      const entryName = String(entry.name || '');
      const seriesName = inverted[entryName] || entryName;
      const colorScaleKey = getOriginalSeries(seriesName, array);

      const originalNumberFormatter = getNumberFormatter(',d');
      // if there are no dimensions, key is a verbose name of a metric,
      // otherwise it is a comma separated string where the first part is metric name
      const formatterKey =
        groupBy.length === 0
          ? inverted[seriesName]
          : labelMapArray[0]?.[seriesName]?.[0];
      const isPercentFormatter = Boolean(contributionMode || isAreaExpand);
      const percentFormatterLocal = isPercentFormatter
        ? getPercentFormatter(yAxisFormat)
        : getPercentFormatter('PERCENT_2_POINT');
      const defaultFormatterLocal = currencyFormat?.symbol
        ? new CurrencyFormatter({
            d3Format: yAxisFormat,
            currency: currencyFormat,
          })
        : getNumberFormatter(yAxisFormat);

      const baseFormatter =
        yAxisFormat === 'treshold-billion'
          ? originalNumberFormatter
          : isPercentFormatter
            ? percentFormatterLocal
            : getCustomFormatter(
                buildCustomFormatters(
                  metrics,
                  currencyFormats,
                  columnFormats,
                  yAxisFormat,
                  currencyFormat,
                ),
                metrics,
                formatterKey,
              ) ?? defaultFormatterLocal;

      let tooltipFormatterKey;
      if (groupBy.length === 0) {
        tooltipFormatterKey = seriesName;
      } else {
        // Для группировки используем полное имя с метрикой
        const currentMetricCollection = metrics[index];
        const currentMetrics = Array.isArray(currentMetricCollection)
          ? currentMetricCollection
          : (currentMetricCollection as any)?.metrics || [];

        if (hasMultipleCollections && currentMetrics.length === 1) {
          const metricLabel = getMetricLabel(currentMetrics[0]);
          tooltipFormatterKey = `${metricLabel}, ${seriesName}`;
        } else {
          tooltipFormatterKey = seriesName;
        }
      }

      const seriesFormatter = getTooltipFormatter(
        seriesName,
        tooltipFormatterKey,
        columnFormatting,
        baseFormatter,
      );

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
          stackIdSuffix: metrics.length > 1 ? `_grid_${index}` : undefined, // Unique stack suffix for each grid
          formatter: seriesFormatter,
          showValue,
          onlyTotal,
          stackedValueLabelsMode: resolvedStackedValueLabelsMode,
          totalStackedValues: sortedTotalValues,
          positiveStackedValues,
          negativeStackedValues,
          showValueIndexes: adjustedShowValueIndexes,
          richTooltip,
          sliceId,
          isHorizontal,
          lineStyle,
          seriesIndex,
          valueFontSize,
        },
      );
      if (transformedSeries) {
        const seriesWithTooltipInfo = {
          ...transformedSeries,
          __collectionIndex: index,
          tooltipFormatterKey,
          tooltipFormatter: getColumnFormatter(
            tooltipFormatterKey,
            columnFormatting,
            seriesFormatter,
          ),
        };
        if (stack === StackControlsValue.Stream) {
          // bug in Echarts - `stackStrategy: 'all'` doesn't work with nulls, so we cast them to 0
          series.push({
            ...seriesWithTooltipInfo,
            data: (seriesWithTooltipInfo.data as any).map(
              (row: [string | number, number]) => [row[0], row[1] ?? 0],
            ),
          });
        } else {
          series.push(seriesWithTooltipInfo);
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

    // Create grid layout for each metric collection
    let currentGrid;

    const canvasWidth =
      typeof formData?.canvasWidth === 'number' &&
      Number.isFinite(formData.canvasWidth) &&
      formData.canvasWidth > 0
        ? formData.canvasWidth
        : width;
    const canvasHeight =
      typeof formData?.canvasHeight === 'number' &&
      Number.isFinite(formData.canvasHeight) &&
      formData.canvasHeight > 0
        ? formData.canvasHeight
        : height;

    if (isHorizontal) {
      const padLeft = Number(padding.bottom) || 0;
      const padRight = Number(padding.right) || 0;
      const padTop = Number(padding.top) || 0;
      const padBottom = Number(padding.left) || 0;

      const gapPx = 40; // spacing between grids
      const availableWidthPx = Math.max(0, canvasWidth - padLeft - padRight);
      const perGridWidthPx =
        (availableWidthPx - gapPx * (metrics.length - 1)) / metrics.length;
      const leftPx = padLeft + index * (perGridWidthPx + gapPx);

      currentGrid = {
        left: leftPx,
        width: perGridWidthPx,
        top: padTop,
        bottom: padBottom,
        containLabel: true,
      };
    } else {
      const padLeft = Number(padding.left) || 0;
      const padRight = Number(padding.right) || 0;
      const padTop = Number(padding.top) || 0;
      const padBottom = Number(padding.bottom) || 0;

      const gapPx = 40;
      const availableHeightPx = canvasHeight - padTop - padBottom;
      const perGridHeightPx =
        (availableHeightPx - gapPx * (metrics.length - 1)) / metrics.length;
      const topGridPx = padTop + index * (perGridHeightPx + gapPx);

      currentGrid = {
        left: padLeft,
        right: padRight,
        top: topGridPx,
        height: perGridHeightPx,
        containLabel: true,
      };
    }

    allGrids.push(currentGrid);

    // Create X axis for this grid
    const shouldShowXAxisLabels = isHorizontal
      ? index === 0 // Horizontal: show labels only on first (leftmost) grid
      : index === metrics.length - 1; // Vertical: show labels only on last (bottommost) grid

    const shouldShowXAxisTitle = isHorizontal
      ? index === 0 // Horizontal: show title only on first (leftmost) grid
      : index === metrics.length - 1; // Vertical: show title only on last (bottommost) grid

    const currentXAxis = {
      show: xAxisShow,
      gridIndex: index,
      type:
        finalXAxisType ||
        getAxisType(stack, xAxisForceCategorical, finalXAxisDataType),
      name: shouldShowXAxisTitle && xAxisShow ? xAxisTitle : '', // Only show title on designated grid
      nameGap: convertInteger(xAxisTitleMargin), // Always apply margin for consistent spacing
      nameLocation: 'middle',
      axisLabel: {
        show: shouldShowXAxisLabels && xAxisShow, // Only show labels on designated grid
        hideOverlap: true,
        formatter: (value: string) => {
          const formattedValue =
            finalXAxisDataType === GenericDataType.Temporal
              ? getXAxisFormatter(xAxisTimeFormat)?.(value) || value
              : String(value);
          return truncateLabel(formattedValue, xAxisLabelMaxLength);
        },
        rotate: xAxisLabelRotation,
      },
      axisLine: {
        show: xAxisShow,
      },
      axisTick: {
        show: xAxisShow,
      },
      minorTick: { show: minorTicks && xAxisShow },
      minInterval:
        (finalXAxisType ||
          getAxisType(stack, xAxisForceCategorical, finalXAxisDataType)) ===
          AxisType.Time && timeGrainSqla
          ? TIMEGRAIN_TO_TIMESTAMP[
              timeGrainSqla as keyof typeof TIMEGRAIN_TO_TIMESTAMP
            ]
          : 0,
      ...getMinAndMaxFromBounds(
        (finalXAxisType ||
          getAxisType(
            stack,
            xAxisForceCategorical,
            finalXAxisDataType,
          )) as AxisType,
        truncateXAxis,
        xAxisMin,
        xAxisMax,
        seriesType,
      ),
    };

    const currentYAxis = {
      ...defaultYAxis,
      gridIndex: index,
      type: logAxis ? AxisType.Log : AxisType.Value,
      min: yAxisMin,
      max: yAxisMax,
      minorTick: { show: minorTicks && yAxisShow },
      minorSplitLine: { show: minorSplitLine && yAxisShow },
      axisLabel: {
        show: yAxisShow,
        formatter: (value: string | number) => {
          const formattedValue =
            getYAxisFormatter(
              metrics,
              Boolean(contributionMode || isAreaExpand),
              buildCustomFormatters(
                metrics,
                currencyFormats,
                columnFormats,
                yAxisFormat,
                currencyFormat,
              ),
              currencyFormat?.symbol
                ? new CurrencyFormatter({
                    d3Format: yAxisFormat,
                    currency: currencyFormat,
                  })
                : getNumberFormatter(yAxisFormat),
              yAxisFormat,
            )?.(value) || String(value);
          return truncateLabel(String(formattedValue), yAxisLabelMaxLength);
        },
      },
      axisLine: {
        show: yAxisShow,
      },
      axisTick: {
        show: yAxisShow,
      },
      scale: truncateYAxis && yAxisShow,
      name: yAxisShow ? yAxisTitle : '',
      nameGap: convertInteger(yAxisTitleMargin),
      nameLocation: yAxisTitlePosition === 'Left' ? 'middle' : 'end',
    };

    // Create both X and Y axes for each grid
    allXAxes.push(currentXAxis);
    allYAxes.push(currentYAxis);

    // Add axis indices to series
    const seriesWithAxisIndices = series.map(s => ({
      ...s,
      xAxisIndex: index,
      yAxisIndex: index,
    }));

    // Add series from this query to the overall collection
    allSeries.push(...seriesWithAxisIndices);

    // Update series offset for next grid
    currentSeriesOffset += series.length;
  });

  if (isHorizontal) {
    const tempXAxes = [...allXAxes];
    const tempYAxes = [...allYAxes];
    allXAxes = tempYAxes;
    allYAxes = tempXAxes;
    allXAxes.forEach(axis => {
      const axisObj = axis;
      axisObj.gridIndex = axis.gridIndex;
      axisObj.name = yAxisTitle;
      axisObj.nameGap = convertInteger(yAxisTitleMargin);
    });
    allYAxes.forEach(axis => {
      const axisObj = axis;
      axisObj.gridIndex = axis.gridIndex;
      axisObj.name = axis.gridIndex === 0 ? xAxisTitle : '';
      axisObj.nameGap = convertInteger(xAxisTitleMargin);
    });
  }

  const selectedValues = (filterState.selectedValues || []).reduce(
    (acc: Record<string, number>, selectedValue: string) => {
      const index = allSeries.findIndex(({ name }) => name === selectedValue);
      return {
        ...acc,
        [index]: selectedValue,
      };
    },
    {},
  );

  // Process annotations for the first dataset (main chart)
  if (rebasedDataArray.length > 0) {
    annotationLayers
      .filter((layer: AnnotationLayer) => layer.show)
      .forEach((layer: AnnotationLayer) => {
        if (isFormulaAnnotationLayer(layer))
          allSeries.push(
            transformFormulaAnnotation(
              layer,
              rebasedDataArray[0] as any,
              finalXAxisLabel || '',
              (finalXAxisType as AxisType) || AxisType.Category,
              colorScale,
              sliceId,
            ),
          );
        else if (isIntervalAnnotationLayer(layer)) {
          allSeries.push(
            ...transformIntervalAnnotation(
              layer,
              rebasedDataArray[0] as any,
              annotationData,
              colorScale,
              theme,
              sliceId,
            ),
          );
        } else if (isEventAnnotationLayer(layer)) {
          allSeries.push(
            ...transformEventAnnotation(
              layer,
              rebasedDataArray[0] as any,
              annotationData,
              colorScale,
              theme,
              sliceId,
            ),
          );
        } else if (isTimeseriesAnnotationLayer(layer)) {
          allSeries.push(
            ...transformTimeseriesAnnotation(
              layer,
              markerSize,
              rebasedDataArray[0] as any,
              annotationData,
              colorScale,
              sliceId,
            ),
          );
        }
      });
  }

  // default to 0-100% range when doing row-level contribution chart
  const isAreaExpand = stack === StackControlsValue.Expand;
  if ((contributionMode === 'row' || isAreaExpand) && stack) {
    if (yAxisMin === undefined) yAxisMin = 0;
    if (yAxisMax === undefined) yAxisMax = 1;
  } else if (
    logAxis &&
    yAxisMin === undefined &&
    allMinPositiveValue !== undefined
  ) {
    yAxisMin = calculateLowerLogTick(allMinPositiveValue);
  }

  const { chartLevel } = formData.customizeOptions?.lastNOptions || {
    chartLevel: undefined,
  };

  // Подписи фактов из estimatedFacts помечаем звёздочкой в легенде и тултипах
  const factStar = makeFactStarDecorator(
    getStarredFactLabels(
      queriesData.flatMap((queryData: any) => queryData?.estimatedFacts || []),
      formData.customizeOptions?.externalCodes,
    ),
  );

  const tooltipFormatter =
    finalXAxisDataType === GenericDataType.Temporal
      ? getTooltipTimeFormatter(tooltipTimeFormat)
      : getXAxisCategoryFormatter(true, chartLevel);

  const {
    setDataMask = () => {},
    setControlValue = () => {},
    onContextMenu,
    onLegendStateChanged,
  } = hooks;

  const legendData = allRawSeries
    .filter(
      entry =>
        extractForecastSeriesContext(entry.name || '').type ===
        ForecastSeriesEnum.Observation,
    )
    .map(entry => entry.name || '')
    .concat(extractAnnotationLabels(annotationLayers, annotationData));

  const xAxisRaw = substituteColumn
    ? (allSeries[0]?.data as any)?.map((r: any) => (isHorizontal ? r[1] : r[0]))
    : undefined;

  const uniqueSeries = dedupSeries(allSeries);
  const plottedSeries = substituteColumn
    ? uniqueSeries
        .filter(s => s.name !== substituteColumn)
        .map(s => ({
          ...s,
          data: (s.data as any).map((r: any, i: number) =>
            isHorizontal ? [r[0], i] : [i, r[1]],
          ),
        }))
    : uniqueSeries;

  const percentage = Number(percentageThreshold);
  if (stack && showValue && !onlyTotal && percentage > 0) {
    const valueIndex = isHorizontal ? 0 : 1;
    const barsByAxis = allGrids.map(
      (): (BarSeriesOption | ScatterSeriesOption)[] => [],
    );
    plottedSeries.forEach(s => {
      if (
        (s.type === 'bar' || s.type === 'scatter') &&
        s.stack &&
        legendState?.[String(s.name)] !== false
      ) {
        const axisIndex = (isHorizontal ? s.xAxisIndex : s.yAxisIndex) ?? 0;
        barsByAxis[axisIndex].push(s);
      }
    });
    barsByAxis.forEach(axisSeries => {
      const threshold = getAxisLabelThreshold(
        axisSeries,
        percentage,
        isHorizontal,
      );
      for (let i = 0; i < axisSeries.length; i += 1) {
        const series = axisSeries[i];
        const formatLabel = series.label?.formatter;
        if (typeof formatLabel === 'function') {
          series.label = {
            ...series.label,
            formatter: params => {
              const value = Array.isArray(params.value)
                ? params.value[valueIndex]
                : undefined;
              const numericValue =
                typeof value === 'string' && value.trim()
                  ? Number(value)
                  : value;
              return typeof numericValue === 'number' &&
                Number.isFinite(numericValue) &&
                isBelowLabelThreshold(numericValue, threshold)
                ? ''
                : formatLabel(params);
            },
          };
        }
      }
    });
  }

  // Use the multiple axes and grids we created
  const echartOptions: EChartsCoreOption = {
    useUTC: true,
    grid:
      allGrids.length > 1
        ? allGrids
        : {
            ...defaultGrid,
            ...padding,
          },
    xAxis: allXAxes,
    yAxis: allYAxes,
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
          // Get series Name from params and Key
          const seriesName = params.find((p: any) => p.seriesId === key)
            ?.seriesName;
          const seiesTooltipFormatter = allSeries.find(
            (s: any) => s.name === seriesName,
          )?.tooltipFormatter;
          const content = formatForecastTooltipSeries({
            ...value,
            seriesName: factStar(seriesName || key),
            formatter: seiesTooltipFormatter,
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
              ? tooltipFormatter?.(xAxisRaw?.[+xValue]) || xAxisRaw?.[+xValue]
              : tooltipFormatter?.(xValue) || xValue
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
      formatter: (value: any) => {
        const val = factStar(
          getXAxisCategoryFormatter(true, chartLevel)?.(value) || value,
        );
        return val.length > 80 ? `${val.slice(0, 80)}...` : val;
      },
    },
    series: plottedSeries,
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

  return {
    echartOptions,
    emitCrossFilters,
    formData,
    groupby: groupBy,
    height,
    labelMap: labelMapArray[0] || {},
    selectedValues,
    setDataMask,
    setControlValue,
    width,
    legendData,
    onContextMenu,
    onLegendStateChanged,
    onFocusedSeries,
    xValueFormatter: tooltipFormatter || String,
    xAxis: {
      label: finalXAxisLabel || '',
      type: finalXAxisType as AxisType,
    },
    refs,
    coltypeMapping: dataTypes,
  };
}
