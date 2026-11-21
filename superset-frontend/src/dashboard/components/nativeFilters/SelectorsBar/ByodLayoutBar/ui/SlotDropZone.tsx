import React from 'react';
import { useDrop } from 'react-dnd';
import { styled, t } from '@superset-ui/core';
import { Tooltip } from 'src/components/Tooltip';
import {
  ByodDimension,
  ByodSlot,
  isSlotRequired,
} from 'src/dashboard/features/byod';
import { BYOD_DIMENSION_DND_TYPE, ByodDimensionDragItem } from '../dndTypes';
import { getByodSlotLabel } from '../labels';
import DimensionChip from './DimensionChip';

const Zone = styled.div<{ isOver?: boolean; canDrop?: boolean }>`
  min-height: ${({ theme }) => theme.gridUnit * 12}px;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  border: 1px dashed
    ${({ theme, isOver, canDrop }) =>
      isOver && canDrop
        ? theme.colors.primary.base
        : theme.colors.grayscale.light2};
  background: ${({ theme, isOver, canDrop }) =>
    isOver && canDrop
      ? theme.colors.primary.light4
      : theme.colors.grayscale.light5};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const Label = styled.div`
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  margin-bottom: ${({ theme }) => theme.gridUnit}px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const RequiredMark = styled.span`
  color: ${({ theme }) => theme.colors.error.base};
  cursor: help;
`;

const Placeholder = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

interface SlotDropZoneProps {
  slot: ByodSlot;
  vizType?: string;
  dimensions: ByodDimension[];
  onDrop: (dimension: ByodDimension, fromSlot?: ByodSlot | null) => void;
  onRemove: (dimension: ByodDimension) => void;
}

const SlotDropZone = ({
  slot,
  vizType,
  dimensions,
  onDrop,
  onRemove,
}: SlotDropZoneProps) => {
  const required = isSlotRequired(vizType, slot);
  const [{ isOver, canDrop }, drop] = useDrop<
    ByodDimensionDragItem,
    void,
    { isOver: boolean; canDrop: boolean }
  >({
    accept: BYOD_DIMENSION_DND_TYPE,
    drop: item => onDrop(item.dimension, item.fromSlot),
    collect: monitor => ({
      isOver: monitor.isOver(),
      canDrop: monitor.canDrop(),
    }),
  });

  return (
    <div>
      <Label>
        {getByodSlotLabel(slot, vizType)}
        {required && (
          <Tooltip title={t('This field is required')} placement="top">
            <RequiredMark aria-label={t('Required')}>*</RequiredMark>
          </Tooltip>
        )}
      </Label>
      <Zone ref={drop} isOver={isOver} canDrop={canDrop}>
        {dimensions.length === 0 && (
          <Placeholder>{t('Drop a field here')}</Placeholder>
        )}
        {dimensions.map(dimension => (
          <DimensionChip
            key={dimension}
            dimension={dimension}
            fromSlot={slot}
            onRemove={() => onRemove(dimension)}
          />
        ))}
      </Zone>
    </div>
  );
};

export default React.memo(SlotDropZone);
