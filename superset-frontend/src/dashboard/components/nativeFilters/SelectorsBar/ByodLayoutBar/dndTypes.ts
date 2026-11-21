import { ByodDimension, ByodSlot } from 'src/dashboard/features/byod';

export const BYOD_DIMENSION_DND_TYPE = 'BYOD_DIMENSION';

export type ByodDimensionDragItem = {
  type: typeof BYOD_DIMENSION_DND_TYPE;
  dimension: ByodDimension;
  fromSlot?: ByodSlot | null;
};
