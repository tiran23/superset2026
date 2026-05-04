import React from 'react';
import { t, useTheme } from '@superset-ui/core';

interface Props {
  isSelectionMode: boolean;
  createdCount: number;
  limit: number;
}
const CreateConfirmTitle = ({
  isSelectionMode,
  createdCount,
  limit,
}: Props) => {
  const theme = useTheme();
  return (
    <div
      style={{
        width: theme.gridUnit * 60,
      }}
    >
      {t(
        isSelectionMode
          ? 'The maximum number of saved selections for the company has been exceeded.'
          : 'The maximum number of favourite sets for the company has been exceeded.',
      )}
      <br />
      {limit > 0 &&
        `${t(
          isSelectionMode
            ? 'The number of your selections:'
            : 'The number of your sets:',
        )} ${createdCount}`}
      <br />
      {limit > 0 &&
        `${t('To continue, delete at least')} ${createdCount - limit + 1}`}
    </div>
  );
};

export default CreateConfirmTitle;
