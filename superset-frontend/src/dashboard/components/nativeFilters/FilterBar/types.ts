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

import {
  DataMask,
  DataMaskStateWithId,
  Divider,
  Filter,
} from '@superset-ui/core';
import { ReactNode } from 'react';
import { FilterBarOrientation } from 'src/dashboard/types';
import { DataNode } from 'antd/es/tree';
import {
  PeriodOption,
  SelectorOption,
} from '../../../features/selectors/types';
import {
  FactFilter,
  LastNOptionsType,
  ProductGroupOption,
} from '../../../reducers/customizeSlice';
import type { PersistedByodLayout } from '../../../features/byod';

interface CommonFiltersBarProps {
  filterActions: ReactNode;
  selectorActions: ReactNode;
  customizeActions: ReactNode;
  factFiltersActions: ReactNode;
  selectorsSetActions: ReactNode;
  setSelectorsSetActionsWidth: (num: number) => void;
  setFactFiltersActionsWidth: (num: number) => void;
  canEdit: boolean;
  dataMaskSelected: DataMaskStateWithId;
  filterValues: (Filter | Divider)[];
  isInitialized: boolean;
  onSelectionChange: (
    filter: Pick<Filter, 'id'> & Partial<Filter>,
    dataMask: Partial<DataMask>,
  ) => void;
}

interface VerticalBarConfig {
  filtersOpen: boolean;
  selectorsOpen: boolean;
  customizerOpen: boolean;
  selectorsSetOpen: boolean;
  factFiltersOpen: boolean;
  height: number | string;
  offset: number;
  toggleFiltersBar: any;
  toggleSelectorsBar: any;
  toggleCustomizerBar: any;
  toggleSelectorsSetBar: (visible?: boolean | undefined) => void;
  toggleFactFilterBar: (visible?: boolean | undefined) => void;
  width: number;
  selectors: any;
  updateSelected: () => void;
}

export interface FiltersBarProps {
  hidden?: boolean;
  orientation: FilterBarOrientation;
  verticalConfig?: VerticalBarConfig;
}

export type HorizontalBarProps = CommonFiltersBarProps & {
  dashboardId: number;
};

export type VerticalBarProps = Omit<FiltersBarProps, 'orientation'> &
  CommonFiltersBarProps &
  VerticalBarConfig;

export type AvailableProductsType = {
  [tag: string]: {
    n: string;
    c?: {
      [childTag: string]: AvailableProductsType;
    };
  };
};

// `product_set` response in basic mode: basic product name →
// { h: PROD_HIER_LEVEL, cp: [{ n: PROD_NAME, l: PROD_LEVEL, t: PROD_LEVEL_NAME }] }
export type BasicProductsResponse = {
  [basicProductName: string]: {
    h: number;
    cp: {
      n: string;
      l: number;
      t: string;
    }[];
  };
};

export type StartProduct = {
  tag: string;
  name: string;
};

export type ProductLevelMap = {
  '#': string;
  n: string;
};

export type AvailableMarketsType = {
  MKT_LEVEL: number;
  MKT_NAME: string;
  MKT_PARENT_TAG: string;
  MKT_TAG: string;
};

export type MarketHierarchyType = DataNode & {
  children: Array<MarketHierarchyType>;
};

export type MarketType = AvailableMarketsType & {
  value: string;
  label: string;
};

export type ProductHierarchiesApiType = {
  label: string;
  key: string | number;
  value: string | number;
  items: string[];
}[];

export type StorageSelectorsData = {
  user_id: number;
  // Custom periods shared across dashboards. `byBaseType` is keyed by
  // granularity ('W' | 'R') and applies to every company; `byOrder` is keyed
  // by `${companyId}:${orderId}`.
  customPeriodCatalog?: {
    byBaseType: Record<
      string,
      {
        periods: PeriodOption[];
        comparisons: { period: string; comparisons: PeriodOption[] }[];
      }
    >;
    byOrder: Record<
      string,
      {
        periods: PeriodOption[];
        comparisons: { period: string; comparisons: PeriodOption[] }[];
      }
    >;
  };
  companies: {
    company_id: number;
    orders: {
      order_id: number;
      dashboards: {
        dashboard_id: number;
        product?: {
          selectedValue: SelectorOption | SelectorOption[];
          values: SelectorOption[];
          optionsTruncated?: boolean;
        };
        productAll?: {
          selectedValue: SelectorOption | SelectorOption[];
          values: SelectorOption[];
          optionsTruncated?: boolean;
        };
        market?: {
          selectedValue: SelectorOption | SelectorOption[];
          values: SelectorOption[];
        };
        marketAll?: {
          selectedValue: SelectorOption | SelectorOption[];
          values: SelectorOption[];
        };
        period?: {
          selectedValue: SelectorOption | SelectorOption[];
          values: SelectorOption[];
        };
        comparisonPeriod?: {
          selectedValue: SelectorOption | SelectorOption[];
          dictionary: { period: string; comparisons: PeriodOption[] }[];
        };
        customizeOptions?: {
          lastN?: LastNOptionsType;
          productGroupOptions?: ProductGroupOption;
          factFilters?: {
            filters: FactFilter[];
            filtersDisabled?: boolean;
            filteredProdTags: string[];
          };
          byodLayout?: PersistedByodLayout;
          othersEnabled?: boolean;
        };
        factsChartSwaps?: {
          datasourceId: number;
          sliceId: string | number;
          selectedSwapIds: {
            id: number;
            // legacy: одиночный выбор из записей, сохранённых ранее
            value?: string;
            values?: string[];
            // Опции селектора, собранные в модалке кастомизации плейсхолдера
            options?: string[];
          }[];
        }[];
        factsGroupSwaps?: {
          groupId: number;
          selectedOptionId: number | null;
        }[];
      }[];
    }[];
  }[];
}[];

export type StorageDashboardData =
  StorageSelectorsData[0]['companies'][0]['orders'][0]['dashboards'][0];

export type StorageSelectorData = Omit<
  StorageSelectorsData[0]['companies'][0]['orders'][0]['dashboards'][0],
  'dashboard_id'
>;
