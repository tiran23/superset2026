import React, { ReactNode } from 'react';
import { styled, t } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import { Tooltip } from 'src/components/Tooltip';

const Line = styled.div`
  display: flex;
  align-items: center;
  min-width: 0;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

const Label = styled.span<{
  isUnavailable?: boolean;
}>`
  color: ${({ theme, isUnavailable }) =>
    isUnavailable ? theme.colors.warning.base : theme.colors.grayscale.dark1};
`;

// Недоступное значение — тем же цветом, что и значок перед ним
const Value = styled.span<{
  variant?: 'bold' | 'italic';
  isUnavailable?: boolean;
}>`
  ${({ theme, isUnavailable }) =>
    isUnavailable ? `color: ${theme.colors.warning.base};` : ''}
  font-weight: ${({ theme, variant }) =>
    variant === 'bold' ? theme.typography.weights.bold : 'inherit'};
  font-style: ${({ variant }) => (variant === 'italic' ? 'italic' : 'normal')};
  padding-right: ${({ theme }) => theme.gridUnit * 0.5}px;
`;

const MarkWrapper = styled.span`
  display: inline-flex;
  flex-shrink: 0;
  margin-right: ${({ theme }) => theme.gridUnit}px;
  color: ${({ theme }) => theme.colors.warning.base};
`;

const Content = styled.div`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

interface Props {
  label: string;
  hideLabel?: boolean;
  value: ReactNode;
  variant?: 'bold' | 'italic';
  isAvailable?: boolean;
  unavailableHint?: string;
}

export const MetaField = ({
  label,
  hideLabel = false,
  value,
  variant,
  isAvailable = true,
  unavailableHint = t('No access'),
}: Props) => (
  <Line>
    {!isAvailable && (
      <Tooltip title={unavailableHint} placement="top">
        <MarkWrapper data-test="unavailable-mark">
          <Icons.CloseCircleOutlined iconSize="m" />
        </MarkWrapper>
      </Tooltip>
    )}
    <Tooltip
      title={
        <>
          {label}: {value}
        </>
      }
      placement="top"
    >
      <Content>
        {!hideLabel && <Label>{label}: </Label>}
        <Value variant={variant} isUnavailable={!isAvailable}>
          {value}
        </Value>
      </Content>
    </Tooltip>
  </Line>
);
