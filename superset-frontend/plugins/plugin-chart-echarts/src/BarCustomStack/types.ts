import { ValueFormatter } from '@superset-ui/core';

export interface MarketGridLayoutOptions {
  // гэп между группами в % от общей ширины области под графики
  groupGapPct: number;
  // отступ по X с юзер настроек
  xAxisMargin: number;
  // padding from transformProps
  chartPadding: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  // width from chartProps
  chartWidth: number;
  // calc value (самостоятельно виртуальный резерв)
  yAxisReservePx?: number;
  // градус поворота оси X
  xAxisLabelRotation: number;
  // font size of x axis label
  xAxisLabelFontSize: number;
  productLabels?: string[];
  marketLabels?: string[];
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
  backgroundGrid?: Record<string, any>;
}

export type SeriesLike = {
  id?: any;
  name: any;
  data: any[][];
  yAxisIndex?: number;
  [key: string]: any;
};

export interface ICompactMarketGroupsAxisBuilder {
  gridLayout: MarketGridLayoutResult;
  xAxisLabels: string[];
  showXaxis: any;
  formatValue: (value: any) => string | undefined;
  xAxisLabelRotation: number;
  xAxisMargin: number;
  bgGridIndex: number;
  minAndMaxY: {
    min: number;
    max: number;
  };
  baseYAxis: any;
  showYaxis: any;
  minorTicks: boolean;
  yAxisFormatter: ValueFormatter | ((v: number | string) => string);
  yAxisTitle: string;
}
