import {
  adjustStackedTotalsForOthers,
  buildBarOthersSeries,
  buildLegendOptions,
  buildSeries,
  formAxis,
  getScaleType,
  getTotalValueFormatter,
  getXAxisScaleTypeOptions,
} from './customSettingsHelpers';
import {
  addDividerSeries,
  getDividerCategories,
} from './getDividerBySeriesData';
import { getEchartLabelColor } from './getEchartLabelColor';

export let DEFAULT_COLOR = '#262626';
export const setDefaultColor = (color: string) => {
  DEFAULT_COLOR = color;
};

export const applyCustomSettings = (
  options: any = {},
  formData: any = {},
  chartProps: any = {},
) => {
  const foundBarSeries = options.series.find(
    (series: any) => series.type === 'bar',
  );

  const thresholdLimit = +formData.othersThresholdLimit || 0;
  const othersData =
    chartProps.queriesData[foundBarSeries?.queryIndex || 0]?.othersData;
  const isPie = formData.vizType === 'pie';

  const addedSeries = formData?.addOthersInResult
    ? buildBarOthersSeries(
        foundBarSeries,
        othersData,
        options,
        formData,
        thresholdLimit,
      )
    : undefined;

  const { width: chartWidth = 0, height: chartHeight = 0 } = chartProps;
  const widthPercentage = chartWidth / 100 || 10;

  // мутируем seriesData
  const seriesData = getDividerCategories(options, formData);
  const dataLength = new Set(seriesData).size;

  const scaleType = getScaleType(chartWidth, dataLength);
  const xAxisScaleTypeOptions = getXAxisScaleTypeOptions(
    formData.maxXaxisNameLength,
    widthPercentage,
  );

  const symbolWidthY =
    (+formData.yAxisLabelFontSize || options.yAxis?.axisLabel?.fontSize || 12) /
    3;
  const symbolWidthX =
    (+formData.xAxisLabelFontSize || options.xAxis?.axisLabel?.fontSize || 12) /
    3;

  const maxSymbolsCountY = formData.useXaxisNameTruncate
    ? (+formData.maxXaxisNameLength * widthPercentage || 10) / symbolWidthY
    : 12;
  const maxSymbolsCountX = formData.useXaxisNameTruncate
    ? (+formData.maxXaxisNameLength * widthPercentage || 10) / symbolWidthX
    : 12;

  const xAxisConfig = {
    showAxis: formData.showXAxis,
    showSplitLine: formData.showSplitLineX,
    marginKey: 'xAxisMargin',
    defaultMargin: 0,
    useTruncate: formData.useXaxisNameTruncate,
    maxNameLength: +formData.maxXaxisNameLength,
    useAutoFormatter: formData.useXaxisAutoFormatter,
    autoFormatterLinesCount: formData.xAxisAutoFormatterLinesCount,
    labelFontSize: +formData.xAxisLabelFontSize,
    showAllValues: formData.showAllXAxisValues,
    maxSymbolsCount: maxSymbolsCountX,
    autoScaleOptions: formData.xAxisAutoScale
      ? xAxisScaleTypeOptions[scaleType]
      : undefined,
  };

  const yAxisConfig = {
    showAxis: formData.showYAxis,
    showSplitLine: formData.showSplitLineY,
    marginKey: 'yAxisMargin',
    defaultMargin: 8,
    useTruncate: formData.useYaxisNameTruncate,
    maxNameLength: +formData.maxYaxisNameLength,
    useAutoFormatter: formData.useYaxisAutoFormatter,
    autoFormatterLinesCount: formData.yAxisAutoFormatterLinesCount,
    labelFontSize: +formData.yAxisLabelFontSize,
    showAllValues: formData.showAllYAxisValues,
    maxSymbolsCount: maxSymbolsCountY,
  };

  const applyAxisFormat = (axis: any, config: any) =>
    formAxis(axis, formData, config, widthPercentage);

  const { legend, customLegend, estimatedLegendHeight, estimatedLegendWidth } =
    buildLegendOptions(options, formData, addedSeries, chartWidth, chartHeight);
  const xAxis = Array.isArray(options.xAxis)
    ? options.xAxis.map((a: any) =>
        applyAxisFormat(
          {
            ...a,
            axisLabel: {
              ...(a?.axisLabel || {}),
              color: DEFAULT_COLOR,
            },
          },
          xAxisConfig,
        ),
      )
    : applyAxisFormat(
        {
          ...options.xAxis,
          axisLabel: {
            ...(options.xAxis?.axisLabel || {}),
            color: DEFAULT_COLOR,
          },
        },
        xAxisConfig,
      );

  const yAxis = Array.isArray(options.yAxis)
    ? options.yAxis.map((a: any) =>
        applyAxisFormat(
          {
            ...a,
            axisLabel: {
              ...(a?.axisLabel || {}),
              color: DEFAULT_COLOR,
            },
          },
          yAxisConfig,
        ),
      )
    : applyAxisFormat(
        {
          ...options.yAxis,
          axisLabel: {
            ...(options.yAxis?.axisLabel || {}),
            color: DEFAULT_COLOR,
          },
        },
        yAxisConfig,
      );

  const updatedSeries = buildSeries(
    options,
    formData,
    addedSeries,
    isPie,
    othersData,
    thresholdLimit,
  ).map((series: any) => {
    if (!series.label) return series;
    const { position } = series.label;
    const isInside =
      typeof position === 'string' && position.startsWith('inside');
    const barColor = series.itemStyle?.color;
    const labelColor =
      series.type === 'bar' && isInside && typeof barColor === 'string'
        ? getEchartLabelColor(barColor) // внутри бара → проверка на цвет из словаря → иначе читаемый контраст
        : DEFAULT_COLOR; // снаружи / не-бар → текущий дефолт
    return { ...series, label: { ...series.label, color: labelColor } };
  });

  // получаем чек-боксы из состояния фактов у чарта
  const { useFacts, needTransferPrevToCur, groupByPeriod } = formData;

  const isNeededToAddDivider =
    !isPie && Boolean(useFacts) && !needTransferPrevToCur && !groupByPeriod;

  const newOptions = {
    ...options,
    xAxis,
    yAxis,
    legend,
    series: isNeededToAddDivider
      ? addDividerSeries(
          updatedSeries,
          seriesData,
          formData.orientation === 'horizontal',
        )
      : updatedSeries,
  };

  // When adaptive legend logic runs for a top/bottom legend it may produce
  // more rows than the reserve baked into grid.top/bottom by transformProps.
  // Replace that reserve with the actual estimated height so the grid doesn't
  // overlap the legend.
  if (estimatedLegendHeight !== null && newOptions.grid) {
    const isTopLegend = formData.legendOrientation === 'top';
    const isBottomLegend = formData.legendOrientation === 'bottom';
    // transformProps passes Number(legendMaxHeight) as effectiveLegendMargin to
    // getChartPadding when legendMaxHeight is set, so we must subtract exactly
    // that value — not the defaultLegendPadding (20) — to recover the base
    // grid offset before adding estimatedLegendHeight.
    const LEGEND_GRID_RESERVE =
      formData.legendMaxHeight != null
        ? Number(formData.legendMaxHeight)
        : formData.legendMargin != null
          ? Number(formData.legendMargin)
          : 20; // defaultLegendPadding for top/bottom
    const gridKey = isTopLegend ? 'top' : isBottomLegend ? 'bottom' : null;
    if (gridKey) {
      const adjustGrid = (g: any) => {
        const current = typeof g?.[gridKey] === 'number' ? g[gridKey] : null;
        if (current === null) return g;
        return {
          ...g,
          [gridKey]: current - LEGEND_GRID_RESERVE + estimatedLegendHeight,
        };
      };
      newOptions.grid = Array.isArray(newOptions.grid)
        ? newOptions.grid.map(adjustGrid)
        : adjustGrid(newOptions.grid);
    }
  }

  // Correct left/right space reservation for the legend.
  // buildLegendOptions computes estimatedLegendWidth as real pixels
  // (chartWidth × legendMaxWidthPct / 100), but transformProps bakes a
  // different value into the layout. Replace the baked-in reserve with the
  // actual pixel width for both the grid (bar/line) and pie series.
  if (estimatedLegendWidth !== null) {
    const isLeftLegend = formData.legendOrientation === 'left';
    const isRightLegend = formData.legendOrientation === 'right';
    const keySide = isLeftLegend ? 'left' : isRightLegend ? 'right' : null;
    if (keySide) {
      // Grid charts: transformProps passes Number(legendMaxWidth) as the
      // reservation (raw percent treated as pixels).
      if (newOptions.grid) {
        const GRID_RESERVE =
          formData.legendMaxWidth != null
            ? Number(formData.legendMaxWidth)
            : formData.legendMargin != null
              ? Number(formData.legendMargin)
              : 170;
        const adjustGrid = (g: any) => {
          const current = typeof g?.[keySide] === 'number' ? g[keySide] : null;
          if (current === null) return g;
          return {
            ...g,
            [keySide]: current - GRID_RESERVE + estimatedLegendWidth,
          };
        };
        newOptions.grid = Array.isArray(newOptions.grid)
          ? newOptions.grid.map(adjustGrid)
          : adjustGrid(newOptions.grid);
      }

      // Pie charts: getChartPadding bakes legendMargin (or 170 default)
      // into the series left/right directly — the grid has no numeric offset.
      const PIE_RESERVE =
        formData.legendMargin != null ? Number(formData.legendMargin) : 170;
      const adjustPieSeries = (s: any) => {
        if (s?.type !== 'pie') return s;
        const current = typeof s[keySide] === 'number' ? s[keySide] : null;
        if (current === null) return s;
        return {
          ...s,
          [keySide]: current - PIE_RESERVE + estimatedLegendWidth,
        };
      };
      newOptions.series = Array.isArray(newOptions.series)
        ? newOptions.series.map(adjustPieSeries)
        : adjustPieSeries(newOptions.series);
    }
  }

  if (customLegend) {
    // Non-ECharts side-channel consumed by Echart.tsx to render a custom
    // React DOM legend component above/below the canvas.
    newOptions.__customLegend = customLegend;
  }

  if (addedSeries && !isPie) {
    const stackedLabelsMode =
      formData.stackedValueLabelsMode ||
      (formData.only_total ? 'total' : 'segments');
    const totalValueFormatter = getTotalValueFormatter(formData);

    newOptions.series = adjustStackedTotalsForOthers(
      newOptions.series,
      formData.orientation === 'horizontal',
      stackedLabelsMode === 'total',
      totalValueFormatter,
    );
  }

  return newOptions;
};
