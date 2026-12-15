import React, { ReactElement, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import Popover from 'src/components/Popover';
import type { TooltipPlacement } from 'src/components/Tooltip';
import { formatUpdateAt } from 'src/features/notifications/utils';
import { OptionType } from '../../user/types';

const Meta = styled.div`
  display: flex;
  flex-direction: column;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  font-weight: ${({ theme }) => theme.typography.weights.normal};
  line-height: 1.45;
  white-space: nowrap;
`;

export function orderMetaContent(option: OptionType) {
  const period = option.lastPeriod || '';
  const updated = option.updatedAt ? formatUpdateAt(option.updatedAt) : '';
  if (!period && !updated) return null;
  return (
    <Meta>
      {period && (
        <span>
          {t('Last available period')}: {period}
        </span>
      )}
      {updated && (
        <span>
          {t('Updated')}: {updated}
        </span>
      )}
    </Meta>
  );
}

export function OrderMetaPopover({
  option,
  placement,
  visible,
  onVisibleChange,
  children,
}: {
  option: OptionType;
  placement: TooltipPlacement;
  visible?: boolean;
  onVisibleChange?: (open: boolean) => void;
  children: ReactElement;
}) {
  const content = orderMetaContent(option);
  const [hovered, setHovered] = useState(false);
  if (!content) return children;

  // В списке селекта rc-trigger не ловит hover: открываем по событиям строки.
  const controlled = visible !== undefined;
  const child = controlled
    ? children
    : React.cloneElement(children, {
        onMouseEnter: (event: React.MouseEvent) => {
          children.props.onMouseEnter?.(event);
          setHovered(true);
        },
        onMouseLeave: (event: React.MouseEvent) => {
          children.props.onMouseLeave?.(event);
          setHovered(false);
        },
      });

  return (
    <Popover
      content={content}
      trigger="hover"
      placement={placement}
      visible={controlled ? visible : hovered}
      onVisibleChange={onVisibleChange}
      // Выпадающий список рендерится внутри шапки и обрезает всплывашку.
      getPopupContainer={() => document.body}
      overlayStyle={{ zIndex: 2000 }}
    >
      {child}
    </Popover>
  );
}
