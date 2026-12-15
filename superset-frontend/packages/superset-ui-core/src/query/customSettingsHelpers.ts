import { CurrencyFormatter } from '../currency-format';
import { getNumberFormatter, NumberFormats } from '../number-format';
import {
  limitIndicesKeepingTotals,
  limitKeepingTotals,
  TotalsRank,
} from '../utils';
import { LegendMode } from './types';

const D3_FORMAT_SPEC =
  /^(?:(.)?([<>=^]))?([+\-( ])?([$#])?(0)?(\d+)?(,)?(\.(\d+))?(~)?([a-z%])?$/i;

export function getFormatTickStep(format?: string): number | undefined {
  if (!format) return undefined;
  const match = D3_FORMAT_SPEC.exec(format);
  if (!match) return undefined;
  const [, , , , , , , , , precision, trim, type] = match;
  if (trim) return undefined;
  if (type === 'd') return 1;
  if (precision === undefined) return undefined;
  const decimals = Number(precision);
  if (type === 'f') return 10 ** -decimals;
  if (type === '%') return 10 ** -(decimals + 2);
  return undefined;
}

export function getValueAxisTickStep(
  format: string | undefined,
  options?: { forcePercent?: boolean; logAxis?: boolean },
): number | undefined {
  if (options?.logAxis) return undefined;
  const effectiveFormat =
    options?.forcePercent && (!format || format === NumberFormats.SMART_NUMBER)
      ? NumberFormats.PERCENT
      : format;
  return getFormatTickStep(effectiveFormat);
}

function roundToStep(value: number, step: number, mode: 'ceil' | 'floor') {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) {
    return value;
  }
  const steps =
    mode === 'ceil'
      ? Math.ceil(value / step - 1e-9)
      : Math.floor(value / step + 1e-9);
  return Number((steps * step).toPrecision(12));
}

// Space below the lowest value so the bottom datum is not glued to the axis line
const MIN_PADDING_RATIO = 0.1;

export function computeDynamicYAxisMin(
  series: { name?: any; data?: unknown }[],
  yValueIndex: number,
  options?: {
    stacked?: boolean;
    seriesFilter?: (name: string) => boolean;
    tickStep?: number;
  },
): number | undefined {
  const filtered = options?.seriesFilter
    ? series.filter(s => options.seriesFilter!(String(s.name || '')))
    : series;

  const pad = (value: number) => {
    const padded = value - Math.abs(value) * MIN_PADDING_RATIO;
    return options?.tickStep
      ? roundToStep(padded, options.tickStep, 'floor')
      : padded;
  };

  if (options?.stacked) {
    // Visible stack bottom = per-column sum of negative segments only. Columns
    // without a negative segment sit on the baseline, so when nothing is
    // negative there is no bound to set — cutting a stack from below would
    // misrepresent the proportions the stack exists to show.
    const negativeSums = new Map<string, number>();
    filtered.forEach(s => {
      if (!Array.isArray(s.data)) return;
      (s.data as unknown[]).forEach(point => {
        const arr = getDatumValueArray(point);
        if (!arr) return;
        const val = arr[yValueIndex];
        if (typeof val === 'number' && Number.isFinite(val) && val < -1e-6) {
          const key = String(arr[1 - yValueIndex]);
          negativeSums.set(key, (negativeSums.get(key) || 0) + val);
        }
      });
    });
    if (negativeSums.size === 0) return undefined;
    return pad(Math.min(...Array.from(negativeSums.values())));
  }

  let globalMin: number | undefined;
  filtered.forEach(s => {
    if (!Array.isArray(s.data)) return;
    (s.data as unknown[]).forEach(point => {
      const arr = getDatumValueArray(point);
      const val = arr?.[yValueIndex];
      if (typeof val === 'number' && Number.isFinite(val)) {
        if (globalMin === undefined || val < globalMin) globalMin = val;
      }
    });
  });
  if (globalMin === undefined) return undefined;
  return pad(globalMin);
}

// Rounds the data max up to the decimal precision of the "nice" tick step
// so the max label matches the precision of the other tick labels
function ceilToNiceStepPrecision(value: number): number {
  if (!Number.isFinite(value) || value === 0) return value;
  const rawStep = Math.abs(value) / 5;
  const exponent = Math.floor(Math.log10(rawStep));
  const fraction = rawStep / 10 ** exponent;
  const niceFraction =
    fraction < 1.5 ? 1 : fraction < 3 ? 2 : fraction < 7 ? 5 : 10;
  const step = niceFraction * 10 ** exponent;
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  const factor = 10 ** decimals;
  // the epsilon keeps float noise (e.g. 25.000000001) from bumping the ceil
  return Math.ceil(value * factor - 1e-9) / factor;
}

export function computeDynamicYAxisMax(
  series: { name?: any; data?: unknown }[],
  yValueIndex: number,
  options?: {
    stacked?: boolean;
    seriesFilter?: (name: string) => boolean;
    headroomRatio?: number;
    tickStep?: number;
  },
): number | undefined {
  const filtered = options?.seriesFilter
    ? series.filter(s => options.seriesFilter!(String(s.name || '')))
    : series;

  // Value labels sit above the topmost datum, so they need room beyond it.
  // Applied before the nice-step rounding to keep the max label's precision
  // in line with the other ticks.
  const withHeadroom = (value: number) =>
    value + Math.abs(value) * (options?.headroomRatio || 0);

  const roundUp = (value: number) =>
    options?.tickStep
      ? roundToStep(value, options.tickStep, 'ceil')
      : ceilToNiceStepPrecision(value);

  if (options?.stacked) {
    // Visible stack top = per-column sum of positive segments only; a signed
    // sum would undercount columns that mix positive and negative values.
    const positiveSums = new Map<string, number>();
    filtered.forEach(s => {
      if (!Array.isArray(s.data)) return;
      (s.data as unknown[]).forEach(point => {
        const arr = getDatumValueArray(point);
        if (!arr) return;
        const val = arr[yValueIndex];
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          const key = String(arr[1 - yValueIndex]);
          positiveSums.set(key, (positiveSums.get(key) || 0) + val);
        }
      });
    });
    if (positiveSums.size === 0) return undefined;
    return roundUp(
      withHeadroom(Math.max(...Array.from(positiveSums.values()))),
    );
  }

  let globalMax: number | undefined;
  filtered.forEach(s => {
    if (!Array.isArray(s.data)) return;
    (s.data as unknown[]).forEach(point => {
      const arr = getDatumValueArray(point);
      const val = arr?.[yValueIndex];
      if (typeof val === 'number' && Number.isFinite(val)) {
        if (globalMax === undefined || val > globalMax) globalMax = val;
      }
    });
  });
  // Rounded up only to tick precision (not to the next nice value, which is
  // what produces the big visual gap this option exists to remove).
  return globalMax === undefined ? undefined : roundUp(withHeadroom(globalMax));
}

// Room for a value label drawn above the topmost datum, as a share of the data
// max. Percentage-based so it works for both orientations without knowing the
// plot size in pixels.
export const VALUE_LABEL_HEADROOM_RATIO = 0.05;

export function stackedLabelsNeedOutsideHeadroom(formData: any): boolean {
  const showValue = formData?.showValue ?? formData?.show_value;
  if (!showValue || formData?.labelsHidden) return false;
  const mode =
    formData?.stackedValueLabelsMode ||
    formData?.stacked_value_labels_mode ||
    (formData?.only_total ? 'total' : 'segments');
  return mode === 'total' || mode === 'segments_and_total';
}

/**
 * Total labels on negative stacks sit outside the bar (below / to the left).
 * Axis min from data alone clips them — extend min by a share of the range.
 */
export const expandValueAxisMinForOutsideLabels = (
  options: any,
  formData: any = {},
): any => {
  if (!options || !stackedLabelsNeedOutsideHeadroom(formData)) {
    return options;
  }

  const isHorizontal = formData.orientation === 'horizontal';
  const axisKey = isHorizontal ? 'xAxis' : 'yAxis';
  const valueIndex: 0 | 1 = isHorizontal ? 0 : 1;
  const stacked = Boolean(formData.stack) || Boolean(formData.useGroup);

  const rawAxis = options?.[axisKey];
  const axis = Array.isArray(rawAxis) ? rawAxis[0] : rawAxis;
  if (!axis || axis.type === 'category' || typeof axis.min === 'function') {
    return options;
  }

  const allSeries = Array.isArray(options.series) ? options.series : [];
  const series = allSeries.filter(
    (s: any) => s && s.type !== 'pie' && Array.isArray(s.data),
  );
  const dataMin = computeDynamicYAxisMin(series, valueIndex, { stacked });
  const currentMin =
    typeof axis.min === 'number' && Number.isFinite(axis.min)
      ? axis.min
      : undefined;
  const negativeCandidates = [dataMin, currentMin].filter(
    (v): v is number => typeof v === 'number' && v < 0,
  );
  if (!negativeCandidates.length) {
    return options;
  }
  const effectiveMin = Math.min(...negativeCandidates);

  const dataMax = computeDynamicYAxisMax(series, valueIndex, {
    stacked,
    headroomRatio: 0,
  });
  const currentMax =
    typeof axis.max === 'number' && Number.isFinite(axis.max)
      ? axis.max
      : undefined;
  const effectiveMax = currentMax ?? dataMax ?? 0;
  const span = Math.max(
    Math.abs(effectiveMax),
    Math.abs(effectiveMin),
    effectiveMax - effectiveMin,
  );
  // Float noise / Others residuals like -1e-14 must not open a real negative axis.
  if (Math.abs(effectiveMin) <= Math.max(1e-6, span * 1e-3)) {
    return options;
  }
  const neededMin = effectiveMin - span * VALUE_LABEL_HEADROOM_RATIO;
  const nextMin =
    currentMin === undefined ? neededMin : Math.min(currentMin, neededMin);

  const nextAxis = { ...axis, min: nextMin };
  return {
    ...options,
    [axisKey]: Array.isArray(rawAxis)
      ? rawAxis.map((entry: any, index: number) =>
          index === 0 ? nextAxis : entry,
        )
      : nextAxis,
  };
};

const X_LABEL_LINE_HEIGHT_RATIO = 1.25;

export const resolveXAxisWrapLineCount = (formData: any = {}): number => {
  if (!formData?.useXaxisAutoFormatter) return 1;
  const lines = Number(formData.xAxisAutoFormatterLinesCount);
  return Number.isFinite(lines) && lines > 0 ? lines : 3;
};

/** Extra grid.bottom (or left, if horizontal) so wrapped axis labels are not clipped. */
export const applyWrappedAxisLabelGridPadding = (
  options: any,
  formData: any = {},
): any => {
  const lineCount = resolveXAxisWrapLineCount(formData);
  if (!options || lineCount <= 1) return options;

  const isHorizontal = formData.orientation === 'horizontal';
  const axisRaw = isHorizontal ? options.yAxis : options.xAxis;
  const axis = Array.isArray(axisRaw) ? axisRaw[0] : axisRaw;
  const rotate = Number(axis?.axisLabel?.rotate || 0);
  // Steep rotation: vertical size is the projected label width, not extra lines.
  if (!isHorizontal && Math.abs(rotate) >= 15) {
    return options;
  }

  const fontSize = Number(
    axis?.axisLabel?.fontSize ||
      (isHorizontal
        ? formData.yAxisLabelFontSize
        : formData.xAxisLabelFontSize) ||
      12,
  );
  const margin = Number(
    axis?.axisLabel?.margin ||
      (isHorizontal ? formData.yAxisMargin : formData.xAxisMargin) ||
      0,
  );
  const needed = Math.ceil(
    lineCount * fontSize * X_LABEL_LINE_HEIGHT_RATIO + margin + 8,
  );
  const gridKey = isHorizontal ? 'left' : 'bottom';

  const patchGrid = (g: any) => {
    const current =
      typeof g?.[gridKey] === 'number' && Number.isFinite(g[gridKey])
        ? g[gridKey]
        : 0;
    return { ...(g || {}), [gridKey]: Math.max(current, needed) };
  };

  return {
    ...options,
    grid: Array.isArray(options.grid)
      ? options.grid.map(patchGrid)
      : patchGrid(options.grid),
  };
};

/**
 * Declaration a chart's transformProps attaches to its echart options as
 * `__dynamicAxisBounds` when the "dynamic axis min/max" options are on and no
 * explicit bound takes precedence. The bounds themselves are computed later, by
 * applyCustomSettings, because only there is the series set final: the "Others"
 * series has been appended and the fact limits have been applied. Consumed and
 * stripped before the options reach ECharts.
 */
export type DynamicAxisBoundsSpec = {
  // Which option key holds the value (non-category) axis. Charts swap x and y
  // for horizontal orientation
  axisKey: 'xAxis' | 'yAxis';
  axisIndex?: number;
  // Position of the value inside a datum tuple: 1 when vertical, 0 when the
  // chart is transposed
  valueIndex: 0 | 1;
  stacked?: boolean;
  applyMin?: boolean;
  applyMax?: boolean;
  // Whether value labels are drawn outside the datum and need room above it
  labelHeadroom?: boolean;
  // Grid the bounds must land on, from the precision of the axis format
  tickStep?: number;
  // Narrows the final series to the ones the axis actually scales to —
  // annotation layers, forecast bands and secondary-axis series are excluded by
  // the chart that knows about them
  seriesPredicate?: (series: any) => boolean;
};

export const applyDynamicAxisBounds = (
  options: any,
  spec: DynamicAxisBoundsSpec,
) => {
  const {
    axisKey,
    axisIndex = 0,
    valueIndex,
    stacked,
    applyMin,
    applyMax,
    labelHeadroom,
    tickStep,
    seriesPredicate,
  } = spec;

  const rawAxis = options?.[axisKey];
  const axis = Array.isArray(rawAxis) ? rawAxis[axisIndex] : rawAxis;
  // A category axis carries no numeric bounds; charts that build a multi-level
  // category axis can land here for the key the value axis normally occupies
  if (!axis || axis.type === 'category') {
    return options;
  }

  const allSeries = Array.isArray(options?.series) ? options.series : [];
  const series = seriesPredicate
    ? allSeries.filter(seriesPredicate)
    : allSeries;
  if (!series.length) {
    return options;
  }

  const bounds: { min?: number; max?: number } = {};

  if (applyMax) {
    const max = computeDynamicYAxisMax(series, valueIndex, {
      stacked,
      headroomRatio: labelHeadroom ? VALUE_LABEL_HEADROOM_RATIO : 0,
      tickStep,
    });
    if (max !== undefined) bounds.max = max;
  }

  if (applyMin) {
    const min = computeDynamicYAxisMin(series, valueIndex, {
      stacked,
      tickStep,
    });
    if (min !== undefined) bounds.min = min;
  }

  if (bounds.min === undefined && bounds.max === undefined) {
    return options;
  }

  const nextAxis = { ...axis, ...bounds };

  return {
    ...options,
    [axisKey]: Array.isArray(rawAxis)
      ? rawAxis.map((entry: any, index: number) =>
          index === axisIndex ? nextAxis : entry,
        )
      : nextAxis,
  };
};

export const OTHERS_SERIES_NAME = 'Others';
export const OTHERS_ITEM_STYLE = { color: 'rgba(0,0,0,0.1)' };

const HALF_ANGLE_WIDTH = 90;
const MAX_ANGLE_WIDTH = 50;

// --- Text helpers ---

export function wrapAndTruncate(
  value = '',
  maxCharsPerLine = 14,
  maxLines = 3,
) {
  const ellipsis = '…';
  const lineLimit = Number(maxLines);
  const linesCap = Number.isFinite(lineLimit) && lineLimit > 0 ? lineLimit : 3;

  // Режем слова, чтобы те не превышали строку даже без переноса.
  const words = String(value)
    .split(/\s+/)
    .filter(Boolean)
    .map(word =>
      word.length > maxCharsPerLine
        ? word.slice(0, Math.max(1, maxCharsPerLine - 1)) + ellipsis
        : word,
    );

  // Собираем строки, пока не превысим лимит символов.
  const lines = words.reduce<string[]>((acc, word) => {
    const last = acc[acc.length - 1];
    if (!last) {
      acc.push(word);
    } else if (`${last} ${word}`.length <= maxCharsPerLine) {
      acc[acc.length - 1] = `${last} ${word}`;
    } else {
      acc.push(word);
    }
    return acc;
  }, []);

  if (lines.length <= linesCap) {
    return lines.join('\n');
  }

  const capped = lines.slice(0, linesCap);
  let last = capped[capped.length - 1] || '';

  if (!last.endsWith(ellipsis)) {
    last =
      last.length >= maxCharsPerLine
        ? last.slice(0, Math.max(1, maxCharsPerLine - 1)) + ellipsis
        : (last + ellipsis).slice(0, maxCharsPerLine);
    capped[capped.length - 1] = last;
  }

  return capped.join('\n');
}

// --- Value helpers ---

export const extractNumericValue = (item: any): number =>
  +(Object.values(item).find(
    (value: any) => typeof value === 'number',
  ) as number) || 0;

// "Others" may be float noise (e.g. -1.4e-14) instead of an exact 0
const VALUE_EPSILON = 1e-6;
const RELATIVE_EPSILON = 1e-9;

export const isResidualNoise = (residual: number, magnitude: number): boolean =>
  Math.abs(residual) <=
  Math.max(VALUE_EPSILON, Math.abs(magnitude) * RELATIVE_EPSILON);

export const getDatumValueArray = (datum: any): any[] | null => {
  if (Array.isArray(datum)) {
    return datum;
  }
  if (datum && Array.isArray(datum.value)) {
    return datum.value;
  }
  return null;
};

export const normalizeBarSeriesToPercent = (
  series: any[],
  isHorizontal = false,
): any[] => {
  const categoryIndex = isHorizontal ? 1 : 0;
  const valueIndex = 1 - categoryIndex;
  const totalsByCategory = new Map<any, number>();
  series.forEach(entry => {
    (entry.data || []).forEach((datum: any) => {
      const values = getDatumValueArray(datum);
      const value = values?.[valueIndex];
      if (typeof value !== 'number' || !Number.isFinite(value)) return;
      const category = values?.[categoryIndex];
      totalsByCategory.set(
        category,
        (totalsByCategory.get(category) || 0) + value,
      );
    });
  });

  // Точки и подписи итогов используют одно основание для каждой категории.
  const toPercent = (value: unknown, category: any): number | null => {
    const total = totalsByCategory.get(category);
    if (typeof value !== 'number' || !total || !Number.isFinite(total)) {
      return null;
    }
    const percent = (value / total) * 100;
    return Number.isFinite(percent) ? percent : null;
  };

  return series.map(entry => ({
    ...entry,
    data: entry.data?.map((datum: any) => {
      const values = getDatumValueArray(datum);
      if (!values) return datum;
      const value = [...values];
      value[valueIndex] = toPercent(value[valueIndex], value[categoryIndex]);
      return Array.isArray(datum) ? value : { ...datum, value };
    }),
    ...(entry.markPoint && {
      markPoint: {
        ...entry.markPoint,
        data: entry.markPoint.data?.flatMap((point: any) => {
          if (!Array.isArray(point.coord)) return [point];
          const category = point.coord[categoryIndex];
          const value = toPercent(point.value, category);
          const anchor = toPercent(point.coord[valueIndex], category);
          if (value === null || anchor === null) return [];
          const coord = [...point.coord];
          coord[valueIndex] = anchor;
          return [{ ...point, value, coord }];
        }),
      },
    }),
  }));
};

// "Динамическое скрытие общего итога": итог, который попадает
// в этот диапазон, подписью не выводится.
export const TOTAL_HIDE_MIN = 99.5;
export const TOTAL_HIDE_MAX = 100.5;

/**
 * Проверяется то число, которое реально уходит в подпись. В режимах
 * Contribution / Stack: Expand данные — доли (итог 1.0), а форматтер печатает
 * «100%», поэтому такие значения приводятся к процентам через percentScale.
 */
export const isTotalWithinHideRange = (
  value: unknown,
  percentScale = false,
): boolean => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return false;
  }
  const percent = percentScale ? value * 100 : value;
  return percent >= TOTAL_HIDE_MIN && percent <= TOTAL_HIDE_MAX;
};

