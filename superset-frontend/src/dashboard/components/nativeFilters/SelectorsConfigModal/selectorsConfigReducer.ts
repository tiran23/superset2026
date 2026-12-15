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
import { t } from '@superset-ui/core';
import { ByodFieldPolicy } from 'src/dashboard/features/byod';
import { InitialState } from 'src/dashboard/features/selectors/types';
import {
  ColorBindingConfig,
  ColorBindingSource,
  DEFAULT_COLOR_BINDING,
} from 'src/dashboard/reducers/customizeSlice';

export type SelectorRowConfig = {
  isActive: boolean;
  showInDashboardLegend: boolean;
};

export type QuantityRowConfig = SelectorRowConfig & {
  dashboardQuantity: number;
  constructorQuantity: number;
};

export type ProductRowConfig = QuantityRowConfig & {
  onlyAdvancedMode: boolean;
};

export type SimpleProductConfig = SelectorRowConfig & {
  onlyAdvancedMode: boolean;
};

export type FactsRowConfig = SelectorRowConfig;

export type ModalConfig = {
  market: QuantityRowConfig;
  marketAll: SelectorRowConfig;
  product: ProductRowConfig;
  productAll: SimpleProductConfig;
  period: SelectorRowConfig;
  comparisonPeriod: SelectorRowConfig;
  facts: FactsRowConfig;
  defaultDashboardTab: 'filters' | 'selectors';
  groupsEnabled: boolean;
  csvRawExportEnabled: boolean;
  showSliceTitle: boolean;
  factsFiltersEnabled: boolean;
  byodEnabled: boolean;
  byodFieldPolicy: ByodFieldPolicy;
  colorBindingEnabled: boolean;
  colorBindingSource: ColorBindingSource;
};

export type SelectorKey = keyof Pick<
  ModalConfig,
  | 'market'
  | 'marketAll'
  | 'product'
  | 'productAll'
  | 'period'
  | 'comparisonPeriod'
  | 'facts'
>;

export type ValidationErrors = Partial<
  Record<
    | 'market.dashboardQuantity'
    | 'market.constructorQuantity'
    | 'product.dashboardQuantity'
    | 'product.constructorQuantity',
    string
  >
>;

export type Action =
  | { type: 'SET_ACTIVE'; key: keyof ModalConfig; value: boolean }
  | {
      type: 'SET_QUANTITY';
      key: 'market' | 'product';
      field: 'dashboard' | 'constructor';
      value: number | null;
    }
  | { type: 'SET_LEGEND'; key: SelectorKey; value: boolean }
  | { type: 'SET_ONLY_ADVANCED'; value: boolean }
  | { type: 'SET_SHOW_SLICE_TITLE'; value: boolean }
  | { type: 'RESET'; config: ModalConfig }
  | { type: 'SET_FACTS_FILTERS_ENABLED'; value: boolean }
  | { type: 'SET_BYOD_ENABLED'; value: boolean }
  | { type: 'SET_BYOD_FIELD_POLICY'; value: ByodFieldPolicy }
  | { type: 'SET_COLOR_BINDING_ENABLED'; value: boolean }
  | { type: 'SET_COLOR_BINDING_SOURCE'; value: ColorBindingSource };

