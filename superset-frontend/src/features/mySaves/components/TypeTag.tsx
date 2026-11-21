import { css, styled, SupersetTheme } from '@superset-ui/core';
import { TagColor } from '../types';

// Цвет метки задают CSS-переменные --tag-*: по умолчанию серые,
// цветной вариант переопределяет только их
const tagColorVars = (theme: SupersetTheme, color?: TagColor) => {
  if (!color) {
    return css`
      --tag-background: ${theme.colors.grayscale.light5};
      --tag-border: ${theme.colors.grayscale.light2};
      --tag-text: ${theme.colors.grayscale.dark1};
    `;
  }
  return css`
    --tag-background: ${color};
    --tag-border: ${color};
    --tag-text: ${theme.colors.grayscale.dark1};
  `;
};

// Общий вид метки типа и чипа быстрого фильтра
export const tagStyles = ({ theme }: { theme: SupersetTheme }) => css`
  ${tagColorVars(theme)}
  display: inline-flex;
  align-items: center;
  padding: 0 ${theme.gridUnit * 2}px;
  border: 1px solid var(--tag-border);
  border-radius: ${theme.gridUnit * 1.5}px;
  background: var(--tag-background);
  color: var(--tag-text);
  font-size: ${theme.typography.sizes.m}px;
  line-height: ${theme.gridUnit * 6}px;
  white-space: nowrap;
`;

export const coloredTagStyles = ({
  theme,
  tagColor,
}: {
  theme: SupersetTheme;
  tagColor?: TagColor;
}) => tagColor && tagColorVars(theme, tagColor);

// Метка типа в строке списка: с цветом — всегда цветная
export const TypeTag = styled.span<{ tagColor?: TagColor }>`
  ${tagStyles}
  ${coloredTagStyles}
  align-self: flex-start;
`;
