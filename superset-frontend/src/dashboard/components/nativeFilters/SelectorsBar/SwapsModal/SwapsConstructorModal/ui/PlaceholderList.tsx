import React, { memo } from 'react';
import { t } from '@superset-ui/core';
import Collapse from 'src/components/Collapse';
import { PlaceholderItem } from './PlaceholderItem';
import { StyledCollapse } from '../components';
import { SwapData } from '../../../../../../features/facts/types';

interface Props {
  swaps: SwapData[];
  onSwapsChange: (updatedSwaps: SwapData[]) => void;
  dsData: any;
  sliceId: number;
}

export const PlaceholderList = memo(
  ({ swaps, onSwapsChange, dsData, sliceId }: Props) => {
    const updateSwap = (index: number, updatedSwap: SwapData) => {
      const updatedSwaps = swaps.map((swap, i) =>
        i === index ? updatedSwap : swap,
      );
      onSwapsChange(updatedSwaps);
    };
    return (
      <StyledCollapse ghost collapsible="header">
        {swaps.map((swap, index) => (
          <Collapse.Panel
            key={index}
            header={
              swap.name
                ? `${swap.name} (${t('Placeholder')} ${index + 1})`
                : `${t('Placeholder')} ${index + 1}`
            }
          >
            <PlaceholderItem
              dsData={dsData}
              key={index}
              swap={swap}
              sliceId={sliceId}
              onSwapChange={updatedSwap => updateSwap(index, updatedSwap)}
            />
          </Collapse.Panel>
        ))}
      </StyledCollapse>
    );
  },
);
