import { ValueFormatter } from '@superset-ui/core';

// тип ключей для скрытия конкретных уровней оси x или их всех
export type HideXAxisLabelLayers = 'none' | 'all' | 'first' | 'second';

export type AxisValueFormatter =
  | ValueFormatter
  | ((value: number | string) => string);

export interface ChartPaddingLike {
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
}

export interface StackAggregates {
  positive: number[];
  negative: number[];
  totals: number[];
  absTotals: number[];
  topSeriesIndex: number[];
}
export interface MarketGridLayoutOptions {
  groupGapPct?: number | string;
  chartPadding?: ChartPaddingLike;
  chartWidth: number;
  chartHeight?: number;
  yAxisReservePx?: number;
  xAxisLabelRotation?: number;
  xAxisLabelFontSize?: number | string;
  marketLabelRotation?: number;
  productLabels?: string[];
  marketLabels?: string[];
  productMaxWidthPx?: number;
  marketMaxWidthPx?: number;
  xAxisMargin?: number | string;
  hasBottomSliderZoom?: boolean;
}

export interface MarketGridEntry {
  market: string;
  gridIndex: number;
  grid: Record<string, any>;
}

export interface MarketGridLayoutResult {
  entries: MarketGridEntry[];
  grids: Record<string, any>[];
  backgroundGrid: Record<string, any>;
  marketRowOffsetPx: number;
}

export interface SeriesLike {
  id?: any;
  name?: any;
  type?: string;
  data?: any[];
  yAxisIndex?: number;
  xAxisIndex?: number;
  stack?: string;
  label?: Record<string, any>;
  markPoint?: Record<string, any>;
  [key: string]: any;
}

export interface ICompactMarketGroupsAxisBuilder {
  gridLayout: MarketGridLayoutResult;
  xAxisLabels: any[];
  baseXAxisPrimary?: Record<string, any>;
  baseXAxisSecondary?: Record<string, any>;
  showXaxis: boolean;
  formatValue: (value: any) => any;
  xAxisLabelRotation: number;
  xAxisMargin: number;
  bgGridIndex: number;
  minAndMaxY: {
    min?: number;
    max?: number;
  };
  baseYAxis: Record<string, any>;
  showYaxis: boolean;
  showSplitLineY: boolean;
  minorTicks: boolean;
  yAxisFormatter: AxisValueFormatter;
  yAxisTitle: string;
}

export interface CompactMarketGroupsPostProcessOptions {
  chartWidth: number;
  chartHeight: number;
  groupGapPct?: number | string;
  xAxisLabelRotation?: number;
  xAxisLabelFontSize?: number | string;
  xAxisMargin?: number | string;
  showXaxis: boolean;
  showYaxis: boolean;
  minorTicks: boolean;
  yAxisTitle: string;
  yAxisFormatter: AxisValueFormatter;
  formatXValue: (value: any) => any;
  showPercent: boolean;
  legendState?: Record<string, boolean>;
  legendOrientation?: string;
  rightSideRemoveSeparator: string;
  buildTooltipFormatter: (ctx: {
    markets: any[];
    products: any[];
    resolveGridIndex: (param: any) => number;
  }) => (params: any) => string;
}
