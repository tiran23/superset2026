import React from 'react';
import { useDrag } from 'react-dnd';
import { styled } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import { ByodDimension } from 'src/dashboard/features/byod';
import { BYOD_DIMENSION_DND_TYPE, ByodDimensionDragItem } from '../dndTypes';
import { getByodDimensionLabel } from '../labels';

const Chip = styled.div<{ isDragging?: boolean; locked?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  padding: ${({ theme }) => theme.gridUnit}px
    ${({ theme }) => theme.gridUnit * 2}px;
  background: ${({ theme, locked }) =>
    locked ? theme.colors.grayscale.light2 : theme.colors.grayscale.light3};
  color: ${({ theme, locked }) =>
    locked ? theme.colors.grayscale.base : theme.colors.grayscale.dark1};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  cursor: ${({ locked }) => (locked ? 'not-allowed' : 'grab')};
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
  locked?: boolean;
  onRemove?: () => void;
}

const DimensionChip = ({
  dimension,
  fromSlot,
  locked = false,
  onRemove,
}: DimensionChipProps) => {
  const [{ isDragging }, drag] = useDrag<
    ByodDimensionDragItem,
    void,
    { isDragging: boolean }
  >({
    type: BYOD_DIMENSION_DND_TYPE,
    canDrag: !locked,
    item: { type: BYOD_DIMENSION_DND_TYPE, dimension, fromSlot },
    collect: monitor => ({ isDragging: monitor.isDragging() }),
  });

  return (
    <Chip
      ref={locked ? undefined : drag}
      isDragging={isDragging}
      locked={locked}
    >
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