export function reducer(state: ModalConfig, action: Action): ModalConfig {
  switch (action.type) {
    case 'SET_ACTIVE': {
      // Special scalar fields
      if (action.key === 'defaultDashboardTab') {
        return {
          ...state,
          defaultDashboardTab: action.value ? 'filters' : 'selectors',
        };
      }
      if (action.key === 'groupsEnabled') {
        return { ...state, groupsEnabled: action.value };
      }
      if (action.key === 'csvRawExportEnabled') {
        return { ...state, csvRawExportEnabled: action.value };
      }
      // Disabling period must also disable comparisonPeriod
      if (action.key === 'period' && !action.value) {
        return {
          ...state,
          period: { ...state.period, isActive: false },
          comparisonPeriod: { ...state.comparisonPeriod, isActive: false },
        };
      }
      const current = state[action.key];
      return {
        ...state,
        [action.key]: { ...(current as object), isActive: action.value },
      };
    }
    case 'SET_QUANTITY': {
      const field =
        action.field === 'dashboard'
          ? 'dashboardQuantity'
          : 'constructorQuantity';
      return {
        ...state,
        [action.key]: { ...state[action.key], [field]: action.value },
      };
    }
    case 'SET_LEGEND': {
      const current = state[action.key];
      return {
        ...state,
        [action.key]: {
          ...(current as object),
          showInDashboardLegend: action.value,
        },
      };
    }
    case 'SET_ONLY_ADVANCED': {
      // Always synced between product and productAll
      return {
        ...state,
        product: { ...state.product, onlyAdvancedMode: action.value },
        productAll: { ...state.productAll, onlyAdvancedMode: action.value },
      };
    }
    case 'SET_SHOW_SLICE_TITLE': {
      return { ...state, showSliceTitle: action.value };
    }
    case 'SET_FACTS_FILTERS_ENABLED': {
      return { ...state, factsFiltersEnabled: action.value };
    }
    case 'SET_BYOD_ENABLED': {
      return {
        ...state,
        byodEnabled: action.value,
      };
    }
    case 'SET_BYOD_FIELD_POLICY': {
      return {
        ...state,
        byodFieldPolicy: action.value,
      };
    }
    case 'SET_COLOR_BINDING_ENABLED': {
      return { ...state, colorBindingEnabled: action.value };
    }
    case 'SET_COLOR_BINDING_SOURCE': {
      return { ...state, colorBindingSource: action.value };
    }
    case 'RESET': {
      return action.config;
    }
    default:
      return state;
  }
}

export function validateConfig(config: ModalConfig): ValidationErrors {
  const errors: ValidationErrors = {};

  (['market', 'product'] as const).forEach(key => {
    const row = config[key];
    if (!row.isActive) return;

    const { dashboardQuantity, constructorQuantity } = row;

    if (!dashboardQuantity || dashboardQuantity < 1) {
      errors[`${key}.dashboardQuantity`] = `${t('Value must be at least')} 1`;
    }
    const minConstructor = dashboardQuantity ?? 1;
    if (!constructorQuantity || constructorQuantity < minConstructor) {
      errors[`${key}.constructorQuantity`] = `${t(
        'Value must be at least',
      )} ${minConstructor}`;
    }
  });

  return errors;
}

export function toModalConfig(
  selectors: InitialState['selectors'],
  defaultDashboardTab: InitialState['defaultDashboardTab'],
  groupsEnabled: boolean,
  showSliceTitle: boolean,
  factsFiltersEnabled: boolean,
  byodEnabled: boolean,
  colorBinding: ColorBindingConfig = DEFAULT_COLOR_BINDING,
  csvRawExportEnabled = false,
  byodFieldPolicy: ByodFieldPolicy = {},
): ModalConfig {
  return {
    market: {
      isActive: selectors.market.isActive,
      showInDashboardLegend: selectors.market.showInDashboardLegend,
      dashboardQuantity: selectors.market.dashboardQuantity ?? 1,
      constructorQuantity: selectors.market.constructorQuantity ?? 1,
    },
    marketAll: {
      isActive: selectors.marketAll.isActive,
      showInDashboardLegend: selectors.marketAll.showInDashboardLegend,
    },
    product: {
      isActive: selectors.product.isActive,
      showInDashboardLegend: selectors.product.showInDashboardLegend,
      dashboardQuantity: selectors.product.dashboardQuantity ?? 1,
      constructorQuantity: selectors.product.constructorQuantity ?? 1,
      onlyAdvancedMode: selectors.product.onlyAdvancedMode,
    },
    productAll: {
      isActive: selectors.productAll.isActive,
      showInDashboardLegend: selectors.productAll.showInDashboardLegend,
      onlyAdvancedMode: selectors.productAll.onlyAdvancedMode,
    },
    period: {
      isActive: selectors.period.isActive,
      showInDashboardLegend: selectors.period.showInDashboardLegend,
    },
    comparisonPeriod: {
      isActive: selectors.comparisonPeriod.isActive,
      showInDashboardLegend: selectors.comparisonPeriod.showInDashboardLegend,
    },
    facts: {
      isActive: selectors.facts.isActive,
      showInDashboardLegend: selectors.facts.showInDashboardLegend,
    },
    defaultDashboardTab,
    groupsEnabled,
    csvRawExportEnabled,
    showSliceTitle,
    factsFiltersEnabled,
    byodEnabled,
    byodFieldPolicy,
    colorBindingEnabled: colorBinding.enabled,
    colorBindingSource: colorBinding.source,
  };
}
