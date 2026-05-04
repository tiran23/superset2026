import React, { FC } from 'react';
import { styled } from '@superset-ui/core';

type IconSize = 'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl';

export type SelectionSetIconVariant =
  | 'grayBorder'
  | 'grayBorderPrimaryDot'
  | 'primaryBorder'
  | 'primaryFull';

export const selectionSetIconVariantMap = {
  grayBorder: 'grayBorder',
  grayBorderPrimaryDot: 'grayBorderPrimaryDot',
  primaryBorder: 'primaryBorder',
  primaryFull: 'primaryFull',
} as const;

interface ShapeProps {
  size: IconSize;
  variant: SelectionSetIconVariant;
}

const baseUnitsMap: Record<IconSize, number> = {
  xs: 2.5, // 2.5 * 4 = 10px
  s: 3, // 3 * 4 = 12px
  m: 4, // 16px
  l: 5, // 20px
  xl: 6, // 24px
  xxl: 7, // 28px
};

const getOuterSize = (theme: any, size: IconSize) => {
  const baseUnits = baseUnitsMap[size] ?? baseUnitsMap.s;
  return theme.gridUnit * baseUnits;
};

const Square = styled.div<ShapeProps>`
  ${({ theme, size, variant }) => {
    const outer = getOuterSize(theme, size);
    const borderColor =
      variant === 'primaryBorder' || variant === 'primaryFull'
        ? theme.colors.primary.dark1
        : theme.colors.grayscale.light1;
    const backgroundColor =
      variant === 'primaryFull' ? theme.colors.primary.dark1 : 'transparent';
    return `
      width: ${outer}px;
      height: ${outer}px;
      position: relative;
      display: flex;
      justify-content: center;
      align-items: center;
      border: 1px solid ${borderColor};
      background: ${backgroundColor};
      transform: rotate(45deg);
      border-radius: ${theme.borderRadius / 2}px;
    `;
  }}
`;

const Circle = styled.div<ShapeProps>`
  ${({ theme, size, variant }) => {
    const outer = getOuterSize(theme, size);
    const inner = outer * 0.5;
    const display = variant === 'grayBorderPrimaryDot' ? 'block' : 'none';
    return `
      display: ${display};
      width: ${inner}px;
      height: ${inner}px;
      background: ${theme.colors.primary.dark1};
      border-radius: 50%;
      transform: rotate(-45deg);
    `;
  }}
`;

interface SelectionsIconProps {
  size?: IconSize;
  variant?: SelectionSetIconVariant;
}

const SelectionSetIcon: FC<SelectionsIconProps> = ({
  size = 's',
  variant = 'grayBorderPrimaryDot',
}) => (
  <Square size={size} variant={variant}>
    <Circle size={size} variant={variant} />
  </Square>
);

export default SelectionSetIcon;
