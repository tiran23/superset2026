import {
  computeDynamicYAxisMax,
  computeDynamicYAxisMin,
  getScaleType,
  getXAxisScaleTypeOptions,
  LegendMode,
  resolveXAxisWrapLineCount,
} from '@superset-ui/core';
import { AXIS_ALIGN_SUPPORTED_VIZ_TYPES } from './constants';
import {
  AxisAlignGroup,
  AxisMetrics,
  SharedAxisSettings,
} from './types';

export const isAxisAlignSupportedViz = (vizType?: string): boolean =>
  Boolean(vizType && AXIS_ALIGN_SUPPORTED_VIZ_TYPES.has(vizType));

/** Stacked bars need per-category sums, not per-segment min/max. */
export const isAxisAlignStackedFormData = (formData?: any): boolean => {
  if (!formData) return false;
  const vizType = formData.viz_type || formData.vizType;
  if (vizType === 'bar-custom-stack') return true;
  return Boolean(formData.stack) || Boolean(formData.useGroup);
};

export const findAxisAlignGroup = (
  groups: AxisAlignGroup[],
  chartId: number,
): AxisAlignGroup | undefined =>
  groups.find(g => g.chartIds.some(id => Number(id) === Number(chartId)));

type ChartStatusSnapshot = { chartStatus?: string | null };

const DATA_SETTLED_STATUSES = new Set(['success', 'rendered', 'failed']);

export const isAxisAlignGroupDataLoading = (
  group: AxisAlignGroup | undefined,
  charts: Record<number, ChartStatusSnapshot> | undefined,
): boolean => {
  if (!group?.chartIds?.length || !charts) return false;
  return group.chartIds.some(
    id => charts[Number(id)]?.chartStatus === 'loading',
  );
};

export const isAxisAlignGroupDataSettled = (
  group: AxisAlignGroup | undefined,
  charts: Record<number, ChartStatusSnapshot> | undefined,
): boolean => {
  if (!group?.chartIds?.length || !charts) return false;
  return group.chartIds.every(id =>
    DATA_SETTLED_STATUSES.has(charts[Number(id)]?.chartStatus ?? ''),
  );
};

const toFiniteNumber = (value: unknown, fallback: number): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const getDatumValueArray = (datum: any): any[] | null => {
  if (Array.isArray(datum)) return datum;
  if (datum && Array.isArray(datum.value)) return datum.value;
  return null;
};

/**
 * Best-effort scan of query result rows for value-axis extent (fallback only).
 * Prefer extractValueExtentFromEchartsOptions — it sees Others / post-processing.
 */
export const extractValueExtent = (
  queriesData: any[] | null | undefined,
): { dataMin: number; dataMax: number; hasNegative: boolean } => {
  const values: number[] = [];

  (queriesData || []).forEach(query => {
    const data = query?.data;
    if (!Array.isArray(data) || !data.length) return;

    const colnames: string[] = query?.colnames || [];
    const coltypes: number[] = query?.coltypes || [];
    const numericKeys =
      colnames.length > 0
        ? colnames.filter((_, i) => {
            const t = coltypes[i];
            return t === 0 || t === undefined;
          })
        : Object.keys(data[0] || {}).filter(k => typeof data[0][k] === 'number');

    data.forEach((row: Record<string, unknown>) => {
      if (!row || typeof row !== 'object') return;
      if (numericKeys.length) {
        numericKeys.forEach(key => {
          const v = row[key];
          if (typeof v === 'number' && Number.isFinite(v)) values.push(v);
        });
      } else {
        Object.values(row).forEach(v => {
          if (typeof v === 'number' && Number.isFinite(v)) values.push(v);
        });
      }
    });
  });

  if (!values.length) {
    return { dataMin: 0, dataMax: 0, hasNegative: false };
  }

  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  return {
    dataMin,
    dataMax,
    hasNegative: dataMin < 0,
  };
};

/**
 * Extent from final echartOptions AFTER applyCustomSettings.
 * Uses plotted series values only (Others residuals, stacks, …).
 * Do NOT read axis.min/max — dynamic bounds / bad residuals can pollute extent
 * with absurd values and break per-chart symmetry.
 *
 * Stacked charts: extent is per-category sum of positives (max) and negatives
 * (min). Taking min/max of individual segments undercounts the visible bar and
 * axis-align then clips the top/bottom of the stack.
 */
