/* eslint-disable no-param-reassign */
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import MarketConfigurationLink from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/MarketModal/MarketConfigurationLink';
import ProductConfigurationLink from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConfigurationLink';
import PeriodConfigurationLink from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/PeriodModal/PeriodConfigurationLink';
import {
  selectorModalType,
  selectorName,
} from 'src/dashboard/components/nativeFilters/constants';
import { InitialState, SelectorOption } from './types';

const initialState: InitialState = {
  selectors: {
    market: {
      name: selectorName.market,
      initialSelectedOptions: [],
      selectedOptions: [],
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      options: [],
      dashboardQuantity: 2,
      constructorQuantity: 10,
      settingsModal: MarketConfigurationLink,
      settingsModalType: selectorModalType.market,
      dictOptions: [],
      rawDictOptions: [],
    },
    marketAll: {
      name: selectorName.marketAll,
      initialSelectedOptions: [],
      selectedOptions: [],
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      options: [],
      dashboardQuantity: 1,
      settingsModal: MarketConfigurationLink,
      settingsModalType: selectorModalType.marketAll,
      dictOptions: [],
      rawDictOptions: [],
    },
    product: {
      name: selectorName.product,
      initialSelectedOptions: [],
      selectedOptions: [],
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      options: [],
      optionsTruncated: false,
      dashboardQuantity: 2,
      constructorQuantity: 10,
      onlyAdvancedMode: false,
      settingsModal: ProductConfigurationLink,
      settingsModalType: selectorModalType.product,
      dictOptions: [],
      availableHierarchies: [],
      chosenHierarchy: {
        value: '',
        chosenItems: [''],
        chosenFilters: {},
      },
      isLoading: false,
      customProductsDirty: false,
    },
    productAll: {
      name: selectorName.productAll,
      initialSelectedOptions: [],
      selectedOptions: [],
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      options: [],
      optionsTruncated: false,
      dashboardQuantity: 1,
      onlyAdvancedMode: false,
      settingsModal: ProductConfigurationLink,
      settingsModalType: selectorModalType.productAll,
      dictOptions: [],
      availableHierarchies: [],
      chosenHierarchy: {
        value: '',
        chosenItems: [''],
        chosenFilters: {},
      },
      isLoading: false,
      customProductsDirty: false,
    },
    period: {
      name: selectorName.period,
      initialSelectedOptions: [],
      selectedOptions: [],
      isValueCustom: false,
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      options: [],
      dashboardQuantity: 1,
      periodType: null,
      availablePeriods: [],
      settingsModal: PeriodConfigurationLink,
      settingsModalType: selectorModalType.period,
    },
    comparisonPeriod: {
      name: selectorName.comparisonPeriod,
      initialSelectedOptions: [],
      selectedOptions: [],
      isValueCustom: false,
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      options: [],
      dictOptions: {},
      dashboardQuantity: 1,
      settingsModal: PeriodConfigurationLink,
      settingsModalType: selectorModalType.comparisonPeriod,
    },
    facts: {
      name: selectorName.facts,
      initialSelectedOptions: [],
      selectedOptions: [],
      isActive: false,
      hasSelectionWarning: false,
      showInDashboardLegend: false,
      dashboardQuantity: 1,
      options: [],
      dictOptions: [],
      selectedDict: {
        datasource_name: 'bi_fact_list',
        datasource_type: '',
        datasource_id: '',
        column: 'sdesc_ru',
        row_id: null,
        options_ids: [],
      },
    },
  },
  initialSelectorsToGet: [],
  selectorsToGet: [],
  selectorsInfoLoaded: false,
  requiresChartUpdate: false,
  defaultDashboardTab: 'selectors',
  groupsEnabled: false,
  csvRawExportEnabled: false,
};

