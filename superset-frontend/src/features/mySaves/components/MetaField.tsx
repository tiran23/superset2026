import React, { ReactNode, useRef, useState } from 'react';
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
  value: ReactNode;
  variant?: 'bold' | 'italic';
  isAvailable?: boolean;
  unavailableHint?: string;
}

export const MetaField = ({
  label,
  value,
  variant,
  isAvailable = true,
  unavailableHint = t('No access'),
}: Props) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);

  // Меряем при наведении: ширина колонки меняется вместе с окном
  const checkTruncation = () => {
    const element = contentRef.current;
    setIsTruncated(!!element && element.scrollWidth > element.clientWidth);
  };

  return (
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
          isTruncated ? (
            <>
              {label}: {value}
            </>
          ) : null
        }
        placement="top"
      >
        <Content ref={contentRef} onMouseEnter={checkTruncation}>
          {/* на скриншоте нет лейбла поэтому убрал */}
          <Value variant={variant} isUnavailable={!isAvailable}>
            {value}
          </Value>
        </Content>
      </Tooltip>
    </Line>
  );
};
