import React from 'react';
import { styled } from '@superset-ui/core';
import { OptionType } from '../../../dashboard/reducers/ordersSlice';
import { ColorDot, LogoThumb } from './shared';

const LabelWrapper = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 5px;
`;

const OnHold = styled.span`
  font-size: 12px;
  color: ${({ theme }) => theme.colors.grayscale.light1};
  min-width: fit-content;
`;

const Label = styled.span`
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;


export const OrderLabel = (option: OptionType) => (
  <LabelWrapper>
    {option.logoBase64
      ? <LogoThumb src={option.logoBase64} alt="" />
      : option.colorPalette?.[0] && <ColorDot color={option.colorPalette[0]} />
    }
    <Label title={option.label}>{option.label}</Label>
    {option.isOnHold && <OnHold>• On hold</OnHold>}
  </LabelWrapper>
);
