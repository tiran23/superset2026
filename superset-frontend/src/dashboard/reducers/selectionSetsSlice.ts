import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { t } from '@superset-ui/core';
import { message } from 'antd';
import {
  getSelectionSets,
  getSelectionSetValue,
} from '../components/nativeFilters/SelectorsBar/SelectorsSet/api/selectorsSetApi';
import {
  SelectionApiType,
  SelectionModeType,
  UserSelectorsSet,
} from '../components/nativeFilters/SelectorsBar/SelectorsSet/types';
import {
  selectionTypeMap,
  setSelectionMode,
} from '../components/nativeFilters/constants';
import { RootState } from '../../views/store';
import { getSelectionsFromStorage } from './utils/utils';

export type SelectionSetState = {
  options: {
    mySets: UserSelectorsSet[];
    sharedSets: UserSelectorsSet[];
  };
  selectedValue: UserSelectorsSet | null;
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

const initialSelectionState: SelectionSetState = {
  options: {
    mySets: [],
    sharedSets: [],
  },
  selectedValue: null,
  loading: false,
  error: null,
};

const initialState: SelectionSetsState = {
  [setSelectionMode.market]: initialSelectionState,
  [setSelectionMode.marketAll]: initialSelectionState,
  [setSelectionMode.product]: initialSelectionState,
  [setSelectionMode.productAll]: initialSelectionState,
  [setSelectionMode.period]: initialSelectionState,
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
  UserSelectorsSet,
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

export const restoreSelectionsFromStorage = createAsyncThunk<
  void,
  { userId: number; companyId: number; orderId: number }
>(
  'selectionSets/restoreFromStorage',
  async ({ userId, companyId, orderId }, { dispatch }) => {
    const stored = getSelectionsFromStorage(userId, companyId, orderId);

    const entries = Object.entries(stored).filter(
      ([, selectionId]) => selectionId !== null && selectionId !== undefined,
    ) as [SelectionModeType, number][];

    await Promise.all(
      entries.map(([selectionType]) =>
        dispatch(fetchSelectionSets({ companyId, orderId, selectionType })),
      ),
    );

    await Promise.all(
      entries.map(([selectionType, selectionId]) =>
        dispatch(fetchAndSetSelection({ selectionType, selectionId })),
      ),
    );
  },
);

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

        selectionState.loading = false;
        selectionState.options = { mySets, sharedSets };

        const preservedSelection = selectionState.selectedValue
          ? [...mySets, ...sharedSets].find(
              option => option.id === selectionState.selectedValue?.id,
            )
          : null;

        selectionState.selectedValue = preservedSelection ?? null;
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
      });
  },
});

export const { setSelectedSelection, resetSelectionSetsState } =
  selectionSetsSlice.actions;

export default selectionSetsSlice.reducer;
