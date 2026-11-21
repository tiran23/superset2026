import React from 'react';
import { useDrag } from 'react-dnd';
import { styled } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import { ByodDimension } from 'src/dashboard/features/byod';
import { BYOD_DIMENSION_DND_TYPE, ByodDimensionDragItem } from '../dndTypes';
import { getByodDimensionLabel } from '../labels';

const Chip = styled.div<{ isDragging?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  padding: ${({ theme }) => theme.gridUnit}px ${({ theme }) => theme.gridUnit * 2}px;
  background: ${({ theme }) => theme.colors.grayscale.light3};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  cursor: grab;
  opacity: ${({ isDragging }) => (isDragging ? 0.4 : 1)};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

const RemoveButton = styled.button`
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  display: flex;
  align-items: center;
`;

interface DimensionChipProps {
  dimension: ByodDimension;
  fromSlot?: ByodDimensionDragItem['fromSlot'];
  onRemove?: () => void;
}

const DimensionChip = ({ dimension, fromSlot, onRemove }: DimensionChipProps) => {
  const [{ isDragging }, drag] = useDrag<
    ByodDimensionDragItem,
    void,
    { isDragging: boolean }
  >({
    type: BYOD_DIMENSION_DND_TYPE,
    item: { type: BYOD_DIMENSION_DND_TYPE, dimension, fromSlot },
    collect: monitor => ({ isDragging: monitor.isDragging() }),
  });

  return (
    <Chip ref={drag} isDragging={isDragging}>
      {getByodDimensionLabel(dimension)}
      {onRemove && (
        <RemoveButton type="button" onClick={onRemove}>
          <Icons.XSmall iconSize="s" />
        </RemoveButton>
      )}
    </Chip>
  );
};

export default React.memo(DimensionChip);
