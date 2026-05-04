import { styled } from '@superset-ui/core';
import Button from '../../../../../../../components/Button';

export const StyledButton = styled(Button)`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit}px;
  padding: 0;
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin: 0;
  &.superset-button {
    margin: 0;
  }
  && span {
    margin: 0;
    display: flex;
  }
  :disabled {
    color: ${({ theme }) => theme.colors.grayscale.light1};
  }
`;

export const StyledDropdown = styled.div`
  display: flex;
  flex-direction: column;
  align-items: start;
  background-color: ${({ theme }) => theme.colors.grayscale.light5};
  padding: ${({ theme }) => `${theme.gridUnit}px ${theme.gridUnit * 2}px`};
  gap: ${({ theme }) => theme.gridUnit * 0.5}px;
  box-shadow:
    0 3px 6px -4px rgba(0, 0, 0, 0.12),
    0 6px 16px 0 rgba(0, 0, 0, 0.08),
    0 9px 28px 8px rgba(0, 0, 0, 0.05);
  border-radius: ${({ theme }) => theme.gridUnit}px;
`;