export const extractValueExtentFromEchartsOptions = (
  echartOptions: any,
  isHorizontal = false,
  options?: { stacked?: boolean },
): { dataMin: number; dataMax: number; hasNegative: boolean } => {
  const valueIndex: 0 | 1 = isHorizontal ? 0 : 1;
  const allSeries = Array.isArray(echartOptions?.series)
    ? echartOptions.series
    : [];
  const series = allSeries.filter((s: any) =>
    isPrimaryValueAxisSeries(s, isHorizontal),
  );

  const stacked =
    options?.stacked ??
    series.some(
      (s: any) => s.stack != null && s.stack !== false && s.stack !== '',
    );

  if (stacked && series.length) {
    // Same stack-sum rules as dynamic Y bounds — raw segment min/max clips bars.
    const rawMin = computeDynamicYAxisMin(series, valueIndex, {
      stacked: true,
    });
    const rawMax = computeDynamicYAxisMax(series, valueIndex, {
      stacked: true,
      headroomRatio: 0,
    });
    const dataMin =
      typeof rawMin === 'number' && Number.isFinite(rawMin) ? rawMin : 0;
    const dataMax =
      typeof rawMax === 'number' && Number.isFinite(rawMax) ? rawMax : 0;
    return {
      dataMin,
      dataMax,
      hasNegative: dataMin < -1e-6,
    };
  }

  const values: number[] = [];

  const pushValue = (v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) values.push(v);
  };

  series.forEach((seriesItem: any) => {
    // Helpers / decorations are not value series
    if (seriesItem.type === 'custom' && !seriesItem.data?.length) return;

    seriesItem.data.forEach((datum: any) => {
      if (datum == null) return;
      const arr = getDatumValueArray(datum);
      if (arr) {
        pushValue(arr[valueIndex]);
        return;
      }
      if (typeof datum === 'number') {
        pushValue(datum);
      }
    });
  });

  if (!values.length) {
    return { dataMin: 0, dataMax: 0, hasNegative: false };
  }

  const dataMin = Math.min(...values);
  const dataMax = Math.max(...values);
  return {
    dataMin,
    dataMax,
    hasNegative: values.some(v => v < -1e-6),
  };
};

const resolveGridPixel = (
  raw: unknown,
  chartSize: number,
  fallback = 0,
): number => {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.endsWith('%')) {
      const pct = parseFloat(trimmed);
      return Number.isFinite(pct) ? (chartSize * pct) / 100 : fallback;
    }
    const num = parseFloat(trimmed);
    return Number.isFinite(num) ? num : fallback;
  }
  return fallback;
};

/** Read grid.top / grid.bottom from final options (max across multi-grid). */
export const extractGridMetricsFromEchartsOptions = (
  echartOptions: any,
  chartHeight = 0,
): { gridTop: number; gridBottom: number } => {
  const grids = Array.isArray(echartOptions?.grid)
    ? echartOptions.grid
    : echartOptions?.grid
      ? [echartOptions.grid]
      : [];

  if (!grids.length) {
    return { gridTop: 0, gridBottom: 0 };
  }

  return grids.reduce(
    (acc: { gridTop: number; gridBottom: number }, g: any) => ({
      gridTop: Math.max(acc.gridTop, resolveGridPixel(g?.top, chartHeight, 0)),
      gridBottom: Math.max(
        acc.gridBottom,
        resolveGridPixel(g?.bottom, chartHeight, 0),
      ),
    }),
    { gridTop: 0, gridBottom: 0 },
  );
};

export type LegendSpaceMetrics = Pick<
  AxisMetrics,
  | 'legendOutsideTop'
  | 'legendOutsideBottom'
  | 'legendOutsideLeft'
  | 'legendOutsideRight'
  | 'legendMaxHeightPct'
  | 'legendMaxWidthPct'
  | 'legendOrientation'
>;

const normalizeLegendMode = (raw: unknown): LegendMode => {
  if (raw === true || raw === LegendMode.Shown) return LegendMode.Shown;
  if (raw === LegendMode.Reserved) return LegendMode.Reserved;
  if (raw === false || raw === LegendMode.Hidden) return LegendMode.Hidden;
  // Legacy / unknown → treat as shown when legend object is present elsewhere
  return LegendMode.Hidden;
};

