/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import { useCallback } from 'react';
import { omit } from 'lodash';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import {
  PeriodOption,
  SelectorOption,
} from 'src/dashboard/features/selectors/types';
import { updateSelectorByKey } from 'src/dashboard/features/selectors/selectorsSlice';
import { removeCustomPeriodFromStorage } from '../../FilterBar/utils';
import { selectorModalType } from '../../constants';

type PeriodKey = 'period' | 'comparisonPeriod';

const firstAvailable = (options: PeriodOption[]) =>
  options.find(option => !option.isNotActive);

// Period selectors are always single-valued, but the shared `Param` type allows
// an array, so narrow it before reading `value`.
const optionValue = (selected: SelectorOption | SelectorOption[]) =>
  (Array.isArray(selected) ? selected[0] : selected)?.value as
    | string
    | undefined;

/**
 * Apply/delete actions for the custom periods listed in the "my periods" mode
 * of the Period and Comparison Period modals.
 */
export function useCustomPeriodActions(modalType: PeriodKey) {
  const dispatch = useDispatch();

  const period = useSelector(
    (state: RootState) => state.selectors.selectors.period,
  );
  const comparisonPeriod = useSelector(
    (state: RootState) => state.selectors.selectors.comparisonPeriod,
  );
  const userId = useSelector<any, number>(({ user }) => user?.userId);
  const dashboardId = useSelector<any, number>(
    ({ dashboardInfo }) => dashboardInfo?.id,
  );
  const {
    orders: { selectedValue: selectedOrder },
    companies: { selectedValue: selectedCompany },
  } = useSelector((state: RootState) => state.orders);

  const isComparisonPeriod = modalType === selectorModalType.comparisonPeriod;
  const selector = isComparisonPeriod ? comparisonPeriod : period;
  const periodValue = optionValue(period.selectedOptions);

  const selectedValue = optionValue(selector.selectedOptions);

  // Rebuilds the Comparison Period list for the given period, the same way
  // `resetComparisonPeriod` does in FilterBar/index.tsx.
  const comparisonUpdatesFor = useCallback(
    (
      nextPeriodValue: string | undefined,
      dictOptions = comparisonPeriod.dictOptions,
    ) => {
      const options = (nextPeriodValue && dictOptions[nextPeriodValue]) || [];
      const selectedOptions = firstAvailable(options);
      return {
        options,
        selectedOptions,
        isValueCustom: !!selectedOptions?.isCustom,
      };
    },
    [comparisonPeriod.dictOptions],
  );

  const applyPeriod = useCallback(
    (option: PeriodOption) => {
      dispatch(
        updateSelectorByKey({
          key: modalType,
          updates: {
            selectedOptions: option,
            isValueCustom: true,
          },
        }),
      );
      if (!isComparisonPeriod) {
        dispatch(
          updateSelectorByKey({
            key: 'comparisonPeriod',
            updates: comparisonUpdatesFor(String(option.value)),
          }),
        );
      }
    },
    [dispatch, modalType, isComparisonPeriod, comparisonUpdatesFor],
  );

  const deletePeriod = useCallback(
    async (option: PeriodOption) => {
      const nextOptions = selector.options.filter(
        item => item.value !== option.value,
      );
      const wasSelected = selectedValue === option.value;
      const fallbackSelected = wasSelected
        ? firstAvailable(nextOptions)
        : undefined;
      const selectionUpdates = wasSelected
        ? {
            selectedOptions: fallbackSelected,
            isValueCustom: !!fallbackSelected?.isCustom,
          }
        : {};

      if (isComparisonPeriod) {
        dispatch(
          updateSelectorByKey({
            key: 'comparisonPeriod',
            updates: {
              options: nextOptions,
              ...(periodValue && {
                dictOptions: {
                  ...comparisonPeriod.dictOptions,
                  [periodValue]: (
                    comparisonPeriod.dictOptions[periodValue] || []
                  ).filter(item => item.value !== option.value),
                },
              }),
              ...selectionUpdates,
            },
          }),
        );
      } else {
        // Comparison periods are stored per period, so the ones built for the
        // deleted period go with it.
        const nextDictOptions = omit(
          comparisonPeriod.dictOptions,
          String(option.value),
        );
        dispatch(
          updateSelectorByKey({
            key: 'period',
            updates: { options: nextOptions, ...selectionUpdates },
          }),
        );
        dispatch(
          updateSelectorByKey({
            key: 'comparisonPeriod',
            updates: {
              dictOptions: nextDictOptions,
              ...(wasSelected
                ? comparisonUpdatesFor(
                    fallbackSelected && String(fallbackSelected.value),
                    nextDictOptions,
                  )
                : {}),
            },
          }),
        );
      }

      await removeCustomPeriodFromStorage({
        userId,
        dashboardId,
        orderId: selectedOrder?.id as number,
        companyId: selectedCompany?.id as number,
        key: modalType,
        value: String(option.value),
        periodValue,
        fallbackSelected,
        scope: option.scope,
        periodType: period.periodType,
      });
    },
    [
      dispatch,
      modalType,
      isComparisonPeriod,
      selector.options,
      selectedValue,
      comparisonPeriod.dictOptions,
      comparisonUpdatesFor,
      periodValue,
      period.periodType,
      userId,
      dashboardId,
      selectedOrder?.id,
      selectedCompany?.id,
    ],
  );

  return { applyPeriod, deletePeriod };
}