export const hideDatumLabel = (datum: any) => {
  if (Array.isArray(datum)) {
    return {
      value: datum,
      label: {
        show: false,
        formatter: () => '',
      },
    };
  }
  if (!datum || typeof datum !== 'object') {
    return datum;
  }
  return {
    ...datum,
    label: {
      ...(datum.label || {}),
      show: false,
      formatter: () => '',
    },
  };
};

type ThresholdSeries = {
  queryIndex?: number;
  type?: string;
  name?: string;
  stack?: string;
  data?: unknown[];
};

function getLabelNumber(value: unknown): number | undefined {
  const parsed =
    typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed)
    ? parsed
    : undefined;
}

// Передаём видимые серии одной числовой оси. Стеки запросов могут быть разными.
export function getAxisLabelThreshold(
  series: { stack?: string; data?: unknown }[],
  percentage: number,
  isHorizontal = false,
) {
  const valueIndex = isHorizontal ? 0 : 1;
  type SignTotals = { positive: number; negative: number };
  const sumsByStack = new Map<string, Map<string, SignTotals>>();
  let maxPositive = 0;
  let minNegative = 0;

  series.forEach(({ stack, data }) => {
    if (!Array.isArray(data)) return;
    const sums = stack
      ? sumsByStack.get(stack) ?? new Map<string, SignTotals>()
      : undefined;
    if (stack && sums) sumsByStack.set(stack, sums);
    data.forEach(datum => {
      const point = getDatumValueArray(datum);
      const value = getLabelNumber(point?.[valueIndex]);
      if (!point || value === undefined) return;
      const category = String(point[1 - valueIndex]);
      const sum = sums?.get(category) ?? { positive: 0, negative: 0 };
      if (value > 0) {
        sum.positive += value;
        maxPositive = Math.max(maxPositive, sum.positive);
      } else {
        sum.negative += value;
        minNegative = Math.min(minNegative, sum.negative);
      }
      sums?.set(category, sum);
    });
  });

  return ((maxPositive + Math.abs(minNegative)) * percentage) / 100;
}

