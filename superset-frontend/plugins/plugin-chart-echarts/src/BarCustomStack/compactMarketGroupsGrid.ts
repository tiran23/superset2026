import { EChartsCoreOption } from 'echarts';
import { DEFAULTS } from './constants';
import {
  CompactMarketGroupsPostProcessOptions,
  ICompactMarketGroupsAxisBuilder,
  MarketGridEntry,
  MarketGridLayoutOptions,
  MarketGridLayoutResult,
  SeriesLike,
  StackAggregates,
} from './types';
import {
  computeStackAggregates,
  estimateCompactBottomLayout,
  estimateYAxisReservePx,
  extractDatumY,
  getNiceMax,
  getNiceMin,
  safeNumber,
} from './utils';

const DEFAULT_GRID_BOTTOM_PADDING_PX = 15;
const SLIDER_DATAZOOM_RESERVE_PX = 36;

const finiteNum = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

const firstOf = <T>(v: T | T[] | undefined): T | undefined =>
  Array.isArray(v) ? v[0] : v;

const pickDefined = <T extends Record<string, any>>(
  src: T | undefined,
  keys: (keyof T)[],
): Partial<T> => {
  const out: Partial<T> = {};
  if (!src) return out;
  keys.forEach(k => {
    if (src[k] !== undefined) out[k] = src[k];
  });
  return out;
};

const isHorizontalDataZoom = (dz: any) =>
  Boolean(dz && dz.yAxisIndex === undefined && dz.orient !== 'vertical');

const isSliderDataZoom = (dz: any) => !dz?.type || dz.type === 'slider';

const getTruncateWidth = (axis?: Record<string, any>): number | undefined => {
  const width = finiteNum(axis?.axisLabel?.width);
  return axis?.axisLabel?.overflow === 'truncate' && width && width > 0
    ? width
    : undefined;
};

const formatMeasuredLabels = (
  labels: any[],
  axis: Record<string, any> | undefined,
  show: boolean,
  fallbackFmt: (value: any) => any,
): string[] => {
  if (!show) return [];
  const fmt =
    typeof axis?.axisLabel?.formatter === 'function'
      ? axis.axisLabel.formatter
      : fallbackFmt;
  return labels.map(label => String(fmt(label) ?? label));
};

const extractUniformMarketAxes = (finalOptions: EChartsCoreOption) => {
  if (!Array.isArray(finalOptions.xAxis)) return null;
  const [baseXAxisPrimary, baseXAxisSecondary] = finalOptions.xAxis as (
    | Record<string, any>
    | undefined
  )[];
  const markets: any[] = Array.isArray(baseXAxisSecondary?.data)
    ? baseXAxisSecondary.data
    : [];
  const allProducts: any[] = Array.isArray(baseXAxisPrimary?.data)
    ? baseXAxisPrimary.data
    : [];

  if (
    markets.length <= 1 ||
    allProducts.length === 0 ||
    allProducts.length % markets.length !== 0
  ) {
    return null;
  }

  const productsPerMarket = allProducts.length / markets.length;
  // Ensure uniform repeated product blocks per market (guards legacy factLimitBy='axis')
  for (let g = 1; g < markets.length; g += 1) {
    const offset = g * productsPerMarket;
    for (let p = 0; p < productsPerMarket; p += 1) {
      if (allProducts[offset + p] !== allProducts[p]) {
        return null;
      }
    }
  }

  return {
    baseXAxisPrimary,
    baseXAxisSecondary,
    markets,
    productsPerMarket,
    productLabels: allProducts.slice(0, productsPerMarket),
  };
};

