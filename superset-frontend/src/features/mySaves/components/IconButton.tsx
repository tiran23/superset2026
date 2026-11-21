import React, {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from 'react';
import { styled } from '@superset-ui/core';
import { Tooltip } from 'src/components/Tooltip';

type Variant = 'plain' | 'outlined' | 'danger';

// danger — серая, как plain, краснеет только при наведении.
// outlined — как невыбранный чип быстрого фильтра, с классом active —
// голубая заливка выбранного состояния
const StyledButton = styled.button<{ variant: Variant }>`
  ${({ theme, variant }) => `
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    padding: 0;
    border: none;
    border-radius: ${theme.gridUnit}px;
    background: transparent;
    color: ${theme.colors.grayscale.dark1};
    cursor: pointer;
    line-height: 1;
    text-decoration: none;
    transition:
      color 0.2s,
      background 0.2s,
      border-color 0.2s,
      opacity 0.2s;

    &:hover:not(:disabled) {
      color: ${
        variant === 'danger'
          ? theme.colors.error.base
          : theme.colors.primary.base
      };
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.4;
    }

    ${
      variant === 'outlined'
        ? `
      /* Высота не от иконки: antd-иконки на 3px выше своих SVG */
      height: ${theme.gridUnit * 8}px;
      padding: 0 ${theme.gridUnit - 1}px;
      border: 1px solid ${theme.colors.grayscale.light2};
      border-radius: ${theme.gridUnit * 1.5}px;
      background: ${theme.colors.grayscale.light5};

      &:hover:not(:disabled) {
        color: ${theme.colors.grayscale.dark1};
        border-color: ${theme.colors.primary.base};
      }

      &.active {
        background: ${theme.colors.primary.light2};
      }

      &.active {
        border-color: ${theme.colors.primary.light2};
      }
    `
        : ''
    }

    & .anticon {
      margin: 0;
    }
  `}
`;

const StyledLink = StyledButton.withComponent('a');

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tooltip?: ReactNode;
  variant?: Variant;
  'data-test'?: string;
}

export const IconButton = ({
  tooltip,
  variant = 'plain',
  children,
  ...rest
}: Props) => {
  const button = (
    <StyledButton
      type="button"
      variant={variant}
      aria-label={typeof tooltip === 'string' ? tooltip : undefined}
      {...rest}
    >
      {children}
    </StyledButton>
  );
  // Тултип на disabled-кнопке не закрывается: antd не ловит mouseleave
  return tooltip ? <Tooltip title={tooltip}>{button}</Tooltip> : button;
};

interface LinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  tooltip?: string;
  'data-test'?: string;
}

// Та же иконка, но ссылкой: работают новая вкладка, средняя кнопка мыши и
// «копировать адрес ссылки»
export const IconLink = ({ tooltip, children, ...rest }: LinkProps) => {
  const link = (
    <StyledLink variant="plain" aria-label={tooltip} {...rest}>
      {children}
    </StyledLink>
  );
  return tooltip ? <Tooltip title={tooltip}>{link}</Tooltip> : link;
};
