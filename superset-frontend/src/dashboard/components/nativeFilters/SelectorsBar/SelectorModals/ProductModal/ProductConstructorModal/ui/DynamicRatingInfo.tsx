import React from 'react';
import { t } from '@superset-ui/core';
import { RatingData } from '../../../../RatingPopover/types';
import { QALITY_OPTS } from '../../../../RatingPopover/const';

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
  const qualityLabel =
    QALITY_OPTS.find(opt => opt.value === data.quality)?.label ?? data.quality;
  return (
    <div>
      <div>{`${t('Rating').toUpperCase()}: ${t(qualityLabel.toString())} ${
        data.count
      },`}</div>
      <div>{t(dataLabels.measureLabel)},</div>
      <div>{dataLabels.marketLabel},</div>
      <div>{dataLabels.periodLabel},</div>
    </div>
  );
};

export default DynamicRatingInfo;
