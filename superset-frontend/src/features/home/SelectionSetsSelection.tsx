import React, { useCallback, useEffect, useRef } from 'react';
import { styled, t } from '@superset-ui/core';
import { useDispatch, useSelector } from 'react-redux';

import Icons from 'src/components/Icons';
import { useIsRouteActive } from '../../hooks/useIsRouteActive';
import { SelectionSetsSelect } from '../../dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectionSet/SelectionSetSelect';
import { DualSelectionSetSelect } from '../../dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectionSet/DualSelectionSetSelect';
import {
  selectorNamePlural,
  setSelectionMode,
} from '../../dashboard/components/nativeFilters/constants';
import { RootState } from '../../dashboard/types';
import {
  restoreSelectionsFromStorage,
  setSelectedSelection,
} from '../../dashboard/reducers/selectionSetsSlice';
import {
  getSelectionsRestoreKey,
  saveSelectionToStorage,
} from '../../dashboard/reducers/utils/utils';
import { theme } from '../../preamble';

const Wrapper = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 7}px;
  margin-right: ${({ theme }) => theme.gridUnit * 5}px;
  align-items: center;
`;

const ElementWrapper = styled.div`
  padding-bottom: ${({ theme }) => theme.gridUnit * 0.5}px;
`;

const ResetButton = styled.button`
  display: flex;
  align-items: center;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  svg {
    transition: color 0.2s;
  }
  &:hover svg {
    color: ${({ theme }) => theme.colors.grayscale.base};
  }
`;

const ALL_SELECTION_TYPES = [
  setSelectionMode.market,
  setSelectionMode.marketAll,
  setSelectionMode.product,
  setSelectionMode.productAll,
  setSelectionMode.period,
] as const;

export const SelectionSetsSelection = () => {
  const isWelcomePage = useIsRouteActive('/welcome');
  const dispatch = useDispatch();
  const userId = useSelector((state: RootState) => state.user?.userId);
  const { companies, orders } = useSelector((state: RootState) => state.orders);
  const lastRestoredKey = useRef<string | null>(null);

  useEffect(() => {
    const companyId = companies.selectedValue?.id;
    const orderId = orders.selectedValue?.id;
    if (
      !companies.loaded ||
      !orders.loaded ||
      !companyId ||
      !orderId ||
      !userId
    ) {
      return;
    }
    const currentKey = getSelectionsRestoreKey({ userId, companyId, orderId });
    if (lastRestoredKey.current !== currentKey) {
      lastRestoredKey.current = currentKey;
      dispatch(
        restoreSelectionsFromStorage({
          userId,
          companyId,
          orderId,
        }),
      );
    }
  }, [
    companies.loaded,
    orders.loaded,
    companies.selectedValue?.id,
    orders.selectedValue?.id,
    userId,
    dispatch,
  ]);

  const handleReset = useCallback(() => {
    const companyId = companies.selectedValue?.id;
    const orderId = orders.selectedValue?.id;
    ALL_SELECTION_TYPES.forEach(selectionType => {
      dispatch(setSelectedSelection({ selectionType, selection: null }));
      if (userId && companyId && orderId) {
        saveSelectionToStorage(userId, companyId, orderId, selectionType, null);
      }
    });
  }, [dispatch, userId, companies.selectedValue?.id, orders.selectedValue?.id]);

  if (!isWelcomePage) {
    return null;
  }

  return (
    <Wrapper>
      <ResetButton onClick={handleReset} title={t('Reset all selections')}>
        <Icons.RefreshMirrored
          style={{ marginBottom: theme.gridUnit * 1.2 }}
          iconSize="xl"
          iconColor={theme.colors.grayscale.light1}
        />
      </ResetButton>
      <ElementWrapper>
        <DualSelectionSetSelect
          selectionType={setSelectionMode.market}
          selectionTypeAll={setSelectionMode.marketAll}
          label={t(selectorNamePlural.markets)}
        />
      </ElementWrapper>
      <ElementWrapper>
        <DualSelectionSetSelect
          selectionType={setSelectionMode.product}
          selectionTypeAll={setSelectionMode.productAll}
          label={t(selectorNamePlural.products)}
        />
      </ElementWrapper>
      <ElementWrapper>
        <SelectionSetsSelect
          selectionType={setSelectionMode.period}
          label={t(selectorNamePlural.periods)}
        />
      </ElementWrapper>
    </Wrapper>
  );
};
