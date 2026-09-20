import { useDispatch } from 'react-redux';
import { Dispatch, SetStateAction, useCallback } from 'react';
import {
  OptionType,
  resetEntityFilter,
  selectEntityAndSetOrder,
  SliceKey,
} from '../../../dashboard/reducers/ordersSlice';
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

export function useEntitySelectHandler(key: SliceKey) {
  const dispatch = useDispatch();

  return useCallback(
    (_: string, rawOption) => {
      const option: OptionType =
        typeof rawOption.label === 'string'
          ? rawOption
          : (rawOption.label.props.option ?? { ...rawOption.label.props });
      dispatch(selectEntityAndSetOrder({ key, option }));
      dispatch(resetSelectionSetsState());
      try {
        const storageKey = getStorageKey(key);
        localStorage.setItem(storageKey, JSON.stringify(option));
      } catch (e) {
        console.warn('Failed to save selected value in localStorage:', e);
      }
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