/**
 * Outside-canvas legend reserve from formData + optional __customLegend.
 * Top/bottom legends shrink canvas height in Echart.tsx → shift X baseline.
 */
export const extractLegendSpaceMetrics = (
  formData: any = {},
  echartOptions?: any,
  chartWidth = 0,
  chartHeight = 0,
): LegendSpaceMetrics => {
  const empty: LegendSpaceMetrics = {
    legendOutsideTop: 0,
    legendOutsideBottom: 0,
    legendOutsideLeft: 0,
    legendOutsideRight: 0,
    legendMaxHeightPct: toFiniteNumber(formData?.legendMaxHeight, 20),
    legendMaxWidthPct: toFiniteNumber(formData?.legendMaxWidth, 50),
    legendOrientation: formData?.legendOrientation,
  };

  const mode = normalizeLegendMode(
    formData?.showLegend ?? formData?.show_legend,
  );
  if (mode === LegendMode.Hidden) {
    return empty;
  }

  const orientation = (formData?.legendOrientation ||
    echartOptions?.__customLegend?.orientation ||
    'top') as 'top' | 'bottom' | 'left' | 'right';

  const custom = echartOptions?.__customLegend;
  const heightPct = toFiniteNumber(formData?.legendMaxHeight, 20);
  const widthPct = toFiniteNumber(formData?.legendMaxWidth, 50);

  const outsideHeight =
    typeof custom?.maxHeight === 'number' && Number.isFinite(custom.maxHeight)
      ? custom.maxHeight
      : chartHeight > 0
        ? (chartHeight * heightPct) / 100
        : 0;
  const outsideWidth =
    typeof custom?.maxWidth === 'number' && Number.isFinite(custom.maxWidth)
      ? custom.maxWidth
      : chartWidth > 0
        ? (chartWidth * widthPct) / 100
        : 0;

  return {
    legendOutsideTop: orientation === 'top' ? outsideHeight : 0,
    legendOutsideBottom: orientation === 'bottom' ? outsideHeight : 0,
    legendOutsideLeft: orientation === 'left' ? outsideWidth : 0,
    legendOutsideRight: orientation === 'right' ? outsideWidth : 0,
    legendMaxHeightPct: heightPct,
    legendMaxWidthPct: widthPct,
    legendOrientation: orientation,
  };
};

/**
 * Estimate label reserve when first-pass grid.bottom is still small (rotate 0)
 * but shared rotate will be steeper on the second pass.
 */
export const estimateXLabelGridBottom = (
  rotate: number,
  fontSize: number,
  maxNameLength: number,
  xAxisMargin: number,
  chartWidth: number,
  lineCount = 1,
): number => {
  const lines = Math.max(1, lineCount);
  const lineHeight = fontSize * 1.25;
  const widthPercentage = chartWidth / 100 || 10;
  const labelBudget = Math.max(maxNameLength, 4) * widthPercentage;
  const rad = (Math.abs(rotate) * Math.PI) / 180;
  // Unrotated wrap: height is lineCount * lineHeight.
  // Steep rotation: vertical size is the projected label width (one line).
  const projected =
    Math.abs(rotate) < 15
      ? lineHeight * lines
      : Math.abs(Math.sin(rad)) * labelBudget +
        Math.abs(Math.cos(rad)) * lineHeight;
  return Math.ceil(projected + xAxisMargin + 8);
};

/**
 * Read effective X label style from final options (after auto-scale in applyCustomSettings).
 */
export const extractXAxisLabelMetricsFromEchartsOptions = (
  echartOptions: any,
  formData: any = {},
): Pick<AxisMetrics, 'rotate' | 'fontSize' | 'xAxisMargin'> => {
  const raw = echartOptions?.xAxis;
  const axis = Array.isArray(raw) ? raw[0] : raw;
  const label = axis?.axisLabel || {};

  return {
    rotate: toFiniteNumber(label.rotate ?? formData?.xAxisLabelRotation, 0),
    fontSize: toFiniteNumber(label.fontSize ?? formData?.xAxisLabelFontSize, 12),
    xAxisMargin: toFiniteNumber(label.margin ?? formData?.xAxisMargin, 0),
  };
};

