import { matchByodDimension } from './dimensionColumns';
import {
  createEmptyByodLayout,
  createEmptySlots,
  enforcePeriodRules,
} from './slots';
import {
  ByodChartSource,
  ByodDimension,
  ByodLayoutState,
  ByodSlot,
} from './types';

const asArray = (value: unknown): unknown[] => {
  if (Array.isArray(value)) {
    return value;
  }
  if (value === undefined || value === null || value === '') {
    return [];
  }
  return [value];
};

const mapColumnsToDimensions = (columns: unknown[]): ByodDimension[] => {
  const seen = new Set<ByodDimension>();
  const dimensions: ByodDimension[] = [];

  columns.forEach(column => {
    const dimension = matchByodDimension(column);
    if (!dimension || seen.has(dimension)) {
      return;
    }
    seen.add(dimension);
    dimensions.push(dimension);
  });

  return dimensions;
};

const inferPivotSlots = (
  formData: Record<string, any>,
): Partial<Record<ByodSlot, ByodDimension[]>> => ({
  row: mapColumnsToDimensions(asArray(formData.groupbyRows)),
  column: mapColumnsToDimensions(asArray(formData.groupbyColumns)),
});

const inferTimeseriesSlots = (
  formData: Record<string, any>,
): Partial<Record<ByodSlot, ByodDimension[]>> => ({
  axis: mapColumnsToDimensions(asArray(formData.x_axis)),
  dimension: mapColumnsToDimensions(asArray(formData.groupby)),
});

const inferSlots = (
  vizType: string,
  formData: Record<string, any>,
): Partial<Record<ByodSlot, ByodDimension[]>> => {
  if (vizType === 'custom_pivot_table') {
    return inferPivotSlots(formData);
  }
  if (
    vizType === 'echarts_timeseries_bar' ||
    vizType === 'echarts_timeseries_line'
  ) {
    return inferTimeseriesSlots(formData);
  }
  if (vizType === 'table') {
    return {
      column: mapColumnsToDimensions(asArray(formData.groupby)),
    };
  }
  if (vizType === 'bar-custom-stack') {
    const groupbyDimensions = mapColumnsToDimensions(asArray(formData.groupby));
    const stackedDimension =
      formData.stackByDimension && formData.stackDimension
        ? matchByodDimension(formData.stackDimension)
        : null;
    const axis2: ByodDimension[] = stackedDimension ? [stackedDimension] : [];

    return {
      axis: mapColumnsToDimensions(asArray(formData.x_axis)),
      axis2,
      dimension: groupbyDimensions.filter(
        dimension => !axis2.includes(dimension),
      ),
    };
  }
  if (vizType === 'bubble-custom') {
    return {
      entity: mapColumnsToDimensions(asArray(formData.entity)),
      series: mapColumnsToDimensions(asArray(formData.series)),
    };
  }
  if (vizType === 'mixed_timeseries') {
    return {
      axis: mapColumnsToDimensions(asArray(formData.x_axis)),
      dimension: mapColumnsToDimensions(asArray(formData.groupby)),
      dimensionB: mapColumnsToDimensions(asArray(formData.groupby_b)),
    };
  }
  return createEmptySlots(vizType);
};

export const inferByodLayout = (
  charts: ByodChartSource[],
  enabled = false,
): ByodLayoutState => {
  const [firstChart] = charts;
  if (!firstChart) {
    return createEmptyByodLayout({ enabled });
  }

  const vizType = firstChart.formData.viz_type || '';
  const slots = inferSlots(vizType, firstChart.formData);
  const periodOnLayout = Object.values(slots).flat().includes('period');

  return enforcePeriodRules(
    createEmptyByodLayout({
      enabled,
      vizType,
      slots,
      groupByPeriod: Boolean(firstChart.formData.group_by_period),
      showComparisonPeriod:
        periodOnLayout && firstChart.formData.hide_prev_in_result !== true,
      showComparisonPeriodPrev:
        periodOnLayout &&
        Boolean(firstChart.formData.use_comparison_period_prev) &&
        firstChart.formData.hide_comparison_prev_in_result !== true,
    }),
  );
};
