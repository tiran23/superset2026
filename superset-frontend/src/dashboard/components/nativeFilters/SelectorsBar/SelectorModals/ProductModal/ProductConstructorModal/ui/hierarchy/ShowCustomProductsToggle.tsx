import React from 'react';
import { styled, t } from '@superset-ui/core';
import { Switch } from '../../../../../../../../../components/Switch';

const Container = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  padding: ${({ theme }) => `${theme.gridUnit * 2}px ${theme.gridUnit}px 0`};
  margin-top: ${({ theme }) => theme.gridUnit}px;
  border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

interface Props {
  active: boolean;
  onToggle: (show: boolean) => void;
  disabled?: boolean;
}

export const ShowCustomProductsToggle = ({
  active,
  onToggle,
  disabled,
}: Props) => (
  <Container>
    <Switch
      size="small"
      checked={active}
      onChange={onToggle}
      disabled={disabled}
    />
    {t('Custom products').toUpperCase()}
  </Container>
);
