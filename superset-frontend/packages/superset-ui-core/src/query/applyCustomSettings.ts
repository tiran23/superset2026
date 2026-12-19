import { applyEntityColorBinding } from './applyEntityColorBinding';
import {
  AXIS_ORIGINAL_VALUES,
  AXIS_POINTS_BY_INDEX,
  adjustChartTotalsForOthers,
  applyDynamicAxisBounds,
  applyFactLimitsToOptions,
  buildBarOthersSeries,
  buildLegendOptions,
  buildSeries,
  expandValueAxisMinForOutsideLabels,
  formAxis,
  getDatumValueArray,
  getFactLimit,
  getScaleType,
  getXAxisScaleTypeOptions,
  hasVisibleBarOthers,
  hasVisiblePieOthers,
} from './customSettingsHelpers';
import { createTotalsMatcher } from '../utils';
import { getEchartLabelColor, isLabelColorListed } from './getEchartLabelColor';

const DEFAULT_COLOR = '#262626';

export const applyCustomSettings = (
  initialOptions: any = {},
  formData: any = {},
  chartProps: any = {},
) => {
  // 100% рынок/продукт проходят факт-лимит и занимают первые из N мест
  const totalsRank =
    createTotalsMatcher({ formData: chartProps.rawFormData ?? formData })
      ?.rank ?? null;
  const isPie = formData.vizType === 'pie';
  const limitDimensionsBeforeOthers = Boolean(
    formData.addOthersInResult &&
      (formData.vizType === 'echarts_timeseries_bar' ||
        formData.vizType === 'mixed_timeseries' ||
        formData.vizType === 'bar-custom-stack') &&
      (formData.factLimitBy ?? formData.fact_limit_by) === 'dimensions' &&
      getFactLimit(formData),
  );
  const limitMixedDimensionsBeforeOthers =
    limitDimensionsBeforeOthers && formData.vizType === 'mixed_timeseries';
  const limitBeforeOthers =
    limitDimensionsBeforeOthers ||
    Boolean(isPie && formData.addOthersInResult && getFactLimit(formData));
  // Ограничиваем сегменты и серии до расчёта Others, чтобы исключённые значения вошли в остаток.
  const options = limitBeforeOthers
    ? {
        ...applyFactLimitsToOptions(initialOptions, formData, totalsRank),
        __factLimitApplied: true,
      }
    : initialOptions;
  // Сохраняем исходный bar-набор mixed, даже если лимит удалил все его серии.
  const foundBarSeries = (
    limitMixedDimensionsBeforeOthers ? initialOptions : options
  ).series.find((series: any) => series.type === 'bar');
  const isOthersQuery = (series: any) =>
    (series.queryIndex ?? 0) === (foundBarSeries?.queryIndex ?? 0);

  const thresholdLimit = +formData.othersThresholdLimit || 0;
  const othersData =
    chartProps.queriesData[foundBarSeries?.queryIndex || 0]?.othersData;

  const addedSeries =
    formData?.addOthersInResult &&
    (!limitMixedDimensionsBeforeOthers || foundBarSeries)
      ? buildBarOthersSeries(
          foundBarSeries,
          othersData,
          // Остаток mixed относится только к первому исходному bar-запросу.
          limitMixedDimensionsBeforeOthers
            ? { ...options, series: options.series.filter(isOthersQuery) }
            : options,
          formData,
          thresholdLimit,
        )
      : undefined;

  const { width: chartWidth = 0, height: chartHeight = 0 } = chartProps;
  const widthPercentage = chartWidth / 100 || 10;

  // Grid consumed by the axis auto-formatter
  let adjustedGrid: any = options.grid;
  // Filled in after the plot width is known. Read by the auto-formatter.
  let scaleType: 'full' | 'half' | 'normal' = 'normal';

  // Number of category slots for the auto-scale rotation decision. Datums may
  // be plain arrays or {value: [...]} objects; unset orientation means vertical.
  const categoryIndex = formData.orientation === 'horizontal' ? 1 : 0;
  const categoryAxisRaw =
    formData.orientation === 'horizontal' ? options.yAxis : options.xAxis;
  const categoryAxisData = (
    Array.isArray(categoryAxisRaw) ? categoryAxisRaw[0] : categoryAxisRaw
  )?.data;
  const categories = new Set(
    (options.series?.[0]?.data || [])
      .map((item: any) => getDatumValueArray(item)?.[categoryIndex])
      .filter((value: any) => value !== undefined),
  );
  const dataLength =
    categories.size ||
    (Array.isArray(categoryAxisData) ? categoryAxisData.length : 0);

  const symbolWidthY =
    (+formData.yAxisLabelFontSize || options.yAxis?.axisLabel?.fontSize || 12) /
    3;
  const symbolWidthX =
    (+formData.xAxisLabelFontSize || options.xAxis?.axisLabel?.fontSize || 12) /
    3;

  const maxSymbolsCountY = formData.useXaxisNameTruncate
    ? (+formData.maxXaxisNameLength * widthPercentage || 10) / symbolWidthY
    : 12;
  const maxSymbolsCountX = formData.useXaxisNameTruncate
    ? (+formData.maxXaxisNameLength * widthPercentage || 10) / symbolWidthX
    : 12;

  const yAxisConfig = {
    showAxis: formData.showYAxis,
    showSplitLine: formData.showSplitLineY,
    marginKey: 'yAxisMargin',
    defaultMargin: 8,
    useTruncate: formData.useYaxisNameTruncate,
    maxNameLength: +formData.maxYaxisNameLength,
    useAutoFormatter: formData.useYaxisAutoFormatter,
    autoFormatterLinesCount: formData.yAxisAutoFormatterLinesCount,
    labelFontSize: +formData.yAxisLabelFontSize,
    showAllValues: formData.showAllYAxisValues,
    maxSymbolsCount: maxSymbolsCountY,
  };

  const showOthersInLegend = formData?.addOthersInResult
    ? isPie
      ? hasVisiblePieOthers(options.series, othersData, thresholdLimit)
      : hasVisibleBarOthers(addedSeries, formData.orientation === 'horizontal')
    : false;

  const { legend, customLegend, estimatedLegendHeight, estimatedLegendWidth } =
    buildLegendOptions(
      options,
      formData,
      addedSeries,
      chartWidth,
      chartHeight,
      showOthersInLegend,
      totalsRank,
    );

  // A custom left/right legend lives outside the ECharts canvas: Echart.tsx
  // shrinks the canvas to (width − maxWidth). All width-driven autoformatter
  // math below must start from the canvas width, not the full chart width
  const sideLegendWidth =
    customLegend &&
    (customLegend.orientation === 'left' ||
      customLegend.orientation === 'right')
      ? customLegend.maxWidth ?? 0
      : 0;
  const canvasWidth = Math.max(0, chartWidth - sideLegendWidth);

  const PRIMARY_AXIS_WIDTH_COEF = 0.55; // коэффициент для первой оси
  const SECONDARY_AXIS_WIDTH_COEF = 0.5; // коэффициент для вторичной оси
  const EXTRA_PADDING_PX = 0; // дополнительный запас сверх grid.left/right
  const LABEL_SIDE_PADDING_PX = 8;
  const MIN_AUTO_SYMBOLS = 4; // минимальное кол-во символов

  const resolveGridPadding = (raw: unknown): number => {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (trimmed.endsWith('%')) {
        const pct = parseFloat(trimmed);
        return Number.isFinite(pct) ? (canvasWidth * pct) / 100 : 0;
      }
      const num = parseFloat(trimmed);
      return Number.isFinite(num) ? num : 0;
    }
    return 0;
  };

  const computeHorizontalGridPadding = (): number => {
    const grids = Array.isArray(adjustedGrid)
      ? adjustedGrid
      : adjustedGrid
        ? [adjustedGrid]
        : [];

    if (!grids.length) return 0;

    return grids.reduce((acc: number, g: any) => {
      const left = resolveGridPadding(g?.left);
      const right = resolveGridPadding(g?.right);
      return Math.max(acc, left + right);
    }, 0);
  };

  const getPerAxisMaxSymbols = (
    axis: any,
    fallback: number,
    symbolWidth: number,
    axisIndex: number,
    axisCount: number,
    // Per-category slot is the wrong budget when ticks may be skipped, or when
    // auto-scale rotates labels: "W 2025 01" then collapses to "W…" on one line.
    keepReadable: boolean,
  ) => {
    let axisLength = Array.isArray(axis?.data) ? axis.data.length : 0;
    if (!Array.isArray(axis?.data) && axis?.type === 'category') {
      axisLength = new Set(
        options.series
          .filter((series: any) => (series.xAxisIndex ?? 0) === axisIndex)
          .flatMap((series: any) =>
            (series.data || []).map(
              (item: any) => getDatumValueArray(item)?.[0],
            ),
          )
          .filter((value: any) => value !== undefined),
      ).size;
    }
    if (!axisLength || !chartWidth || !symbolWidth) return fallback;

    const gridPadding = computeHorizontalGridPadding();
    const effectiveWidth = Math.max(
      0,
      canvasWidth - gridPadding - EXTRA_PADDING_PX,
    );
    const widthPerLabel = effectiveWidth / axisLength;

    const isSecondary = axisCount > 1 && axisIndex > 0;
    const coef = isSecondary
      ? SECONDARY_AXIS_WIDTH_COEF
      : PRIMARY_AXIS_WIDTH_COEF;

    const fitted = Math.max(
      Math.floor(
        (widthPerLabel * coef - LABEL_SIDE_PADDING_PX * 2) / symbolWidth,
      ),
      MIN_AUTO_SYMBOLS,
    );
    return keepReadable ? Math.max(fitted, fallback) : fitted;
  };

  const applyAxisFormat = (
    axis: any,
    config: any,
    symbolWidth: number,
    axisIndex: number,
    axisCount: number,
  ) =>
    formAxis(
      axis,
      formData,
      {
        ...config,
        maxSymbolsCount: getPerAxisMaxSymbols(
          axis,
          config.maxSymbolsCount,
          symbolWidth,
          axisIndex,
          axisCount,
          !config.showAllValues || scaleType !== 'normal',
        ),
      },
      widthPercentage,
    );

  // Replace the legend reserve transformProps baked into the grid with the real
  // pixel size (estimatedLegendWidth/Height). Must run BEFORE the axes are
  // formatted below, because getPerAxisMaxSymbols reads adjustedGrid via
  // computeHorizontalGridPadding to size the auto-formatter's character budget.
  const extraMargin =
    formData.legendMargin != null ? Number(formData.legendMargin) : 0;

  const correctGridForLegend = (grid: any): any => {
    if (!grid) return grid;
    let result = grid;

    // Top/bottom legends: replace the reserve on grid.top/bottom.
    // transformProps passes Number(legendMaxHeight) as effectiveLegendMargin to
    // getChartPadding when legendMaxHeight is set, so we must subtract exactly
    // that value — not the defaultLegendPadding (20) — before adding the estimate.
    if (estimatedLegendHeight !== null) {
      const isTopLegend = formData.legendOrientation === 'top';
      const isBottomLegend = formData.legendOrientation === 'bottom';
      const LEGEND_GRID_RESERVE =
        formData.legendMaxHeight != null
          ? Number(formData.legendMaxHeight) + extraMargin
          : formData.legendMargin != null
            ? Number(formData.legendMargin)
            : 20; // defaultLegendPadding for top/bottom
      const gridKey = isTopLegend ? 'top' : isBottomLegend ? 'bottom' : null;
      if (gridKey) {
        const adjust = (g: any) => {
          const current = typeof g?.[gridKey] === 'number' ? g[gridKey] : null;
          if (current === null) return g;
          return {
            ...g,
            [gridKey]:
              current -
              LEGEND_GRID_RESERVE +
              estimatedLegendHeight +
              extraMargin,
          };
        };
        result = Array.isArray(result) ? result.map(adjust) : adjust(result);
      }
    }

    // Left/right legends: replace the reserve on grid.left/right.
    // transformProps passes Number(legendMaxWidth) as the reservation (raw
    // percent treated as pixels).
    if (estimatedLegendWidth !== null) {
      const isLeftLegend = formData.legendOrientation === 'left';
      const isRightLegend = formData.legendOrientation === 'right';
      const keySide = isLeftLegend ? 'left' : isRightLegend ? 'right' : null;
      if (keySide) {
        const GRID_RESERVE =
          formData.legendMaxWidth != null
            ? Number(formData.legendMaxWidth) + extraMargin
            : formData.legendMargin != null
              ? Number(formData.legendMargin)
              : 170;
        const adjust = (g: any) => {
          const current = typeof g?.[keySide] === 'number' ? g[keySide] : null;
          if (current === null) return g;
          return {
            ...g,
            [keySide]:
              current - GRID_RESERVE + estimatedLegendWidth + extraMargin,
          };
        };
        result = Array.isArray(result) ? result.map(adjust) : adjust(result);
      }
    }

    return result;
  };

  adjustedGrid = correctGridForLegend(options.grid);

  // The auto-scale rotation decision must see the real plot width, not the
  // full canvas. adjustedGrid already carries the side-legend width (baked in
  // by correctGridForLegend above, or the reserve from transformProps), so
  // subtracting the grid padding accounts for both. containLabel additionally
  // reserves space for Y-axis tick labels outside grid.left/right — estimate
  // that gutter from the label font size.
  const Y_AXIS_GUTTER_SYMBOLS = 5; // typical tick label like "12,5k"
  const Y_AXIS_SYMBOL_WIDTH_RATIO = 0.6;
  const yAxisGutter =
    formData.showYAxis === false
      ? 0
      : (Array.isArray(options.yAxis) ? options.yAxis : [options.yAxis])
          .filter((axis: any) => axis && axis.show !== false)
          .reduce(
            (acc: number, axis: any) =>
              acc +
              Y_AXIS_GUTTER_SYMBOLS *
                (+formData.yAxisLabelFontSize ||
                  axis.axisLabel?.fontSize ||
                  12) *
                Y_AXIS_SYMBOL_WIDTH_RATIO +
              (+formData.yAxisMargin || axis.axisLabel?.margin || 8),
            0,
          );
  const scaleWidth = Math.max(
    0,
    canvasWidth - computeHorizontalGridPadding() - yAxisGutter,
  );
  scaleType = getScaleType(scaleWidth, dataLength);
  const xAxisScaleTypeOptions = getXAxisScaleTypeOptions(
    formData.maxXaxisNameLength,
    widthPercentage,
  );

  const xAxisConfig = {
    showAxis: formData.showXAxis,
    showSplitLine: formData.showSplitLineX,
    marginKey: 'xAxisMargin',
    defaultMargin: 0,
    useTruncate: formData.useXaxisNameTruncate,
    maxNameLength: +formData.maxXaxisNameLength,
    useAutoFormatter: formData.useXaxisAutoFormatter,
    autoFormatterLinesCount: formData.xAxisAutoFormatterLinesCount,
    labelFontSize: +formData.xAxisLabelFontSize,
    showAllValues: formData.showAllXAxisValues,
    maxSymbolsCount: maxSymbolsCountX,
    autoScaleOptions: formData.xAxisAutoScale
      ? xAxisScaleTypeOptions[scaleType]
      : undefined,
  };

  const withDefaultColor = (a: any) => ({
    ...a,
    axisLabel: {
      ...(a?.axisLabel || {}),
      color: DEFAULT_COLOR,
    },
  });

  const newOptions: any = {
    ...options,
    grid: adjustedGrid,
    xAxis: Array.isArray(options.xAxis)
      ? options.xAxis.map((a: any, i: number) =>
          applyAxisFormat(
            withDefaultColor(a),
            xAxisConfig,
            symbolWidthX,
            i,
            options.xAxis.length,
          ),
        )
      : applyAxisFormat(
          withDefaultColor(options.xAxis),
          xAxisConfig,
          symbolWidthX,
          0,
          1,
        ),
    yAxis: Array.isArray(options.yAxis)
      ? options.yAxis.map((a: any) =>
          formAxis(withDefaultColor(a), formData, yAxisConfig, widthPercentage),
        )
      : formAxis(
          withDefaultColor(options.yAxis),
          formData,
          yAxisConfig,
          widthPercentage,
        ),
    legend,
    series: buildSeries(
      options,
      formData,
      addedSeries,
      isPie,
      othersData,
      thresholdLimit,
    ).map((series: any) => {
      // исправлен порядок присвоения цвета для лейбла, для выходящих за пределы диаграммы лейблов
      const labelPosition = series.label?.position; //
      const seriesLabelPosition = series.data?.[0]?.label?.position;

      // алгоритм (называемый из коробки)
      if (
        !series.label &&
        typeof labelPosition !== 'string' &&
        typeof seriesLabelPosition !== 'string'
      ) {
        return series;
      }

      const listedLabelColor = () => {
        const barColor = (series.itemStyle?.color ?? DEFAULT_COLOR) as string;

        if (!isLabelColorListed(barColor)) {
          return null;
        }

        return {
          ...series,
          label: {
            ...series.label,
            color: getEchartLabelColor(barColor),
            textBorderColor: barColor.toLowerCase(),
            textBorderWidth: 2,
          },
          emphasis: {
            ...series.emphasis,
            disabled: true,
          },
        };
      };

      if (
        seriesLabelPosition?.includes('inside')
        // ||(labelPosition === 'inside')
        //&& seriesLabelPosition === 'outside') -- пока отказываемся от данной логики
      ) {
        const result = listedLabelColor();

        if (result !== null) return result;
      }

      // иначе выбрасываем как алгоритм посчитал
      return series;
    }),
  };

  // Pie charts: getChartPadding bakes the legend reserve (Number(legendMaxWidth)
  // or the 170 default) directly into the series left/right — the grid has no
  // numeric offset — so replace it with the real legend pixel width here, after
  // the series have been built. (Grid-based charts are handled by adjustedGrid
  // above, before axis formatting.)
  if (estimatedLegendWidth !== null) {
    const isLeftLegend = formData.legendOrientation === 'left';
    const isRightLegend = formData.legendOrientation === 'right';
    const keySide = isLeftLegend ? 'left' : isRightLegend ? 'right' : null;
    if (keySide) {
      const PIE_RESERVE =
        formData.legendMaxWidth != null
          ? Number(formData.legendMaxWidth) + extraMargin
          : formData.legendMargin != null
            ? Number(formData.legendMargin)
            : 170;
      const adjustPieSeries = (s: any) => {
        if (s?.type !== 'pie') return s;
        const current = typeof s[keySide] === 'number' ? s[keySide] : null;
        if (current === null) return s;
        return {
          ...s,
          [keySide]: current - PIE_RESERVE + estimatedLegendWidth + extraMargin,
        };
      };
      newOptions.series = Array.isArray(newOptions.series)
        ? newOptions.series.map(adjustPieSeries)
        : adjustPieSeries(newOptions.series);
    }
  }

  if (customLegend) {
    // Non-ECharts side-channel consumed by Echart.tsx to render a custom
    // React DOM legend component above/below the canvas.
    newOptions.__customLegend = customLegend;
  }

  if (addedSeries && !isPie) {
    newOptions.series = adjustChartTotalsForOthers({
      series: newOptions.series,
      initialSeries: initialOptions.series,
      limitedSeriesCount: options.series.length,
      foundBarSeries,
      formData,
      limitDimensionsBeforeOthers,
      isOthersQuery,
      legendSelected: newOptions.legend?.selected,
    });
  }
  const resultOptions = applyFactLimitsToOptions(
    newOptions,
    formData,
    totalsRank,
  );

  // Dynamic axis bounds are resolved last
  const { __dynamicAxisBounds: dynamicAxisBounds, ...withoutDynamicSpec } =
    resultOptions;
  // служебные поля подменённой оси нужны только факт-лимиту — в ECharts не отдаём
  delete withoutDynamicSpec[AXIS_ORIGINAL_VALUES];
  delete withoutDynamicSpec[AXIS_POINTS_BY_INDEX];

  const withBounds = dynamicAxisBounds
    ? applyDynamicAxisBounds(withoutDynamicSpec, dynamicAxisBounds)
    : withoutDynamicSpec;

  // Запас под подписи X рассчитывает axis-align по фактическому тексту.
  // Здесь оставляем только запас для значений за пределами столбцов.
  const laidOut = !formData?.__axisAlignKey
    ? withBounds
    : expandValueAxisMinForOutsideLabels(withBounds, formData);

  return applyEntityColorBinding(laidOut, formData, chartProps);
};
