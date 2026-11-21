import { t } from '@superset-ui/core';
import { ByodDimension, ByodSlot } from 'src/dashboard/features/byod';

export const getByodSlotLabel = (slot: ByodSlot, vizType?: string): string => {
  if (vizType === 'bar-custom-stack') {
    if (slot === 'axis') {
      return t('X Axis 1');
    }
    if (slot === 'axis2') {
      return t('X Axis 2');
    }
  }
  if (vizType === 'mixed_timeseries') {
    if (slot === 'dimension') {
      return t('Dimensions (Query A)');
    }
    if (slot === 'dimensionB') {
      return t('Dimensions (Query B)');
    }
  }
  if (vizType === 'bubble-custom' && slot === 'series') {
    return t('Dimension');
  }

  const labels: Record<ByodSlot, string> = {
    row: t('Rows'),
    column: t('Columns'),
    axis: t('X Axis'),
    axis2: t('X Axis 2'),
    dimension: t('Dimensions'),
    dimensionB: t('Dimensions (Query B)'),
    entity: t('Entity'),
    series: t('Series'),
  };
  return labels[slot];
};

export const getByodDimensionLabel = (dimension: ByodDimension): string => {
  const labels: Record<ByodDimension, string> = {
    market: t('Market'),
    product: t('Product'),
    period: t('Period'),
    fact: t('Facts'),
  };
  return labels[dimension];
};
