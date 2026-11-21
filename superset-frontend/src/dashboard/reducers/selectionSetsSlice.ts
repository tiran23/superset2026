import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { t } from '@superset-ui/core';
import { message } from 'antd';
import {
  getSelectionSet,
  getSelectionSets,
  getSelectionSetValue,
} from '../components/nativeFilters/SelectorsBar/SelectorsSet/api/selectorsSetApi';
import {
  SelectionApiType,
  SelectionModeType,
  UserSelectorsSet,
  UserSelectorsSetWithValue,
} from '../components/nativeFilters/SelectorsBar/SelectorsSet/types';
import {
  selectionTypeMap,
  setSelectionMode,
} from '../components/nativeFilters/constants';
import { RootState } from '../../views/store';
import {
  getSelectionsFromStorage,
  getSelectionsRestoreKey,
  SelectionsKeyArgs,
} from './utils/utils';

export type SelectionSetState = {
  options: {
    mySets: UserSelectorsSet[];
    sharedSets: UserSelectorsSet[];
  };
  selectedValue: UserSelectorsSetWithValue | null;
  loading: boolean;
  error: string | null;
};

export type SelectionSetsState = {
  [setSelectionMode.market]: SelectionSetState;
  [setSelectionMode.marketAll]: SelectionSetState;
  [setSelectionMode.product]: SelectionSetState;
  [setSelectionMode.productAll]: SelectionSetState;
  [setSelectionMode.period]: SelectionSetState;
};

// Восстановление выборок из localStorage для ключа пользователь:компания:ордер.
// Дашборд собирает селекторы только после него, иначе выборка теряется
export type SelectionsRestoreState = {
  key: string | null;
  status: 'idle' | 'pending' | 'done';
};

export type SelectionSetsSliceState = SelectionSetsState & {
  restore: SelectionsRestoreState;
};

const initialSelectionState: SelectionSetState = {
  options: {
    mySets: [],
    sharedSets: [],
  },
  selectedValue: null,
  loading: false,
  error: null,
};

const initialState: SelectionSetsSliceState = {
  [setSelectionMode.market]: initialSelectionState,
  [setSelectionMode.marketAll]: initialSelectionState,
  [setSelectionMode.product]: initialSelectionState,
  [setSelectionMode.productAll]: initialSelectionState,
  [setSelectionMode.period]: initialSelectionState,
  restore: { key: null, status: 'idle' },
};

type FetchArgs = {
  companyId: number;
  orderId: number;
  selectionType: SelectionModeType;
};

export const fetchSelectionSets = createAsyncThunk<
  { mySets: UserSelectorsSet[]; sharedSets: UserSelectorsSet[] },
  FetchArgs
>('selectionSets/fetch', async ({ companyId, orderId, selectionType }) => {
  const selectionApiType: SelectionApiType = selectionTypeMap[selectionType];
  const { mySets, sharedSets } = await getSelectionSets(
    companyId,
    orderId,
    selectionApiType,
  );
  return { mySets, sharedSets };
});

export const fetchAndSetSelection = createAsyncThunk<
  UserSelectorsSetWithValue,
  { selectionId: number; selectionType: SelectionModeType }
>(
  'selectionSets/fetchAndSetSelection',
  async ({ selectionId, selectionType }, { getState }) => {
    const state = getState() as RootState;
    const { mySets, sharedSets } = state.selectionSets[selectionType].options;

    const selectedItem = [...mySets, ...sharedSets].find(
      item => item.id === selectionId,
    );

    if (!selectedItem) {
      throw new Error('Selection not found');
    }

    const { selectorsValue } = await getSelectionSetValue(selectionId);
    return {
      ...selectedItem,
      selectors_value: selectorsValue,
    };
  },
);

export const restoreSelection = createAsyncThunk<
  UserSelectorsSetWithValue,
  SelectionsKeyArgs & { selectionType: SelectionModeType; selectionId: number }
>('selectionSets/restoreSelection', async ({ selectionId, userId }) => {
  const set = await getSelectionSet(selectionId);
  return {
    id: set.id,
    name: set.name,
    updated_at: set.updated_at,
    value_type: set.value_type,
    is_mine: set.owner_id === userId,
    is_shared: set.is_shared,
    is_shared_internal: set.is_shared_internal,
    selectors_value: set.selectors_value,
  };
});

export const restoreSelectionsFromStorage = createAsyncThunk<
  void,
  SelectionsKeyArgs
