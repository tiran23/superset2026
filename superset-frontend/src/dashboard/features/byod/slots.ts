import {
  BYOD_VIZ_TYPES,
  ByodDimension,
  ByodFieldPolicy,
  ByodLayoutState,
  ByodSlot,
  ByodSlotAccess,
  ByodSlotLimit,
  ByodSlotPolicy,
  ByodSupportedVizType,
} from './types';

export const BYOD_SLOTS_BY_VIZ: Record<ByodSupportedVizType, ByodSlot[]> = {
  custom_pivot_table: ['row', 'column'],
  echarts_timeseries_bar: ['axis', 'dimension'],
  echarts_timeseries_line: ['axis', 'dimension'],
  table: ['column'],
  'bar-custom-stack': ['axis', 'axis2', 'dimension'],
  'bubble-custom': ['entity', 'series'],
  mixed_timeseries: ['axis', 'dimension', 'dimensionB'],
};

export type ByodSlotConstraint = {
  /** Minimum number of dimensions that must be placed in the slot. */
  min?: number;
  /** Maximum number of dimensions allowed in the slot. */
  max?: number;
};

/**
 * Chart-constructor capacity. A slot with `max: 1` cannot take a developer
 * limit: the chart itself accepts only one entity (X axis, stack axis, entity).
 * Slots without `max` accept many entities; the developer limit (1, 2, or
 * multiple) narrows that further. `min` marks fields the chart cannot render
 * without — those values are inherited from the chart and stay required.
 * Bubble dimension (`series`) accepts one entity and is optional.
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
  },
  echarts_timeseries_line: {
    axis: { min: 1, max: 1 },
  },
  table: {
    column: { min: 1 },
  },
  'bar-custom-stack': {
    axis: { min: 1, max: 1 },
    // X Axis 2 is stackDimension. Empty means a regular bar.
    axis2: { max: 1 },
  },
  'bubble-custom': {
    entity: { min: 1, max: 1 },
    series: { max: 1 },
  },
  mixed_timeseries: {
    axis: { min: 1, max: 1 },
  },
};

const BYOD_SLOT_LIMITS: ReadonlySet<ByodSlotLimit> = new Set([
  1,
  2,
  'multiple',
]);

const BYOD_SLOT_ACCESS: ReadonlySet<ByodSlotAccess> = new Set([
  'editable',
  'hidden',
  'readonly',
]);

const BYOD_SLOTS: readonly ByodSlot[] = [
  'row',
  'column',
  'axis',
  'axis2',
  'dimension',
  'dimensionB',
  'entity',
  'series',
];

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

/** The chart constructor accepts more than one entity in this slot. */
export const slotAllowsMultiple = (
  vizType: string | undefined,
  slot: ByodSlot,
): boolean => {
  const { max } = getSlotConstraint(vizType, slot);
  return max == null || max > 1;
};

/** The chart cannot be built without this slot, so the developer cannot make it optional. */
export const isChartSlotRequired = (
  vizType: string | undefined,
  slot: ByodSlot,
): boolean => (getSlotConstraint(vizType, slot).min ?? 0) > 0;

export const normalizeByodFieldPolicy = (value: unknown): ByodFieldPolicy => {
  if (!value || typeof value !== 'object') {
    return {};
  }

  const policy: ByodFieldPolicy = {};
  Object.entries(value as Record<string, unknown>).forEach(([key, raw]) => {
    if (
      !BYOD_SLOTS.includes(key as ByodSlot) ||
      !raw ||
      typeof raw !== 'object'
    ) {
      return;
    }
    const source = raw as ByodSlotPolicy;
    const next: ByodSlotPolicy = {};
    if (source.limit != null && BYOD_SLOT_LIMITS.has(source.limit)) {
      next.limit = source.limit;
    }
    if (typeof source.required === 'boolean') {
      next.required = source.required;
    }
    if (source.access && BYOD_SLOT_ACCESS.has(source.access)) {
      next.access = source.access;
    }
    if (next.limit || next.required != null || next.access) {
      policy[key as ByodSlot] = next;
    }
  });
  return policy;
};

export const resolveSlotAccess = (
  slot: ByodSlot,
  policy?: ByodFieldPolicy,
): ByodSlotAccess => policy?.[slot]?.access ?? 'editable';

export const isSlotRequired = (
  vizType: string | undefined,
  slot: ByodSlot,
  policy?: ByodFieldPolicy,
): boolean =>
  isChartSlotRequired(vizType, slot) || Boolean(policy?.[slot]?.required);

export const getSlotMaxCount = (
  vizType: string | undefined,
  slot: ByodSlot,
  policy?: ByodFieldPolicy,
): number | undefined => {
  const nativeMax = getSlotConstraint(vizType, slot).max;
  if (nativeMax != null && nativeMax <= 1) {
    return nativeMax;
  }

  const limit = policy?.[slot]?.limit ?? 'multiple';
  if (limit === 'multiple') {
    return nativeMax;
  }
  if (nativeMax != null) {
    return Math.min(nativeMax, limit);
  }
  return limit;
};

/** 1 or 2 when the layout should show a capacity hint. Unlimited slots return null. */
export const getDisplayedSlotLimit = (
  vizType: string | undefined,
  slot: ByodSlot,
  policy?: ByodFieldPolicy,
): 1 | 2 | null => {
  const max = getSlotMaxCount(vizType, slot, policy);
  return max === 1 || max === 2 ? max : null;
};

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
  showComparisonPeriodPrev: false,
  chartFacts: [],
  fieldPolicy: {},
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
    showComparisonPeriodPrev: false,
  };
};
