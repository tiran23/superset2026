import {
  enforcePeriodRules,
  getSlotMaxCount,
  getSlotsForVizType,
  isDimensionOnLayout,
  resolveSlotAccess,
  slotsAllowSharedDimension,
} from './slots';
import {
  ByodDimension,
  ByodFact,
  ByodFieldPolicy,
  ByodLayoutState,
  ByodSlot,
} from './types';

const stripDimension = (
  slots: ByodLayoutState['slots'],
  dimension: ByodDimension,
  exceptSlots: ReadonlySet<ByodSlot> = new Set(),
): ByodLayoutState['slots'] =>
  Object.fromEntries(
    Object.entries(slots).map(([slot, dimensions]) => [
      slot,
      exceptSlots.has(slot as ByodSlot)
        ? [...(dimensions ?? [])]
        : (dimensions ?? []).filter(item => item !== dimension),
    ]),
  );

const removeDimensionFromSlots = (
  layout: ByodLayoutState,
  dimension: ByodDimension,
  exceptSlots: ReadonlySet<ByodSlot> = new Set(),
): ByodLayoutState['slots'] =>
  stripDimension(layout.slots, dimension, exceptSlots);

/** Slots that may keep a copy of a dimension placed in `slot`. */
const sharedKeepSlots = (
  vizType: string | undefined,
  slot: ByodSlot,
): Set<ByodSlot> =>
  new Set(
    getSlotsForVizType(vizType).filter(
      other =>
        other !== slot && slotsAllowSharedDimension(vizType, other, slot),
    ),
  );

/**
 * Place `dimension` into `slot`. Copies that cannot be shared with `slot` are
 * removed. When the slot is over its max, the newest values stay and the
 * overflow is returned so the caller can park it elsewhere.
 */
const insertDimension = (
  vizType: string | undefined,
  slots: ByodLayoutState['slots'],
  dimension: ByodDimension,
  slot: ByodSlot,
  policy?: ByodFieldPolicy,
): { slots: ByodLayoutState['slots']; displaced: ByodDimension[] } => {
  const nextSlots = stripDimension(
    slots,
    dimension,
    sharedKeepSlots(vizType, slot),
  );
  const nextSlot = [...(nextSlots[slot] ?? [])];
  if (!nextSlot.includes(dimension)) {
    nextSlot.push(dimension);
  }

  const maxCount = getSlotMaxCount(vizType, slot, policy);
  if (maxCount == null || nextSlot.length <= maxCount) {
    nextSlots[slot] = nextSlot;
    return { slots: nextSlots, displaced: [] };
  }

  const displaced = nextSlot.slice(0, nextSlot.length - maxCount);
  nextSlots[slot] = nextSlot.slice(-maxCount);
  return { slots: nextSlots, displaced };
};

const removeDimensionFromSlot = (
  layout: ByodLayoutState,
  dimension: ByodDimension,
  slot: ByodSlot,
): ByodLayoutState['slots'] => ({
  ...layout.slots,
  [slot]: (layout.slots[slot] ?? []).filter(item => item !== dimension),
});

export const canPlaceDimensionInSlot = (
  layout: ByodLayoutState,
  dimension: ByodDimension,
  slot: ByodSlot,
): boolean => {
  if ((layout.slots[slot] ?? []).includes(dimension)) {
    return false;
  }

  return !Object.entries(layout.slots).some(([otherSlot, dimensions]) => {
    if (otherSlot === slot || !(dimensions ?? []).includes(dimension)) {
      return false;
    }
    return !slotsAllowSharedDimension(
      layout.vizType,
      otherSlot as ByodSlot,
      slot,
    );
  });
};

