import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SupersetClient } from '@superset-ui/core';

const mockPeriodNameMapping: PeriodNameMappingOption[] = [
  {
    id: 1,
    alias: 'MAT',
    period_variant: 'current',
    period_value: 'last_12_month|-|last_52_week',
    comparison_period_value:
      'analogous_period_last_year|-|previous_period|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 2,
    alias: 'MAT-1',
    period_variant: 'comparison',
    period_value: 'last_12_month|-|last_52_week',
    comparison_period_value: 'analogous_period_last_year|-|previous_period',
    use_alias: true,
    use_last_period_date: false,
    use_label: false,
  },

  {
    id: 3,
    alias: 'YA',
    period_variant: 'comparison',
    period_value: 'custom',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: false,
    use_label: false,
  },
  {
    id: 4,
    alias: 'PP',
    period_variant: 'comparison',
    period_value: 'custom',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: false,
    use_label: false,
  },
  {
    id: 3,
    alias: 'YTD',
    period_variant: 'current',
    period_value: 'YTD_week|-|YTD_month',
    comparison_period_value:
      'analogous_period_last_year|-|previous_period|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 4,
    alias: 'YTD-1',
    period_variant: 'comparison',
    period_value: 'YTD_week|-|YTD_month',
    comparison_period_value: 'analogous_period_last_year|-|previous_period',
    use_alias: true,
    use_last_period_date: false,
    use_label: false,
  },
  {
    id: 5,
    alias: '',
    period_variant: 'current|-|comparison',
    period_value: 'last_month|-|last_week',
    comparison_period_value: 'analogous_period_last_year|-|previous_period',
    use_alias: false,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 6,
    alias: 'L4W',
    period_variant: 'current|-|comparison',
    period_value: 'last_4_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 7,
    alias: 'L4W',
    period_variant: 'current',
    period_value: 'last_4_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 8,
    alias: 'L4W-1',
    period_variant: 'comparison',
    period_value: 'last_4_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 9,
    alias: 'L5W',
    period_variant: 'current|-|comparison',
    period_value: 'last_5_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 10,
    alias: 'L5W',
    period_variant: 'current',
    period_value: 'last_5_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 11,
    alias: 'L5W-1',
    period_variant: 'comparison',
    period_value: 'last_5_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 10,
    alias: 'L8W',
    period_variant: 'current|-|comparison',
    period_value: 'last_8_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 12,
    alias: 'L8W',
    period_variant: 'current',
    period_value: 'last_8_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 11,
    alias: 'L8W-1',
    period_variant: 'comparison',
    period_value: 'last_8_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 12,
    alias: 'L9W',
    period_variant: 'current|-|comparison',
    period_value: 'last_9_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 13,
    alias: 'L9W',
    period_variant: 'current',
    period_value: 'last_9_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 13,
    alias: 'L9W-1',
    period_variant: 'comparison',
    period_value: 'last_9_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 14,
    alias: 'L12W',
    period_variant: 'current|-|comparison',
    period_value: 'last_12_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 14,
    alias: 'L12W',
    period_variant: 'current',
    period_value: 'last_12_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 15,
    alias: 'L12W-1',
    period_variant: 'comparison',
    period_value: 'last_12_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 16,
    alias: 'L13W',
    period_variant: 'current|-|comparison',
    period_value: 'last_13_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 17,
    alias: 'L13W',
    period_variant: 'current',
    period_value: 'last_13_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 18,
    alias: 'L13W-1',
    period_variant: 'comparison',
    period_value: 'last_13_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 19,
    alias: 'L26W',
    period_variant: 'current|-|comparison',
    period_value: 'last_26_week',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 20,
    alias: 'L26W',
    period_variant: 'current',
    period_value: 'last_26_week',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 21,
    alias: 'L26W-1',
    period_variant: 'comparison',
    period_value: 'last_26_week',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 22,
    alias: '',
    period_variant: 'current',
    period_value: 'custom',
    comparison_period_value: 'analogous_period_last_year|-|previous_period',
    use_alias: false,
    use_last_period_date: false,
    use_label: true,
  },
  {
    id: 23,
    alias: 'L2M',
    period_variant: 'current|-|comparison',
    period_value: 'last_2_month',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 24,
    alias: 'L2M',
    period_variant: 'current',
    period_value: 'last_2_month',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 25,
    alias: 'L2M-1',
    period_variant: 'comparison',
    period_value: 'last_2_month',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 26,
    alias: 'L3M',
    period_variant: 'current|-|comparison',
    period_value: 'last_3_month',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 27,
    alias: 'L3M',
    period_variant: 'current',
    period_value: 'last_3_month',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 28,
    alias: 'L3M-1',
    period_variant: 'comparison',
    period_value: 'last_3_month',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 29,
    alias: 'L6M',
    period_variant: 'current|-|comparison',
    period_value: 'last_6_month',
    comparison_period_value: 'previous_period',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 30,
    alias: 'L6M',
    period_variant: 'current',
    period_value: 'last_6_month',
    comparison_period_value: 'analogous_period_last_year|-|custom',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 31,
    alias: 'L6M-1',
    period_variant: 'comparison',
    period_value: 'last_6_month',
    comparison_period_value: 'analogous_period_last_year',
    use_alias: true,
    use_last_period_date: true,
    use_label: false,
  },
  {
    id: 32,
    alias: '',
    period_variant: 'comparison',
    period_value:
      'last_month|-|last_2_month|-|last_3_month|-|last_6_month|-|last_12_month|-|YTD_month|-|YTD_week|-|last_week|-|last_4_week|-|last_5_week|-|last_8_week|-|last_9_week|-|last_12_week|-|last_13_week|-|last_26_week|-|last_52_week',
    comparison_period_value: 'custom',
    use_alias: false,
    use_last_period_date: false,
    use_label: true,
  },
  {
    id: 33,
    alias: '',
    period_variant: 'current|-|comparison',
    period_value: 'custom',
    comparison_period_value: 'custom',
    use_alias: false,
    use_last_period_date: false,
    use_label: true,
  },
];