export function isBelowLabelThreshold(value: number, threshold: number) {
  // Учитываем погрешность сложения и вычисления процента в масштабе порога.
  const relativeTolerance = 8 * Number.EPSILON;
  return Math.abs(value) < threshold * (1 - relativeTolerance);
}

export function applySeriesLabelThreshold<T extends ThresholdSeries>(
  series: T,
  threshold: number,
  isHorizontal = false,
) {
  if (!series.stack || !threshold) return series;
  const valueIndex = isHorizontal ? 0 : 1;
  return {
    ...series,
    data: series.data?.map(datum => {
      const value = getLabelNumber(getDatumValueArray(datum)?.[valueIndex]);
      return value !== undefined && isBelowLabelThreshold(value, threshold)
        ? hideDatumLabel(datum)
        : datum;
    }),
  };
}

export function applyStackedLabelThreshold(
  series: ThresholdSeries[],
  percentage: number,
  isHorizontal: boolean,
  legendState?: Record<string, boolean>,
) {
  const visibleSeries = series.filter(
    // У серий запроса есть queryIndex. Групповой Custom Bar формирует столбцы отдельно.
    // Служебная линия Stream и аннотации в расчёт не входят.
    ({ stack, type, name, queryIndex }) =>
      stack &&
      (queryIndex !== undefined || type === 'bar') &&
      legendState?.[name ?? ''] !== false,
  );
  const threshold = getAxisLabelThreshold(
    visibleSeries,
    percentage,
    isHorizontal,
  );
  const targets = new Set(visibleSeries);
  return series.map(entry =>
    targets.has(entry)
      ? applySeriesLabelThreshold(entry, threshold, isHorizontal)
      : entry,
  );
}

// --- Formatters ---

export const getTotalValueFormatter = (formData: any) => {
  const { yAxisFormat, currencyFormat } = formData;
  if (formData.othersDataMap && formData.showPercent) {
    return (value: number) => `${value.toFixed(1)} %`;
  }

  return currencyFormat?.symbol
    ? new CurrencyFormatter({ d3Format: yAxisFormat, currency: currencyFormat })
    : getNumberFormatter(yAxisFormat);
};

export const getLabelPosition = (formData: any, series: any) => {
  const isSecondary = !!series.queryIndex;
  const placement = isSecondary
    ? formData.seriesLabelPlacementB
    : formData.seriesLabelPlacement;

  if (placement === 'custom') {
    const left = isSecondary
      ? formData.seriesLabelPlacementCustomLeftB
      : formData.seriesLabelPlacementCustomLeft;
    const top = isSecondary
      ? formData.seriesLabelPlacementCustomTopB
      : formData.seriesLabelPlacementCustomTop;
    return [`${left || 0}%`, `${top || 0}%`];
  }

  return placement || series.label?.position || 'outside';
};

export const formatDataLabel = (data: any, formData: any, series: any) => {
  if (!Array.isArray(data)) {
    return data;
  }
  const isHorizontal = formData?.orientation === 'horizontal';
  const isNull = (isHorizontal ? data[0] : data[1]) === 0;
  const isOthers = series.name === OTHERS_SERIES_NAME;

  const dataObject = {
    value: data,
    label: {
      ...series.label,
      show: isNull ? false : series?.label?.show,
      position: getLabelPosition(formData, series),
    },
  };

  if (isOthers) {
    dataObject.label.color = 'rgba(0,0,0,1)';
  }

  return dataObject;
};

// --- "Others" series builders ---