const estimateCategoryCount = (
  formData: any,
  queriesData: any[] | null | undefined,
): number => {
  const first = queriesData?.[0]?.data;
  if (!Array.isArray(first)) return 0;
  const xKey =
    formData?.x_axis ||
    formData?.xAxis ||
    formData?.groupby?.[0] ||
    undefined;
  if (typeof xKey === 'string') {
    return new Set(first.map((row: any) => row?.[xKey]).filter(v => v != null))
      .size;
  }
  return first.length;
};

/** Matches chartHeader SHOW_IN_SUBHEADER — content that still paints when rowLimit is 0. */
const SHOW_IN_SUBHEADER = 'showInSubheader';

/**
 * How many subheader text rows Chart.jsx can still render even if
 * formData.subheaderRowLimit is 0 (metrics / period lines).
 */
export const estimateSubheaderContentRows = (formData: any): number => {
  const hasMetricsRow = formData?.showHeaderMetrics === SHOW_IN_SUBHEADER;
  const hasPeriodRow =
    formData?.showHeaderPeriod === SHOW_IN_SUBHEADER ||
    formData?.showHeaderComparisonPeriod === SHOW_IN_SUBHEADER;
  return (hasMetricsRow ? 1 : 0) + (hasPeriodRow ? 1 : 0);
};

const skippedMetrics = (reason: string): AxisMetrics => ({
  rotate: 0,
  fontSize: 12,
  xAxisMargin: 0,
  maxNameLength: 0,
  useTruncate: false,
  xLabelLineCount: 1,
  headerRowLimit: 0,
  subheaderRowLimit: 0,
  gridTop: 0,
  gridBottom: 0,
  legendOutsideTop: 0,
  legendOutsideBottom: 0,
  legendOutsideLeft: 0,
  legendOutsideRight: 0,
  legendMaxHeightPct: 20,
  legendMaxWidthPct: 50,
  dataMin: 0,
  dataMax: 0,
  hasNegative: false,
  skipped: true,
  skipReason: reason,
});

export type ExtractAxisMetricsArgs = {
  formData: any;
  chartWidth: number;
  chartHeight?: number;
  queriesData?: any[] | null;
  /** Final options after transformProps + applyCustomSettings */
  echartOptions?: any;
};

/**
 * Derive local axis metrics.
 * When echartOptions is provided, label style + value extent come from the
 * post-applyCustomSettings result (Others, stacks, …).
 */
export const extractAxisMetrics = ({
  formData,
  chartWidth,
  chartHeight = 0,
  queriesData,
  echartOptions,
}: ExtractAxisMetricsArgs): AxisMetrics => {
  const vizType = formData?.viz_type || formData?.vizType;
  if (!isAxisAlignSupportedViz(vizType)) {
    return skippedMetrics('unsupported_viz');
  }

  if (formData?.orientation === 'horizontal') {
    return skippedMetrics('horizontal');
  }

  const headerRowLimit = Math.max(
    0,
    toFiniteNumber(formData?.headerRowLimit, 1),
  );
  // formData.subheaderRowLimit can be 0 while markets/period still render
  // (showInSubheader). Reserve at least as many rows as that content needs.
  const subheaderRowLimit = Math.max(
    0,
    toFiniteNumber(formData?.subheaderRowLimit, 0),
    estimateSubheaderContentRows(formData),
  );
  const maxNameLength = toFiniteNumber(formData?.maxXaxisNameLength, 10);
  const useTruncate = Boolean(formData?.useXaxisNameTruncate);
  const xLabelLineCount = resolveXAxisWrapLineCount(formData);

  let rotate: number;
  let fontSize: number;
  let xAxisMargin: number;
  let extent: { dataMin: number; dataMax: number; hasNegative: boolean };
  let gridTop = 0;
  let gridBottom = 0;

  if (echartOptions) {
    const labelMetrics = extractXAxisLabelMetricsFromEchartsOptions(
      echartOptions,
      formData,
    );
    rotate = labelMetrics.rotate;
    fontSize = labelMetrics.fontSize;
    xAxisMargin = labelMetrics.xAxisMargin;
    extent = extractValueExtentFromEchartsOptions(echartOptions, false, {
      stacked: isAxisAlignStackedFormData(formData),
    });
    const grid = extractGridMetricsFromEchartsOptions(
      echartOptions,
      chartHeight,
    );
    gridTop = grid.gridTop;
    gridBottom = Math.max(
      grid.gridBottom,
      estimateXLabelGridBottom(
        rotate,
        fontSize,
        maxNameLength,
        xAxisMargin,
        chartWidth,
        xLabelLineCount,
      ),
    );
  } else {
    // Fallback before first transform (should rarely be used for reporting)
    const widthPercentage = chartWidth / 100 || 10;
    const dataLength = estimateCategoryCount(formData, queriesData);
    const scaleType = getScaleType(chartWidth, dataLength || 1);
    const autoScaleOptions = formData?.xAxisAutoScale
      ? getXAxisScaleTypeOptions(formData.maxXaxisNameLength, widthPercentage)[
          scaleType
        ]
      : undefined;

    rotate = toFiniteNumber(
      autoScaleOptions?.rotate ?? formData?.xAxisLabelRotation,
      0,
    );
    fontSize = toFiniteNumber(
      autoScaleOptions?.fontSize ?? formData?.xAxisLabelFontSize,
      12,
    );
    xAxisMargin = toFiniteNumber(formData?.xAxisMargin, 0);
    extent = extractValueExtent(queriesData);
    gridBottom = estimateXLabelGridBottom(
      rotate,
      fontSize,
      maxNameLength,
      xAxisMargin,
      chartWidth,
      xLabelLineCount,
    );
  }

  const legendSpace = extractLegendSpaceMetrics(
    formData,
    echartOptions,
    chartWidth,
    chartHeight,
  );

  return {
    rotate,
    fontSize,
    xAxisMargin,
    maxNameLength,
    useTruncate,
    xLabelLineCount,
    headerRowLimit,
    subheaderRowLimit,
    gridTop,
    gridBottom,
    ...legendSpace,
    ...extent,
  };
};

