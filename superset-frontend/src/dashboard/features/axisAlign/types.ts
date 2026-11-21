export type AxisAlignGroup = {
  id: string;
  name?: string;
  /** Chart / slice ids in the alignment group */
  chartIds: number[];
  /** Optional uuids for cross-env dashboard copy stability */
  chartUuids?: string[];
  /**
   * When true, every chart in the group shares one absolute primary Y scale:
   * min of series mins, max of series maxes. Secondary Y is left alone.
   * Off keeps the relative zero-line alignment.
   */
  syncYAxis?: boolean;
};

export type AxisMetrics = {
  /** Effective X label rotation after auto-scale (degrees) */
  rotate: number;
  /** Effective X label font size */
  fontSize: number;
  /** X axis label margin (px) */
  xAxisMargin: number;
  /** Truncate width budget (maxXaxisNameLength control) */
  maxNameLength: number;
  useTruncate: boolean;
  /** Wrapped X-axis label lines (1 unless auto-formatter wrap is on) */
  xLabelLineCount: number;
  /** Rows reserved for SliceHeader (0 = hidden) */
  headerRowLimit: number;
  /** Rows reserved for ChartSubheader */
  subheaderRowLimit: number;
  /** Final echarts grid.bottom (px) — drives X baseline inside the canvas */
  gridBottom: number;
  /** Final echarts grid.top (px) */
  gridTop: number;
  /**
   * Outside-canvas legend reserve (CustomLegend in Echart.tsx shrinks canvas).
   * Top/bottom affect X baseline; left/right affect width.
   */
  legendOutsideTop: number;
  legendOutsideBottom: number;
  legendOutsideLeft: number;
  legendOutsideRight: number;
  /** Percent control used by charts that already show/reserve a legend */
  legendMaxHeightPct: number;
  legendMaxWidthPct: number;
  legendOrientation?: 'top' | 'bottom' | 'left' | 'right';
  /** Value-axis data extent (usually Y for vertical charts) */
  dataMin: number;
  dataMax: number;
  hasNegative: boolean;
  /** Skip horizontal charts in v1 */
  skipped?: boolean;
  skipReason?: string;
};

export type SharedAxisSettings = {
  rotate: number;
  fontSize: number;
  xAxisMargin: number;
  maxNameLength: number;
  useTruncate: boolean;
  headerRowLimit: number;
  subheaderRowLimit: number;
  gridBottom: number;
  gridTop: number;
  legendOutsideTop: number;
  legendOutsideBottom: number;
  legendOutsideLeft: number;
  legendOutsideRight: number;
  legendMaxHeightPct: number;
  legendMaxWidthPct: number;
  /** Top/bottom only — forced onto charts that currently hide the legend */
  legendOrientation?: 'top' | 'bottom' | 'left' | 'right';
  /** If any chart shows a top/bottom legend, others reserve that vertical slot */
  forceLegendSpace: boolean;
  /**
   * Worst-case |dataMin| / dataMax across the group.
   * Each chart keeps its own max and sets min to `-max * valueMinRatio`
   * so the zero line sits at the same relative height.
   * Ignored for bounds when `syncYAxis` is set.
   */
  valueMinRatio: number;
  /**
   * Absolute primary Y bounds from series extents.
   * Present only when the group has `syncYAxis` enabled.
   */
  syncYAxis?: boolean;
  yAxisMin?: number;
  yAxisMax?: number;
};

export type AxisAlignRuntimeStatus = 'idle' | 'collecting' | 'ready' | 'fallback';

export type AxisAlignGroupRuntime = {
  generation: number;
  status: AxisAlignRuntimeStatus;
  metricsByChartId: Record<number, AxisMetrics>;
  shared?: SharedAxisSettings;
  failedChartIds: number[];
  skippedChartIds: number[];
  collectingStartedAt?: number;
};

export type AxisAlignState = {
  axisAlignGroups: AxisAlignGroup[];
  axisAlignRuntime: Record<string, AxisAlignGroupRuntime>;
};
