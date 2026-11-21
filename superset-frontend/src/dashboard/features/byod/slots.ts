import {
  BYOD_VIZ_TYPES,
  ByodDimension,
  ByodLayoutState,
  ByodSlot,
  ByodSupportedVizType,
} from './types';

export const BYOD_SLOTS_BY_VIZ: Record<ByodSupportedVizType, ByodSlot[]> = {
  custom_pivot_table: ['row', 'column'],
  echarts_timeseries_bar: ['axis', 'dimension'],
  echarts_timeseries_line: ['axis', 'dimension'],
  table: ['column'],
  'bar-custom-stack': ['axis', 'axis2', 'dimension'],
  'bubble-custom': [
    'entity',
    // Dimension (series) is temporarily hidden in the BYOD menu.
    // 'series',
  ],
  mixed_timeseries: ['axis', 'dimension', 'dimensionB'],
};

export type ByodSlotConstraint = {
  /** Minimum number of dimensions that must be placed in the slot. */
  min?: number;
  /** Maximum number of dimensions allowed in the slot. */
  max?: number;
};

/**
 * Per-viz slot capacity and required-field rules for the BYOD constructor.
 * Slots omitted here have no min/max limits.
 */
export const BYOD_SLOT_CONSTRAINTS: Record<
  ByodSupportedVizType,
  Partial<Record<ByodSlot, ByodSlotConstraint>>
> = {
  custom_pivot_table: {
    row: { min: 1 },
  },
  echarts_timeseries_bar: {
    axis: { min: 1, max: 1 },
    dimension: { max: 1 },
  },
  echarts_timeseries_line: {
    axis: { min: 1, max: 1 },
    dimension: { max: 1 },
  },
  table: {
    column: { min: 1 },
  },
  'bar-custom-stack': {
    axis: { min: 1, max: 1 },
    axis2: { min: 1, max: 1 },
    dimension: { min: 1, max: 1 },
  },
  'bubble-custom': {
    entity: { min: 1, max: 1 },
    // series: { max: 1 },
  },
  mixed_timeseries: {
    axis: { min: 1, max: 1 },
    dimension: { max: 1 },
    dimensionB: { max: 1 },
  },
};

/**
 * Slot groups where the same dimension may sit in every member at once
 * (mixed timeseries Query A / Query B groupbys).
 */
export const BYOD_SHARED_DIMENSION_SLOT_GROUPS: Partial<
  Record<ByodSupportedVizType, ByodSlot[][]>
> = {
  mixed_timeseries: [['dimension', 'dimensionB']],
};

export const slotsAllowSharedDimension = (
  vizType: string | undefined,
  slotA: ByodSlot,
  slotB: ByodSlot,
): boolean => {
  if (slotA === slotB) {
    return true;
  }
  if (!isByodVizSupported(vizType)) {
    return false;
  }
  const groups = BYOD_SHARED_DIMENSION_SLOT_GROUPS[vizType] ?? [];
  return groups.some(group => group.includes(slotA) && group.includes(slotB));
};

export const isByodVizSupported = (
  vizType?: string,
): vizType is ByodSupportedVizType =>
  Boolean(vizType && BYOD_VIZ_TYPES.includes(vizType as ByodSupportedVizType));

export const getPlaceableDimensions = (_vizType?: string): ByodDimension[] => [
  'market',
  'product',
  'period',
];

export const getSlotsForVizType = (vizType?: string): ByodSlot[] => {
  if (!isByodVizSupported(vizType)) {
    return [];
  }
  return BYOD_SLOTS_BY_VIZ[vizType];
};

export const getSlotConstraint = (
  vizType: string | undefined,
  slot: ByodSlot,
): ByodSlotConstraint => {
  if (!isByodVizSupported(vizType)) {
    return {};
  }
  return BYOD_SLOT_CONSTRAINTS[vizType][slot] ?? {};
};

export const isSlotRequired = (
  vizType: string | undefined,
  slot: ByodSlot,
): boolean => (getSlotConstraint(vizType, slot).min ?? 0) > 0;

export const getSlotMaxCount = (
  vizType: string | undefined,
  slot: ByodSlot,
): number | undefined => getSlotConstraint(vizType, slot).max;

export const createEmptySlots = (
  vizType?: string,
): Partial<Record<ByodSlot, ByodDimension[]>> =>
  getSlotsForVizType(vizType).reduce<
    Partial<Record<ByodSlot, ByodDimension[]>>
  >((acc, slot) => {
    acc[slot] = [];
    return acc;
  }, {});

export const createEmptyByodLayout = (
  overrides: Partial<ByodLayoutState> = {},
): ByodLayoutState => ({
  enabled: false,
  vizType: '',
  slots: {},
  groupByPeriod: true,
  showComparisonPeriod: false,
  chartFacts: [],
  ...overrides,
});

export const listLayoutDimensions = (
  layout: Pick<ByodLayoutState, 'slots'>,
): ByodDimension[] =>
  Object.values(layout.slots).flatMap(dimensions => dimensions ?? []);

export const isDimensionOnLayout = (
  layout: Pick<ByodLayoutState, 'slots'>,
  dimension: ByodDimension,
): boolean => listLayoutDimensions(layout).includes(dimension);

export const enforcePeriodRules = (
  layout: ByodLayoutState,
): ByodLayoutState => {
  if (isDimensionOnLayout(layout, 'period')) {
    return layout;
  }

  return {
    ...layout,
    groupByPeriod: true,
    showComparisonPeriod: false,
  };
};
