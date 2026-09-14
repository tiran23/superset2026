export interface MarketGridLayoutOptions {
  // гэп между группами в % от общей ширины области под графики
  groupGapPct?: number;
  // внешние поля в % ширины canvas
  outerLeftPct?: number;
  outerRightPct?: number;
  // отступ сверху, px.
  topPx?: number;
  // отступ снизу под 2 уровня подписей оси X, px
  bottomPx?: number;
  // отступ по X с юзер настроек
  xAxisMargin?: number;

  // padding from transformProps
  chartPadding?: {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
  };

  // width from chartProps
  chartWidth?: number;

  // calc value (самостоятельно виртуальный резерв)
  yAxisReservePx?: number;
}

export interface MarketGridEntry {
  market: string;
  gridIndex: number;
  grid: Record<string, any>;
  // центр группы в % мы используем для подписи mkt_name (2-ой уровень)
  centerPct: number;
  widthPct: number;
}

export interface MarketGridLayoutResult {
  entries: MarketGridEntry[];
  grids: Record<string, any>[];
}

type AxisLabelFormatter = (value: any) => string | undefined;

type ColorResolver = (seriesName: any) => string;

export type SeriesLike = {
  id?: any;
  name: any;
  data: any[][];
  yAxisIndex?: number;
  [key: string]: any;
};

type RawDataInfo = { x: string; dim: any };

type FormSeriesData = (
  rawDataInfo: RawDataInfo[],
  serNames: any[],
) => SeriesLike[];

type YAxisFormatterFactory = (...args: any[]) => (value: any) => string;

export interface CompactMarketGroupsBuilderConfig {
  dimensions: any[];
  groupGapPct?: number;
  rawDataInfo: RawDataInfo[];
  unsortedSeries: SeriesLike[];
  yAxisMax?: number;
  yAxisMin?: number;
  xAxisLabels: string[];
  formSeriesData: FormSeriesData;
  stackSeparator: string;
  seriesOrders: any[];
  seriesNames: any[];
  colorScale: ColorResolver;
  showXaxis: boolean;
  formatValue: AxisLabelFormatter;
  xAxisLabelRotation: number;
  showPercent: boolean;
  baseYAxis: Record<string, any>;
  showYaxis: boolean;
  minorTicks: boolean;
  getYAxisFormatter: YAxisFormatterFactory;
  metrics: any;
  forcePercentFormatter: boolean;
  customFormatters: any;
  defaultFormatter: any;
  yAxisFormat?: string;
  yAxisTitle?: string;
  xAxisMargin?: number;
  chartPadding?: {
    left?: number;
    right?: number;
    top?: number;
    bottom?: number;
  };
  chartWidth?: number;
}
