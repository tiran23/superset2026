import React from 'react';
import { t, useTheme } from '@superset-ui/core';
import DynamicRatingInfo from './DynamicRatingInfo';
import { DynamicData } from '../../../../../../../features/selectors/types';

interface Props {
  dynamicData?: DynamicData;
}

// Shared popover content describing a dynamic product: optional rating info,
// the hierarchy name and the selected / filtered levels. Reused by the product
// constructor title pane and by the set/selection preview.
const DynamicProductInfo = ({ dynamicData }: Props) => {
  const theme = useTheme();
  const tabSize = theme.gridUnit * 4;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        borderRadius: theme.gridUnit,
        gap: theme.gridUnit,
        maxHeight: theme.gridUnit * 100,
        overflowY: 'auto',
      }}
    >
      {dynamicData?.ratingData && (
        <DynamicRatingInfo ratingData={dynamicData.ratingData} />
      )}
      <span style={{ fontWeight: 'bold', fontStyle: 'italic' }}>
        {dynamicData?.hierarchyName}
      </span>
      {dynamicData?.hierarchy
        ?.filter(level => level.selected || level.filteredNames?.length)
        .map(level => {
          const hasFilteredNames = level.filteredNames?.length > 0;

          return (
            <div key={level.name} style={{ paddingLeft: tabSize }}>
              <span
                style={{
                  textDecoration: level.selected ? 'underline' : 'none',
                  fontWeight: level.selected ? 'bold' : 'normal',
                }}
              >
                {level.name}
              </span>
              {hasFilteredNames && level.reversedFilter && (
                <div
                  style={{
                    paddingLeft: tabSize,
                    color: theme.colors.grayscale.base,
                  }}
                >
                  {`${t('All except')}:`}
                </div>
              )}
              {hasFilteredNames &&
                level.filteredNames.map((name, i) => (
                  <div
                    key={`${level.name}-${i}`}
                    style={{ paddingLeft: tabSize }}
                  >
                    {name}
                  </div>
                ))}
            </div>
          );
        })}
    </div>
  );
};

export default DynamicProductInfo;
