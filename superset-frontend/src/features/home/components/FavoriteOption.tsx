import React from 'react';
import { styled } from '@superset-ui/core';
import Icons from '../../../components/Icons';
import { OptionType } from '../../../dashboard/reducers/ordersSlice';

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

const STAR_COLOR = '#FBC700';

const StarButton = styled.span`
  display: inline-flex;
  align-items: center;
  min-width: fit-content;
  cursor: pointer;

  &:hover svg path {
    fill: ${STAR_COLOR};
  }
`;

type PropsType = {
  option: OptionType;
  onToggle: (option: OptionType) => void;
};

export const FavoriteOption = ({ option, onToggle }: PropsType) => (
  <LabelWrapper>
    <Label title={option.label}>{option.label}</Label>
    {option.isOnHold && <OnHold>• On hold</OnHold>}
    <StarButton
      role="button"
      onClick={e => {
        // клик по звезде не должен выбирать опцию
        e.stopPropagation();
        onToggle(option);
      }}
    >
      {option.isFavorite ? (
        <Icons.FavoriteSelected iconSize="xl" />
      ) : (
        <Icons.FavoriteUnselected iconSize="xl" />
      )}
    </StarButton>
  </LabelWrapper>
);