const computeSharedYBounds = (
  boundsSeries: SeriesLike[],
  aggregates: StackAggregates,
  baseYAxis: Record<string, any>,
  showPercent: boolean,
): { min?: number; max?: number } => {
  const isLogAxis = baseYAxis?.type === 'log';
  if (!isLogAxis && showPercent) {
    return { min: 0, max: 100 };
  }

  let rawMax = 0;
  let rawMin = 0;
  for (let i = 0; i < aggregates.positive.length; i += 1) {
    if (aggregates.positive[i] > rawMax) rawMax = aggregates.positive[i];
    if (aggregates.negative[i] < rawMin) rawMin = aggregates.negative[i];
  }

  const explicitMin = finiteNum(baseYAxis.min);
  const explicitMax = finiteNum(baseYAxis.max);

  if (!isLogAxis) {
    return {
      min: explicitMin ?? (rawMin < 0 ? getNiceMin({ rawMin }) : 0),
      max:
        explicitMax ??
        (rawMax > 0 ? getNiceMax({ rawMax }).max : rawMin < 0 ? 0 : 10),
    };
  }

  const rawBase = finiteNum(baseYAxis.logBase);
  const logBase = rawBase && rawBase > 1 ? rawBase : 10;
  const logOfBase = Math.log(logBase);
  const logExp = (v: number) =>
    logBase === 10 ? Math.log10(v) : Math.log(v) / logOfBase;

  let min = explicitMin && explicitMin > 0 ? explicitMin : undefined;
  if (min === undefined) {
    let minPositive = Infinity;
    for (let sIdx = 0; sIdx < boundsSeries.length; sIdx += 1) {
      const data = boundsSeries[sIdx].data ?? [];
      for (let i = 0; i < data.length; i += 1) {
        const y = extractDatumY(data[i]);
        if (y !== undefined && y > 0 && y < minPositive) {
          minPositive = y;
        }
      }
    }
    if (Number.isFinite(minPositive)) {
      min = logBase ** Math.floor(logExp(minPositive) + 1e-12);
    }
  }

  const max =
    explicitMax && explicitMax > 0
      ? explicitMax
      : rawMax > 0
        ? logBase ** Math.ceil(logExp(rawMax) - 1e-12)
        : undefined;

  return { min, max };
};

function buildMarketGridLayout(
  markets: string[],
  opts: MarketGridLayoutOptions,
): MarketGridLayoutResult {
  const { chartPadding, chartWidth, chartHeight } = opts;
  const safeGapPct = safeNumber(opts.groupGapPct, 2, 0, 25);
  const validW = finiteNum(chartWidth);
  const hasValidWidth = validW !== undefined && validW > 0;
  const validH = finiteNum(chartHeight);
  const hasValidHeight = validH !== undefined && validH > 0;
  const isCompactHeight = hasValidHeight && validH < 220;

  const padLeftPx = safeNumber(chartPadding?.left, 0, 0);
  const padRightPx = safeNumber(chartPadding?.right, 0, 0);
  const padTopPx = safeNumber(chartPadding?.top, 0, 0);
  const padBottomPx = safeNumber(chartPadding?.bottom, 0, 0);
  const yReservePx = safeNumber(opts.yAxisReservePx, 0, 0);

  const leftPadding = hasValidWidth
    ? Math.min((Math.max(yReservePx, padLeftPx) / validW) * 100, 45)
    : DEFAULTS.leftPadding;
  const rightPadding = hasValidWidth
    ? Math.min((padRightPx / validW) * 100, 35)
    : DEFAULTS.rightPadding;

  const { bottomPx: compactBottomExtra, marketRowOffsetPx: rawMarketOffsetPx } =
    estimateCompactBottomLayout({
      productLabels: opts.productLabels,
      marketLabels: opts.marketLabels,
      fontSizePx: safeNumber(opts.xAxisLabelFontSize, 12, 6, 72),
      rotationDeg: safeNumber(opts.xAxisLabelRotation, 0, -90, 90),
      marketRotationDeg: safeNumber(opts.marketLabelRotation, 0, -90, 90),
      productMaxWidthPx: opts.productMaxWidthPx,
      marketMaxWidthPx: opts.marketMaxWidthPx,
      xAxisMarginPx: safeNumber(opts.xAxisMargin, 8, 0, 80),
    });

  // With containLabel: false, X-axis rows hang below grid.bottom while bottom legend /
  // zoom slider occupy the band below them; add only the non-default bottom reserve.
  const effectiveTopPx = isCompactHeight
    ? Math.min(padTopPx, Math.max(8, Math.floor(validH * 0.12)))
    : padTopPx;
  const baseBottomExtra = Math.max(
    0,
    padBottomPx - DEFAULT_GRID_BOTTOM_PADDING_PX,
  );
  // On tiny heights the slider shrinks to 20px, so strip getPadding's default 80px zoom offset
  // instead of letting it crush marketRowOffsetPx into primary labels.
  const sliderReserve = opts.hasBottomSliderZoom
    ? isCompactHeight
      ? Math.max(0, padBottomPx - 80) + 24
      : Math.max(baseBottomExtra, SLIDER_DATAZOOM_RESERVE_PX)
    : baseBottomExtra;
  const rawBottomPx = compactBottomExtra + sliderReserve;
  const maxBottomPx = hasValidHeight
    ? Math.min(
        Math.max(40, Math.floor(validH * 0.55)),
        Math.max(40, validH - effectiveTopPx - 40),
      )
    : rawBottomPx;
  const minBottomForSlider = opts.hasBottomSliderZoom
    ? Math.min(sliderReserve + 20, maxBottomPx)
    : 0;
  const bottomPx = Math.max(
    minBottomForSlider,
    Math.min(rawBottomPx, maxBottomPx),
  );
  const marketRowOffsetPx = Math.min(
    rawMarketOffsetPx,
    Math.max(0, bottomPx - sliderReserve - 16),
  );

  const n = markets.length || 1;
  const availableWidthPct = Math.max(10, 100 - leftPadding - rightPadding);
  const gapPct =
    n > 1 ? Math.min(safeGapPct, availableWidthPct / (2 * (n - 1))) : 0;
  const widthPct = (availableWidthPct - gapPct * (n - 1)) / n;

  const entries: MarketGridEntry[] = markets.map((market, gridIndex) => ({
    market,
    gridIndex,
    grid: {
      left: `${leftPadding + gridIndex * (widthPct + gapPct)}%`,
      width: `${widthPct}%`,
      top: effectiveTopPx,
      bottom: bottomPx,
      containLabel: false,
    },
  }));

  const backgroundGrid = {
    left: `${leftPadding}%`,
    right: `${rightPadding}%`,
    top: effectiveTopPx,
    bottom: bottomPx,
    show: false,
    containLabel: false,
  };

  return {
    entries,
    grids: entries.map(e => e.grid),
    backgroundGrid,
    marketRowOffsetPx,
  };
}