export const selectorsSlice = createSlice({
  name: 'selectors',
  initialState,
  reducers: {
    updateSelectedOptions: (
      state,
      action: PayloadAction<{
        key: keyof InitialState['selectors'];
        options: SelectorOption | SelectorOption[];
      }>,
    ) => {
      const { key, options } = action.payload;
      state.selectors[key].selectedOptions = options;
      state.selectors[key].hasSelectionWarning = false;
    },

    updateInitialSelectedOptions: (
      state,
      action: PayloadAction<{
        key: keyof InitialState['selectors'];
        options: SelectorOption | SelectorOption[];
      }>,
    ) => {
      const { key, options } = action.payload;
      state.selectors[key].initialSelectedOptions = options;
    },

    updateOptions: (
      state,
      action: PayloadAction<{
        key: keyof InitialState['selectors'];
        option: SelectorOption;
      }>,
    ) => {
      const { key, option } = action.payload;
      state.selectors[key].options.push(option);
      state.selectors[key].hasSelectionWarning = false;
    },

    updateSelectorByKey: (
      state,
      action: PayloadAction<{
        key: keyof InitialState['selectors'];
        updates: Partial<
          InitialState['selectors'][keyof InitialState['selectors']]
        >;
      }>,
    ) => {
      const { key, updates } = action.payload;
      state.selectors[key] = {
        ...state.selectors[key],
        ...updates,
      };
    },

    updateComparisonPeriodOptions: (
      state,
      action: PayloadAction<{
        periodValue: string;
        option: {
          label: string;
          value: string;
          isNotActive?: boolean;
          isCustom?: boolean;
        };
      }>,
    ) => {
      const { periodValue, option } = action.payload;
      const chosenDictOptions =
        state.selectors.comparisonPeriod.dictOptions[periodValue] || [];
      state.selectors.comparisonPeriod.dictOptions[periodValue] = [
        ...chosenDictOptions,
        option,
      ];
      state.selectors.comparisonPeriod.options.push(option);
    },

    updateInitialSelectorsToGet: (state, action: PayloadAction<string[]>) => {
      state.initialSelectorsToGet = action.payload;
    },

    updateSelectorsToGet: (state, action: PayloadAction<string[]>) => {
      state.selectorsToGet = action.payload;
    },

    setSelectorsInfoLoaded: (state, action: PayloadAction<boolean>) => {
      state.selectorsInfoLoaded = action.payload;
    },

    setDefaultDashboardTab: (
      state,
      action: PayloadAction<typeof initialState.defaultDashboardTab>,
    ) => {
      state.defaultDashboardTab = action.payload;
    },

    setGroupsEnabled: (state, action: PayloadAction<boolean>) => {
      state.groupsEnabled = action.payload;
    },

    setCsvRawExportEnabled: (state, action: PayloadAction<boolean>) => {
      state.csvRawExportEnabled = action.payload;
    },

    setRequiresChartUpdate: (state, action: PayloadAction<boolean>) => {
      state.requiresChartUpdate = action.payload;
    },

    resetAllParams: state => {
      state.selectors = initialState.selectors;
      state.initialSelectorsToGet = initialState.initialSelectorsToGet;
      state.selectorsToGet = initialState.selectorsToGet;
      state.selectorsInfoLoaded = initialState.selectorsInfoLoaded;
      state.requiresChartUpdate = initialState.requiresChartUpdate;
      state.defaultDashboardTab = initialState.defaultDashboardTab;
      state.groupsEnabled = initialState.groupsEnabled;
      state.csvRawExportEnabled = initialState.csvRawExportEnabled;
    },
  },
});

export const {
  updateSelectedOptions,
  updateInitialSelectedOptions,
  updateOptions,
  updateSelectorByKey,
  updateComparisonPeriodOptions,
  updateInitialSelectorsToGet,
  updateSelectorsToGet,
  setSelectorsInfoLoaded,
  setRequiresChartUpdate,
  setDefaultDashboardTab,
  setGroupsEnabled,
  setCsvRawExportEnabled,
  resetAllParams,
} = selectorsSlice.actions;

export default selectorsSlice.reducer;