export const buildBarOthersSeries = (
  foundBarSeries: any,
  othersData: any[] = [],
  options: any,
  formData: any,
  thresholdLimit: number,
) => {
  const isHorizontal = formData.orientation === 'horizontal';
  const { othersDataMap } = formData;
  const othersDataMapped = othersDataMap
    ? othersDataMap.map((item: any) => ({
        [formData.xAxis?.label || formData.xAxis]: item.xAxisPrimary,
        xAxisSecondary: item.xAxisSecondary,
        value: othersData
          .map((el: any) => {
            if (
              item.xAxisPrimary ===
                el[formData.xAxis?.label || formData.xAxis] &&
              Object.keys(el).some(key =>
                key.split(' | ').includes(item.xAxisSecondary),
              )
            ) {
              return el[
                Object.keys(el).find(key =>
                  key.split(' | ').includes(item.xAxisSecondary),
                ) || ''
              ];
            }
            return null;
          })
          .find((el: any) => el !== null),
      }))
    : othersData;
  const categoryIndex = isHorizontal ? 1 : 0;
  const valueIndex = isHorizontal ? 0 : 1;
  // Итог для «Прочего» приходит из одного запроса, даже если A и B используют общую ось.
  const queryIndex = foundBarSeries?.queryIndex ?? 0;
  const barSeries = options.series.filter(
    (series: any) =>
      series.type === 'bar' && (series.queryIndex ?? 0) === queryIndex,
  );
  // Порядок othersData не совпадает с порядком категорий в сериях
  // (сортировка по факту, 100% без строки others), поэтому суммы
  // видимых серий собираем по категории, а не по позиции
  const sumByCategory = new Map<any, number>();
  if (!othersDataMap) {
    barSeries.forEach((series: any) =>
      (series.data || []).forEach((datum: any) => {
        const datumValue = getDatumValueArray(datum);
        if (!datumValue) return;
        const category = datumValue[categoryIndex];
        sumByCategory.set(
          category,
          (sumByCategory.get(category) || 0) + (datumValue[valueIndex] || 0),
        );
      }),
    );
  }
  return {
    ...(foundBarSeries || {}),
    // В процентном групповом стеке Others не наследует подпись итога первой серии.
    ...(othersDataMap && formData.showPercent && { markPoint: undefined }),
    id: OTHERS_SERIES_NAME,
    name: OTHERS_SERIES_NAME,
    data: othersDataMapped.map((item: any, index: number) => {
      const axisValue = othersDataMap
        ? index
        : item[formData.xAxis?.label || formData.xAxis];
      // othersDataMap строится в порядке оси, там позиция = категория
      const dataSum = othersDataMap
        ? barSeries.reduce(
            (acc: number, curr: any) =>
              acc + (curr.data[index]?.[valueIndex] || 0),
            0,
          )
        : sumByCategory.get(axisValue) || 0;
      const othersValue = othersDataMap
        ? item.value
        : extractNumericValue(item);
      const residual = othersValue - dataSum;
      const othersPercentage = residual / (dataSum / 100);
      const showValue =
        Number.isFinite(othersValue) &&
        Math.abs(othersPercentage) >= thresholdLimit &&
        !isResidualNoise(residual, dataSum);
      const value = showValue ? residual : null;

      return isHorizontal ? [value, axisValue] : [axisValue, value];
    }),
    itemStyle: OTHERS_ITEM_STYLE,
  };
};

const computePieOthersValue = (
  seriesData: any[],
  othersData: any[],
  thresholdLimit: number,
): number | null => {
  const seriesValue = (seriesData || []).reduce(
    (acc: number, curr: any) => acc + (curr?.value || 0),
    0,
  );
  const othersValue = (othersData || []).reduce(
    (acc: number, curr: any) => acc + extractNumericValue(curr),
    0,
  );
  if (!othersValue) return null;
  const residual = othersValue - seriesValue;
  const othersPercentage = residual / (othersValue / 100);
  const showValue =
    Math.abs(othersPercentage) >= thresholdLimit &&
    !isResidualNoise(residual, othersValue);
  return showValue ? residual : null;
};

const isVisibleBarValue = (value: any): boolean =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  !isResidualNoise(value, value);

const isVisiblePieValue = (value: any): boolean =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

export const hasVisibleBarOthers = (
  addedSeries: any,
  isHorizontal: boolean,
): boolean => {
  if (!addedSeries?.data?.length) return false;
  const valueIndex = isHorizontal ? 0 : 1;
  return addedSeries.data.some((datum: any) => {
    const valueArr = Array.isArray(datum) ? datum : datum?.value;
    if (!Array.isArray(valueArr)) return false;
    return isVisibleBarValue(valueArr[valueIndex]);
  });
};

export const hasVisiblePieOthers = (
  seriesList: any[],
  othersData: any[],
  thresholdLimit: number,
): boolean => {
  if (!seriesList?.length || !othersData?.length) return false;
  return seriesList.some((series: any) =>
    isVisiblePieValue(
      computePieOthersValue(series?.data || [], othersData, thresholdLimit),
    ),
  );
};

export const appendPieOthersData = (
  series: any,
  othersData: any[],
  thresholdLimit: number,
) => {
  const value = computePieOthersValue(series.data, othersData, thresholdLimit);

  return {
    ...series,
    data: [
      ...series.data,
      {
        name: OTHERS_SERIES_NAME,
        value,
        itemStyle: { ...OTHERS_ITEM_STYLE, opacity: 1 },
      },
    ],
  };
};

// --- Unified axis formatter ---

export const formAxis = (
  axis: any = {},
  formData: any,
  config: {
    showAxis: boolean | undefined;
    showSplitLine: boolean | undefined;
    marginKey: string;
    defaultMargin: number;
    useTruncate: boolean;
    maxNameLength: number;
    useAutoFormatter: boolean;
    autoFormatterLinesCount: number;
    labelFontSize: number;
    showAllValues: boolean;
    maxSymbolsCount: number;
    autoScaleOptions?: Record<string, any>;
  },
  widthPercentage: number,
) => ({
  ...axis,
  show:
    config.showAxis === true || config.showAxis === false
      ? config.showAxis
      : axis.show,
  splitLine: {
    show: config.showSplitLine,
  },
  axisLabel: {
    ...(axis.axisLabel || {}),
    margin:
      +formData[config.marginKey] ||
      axis.axisLabel?.margin ||
      config.defaultMargin,
    overflow: config.useTruncate ? 'truncate' : undefined,
    width: config.useTruncate
      ? +config.maxNameLength * widthPercentage || config.defaultMargin
      : undefined,
    fontSize: +config.labelFontSize || axis.axisLabel?.fontSize || undefined,
    // Explicit lineHeight only while axis-align is active — otherwise wrapped
    // X labels on unrelated charts change vertical footprint.
    lineHeight:
      config.useAutoFormatter && formData?.__axisAlignKey
        ? (+config.labelFontSize || axis.axisLabel?.fontSize || 12) * 1.25
        : axis.axisLabel?.lineHeight,
    interval: config.showAllValues ? 0 : axis?.axisLabel?.interval,
    hideOverlap: config.showAllValues ? false : axis?.axisLabel?.hideOverlap,
    formatter: config.useAutoFormatter
      ? (value: any) =>
          wrapAndTruncate(
            axis.axisLabel?.formatter
              ? axis.axisLabel?.formatter(value)
              : value,
            config.maxSymbolsCount,
            config.autoFormatterLinesCount,
          )
      : axis.axisLabel?.formatter,
    ...(config.autoScaleOptions || {}),
  },
});

// --- Scale type ---

export const getScaleType = (
  chartWidth: number,
  dataLength: number,
): 'full' | 'half' | 'normal' => {
  const barWidth = chartWidth / dataLength;
  if (barWidth < MAX_ANGLE_WIDTH) return 'full';
  if (barWidth < HALF_ANGLE_WIDTH) return 'half';
  return 'normal';
};

export const getXAxisScaleTypeOptions = (
  maxXaxisNameLength: any,
  widthPercentage: number,
): Record<string, Record<string, any>> => ({
  full: {
    fontSize: 8,
    overflow: 'truncate',
    rotate: 90,
    width: (+maxXaxisNameLength || 8) * widthPercentage,
  },
  half: {
    fontSize: 10,
    overflow: 'truncate',
    rotate: 45,
    width: (+maxXaxisNameLength || 5) * widthPercentage,
  },
  normal: {},
});

// --- Stacked totals adjustment ---