const getCompactGridIndex = (
  param: any,
  newSeries: SeriesLike[] | undefined,
  gridSuffixTag: string,
): number => {
  if (!param) return 0;

  const axisIndex = finiteNum(param.axisIndex ?? param.xAxisIndex);
  if (axisIndex !== undefined) {
    return Math.floor(axisIndex / 2);
  }

  if (typeof param.seriesId === 'string') {
    const markerIdx = param.seriesId.lastIndexOf(gridSuffixTag);
    if (markerIdx !== -1) {
      const parsed = Number(
        param.seriesId.slice(markerIdx + gridSuffixTag.length),
      );
      if (Number.isInteger(parsed) && parsed >= 0) {
        return parsed;
      }
    }
  }

  const seriesGridIndex = newSeries?.[param.seriesIndex]?.yAxisIndex;
  return typeof seriesGridIndex === 'number' ? seriesGridIndex : 0;
};

const compactMarketAxisBuilder = ({
  gridLayout,
  xAxisLabels,
  baseXAxisPrimary,
  baseXAxisSecondary,
  showXaxis,
  formatValue,
  xAxisLabelRotation,
  xAxisMargin,
  bgGridIndex,
  minAndMaxY,
  baseYAxis,
  showYaxis,
  showSplitLineY,
  minorTicks,
  yAxisFormatter,
  yAxisTitle,
}: ICompactMarketGroupsAxisBuilder) => {
  const primaryLabelBase = baseXAxisPrimary?.axisLabel ?? {};
  const secondaryLabelBase = baseXAxisSecondary?.axisLabel ?? {};
  const primaryShow = baseXAxisPrimary?.show ?? showXaxis;
  const secondaryShow = baseXAxisSecondary?.show ?? showXaxis;

  const compactXAxis: Record<string, any>[] = gridLayout.entries.flatMap(
    ({ market }, gridIndex) => [
      {
        ...baseXAxisPrimary,
        gridIndex,
        type: 'category',
        data: xAxisLabels,
        show: primaryShow,
        position: 'bottom',
        axisLabel: {
          hideOverlap: true,
          formatter: formatValue,
          rotate: xAxisLabelRotation,
          ...primaryLabelBase,
          margin: primaryLabelBase.margin ?? xAxisMargin,
        },
      },
      {
        ...baseXAxisSecondary,
        gridIndex,
        type: 'category',
        data: [market],
        show: secondaryShow,
        position: 'bottom',
        offset: gridLayout.marketRowOffsetPx,
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          formatter: formatValue,
          ...secondaryLabelBase,
          // offset already includes xAxisMargin + productRowHeight + ROW_GAP_PX
          margin: 0,
          interval: 0,
        },
      },
    ],
  );

  // Continuous bottom baseline spanning across gaps between market grids
  compactXAxis.push({
    gridIndex: bgGridIndex,
    type: 'category',
    data: [],
    show: primaryShow,
    axisLine: { show: baseXAxisPrimary?.axisLine?.show ?? true },
    axisTick: { show: false },
    splitLine: { show: false },
    axisLabel: { show: false },
  });

  const yAxisType = baseYAxis?.type || 'value';
  const baseYLabel = baseYAxis?.axisLabel ?? {};
  const sharedBounds = pickDefined(minAndMaxY, ['min', 'max']);

  const compactYAxis: Record<string, any>[] = gridLayout.entries.map(
    (_, gridIndex) => {
      const isFirst = gridIndex === 0;
      return {
        ...baseYAxis,
        gridIndex,
        type: yAxisType,
        ...sharedBounds,
        show: showYaxis,
        // Draw horizontal gridlines once via bgGridIndex so market 0 is not double-drawn
        splitLine: { show: false },
        minorSplitLine: { show: false },
        minorTick: { show: minorTicks && isFirst },
        axisLine: isFirst
          ? baseYAxis?.axisLine
          : { ...baseYAxis?.axisLine, show: false },
        axisTick: isFirst
          ? baseYAxis?.axisTick
          : { ...baseYAxis?.axisTick, show: false },
        axisLabel: {
          ...baseYLabel,
          show: isFirst && baseYLabel.show !== false,
          formatter: baseYLabel.formatter ?? yAxisFormatter,
        },
        name: isFirst ? baseYAxis?.name ?? yAxisTitle : undefined,
      };
    },
  );

  // Single continuous Y splitLine backdrop across all market grids and gaps
  compactYAxis.push({
    gridIndex: bgGridIndex,
    type: yAxisType,
    ...sharedBounds,
    ...pickDefined(baseYAxis, [
      'minInterval',
      'interval',
      'splitNumber',
      'logBase',
    ]),
    show: showYaxis,
    splitLine: {
      ...baseYAxis?.splitLine,
      show: showSplitLineY,
    },
    ...(baseYAxis?.minorSplitLine
      ? { minorSplitLine: baseYAxis.minorSplitLine }
      : {}),
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { show: false },
  });

  return { compactXAxis, compactYAxis };
};