export const moveDimensionToSlot = (
  layout: ByodLayoutState,
  dimension: ByodDimension,
  toSlot: ByodSlot | null,
  fromSlot?: ByodSlot | null,
): ByodLayoutState => {
  const policy = layout.fieldPolicy;
  if (
    (toSlot && resolveSlotAccess(toSlot, policy) !== 'editable') ||
    (fromSlot && resolveSlotAccess(fromSlot, policy) !== 'editable')
  ) {
    return layout;
  }

  let slots: ByodLayoutState['slots'];

  if (!toSlot) {
    // Drop back to the pool: clear only the source slot when known so a
    // shared copy in Query A/B is not wiped together with its twin.
    slots = fromSlot
      ? removeDimensionFromSlot(layout, dimension, fromSlot)
      : removeDimensionFromSlots(layout, dimension);
  } else {
    const inserted = insertDimension(
      layout.vizType,
      layout.slots,
      dimension,
      toSlot,
      policy,
    );
    ({ slots } = inserted);

    // A single-value slot swaps with the field dragged out of another slot.
    // Dropping from the pool still sends the previous field back to the pool.
    const targetMax = getSlotMaxCount(layout.vizType, toSlot, policy);
    if (targetMax === 1 && fromSlot && fromSlot !== toSlot) {
      inserted.displaced
        .filter(displaced => displaced !== dimension)
        .forEach(displaced => {
          if (resolveSlotAccess(fromSlot, policy) !== 'editable') {
            return;
          }
          ({ slots } = insertDimension(
            layout.vizType,
            slots,
            displaced,
            fromSlot,
            policy,
          ));
        });
    }
  }

  return enforcePeriodRules({
    ...layout,
    slots,
  });
};

export const assignFactToChart = (
  layout: ByodLayoutState,
  sliceId: number,
  fact: ByodFact,
): ByodLayoutState => {
  const chartFacts = layout.chartFacts.map(chart => ({
    ...chart,
    facts: chart.facts.filter(item => item.columnName !== fact.columnName),
  }));

  const chartIndex = chartFacts.findIndex(chart => chart.sliceId === sliceId);
  if (chartIndex >= 0) {
    chartFacts[chartIndex] = {
      ...chartFacts[chartIndex],
      facts: [...chartFacts[chartIndex].facts, fact],
    };
  } else {
    chartFacts.push({ sliceId, facts: [fact] });
  }

  return {
    ...layout,
    chartFacts,
  };
};

export const removeFactFromChart = (
  layout: ByodLayoutState,
  sliceId: number,
  columnName: string,
): ByodLayoutState => ({
  ...layout,
  chartFacts: layout.chartFacts.map(chart =>
    chart.sliceId === sliceId
      ? {
          ...chart,
          facts: chart.facts.filter(item => item.columnName !== columnName),
        }
      : chart,
  ),
});

export const setByodFlag = (
  layout: ByodLayoutState,
  key: 'groupByPeriod' | 'showComparisonPeriod' | 'showComparisonPeriodPrev',
  value: boolean,
): ByodLayoutState => {
  if (!isDimensionOnLayout(layout, 'period')) {
    return enforcePeriodRules(layout);
  }

  return {
    ...layout,
    [key]: value,
  };
};

export const unusedDimensions = (
  layout: ByodLayoutState,
  available: ByodDimension[],
): ByodDimension[] => {
  const slots = getSlotsForVizType(layout.vizType);
  if (!slots.length) {
    return available.filter(
      dimension => !isDimensionOnLayout(layout, dimension),
    );
  }

  // Keep a chip in the pool while it can still be copied into another slot
  // (e.g. market already in Query A, still free for Query B).
  return available.filter(dimension =>
    slots.some(slot => canPlaceDimensionInSlot(layout, dimension, slot)),
  );
};

export const usedFactColumnNames = (layout: ByodLayoutState): Set<string> =>
  new Set(
    layout.chartFacts.flatMap(chart =>
      chart.facts.map(fact => fact.columnName),
    ),
  );

export const syncChartFactsWithDashboard = (
  layout: ByodLayoutState,
  sliceIds: number[],
): ByodLayoutState => {
  const dashboardIds = new Set(sliceIds);
  const kept = layout.chartFacts.filter(chart =>
    dashboardIds.has(chart.sliceId),
  );
  const existing = new Set(kept.map(chart => chart.sliceId));
  const added = sliceIds
    .filter(sliceId => !existing.has(sliceId))
    .map(sliceId => ({ sliceId, facts: [] as ByodFact[] }));

  if (kept.length === layout.chartFacts.length && added.length === 0) {
    return layout;
  }

  return {
    ...layout,
    chartFacts: [...kept, ...added],
  };
};
