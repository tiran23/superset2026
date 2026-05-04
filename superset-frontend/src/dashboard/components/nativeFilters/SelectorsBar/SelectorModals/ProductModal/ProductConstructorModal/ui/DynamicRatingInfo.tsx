import React from 'react';
import { t } from '@superset-ui/core';
import { RatingData } from '../../../../RatingPopover/types';

interface Props {
  ratingData: {
    data: RatingData;
    dataLabels: {
      marketLabel: string;
      periodLabel: string;
      measureLabel: string;
    };
    selectionItems: any[];
    mode: 'basic' | 'advanced';
  };
}
const DynamicRatingInfo = ({ ratingData }: Props) => {
  const { data, dataLabels } = ratingData;
  return (
    <div>
      <div>{`${t('Rating').toUpperCase()}: ${t(data.quality)} ${
        data.count
      },`}</div>
      <div>{t(dataLabels.measureLabel)},</div>
      <div>{dataLabels.marketLabel},</div>
      <div>{dataLabels.periodLabel},</div>
    </div>
  );
};

export default DynamicRatingInfo;