const sliceSeriesDatum = (
  datum: any,
  localIndex: number,
  reboundFormatter?: (params: any) => string,
) => {
  if (Array.isArray(datum)) {
    return [localIndex, datum[1]];
  }
  if (datum && typeof datum === 'object') {
    const nextValue = Array.isArray(datum.value)
      ? [localIndex, datum.value[1]]
      : [localIndex, datum.value];
    if (
      reboundFormatter &&
      datum.label &&
      typeof datum.label === 'object' &&
      datum.label.show !== false
    ) {
      return {
        ...datum,
        value: nextValue,
        label: { ...datum.label, formatter: reboundFormatter },
      };
    }
    return { ...datum, value: nextValue };
  }
  return [localIndex, datum];
};

const createMarketLabelFormatter =
  (
    marketAbsTotals: number[],
    percentageThreshold: number,
    resolvedStackedValueLabelsMode: string,
    formatStackValue: (value: number) => string,
  ) =>
  (params: any): string => {
    const value = extractDatumY(params?.value ?? params?.data);
    if (value === undefined || value === 0) return '';
    const absTotal = marketAbsTotals[Number(params?.dataIndex)] ?? 0;
    const threshold = ((percentageThreshold || 0) / 100) * absTotal;
    if (threshold > 0 && Math.abs(value) < threshold) return '';
    if (resolvedStackedValueLabelsMode === 'total') return '';
    return formatStackValue(value);
  };

