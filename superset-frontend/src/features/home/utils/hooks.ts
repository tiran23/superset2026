import { useDispatch } from 'react-redux';
import { Dispatch, SetStateAction, useCallback } from 'react';
import { AnyAction } from 'redux';
import { ThunkDispatch } from 'redux-thunk';
import {
  resetEntityFilter,
  selectEntityAndSetOrder,
  SliceKey,
} from '../../../dashboard/reducers/ordersSlice';
import { OptionType } from '../../user/types';
import { ORDERS_STORAGE_KEYS } from '../../../constants';
import { resetSelectionSetsState } from '../../../dashboard/reducers/selectionSetsSlice';

const getStorageKey = (key: SliceKey) => {
  switch (key) {
    case 'companies': {
      return ORDERS_STORAGE_KEYS.companies;
    }
    case 'orders': {
      return ORDERS_STORAGE_KEYS.orders;
    }
    default:
      return '';
  }
};

// Запоминает выбор ордера/компании: его подхватит следующее открытие
export function persistOrdersEntity(key: SliceKey, option: OptionType) {
  try {
    const storageKey = getStorageKey(key);
    localStorage.setItem(storageKey, JSON.stringify(option));
  } catch (e) {
    console.warn('Failed to save selected value in localStorage:', e);
  }
}

// selectEntityAndSetOrder — thunk: обычный Dispatch<AnyAction> его не примет
export type OrdersDispatch = ThunkDispatch<unknown, unknown, AnyAction>;

// Выбор ордера/компании — так же, как из шапки: в стор и в localStorage,
// выборки шапки привязаны к ордеру и сбрасываются
export function selectOrdersEntity(
  dispatch: OrdersDispatch,
  key: SliceKey,
  option: OptionType,
) {
  dispatch(selectEntityAndSetOrder({ key, option }));
  dispatch(resetSelectionSetsState());
  persistOrdersEntity(key, option);
}

export function useEntitySelectHandler(key: SliceKey) {
  const dispatch = useDispatch<OrdersDispatch>();

  return useCallback(
    (_: string, rawOption) => {
      const option: OptionType =
        typeof rawOption.label === 'string'
          ? rawOption
          : rawOption.label.props.option ?? { ...rawOption.label.props };
      selectOrdersEntity(dispatch, key, option);
    },
    [dispatch, key],
  );
}

export const useDropdownVisibleChange = (
  key: SliceKey,
  setter: Dispatch<SetStateAction<string>>,
) => {
  const dispatch = useDispatch();

  return useCallback(
    (open: boolean) => {
      if (!open) {
        dispatch(resetEntityFilter({ key }));
        setter('');
      }
    },
    [dispatch, key, setter],
  );
};

export const useSearchChange = <T>(setter: Dispatch<SetStateAction<T>>) =>
  useCallback((value: T) => setter(value), [setter]);
