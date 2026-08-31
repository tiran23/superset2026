export type GroupedXAxisItem = {
  x: any;
  dim: any;
  isGap?: boolean;
};

export interface ICompactLayoutOptions {
  barWidth?: number;
  withinGap?: number;
  groupGap?: number;
}

export interface ICompactLayoutPosition {
  layoutIndex: number;
  mkt: string;
  prod: string;
  x: number;
  mktIdx: number;
  prodIdx: number;
  isGroupCenter: boolean;
}

export interface ICompactStackedDatum {
  x: number;
  y0: number;
  y1: number;
  value: number;
  layoutIndex: number;
  mkt: string;
  prod: string;
}

export interface ICompactLayoutResult {
  positions: ICompactLayoutPosition[];
  minX: number;
  maxX: number;
}

export interface ICompactSeriesAdapterOptions {
  layout: ICompactLayoutResult;
  barWidth: number;
}

export type ValueLookup = (
  mkt: string,
  prod: string,
  series: string | string[],
) => number | undefined;

export interface IBuildCompactSeriesOptions {
  seriesNames: (string | string[])[];
  getValue: ValueLookup;
  seriesLabel: (series: string | string[]) => string;
  seriesId: (series: string | string[], seriesIdx: number) => string;
  seriesColor: (seriesName: string) => string;
  showPercent: boolean;
  showValue: boolean;
  hideLabels: boolean;
  percentageThreshold: number;
  resolvedStackedValueLabelsMode: 'segments' | 'total' | 'segments_and_total';
  formatStackValue: (value: number) => string;
  segmentLabelColor?: string;
  totalLabelColor?: string;
}

export interface IBuildAxisLabelSeriesOptions {
  theme: {
    colors: { grayscale: { base: string; dark1: string; light1: string } };
  };
  xAxisLabelRotation?: number;
  yBaseLine: number;
  formatProd?: (prod: string) => string;
  formatMkt?: (mkt: string) => string;
}
