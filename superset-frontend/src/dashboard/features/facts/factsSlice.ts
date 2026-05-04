/* eslint-disable no-param-reassign */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { ChartSwap, FactsState, GroupSwap } from './types';

const initialState: FactsState = {
  chartSwaps: [],
  tempChartSwaps: [],
  showSliceTitle: false,
  hasChanges: false,
  useGroupSwaps: false,
  // флаг для отключения обновления фактов из localStorage если есть недостающие базовые факты для дашборда
  hasMissingBaseFacts: false,
  groupSwaps: [],
  tempGroupSwaps: [],
};

export const factsSlice = createSlice({
  name: 'facts',
  initialState,
  reducers: {
    setChangesFlag: (state, action: PayloadAction<boolean>) => {
      state.hasChanges = action.payload;
    },
    updateAllChartSwaps: (
      state,
      action: PayloadAction<{ swaps: ChartSwap[] }>,
    ) => {
      state.chartSwaps = action.payload.swaps;
      state.tempChartSwaps = action.payload.swaps;
    },
    updateAllGroupSwaps: (
      state,
      action: PayloadAction<{ groupSwaps: GroupSwap[] }>,
    ) => {
      state.groupSwaps = action.payload.groupSwaps;
      state.tempGroupSwaps = action.payload.groupSwaps;
    },
    setUseGroupSwaps: (state, action: PayloadAction<boolean>) => {
      state.useGroupSwaps = action.payload;
    },
    selectTempGroupSwap: (
      state,
      action: PayloadAction<{
        groupId: number;
        selectedOptionId: number;
      }>,
    ) => {
      state.tempGroupSwaps = state.tempGroupSwaps.map(s =>
        s.groupId === action.payload.groupId
          ? { ...s, selectedOptionId: action.payload.selectedOptionId }
          : s,
      );
    },
    setHasMissingBaseFacts: (state, action: PayloadAction<boolean>) => {
      state.hasMissingBaseFacts = action.payload;
    },
    selectTempChartSwap: (
      state,
      action: PayloadAction<{
        sliceId: number | string;
        parentColId: string;
        selectedSwapId: string;
      }>,
    ) => {
      const { parentColId, selectedSwapId, sliceId } = action.payload;

      state.tempChartSwaps = state.tempChartSwaps.map(s =>
        s.sliceId === sliceId
          ? {
              ...s,
              swaps: s.swaps.map(swap =>
                swap.parentCol.id === parentColId
                  ? { ...swap, selectedSwapId }
                  : swap,
              ),
            }
          : s,
      );
    },
    applyChartSwaps: state => {
      state.groupSwaps = state.tempGroupSwaps;
      state.chartSwaps = state.tempChartSwaps;
      state.hasChanges = false;
    },
    setShowTitleFlag: (state, action: PayloadAction<boolean>) => {
      state.showSliceTitle = action.payload;
    },
  },
});

export const {
  selectTempChartSwap,
  updateAllChartSwaps,
  setChangesFlag,
  setShowTitleFlag,
  applyChartSwaps,
  updateAllGroupSwaps,
  setUseGroupSwaps,
  selectTempGroupSwap,
  setHasMissingBaseFacts,
} = factsSlice.actions;

export default factsSlice.reducer;