/**
 * Primary value axis only. Mixed timeseries draws a second Y
 * (`yAxisIndex` 1); those series must not move the shared primary scale.
 */
const isPrimaryValueAxisSeries = (
  series: any,
  isHorizontal: boolean,
): boolean => {
  if (!series || series.type === 'pie' || !Array.isArray(series.data)) {
    return false;
  }
  if (isHorizontal) return (series.xAxisIndex ?? 0) === 0;
  return (series.yAxisIndex ?? 0) === 0;
};

/** Absolute primary Y bounds: smallest series min, largest series max. */
export const computeSharedYAxisBounds = (
  metricsList: AxisMetrics[],
): [number, number] | undefined => {
  const active = metricsList.filter(m => !m.skipped);
  const mins = active
    .map(m => m.dataMin)
    .filter(value => Number.isFinite(value));
  const maxs = active
    .map(m => m.dataMax)
    .filter(value => Number.isFinite(value));
  if (!mins.length || !maxs.length) return undefined;

  const yMin = Math.min(...mins);
  const yMax = Math.max(...maxs);
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMin > yMax) {
    return undefined;
  }
  return [roundAxisBound(yMin, 'min'), roundAxisBound(yMax, 'max')];
};

/** Worst-case merge across charts in a group */
export const computeSharedAxisSettings = (
  metricsList: AxisMetrics[],
  options?: { syncYAxis?: boolean },
): SharedAxisSettings | undefined => {
  const active = metricsList.filter(m => !m.skipped);
  if (!active.length) return undefined;

  const rotate = Math.max(...active.map(m => m.rotate));
  const fontSize = Math.min(...active.map(m => m.fontSize));
  const xAxisMargin = Math.max(...active.map(m => m.xAxisMargin));
  const maxNameLength = Math.max(...active.map(m => m.maxNameLength));
  const xLabelLineCount = Math.max(
    1,
    ...active.map(m => m.xLabelLineCount || 1),
  );

  // Bottom reserve must cover the steepest labels, not only first-pass grids
  const estimatedBottoms = active.map(m =>
    Math.max(
      m.gridBottom,
      estimateXLabelGridBottom(
        rotate,
        fontSize,
        maxNameLength,
        xAxisMargin,
        400, // conservative mid-size width for projection
        xLabelLineCount,
      ),
    ),
  );

  const legendOutsideTop = Math.max(...active.map(m => m.legendOutsideTop));
  const legendOutsideBottom = Math.max(
    ...active.map(m => m.legendOutsideBottom),
  );
  // Left/right legends only change width — X-axis alignment ignores them.
  const forceLegendSpace = legendOutsideTop > 0 || legendOutsideBottom > 0;
  const verticalLegendCharts = active.filter(
    m => m.legendOutsideTop > 0 || m.legendOutsideBottom > 0,
  );

  let legendOrientation: 'top' | 'bottom' | undefined;
  if (forceLegendSpace) {
    legendOrientation = legendOutsideBottom > 0 ? 'bottom' : 'top';
  }

  const syncedBounds = options?.syncYAxis
    ? computeSharedYAxisBounds(active)
    : undefined;

  return {
    rotate,
    fontSize,
    xAxisMargin,
    maxNameLength,
    useTruncate: active.some(m => m.useTruncate),
    headerRowLimit: Math.max(...active.map(m => m.headerRowLimit)),
    subheaderRowLimit: Math.max(...active.map(m => m.subheaderRowLimit)),
    gridTop: Math.max(...active.map(m => m.gridTop)),
    gridBottom: Math.max(...estimatedBottoms),
    legendOutsideTop,
    legendOutsideBottom,
    legendOutsideLeft: 0,
    legendOutsideRight: 0,
    legendMaxHeightPct: verticalLegendCharts.length
      ? Math.max(...verticalLegendCharts.map(m => m.legendMaxHeightPct))
      : 0,
    legendMaxWidthPct: 0,
    legendOrientation,
    forceLegendSpace,
    valueMinRatio: Math.max(
      0,
      ...active.map(m => computeValueMinRatio(m.dataMin, m.dataMax)),
    ),
    syncYAxis: Boolean(syncedBounds),
    yAxisMin: syncedBounds?.[0],
    yAxisMax: syncedBounds?.[1],
  };
};

