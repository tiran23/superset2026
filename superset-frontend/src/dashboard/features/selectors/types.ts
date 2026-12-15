import { ReactNode } from 'react';
import type { DataNode } from 'antd/es/tree';
import { AvailableMarketsType } from '../../components/nativeFilters/FilterBar/types';
import { RatingData } from '../../components/nativeFilters/SelectorsBar/RatingPopover/types';

interface MarketOption {
  label: string;
  value: string;
}

export interface CustomData {
  items: ProductOption[];
  // The constructor mode the custom product was built in
  baseType?: 'basic' | 'advanced';
  // Server metadata, present once a custom product is persisted via the
  // custom_products API. Absent for purely local/draft products.
  id?: number;
  ownerUsername?: string;
  isMine?: boolean;
  isShared?: boolean;
  isSharedInternal?: boolean;
  updatedAt?: string;
}

export interface DynamicData {
  hierarchyName: string;
  hierarchyId: number;
  rlsRestriction: {
    column: string;
    value: number;
  };
  startProductTag?: string;
  softChars: {
    [level: string]: string[];
  };
  hierarchy: {
    name: string;
    reversedFilter: boolean;
    selected: boolean;
    filteredTags: string[];
    filteredNames: string[];
  }[];
  items: ProductOption[];
  elementsNum?: number;
  itemsMode: 'basic' | 'advanced';
  ratingData?: {
    data: RatingData;
    dataLabels: {
      marketLabel: string;
      periodLabel: string;
      measureLabel: string;
    };
    selectionItems: any[];
    mode: 'basic' | 'advanced';
  };
}

export interface ProductOption {
  children?: string | string[];
  key?: string;
  label: string;
  value: string;
  type: string;
  title: string;
  fullTitle: string;
  productMode: 'basic' | 'advanced' | 'dynamic' | 'custom';
  containedProducts?: {
    level: number;
    type: string;
    name: string;
  }[];
  dynamicData?: DynamicData;
  customData?: CustomData;
  dynamicParentKey?: string;
  hierarchyId: number;
  level: number;
}

export interface ProductDictOption extends DataNode {
  type: string;
  parent?: string;
  fullTitle: string;
  productMode: 'basic' | 'advanced' | 'dynamic' | 'custom';
  containedProducts?: {
    level: number;
    type: string;
    name: string;
  }[];
  children?: ProductDictOption[];
  hierarchyId: number;
  level: number;
}

export interface PeriodOption {
  label: string;
  value: string | boolean | number;
  isNotActive?: boolean;
  isCustom?: boolean;
  // base — every order of this granularity; order — this order, any dashboard
  scope?: 'base' | 'order';
}

interface FactOption {
  label: string;
  value: string | boolean | number;
}

export type SelectorOption =
  | MarketOption
  | ProductOption
  | PeriodOption
  | FactOption
  | undefined;

interface Param {
  name: string;
  initialSelectedOptions: SelectorOption | SelectorOption[];
  selectedOptions: SelectorOption | SelectorOption[];
  isActive: boolean;
  hasSelectionWarning: boolean;
  showInDashboardLegend: boolean;
  dashboardQuantity: number | null;
  constructorQuantity?: number | null;
}

interface MarketType extends Param {
  settingsModal?: ReactNode;
  options: MarketOption[];
  dictOptions: DataNode[];
  rawDictOptions: AvailableMarketsType[];
  settingsModalType: string;
  showInDashboardLegend: boolean;
}

export interface ProductType extends Param {
  isLoading?: boolean;
  // A custom product was edited in the constructor. Its contents changed while its selection identity
  // (`custom-<id>`) did not, so this flag carries the change instead. Cleared on apply.
  customProductsDirty?: boolean;
  options: ProductOption[];
  optionsTruncated?: boolean;
  optionsSource?: 'set' | 'selection' | 'filterSelection' | 'default';
  settingsModal?: ReactNode;
  dictOptions: ProductDictOption[];
  settingsModalType: string;
  onlyAdvancedMode: boolean;
  availableHierarchies: {
    label: string;
    key: string | number;
    value: string | number;
    items: string[];
  }[];
  chosenHierarchy: {
    value: number | string;
    chosenItems: string[];
    chosenFilters: { [key: string]: string[] };
  };
}

interface PeriodType extends Param {
  settingsModal?: ReactNode;
  settingsModalType: string;
  isValueCustom?: boolean;
  periodType: string | null;
  availablePeriods: string[];
  options: PeriodOption[];
  showInDashboardLegend: boolean;
}

export interface ComparisonPeriodType extends Param {
  settingsModal?: ReactNode;
  settingsModalType: string;
  isValueCustom?: boolean;
  options: PeriodOption[];
  dictOptions: {
    [key: string]: PeriodOption[];
  };
  showInDashboardLegend: boolean;
}

interface FactsType extends Param {
  settingsModal?: ReactNode;
  options: FactOption[];
  dictOptions: {
    label: string;
    value: string | boolean | number;
    isNotActive?: boolean;
  }[];
  selectedDict: {
    datasource_name: string;
    datasource_type: string;
    datasource_id: string;
    column: string;
    row_id: number | null;
    options_ids: { id: number; name: string }[];
  };
  showInDashboardLegend: boolean;
}

export interface InitialState {
  selectors: {
    market: MarketType;
    marketAll: MarketType;
    product: ProductType;
    productAll: ProductType;
    period: PeriodType;
    comparisonPeriod: ComparisonPeriodType;
    facts: FactsType;
  };
  initialSelectorsToGet: string[];
  selectorsToGet: string[];
  selectorsInfoLoaded: boolean;
  requiresChartUpdate: boolean;
  defaultDashboardTab: 'selectors' | 'filters';
  groupsEnabled: boolean;
  csvRawExportEnabled: boolean;
}
