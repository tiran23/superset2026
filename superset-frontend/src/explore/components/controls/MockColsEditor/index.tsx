import { styled } from '@superset-ui/core';
import { Checkbox } from 'antd';
import React, { memo } from 'react';

interface MockColsEditorProps {
  className?: string;
  canMultiple?: boolean;
  isMock?: boolean;
  isMultiple?: boolean;
  onChange?: (type: 'mock' | 'mult', checked: boolean) => void;
}

const CheckItem = styled.div`
  ${({ theme }) => ` 
  display:flex;
  gap: ${theme.gridUnit * 3}px;
  margin-bottom: ${theme.gridUnit * 3}px;
  text-transform: uppercase;
  font-size: ${theme.typography.sizes.s}px;
  color: ${theme.colors.grayscale.base};`}
`;

export const MockColsEditor = memo(
  ({ canMultiple, isMock, isMultiple, onChange }: MockColsEditorProps) => {
    return (
      <div>
        <CheckItem>
          <Checkbox
            checked={isMock}
            onChange={e => onChange?.('mock', e.target.checked)}
          />
          Add as placeholder
        </CheckItem>

        {canMultiple && isMock && (
          <CheckItem>
            <Checkbox
              checked={isMultiple}
              onChange={e => onChange?.('mult', e.target.checked)}
            />
            Can multiple
          </CheckItem>
        )}
      </div>
    );
  },
);
