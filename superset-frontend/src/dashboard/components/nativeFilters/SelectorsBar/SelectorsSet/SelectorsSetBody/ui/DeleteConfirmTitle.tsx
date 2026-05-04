import React from 'react';
import { t, useTheme } from '@superset-ui/core';

const DeleteConfirmTitle = () => {
  const theme = useTheme();
  return (
    <div style={{ width: theme.gridUnit * 50 }}>
      {t('Selected elements will be deleted for all users.')}
    </div>
  );
};

export default DeleteConfirmTitle;