>(
  'selectionSets/restoreFromStorage',
  async ({ userId, companyId, orderId }, { dispatch }) => {
    const stored = getSelectionsFromStorage(userId, companyId, orderId);

    const entries = Object.entries(stored).filter(
      ([, selectionId]) => selectionId !== null && selectionId !== undefined,
    ) as [SelectionModeType, number][];

    await Promise.all(
      entries.map(([selectionType, selectionId]) =>
        dispatch(
          restoreSelection({
            userId,
            companyId,
            orderId,
            selectionType,
            selectionId,
          }),
        ),
      ),
    );
  },
);

// Результаты устаревшего восстановления (ордер успели сменить) не в счёт
const isCurrentRestore = (
  state: SelectionSetsSliceState,
  args: SelectionsKeyArgs,
) => state.restore.key === getSelectionsRestoreKey(args);

const finishRestore = (
  state: SelectionSetsSliceState,
  args: SelectionsKeyArgs,
) => {
  if (isCurrentRestore(state, args)) {
    state.restore.status = 'done';
  }
};

export const selectionSetsSlice = createSlice({
  name: 'selectionSets',
  initialState,
  reducers: {
    setSelectedSelection: (
      state,
      action: PayloadAction<{
        selectionType: SelectionModeType;
        selection: UserSelectorsSet | null;
      }>,
    ) => {
      const { selectionType, selection } = action.payload;
      state[selectionType].selectedValue = selection;
    },
    resetSelectionSetsState: (
      state,
      action: PayloadAction<SelectionModeType | undefined>,
    ) => {
      const selectionType = action.payload;

      if (selectionType) {
        state[selectionType] = initialSelectionState;
        return;
      }

      state[setSelectionMode.market] = initialSelectionState;
      state[setSelectionMode.marketAll] = initialSelectionState;
      state[setSelectionMode.product] = initialSelectionState;
      state[setSelectionMode.productAll] = initialSelectionState;
      state[setSelectionMode.period] = initialSelectionState;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(fetchSelectionSets.pending, (state, action) => {
        const { selectionType } = action.meta.arg;
        state[selectionType].loading = true;
        state[selectionType].error = null;
      })
      .addCase(fetchSelectionSets.fulfilled, (state, action) => {
        const { selectionType } = action.meta.arg;
        const { mySets, sharedSets } = action.payload;
        const selectionState = state[selectionType];
        const { selectedValue } = selectionState;

        selectionState.loading = false;
        selectionState.options = { mySets, sharedSets };

        const preservedSelection = selectedValue
          ? [...mySets, ...sharedSets].find(
              option => option.id === selectedValue.id,
            )
          : null;

        // В списке выборки приходят без selectors_value: значение,
        // загруженное fetchAndSetSelection, переносим, иначе оно теряется
        selectionState.selectedValue = preservedSelection
          ? {
              ...preservedSelection,
              selectors_value: selectedValue?.selectors_value,
            }
          : null;
      })
      .addCase(fetchSelectionSets.rejected, (state, action) => {
        const { selectionType } = action.meta.arg;
        const selectionState = state[selectionType];

        selectionState.loading = false;
        selectionState.options = { mySets: [], sharedSets: [] };
        selectionState.selectedValue = null;
        selectionState.error = t('Failed to fetch selection sets');
      })
      .addCase(fetchAndSetSelection.fulfilled, (state, action) => {
        const { selectionType } = action.meta.arg;
        state[selectionType].selectedValue = action.payload;
      })
      .addCase(fetchAndSetSelection.rejected, () => {
        message.warning(t('Failed to load saved selection value'), 3);
      })
      .addCase(restoreSelection.pending, (state, action) => {
        state[action.meta.arg.selectionType].loading = true;
      })
      .addCase(restoreSelection.fulfilled, (state, action) => {
        const selectionState = state[action.meta.arg.selectionType];
        selectionState.loading = false;
        if (isCurrentRestore(state, action.meta.arg)) {
          selectionState.selectedValue = action.payload;
        }
      })
      .addCase(restoreSelection.rejected, (state, action) => {
        state[action.meta.arg.selectionType].loading = false;
        if (isCurrentRestore(state, action.meta.arg)) {
          message.warning(t('Failed to load saved selection value'), 3);
        }
      })
      .addCase(restoreSelectionsFromStorage.pending, (state, action) => {
        state.restore = {
          key: getSelectionsRestoreKey(action.meta.arg),
          status: 'pending',
        };
      })
      .addCase(restoreSelectionsFromStorage.fulfilled, (state, action) => {
        finishRestore(state, action.meta.arg);
      })
      .addCase(restoreSelectionsFromStorage.rejected, (state, action) => {
        finishRestore(state, action.meta.arg);
      });
  },
});

export const { setSelectedSelection, resetSelectionSetsState } =
  selectionSetsSlice.actions;

export default selectionSetsSlice.reducer;
