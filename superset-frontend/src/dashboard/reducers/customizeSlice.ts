import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { Comparator } from '@superset-ui/chart-controls';
import { SupersetClient } from '@superset-ui/core';
import {
  AxisAlignGroup,
  AxisAlignGroupRuntime,
  AxisMetrics,
} from 'src/dashboard/features/axisAlign/types';
import { computeSharedAxisSettings } from 'src/dashboard/features/axisAlign/utils';
import {
  ByodFieldPolicy,
  ByodLayoutState,
  createEmptyByodLayout,
} from '../features/byod';

export type LevelType = 'full' | 'short' | 'custom';
export type ConditionType = 'and' | 'or' | 'all';
export type MarketSelectionType = 'all' | '100' | 'custom';
export const FACT_FILTER_PERIODS = [
  'period',
  'comparison',
  'comparison_prev',
] as const;
export type PeriodSelectionType = (typeof FACT_FILTER_PERIODS)[number];

export interface FactFilters {
  useFilters: boolean;
  filtersDisabled?: boolean;
  filterDatasource:
    | {
        id: number;
        table_name: string;
      }
    | undefined;
  filters: FactFilter[];
  tempFilters: FactFilter[];
  filtersSettings: FactFiltersSettings[];
  filteredProdTags: string[];
}
export interface FactFiltersSettings {
  filtedFact: ExternalCode[];
  marketSelection: MarketSelectionType;
  periodSelection: PeriodSelectionType[];
  marketCondition: ConditionType;
  factCondition: ConditionType;
  periodCondition: ConditionType;
}
type FactFiltersSettingsInput = Omit<FactFiltersSettings, 'periodSelection'> & {
  periodSelection: PeriodSelectionType | PeriodSelectionType[] | 'all';
};
export interface FactFilter {
  id: number;
  filtedFact: ExternalCode;
  selectedMarketTags: string[];
  selectedPeriodTags: string[];
  factCondition: ConditionType;
  marketCondition: ConditionType;
  periodCondition: ConditionType;
  filterValue: {
    operator?: Comparator;
    targetValue?: number;
    targetValueLeft?: number;
    targetValueRight?: number;
  };
}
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