const buildMarketMarkPoint = (
  markPointTemplate: Record<string, any> | undefined,
  series: SeriesLike,
  boundsSeries: SeriesLike[],
  sliceStart: number,
  productsPerMarket: number,
  aggregates: StackAggregates,
  showPercent: boolean,
) => {
  if (!markPointTemplate) return undefined;

  const pts: {
    name: string;
    coord: [number, number];
    value: number;
    label?: { position: 'top' | 'bottom' };
  }[] = [];
  for (let localIdx = 0; localIdx < productsPerMarket; localIdx += 1) {
    const globalIdx = sliceStart + localIdx;
    if (boundsSeries[aggregates.topSeriesIndex[globalIdx]] !== series) continue;
    const rawTotal = aggregates.totals[globalIdx];
    if (typeof rawTotal !== 'number' || !Number.isFinite(rawTotal)) continue;
    const totalValue =
      showPercent && rawTotal > 0 && Math.abs(rawTotal - 100) < 0.01
        ? 100
        : rawTotal;
    // Anchor at the outer positive/negative bar edge so mixed-sign stacks never place
    // total labels inside the positive bar; flip negative totals to 'bottom'.
    const anchorY = showPercent
      ? totalValue
      : totalValue < 0
        ? aggregates.negative[globalIdx]
        : aggregates.positive[globalIdx];
    pts.push({
      name: '',
      coord: [localIdx, anchorY],
      value: totalValue,
      ...(totalValue < 0 ? { label: { position: 'bottom' } } : {}),
    });
  }

  if (!pts.length) return undefined;

  return {
    ...markPointTemplate,
    ...(markPointTemplate.label && typeof markPointTemplate.label === 'object'
      ? { label: { ...markPointTemplate.label, position: 'top' } }
      : {}),
    data: pts,
  };
};

const rebindDataZoomAndToolbox = (
  finalOptions: EChartsCoreOption,
  rawDataZoom: any[],
  productXAxisIndices: number[],
  backgroundGrid: Record<string, any>,
  isCompactSlider: boolean,
) => {
  const dataZoom = rawDataZoom.length
    ? rawDataZoom.map(dz =>
        isHorizontalDataZoom(dz)
          ? {
              ...dz,
              xAxisIndex: productXAxisIndices,
              ...(isSliderDataZoom(dz)
                ? {
                    left: backgroundGrid.left,
                    right: backgroundGrid.right,
                    ...(isCompactSlider ? { bottom: 4, height: 16 } : {}),
                  }
                : {}),
            }
          : dz,
      )
    : finalOptions.dataZoom;

  const existingToolbox = finalOptions.toolbox as
    | Record<string, any>
    | undefined;
  const toolbox =
    existingToolbox?.feature?.dataZoom && rawDataZoom.length
      ? {
          ...existingToolbox,
          feature: {
            ...existingToolbox.feature,
            dataZoom: {
              ...existingToolbox.feature.dataZoom,
              xAxisIndex: productXAxisIndices,
              yAxisIndex: false,
            },
          },
        }
      : existingToolbox;

  return pickDefined({ dataZoom, toolbox }, ['dataZoom', 'toolbox']);
};

/**
 * Splits a finalized single-grid BarCustomStack ECharts option (already processed by
 * applyCustomSettings: Others, factLimits, dynamicYAxisMax, xAxisAutoScale, legends)
 * into per-market grids with configurable inter-group gap percentage.
 */
