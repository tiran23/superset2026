import { DEFAULTS } from './constants';
import type {
  CompactMarketGroupsBuilderConfig,
  MarketGridEntry,
  MarketGridLayoutOptions,
  MarketGridLayoutResult,
  SeriesLike,
} from './types';
import { estimateYAxisReservePx, getNiceMax, safeNumber } from './utils';

// считает раскладку grid'ов
// для каждого market (как и раньше — это cross join mkt x prod),
// поэтому все grid'ы получают равную ширину
export function buildMarketGridLayout(
  markets: string[],
  opts: MarketGridLayoutOptions = {},
): MarketGridLayoutResult & { backgroundGrid?: Record<string, any> } {
  const merged = { ...DEFAULTS, ...opts };

  // safeNumber для безопасного отдачи значений
  const groupGapPct = safeNumber(
    merged.groupGapPct,
    DEFAULTS.groupGapPct,
    0,
    40,
  );

  const chartWidth = safeNumber(opts.chartWidth, 0, 0);
  const hasRealPadding = Boolean(opts.chartPadding) && chartWidth > 0;

  const outerLeftPct = hasRealPadding
    ? safeNumber(
        ((opts.yAxisReservePx ?? 0) / chartWidth) * 100,
        DEFAULTS.outerLeftPct,
        0,
        40,
      )
    : safeNumber(merged.outerLeftPct, DEFAULTS.outerLeftPct, 0, 40);

  const outerRightPct = hasRealPadding
    ? safeNumber(
        ((opts.chartPadding!.right ?? 0) / chartWidth) * 100,
        DEFAULTS.outerRightPct,
        0,
        40,
      )
    : safeNumber(merged.outerRightPct, DEFAULTS.outerRightPct, 0, 40);

  const topPx = hasRealPadding
    ? safeNumber(opts.chartPadding!.top, DEFAULTS.topPx, 0)
    : safeNumber(merged.topPx, DEFAULTS.topPx, 0);

  const SECOND_LABEL_ROW_PX = 30 + 18;
  const bottomPx = hasRealPadding
    ? safeNumber(
        (opts.chartPadding!.bottom ?? 0) + SECOND_LABEL_ROW_PX,
        DEFAULTS.bottomPx,
        0,
      )
    : safeNumber(merged.bottomPx, DEFAULTS.bottomPx, 0);

  const n = markets.length || 1;
  const availableWidthPct = Math.max(0, 100 - outerLeftPct - outerRightPct);
  // не даю гэпам съесть всю ширину, если рынков очень много
  const gapPct = Math.min(
    groupGapPct,
    availableWidthPct / Math.max(2 * Math.max(n - 1, 1), 1),
  );
  const totalGapPct = gapPct * Math.max(n - 1, 0);
  const widthPct = (availableWidthPct - totalGapPct) / n;

  let cursorPct = outerLeftPct;
  const entries: MarketGridEntry[] = markets.map((market, gridIndex) => {
    const grid = {
      left: `${cursorPct}%`,
      width: `${widthPct}%`,
      top: topPx,
      bottom: bottomPx,
      containLabel: false,
    };

    const centerPct = cursorPct + widthPct / 2;
    cursorPct += widthPct + gapPct;

    return { market, gridIndex, grid, centerPct, widthPct };
  });

  // бэкраунд сетку передаем здесь
  const backgroundGrid = {
    left: `${outerLeftPct}%`,
    right: `${outerRightPct}%`,
    top: topPx,
    bottom: bottomPx,
    show: false,
    containLabel: false,
  };

  return { entries, grids: entries.map(e => e.grid), backgroundGrid };
}

// DEPRECATED: старая версия (отказ) так как сложно центровать относительно prod'ов
export function buildMarketGroupLabels(
  layout: MarketGridLayoutResult,
  opts: {
    formatMarket: (market: string) => string | undefined;
    color?: string;
    fontFamily?: string;
    bottomOffsetPx?: number;
    chartWidth?: number;
  },
) {
  return layout.entries.map(entry => {
    const centerX =
      typeof opts.chartWidth === 'number'
        ? (entry.centerPct / 100) * opts.chartWidth
        : undefined;
    return {
      type: 'text' as const,
      ...(centerX === undefined
        ? { left: `${entry.centerPct}%` }
        : { x: centerX }),
      // bottom у graphic отсчитывается от canvas, а не от grid
      bottom: opts.bottomOffsetPx ?? 34,
      style: {
        text: opts.formatMarket(entry.market),
        align: 'center',
      },
      z: 10,
    };
  });
}

