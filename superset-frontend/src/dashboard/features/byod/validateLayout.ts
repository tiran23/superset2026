import {
  BYOD_SLOT_CONSTRAINTS,
  getSlotsForVizType,
  isByodVizSupported,
} from './slots';
import { ByodLayoutState, ByodLayoutValidation, ByodSlot } from './types';

export const getMissingRequiredSlots = (
  layout: ByodLayoutState,
): ByodSlot[] => {
  if (!layout.enabled || !isByodVizSupported(layout.vizType)) {
    return [];
  }

  const constraints = BYOD_SLOT_CONSTRAINTS[layout.vizType];
  return getSlotsForVizType(layout.vizType).filter(slot => {
    const min = constraints[slot]?.min ?? 0;
    if (min <= 0) {
      return false;
    }
    return (layout.slots[slot] ?? []).length < min;
  });
};

export const validateByodLayout = (
  layout: ByodLayoutState,
): ByodLayoutValidation => {
  const missingRequiredSlots = getMissingRequiredSlots(layout);
  const errors = missingRequiredSlots.length
    ? (['missing_required_slots'] as const)
    : [];

  return {
    valid: errors.length === 0,
    errors: [...errors],
    duplicateColumnNames: [],
    emptySliceIds: [],
    missingRequiredSlots,
  };
};

export const canApplyByodLayout = (layout: ByodLayoutState): boolean =>
  validateByodLayout(layout).valid;
