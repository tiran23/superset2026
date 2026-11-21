import { ByodDimension, ByodLayoutState, ByodSlot } from './types';
import {
  createEmptySlots,
  enforcePeriodRules,
  getPlaceableDimensions,
  getSlotsForVizType,
  slotsAllowSharedDimension,
} from './slots';

export type PersistedByodLayout = Pick<
  ByodLayoutState,
  'vizType' | 'slots' | 'groupByPeriod' | 'showComparisonPeriod'
>;

export const toPersistedByodLayout = (
  layout: ByodLayoutState,
): PersistedByodLayout => ({
  vizType: layout.vizType,
  slots: layout.slots,
  groupByPeriod: layout.groupByPeriod,
  showComparisonPeriod: layout.showComparisonPeriod,
});

/**
 * Replays a user-saved layout onto the currently inferred one.
 * Admin `enabled` and the live viz type stay authoritative: a stored layout
 * from another chart type is ignored instead of being forced onto the dashboard.
 */
export const mergeStoredByodLayout = (
  current: ByodLayoutState,
  stored?: Partial<PersistedByodLayout> | null,
): ByodLayoutState | null => {
  if (!current.enabled || !stored) {
    return null;
  }
  if (stored.vizType && stored.vizType !== current.vizType) {
    return null;
  }

  const allowedSlots = getSlotsForVizType(current.vizType);
  if (!allowedSlots.length) {
    return null;
  }

  const storedSlots: Partial<Record<ByodSlot | 'stack', ByodDimension[]>> = {
    ...(stored.slots ?? {}),
  };
  // Earlier stacked-bar layouts stored the whole groupby under `stack`.
  // That field is now split into X Axis 2 (`axis2`) and Dimensions.
  if (
    current.vizType === 'bar-custom-stack' &&
    storedSlots.stack?.length &&
    !storedSlots.axis2?.length &&
    !storedSlots.dimension?.length
  ) {
    storedSlots.dimension = storedSlots.stack;
  }

  const slots = createEmptySlots(current.vizType);
  const placeable = new Set(getPlaceableDimensions(current.vizType));

  allowedSlots.forEach((slot: ByodSlot) => {
    const next: ByodDimension[] = [];
    (storedSlots[slot] ?? []).forEach(dimension => {
      if (!placeable.has(dimension) || next.includes(dimension)) {
        return;
      }
      const conflictsWithOtherSlot = allowedSlots.some(
        otherSlot =>
          otherSlot !== slot &&
          (slots[otherSlot] ?? []).includes(dimension) &&
          !slotsAllowSharedDimension(current.vizType, otherSlot, slot),
      );
      if (conflictsWithOtherSlot) {
        return;
      }
      next.push(dimension);
    });
    slots[slot] = next;
  });

  return enforcePeriodRules({
    ...current,
    slots,
    groupByPeriod: stored.groupByPeriod ?? current.groupByPeriod,
    showComparisonPeriod:
      stored.showComparisonPeriod ?? current.showComparisonPeriod,
  });
};
