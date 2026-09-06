import { CurrencyFormatter } from '../currency-format';
import { getNumberFormatter } from '../number-format';

export function computeDynamicYAxisMin(
  series: { name?: any; data?: unknown }[],
  yValueIndex: number,
  seriesFilter?: (name: string) => boolean,
): number | undefined {
  let globalMin: number | undefined;
  const filtered = seriesFilter
    ? series.filter(s => seriesFilter(String(s.name || '')))
    : series;
  filtered.forEach(s => {
    if (!Array.isArray(s.data)) return;
    (s.data as unknown[]).forEach(point => {
      if (Array.isArray(point)) {
        const val = point[yValueIndex];
        if (typeof val === 'number' && Number.isFinite(val)) {
          if (globalMin === undefined || val < globalMin) globalMin = val;
        }
      }
    });
  });
  if (globalMin === undefined) return undefined;
  return globalMin - Math.abs(globalMin) * 0.1;
}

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

  if (lines.length <= maxLines) {
    return lines.join('\n');
  }

  const capped = lines.slice(0, maxLines);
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

export const getDatumValueArray = (datum: any): any[] | null => {
  if (Array.isArray(datum)) {
    return datum;
  }
  if (datum && Array.isArray(datum.value)) {
    return datum.value;
  }
  return null;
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

// --- Formatters ---

export const getTotalValueFormatter = (formData: any) => {
  const { yAxisFormat, currencyFormat } = formData;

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

  return {
    value: data,
    label: {
      ...series.label,
      show: isNull ? false : series?.label?.show,
      color: isOthers ? 'rgba(0,0,0,1)' : series.label?.color,
      position: getLabelPosition(formData, series),
    },
  };
};

// --- "Others" series builders ---

export const buildBarOthersSeries = (
  foundBarSeries: any,
  othersData: any[],
  options: any,
  formData: any,
  thresholdLimit: number,
) => {
  const isHorizontal = formData.orientation === 'horizontal';

  return {
    ...(foundBarSeries || {}),
    id: OTHERS_SERIES_NAME,
    name: OTHERS_SERIES_NAME,
    data: othersData.map((item: any, index: number) => {
      const dataSum = options.series
        .filter((s: any) => s.type === 'bar')
        .reduce(
          (acc: number, curr: any) =>
            acc + (curr.data[index]?.[isHorizontal ? 0 : 1] || 0),
          0,
        );
      const axisValue = item[formData.xAxis?.label || formData.xAxis];
      const othersValue = extractNumericValue(item);
      const othersPercentage = (othersValue - dataSum) / (dataSum / 100);
      const showValue = Math.abs(othersPercentage) >= thresholdLimit;
      const value = showValue ? othersValue - dataSum : null;

      return isHorizontal ? [value, axisValue] : [axisValue, value];
    }),
    itemStyle: OTHERS_ITEM_STYLE,
  };
};

export const appendPieOthersData = (
  series: any,
  othersData: any[],
  thresholdLimit: number,
) => {
  const seriesValue = series.data.reduce(
    (acc: number, curr: any) => acc + curr.value,
    0,
  );
  const othersValue = othersData.reduce(
    (acc: number, curr: any) => acc + extractNumericValue(curr),
    0,
  );
  const othersPercentage = (othersValue - seriesValue) / (othersValue / 100);
  const showValue = Math.abs(othersPercentage) >= thresholdLimit;
  const value = showValue ? othersValue - seriesValue : null;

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
) => {
  const axisIndex = isHorizontal ? 1 : 0;
  const valueIndex = isHorizontal ? 0 : 1;
  const barSeries = series.filter(item => item?.type === 'bar');
  const othersSeries = series.find(item => item?.name === OTHERS_SERIES_NAME);

  if (!othersSeries?.data?.length) {
    return series;
  }

  const othersByAxisKey: Record<string, number> = {};
  othersSeries.data.forEach((datum: any) => {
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
            },
          ];
        },
      );

      const isNegativeSeries = markPointData.some(
        (p: any) => typeof p.value === 'number' && p.value < 0,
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
            position: isHorizontal
              ? isNegativeSeries
                ? 'left'
                : 'right'
              : isNegativeSeries
                ? 'bottom'
                : 'top',
            distance: 6,
            fontSize: seriesItem?.label?.fontSize || 11,
            formatter: (params: { value: number }) =>
              `${totalValueFormatter(params.value)}`,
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
 * legend for top/bottom orientation.  Always produced for top/bottom legends.
 *
 * Font-size selection is handled entirely in the DOM via CustomLegend:
 * it starts at `fontSize`, shrinks toward `minFontSize` until items fit in
 * one page, then paginates if they still don't fit.
 */
export type CustomLegendInfo = {
  allData: string[];
  /** Exact pixel height the legend must occupy (= chartHeight × legendMaxHeight%). */
  maxHeight: number;
  /** Initial (maximum) font size — CustomLegend shrinks down to minFontSize as needed. */
  fontSize: number;
  minFontSize: number;
  orientation: 'top' | 'bottom';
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
): {
  legend: any;
  customLegend: CustomLegendInfo | null;
  estimatedLegendHeight: number | null;
  estimatedLegendWidth: number | null;
} => {
  const base = addedSeries
    ? [...(options.legend?.data ?? []), OTHERS_SERIES_NAME]
    : [...(options.legend?.data ?? [])];
  const data = formData.reverseLegend ? base.reverse() : base;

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

  if (isTopBottom && legendMaxHeight && chartWidth > 0 && options.legend?.show !== false) {
    // Top/bottom legends always use the custom React DOM legend component.
    // Font-size selection (initialFontSize → minFontSize) and pagination are
    // handled inside CustomLegend via real DOM measurements — no JS estimation.
    customLegend = {
      allData: data,
      maxHeight: legendMaxHeight,
      fontSize: initialFontSize,
      minFontSize: legendMinFontSize,
      orientation: formData.legendOrientation as 'top' | 'bottom',
    };
    // The legend lives outside the ECharts canvas in a flex wrapper, so the
    // grid must not reserve space for it.  Setting estimatedLegendHeight = 0
    // makes applyCustomSettings cancel the reservation baked in by transformProps:
    //   grid.top = current − LEGEND_GRID_RESERVE + 0 = base_grid_top
    estimatedLegendHeight = 0;
    // Hide the ECharts built-in legend entirely.
    adaptiveOverrides = { show: false };
  } else if (!isTopBottom && legendMaxWidth && chartHeight > 0) {
    const { fontSize, textOverflow, showTooltip, legendType, legendHeight } =
      computeLegendVerticalAdaptiveProps(
        data,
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

/* eslint-disable @typescript-eslint/no-unused-vars -- сигнатуры заглушек повторяют вызовы */
// Четыре хелпера ниже вызываются из applyCustomSettings, но их реализация в
// репозиторий не попала. Заглушки держат поведение «функция выключена»: лимиты
// фактов и динамические границы оси не применяются, серия «Прочие» в легенде
// не показывается. TODO: заменить реальными реализациями (нужны
// hasVisiblePieOthers, hasVisibleBarOthers, applyFactLimitsToOptions,
// applyDynamicAxisBounds) от автора рефакторинга цветов.
export const hasVisiblePieOthers = (
  _series: any,
  _othersData: any,
  _thresholdLimit: number,
): boolean => false;
export const hasVisibleBarOthers = (
  _addedSeries: any,
  _horizontal: boolean,
): boolean => false;
export const applyFactLimitsToOptions = (options: any, _formData: any) =>
  options;
export const applyDynamicAxisBounds = (options: any, _bounds: any) => options;
/* eslint-enable @typescript-eslint/no-unused-vars */