export const applyCompactMarketGroupsPostProcess = (
  finalOptions: EChartsCoreOption,
  opts: CompactMarketGroupsPostProcessOptions,
): EChartsCoreOption => {
  const extracted = extractUniformMarketAxes(finalOptions);
  if (!extracted) return finalOptions;

  const {
    baseXAxisPrimary,
    baseXAxisSecondary,
    markets,
    productsPerMarket,
    productLabels,
  } = extracted;

  const allSeries: SeriesLike[] = Array.isArray(finalOptions.series)
    ? (finalOptions.series as SeriesLike[])
    : [];
  const barSeries = allSeries.filter(s => s?.type === 'bar');
  if (!barSeries.length) return finalOptions;

  const markOverlaySeries = allSeries.filter(
    s => s && s.type !== 'bar' && (s.markLine || s.markArea),
  );
  const baseYAxis: Record<string, any> = firstOf(finalOptions.yAxis) || {};
  const baseGrid: Record<string, any> = firstOf(finalOptions.grid) || {};

  // Echart.tsx subtracts side/horizontal CustomLegend dimensions from the canvas
  // eslint-disable-next-line no-underscore-dangle
  const customLegend = (finalOptions as any).__customLegend;
  const isSideLegend =
    opts.legendOrientation === 'left' || opts.legendOrientation === 'right';
  const isVerticalLegend =
    opts.legendOrientation === 'top' || opts.legendOrientation === 'bottom';
  const effectiveCanvasWidth = Math.max(
    100,
    opts.chartWidth -
      (customLegend && isSideLegend
        ? safeNumber(customLegend.maxWidth, 0, 0)
        : 0),
  );
  const effectiveCanvasHeight = Math.max(
    100,
    opts.chartHeight -
      (customLegend && isVerticalLegend
        ? safeNumber(customLegend.maxHeight, 0, 0)
        : 0),
  );

  const visibleBarSeries = opts.legendState
    ? barSeries.filter(s => !s.name || opts.legendState?.[s.name] !== false)
    : barSeries;
  const boundsSeries = visibleBarSeries.length ? visibleBarSeries : barSeries;
  const aggregatesForBounds = computeStackAggregates(boundsSeries);
  const minAndMaxY = computeSharedYBounds(
    boundsSeries,
    aggregatesForBounds,
    baseYAxis,
    opts.showPercent,
  );

  const showYAxisEffective = baseYAxis.show ?? opts.showYaxis;
  const yAxisFormatter = baseYAxis.axisLabel?.formatter ?? opts.yAxisFormatter;
  const yAxisReservePx = showYAxisEffective
    ? estimateYAxisReservePx({
        min: minAndMaxY.min ?? 0,
        max: minAndMaxY.max ?? 10,
        formatter: yAxisFormatter,
        fontSize: safeNumber(baseYAxis.axisLabel?.fontSize, 12, 6, 72),
        axisLabelMargin: safeNumber(baseYAxis.axisLabel?.margin, 8, 0, 80),
        hasTitle:
          Boolean(baseYAxis.name ?? opts.yAxisTitle) &&
          baseYAxis.nameLocation === 'middle',
      })
    : 0;

  const finalPrimaryRotation = safeNumber(
    baseXAxisPrimary?.axisLabel?.rotate ?? opts.xAxisLabelRotation,
    0,
    -90,
    90,
  );
  const finalSecondaryRotation = safeNumber(
    baseXAxisSecondary?.axisLabel?.rotate,
    0,
    -90,
    90,
  );
  const finalXFontSize = safeNumber(
    baseXAxisPrimary?.axisLabel?.fontSize ?? opts.xAxisLabelFontSize,
    12,
    6,
    72,
  );
  const finalXMargin = safeNumber(
    baseXAxisPrimary?.axisLabel?.margin ?? opts.xAxisMargin,
    8,
    0,
    80,
  );
  const primaryShow = baseXAxisPrimary?.show ?? opts.showXaxis;
  const secondaryShow = baseXAxisSecondary?.show ?? opts.showXaxis;

  const rawDataZoom = Array.isArray(finalOptions.dataZoom)
    ? finalOptions.dataZoom
    : [];
  const hasBottomSliderZoom = rawDataZoom.some(
    dz => isHorizontalDataZoom(dz) && isSliderDataZoom(dz),
  );

  // When a side CustomLegend lives outside the ECharts canvas, avoid double-reserving its width
  const gridLayout = buildMarketGridLayout(
    markets.map(m => String(m)),
    {
      groupGapPct: opts.groupGapPct,
      chartPadding: {
        left:
          customLegend?.orientation === 'left' ? 0 : finiteNum(baseGrid.left),
        right:
          customLegend?.orientation === 'right'
            ? 16
            : finiteNum(baseGrid.right),
        top: finiteNum(baseGrid.top),
        bottom: finiteNum(baseGrid.bottom),
      },
      chartWidth: effectiveCanvasWidth,
      chartHeight: effectiveCanvasHeight,
      yAxisReservePx,
      xAxisLabelRotation: finalPrimaryRotation,
      marketLabelRotation: finalSecondaryRotation,
      xAxisLabelFontSize: finalXFontSize,
      xAxisMargin: finalXMargin,
      productLabels: formatMeasuredLabels(
        productLabels,
        baseXAxisPrimary,
        primaryShow,
        opts.formatXValue,
      ),
      marketLabels: formatMeasuredLabels(
        markets,
        baseXAxisSecondary,
        secondaryShow,
        opts.formatXValue,
      ),
      productMaxWidthPx: getTruncateWidth(baseXAxisPrimary),
      marketMaxWidthPx: getTruncateWidth(baseXAxisSecondary),
      hasBottomSliderZoom,
    },
  );

  const allGrids = [...gridLayout.grids, gridLayout.backgroundGrid];
  const bgGridIndex = allGrids.length - 1;
  const { compactXAxis, compactYAxis } = compactMarketAxisBuilder({
    gridLayout,
    xAxisLabels: productLabels,
    baseXAxisPrimary,
    baseXAxisSecondary,
    showXaxis: opts.showXaxis,
    formatValue: opts.formatXValue,
    xAxisLabelRotation: finalPrimaryRotation,
    xAxisMargin: finalXMargin,
    bgGridIndex,
    minAndMaxY,
    baseYAxis,
    showYaxis: showYAxisEffective,
    showSplitLineY: baseYAxis?.splitLine?.show ?? true,
    minorTicks: opts.minorTicks,
    yAxisFormatter,
    yAxisTitle: opts.yAxisTitle,
  });

  const gridSuffixTag = `${opts.rightSideRemoveSeparator}grid:`;
  const markPointTemplate = barSeries.find(
    s => s.markPoint && typeof s.markPoint === 'object',
  )?.markPoint;

  const perMarketSeries: SeriesLike[] = markets.flatMap((market, gridIndex) => {
    const sliceStart = gridIndex * productsPerMarket;
    const sliceEnd = sliceStart + productsPerMarket;
    const marketLabelFormatter = createMarketLabelFormatter(
      aggregatesForBounds.absTotals.slice(sliceStart, sliceEnd),
      opts.percentageThreshold ?? 0,
      opts.resolvedStackedValueLabelsMode,
      opts.formatStackValue,
    );

    return barSeries.map((s, sIdx) => {
      const hasFormatter = typeof s.label?.formatter === 'function';
      const reboundFormatter = hasFormatter ? marketLabelFormatter : undefined;
      const reboundLabel = hasFormatter
        ? { ...s.label, formatter: marketLabelFormatter }
        : s.label;
      const slicedData = (s.data ?? [])
        .slice(sliceStart, sliceEnd)
        .map((datum, localIdx) =>
          sliceSeriesDatum(datum, localIdx, reboundFormatter),
        );

      return {
        ...s,
        id: `${s.id ?? s.name ?? `series_${sIdx}`}${
          opts.rightSideRemoveSeparator
        }${market}${gridSuffixTag}${gridIndex}`,
        stack: `${s.stack ?? 'one'}${
          opts.rightSideRemoveSeparator
        }${gridIndex}`,
        xAxisIndex: gridIndex * 2,
        yAxisIndex: gridIndex,
        data: slicedData,
        label: reboundLabel,
        markPoint: buildMarketMarkPoint(
          markPointTemplate,
          s,
          boundsSeries,
          sliceStart,
          productsPerMarket,
          aggregatesForBounds,
          opts.showPercent,
        ),
      };
    });
  });

  const bgXAxisIndex = compactXAxis.length - 1;
  const finalSeries = [
    ...perMarketSeries,
    ...markOverlaySeries.map(s => ({
      ...s,
      xAxisIndex: bgXAxisIndex,
      yAxisIndex: bgGridIndex,
    })),
  ];

  const existingLegend = (finalOptions.legend ?? {}) as Record<string, any>;
  const existingLegendData = Array.isArray(existingLegend.data)
    ? existingLegend.data
    : barSeries.map(s => s.name).filter(Boolean);

  const nextTooltip = finalOptions.tooltip
    ? {
        ...(finalOptions.tooltip as Record<string, any>),
        formatter: opts.buildTooltipFormatter({
          markets,
          products: productLabels,
          resolveGridIndex: param =>
            getCompactGridIndex(param, finalSeries, gridSuffixTag),
        }),
      }
    : finalOptions.tooltip;

  const productXAxisIndices = markets.map((_, i) => i * 2);

  return {
    ...finalOptions,
    grid: allGrids,
    xAxis: compactXAxis,
    yAxis: compactYAxis,
    series: finalSeries,
    legend: {
      ...existingLegend,
      data: Array.from(new Set(existingLegendData)),
    },
    tooltip: nextTooltip,
    ...rebindDataZoomAndToolbox(
      finalOptions,
      rawDataZoom,
      productXAxisIndices,
      gridLayout.backgroundGrid,
      effectiveCanvasHeight < 220,
    ),
  };
};
