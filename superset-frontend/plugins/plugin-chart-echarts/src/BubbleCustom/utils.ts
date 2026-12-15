import { extent } from 'd3-array';
import { ScatterSeriesOption } from 'echarts';
import { ExternalCode } from './types';

const extractMetricCode = (metric: unknown): string | undefined => {
  if (metric && typeof metric === 'object') {
    const m = metric as { column?: { column_name?: string } };
    return m.column?.column_name;
  }
  if (typeof metric === 'string') {
    return metric;
  }
  return undefined;
};

export const resolveAxisTitleFromFactDict = (
  metric: unknown,
  externalCodes: ExternalCode[],
  fallback: string,
): string => {
  const code = extractMetricCode(metric);
  if (!code) {
    return fallback;
  }
  return externalCodes.find(e => e.ext_code === code)?.sdesc_ru ?? fallback;
};

export const sortBubbles = (
  nodes: ScatterSeriesOption[],
  sortOrder?: string,
): ScatterSeriesOption[] => {
  if (!sortOrder || sortOrder === 'standard') {
    return nodes;
  }

  return nodes.sort((a, b) => {
    const sizeA = a.data![0][2] as number; // [0][2] это измеряемая величина (деньги и т.д.)
    const sizeB = b.data![0][2] as number;
    if (sortOrder === 'size_desc') return sizeB - sizeA;
    if (sortOrder === 'size_asc') return sizeA - sizeB;
    return 0;
  });
};

type BubblePlotAxis = {
  values: readonly unknown[];
  dottedValue?: number | string;
  logarithmic?: boolean;
  /** Зазор в пикселях от края до пунктира, когда пунктир дальше всех пузырьков. */
  dottedGapPx?: number;
  /** Примерная длина оси в пикселях. */
  plotSizePx?: number;
};

type AxisRange = { min: number; max: number };

/** Даёт линии видимую длину, когда границы диапазона совпадают. */
function extendSingleValue({ min, max }: AxisRange, logarithmic: boolean) {
  if (min !== max) return { min, max };

  const offset = Math.abs(min) * 0.05 || 1;
  const lower = min - offset;
  const upper = max + offset;
  return {
    min: Number.isFinite(lower) && (!logarithmic || lower > 0) ? lower : min,
    max: Number.isFinite(upper) ? upper : max,
  };
}

/**
 * Учитывает координату пунктира вместе с пузырьками и затем добавляет отступ.
 * Со стороны, где пунктир дальше всех пузырьков, отступ задаётся в пикселях,
 * с остальных сторон — долей от размаха.
 */
function getPaddedRange(
  {
    values,
    dottedValue,
    logarithmic = false,
    dottedGapPx = 0,
    plotSizePx = 0,
  }: BubblePlotAxis,
  paddingRatio: number,
): AxisRange | undefined {
  const parseValue = (value: unknown) => {
    // Пустая строка при преобразовании в число даёт ложный ноль.
    if (
      typeof value !== 'number' &&
      (typeof value !== 'string' || !value.trim())
    ) {
      return undefined;
    }

    const numericValue = Number(value);
    return Number.isFinite(numericValue) && (!logarithmic || numericValue > 0)
      ? numericValue
      : undefined;
  };

  const marker = parseValue(dottedValue);
  const [min, max] = extent([...values, marker], parseValue);
  if (min === undefined || max === undefined) return undefined;

  const padding = (max - min) * paddingRatio;
  let lowerPadding = padding;
  let upperPadding = padding;

  const [bubbleMin, bubbleMax] = extent(values, parseValue);
  const isLowerGap =
    marker !== undefined && bubbleMin !== undefined && marker < bubbleMin;
  const isUpperGap =
    marker !== undefined && bubbleMax !== undefined && marker > bubbleMax;
  // На логарифмической оси пиксели не переводятся в данные линейно.
  if (
    (isLowerGap || isUpperGap) &&
    !logarithmic &&
    dottedGapPx > 0 &&
    plotSizePx > dottedGapPx
  ) {
    // Длина оси в данных, при которой зазор занимает dottedGapPx пикселей:
    // длина = размах + процентный отступ + длина × dottedGapPx / plotSizePx.
    const axisLength = (max - min + padding) / (1 - dottedGapPx / plotSizePx);
    const gap = (axisLength * dottedGapPx) / plotSizePx;
    lowerPadding = isLowerGap ? gap : padding;
    upperPadding = isUpperGap ? gap : padding;
  }

  const lower = min - lowerPadding;
  const upper = max + upperPadding;
  const range = {
    min: Number.isFinite(lower) && (!logarithmic || lower > 0) ? lower : min,
    max: Number.isFinite(upper) ? upper : max,
  };

  return marker === undefined ? range : extendSingleValue(range, logarithmic);
}

/**
 * Рассчитывает границы осей дашборда по пузырькам, оставшимся после лимита.
 * По умолчанию диагональ x = y видна в пересечении диапазонов осей.
 * При включённой подстройке границы расширяются под диагональ.
 */
export function getDashboardBubbleRanges(
  x: BubblePlotAxis,
  y: BubblePlotAxis,
  axisPadding: number,
  showXyAxis: boolean,
  fitAxesToXy = false,
): { xAxis?: AxisRange; yAxis?: AxisRange; diagonal?: AxisRange } {
  const padding = Number.isFinite(axisPadding)
    ? Math.max(axisPadding, 0) / 100
    : 0;
  const xAxis = getPaddedRange(x, padding * 2);
  const yAxis = getPaddedRange(y, padding);
  if (!showXyAxis || !xAxis || !yAxis) return { xAxis, yAxis };

  if (!fitAxesToXy) {
    const min = Math.max(xAxis.min, yAxis.min);
    const max = Math.min(xAxis.max, yAxis.max);
    return { xAxis, yAxis, diagonal: min < max ? { min, max } : undefined };
  }

  const logarithmic = Boolean(x.logarithmic || y.logarithmic);
  const min = Math.min(xAxis.min, yAxis.min);
  // Логарифмическая ось допускает только положительные координаты диагонали.
  const diagonalMin =
    logarithmic && min <= 0 ? (x.logarithmic ? xAxis : yAxis).min : min;
  const diagonal = extendSingleValue(
    { min: diagonalMin, max: Math.max(xAxis.max, yAxis.max) },
    logarithmic,
  );

  return {
    xAxis: { min: Math.min(xAxis.min, diagonal.min), max: diagonal.max },
    yAxis: { min: Math.min(yAxis.min, diagonal.min), max: diagonal.max },
    diagonal,
  };
}
