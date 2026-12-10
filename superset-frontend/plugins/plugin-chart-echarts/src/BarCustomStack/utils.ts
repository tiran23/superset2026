import { AxisValueFormatter, StackAggregates } from './types';

const DEFAULT_FONT_SIZE_PX = 12;
const DEFAULT_FALLBACK_Y_RESERVE_PX = 70;
const LINE_HEIGHT_RATIO = 1.2;
const CHAR_WIDTH_RATIO = 0.6;
const MIN_MARKET_ROW_OFFSET_PX = 30;
const ROW_GAP_PX = 8;

let sharedMeasureCtx: CanvasRenderingContext2D | null | undefined;
let lastMeasureFont = '';

const getMeasureContext = (font: string): CanvasRenderingContext2D | null => {
  if (typeof document === 'undefined') {
    return null;
  }
  if (sharedMeasureCtx === undefined) {
    const canvas = document.createElement('canvas');
    sharedMeasureCtx = canvas.getContext('2d');
  }
  if (sharedMeasureCtx && lastMeasureFont !== font) {
    sharedMeasureCtx.font = font;
    lastMeasureFont = font;
  }
  return sharedMeasureCtx;
};

export const safeNumber = (
  value: unknown,
  fallback: number,
  min?: number,
  max?: number,
): number => {
  if (value === '' || value === null || value === undefined) {
    return fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  let clamped = num;
  if (typeof min === 'number' && clamped < min) {
    clamped = min;
  }
  if (typeof max === 'number' && clamped > max) {
    clamped = max;
  }
  return clamped;
};

interface IGetNiceMaxProps {
  rawMax: number;
  targetSplits?: number;
}

export const getNiceMax = ({ rawMax, targetSplits = 5 }: IGetNiceMaxProps) => {
  if (!Number.isFinite(rawMax) || rawMax <= 0) {
    return { max: 0, interval: 0, splits: 0 };
  }

  const safeSplits =
    Number.isFinite(targetSplits) && targetSplits > 0 ? targetSplits : 5;
  const rawInterval = rawMax / safeSplits;
  const exponent = Math.floor(Math.log10(rawInterval));
  const magnitude = 10 ** exponent;
  const fraction = rawInterval / magnitude;

  let niceFraction: number;
  if (fraction <= 1) niceFraction = 1;
  else if (fraction <= 1.5) niceFraction = 1.5;
  else if (fraction <= 2) niceFraction = 2;
  else if (fraction <= 2.5) niceFraction = 2.5;
  else if (fraction <= 5) niceFraction = 5;
  else niceFraction = 10;

  const interval = Number((niceFraction * magnitude).toPrecision(12));
  const splits = Math.ceil(rawMax / interval - 1e-12);
  const max = Number((interval * splits).toPrecision(12));

  return { max, interval, splits };
};

export const getNiceMin = ({
  rawMin,
  targetSplits = 5,
}: {
  rawMin: number;
  targetSplits?: number;
}): number => {
  if (!Number.isFinite(rawMin) || rawMin >= 0) {
    return 0;
  }
  return -getNiceMax({ rawMax: -rawMin, targetSplits }).max;
};

export const extractDatumY = (datum: any): number | undefined => {
  if (Array.isArray(datum)) {
    return typeof datum[1] === 'number' && Number.isFinite(datum[1])
      ? datum[1]
      : undefined;
  }
  if (datum && typeof datum === 'object') {
    const val = Array.isArray(datum.value) ? datum.value[1] : datum.value;
    return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
  }
  return typeof datum === 'number' && Number.isFinite(datum)
    ? datum
    : undefined;
};

export const computeStackAggregates = (
  seriesList: { data?: any[] }[],
): StackAggregates => {
  const seriesCount = seriesList.length;
  let length = 0;
  for (let s = 0; s < seriesCount; s += 1) {
    const len = seriesList[s]?.data?.length ?? 0;
    if (len > length) length = len;
  }

  const positive = new Array<number>(length);
  const negative = new Array<number>(length);
  const totals = new Array<number>(length);
  const absTotals = new Array<number>(length);
  const topSeriesIndex = new Array<number>(length);

  for (let dataIndex = 0; dataIndex < length; dataIndex += 1) {
    let pos = 0;
    let neg = 0;
    let total = 0;
    let absTotal = 0;
    let top = 0;
    for (let seriesIndex = 0; seriesIndex < seriesCount; seriesIndex += 1) {
      const value = extractDatumY(seriesList[seriesIndex]?.data?.[dataIndex]);
      if (value === undefined) continue;
      if (value >= 0) pos += value;
      else neg += value;
      total += value;
      absTotal += Math.abs(value);
      top = seriesIndex;
    }
    positive[dataIndex] = pos;
    negative[dataIndex] = neg;
    totals[dataIndex] = total;
    absTotals[dataIndex] = absTotal;
    topSeriesIndex[dataIndex] = top;
  }

  return { positive, negative, totals, absTotals, topSeriesIndex };
};

const measureTextWidthPx = (
  text: string,
  fontSizePx: number,
  fontFamily = 'Inter, sans-serif',
): number => {
  if (!text) return 0;
  const safeSize = safeNumber(fontSizePx, DEFAULT_FONT_SIZE_PX, 6, 72);
  const ctx = getMeasureContext(`${safeSize}px ${fontFamily}`);
  if (!ctx) {
    return text.length * safeSize * CHAR_WIDTH_RATIO;
  }
  return ctx.measureText(text).width;
};

export const estimateYAxisReservePx = ({
  min,
  max,
  formatter,
  fontSize = DEFAULT_FONT_SIZE_PX,
  fontFamily = 'Inter, sans-serif',
  axisLabelMargin = 8,
  axisTickLength = 5,
  hasTitle = false,
}: {
  min: number;
  max: number;
  formatter: AxisValueFormatter;
  fontSize?: number;
  fontFamily?: string;
  axisLabelMargin?: number;
  axisTickLength?: number;
  hasTitle?: boolean;
}): number => {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? max : 0;
  const safeFontSize = safeNumber(fontSize, DEFAULT_FONT_SIZE_PX, 6, 72);
  const span = safeMax - safeMin;

  const sampleValues: number[] = [];
  for (let step = 0; step <= 4; step += 1) {
    sampleValues.push(safeMin + (span * step) / 4);
  }
  if (safeMin < 0 && safeMax > 0) {
    sampleValues.push(0);
  }

  let maxLabelWidth = 0;
  for (let i = 0; i < sampleValues.length; i += 1) {
    const formatted = String(
      (formatter as (v: number) => string)(sampleValues[i]) ?? '',
    );
    const lines = formatted.split('\n');
    for (let j = 0; j < lines.length; j += 1) {
      const w = measureTextWidthPx(lines[j], safeFontSize, fontFamily);
      if (w > maxLabelWidth) maxLabelWidth = w;
    }
  }

  const titleReserve = hasTitle ? safeFontSize * LINE_HEIGHT_RATIO + 14 : 0;
  const computed = Math.ceil(
    maxLabelWidth + axisLabelMargin + axisTickLength + titleReserve,
  );
  return computed > 0 ? computed : DEFAULT_FALLBACK_Y_RESERVE_PX;
};

const maxRotatedTextHeightPx = (
  labels: string[],
  fontSizePx: number,
  rotationDeg: number,
  maxWidthPx?: number,
): number => {
  if (!labels.length) return 0;
  const safeSize = safeNumber(fontSizePx, DEFAULT_FONT_SIZE_PX, 6, 72);
  const angleRad =
    (Math.abs(safeNumber(rotationDeg, 0, -90, 90)) * Math.PI) / 180;
  const sinA = Math.abs(Math.sin(angleRad));
  const cosA = Math.abs(Math.cos(angleRad));
  const lineHeight = safeSize * LINE_HEIGHT_RATIO;
  const hasMaxWidth =
    typeof maxWidthPx === 'number' &&
    Number.isFinite(maxWidthPx) &&
    maxWidthPx > 0;

  let maxH = 0;
  for (let i = 0; i < labels.length; i += 1) {
    const text = String(labels[i] ?? '');
    const lines = text.split('\n');
    let longestLineWidth = 0;
    for (let j = 0; j < lines.length; j += 1) {
      const measured = measureTextWidthPx(lines[j], safeSize, 'sans-serif');
      const w = hasMaxWidth ? Math.min(measured, maxWidthPx) : measured;
      if (w > longestLineWidth) longestLineWidth = w;
    }
    const blockHeight = lineHeight * lines.length;
    const projected = longestLineWidth * sinA + blockHeight * cosA;
    if (projected > maxH) maxH = projected;
  }
  return maxH;
};

export const estimateCompactBottomLayout = ({
  productLabels = [],
  marketLabels = [],
  fontSizePx = DEFAULT_FONT_SIZE_PX,
  rotationDeg = 0,
  marketRotationDeg = 0,
  productMaxWidthPx,
  marketMaxWidthPx,
  xAxisMarginPx = 8,
  gapPx = 12,
}: {
  productLabels?: string[];
  marketLabels?: string[];
  fontSizePx?: number;
  rotationDeg?: number;
  marketRotationDeg?: number;
  productMaxWidthPx?: number;
  marketMaxWidthPx?: number;
  xAxisMarginPx?: number;
  gapPx?: number;
}): { bottomPx: number; marketRowOffsetPx: number } => {
  const safeMargin = safeNumber(xAxisMarginPx, 8, 0, 80);
  const productRowHeight = maxRotatedTextHeightPx(
    productLabels,
    fontSizePx,
    rotationDeg,
    productMaxWidthPx,
  );
  const marketRowHeight = maxRotatedTextHeightPx(
    marketLabels,
    fontSizePx,
    marketRotationDeg,
    marketMaxWidthPx,
  );

  if (!productLabels.length && !marketLabels.length) {
    return { bottomPx: Math.ceil(gapPx), marketRowOffsetPx: 0 };
  }

  const marketRowOffsetPx = productLabels.length
    ? Math.max(
        MIN_MARKET_ROW_OFFSET_PX,
        Math.ceil(safeMargin + productRowHeight + ROW_GAP_PX),
      )
    : safeMargin;
  const bottomPx = Math.ceil(
    marketLabels.length
      ? marketRowOffsetPx + marketRowHeight + gapPx
      : safeMargin + productRowHeight + gapPx,
  );

  return { bottomPx, marketRowOffsetPx };
};
