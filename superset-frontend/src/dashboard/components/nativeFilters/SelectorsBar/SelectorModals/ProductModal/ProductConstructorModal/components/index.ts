import { styled } from '@superset-ui/core';
import Icons from '../../../../../../../../components/Icons';

export const StyledTrashIcon = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

export const StyledTrashIconDisabled = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
`;

export const StyledSearchIcon = styled(Icons.Search)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

export const StyledSearchIconDisabled = styled(Icons.Search)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
  &:hover {
    cursor: not-allowed;
  }
`;

export const StyledClearIcon = styled(Icons.CheckboxHalf)`
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

export const StyledClearIconDisabled = styled(Icons.CheckboxHalf)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
`;