type LevelType = 'full' | 'short' | 'custom';

export type ExternalCode = {
  ext_code: string;
  id: number;
  sdesc: string | null;
  ldesc: string | null;
  sdesc_ru: string;
  ldesc_ru: string | null;
  calc_rule: string | null;
  calc_rule_ru: string | null;
  calc_rule_ecode: string | null;
  calc_rule_sql: string;
  fact_type: string;
  definition: string | null;
  calc_rule_sql_parsed: string | null;
  source_data_column: string | null;
};

export type PeriodNameMappingOption = {
  id: number;
  alias: string;
  period_variant: string;
  period_value: string;
  use_alias: boolean;
  use_last_period_date: boolean;
  use_label: boolean;
  comparison_period_value: string;
};

export type LevelOption = {
  type: LevelType;
  customLevel?: number;
};

export type LastNOptionsType = {
  isChartsLevelOnly: boolean;
  chartLevel: LevelOption;
  selectorLevel: LevelOption;
  constructorLevel: LevelOption;
};

export type ProductGroup = {
  id: number;
  name: string;
  lessThen: number | undefined;
  active: boolean;
  isDefault: boolean;
};

export type ProductGroupOption = {
  groupEnabled: boolean;
  hasChanges: boolean;
  usePeriod?: boolean;
  externalCodeToGroup: ExternalCode | undefined;
  type: 'percent' | 'value';
  groups: ProductGroup[];
};

// Настройки per-chart (customChartSettings)

export interface SortColumnEntry {
  column: string;
  order: 'asc' | 'desc';
  columnName?: string;
  columnValue?: string;
}

export interface BubbleChartSettings {
  maxBubbleSize?: number;
  rowLimit?: number;
}

export interface TableChartSettings {
  sortColumns?: SortColumnEntry[];
}

export interface PivotShowItemsSettings {
  showItems?: {
    showNewItems: boolean;
    showHiddenItems: boolean;
  };
}

export type ChartSettingsMap = BubbleChartSettings &
  TableChartSettings &
  PivotShowItemsSettings;
export type ChartSettingKey = keyof ChartSettingsMap;

export type CustomChartSetting = {
  sliceId: number;
  vizType: string;
} & Partial<ChartSettingsMap>;

export type CustomizeStateType = {
  lastNOptions: LastNOptionsType;
  tempLastNOptions: LastNOptionsType;
  externalCodes: ExternalCode[];
  productGroupOptions: ProductGroupOption;
  customChartSettings: CustomChartSetting[];
  tempCustomChartSettings: CustomChartSetting[];
  periodNameMapping: PeriodNameMappingOption[];
};

const initialLastNConfig: LastNOptionsType = {
  isChartsLevelOnly: true,
  chartLevel: {
    type: 'custom',
    customLevel: 3,
  },
  constructorLevel: {
    type: 'full',
  },
  selectorLevel: {
    type: 'full',
  },
};

const initialProductGroupOptions: ProductGroupOption = {
  groupEnabled: true,
  hasChanges: false,
  externalCodeToGroup: undefined,
  type: 'value',
  usePeriod: false,
  groups: [
    {
      id: 1,
      name: 'Эконом',
      lessThen: 80,
      active: true,
      isDefault: true,
    },
    {
      id: 2,
      name: 'Средний',
      lessThen: 120,
      active: true,
      isDefault: true,
    },
    {
      id: 3,
      name: 'Премиум',
      lessThen: 150,
      active: true,
      isDefault: true,
    },
    {
      id: 4,
      name: 'Супер-Премиум',
      lessThen: 180,
      active: true,
      isDefault: false,
    },
    {
      id: 5,
      name: 'Ультра-Премиум',
      lessThen: 320,
      active: true,
      isDefault: false,
    },
  ],
};

const initialState: CustomizeStateType = {
  lastNOptions: initialLastNConfig,
  tempLastNOptions: initialLastNConfig,
  externalCodes: [],
  productGroupOptions: initialProductGroupOptions,
  customChartSettings: [],
  tempCustomChartSettings: [],
  periodNameMapping: [],
};

