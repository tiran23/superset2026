import { styled } from '@superset-ui/core';
import Icons from 'src/components/Icons';

export const StyledTrashIcon = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

export const StyledEditIcon = styled(Icons.Edit)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

export const StyledAcceptIcon = styled(Icons.CheckScaled)`
  color: ${({ theme }) => theme.colors.success.base};
  cursor: pointer;
`;

export const StyledCancelIcon = styled(Icons.CancelXScaled)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  cursor: pointer;
`;

export const StyledInfoIcon = styled(Icons.Info)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

export const StyledWarning = styled.span`
  color: ${({ theme }) => theme.colors.warning.base};
  margin-left: ${({ theme }) => theme.gridUnit * 2}px;
`;

export const StyledBottomWarning = styled.span`
  width: 100%;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  color: ${({ theme }) => theme.colors.grayscale.light1};
`;

export const Container = styled.div`
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow-y: auto;
`;

export const StyledItemTitle = styled.div`
  ${({ theme }) => `
      position: relative;
      display: flex;
      align-items: center;
      padding: ${theme.gridUnit * 0.5}px ${theme.gridUnit * 2}px;
      width: 100%;
      border-radius: ${theme.borderRadius}px;
      cursor: pointer;
      &.active {
        color: ${theme.colors.grayscale.dark1};
        border-radius: ${theme.borderRadius}px;
        background-color: ${theme.colors.secondary.light4};
        > div > span, > div > .anticon {
          color: ${theme.colors.grayscale.dark1};
        }
        > div > span, > div > .anticon :hover {
          color: ${theme.colors.primary.base};
        }
      }
      &:hover {
        color: ${theme.colors.primary.light1};
      }
      &.errored div, &.errored .warning {
        color: ${theme.colors.error.base};
      }
  `}
`;

export const StyledWrapper = styled.div`
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
`;

export const StyledText = styled.div`
  align-items: center;
  display: flex;
  word-break: break-all;
`;

export const StyledShowMoreButton = styled.button`
  border: none;
  background: none;
  cursor: pointer;
  transition: ease-in-out 0.2s;
  ${({ theme }) => `
  padding-left: ${theme.gridUnit}px;
  padding-right: ${theme.gridUnit}px;
  border-radius: ${theme.gridUnit * 0.5}px;
  color: ${theme.colors.primary.base};
  &:hover {
    background: ${theme.colors.grayscale.light4};
  }
`}
`;
