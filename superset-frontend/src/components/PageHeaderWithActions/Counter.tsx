import React from 'react';
import { useTheme } from '@superset-ui/core';
import { MAX_MARKDOWN_LENGTH } from './utils';

interface CounterProps {
  length: number;
}

export const Counter = ({ length }: CounterProps) => {
  const theme = useTheme();

  const isOverLimit = length > MAX_MARKDOWN_LENGTH;

  return (
    <div
      style={{
        textAlign: 'right',
        marginTop: '8px',
        fontSize: '12px',
        color: isOverLimit
          ? theme.colors.error.base
          : theme.colors.grayscale.base,
        fontWeight: isOverLimit ? 'bold' : 'normal',
      }}
    >
      {length} / {MAX_MARKDOWN_LENGTH}
    </div>
  );
};
