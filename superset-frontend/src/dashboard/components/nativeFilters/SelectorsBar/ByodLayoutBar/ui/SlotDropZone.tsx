import React from 'react';
import { useDrop } from 'react-dnd';
import { styled, t } from '@superset-ui/core';
import { Tooltip } from 'src/components/Tooltip';
import {
  ByodDimension,
  ByodFieldPolicy,
  ByodSlot,
  getDisplayedSlotLimit,
  isSlotRequired,
  resolveSlotAccess,
} from 'src/dashboard/features/byod';
import { BYOD_DIMENSION_DND_TYPE, ByodDimensionDragItem } from '../dndTypes';
import { getByodSlotLabel } from '../labels';
import DimensionChip from './DimensionChip';

const Zone = styled.div<{
  isOver?: boolean;
  canDrop?: boolean;
  locked?: boolean;
}>`
  min-height: ${({ theme }) => theme.gridUnit * 12}px;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  border: 1px dashed
    ${({ theme, isOver, canDrop, locked }) =>
      locked
        ? theme.colors.grayscale.light2
        : isOver && canDrop
          ? theme.colors.primary.base
          : theme.colors.grayscale.light2};
  background: ${({ theme, isOver, canDrop, locked }) =>
    locked
      ? theme.colors.grayscale.light3
      : isOver && canDrop
        ? theme.colors.primary.light4
        : theme.colors.grayscale.light5};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.gridUnit}px;
  cursor: ${({ locked }) => (locked ? 'not-allowed' : 'default')};
`;

const Label = styled.div`
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  margin-bottom: ${({ theme }) => theme.gridUnit}px;
`;

const LimitHint = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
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
  fieldPolicy?: ByodFieldPolicy;
  dimensions: ByodDimension[];
  onDrop: (dimension: ByodDimension, fromSlot?: ByodSlot | null) => void;
  onRemove: (dimension: ByodDimension) => void;
}

const SlotDropZone = ({
  slot,
  vizType,
  fieldPolicy,
  dimensions,
  onDrop,
  onRemove,
}: SlotDropZoneProps) => {
  const required = isSlotRequired(vizType, slot, fieldPolicy);
  const locked = resolveSlotAccess(slot, fieldPolicy) === 'readonly';
  const displayedLimit = getDisplayedSlotLimit(vizType, slot, fieldPolicy);
  const [{ isOver, canDrop }, drop] = useDrop<
    ByodDimensionDragItem,
    void,
    { isOver: boolean; canDrop: boolean }
  >({
    accept: BYOD_DIMENSION_DND_TYPE,
    canDrop: () => !locked,
    drop: item => {
      if (!locked) {
        onDrop(item.dimension, item.fromSlot);
      }
    },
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
          <>
            {' '}
            <Tooltip title={t('This field is required')} placement="top">
              <RequiredMark aria-label={t('Required')}>*</RequiredMark>
            </Tooltip>
          </>
        )}
        {displayedLimit != null && (
          <LimitHint> {t('up to %s', displayedLimit)}</LimitHint>
        )}
      </Label>
      <Zone ref={drop} isOver={isOver} canDrop={canDrop} locked={locked}>
        {dimensions.length === 0 && (
          <Placeholder>
            {locked ? t('No fields') : t('Drop a field here')}
          </Placeholder>
        )}
        {dimensions.map(dimension => (
          <DimensionChip
            key={dimension}
            dimension={dimension}
            fromSlot={slot}
            locked={locked}
            onRemove={locked ? undefined : () => onRemove(dimension)}
          />
        ))}
      </Zone>
    </div>
  );
};

export default React.memo(SlotDropZone);
