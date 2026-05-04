import React from 'react';
import { t, useTheme } from '@superset-ui/core';

const NotFound = () => {
  const theme = useTheme();

  return (
    <div style={{ textAlign: 'center', color: theme.colors.grayscale.light1 }}>
      {t('No sets found')}
    </div>
  );
};

export default NotFound;