export const adjustStackedTotalsForOthers = (
  series: any[] = [],
  isHorizontal = false,
  useTotalOnlyLabels = false,
  totalValueFormatter: (value: number) => string | number = value => value,
  dynamicTotalHide = false,
  legendSelected: Record<string, boolean> = {},
) => {
  const axisIndex = isHorizontal ? 1 : 0;
  const valueIndex = isHorizontal ? 0 : 1;
  // Отсутствующий ключ означает видимую серию, в том числе новую Others.
  const isSeriesVisible = (item: any) => legendSelected[item?.name] !== false;
  const barSeries = series.filter(item => item?.type === 'bar');
  const othersSeries = series.find(item => item?.name === OTHERS_SERIES_NAME);

  if (!othersSeries?.data?.length) {
    return series;
  }

  const othersByAxisKey: Record<string, number> = {};
  const visibleOthersData = isSeriesVisible(othersSeries)
    ? othersSeries.data
    : [];
  visibleOthersData.forEach((datum: any) => {
    const datumValue = getDatumValueArray(datum);
    const axisValue = datumValue?.[axisIndex];
    const extraValue = datumValue?.[valueIndex];
    if (axisValue !== undefined && typeof extraValue === 'number') {
      othersByAxisKey[String(axisValue)] = extraValue;
    }
  });

  const topAnchorByAxisKey: Record<string, number> = {};
  const bottomAnchorByAxisKey: Record<string, number> = {};
  barSeries.forEach((seriesItem: any) => {
    if (!isSeriesVisible(seriesItem)) return;
    (seriesItem?.data || []).forEach((datum: any) => {
      const datumValue = getDatumValueArray(datum);
      const axisValue = datumValue?.[axisIndex];
      const value = datumValue?.[valueIndex];
      if (axisValue === undefined || typeof value !== 'number') {
        return;
      }
      const axisKey = String(axisValue);
      if (!(axisKey in topAnchorByAxisKey)) {
        topAnchorByAxisKey[axisKey] = 0;
      }
      if (!(axisKey in bottomAnchorByAxisKey)) {
        bottomAnchorByAxisKey[axisKey] = 0;
      }
      if (value > 0) {
        topAnchorByAxisKey[axisKey] += value;
      } else {
        bottomAnchorByAxisKey[axisKey] += value;
      }
    });
  });

  if (useTotalOnlyLabels) {
    const dataLength = barSeries[0]?.data?.length || 0;
    const totalsByDataIndex: number[] = [];
    const topBarSeriesIndexByDataIndex: number[] = [];
    const bottomBarSeriesIndexByDataIndex: number[] = [];
    const topAnchorByDataIndex: number[] = [];
    const bottomAnchorByDataIndex: number[] = [];

    for (let dataIndex = 0; dataIndex < dataLength; dataIndex += 1) {
      let total = 0;
      let positiveTotal = 0;
      let negativeTotal = 0;
      let topSeriesIndex = -1;
      let bottomSeriesIndex = -1;
      barSeries.forEach((seriesItem: any, barIndex: number) => {
        if (!isSeriesVisible(seriesItem)) return;
        const datumValue = getDatumValueArray(seriesItem?.data?.[dataIndex]);
        const value = datumValue?.[valueIndex];
        if (typeof value === 'number') {
          total += value;
          if (value > 0) {
            positiveTotal += value;
          } else {
            negativeTotal += value;
          }
          topSeriesIndex = barIndex;
          if (bottomSeriesIndex === -1) bottomSeriesIndex = barIndex;
        }
      });
      totalsByDataIndex[dataIndex] = total;
      topBarSeriesIndexByDataIndex[dataIndex] = topSeriesIndex;
      bottomBarSeriesIndexByDataIndex[dataIndex] = bottomSeriesIndex;
      topAnchorByDataIndex[dataIndex] = positiveTotal > 0 ? positiveTotal : 0;
      bottomAnchorByDataIndex[dataIndex] =
        negativeTotal < 0 ? negativeTotal : 0;
    }

    let barIndex = -1;
    return series.map(seriesItem => {
      if (seriesItem?.type !== 'bar') {
        return seriesItem;
      }
      barIndex += 1;
      const markPointData = (seriesItem?.data || []).flatMap(
        (datum: any, dataIndex: number) => {
          const datumValue = getDatumValueArray(datum);
          const axisValue = datumValue?.[axisIndex];
          if (axisValue === undefined) {
            return [];
          }
          const totalValue = totalsByDataIndex[dataIndex];
          const isNegativeTotal = totalValue < 0;
          const anchorSeriesIndex = isNegativeTotal
            ? bottomBarSeriesIndexByDataIndex[dataIndex]
            : topBarSeriesIndexByDataIndex[dataIndex];
          if (anchorSeriesIndex !== barIndex) {
            return [];
          }
          const anchorValue = isNegativeTotal
            ? bottomAnchorByDataIndex[dataIndex]
            : topAnchorByDataIndex[dataIndex];
          return [
            {
              name: '',
              coord: isHorizontal
                ? [anchorValue, axisValue]
                : [axisValue, anchorValue],
              value: totalValue,
              label: {
                position: isHorizontal
                  ? isNegativeTotal
                    ? 'left'
                    : 'right'
                  : isNegativeTotal
                    ? 'bottom'
                    : 'top',
              },
            },
          ];
        },
      );

      return {
        ...seriesItem,
        label: {
          ...seriesItem.label,
          show: false,
          formatter: () => '',
        },
        data: (seriesItem?.data || []).map((datum: any) =>
          hideDatumLabel(datum),
        ),
        markPoint: {
          symbol: 'circle',
          symbolSize: 1,
          itemStyle: { color: 'transparent' },
          silent: true,
          data: markPointData,
          label: {
            show: true,
            distance: 6,
            fontSize: seriesItem?.label?.fontSize || 11,
            formatter: (params: { value: number }) =>
              dynamicTotalHide && isTotalWithinHideRange(params.value)
                ? ''
                : `${totalValueFormatter(params.value)}`,
          },
        },
      };
    });
  }

  return series.map(seriesItem => {
    if (!seriesItem?.markPoint?.data?.length) {
      return seriesItem;
    }

    const updatedMarkPointData = seriesItem.markPoint.data.map((point: any) => {
      const coord = Array.isArray(point?.coord) ? [...point.coord] : null;
      if (!coord) {
        return point;
      }

      const axisValue = coord[axisIndex];
      const extraValue = othersByAxisKey[String(axisValue)] || 0;
      if (!extraValue) {
        return point;
      }

      const currentTotal =
        typeof point.value === 'number' ? point.value : coord[valueIndex];
      if (typeof currentTotal !== 'number') {
        return point;
      }

      const newTotal = currentTotal + extraValue;
      const isNegativeTotal = newTotal < 0;
      const anchorValue = isNegativeTotal
        ? bottomAnchorByAxisKey[String(axisValue)]
        : topAnchorByAxisKey[String(axisValue)];
      coord[valueIndex] = anchorValue ?? newTotal;

      return {
        ...point,
        coord,
        value: newTotal,
        label: {
          ...(point.label || {}),
          position: isHorizontal
            ? isNegativeTotal
              ? 'left'
              : 'right'
            : isNegativeTotal
              ? 'bottom'
              : 'top',
        },
      };
    });

    return {
      ...seriesItem,
      markPoint: {
        ...seriesItem.markPoint,
        data: updatedMarkPointData,
      },
    };
  });
};

export const adjustChartTotalsForOthers = ({
  series: currentSeries,
  initialSeries,
  limitedSeriesCount,
  foundBarSeries,
  formData,
  limitDimensionsBeforeOthers,
  isOthersQuery,
  legendSelected,
}: {
  series: any[];
  initialSeries: any[];
  limitedSeriesCount: number;
  foundBarSeries: any;
  formData: any;
  limitDimensionsBeforeOthers: boolean;
  isOthersQuery: (series: any) => boolean;
  legendSelected?: Record<string, boolean>;
}): any[] => {
  const isHorizontal = formData.orientation === 'horizontal';
  const categoryIndex = isHorizontal ? 1 : 0;
  const limitCustomBarDimensionsBeforeOthers =
    limitDimensionsBeforeOthers && formData.vizType === 'bar-custom-stack';
  const limitMixedDimensionsBeforeOthers =
    limitDimensionsBeforeOthers && formData.vizType === 'mixed_timeseries';
  const rebuildTotalsAfterDimensionLimit =
    limitDimensionsBeforeOthers &&
    (formData.vizType === 'echarts_timeseries_bar' ||
      limitCustomBarDimensionsBeforeOthers);
  const stackedLabelsMode =
    formData.stackedValueLabelsMode ||
    (formData.only_total ||
    (limitCustomBarDimensionsBeforeOthers && formData.onlyTotal)
      ? 'total'
      : 'segments');
  const totalValueFormatter = getTotalValueFormatter(formData);
  const originalTotalMarkPoint = (
    initialSeries.find(
      (series: any) => series.type === 'bar' && series.markPoint?.data?.length,
    ) ??
    initialSeries.find(
      (series: any) => series.type === 'bar' && series.markPoint,
    )
  )?.markPoint;
  const rebuildBarTotals =
    rebuildTotalsAfterDimensionLimit &&
    limitedSeriesCount < initialSeries.length &&
    stackedLabelsMode === 'segments_and_total' &&
    Boolean(originalTotalMarkPoint);
  const preserveTotalLabel =
    rebuildBarTotals ||
    (limitCustomBarDimensionsBeforeOthers &&
      stackedLabelsMode === 'total' &&
      Boolean(originalTotalMarkPoint));

  // Пересчёт итогов использует позиции: выравниваем Others по категориям серий.
  const seriesForTotals =
    rebuildTotalsAfterDimensionLimit &&
    Array.isArray(foundBarSeries?.data) &&
    (stackedLabelsMode === 'total' || rebuildBarTotals)
      ? currentSeries.map((series: any) => {
          if (series.name !== OTHERS_SERIES_NAME) return series;
          const dataByCategory = new Map(
            series.data.map((datum: any) => [
              getDatumValueArray(datum)?.[categoryIndex],
              datum,
            ]),
          );
          return {
            ...series,
            data: foundBarSeries.data.map(
              (datum: any) =>
                dataByCategory.get(
                  getDatumValueArray(datum)?.[categoryIndex],
                ) ?? null,
            ),
          };
        })
      : currentSeries;
  const scopedSeriesForTotals = limitMixedDimensionsBeforeOthers
    ? seriesForTotals.filter(isOthersQuery)
    : seriesForTotals;
  const adjustedSeries = adjustStackedTotalsForOthers(
    scopedSeriesForTotals,
    isHorizontal,
    stackedLabelsMode === 'total' || rebuildBarTotals,
    totalValueFormatter,
    Boolean(formData.dynamicTotalHide),
    legendSelected,
  );
  // Коррекция Others не должна менять итоги другого запроса mixed.
  if (limitMixedDimensionsBeforeOthers) {
    const adjustedBySeries = new Map(
      scopedSeriesForTotals.map((series: any, index: number) => [
        series,
        adjustedSeries[index],
      ]),
    );
    return currentSeries.map(
      (series: any) => adjustedBySeries.get(series) ?? series,
    );
  }
  // Пересчитываем итоги после удаления серий, сохраняя подписи сегментов.
  return preserveTotalLabel
    ? (rebuildBarTotals ? currentSeries : adjustedSeries).map(
        (series: any, index: number) => {
          if (series.type !== 'bar' || !adjustedSeries[index].markPoint) {
            return series;
          }
          const { markPoint } = adjustedSeries[index];
          return {
            ...series,
            markPoint: {
              ...markPoint,
              label: {
                ...markPoint.label,
                ...originalTotalMarkPoint.label,
              },
              data: markPoint.data.map((point: any) => ({
                ...point,
                label: {
                  position: isHorizontal
                    ? point.value < 0
                      ? 'left'
                      : 'right'
                    : point.value < 0
                      ? 'bottom'
                      : 'top',
                },
              })),
            },
          };
        },
      )
    : adjustedSeries;
};