/**
 * How far the value-axis min sits from 0, as a fraction of this chart's max.
 * Example: min 50 / max 100 → 0.5.
 */
export const computeValueMinRatio = (
  dataMin: number,
  dataMax: number,
): number => {
  if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax) || dataMax <= 0) {
    return 0;
  }
  // Only real negatives pull the shared zero-line below 0.
  // |positiveMin|/max used to fabricate a negative axis for all-positive charts.
  if (dataMin >= 0) return 0;
  const absMin = Math.abs(dataMin);
  if (absMin <= Math.max(1e-6, dataMax * 1e-6)) return 0;
  return absMin / dataMax;
};

const AXIS_BOUND_DECIMALS = 3;

/** Floor min / ceil max to N decimals so ticks stay short without clipping data. */
export const roundAxisBound = (
  value: number,
  direction: 'min' | 'max',
  decimals = AXIS_BOUND_DECIMALS,
): number => {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** decimals;
  if (direction === 'max') {
    return Math.ceil((value - Number.EPSILON) * factor) / factor;
  }
  return Math.floor((value + Number.EPSILON) * factor) / factor;
};

/**
 * Per-chart value bounds for zero-line alignment.
 * Only when the group has a real negative (`valueMinRatio > 0`): keep local
 * max, set min to `-max * sharedRatio` (never above real dataMin).
 * All-positive groups leave Y auto-scale alone — no forced min/max.
 * Final bounds are rounded to 3 decimal places for readable axis ticks.
 */
export const computeAlignedValueBounds = (
  metrics: AxisMetrics,
  valueMinRatio: number,
): [number, number] | undefined => {
  const { dataMin, dataMax } = metrics;
  if (!Number.isFinite(dataMax) || dataMax <= 0) {
    return undefined;
  }
  const ratio = Number.isFinite(valueMinRatio) ? Math.max(0, valueMinRatio) : 0;
  // No negatives in the group → nothing to align on the value axis.
  if (ratio <= 0) {
    return undefined;
  }
  const alignedMin = Math.min(dataMin, -dataMax * ratio);
  return [
    roundAxisBound(alignedMin, 'min'),
    roundAxisBound(dataMax, 'max'),
  ];
};

/**
 * Bounds written onto the primary Y axis.
 * Sync mode uses one absolute range for the whole group.
 * Otherwise the relative zero-line alignment stays in place.
 */
