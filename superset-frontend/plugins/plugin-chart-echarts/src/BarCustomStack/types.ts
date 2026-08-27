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

export interface ICompactPosition {
  mkt: string;
  prod: string;
  x: number;
  isGroupCenter: boolean;
}

export interface ICompactLayoutResult {
  positions: ICompactPosition[];
  minX: number;
  maxX: number;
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