// --- Legend options ---

const LEGEND_ICON_WIDTH = 20;
const LEGEND_ITEM_GAP = 5;
const LEGEND_CHAR_WIDTH_RATIO_VERTICAL = 0.5;
const LEGEND_ROW_PADDING = 10;

// Superset encodes series identity as "DisplayName|<--|InternalId".
// ECharts formatters strip everything from |<--| onward, so only the display
// portion should be used when estimating label pixel widths.
const LEGEND_LABEL_SEPARATOR = '|<--|';
function getLegendDisplayLabel(label: string): string {
  const idx = label.indexOf(LEGEND_LABEL_SEPARATOR);
  return idx >= 0 ? label.slice(0, idx) : label;
}

/**
 * Side-channel payload consumed by Echart.tsx to render a custom React DOM
 * legend.  Always produced for top/bottom legends, and for left/right
 * legends when the legend is shown.
 *
 * Font-size selection is handled entirely in the DOM via CustomLegend:
 * for top/bottom it starts at `fontSize` and shrinks toward `minFontSize`
 * until items fit in one page, then paginates; for left/right the shrink is
 * width-driven (labels wrap, then truncate) and pagination handles height.
 */
export type CustomLegendInfo = {
  allData: string[];
  /** Top/bottom: exact pixel height the legend must occupy (= chartHeight × legendMaxHeight%). */
  maxHeight?: number;
  /** Left/right: exact pixel width the legend must occupy (= chartWidth × legendMaxWidth%). */
  maxWidth?: number;
  /** Initial (maximum) font size — CustomLegend shrinks down to minFontSize as needed. */
  fontSize: number;
  minFontSize: number;
  orientation: 'top' | 'bottom' | 'left' | 'right';
  /** Optional formatter to apply lastN/display transformations to series names. */
  formatter?: (name: string) => string;
  reserved?: boolean;
  /**
   * Pack pagination pages starting from the last item so the first page holds
   * the remainder — pages then mirror the unreversed page contents when the
   * legend order is reversed.
   */
  fillFromEnd?: boolean;
};

function longestLabelString(legendData: string[]): string {
  return legendData
    .map(getLegendDisplayLabel)
    .reduce((a, b) => (a.length >= b.length ? a : b), '');
}

function longestWordString(legendData: string[]): string {
  return legendData
    .map(getLegendDisplayLabel)
    .flatMap(label => label.split(/\s+/))
    .reduce((a, b) => (a.length >= b.length ? a : b), '');
}

function estimateVerticalLegendHeight(
  legendData: string[],
  availableTextWidth: number,
  fontSize: number,
  truncate: boolean,
): number {
  const n = legendData.length;
  const totalLines = legendData.reduce((sum, label) => {
    if (truncate) return sum + 1;
    const displayLabel = getLegendDisplayLabel(label);
    const textWidth =
      displayLabel.length * fontSize * LEGEND_CHAR_WIDTH_RATIO_VERTICAL;
    return sum + Math.max(1, Math.ceil(textWidth / availableTextWidth));
  }, 0);
  return (
    totalLines * (fontSize + LEGEND_ROW_PADDING) + (n - 1) * LEGEND_ITEM_GAP
  );
}

function computeLegendVerticalAdaptiveProps(
  legendData: string[],
  chartHeight: number,
  legendMaxWidth: number,
  initialFontSize: number,
  minFontSize: number,
): {
  fontSize: number;
  textOverflow: 'none' | 'break' | 'truncate';
  showTooltip: boolean;
  legendType: 'plain' | 'scroll';
  legendHeight?: number;
} {
  const availableTextWidth =
    legendMaxWidth - LEGEND_ICON_WIDTH - LEGEND_ITEM_GAP;
  let fontSize = initialFontSize;

  const longest = longestLabelString(legendData);
  const longestWord = longestWordString(legendData);

  const labelFits = (fs: number) =>
    longest.length * fs * LEGEND_CHAR_WIDTH_RATIO_VERTICAL <=
    availableTextWidth;
  const wordFits = (fs: number) =>
    longestWord.length * fs * LEGEND_CHAR_WIDTH_RATIO_VERTICAL <=
    availableTextWidth;

  let textOverflow: 'none' | 'break' | 'truncate' = 'none';
  let showTooltip = false;

  if (!labelFits(fontSize)) {
    textOverflow = 'break';
    if (!wordFits(fontSize)) {
      while (fontSize > minFontSize && !wordFits(fontSize)) {
        fontSize -= 1;
      }
      if (!wordFits(fontSize)) {
        textOverflow = 'truncate';
        showTooltip = true;
      }
    }
  }

  const truncate = textOverflow === 'truncate';
  const estimatedHeight = estimateVerticalLegendHeight(
    legendData,
    availableTextWidth,
    fontSize,
    truncate,
  );

  const LEGEND_HEIGHT_INSET = 15;
  const availableHeight = chartHeight - LEGEND_HEIGHT_INSET;
  if (estimatedHeight > availableHeight) {
    return {
      fontSize,
      textOverflow,
      showTooltip,
      legendType: 'scroll',
      legendHeight: availableHeight,
    };
  }

  return { fontSize, textOverflow, showTooltip, legendType: 'plain' };
}