export const getExternalCodes = createAsyncThunk<{
  externalCodes: ExternalCode[];
}>('customize/getExternalCodes', async () => {
  try {
    const res = await SupersetClient.get({
      endpoint: `/api/v1/bi_facts/`,
    });
    const externalCodes = res.json.result;
    return { externalCodes };
  } catch {
    return {
      externalCodes: [],
    };
  }
});

export const getPeriodMappings = createAsyncThunk<{
  periodMappings: PeriodNameMappingOption[];
}>('customize/getPeriodMappings', async () => {
  try {
    const res = await SupersetClient.get({
      endpoint: `/api/v1/period_mapping/`,
    });
    const periodMappings = res.json.result;
    return { periodMappings };
  } catch {
    return {
      periodMappings: [],
    };
  }
});

export const getFactsByOrderId = createAsyncThunk<
  { factsByOrder: ExternalCode[] },
  { orderId: number }
>('customize/getFactsByOrderId', async ({ orderId }) => {
  try {
    const res = await SupersetClient.get({
      endpoint: `/api/v1/bi_facts/by-order/${orderId}`,
    });
    return { factsByOrder: res.json.result };
  } catch {
    return { factsByOrder: [] };
  }
});

export const customizeSlice = createSlice({
  name: 'customizeSlice',
  initialState,
  reducers: {
    applyConfig: (
      state: CustomizeStateType,
      action: PayloadAction<{
        config: LastNOptionsType;
      }>,
    ) => {
      const { config } = action.payload;
      state.lastNOptions = config;
      state.tempLastNOptions = config;
    },
    applyTempConfig: (state: CustomizeStateType) => {
      state.lastNOptions = state.tempLastNOptions;
      state.customChartSettings = JSON.parse(
        JSON.stringify(state.tempCustomChartSettings),
      );
    },
    addExternalCodes: (
      state: CustomizeStateType,
      action: PayloadAction<ExternalCode[]>,
    ) => {
      state.externalCodes = action.payload;
    },
    clearTempConfig: (state: CustomizeStateType) => {
      state.tempLastNOptions = initialLastNConfig;
      state.tempCustomChartSettings = JSON.parse(
        JSON.stringify(state.customChartSettings),
      );
    },
    setProductGroupOptions: (
      state: CustomizeStateType,
      action: PayloadAction<ProductGroupOption>,
    ) => {
      state.productGroupOptions = action.payload;
    },
    toggleOnltChartFlag: (state: CustomizeStateType) => {
      state.tempLastNOptions.isChartsLevelOnly =
        !state.tempLastNOptions.isChartsLevelOnly;
    },
    setGroupOptionsFlag: (state: CustomizeStateType) => {
      state.productGroupOptions.hasChanges = false;
    },
    setShowLastNLevel: (
      state: CustomizeStateType,
      action: PayloadAction<{
        key: Exclude<
          keyof typeof initialState.lastNOptions,
          'isChartsLevelOnly'
        >;
        type: LevelType;
        customLevel?: number;
      }>,
    ) => {
      const { key, type, customLevel } = action.payload;

      state.tempLastNOptions[key] = {
        type,
        customLevel,
      };
    },
    setChartSetting: (
      state: CustomizeStateType,
      action: PayloadAction<{
        sliceId: number;
        vizType: string;
        settings: Partial<ChartSettingsMap>;
        immediate?: boolean;
      }>,
    ) => {
      const { sliceId, vizType, settings, immediate } = action.payload;
      const tempIndex = state.tempCustomChartSettings.findIndex(
        s => s.sliceId === sliceId,
      );
      if (tempIndex >= 0) {
        Object.assign(state.tempCustomChartSettings[tempIndex], settings);
        // immediate=true: сортировка — пользовательское действие, пишем сразу в оба массива
        if (immediate) {
          const appliedIndex = state.customChartSettings.findIndex(
            s => s.sliceId === sliceId,
          );
          if (appliedIndex >= 0) {
            Object.assign(state.customChartSettings[appliedIndex], settings);
          } else {
            state.customChartSettings.push({ sliceId, vizType, ...settings });
          }
        }
      } else {
        // при первом маунте и пустом temp пишем в оба, чтобы они были одинаковые, и не дергалась кнопка применить в фильтрах
        const entry = { sliceId, vizType, ...settings };
        state.tempCustomChartSettings.push(entry);
        state.customChartSettings.push({ ...entry });
      }
    },
  },
  extraReducers: builder => {
    builder.addCase(getPeriodMappings.fulfilled, (state, action) => {
      state.periodNameMapping = action.payload.periodMappings;
    });
    builder.addCase(getExternalCodes.fulfilled, (state, action) => {
      state.externalCodes = action.payload.externalCodes;
      if (Array.isArray(action.payload.externalCodes)) {
        state.productGroupOptions.externalCodeToGroup =
          action.payload.externalCodes.find(
            fact => fact.ext_code === 'PE_IND_TM',
          );
      }
    });
  },
});

export const {
  setShowLastNLevel,
  toggleOnltChartFlag,
  applyTempConfig,
  clearTempConfig,
  applyConfig,
  addExternalCodes,
  setProductGroupOptions,
  setGroupOptionsFlag,
  setChartSetting,
} = customizeSlice.actions;
export default customizeSlice.reducer;
