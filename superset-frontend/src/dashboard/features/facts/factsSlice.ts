/* eslint-disable no-param-reassign */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { ChartSwap, FactsState, GroupSwap } from './types';
import {
  clampChartSwapSelection,
  clampSwapSelection,
  PersistedChartSwap,
} from './swapUtils';

// Точка входа данных в стейт: здесь legacy-выбор (`selectedSwapId`) из
// сохранённых конфигураций приводится к массиву `selectedSwapIds`, а с
// графиков с несколькими плейсхолдерами снимается кастомизация.
const clampChartSwapsSelection = (
  chartSwaps: PersistedChartSwap[],
): ChartSwap[] => chartSwaps.map(clampChartSwapSelection);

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
  hoveredSliceIds: [],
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
      action: PayloadAction<{ swaps: PersistedChartSwap[] }>,
    ) => {
      const swaps = clampChartSwapsSelection(action.payload.swaps);
      state.chartSwaps = swaps;
      state.tempChartSwaps = swaps;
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
        selectedSwapIds: string[];
      }>,
    ) => {
      const { parentColId, selectedSwapIds, sliceId } = action.payload;

      state.tempChartSwaps = state.tempChartSwaps.map(s =>
        s.sliceId === sliceId
          ? {
              ...s,
              swaps: s.swaps.map(swap =>
                swap.parentCol.id === parentColId
                  ? { ...swap, selectedSwapIds }
                  : swap,
              ),
            }
          : s,
      );
    },
    customizeTempChartSwap: (
      state,
      action: PayloadAction<{
        sliceId: number | string;
        parentColId: string;
        customizedSwapIds: string[];
      }>,
    ) => {
      const { sliceId, parentColId, customizedSwapIds } = action.payload;

      state.tempChartSwaps = state.tempChartSwaps.map(s =>
        s.sliceId === sliceId
          ? {
              ...s,
              swaps: s.swaps.map(swap =>
                swap.parentCol.id === parentColId
                  ? clampSwapSelection({
                      ...swap,
                      customizedSwapIds,
                      // Отобранные в модалке факты сразу становятся выбранными
                      // значениями селектора (лишние отрежет `dashboardCount`)
                      selectedSwapIds: customizedSwapIds,
                    })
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
    setHoveredSwapSlices: (state, action: PayloadAction<number[]>) => {
      state.hoveredSliceIds = action.payload;
    },
  },
});

export const {
  selectTempChartSwap,
  customizeTempChartSwap,
  updateAllChartSwaps,
  setChangesFlag,
  setShowTitleFlag,
  applyChartSwaps,
  updateAllGroupSwaps,
  setUseGroupSwaps,
  selectTempGroupSwap,
  setHasMissingBaseFacts,
  setHoveredSwapSlices,
} = factsSlice.actions;

export default factsSlice.reducer;