export const buildLegendOptions = (
  options: any,
  formData: any,
  addedSeries: any,
  chartWidth = 0,
  chartHeight = 0,
  showOthersInLegend = true,
  totalsRank: TotalsRank | null = null,
): {
  legend: any;
  customLegend: CustomLegendInfo | null;
  estimatedLegendHeight: number | null;
  estimatedLegendWidth: number | null;
} => {
  const base = [...(options.legend?.data ?? [])];
  // Others добавляется после ограничения серий и не занимает место в лимите.
  const limitedBase =
    (formData.factLimitBy ?? formData.fact_limit_by) === 'dimensions'
      ? applyFactLimitsToTableData(base, formData, totalsRank)
      : base;
  const withOthers =
    addedSeries && showOthersInLegend
      ? [...limitedBase, OTHERS_SERIES_NAME]
      : limitedBase;

  const data = formData.reverseLegend ? withOthers.reverse() : withOthers;

  const isTopBottom =
    formData.legendOrientation === 'top' ||
    formData.legendOrientation === 'bottom';
  const legendMaxHeightPct =
    formData.legendMaxHeight != null ? Number(formData.legendMaxHeight) : 20; // default 20% for charts saved before this setting existed
  const legendMaxHeight =
    chartHeight > 0 && legendMaxHeightPct > 0
      ? chartHeight * (legendMaxHeightPct / 100)
      : null;

  const legendMinFontSize = formData.legendMinFontSize
    ? Number(formData.legendMinFontSize)
    : 10;
  const initialFontSize =
    options.legend?.textStyle?.fontSize || formData.legendFontSize || 12;

  const legendMaxWidthPct =
    formData.legendMaxWidth != null ? Number(formData.legendMaxWidth) : 50; // default 50% for charts saved before this setting existed
  const legendMaxWidth =
    chartWidth > 0 && legendMaxWidthPct > 0
      ? chartWidth * (legendMaxWidthPct / 100)
      : null;

  let adaptiveOverrides: Record<string, any> = {};
  let customLegend: CustomLegendInfo | null = null;
  let estimatedLegendHeight: number | null = null;
  let estimatedLegendWidth: number | null = null;

  const isLegendReserved = formData.showLegend === LegendMode.Reserved;

  if (
    isTopBottom &&
    legendMaxHeight &&
    chartWidth > 0 &&
    options.legend?.show !== false
  ) {
    // Top/bottom legends always use the custom React DOM legend component.
    // Font-size selection (initialFontSize → minFontSize) and pagination are
    // handled inside CustomLegend via real DOM measurements — no JS estimation.
    customLegend = {
      allData: data,
      maxHeight: legendMaxHeight,
      fontSize: initialFontSize,
      minFontSize: legendMinFontSize,
      orientation: formData.legendOrientation as 'top' | 'bottom',
      formatter:
        typeof options.legend?.formatter === 'function'
          ? options.legend.formatter
          : undefined,
      reserved: isLegendReserved,
    };
    // The legend lives outside the ECharts canvas in a flex wrapper, so the
    // grid must not reserve space for it.  Setting estimatedLegendHeight = 0
    // makes applyCustomSettings cancel the reservation baked in by transformProps:
    //   grid.top = current − LEGEND_GRID_RESERVE + 0 = base_grid_top
    estimatedLegendHeight = 0;
    // Hide the ECharts built-in legend entirely.
    adaptiveOverrides = { show: false };
  } else if (
    !isTopBottom &&
    legendMaxWidth &&
    chartHeight > 0 &&
    options.legend?.show !== false
  ) {
    // Left/right legends use the custom React DOM legend component, like
    // top/bottom.  Width-driven font shrink (initialFontSize → minFontSize),
    // label wrapping/truncation and pagination are handled inside CustomLegend
    // via real DOM measurements — no JS estimation.
    customLegend = {
      allData: data,
      maxWidth: legendMaxWidth,
      fontSize: initialFontSize,
      minFontSize: legendMinFontSize,
      orientation: formData.legendOrientation as 'left' | 'right',
      formatter:
        typeof options.legend?.formatter === 'function'
          ? options.legend.formatter
          : undefined,
      reserved: isLegendReserved,
      fillFromEnd: !!formData.reverseLegend,
    };
    // The legend lives outside the ECharts canvas in a flex wrapper, so the
    // grid (and pie series) must not reserve space for it.  Setting
    // estimatedLegendWidth = 0 makes applyCustomSettings cancel the
    // reservation baked in by transformProps.
    estimatedLegendWidth = 0;
    // Hide the ECharts built-in legend entirely.
    adaptiveOverrides = { show: false };
  } else if (!isTopBottom && legendMaxWidth && chartHeight > 0) {
    // Hidden left/right legend: keep the legacy estimation path so the grid
    // math stays byte-for-byte identical.
    const legendFormatter =
      typeof options.legend?.formatter === 'function'
        ? options.legend.formatter
        : null;
    const dataForEstimation = legendFormatter
      ? data.map((name: string) => legendFormatter(name))
      : data;
    const { fontSize, textOverflow, showTooltip, legendType, legendHeight } =
      computeLegendVerticalAdaptiveProps(
        dataForEstimation,
        chartHeight,
        legendMaxWidth,
        initialFontSize,
        legendMinFontSize,
      );
    const availableTextWidth =
      legendMaxWidth - LEGEND_ICON_WIDTH - LEGEND_ITEM_GAP;
    adaptiveOverrides = {
      type: legendType,
      width: legendMaxWidth,
      textStyle: {
        ...options.legend?.textStyle,
        fontSize,
        ...(textOverflow !== 'none'
          ? { width: availableTextWidth, overflow: textOverflow }
          : {}),
      },
      ...(showTooltip
        ? {
            tooltip: {
              show: true,
              formatter: (params: any) => {
                const name =
                  typeof params === 'string' ? params : params?.name ?? '';
                const fn = options.legend?.formatter;
                if (typeof fn === 'function') return fn(name);
                return name;
              },
            },
          }
        : {}),
      ...(legendType === 'scroll' && legendHeight
        ? { height: legendHeight }
        : {}),
    };
    // Expose legend pixel width so applyCustomSettings can adjust grid.left/right.
    estimatedLegendWidth = legendMaxWidth;
  }

  const legend = {
    ...options.legend,
    selector: formData.showLegendButtons ? options.legend?.selector : false,
    ...(formData.dropLegendSelectors
      ? {
          pageFormatter: () => '',
          pageIconSize: 0,
          pageTextStyle: { fontSize: 0 },
          selectorButtonGap: 0,
          selectorItemGapP: 0,
        }
      : {}),
    ...adaptiveOverrides,
    data,
  };

  return { legend, customLegend, estimatedLegendHeight, estimatedLegendWidth };
};

const DATA_SERIES_TYPES = new Set(['bar', 'line', 'scatter']);

export type FactLimitBy =
  | 'axis'
  | 'dimensions'
  | 'axis_level_1'
  | 'axis_level_2';

export const getFactLimit = (formData: any): number | null => {
  const enabled =
    formData.factLimitsEnabled ?? formData.fact_limits_enabled ?? false;
  if (!enabled) {
    return null;
  }
  const limit = Number(formData.factLimit ?? formData.fact_limit);
  if (!Number.isFinite(limit) || limit <= 0) {
    return null;
  }
  return limit;
};

// totalsRank / recordTotalsRank — закрепление 100% рынка/продукта
// (totalsPinning): они всегда проходят лимит и занимают первые из N мест.
// Без них лимит — прежний позиционный срез.
export const applyFactLimitsToTableData = (
  data: any[] | undefined,
  formData: any,
  totalsRank: TotalsRank | null = null,
): any[] => {
  const limit = getFactLimit(formData);
  if (!limit || !Array.isArray(data)) {
    return data || [];
  }
  return limitKeepingTotals(data, limit, totalsRank);
};

export const applyFactLimitsToPivotRows = (
  data: any[],
  limit: number | null | undefined,
  groupbyRowKeys: string[] = [],
  recordTotalsRank: ((record: any) => number) | null = null,
): any[] => {
  if (!limit || limit <= 0 || !data?.length) {
    return data || [];
  }

  if (!groupbyRowKeys.length) {
    return limitKeepingTotals(data, limit, recordTotalsRank);
  }

  const getRowKey = (record: any) =>
    groupbyRowKeys.map(key => String(record?.[key] ?? '')).join('\0');

  const firstRecordByRowKey = new Map<string, any>();
  for (const record of data) {
    const rowKey = getRowKey(record);
    if (!firstRecordByRowKey.has(rowKey)) {
      firstRecordByRowKey.set(rowKey, record);
    }
  }

  const allowedRowKeys = new Set<string>(
    limitKeepingTotals(
      [...firstRecordByRowKey.keys()],
      limit,
      recordTotalsRank
        ? rowKey => recordTotalsRank(firstRecordByRowKey.get(rowKey))
        : null,
    ),
  );

  return data.filter(record => allowedRowKeys.has(getRowKey(record)));
};

const isDataSeries = (series: any) =>
  DATA_SERIES_TYPES.has(series?.type as string);

const getCategoryAxis = (options: any, isHorizontal: boolean) => {
  const axisKey = isHorizontal ? 'yAxis' : 'xAxis';
  const axis = options[axisKey];
  return Array.isArray(axis) ? axis[0] : axis;
};

const setCategoryAxisData = (
  options: any,
  isHorizontal: boolean,
  data: any[],
) => {
  const axisKey = isHorizontal ? 'yAxis' : 'xAxis';
  const axis = options[axisKey];
  if (Array.isArray(axis)) {
    return {
      ...options,
      [axisKey]: axis.map((entry: any, index: number) =>
        index === 0 ? { ...entry, data } : entry,
      ),
    };
  }
  return {
    ...options,
    [axisKey]: { ...axis, data },
  };
};

const filterSeriesDataByIndices = (
  series: any[],
  keptIndices: Set<number>,
): any[] => {
  const sortedKept = [...keptIndices].sort((a, b) => a - b);
  const indexMap = new Map(
    sortedKept.map((oldIdx, newIdx) => [oldIdx, newIdx]),
  );

  return series.map(entry => ({
    ...entry,
    data: entry.data
      ?.filter((point: any) => {
        const values = getDatumValueArray(point);
        return values && keptIndices.has(values[0]);
      })
      .map((point: any) => {
        const values = getDatumValueArray(point);
        if (!values) {
          return point;
        }
        const newIdx = indexMap.get(values[0]);
        if (newIdx === undefined) {
          return point;
        }
        if (Array.isArray(point)) {
          return [newIdx, values[1]];
        }
        return {
          ...point,
          value: [newIdx, values[1]],
        };
      }),
  }));
};

const isOthersSeries = (entry: any) => entry?.name === OTHERS_SERIES_NAME;

// Служебные поля опций (не уходят в ECharts, их снимает applyCustomSettings):
// при подменённой оси transformProps кладёт исходные значения оси по позициям
// категорий и отмечает, что точки серий адресуют категорию индексом
export const AXIS_ORIGINAL_VALUES = '__axisOriginalValues';
export const AXIS_POINTS_BY_INDEX = '__axisPointsByIndex';

const limitSeriesByDimensions = (
  series: any[],
  limit: number,
  totalsRank: TotalsRank | null = null,
) => {
  if (totalsRank) {
    // "Others" не занимает места и не отбрасывается — как и без закрепления
    const keptSeries = new Set(
      limitKeepingTotals(
        series.filter(entry => isDataSeries(entry) && !isOthersSeries(entry)),
        limit,
        entry => totalsRank(entry?.name),
      ),
    );
    return series.filter(
      entry =>
        !isDataSeries(entry) || isOthersSeries(entry) || keptSeries.has(entry),
    );
  }
  let kept = 0;
  return series.filter(entry => {
    // "Others" is the remainder of the dimensions, not one of them: it neither
    // consumes a slot nor gets dropped
    if (!isDataSeries(entry) || isOthersSeries(entry)) {
      return true;
    }
    if (kept < limit) {
      kept += 1;
      return true;
    }
    return false;
  });
};

const limitPieSeries = (series: any[], limit: number) =>
  series.map(entry => {
    if (entry?.type !== 'pie' || !Array.isArray(entry.data)) {
      return entry;
    }
    // appendPieOthersData appends the "Others" slice last, so a plain slice
    // would drop it before the real dimensions are exhausted
    const others = entry.data.filter(isOthersSeries);
    const dimensions = entry.data.filter(
      (datum: any) => !isOthersSeries(datum),
    );
    return {
      ...entry,
      data: [...dimensions.slice(0, limit), ...others],
    };
  });

