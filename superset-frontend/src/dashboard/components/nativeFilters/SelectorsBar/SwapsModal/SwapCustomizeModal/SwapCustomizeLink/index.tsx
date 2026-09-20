import React, { useCallback } from 'react';
import { styled } from '@superset-ui/core';
import { useDispatch } from 'react-redux';
import Button from 'src/components/Button';
import { SwapData } from 'src/dashboard/features/facts/types';
import {
  customizeTempChartSwap,
  setChangesFlag,
} from 'src/dashboard/features/facts/factsSlice';
import { useTheme } from '@emotion/react';
import SwapCustomizeConfigModal from '../SwapCustomizeConfigModal/SwapCustomizeConfigModal';
import { useModalState } from '../../../hooks/useModalState';

interface Props {
  swap: SwapData;
  sliceId: number | string;
  onClick?: () => void;
  children?: React.ReactNode;
}

// Кнопка не должна перекрашивать заголовок селектора: наследует шрифт и цвет
const IconButton = styled(Button)`
  padding: 0;
  height: min-content;
  line-height: inherit;
  border: none;
  box-shadow: none;
  gap: 5px;
  font: inherit;
  color: inherit;
  text-transform: none;
  &:hover,
  :focus {
    border: none;
    box-shadow: none;
    outline: none;
    color: inherit;
  }
`;

const SwapCustomizeLink = ({ swap, sliceId, onClick, children }: Props) => {
  const { isOpen, open, close } = useModalState(onClick);
  const dispatch = useDispatch();

  const theme = useTheme();

  const handleSubmit = useCallback(
    (checkedFacts: { key: string; title: string }[]) => {
      dispatch(setChangesFlag(true));
      dispatch(
        customizeTempChartSwap({
          sliceId,
          parentColId: swap.parentCol.id,
          customizedSwapIds: checkedFacts.map(fact => fact.key),
        }),
      );
      close();
    },
    [close, dispatch, sliceId, swap.parentCol.id],
  );

  return (
    <>
      <IconButton
        buttonStyle="link"
        buttonSize="small"
        showMarginRight={false}
        onClick={open}
        style={{ color: theme.colors.grayscale.dark1 }}
      >
        {children}
      </IconButton>
      <SwapCustomizeConfigModal
        isOpen={isOpen}
        swap={swap}
        onSave={handleSubmit}
        onCancel={close}
      />
    </>
  );
};

export default React.memo(SwapCustomizeLink);