// добавляем ext_code type
export type ExternalCode = {
  ext_code: string;
  id: number;
  sdesc_ru: string;
  ldesc_ru: string | null;
  calc_rule_ru: string | null;
  calc_rule_ecode: string | null;
  definition: string | null;
  calc_rule_sql_parsed: string | null;
  fact_type?: string;
  name_rating?: string | null;
  display_order_rating?: number | null;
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

export type ProductAttributeRow = Record<string, string | null> & {
  fulldesc: string;
  hier_num: number;
};

export const COLOR_BINDING_SELECTOR_TYPE = 'color_binding';

export type ColorBindingSource = 'market' | 'product';

export type ColorBindingConfig = {
  enabled: boolean;
  source: ColorBindingSource;
};

export const DEFAULT_COLOR_BINDING: ColorBindingConfig = {
  enabled: false,
  source: 'product',
};

export type CustomizeStateType = {
  lastNOptions: LastNOptionsType;
  tempLastNOptions: LastNOptionsType;
  externalCodes: ExternalCode[];
  factsByOrder: ExternalCode[];
  productGroupOptions: ProductGroupOption;
  customChartSettings: CustomChartSetting[];
  tempCustomChartSettings: CustomChartSetting[];
  factFilters: FactFilters;
  periodNameMapping: PeriodNameMappingOption[];
  periodNameMappingLoaded: boolean;
  additionalProductLevels: string[];
  tempAdditionalProductLevels: string[];
  productAttributes: ProductAttributeRow[];
  byodLayout: ByodLayoutState;
  tempByodLayout: ByodLayoutState;
  additionalSoftChars: string[];
  tempAdditionalSoftChars: string[];
  /**
   * Dashboard-wide Others switch. Charts keep their own `addOthersInResult`;
   * `false` hides Others on every chart where it is configured.
   * The checkbox edits `tempOthersEnabled` until Customize Apply.
   */
  othersEnabled: boolean;
  tempOthersEnabled: boolean;
  /** Persisted axis-align groups (from dashboard metadata) */
  axisAlignGroups: AxisAlignGroup[];
  /** Entity color binding, persisted in selector_configuration */
  colorBinding: ColorBindingConfig;
  /** Ephemeral coordination state while charts load */
  axisAlignRuntime: Record<string, AxisAlignGroupRuntime>;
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

const initialFactFilters: FactFilters = {
  useFilters: false,
  filterDatasource: undefined,
  filters: [],
  tempFilters: [],
  filtersSettings: [],
  filteredProdTags: [],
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

const createEmptyAxisAlignRuntime = (
  generation = 1,
): AxisAlignGroupRuntime => ({
  generation,
  status: 'idle',
  metricsByChartId: {},
  failedChartIds: [],
  skippedChartIds: [],
});

const tryFinalizeAxisAlignGroup = (
  state: CustomizeStateType,
  groupId: string,
) => {
  const group = state.axisAlignGroups.find(g => g.id === groupId);
  const runtime = state.axisAlignRuntime[groupId];
  if (!group || !runtime || runtime.status !== 'collecting') return;

  const expectedIds = group.chartIds
    .map(Number)
    .filter(id => !runtime.skippedChartIds.includes(id));

  if (!expectedIds.length) {
    runtime.status = 'fallback';
    runtime.shared = undefined;
    return;
  }

  if (runtime.failedChartIds.some(id => expectedIds.includes(id))) {
    runtime.status = 'fallback';
    runtime.shared = undefined;
    return;
  }

  const allReported = expectedIds.every(id => runtime.metricsByChartId[id]);
  if (!allReported) return;

  const shared = computeSharedAxisSettings(
    expectedIds.map(id => runtime.metricsByChartId[id]),
    { syncYAxis: Boolean(group.syncYAxis) },
  );
  if (!shared) {
    runtime.status = 'fallback';
    runtime.shared = undefined;
    return;
  }

  runtime.shared = shared;
  runtime.status = 'ready';
};

const initialState: CustomizeStateType = {
  lastNOptions: initialLastNConfig,
  tempLastNOptions: initialLastNConfig,
  externalCodes: [],
  factsByOrder: [],
  productGroupOptions: initialProductGroupOptions,
  customChartSettings: [],
  tempCustomChartSettings: [],
  factFilters: initialFactFilters,
  periodNameMapping: [],
  periodNameMappingLoaded: false,
  additionalProductLevels: [],
  tempAdditionalProductLevels: [],
  productAttributes: [],
  byodLayout: createEmptyByodLayout(),
  tempByodLayout: createEmptyByodLayout(),
  additionalSoftChars: [],
  tempAdditionalSoftChars: [],
  othersEnabled: true,
  tempOthersEnabled: true,
  axisAlignGroups: [],
  axisAlignRuntime: {},
  colorBinding: { ...DEFAULT_COLOR_BINDING },
};

/** Missing or `true` keeps the chart setting; `false` turns Others off. */
export function resolveAddOthersInResult(
  chartAddOthersInResult: unknown,
  othersEnabled: boolean | undefined,
): boolean {
  return Boolean(chartAddOthersInResult) && othersEnabled !== false;
}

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

export const fetchProductAttributes = createAsyncThunk<
  { attributes: ProductAttributeRow[] },
  {
    products: { prod_tag: string; hier_num: number }[];
    levels: string[];
    soft_chars: string[];
    rls_restriction: object;
  }
>(
  'customize/fetchProductAttributes',
  async ({ products, levels, soft_chars, rls_restriction }) => {
    if ((!levels.length && !soft_chars.length) || !products.length)
      return { attributes: [] };
    try {
      const res = await SupersetClient.post({
        endpoint: '/api/v1/chart/product_attributes',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products, levels, soft_chars, rls_restriction }),
      });
      return { attributes: res.json.result ?? [] };
    } catch {
      return { attributes: [] };
    }
  },
);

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
      state.factFilters.filters = state.factFilters.tempFilters;
      state.customChartSettings = JSON.parse(
        JSON.stringify(state.tempCustomChartSettings),
      );
      state.additionalProductLevels = [...state.tempAdditionalProductLevels];
      state.byodLayout = JSON.parse(JSON.stringify(state.tempByodLayout));
      state.additionalSoftChars = [...state.tempAdditionalSoftChars];
      state.othersEnabled = state.tempOthersEnabled;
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
      state.tempAdditionalProductLevels = [...state.additionalProductLevels];
      state.tempAdditionalSoftChars = [...state.additionalSoftChars];
      state.tempByodLayout = JSON.parse(JSON.stringify(state.byodLayout));
      state.tempOthersEnabled = state.othersEnabled;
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
    setFactFilterEnabled: (
      state: CustomizeStateType,
      action: PayloadAction<boolean>,
    ) => {
      state.factFilters.useFilters = action.payload;
    },
    setFactFilterDatasource: (
      state: CustomizeStateType,
      action: PayloadAction<{
        id: number;
        table_name: string;
      }>,
    ) => {
      state.factFilters.filterDatasource = action.payload;
    },
    setFactFilterSettings: (
      state: CustomizeStateType,
      action: PayloadAction<FactFiltersSettingsInput[]>,
    ) => {
      state.factFilters.filtersSettings = action.payload.map(setting => {
        const { periodSelection } = setting;
        return {
          ...setting,
          periodSelection:
            periodSelection === 'all'
              ? [...FACT_FILTER_PERIODS]
              : Array.isArray(periodSelection)
                ? periodSelection
                : [periodSelection],
        };
      });
    },
    setFactTempFilter: (
      state: CustomizeStateType,
      action: PayloadAction<FactFilter[]>,
    ) => {
      state.factFilters.tempFilters = action.payload;
    },
    setFilteredProdTags: (
      state: CustomizeStateType,
      action: PayloadAction<string[]>,
    ) => {
      state.factFilters.filteredProdTags = action.payload;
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
    setFactFilterDisabled: (
      state: CustomizeStateType,
      action: PayloadAction<boolean>,
    ) => {
      state.factFilters.filtersDisabled = action.payload;
    },
    restoreFactFilters: (
      state: CustomizeStateType,
      action: PayloadAction<{
        filters: FactFilter[];
        filtersDisabled?: boolean;
        filteredProdTags: string[];
      }>,
    ) => {
      const { filters, filtersDisabled, filteredProdTags } = action.payload;
      state.factFilters.filters = filters;
      state.factFilters.tempFilters = filters;
      state.factFilters.filtersDisabled = filtersDisabled;
      state.factFilters.filteredProdTags = filteredProdTags;
    },
    setTempAdditionalProductLevels: (
      state: CustomizeStateType,
      action: PayloadAction<string[]>,
    ) => {
      state.tempAdditionalProductLevels = action.payload;
    },
    resetAdditionalProductData: (state: CustomizeStateType) => {
      state.additionalProductLevels = [];
      state.tempAdditionalProductLevels = [];
      state.productAttributes = [];
      state.additionalSoftChars = [];
      state.tempAdditionalSoftChars = [];
    },
    setProductAttributes: (
      state: CustomizeStateType,
      action: PayloadAction<ProductAttributeRow[]>,
    ) => {
      state.productAttributes = action.payload;
    },
    setByodEnabled: (
      state: CustomizeStateType,
      action: PayloadAction<boolean>,
    ) => {
      state.byodLayout.enabled = action.payload;
      state.tempByodLayout.enabled = action.payload;
    },
    setByodFieldPolicy: (
      state: CustomizeStateType,
      action: PayloadAction<ByodFieldPolicy>,
    ) => {
      state.byodLayout.fieldPolicy = action.payload;
      state.tempByodLayout.fieldPolicy = action.payload;
    },
    setTempByodLayout: (
      state: CustomizeStateType,
      action: PayloadAction<ByodLayoutState>,
    ) => {
      state.tempByodLayout = action.payload;
    },
    setByodLayout: (
      state: CustomizeStateType,
      action: PayloadAction<ByodLayoutState>,
    ) => {
      state.byodLayout = action.payload;
      state.tempByodLayout = JSON.parse(JSON.stringify(action.payload));
    },
    restoreByodLayout: (
      state: CustomizeStateType,
      action: PayloadAction<ByodLayoutState>,
    ) => {
      const nextLayout = {
        ...action.payload,
        enabled: state.byodLayout.enabled,
        fieldPolicy: state.byodLayout.fieldPolicy ?? {},
      };
      state.byodLayout = nextLayout;
      state.tempByodLayout = JSON.parse(JSON.stringify(nextLayout));
    },
    setTempAdditionalSoftChars: (
      state: CustomizeStateType,
      action: PayloadAction<string[]>,
    ) => {
      state.tempAdditionalSoftChars = action.payload;
    },
    setTempOthersEnabled: (
      state: CustomizeStateType,
      action: PayloadAction<boolean>,
    ) => {
      state.tempOthersEnabled = action.payload;
    },
    restoreOthersEnabled: (
      state: CustomizeStateType,
      action: PayloadAction<boolean | undefined>,
    ) => {
      const enabled = action.payload !== false;
      state.othersEnabled = enabled;
      state.tempOthersEnabled = enabled;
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
    setColorBinding: (
      state: CustomizeStateType,
      action: PayloadAction<ColorBindingConfig>,
    ) => {
      state.colorBinding = action.payload;
    },
    setAxisAlignGroups: (
      state: CustomizeStateType,
      action: PayloadAction<AxisAlignGroup[]>,
    ) => {
      state.axisAlignGroups = action.payload;
      const nextRuntime: Record<string, AxisAlignGroupRuntime> = {};
      action.payload.forEach(group => {
        nextRuntime[group.id] = createEmptyAxisAlignRuntime();
      });
      state.axisAlignRuntime = nextRuntime;
    },
    beginAxisAlignCollection: (
      state: CustomizeStateType,
      action: PayloadAction<{ groupId: string; force?: boolean }>,
    ) => {
      const { groupId, force } = action.payload;
      const prev = state.axisAlignRuntime[groupId];
      // Concurrent bootstrap from sibling charts should not reset collection
      if (prev?.status === 'collecting' && !force) return;
      const generation = (prev?.generation || 0) + 1;
      state.axisAlignRuntime[groupId] = {
        ...createEmptyAxisAlignRuntime(generation),
        status: 'collecting',
        collectingStartedAt: Date.now(),
      };
    },
    reportAxisAlignMetrics: (
      state: CustomizeStateType,
      action: PayloadAction<{
        groupId: string;
        chartId: number;
        generation: number;
        metrics: AxisMetrics;
      }>,
    ) => {
      const { groupId, chartId, generation, metrics } = action.payload;
      const runtime = state.axisAlignRuntime[groupId];
      if (!runtime || runtime.generation !== generation) return;
      if (runtime.status !== 'collecting') return;

      const id = Number(chartId);
      if (metrics.skipped) {
        if (!runtime.skippedChartIds.includes(id)) {
          runtime.skippedChartIds.push(id);
        }
        delete runtime.metricsByChartId[id];
      } else {
        runtime.metricsByChartId[id] = metrics;
        runtime.skippedChartIds = runtime.skippedChartIds.filter(x => x !== id);
      }

      tryFinalizeAxisAlignGroup(state, groupId);
    },
    reportAxisAlignLayout: (
      state: CustomizeStateType,
      action: PayloadAction<{
        groupId: string;
        chartId: number;
        generation: number;
        gridBottom: number;
      }>,
    ) => {
      const { groupId, chartId, generation, gridBottom } = action.payload;
      const runtime = state.axisAlignRuntime[groupId];
      const group = state.axisAlignGroups.find(g => g.id === groupId);
      const metrics = runtime?.metricsByChartId[chartId];
      if (
        !group ||
        !metrics ||
        runtime.generation !== generation ||
        runtime.status !== 'ready' ||
        !Number.isFinite(gridBottom) ||
        metrics.alignedGridBottom === gridBottom
      )
        return;
      metrics.alignedGridBottom = gridBottom;
      const shared = computeSharedAxisSettings(
        group.chartIds.map(id => runtime.metricsByChartId[id]).filter(Boolean),
        { syncYAxis: Boolean(group.syncYAxis) },
      );
      if (shared && runtime.shared)
        runtime.shared.gridBottom = shared.gridBottom;
    },
    markAxisAlignChartFailed: (
      state: CustomizeStateType,
      action: PayloadAction<{
        groupId: string;
        chartId: number;
        generation?: number;
      }>,
    ) => {
      const { groupId, chartId, generation } = action.payload;
      const runtime = state.axisAlignRuntime[groupId];
      if (!runtime) return;
      if (generation != null && runtime.generation !== generation) return;
      if (runtime.status !== 'collecting' && runtime.status !== 'idle') return;

      const id = Number(chartId);
      if (!runtime.failedChartIds.includes(id)) {
        runtime.failedChartIds.push(id);
      }
      if (runtime.status === 'idle') {
        runtime.status = 'collecting';
        runtime.collectingStartedAt = Date.now();
      }
      tryFinalizeAxisAlignGroup(state, groupId);
    },
    fallbackAxisAlignGroup: (
      state: CustomizeStateType,
      action: PayloadAction<{ groupId: string; generation?: number }>,
    ) => {
      const { groupId, generation } = action.payload;
      const runtime = state.axisAlignRuntime[groupId];
      if (!runtime) return;
      if (generation != null && runtime.generation !== generation) return;
      if (runtime.status === 'ready' || runtime.status === 'fallback') return;
      runtime.status = 'fallback';
      runtime.shared = undefined;
    },
  },
  extraReducers: builder => {
    builder.addCase(fetchProductAttributes.fulfilled, (state, action) => {
      state.productAttributes = action.payload.attributes;
    });
    builder.addCase(getPeriodMappings.fulfilled, (state, action) => {
      state.periodNameMapping = action.payload.periodMappings;
      state.periodNameMappingLoaded = true;
    });
    builder.addCase(getFactsByOrderId.fulfilled, (state, action) => {
      state.factsByOrder = Array.isArray(action.payload.factsByOrder)
        ? action.payload.factsByOrder
        : [];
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
  setTempAdditionalProductLevels,
  setTempAdditionalSoftChars,
  setTempOthersEnabled,
  restoreOthersEnabled,
  setProductAttributes,
  resetAdditionalProductData,
  setFactFilterSettings,
  setFactTempFilter,
  setFactFilterEnabled,
  setFactFilterDatasource,
  setFilteredProdTags,
  setFactFilterDisabled,
  restoreFactFilters,
  setByodEnabled,
  setByodFieldPolicy,
  setTempByodLayout,
  setByodLayout,
  restoreByodLayout,
  setColorBinding,
  setAxisAlignGroups,
  beginAxisAlignCollection,
  reportAxisAlignMetrics,
  markAxisAlignChartFailed,
  reportAxisAlignLayout,
  fallbackAxisAlignGroup,
} = customizeSlice.actions;
export default customizeSlice.reducer;