export const getCompactGridIndex = (
  param: any,
  newSeries?: SeriesLike[],
): number => {
  const axisIndex = param.axisIndex ?? param.xAxisIndex;
  if (typeof axisIndex === 'number') {
    return Math.floor(axisIndex / 2);
  }

  const seriesGridIndex = newSeries?.[param.seriesIndex]?.yAxisIndex;
  return typeof seriesGridIndex === 'number' ? seriesGridIndex : 0;
};

// fix: tooltip
export const getCompactTooltipContext = (
  param: any,
  useCompactMarketGroups: boolean,
) => {
  if (!useCompactMarketGroups) return param;

  return {
    ...param,
    market: param.data?.market,
    product: param.data?.product ?? param.name, // название mkt на этой оси это и есть уже сам prod
  };
};

// Основный билдер для новой фичи с компактером груп (mkt x prod) на основе GRID LAYOUT
export const compactMarketGroupsFormSeriesBuilder = ({
  dimensions: newSeriesDim,
  groupGapPct,
  rawDataInfo,
  unsortedSeries,
  yAxisMax,
  yAxisMin,
  xAxisLabels,
  formSeriesData,
  stackSeparator,
  seriesOrders,
  seriesNames,
  colorScale,
  showXaxis,
  formatValue,
  xAxisLabelRotation,
  showPercent,
  baseYAxis,
  showYaxis,
  minorTicks,
  getYAxisFormatter,
  metrics,
  forcePercentFormatter,
  customFormatters,
  defaultFormatter,
  yAxisFormat,
  yAxisTitle,
  xAxisMargin,
  chartPadding,
  chartWidth,
}: CompactMarketGroupsBuilderConfig) => {
  const safeXAxisMargin =
    Number.isFinite(Number(xAxisMargin)) && xAxisMargin !== ''
      ? Number(xAxisMargin)
      : 0;

  // стэк режим X * 3 по маркет
  const compactStackedBounds = rawDataInfo.map((_, idx) =>
    unsortedSeries.reduce(
      (bounds, s) => {
        const value = s.data[idx]?.[1];
        if (typeof value !== 'number') return bounds;
        return value >= 0
          ? { ...bounds, positive: bounds.positive + value }
          : { ...bounds, negative: bounds.negative + value };
      },
      { positive: 0, negative: 0 },
    ),
  );

  const perMarketSeries = newSeriesDim.flatMap((market, gridIndex) => {
    const marketRawDataInfo = xAxisLabels.map(x => ({ x, dim: market }));
    const marketUnsortedSeries = formSeriesData(marketRawDataInfo, seriesNames);

    return marketUnsortedSeries
      .map(s => ({
        ...s,
        order: seriesOrders.indexOf(s.name),
      }))
      .sort((a, b) => a.order - b.order)
      .map(s => ({
        ...s,
        id: `${s.id}${stackSeparator}${market}`,
        stack: `one${stackSeparator}${gridIndex}`,
        itemStyle: { color: colorScale(s.name) },
        xAxisIndex: gridIndex * 2,
        yAxisIndex: gridIndex,
      }));
  });

  const yAxisFormatter =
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

  // теперь пропускаем Y max через ютиль функцию получения красиво числа
  const rawYAxisMax =
    yAxisMax ??
    Math.max(0, ...compactStackedBounds.map(({ positive }) => positive));
  const sharedYAxisMax = getNiceMax({ rawMax: rawYAxisMax }).max;
  const sharedYAxisMin =
    yAxisMin ??
    Math.min(0, ...compactStackedBounds.map(({ negative }) => negative));

  const minAndMaxY = {
    min: showPercent ? 0 : sharedYAxisMin,
    max: showPercent ? 100 : sharedYAxisMax,
  };

  // резервируем ось Y (virtual containLabel: true values)
  const yAxisReservePx = showYaxis
    ? estimateYAxisReservePx({
        min: minAndMaxY.min,
        max: minAndMaxY.max,
        formatter: yAxisFormatter,
      })
    : 0;

  const gridLayout = buildMarketGridLayout(newSeriesDim, {
    groupGapPct,
    xAxisMargin,
    chartPadding,
    chartWidth,
    yAxisReservePx,
  });

  // сплитим в один массив все сетки, при этом зная, что бэкграунд сетку положим в последний индекс
  const allGrids = [...gridLayout.grids, gridLayout.backgroundGrid];
  const bgGridIndex = allGrids.length - 1;

  // строим сразу две оси на каждый грид (1-ый и 2-ой уровни (маркет))
  // UPD: нужно добавить тип, ругается axisLabel при использовании backgroundGrid
  const compactXAxis = gridLayout.entries.flatMap(({ market }, gridIndex) => [
    {
      gridIndex,
      type: 'category',
      data: xAxisLabels,
      show: showXaxis,
      position: 'bottom',
      axisLabel: {
        hideOverlap: true,
        formatter: formatValue,
        rotate: xAxisLabelRotation,
        margin: 8 + safeXAxisMargin,
      },
    },
    {
      gridIndex,
      type: 'category',
      data: [market],
      show: showXaxis,
      position: 'bottom',
      offset: 30,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        interval: 0,
        formatter: formatValue,
        align: 'center',
      },
    },
  ]);

  // ДОБАВЛЯЕМ фоновую сквозную ось X
  compactXAxis.push({
    gridIndex: bgGridIndex,
    type: 'category',
    data: [],
    show: showXaxis,
    axisLine: { show: true },
    axisTick: { show: false },
    axisLabel: { show: false },
  });

  // !главное используем все по максимуме при gridIndex === 0
  // TODO: возможно нужно будет по логике доделать возможность убрав gridIndex === 0
  const compactYAxis = gridLayout.entries.map((_, gridIndex) => ({
    ...baseYAxis,
    gridIndex,
    type: 'value',
    min: minAndMaxY.min,
    max: minAndMaxY.max,
    show: showYaxis,
    splitLine: { show: gridIndex === 0 },
    minorTick: { show: minorTicks && gridIndex === 0 },
    axisLabel: {
      show: gridIndex === 0,
      formatter: yAxisFormatter,
    },
    name: gridIndex === 0 ? yAxisTitle : undefined,
  }));

  // ДОБАВЛЯЕМ фоновую сквозную ось Y для единой сетки (split lines)
  compactYAxis.push({
    gridIndex: bgGridIndex,
    type: 'value',
    min: minAndMaxY.min,
    max: minAndMaxY.max,
    show: showYaxis,
    splitLine: { show: true },
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { show: false },
  });

  // перенес логику показа значения в процентах
  if (showPercent) {
    const percentedPerMarketSeries = newSeriesDim.flatMap((_, gridIndex) => {
      const marketSeries = perMarketSeries.filter(
        s => s.yAxisIndex === gridIndex,
      );
      return marketSeries.map(ser => ({
        ...ser,
        data: ser.data.map((record: any[], recordIndex: number) => {
          const value = record[1];
          const sum = marketSeries.reduce(
            (pv, cv) => pv + (cv.data[recordIndex]?.[1] || 0),
            0,
          );
          return [
            record[0],
            typeof sum === 'number' && sum !== 0 ? (value / sum) * 100 : 0,
          ];
        }),
      }));
    });

    return {
      xAxis: compactXAxis,
      series: percentedPerMarketSeries,
      yAxis: compactYAxis,
      grid: allGrids,
      graphic: undefined,
      dataMap: rawDataInfo,
      othersDataMap: rawDataInfo,
      newSeriesDim,
    };
  }

  return {
    xAxis: compactXAxis,
    series: perMarketSeries,
    yAxis: compactYAxis,
    grid: allGrids,
    graphic: undefined,
    dataMap: rawDataInfo,
    othersDataMap: rawDataInfo,
    newSeriesDim,
  };
};
