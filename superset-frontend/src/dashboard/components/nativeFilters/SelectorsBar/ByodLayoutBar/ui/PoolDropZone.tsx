import React from 'react';
import { useDrop } from 'react-dnd';
import { styled, t } from '@superset-ui/core';
import { ByodDimension, ByodSlot } from 'src/dashboard/features/byod';
import { BYOD_DIMENSION_DND_TYPE, ByodDimensionDragItem } from '../dndTypes';

const Zone = styled.div<{ isOver?: boolean; canDrop?: boolean }>`
  min-height: ${({ theme }) => theme.gridUnit * 10}px;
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
  align-content: center;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const Placeholder = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
`;

interface PoolDropZoneProps {
  children: React.ReactNode;
  onDropDimension?: (
    dimension: ByodDimension,
    fromSlot?: ByodSlot | null,
  ) => void;
}

const PoolDropZone = ({ children, onDropDimension }: PoolDropZoneProps) => {
  const [{ isOver, canDrop }, drop] = useDrop<
    ByodDimensionDragItem,
    void,
    { isOver: boolean; canDrop: boolean }
  >({
    accept: BYOD_DIMENSION_DND_TYPE,
    drop: item => onDropDimension?.(item.dimension, item.fromSlot),
    collect: monitor => ({
      isOver: monitor.isOver(),
      canDrop: monitor.canDrop(),
    }),
  });

  const hasChildren = React.Children.count(children) > 0;

  return (
    <Zone ref={drop} isOver={isOver} canDrop={canDrop}>
      {!hasChildren && <Placeholder>{t('Fields')}</Placeholder>}
      {children}
    </Zone>
  );
};

export default React.memo(PoolDropZone);