const resolveSharedValueBounds = (
  shared: SharedAxisSettings,
  metrics: AxisMetrics,
): [number, number] | undefined => {
  if (
    shared.syncYAxis &&
    Number.isFinite(shared.yAxisMin) &&
    Number.isFinite(shared.yAxisMax)
  ) {
    return [shared.yAxisMin as number, shared.yAxisMax as number];
  }
  return computeAlignedValueBounds(metrics, shared.valueMinRatio);
};

/**
 * Apply shared group settings onto chart formData for the second render pass.
 */
export const applyAxisAlignOverrides = (
  formData: any,
  shared: SharedAxisSettings,
  metrics?: AxisMetrics,
): any => {
  const next = { ...formData };

  next.xAxisAutoScale = false;
  next.xAxisLabelRotation = shared.rotate;
  next.xAxisLabelFontSize = shared.fontSize;
  next.xAxisMargin = shared.xAxisMargin;
  next.maxXaxisNameLength = shared.maxNameLength;
  next.useXaxisNameTruncate = shared.useTruncate;
  next.headerRowLimit = shared.headerRowLimit;
  next.subheaderRowLimit = shared.subheaderRowLimit;

  if (shared.forceLegendSpace) {
    const mode = normalizeLegendMode(next.showLegend ?? next.show_legend);
    const ownOrient = next.legendOrientation as
      | 'top'
      | 'bottom'
      | 'left'
      | 'right'
      | undefined;
    // Only top/bottom legends move the X baseline. Left/right stay local.
    const sharedVertical =
      shared.legendOrientation === 'bottom' ? 'bottom' : 'top';

    if (mode === LegendMode.Hidden) {
      next.showLegend = LegendMode.Reserved;
      next.show_legend = LegendMode.Reserved;
      next.legendOrientation = sharedVertical;
    }

    const isVerticalLegend =
      (next.legendOrientation || ownOrient || sharedVertical) === 'top' ||
      (next.legendOrientation || ownOrient || sharedVertical) === 'bottom';

    if (isVerticalLegend) {
      next.legendMaxHeight = Math.max(
        toFiniteNumber(next.legendMaxHeight, 0),
        shared.legendMaxHeightPct,
      );
    }
  }

  if (metrics && !metrics.skipped) {
    const bounds = resolveSharedValueBounds(shared, metrics);
    if (bounds) {
      next.truncateYAxis = true;
      next.dynamicYAxisMin = false;
      next.dynamicYAxisMax = false;
      // Primary axis only. Secondary Y (yAxisBoundsSecondary) stays local.
      next.yAxisBounds = bounds;
      next.y_axis_bounds = bounds;
    }
  }

  next.__axisAlignKey = [
    shared.rotate,
    shared.fontSize,
    shared.xAxisMargin,
    shared.maxNameLength,
    shared.headerRowLimit,
    shared.subheaderRowLimit,
    shared.gridTop,
    shared.gridBottom,
    shared.forceLegendSpace ? 'leg' : 'noleg',
    shared.legendOrientation,
    shared.legendMaxHeightPct,
    shared.legendMaxWidthPct,
    shared.syncYAxis ? 'syncY' : 'ratio',
    shared.yAxisMin,
    shared.yAxisMax,
    shared.valueMinRatio,
    metrics?.dataMin,
    metrics?.dataMax,
  ].join(':');

  return next;
};

const Y_LABEL_CHAR_WIDTH_RATIO = 0.65;
const Y_LABEL_MIN_CHARS = 4;
const Y_LABEL_EXTRA_PX = 6;

const stripHtml = (value: string): string => value.replace(/<[^>]*>/g, '');

const sampleAxisLabelText = (axis: any, value: number): string => {
  const formatter = axis?.axisLabel?.formatter;
  if (typeof formatter === 'function') {
    try {
      const formatted = formatter(value, 0);
      if (typeof formatted === 'string') return stripHtml(formatted);
      if (typeof formatted === 'number' && Number.isFinite(formatted)) {
        return String(formatted);
      }
    } catch {
      // formatter can throw on unexpected tick values
    }
  }
  if (typeof formatter === 'string' && formatter.includes('{value}')) {
    return formatter.replace('{value}', String(value));
  }
  return String(value);
};

const yAxisSide = (axis: any, index: number): 'left' | 'right' => {
  if (axis?.position === 'right') return 'right';
  if (axis?.position === 'left') return 'left';
  return index === 0 ? 'left' : 'right';
};

/**
 * Pixel gutter one value-axis needs outside the plot once containLabel is off.
 * Local to this chart — never shared across the axis-align group.
 */
