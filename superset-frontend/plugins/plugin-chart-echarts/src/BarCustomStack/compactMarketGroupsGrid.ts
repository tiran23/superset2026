import { DEFAULTS } from './constants';
import {
  ICompactMarketGroupsAxisBuilder,
  MarketGridEntry,
  MarketGridLayoutOptions,
  MarketGridLayoutResult,
  SeriesLike,
} from './types';
import { estimateCompactBottomPx, safeNumber } from './utils';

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

  // считаем по тени лейбла (грязно) при повороте более чем на 0 градусов иначе фоллбэк offset 30 + 18
  const compactBottomExtra =
    merged.xAxisLabelFontSize > 0
      ? estimateCompactBottomPx({
          productLabels: opts.productLabels,
          marketLabels: opts.marketLabels,
          fontSizePx: safeNumber(opts.xAxisLabelFontSize, 12, 8, 32),
          rotationDeg: safeNumber(opts.xAxisLabelRotation, 0, -90, 90),
        })
      : 48;

  const bottomPx = hasRealPadding
    ? safeNumber(
        (opts.chartPadding!.bottom ?? 0) + compactBottomExtra,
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

export const compactMarketAxisBuilder = ({
  gridLayout,
  xAxisLabels,
  showXaxis,
  formatValue,
  xAxisLabelRotation,
  xAxisMargin,
  bgGridIndex,
  minAndMaxY,
  baseYAxis,
  showYaxis,
  minorTicks,
  yAxisFormatter,
  yAxisTitle,
}: ICompactMarketGroupsAxisBuilder) => {
  const safeXAxisMargin =
    Number.isFinite(Number(xAxisMargin)) && xAxisMargin !== ''
      ? Number(xAxisMargin)
      : 0;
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
      offset: xAxisLabelRotation > 0 ? 0 : 30,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: {
        interval: 0,
        formatter: formatValue,
        rotate: xAxisLabelRotation,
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

  return {
    compactXAxis,
    compactYAxis,
  };
};
