import { getByodDimensionColumn } from './dimensionColumns';
import { isByodVizSupported } from './slots';
import {
  ByodAdhocColumn,
  ByodDimension,
  ByodLayoutState,
  ByodSupportedVizType,
} from './types';

const dimensionsToColumns = (
  dimensions: ByodDimension[] = [],
): ByodAdhocColumn[] =>
  dimensions
    .filter(
      (dimension): dimension is Exclude<ByodDimension, 'fact'> =>
        dimension !== 'fact',
    )
    .map(getByodDimensionColumn);

const applyPivotLayout = (layout: ByodLayoutState): Record<string, any> => {
  const rowDimensions = layout.slots.row ?? [];
  const columnDimensions = layout.slots.column ?? [];

  return {
    groupbyRows: dimensionsToColumns(rowDimensions),
    groupbyColumns: dimensionsToColumns(columnDimensions),
  };
};

const applyTimeseriesLayout = (
  layout: ByodLayoutState,
): Record<string, any> => {
  const axisColumns = dimensionsToColumns(layout.slots.axis);
  const dimensionColumns = dimensionsToColumns(layout.slots.dimension);

  return {
    x_axis: axisColumns[0],
    groupby: dimensionColumns,
  };
};

const applyTableLayout = (layout: ByodLayoutState): Record<string, any> => ({
  groupby: dimensionsToColumns(layout.slots.column),
});

const applyStackedBarLayout = (
  layout: ByodLayoutState,
): Record<string, any> => {
  const axisColumns = dimensionsToColumns(layout.slots.axis);
  const axis2Columns = dimensionsToColumns(layout.slots.axis2);
  const dimensionColumns = dimensionsToColumns(layout.slots.dimension);
  const stackColumn = axis2Columns[0];

  return {
    x_axis: axisColumns[0],
    groupby: [...axis2Columns, ...dimensionColumns],
    stackByDimension: Boolean(stackColumn),
    stackDimension: stackColumn?.label,
    stackDimensionSubstitute: undefined,
  };
};

const applyBubbleLayout = (layout: ByodLayoutState): Record<string, any> => {
  const entityColumns = dimensionsToColumns(layout.slots.entity);
  const seriesColumns = dimensionsToColumns(layout.slots.series);

  return {
    entity: entityColumns[0],
    series: seriesColumns[0],
  };
};

const applyMixedTimeseriesLayout = (
  layout: ByodLayoutState,
): Record<string, any> => {
  const axisColumns = dimensionsToColumns(layout.slots.axis);

  return {
    x_axis: axisColumns[0],
    groupby: dimensionsToColumns(layout.slots.dimension),
    groupby_b: dimensionsToColumns(layout.slots.dimensionB),
  };
};

const layoutColumns: Record<
  ByodSupportedVizType,
  (layout: ByodLayoutState) => Record<string, any>
> = {
  custom_pivot_table: applyPivotLayout,
  echarts_timeseries_bar: applyTimeseriesLayout,
  echarts_timeseries_line: applyTimeseriesLayout,
  table: applyTableLayout,
  'bar-custom-stack': applyStackedBarLayout,
  'bubble-custom': applyBubbleLayout,
  mixed_timeseries: applyMixedTimeseriesLayout,
};

export const applyByodLayoutToFormData = (
  formData: Record<string, any>,
  layout: ByodLayoutState,
  _sliceId?: number,
): Record<string, any> => {
  if (!layout.enabled) {
    return formData;
  }

  const vizType = layout.vizType || formData.viz_type;
  if (!isByodVizSupported(vizType)) {
    return formData;
  }

  return {
    ...formData,
    ...layoutColumns[vizType](layout),
    group_by_period: layout.groupByPeriod,
    hide_prev_in_result: !layout.showComparisonPeriod,
    // Выключенный период сравнения −1 отключает и его расчёт, а не только показ.
    // Без переноса _COMP -> _CUR значения −1 не попадают в период сравнения.
    ...(layout.showComparisonPeriodPrev
      ? {
          use_comparison_period_prev: true,
          hide_comparison_prev_in_result: false,
          need_transfer_prev_to_cur: true,
        }
      : { use_comparison_period_prev: false }),
  };
};

export const getSelectorQuantityForDimension = (
  layout: ByodLayoutState,
  dimension: Extract<ByodDimension, 'market' | 'product'>,
  fallbackQuantity: number,
): number => {
  if (!layout.enabled) {
    return fallbackQuantity;
  }

  const isPlaced = (Object.values(layout.slots) as ByodDimension[][]).some(
    dimensions => dimensions?.includes(dimension),
  );

  return isPlaced ? fallbackQuantity : 1;
};

export const BYOD_QUANTITY_SELECTOR_KEYS = [
  { key: 'market', dimension: 'market' },
  { key: 'marketAll', dimension: 'market' },
  { key: 'product', dimension: 'product' },
  { key: 'productAll', dimension: 'product' },
] as const;

export type ByodQuantitySelectorKey =
  (typeof BYOD_QUANTITY_SELECTOR_KEYS)[number]['key'];

/**
 * Keeps at most `quantity` selected options. Arrays longer than the BYOD
 * limit are sliced from the start so the first market/product stays selected.
 */
export const clampSelectorOptionsToQuantity = <T>(
  options: T | T[] | null | undefined,
  quantity: number,
): T | T[] | null | undefined => {
  if (options == null || !Number.isFinite(quantity) || quantity < 1) {
    return options;
  }
  if (!Array.isArray(options) || options.length <= quantity) {
    return options;
  }
  return options.slice(0, quantity);
};

export const getClampedSelectorOptionsForByod = <T>(
  layout: ByodLayoutState | null | undefined,
  dimension: Extract<ByodDimension, 'market' | 'product'>,
  options: T | T[] | null | undefined,
  fallbackQuantity: number,
): T | T[] | null | undefined => {
  if (!layout?.enabled) {
    return options;
  }
  return clampSelectorOptionsToQuantity(
    options,
    getSelectorQuantityForDimension(layout, dimension, fallbackQuantity),
  );
};

type ByodQuantitySelector = {
  selectedOptions?: unknown;
  dashboardQuantity?: number | null;
};

export const getByodSelectorSelectionUpdates = (
  layout: ByodLayoutState | null | undefined,
  selectors: Partial<Record<ByodQuantitySelectorKey, ByodQuantitySelector>>,
): Array<{ key: ByodQuantitySelectorKey; options: unknown }> => {
  if (!layout?.enabled) {
    return [];
  }

  return BYOD_QUANTITY_SELECTOR_KEYS.flatMap(({ key, dimension }) => {
    const selector = selectors[key];
    if (!selector) {
      return [];
    }
    const options = getClampedSelectorOptionsForByod(
      layout,
      dimension,
      selector.selectedOptions,
      selector.dashboardQuantity ?? 1,
    );
    if (options === selector.selectedOptions) {
      return [];
    }
    return [{ key, options }];
  });
};