export const estimateYAxisSideGutter = (
  axis: any,
  fallbackExtent?: { dataMin: number; dataMax: number },
): number => {
  if (!axis || axis.show === false || axis.axisLabel?.show === false) {
    return 0;
  }

  const fontSize = toFiniteNumber(axis.axisLabel?.fontSize, 12);
  const margin = toFiniteNumber(axis.axisLabel?.margin, 8);
  const min = toFiniteNumber(
    axis.min,
    toFiniteNumber(fallbackExtent?.dataMin, NaN),
  );
  const max = toFiniteNumber(
    axis.max,
    toFiniteNumber(fallbackExtent?.dataMax, NaN),
  );

  const samples: number[] = [];
  if (Number.isFinite(min)) samples.push(min);
  if (Number.isFinite(max)) samples.push(max);
  if (Number.isFinite(min) && Number.isFinite(max) && min !== max) {
    samples.push(0, min + (max - min) * 0.25, min + (max - min) * 0.75);
  }

  let maxChars = Y_LABEL_MIN_CHARS;
  samples.forEach(value => {
    const text = sampleAxisLabelText(axis, value).trim();
    if (text) maxChars = Math.max(maxChars, text.length);
  });

  let gutter =
    Math.ceil(maxChars * fontSize * Y_LABEL_CHAR_WIDTH_RATIO) +
    margin +
    Y_LABEL_EXTRA_PX;

  if (axis.name && axis.nameLocation === 'middle') {
    const nameGap = toFiniteNumber(axis.nameGap, 15);
    const nameFont = toFiniteNumber(axis.nameTextStyle?.fontSize, fontSize);
    gutter = Math.max(gutter, nameGap + nameFont);
  }

  return gutter;
};

export const estimateYAxisHorizontalGutters = (
  echartOptions: any,
): { left: number; right: number } => {
  const raw = echartOptions?.yAxis;
  const axes = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const extent = extractValueExtentFromEchartsOptions(echartOptions, false);
  return axes.reduce(
    (acc: { left: number; right: number }, axis: any, index: number) => {
      const gutter = estimateYAxisSideGutter(axis, extent);
      const side = yAxisSide(axis, index);
      return { ...acc, [side]: Math.max(acc[side], gutter) };
    },
    { left: 0, right: 0 },
  );
};

/**
 * Force identical vertical plot chrome after applyCustomSettings.
 * containLabel must be off, otherwise ECharts re-pads per chart.
 * Left/right stay local: we only raise them enough so this chart's Y labels
 * still fit after containLabel is disabled (they used to live in that auto-pad).
 */
export const applySharedGridToEchartsOptions = (
  echartOptions: any,
  shared: SharedAxisSettings,
  chartSize?: { chartWidth?: number; chartHeight?: number },
): any => {
  if (!echartOptions) return echartOptions;

  const chartWidth = chartSize?.chartWidth ?? 0;
  const chartHeight = chartSize?.chartHeight ?? 0;
  const gutters = estimateYAxisHorizontalGutters(echartOptions);
  const maxSideGutter =
    chartWidth > 0 ? Math.max(48, chartWidth * 0.35) : 160;

  const patchGrid = (g: any) => {
    const left = Math.max(
      resolveGridPixel(g?.left, chartWidth, 0),
      Math.min(gutters.left, maxSideGutter),
    );
    const right = Math.max(
      resolveGridPixel(g?.right, chartWidth, 0),
      Math.min(gutters.right, maxSideGutter),
    );

    if (!g || typeof g !== 'object') {
      return {
        containLabel: false,
        top: shared.gridTop,
        bottom: shared.gridBottom,
        left,
        right,
      };
    }
    return {
      ...g,
      containLabel: false,
      top: Math.max(resolveGridPixel(g.top, chartHeight, 0), shared.gridTop),
      bottom: Math.max(
        resolveGridPixel(g.bottom, chartHeight, 0),
        shared.gridBottom,
      ),
      left,
      right,
    };
  };

  return {
    ...echartOptions,
    grid: Array.isArray(echartOptions.grid)
      ? echartOptions.grid.map(patchGrid)
      : patchGrid(echartOptions.grid),
  };
};

export const createAxisAlignGroupId = (): string =>
  `axis-align-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
