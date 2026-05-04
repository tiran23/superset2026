import React from 'react';
import { t, useTheme } from '@superset-ui/core';

const SelectionNotFound = () => {
  const theme = useTheme();

  return (
    <div style={{ textAlign: 'center', color: theme.colors.grayscale.light1 }}>
      {t('No saved selections found')}
    </div>
  );
};

export default SelectionNotFound;
