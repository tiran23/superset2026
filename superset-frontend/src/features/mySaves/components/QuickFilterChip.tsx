import { css, styled } from '@superset-ui/core';
import { TagColor } from '../types';
import { coloredTagStyles, tagStyles } from './TypeTag';

export const QuickFilterChip = styled.button<{ tagColor?: TagColor }>`
  ${tagStyles}
  padding-top: ${({ theme }) => theme.gridUnit * 0.8}px;
  padding-bottom: ${({ theme }) => theme.gridUnit * 0.8}px;
  cursor: pointer;
  transition:
    color 0.2s,
    background 0.2s,
    border-color 0.2s;

  &:hover {
    border-color: ${({ theme }) => theme.colors.primary.base};
  }

  &[aria-pressed='true'] {
    ${({ theme, tagColor }) =>
      tagColor
        ? coloredTagStyles({ theme, tagColor })
        : css`
            --tag-background: ${theme.colors.primary.light2};
            --tag-border: ${theme.colors.primary.light2};
          `}
  }
`;