const limitByAxis = (
  options: any,
  formData: any,
  limit: number,
  totalsRank: TotalsRank | null = null,
) => {
  const isHorizontal = formData.orientation === 'horizontal';
  const axisValueIndex = isHorizontal ? 1 : 0;
  const categoryAxis = getCategoryAxis(options, isHorizontal);
  const axisLabels = categoryAxis?.data;

  let result = options;

  if (Array.isArray(axisLabels) && axisLabels.length > 0) {
    // При подменённой оси (x_axis_substitute) на оси — значения подменной
    // колонки: 100% опознаём по исходным значениям оси из AXIS_ORIGINAL_VALUES,
    // а точки серий адресуют категорию индексом (AXIS_POINTS_BY_INDEX)
    const originalValues: unknown[] | undefined = options[AXIS_ORIGINAL_VALUES];
    const pointsByIndex = Boolean(options[AXIS_POINTS_BY_INDEX]);
    const keptPositions = limitIndicesKeepingTotals(
      axisLabels.length,
      limit,
      totalsRank
        ? index =>
            totalsRank(
              originalValues
                ? [axisLabels[index], originalValues[index]]
                : axisLabels[index],
            )
        : null,
    );
    const allowedLabels = keptPositions.map(index => axisLabels[index]);
    const allowed = new Set(allowedLabels);
    const newPositionByOld = new Map(
      keptPositions.map((oldIndex, newIndex) => [oldIndex, newIndex]),
    );
    const limitPoint = (point: any) => {
      const values = getDatumValueArray(point);
      if (!values) {
        return point;
      }
      const axisValue = values[axisValueIndex];
      if (!pointsByIndex || typeof axisValue !== 'number') {
        return allowed.has(axisValue) ? point : null;
      }
      const newIndex = newPositionByOld.get(axisValue);
      if (newIndex === undefined) {
        return null;
      }
      const nextValues = [...values];
      nextValues[axisValueIndex] = newIndex;
      return Array.isArray(point)
        ? nextValues
        : { ...point, value: nextValues };
    };
    result = setCategoryAxisData(result, isHorizontal, allowedLabels);
    result = {
      ...result,
      ...(originalValues
        ? {
            [AXIS_ORIGINAL_VALUES]: keptPositions.map(
              index => originalValues[index],
            ),
          }
        : {}),
      series: result.series.map((entry: any) => ({
        ...entry,
        data: entry.data
          ?.map(limitPoint)
          .filter((point: any) => point !== null),
      })),
    };
    return result;
  }

  if (totalsRank) {
    return {
      ...result,
      series: result.series.map((entry: any) => {
        if (!Array.isArray(entry.data)) {
          return entry;
        }
        const kept = new Set(
          limitIndicesKeepingTotals(entry.data.length, limit, index => {
            const values = getDatumValueArray(entry.data[index]);
            return values ? totalsRank(values[axisValueIndex]) : -1;
          }),
        );
        return {
          ...entry,
          data: entry.data.filter((_point: any, index: number) =>
            kept.has(index),
          ),
        };
      }),
    };
  }

  result = {
    ...result,
    series: result.series.map((entry: any) => ({
      ...entry,
      data: entry.data?.filter((point: any, index: number) => index < limit),
    })),
  };

  return result;
};

const limitCustomBarByAxisLevel = (
  options: any,
  level: 'axis_level_1' | 'axis_level_2',
  limit: number,
  totalsRank: TotalsRank | null = null,
) => {
  const xAxes = options.xAxis;
  if (!Array.isArray(xAxes) || xAxes.length < 2) {
    return limitByAxis(options, { orientation: 'vertical' }, limit, totalsRank);
  }

  const [axis0, axis1] = xAxes;
  const axis0Data = axis0?.data || [];
  const axis1Data = axis1?.data || [];
  const level2Count = axis1Data.length || 1;
  const level1Count =
    level2Count > 0 ? axis0Data.length / level2Count : axis0Data.length;
  const totalPoints = axis0Data.length;
  const keptIndices = new Set<number>();

  // с закреплением 100% отбираем позиции уровней через limitIndicesKeepingTotals,
  // без него — прежние «первые N» на уровне
  const level1OriginalValues: unknown[] | undefined =
    options[AXIS_ORIGINAL_VALUES];
  const keptLevel1 = totalsRank
    ? new Set(
        limitIndicesKeepingTotals(Math.ceil(level1Count), limit, index =>
          totalsRank(
            level1OriginalValues
              ? [axis0Data[index], level1OriginalValues[index]]
              : axis0Data[index],
          ),
        ),
      )
    : null;
  const keptLevel2 = totalsRank
    ? new Set(
        limitIndicesKeepingTotals(axis1Data.length, limit, index =>
          totalsRank(axis1Data[index]),
        ),
      )
    : null;

  for (let i = 0; i < totalPoints; i += 1) {
    const idx1 = i % level1Count;
    const idx2 = Math.floor(i / level1Count);
    if (
      level === 'axis_level_1' &&
      (keptLevel1 ? keptLevel1.has(idx1) : idx1 < limit)
    ) {
      keptIndices.add(i);
    }
    if (
      level === 'axis_level_2' &&
      (keptLevel2 ? keptLevel2.has(idx2) : idx2 < limit)
    ) {
      keptIndices.add(i);
    }
  }

  const sortedKept = [...keptIndices].sort((a, b) => a - b);
  const newAxis0Data = sortedKept.map(i => axis0Data[i]);
  const remainingLevel2Indices = [
    ...new Set(sortedKept.map(i => Math.floor(i / level1Count))),
  ].sort((a, b) => a - b);
  const newAxis1Data = remainingLevel2Indices.map(i => axis1Data[i]);

  return {
    ...options,
    xAxis: [
      { ...axis0, data: newAxis0Data },
      { ...axis1, data: newAxis1Data },
    ],
    series: filterSeriesDataByIndices(options.series, keptIndices),
  };
};

const syncLegendWithSeries = (options: any) => {
  if (!options.legend || !Array.isArray(options.series)) {
    return options;
  }
  const seriesNames = options.series
    .filter(isDataSeries)
    .map((entry: any) => entry.name)
    .filter(Boolean);
  if (!seriesNames.length) {
    return options;
  }
  return {
    ...options,
    legend: {
      ...options.legend,
      data: seriesNames,
    },
  };
};

const syncPieLegend = (options: any) => {
  const pieSeries = options.series?.find((entry: any) => entry?.type === 'pie');
  if (!pieSeries || !options.legend) {
    return options;
  }
  const legendData = (pieSeries.data || [])
    .map((entry: any) => entry?.name)
    .filter(Boolean);
  if (!legendData.length) {
    return options;
  }
  return {
    ...options,
    legend: {
      ...options.legend,
      data: legendData,
    },
  };
};

export const applyFactLimitsToOptions = (
  options: any,
  formData: any,
  totalsRank: TotalsRank | null = null,
) => {
  // Лимит уже мог примениться к сериям перед расчётом Others либо к строкам
  // оси в extractSeries. Повторный отбор пропускаем независимо от того,
  // сохраняют ли отдельные функции ограничения прежний результат.
  if (options.__factLimitApplied) {
    return options;
  }

  const limit = getFactLimit(formData);
  if (!limit) {
    return options;
  }

  const { vizType } = formData;
  const isPie = vizType === 'pie';
  const isCustomBar = vizType === 'bar-custom-stack';
  const limitBy: FactLimitBy =
    formData.factLimitBy || formData.fact_limit_by || 'axis';

  if (isPie) {
    return syncPieLegend({
      ...options,
      series: limitPieSeries(options.series, limit),
    });
  }

  if (isCustomBar) {
    if (limitBy === 'dimensions') {
      return syncLegendWithSeries({
        ...options,
        series: limitSeriesByDimensions(options.series, limit, totalsRank),
      });
    }
    if (limitBy === 'axis_level_1' || limitBy === 'axis_level_2') {
      return limitCustomBarByAxisLevel(options, limitBy, limit, totalsRank);
    }
    return limitByAxis(options, formData, limit, totalsRank);
  }

  if (limitBy === 'dimensions') {
    return syncLegendWithSeries({
      ...options,
      series: limitSeriesByDimensions(options.series, limit, totalsRank),
    });
  }

  return limitByAxis(options, formData, limit, totalsRank);
};

// --- Series processing ---

export const buildSeries = (
  options: any,
  formData: any,
  addedSeries: any,
  isPie: boolean,
  othersData: any[],
  thresholdLimit: number,
) => {
  if (formData.vizType === 'bubble-custom') {
    return options.series;
  }

  const baseSeries =
    addedSeries && !isPie ? [...options.series, addedSeries] : options.series;

  return baseSeries
    .map((series: any) => {
      if (isPie && formData.addOthersInResult) {
        return appendPieOthersData(series, othersData, thresholdLimit);
      }
      return series;
    })
    .map((series: any) => ({
      ...series,
      data: series?.data?.map((data: any) =>
        formatDataLabel(data, formData, series),
      ),
    }));
};
