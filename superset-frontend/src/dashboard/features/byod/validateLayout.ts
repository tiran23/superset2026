import {
  getSlotConstraint,
  getSlotMaxCount,
  getSlotsForVizType,
  isByodVizSupported,
  isSlotRequired,
} from './slots';
import { ByodLayoutState, ByodLayoutValidation, ByodSlot } from './types';

export const getMissingRequiredSlots = (
  layout: ByodLayoutState,
): ByodSlot[] => {
  if (!layout.enabled || !isByodVizSupported(layout.vizType)) {
    return [];
  }

  return getSlotsForVizType(layout.vizType).filter(slot => {
    if (!isSlotRequired(layout.vizType, slot, layout.fieldPolicy)) {
      return false;
    }
    // Chart mins can be greater than one. A developer-required slot with no
    // chart min still needs a single entity.
    const min = Math.max(getSlotConstraint(layout.vizType, slot).min ?? 0, 1);
    return (layout.slots[slot] ?? []).length < min;
  });
};

export const getOverLimitSlots = (layout: ByodLayoutState): ByodSlot[] => {
  if (!layout.enabled || !isByodVizSupported(layout.vizType)) {
    return [];
  }

  return getSlotsForVizType(layout.vizType).filter(slot => {
    const max = getSlotMaxCount(layout.vizType, slot, layout.fieldPolicy);
    if (max == null) {
      return false;
    }
    return (layout.slots[slot] ?? []).length > max;
  });
};

export const validateByodLayout = (
  layout: ByodLayoutState,
): ByodLayoutValidation => {
  const missingRequiredSlots = getMissingRequiredSlots(layout);
  const overLimitSlots = getOverLimitSlots(layout);
  const errors = [
    ...(missingRequiredSlots.length
      ? (['missing_required_slots'] as const)
      : []),
    ...(overLimitSlots.length ? (['slot_over_limit'] as const) : []),
  ];

  return {
    valid: errors.length === 0,
    errors: [...errors],
    duplicateColumnNames: [],
    emptySliceIds: [],
    missingRequiredSlots,
    overLimitSlots,
  };
};

export const canApplyByodLayout = (layout: ByodLayoutState): boolean =>
  validateByodLayout(layout).valid;
