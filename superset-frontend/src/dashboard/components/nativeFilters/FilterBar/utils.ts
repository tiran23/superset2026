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

import { areObjectsEqual } from 'src/reduxUtils';
import {
  DataMaskStateWithId,
  Filter,
  FilterState,
  SupersetClient,
  t,
} from '@superset-ui/core';
import { testWithId } from 'src/utils/testUtils';
import { RootState } from 'src/dashboard/types';
import { useSelector } from 'react-redux';
import { updateSelectorByKey } from 'src/dashboard/features/selectors/selectorsSlice';
import {
  FactFilter,
  LastNOptionsType,
  LevelOption,
  ProductGroupOption,
} from 'src/dashboard/reducers/customizeSlice';
import { message } from 'antd';
import { isEmpty, isEqual } from 'lodash';
import {
  periodGranularity,
  selectorModalType,
  setSelectionMode,
  selectorType,
  selectorName,
} from '../constants';
import {
  AvailableMarketsType,
  MarketHierarchyType,
  MarketType,
  StorageSelectorData,
  StorageSelectorsData,
} from './types';
import {
  ComparisonPeriodType,
  InitialState,
  PeriodOption,
  ProductDictOption,
  ProductOption,
  SelectorOption,
} from '../../../features/selectors/types';
import { SELECTORS_STORAGE_KEYS } from '../../../../constants';
import { getFromIDB, setInIDB } from './selectorsIdb';
import { checkDefaultPeriodAvailability } from '../SelectorsBar/SelectorModals/utils';
import {
  ChartSwap,
  FactColumn,
  FactGroup,
  GroupSwap,
} from '../../../features/facts/types';
import { clampSwapSelection } from '../../../features/facts/swapUtils';
import { SelectionModeType } from '../SelectorsBar/SelectorsSet/types';
import {
  transformProductSetResponse,
  buildBasicProductKey,
} from '../SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils';
import { hydrateCustomProductsPair } from '../SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils/customProductMapping';
import {
  ByodLayoutState,
  toPersistedByodLayout,
} from '../../../features/byod';

export const getOnlyExtraFormData = (data: DataMaskStateWithId) =>
  Object.values(data).reduce(
    (prev, next) => ({ ...prev, [next.id]: next.extraFormData }),
    {},
  );

export const checkIsMissingRequiredValue = (
  filter: Filter,
  filterState?: FilterState,
) => {
  const value = filterState?.value;
  // TODO: this property should be unhardcoded
  return (
    filter.controlValues?.enableEmptyFilter &&
    (value === null || value === undefined)
  );
};

export const checkIsApplyDisabled = (
  dataMaskSelected: DataMaskStateWithId,
  dataMaskApplied: DataMaskStateWithId,
  filters: Filter[],
) => {
  const dataSelectedValues = Object.values(dataMaskSelected);
  const dataAppliedValues = Object.values(dataMaskApplied);
  return (
    areObjectsEqual(
      getOnlyExtraFormData(dataMaskSelected),
      getOnlyExtraFormData(dataMaskApplied),
      { ignoreUndefined: true },
    ) ||
    dataSelectedValues.length !== dataAppliedValues.length ||
    filters.some(filter =>
      checkIsMissingRequiredValue(
        filter,
        dataMaskSelected?.[filter?.id]?.filterState,
      ),
    )
  );
};

export const useChartsVerboseMaps = () =>
  useSelector<RootState, { [chartId: string]: Record<string, string> }>(
    state => {
      const { charts, datasources } = state;

      return Object.keys(state.charts).reduce((chartsVerboseMaps, chartId) => {
        const chartDatasource =
          datasources[charts[chartId]?.form_data?.datasource];
        return {
          ...chartsVerboseMaps,
          [chartId]: chartDatasource ? chartDatasource.verbose_map : {},
        };
      }, {});
    },
  );

export const FILTER_BAR_TEST_ID = 'filter-bar';
export const getFilterBarTestId = testWithId(FILTER_BAR_TEST_ID);

export const flattenDictOptions = (
  options: ProductDictOption[],
): ProductOption[] => {
  const result: ProductOption[] = [];
  const flatten = (nodes: ProductDictOption[]) => {
    nodes.forEach(node => {
      result.push({
        key: node.key,
        label: node.title,
        value: node.key || node.title,
        type: node.type,
        title: node.title,
        fullTitle: node.fullTitle,
        productMode: node.productMode,
        containedProducts: node.containedProducts,
        hierarchyId: node.hierarchyId,
        level: node.level,
      });
      if (node.children && node.children.length > 0) {
        flatten(node.children);
      }
    });
  };
  flatten(options);
  return result;
};

export const transformMarkets = (availableMarkets: AvailableMarketsType[]) => {
  const nodeMap = new Map();
  const roots: MarketHierarchyType[] = [];

  availableMarkets.sort((a, b) => a.MKT_LEVEL - b.MKT_LEVEL);

  availableMarkets.forEach(({ MKT_NAME, MKT_TAG, MKT_PARENT_TAG }) => {
    const newNode: MarketHierarchyType = nodeMap.get(MKT_TAG) || {
      title: MKT_NAME,
      key: MKT_TAG,
      children: [],
    };
    nodeMap.set(MKT_TAG, newNode);

    const parent: MarketHierarchyType = nodeMap.get(MKT_PARENT_TAG);

    if (MKT_PARENT_TAG && parent) {
      parent.children.push(newNode);
      nodeMap.set(MKT_PARENT_TAG, parent);
    } else {
      roots.push(newNode);
    }
  });

  return roots;
};

export const fetchDynamicProductItems = async (
  dynamicProduct: ProductOption,
): Promise<ProductOption[]> => {
  if (!dynamicProduct.dynamicData) {
    return [];
  }

  const {
    hierarchyId,
    rlsRestriction,
    hierarchy,
    softChars,
    startProductTag,
    itemsMode,
  } = dynamicProduct.dynamicData;

  try {
    if (dynamicProduct.dynamicData?.ratingData) {
      const {
        data: options,
        selectionItems,
        mode,
      } = dynamicProduct.dynamicData.ratingData;

      const response = await SupersetClient.post({
        endpoint: `/api/v1/chart/raiting`,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count_product: +options.count,
          fact: options.measure,
          indicator: options.quality,
          selected_market: options.marketKey,
          selected_period: options.periodKey,
          rls_restriction: rlsRestriction,
          selected_options: selectionItems,
          mode,
        }),
      });
      const data = await response.json.result;

      const type = selectionItems?.hierarhy?.find(s => s.selected)?.name;
      const typeIndex =
        selectionItems?.hierarhy?.map((s: any) => s.name)?.indexOf(type) || 0;

      let result;
      if (Array.isArray(data)) {
        result = data.map((d, i) =>
          mode === 'basic'
            ? {
                key: buildBasicProductKey(
                  selectionItems.hierarhy_id,
                  d.containedProducts,
                ),
                value: buildBasicProductKey(
                  selectionItems.hierarhy_id,
                  d.containedProducts,
                ),
                title: d.containedProducts?.map(el => el.name).join(' '),
                fullTitle: d.containedProducts?.map(el => el.name).join(' '),
                productMode: 'basic',
                hierarchyId: selectionItems.hierarhy_id,
                type,
                level:
                  d.containedProducts[d.containedProducts?.length - 1]?.level,
                containedProducts: d.containedProducts,
              }
            : {
                key: d.prod_tag,
                value: d.prod_tag,
                title: d.prod_name,
                productMode: 'advanced',
                hierarchyId: selectionItems.hierarhy_id,
                type,
                level: typeIndex + 1,
                fullTitle: d.prod_name,
              },
        );
      }
      return result;
    }
    const response = await SupersetClient.post({
      endpoint: '/api/v1/chart/product_set',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prod_hier_level: Number(hierarchyId),
        rls_restriction: rlsRestriction || {},
        hierarchy: hierarchy || [],
        soft_chars: softChars || {},
        start_tag: startProductTag,
        mode: itemsMode,
        include: {
          products: true,
          filters: false,
        },
      }),
    });

    // flattenDictOptions maps advanced tree nodes to ProductOptions and is a
    // per-item field mapping for the already-flat basic list.
    return flattenDictOptions(
      transformProductSetResponse(
        response.json,
        itemsMode === 'basic' ? 'basic' : 'advanced',
        Number(hierarchyId),
      ),
    );
  } catch (error) {
    console.error('Error fetching dynamic product items:', error);
    return [];
  }
};

/**
 * Ключ базового продукта считается из его состава, а не берётся из `value`:
 * так одноимённые продукты с разных уровней не схлопываются, а выборки,
 * сохранённые до перехода на составной ключ, продолжают сходиться с текущими
 * данными (`containedProducts` в них уже есть).
 */
export const withBasicProductKey = <T extends ProductOption>(option: T): T => {
  if (option?.productMode !== 'basic' || !option.containedProducts?.length) {
    return option;
  }
  const key = buildBasicProductKey(
    option.hierarchyId,
    option.containedProducts,
  );
  return { ...option, key, value: key };
};

const getProductOptionKey = (option?: ProductOption | null): string | null => {
  if (option?.productMode === 'basic' && option.containedProducts?.length) {
    return buildBasicProductKey(option.hierarchyId, option.containedProducts);
  }
  return (option?.value ?? option?.key ?? option?.title) || null;
};

export const normalizeProductOptions = (
  options?: ProductOption | ProductOption[] | null,
): ProductOption[] =>
  Array.isArray(options) ? options : options ? [options] : [];

// Whether a saved product selector payload (`{ values, selectedValue }`) carries
// any custom product, including the stripped `{ productMode: 'custom', id }`
// shape persisted in sets/selections.
export const hasCustomProduct = (savedProductData?: {
  values?: ProductOption | ProductOption[];
  selectedValue?: ProductOption | ProductOption[];
}): boolean =>
  [
    ...normalizeProductOptions(savedProductData?.selectedValue),
    ...normalizeProductOptions(savedProductData?.values),
  ].some(option => option?.productMode === 'custom');

export const buildProductOptionsAndSelection = async ({
  options: rawOptions,
  selectedOptions: rawSelectedOptions,
  valuesLimit,
  selectedLimit,
}: {
  options: ProductOption[];
  selectedOptions: ProductOption[];
  valuesLimit?: number;
  selectedLimit: number;
}): Promise<{
  options: ProductOption[];
  selectedOptions: ProductOption[];
  valuesTruncated: boolean;
  selectedTruncated: boolean;
  // Persisted titles of custom products that no longer exist and were dropped.
  unavailableCustomTitles: string[];
}> => {
  // Custom products are persisted by id only, so reload their full contents
  // before building the lists; ones that no longer exist are dropped and
  // surfaced via `unavailableCustomTitles` so the caller can warn the user.
  const {
    options: hydratedOptions,
    selectedOptions: hydratedSelected,
    unavailableTitles,
  } = await hydrateCustomProductsPair(
    rawOptions,
    normalizeProductOptions(rawSelectedOptions),
  );

  // Selections saved before basic products moved to a composite key still carry
  // the plain combination name — recompute it so restored items match the
  // freshly loaded ones instead of colliding with same-named products.
  const normalizeBasicKeys = (option: ProductOption): ProductOption => {
    if (
      option?.productMode === 'dynamic' &&
      option.dynamicData?.items?.length
    ) {
      return {
        ...option,
        dynamicData: {
          ...option.dynamicData,
          items: option.dynamicData.items.map(withBasicProductKey),
        },
      };
    }
    return withBasicProductKey(option);
  };

  const options = hydratedOptions.map(normalizeBasicKeys);
  const selectedOptions = hydratedSelected.map(normalizeBasicKeys);

  let valuesRemaining = valuesLimit ?? 30;
  let selectedRemaining = selectedLimit;
  let valuesTruncated = false;
  let selectedTruncated = false;

  const valuesKeySet = new Set<string>();
  const optionsKeySet = new Set<string>();
  const selectedKeySet = new Set<string>();
  const resultOptions: ProductOption[] = [];
  const resultSelected: ProductOption[] = [];

  const normalizedSelected = normalizeProductOptions(selectedOptions);
  const selectedInputKeys = new Set(
    normalizedSelected
      .map(getProductOptionKey)
      .filter((key): key is string => Boolean(key)),
  );

  const tryAddSelected = (option: ProductOption) => {
    const key = getProductOptionKey(option);
    if (!key || selectedKeySet.has(key)) {
      return;
    }
    if (selectedRemaining <= 0) {
      selectedTruncated = true;
      return;
    }
    selectedKeySet.add(key);
    selectedRemaining -= 1;
    resultSelected.push(option);
  };

  const tryAddValue = (option: ProductOption) => {
    const key = getProductOptionKey(option);
    if (!key || valuesKeySet.has(key)) {
      return false;
    }
    if (valuesRemaining <= 0) {
      valuesTruncated = true;
      return false;
    }
    valuesKeySet.add(key);
    valuesRemaining -= 1;
    return true;
  };

  const tryAddOption = (option: ProductOption) => {
    const key = getProductOptionKey(option);
    if (!key || optionsKeySet.has(key)) {
      return;
    }
    optionsKeySet.add(key);
    resultOptions.push(option);
  };

  for (const option of options) {
    if (!option) continue;

    if (option.productMode === 'dynamic' && option.dynamicData) {
      const parentKey = option.key ?? option.value;
      const hasCachedItems =
        Array.isArray(option.dynamicData.items) &&
        option.dynamicData.items.length > 0;

      const rawItems = hasCachedItems
        ? option.dynamicData.items
        : await fetchDynamicProductItems(option);

      const elementsNum = hasCachedItems
        ? option.dynamicData.elementsNum ?? rawItems.length
        : rawItems.length;

      const limitedItems: ProductOption[] = [];
      let deduplicatedCount = 0;

      rawItems.forEach(item => {
        const normalizedItem = item.dynamicParentKey
          ? item
          : { ...item, dynamicParentKey: parentKey };
        const itemKey = getProductOptionKey(normalizedItem);
        if (!itemKey) return;

        const alreadyInValues = valuesKeySet.has(itemKey);
        if (!alreadyInValues) {
          if (tryAddValue(normalizedItem)) {
            limitedItems.push(normalizedItem);
          }
        } else {
          deduplicatedCount += 1;
        }

        if (selectedInputKeys.has(itemKey) && valuesKeySet.has(itemKey)) {
          tryAddSelected(normalizedItem);
        }
      });

      tryAddOption({
        ...option,
        dynamicData: {
          ...option.dynamicData,
          items: limitedItems,
          elementsNum: elementsNum - deduplicatedCount,
        },
      });
      continue;
    }

    const optionKey = getProductOptionKey(option);
    if (!optionKey) continue;

    if (tryAddValue(option)) {
      tryAddOption(option);
    }

    if (selectedInputKeys.has(optionKey) && valuesKeySet.has(optionKey)) {
      tryAddSelected(option);
    }
  }

  return {
    options: resultOptions,
    selectedOptions: resultSelected,
    valuesTruncated,
    selectedTruncated,
    unavailableCustomTitles: unavailableTitles,
  };
};

// Notify the user about saved custom products that no longer exist and were
// dropped from the restored selector. Shown regardless of source (storage,
// set or selection).
export const warnUnavailableCustomProducts = (
  titles: string[],
  source: 'storage' | 'set' | 'selection',
) => {
  if (!titles.length) {
    return;
  }
  if (source === 'storage') {
    message.warning({
      content: `${t(
        'Custom products are no longer available and were removed',
      )}:\n ${titles.join(', ')}`,
      duration: 7,
      style: { whiteSpace: 'pre-line' },
    });
  } else if (source === 'set') {
    message.warning({
      content: `${t(
        'Custom products are no longer available and were removed',
      )}:\n ${titles.join(', ')}\n${t('Please, overwrite the set')}`,
      duration: 7,
      style: { whiteSpace: 'pre-line' },
    });
  } else if (source === 'selection') {
    message.warning({
      content: `${t(
        'Custom products are no longer available and were removed',
      )}:\n ${titles.join(', ')}\n${t('Please, overwrite the selection')}`,
      duration: 7,
      style: { whiteSpace: 'pre-line' },
    });
  }
};

export const buildChosenHierarchyObject = selectedProducts => {
  // Custom products carry no product hierarchy (hierarchyId 0)
  const hierarchyProducts = (selectedProducts ?? []).filter(
    el => el?.productMode !== 'custom',
  );
  // Return value undefined so the constructor can fall back to the first available tree.
  // Always reset chosenFilters: when applying a set/saved selection only hierarchy
  // levels from the applied products should remain in the product constructor.
  if (hierarchyProducts.length === 0) {
    return { value: undefined, chosenItems: [], chosenFilters: {} };
  }
  const chosenItemsSet = new Set();
  const lastSelectedProduct = hierarchyProducts[hierarchyProducts.length - 1];
  const lastSelectedHierarchy = lastSelectedProduct?.hierarchyId;
  const isBasic = lastSelectedProduct?.productMode === 'basic';
  const isDynamic = lastSelectedProduct?.productMode === 'dynamic';

  if (isDynamic) {
    lastSelectedProduct.dynamicData?.hierarchy
      .filter(item => item.selected)
      .forEach(item => {
        chosenItemsSet.add(item.name);
      });
  } else if (isBasic) {
    lastSelectedProduct.containedProducts?.forEach(prod => {
      chosenItemsSet.add(prod.type);
    });
  } else {
    hierarchyProducts
      .filter(
        el =>
          el.hierarchyId === lastSelectedHierarchy && Number(el.level) !== 1,
      )
      .forEach(el => {
        chosenItemsSet.add(el.type);
      });
  }

  const chosenItems = [...chosenItemsSet];

  if (!chosenItems.length) {
    return {
      value: lastSelectedHierarchy,
      chosenItems: [],
      chosenFilters: {},
    };
  }

  return {
    value: lastSelectedHierarchy,
    chosenItems,
    chosenFilters: {},
  };
};

export const isCustomPeriodAvailable = (
  period: string,
  availablePeriods: string[],
  granularity: string,
) => {
  const dates = period.split(':');
  return dates
    .map(
      date =>
        availablePeriods?.includes(
          date
            .split(' ')
            .slice(1)
            .join(granularity === periodGranularity.week ? 'W' : '-'),
        ),
    )
    .every((entity: boolean) => entity);
};

export const handlePeriodSelector = (
  el,
  localStorageData: StorageSelectorData['period'],
  selection: any,
  dispatch,
  allowWarningMessages: boolean,
) => {
  const availablePeriods =
    el.period_type === periodGranularity.week
      ? el.custom_periods
      : el.custom_periods?.map(date => date.replace('M', '-'));

  const serverOptions = el.avaliable_periods.map(option => ({
    ...option,
    isNotActive: !option.available,
  }));

  const serverSelectedOption = serverOptions.find(
    option => option.value === (el.selected_period || 'last_month'),
  );

  const storageOptions = localStorageData?.values;
  const availableStorageOptions = storageOptions?.filter(option =>
    isCustomPeriodAvailable(
      (option?.value as string) || '',
      availablePeriods || [],
      el.period_type,
    ),
  );

  const selectionOptions = selection?.period?.values;
  const availableSelectionOptions = selectionOptions?.filter(option =>
    isCustomPeriodAvailable(
      (option?.value as string) || '',
      availablePeriods || [],
      el.period_type,
    ),
  );

  const rawOptions = [
    ...(availableSelectionOptions ?? []),
    ...serverOptions,
    ...(availableStorageOptions ?? []),
  ];

  const joinedOptions = Array.from(
    new Map(rawOptions.map(item => [item.value, item])).values(),
  );

  const selectionSelectedOption = joinedOptions.find(
    option =>
      !option.isNotActive &&
      option.value === selection?.period?.selectedValue?.value,
  );

  const storageSelectedOption = joinedOptions.find(
    option => option.value === localStorageData?.selectedValue?.value,
  );

  const selectedOption = selection?.period?.selectedValue
    ? selectionSelectedOption
    : storageSelectedOption || serverSelectedOption;

  if (
    allowWarningMessages &&
    selection?.period?.selectedValue &&
    !selectionSelectedOption
  ) {
    message.warning(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorName.period,
      )}`,
      5,
    );
  }

  dispatch(
    updateSelectorByKey({
      key: 'period',
      updates: {
        name: el.type_selector,
        options: joinedOptions,
        selectedOptions: selectedOption,
        initialSelectedOptions: selectedOption,
        periodType: el.period_type || null,
        availablePeriods: availablePeriods || [],
        isValueCustom: selectedOption?.isCustom,
      },
    }),
  );
};

export const handleComparisonPeriodSelector = (
  response,
  el,
  periodDataFromStore?: InitialState['selectors']['period'],
  currentStoragePeriod: string | undefined,
  localStorageData: StorageSelectorData['comparisonPeriod'],
  selection: any,
  dispatch,
  allowWarningMessages: boolean,
) => {
  const periodData = response.find(
    el => el.type_selector === selectorType.period,
  );

  const currentPeriod = periodData
    ? periodData?.selected_period
    : periodDataFromStore?.selectedOptions?.value;

  const periodType = periodData
    ? periodData.period_type
    : periodDataFromStore?.periodType;

  const availablePeriods = periodData
    ? periodType === periodGranularity.week
      ? periodData.custom_periods
      : periodData.custom_periods?.map(date => date.replace('M', '-'))
    : periodDataFromStore?.availablePeriods;

  const dictionary = {};
  el.available_comparison_period.forEach(item => {
    dictionary[item.period] = item.comparisons.map((option: any) => ({
      label: option.label,
      value: option.value,
      isNotActive: !option.available,
    }));
  });

  const dictionaryForSelection = structuredClone(dictionary);

  const localStorageDictionary = localStorageData?.dictionary;
  localStorageDictionary?.forEach(entity => {
    if (dictionary[entity.period]) {
      const availableOptions = entity.comparisons.filter(option =>
        isCustomPeriodAvailable(
          option.value as string,
          availablePeriods,
          periodType,
        ),
      );
      dictionary[entity.period].push(...availableOptions);
    } else if (
      isCustomPeriodAvailable(entity.period, availablePeriods, periodType)
    ) {
      const availableOptions = entity.comparisons.filter(option =>
        isCustomPeriodAvailable(
          option.value as string,
          availablePeriods,
          periodType,
        ),
      );
      availableOptions.unshift(
        {
          value: 'analogous_period_last_year',
          label: 'Аналогичный период прошлого года',
          isNotActive: !checkDefaultPeriodAvailability(
            availablePeriods,
            periodType === periodGranularity.week,
            entity.period,
            'analogous_period_last_year',
          ),
        },
        {
          value: 'previous_period',
          label: 'Предыдущий период',
          isNotActive: !checkDefaultPeriodAvailability(
            availablePeriods,
            periodType === periodGranularity.week,
            entity.period,
            'previous_period',
          ),
        },
      );
      dictionary[entity.period] = availableOptions;
    }
  });

  const selectionDictionary = selection?.comparisonPeriod?.dictionary;

  selectionDictionary?.forEach(entity => {
    if (dictionaryForSelection[entity.period]) {
      const availableOptions = entity.comparisons.filter(option =>
        isCustomPeriodAvailable(
          option.value as string,
          availablePeriods,
          periodType,
        ),
      );
      dictionaryForSelection[entity.period].push(...availableOptions);
    } else if (
      isCustomPeriodAvailable(entity.period, availablePeriods, periodType)
    ) {
      const availableOptions = entity.comparisons.filter(option =>
        isCustomPeriodAvailable(
          option.value as string,
          availablePeriods,
          periodType,
        ),
      );
      availableOptions.unshift(
        {
          value: 'analogous_period_last_year',
          label: 'Аналогичный период прошлого года',
          isNotActive: !checkDefaultPeriodAvailability(
            availablePeriods,
            periodType === periodGranularity.week,
            entity.period,
            'analogous_period_last_year',
          ),
        },
        {
          value: 'previous_period',
          label: 'Предыдущий период',
          isNotActive: !checkDefaultPeriodAvailability(
            availablePeriods,
            periodType === periodGranularity.week,
            entity.period,
            'previous_period',
          ),
        },
      );
      dictionaryForSelection[entity.period] = availableOptions;
    }
  });

  const selectionOptions =
    dictionaryForSelection[selection?.period?.selectedValue?.value];

  const options =
    dictionary[currentStoragePeriod || currentPeriod || 'last_month'];

  const selectionSelectedOption = selectionOptions?.find(
    option =>
      !option.isNotActive &&
      option.value === selection?.comparisonPeriod?.selectedValue?.value,
  );

  const serverSelectedOption = options?.find(
    option =>
      !option.isNotActive && option.value === el.selected_comparison_period,
  );
  const storageSelectedOption = options?.find(
    option =>
      !option.isNotActive &&
      option.value === localStorageData?.selectedValue?.value,
  );
  const firstAvailableOption = options?.find(option => !option.isNotActive);

  const selectedOption =
    storageSelectedOption || serverSelectedOption || firstAvailableOption;

  const hasSelection = !!selection?.comparisonPeriod?.selectedValue;

  if (allowWarningMessages && hasSelection && !selectionSelectedOption) {
    message.warning(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorName.comparisonPeriod,
      )}`,
      5,
    );
  }

  dispatch(
    updateSelectorByKey({
      key: 'comparisonPeriod',
      updates: {
        dictOptions: hasSelection ? dictionaryForSelection : dictionary,
        options: hasSelection ? selectionOptions : options || [],
        selectedOptions: hasSelection
          ? selectionSelectedOption
          : selectedOption,
        initialSelectedOptions: hasSelection
          ? selectionSelectedOption
          : selectedOption,
        isValueCustom: hasSelection
          ? selectionSelectedOption?.isCustom
          : selectedOption?.isCustom,
      },
    }),
  );
};

export const getAvailableSavedMarketOption = (
  savedData: StorageSelectorData['market'],
  availableMarkets: AvailableMarketsType[],
) => {
  const storageOptions = savedData?.values;
  const availableStorageOptions =
    storageOptions?.filter(option =>
      availableMarkets.find(element => element.MKT_TAG === option?.value),
    ) || [];
  const storageSelected = Array.isArray(savedData?.selectedValue)
    ? savedData?.selectedValue
    : [savedData?.selectedValue];
  const availableStorageSelected =
    storageSelected?.filter(option =>
      availableStorageOptions.find(element => element?.value === option?.value),
    ) || [];
  const canUseLocalStorageData = availableStorageSelected.length > 0;
  return {
    availableStorageOptions,
    availableStorageSelected,
    canUseLocalStorageData,
  };
};

export const handleMarketSelector = (
  el,
  localStorageData: StorageSelectorData['market'],
  selection,
  dispatch,
  allowWarningMessages: boolean,
  dashboardQuantity = 1,
  constructorQuantity = 10,
) => {
  const {
    availableStorageSelected,
    availableStorageOptions,
    canUseLocalStorageData,
  } = getAvailableSavedMarketOption(localStorageData, el.available_markets);

  const defaultSelectedMarkets: MarketType[] =
    el.selected_markets?.map((mkt: AvailableMarketsType) => ({
      ...mkt,
      value: mkt.MKT_TAG,
      label: mkt.MKT_NAME,
    })) || [];

  const {
    availableStorageSelected: selectionSelected,
    availableStorageOptions: selectionOptions,
  } = getAvailableSavedMarketOption(selection?.market, el.available_markets);

  const selectedOptions = selectionSelected.slice(0, dashboardQuantity);

  const hasSelection = !!selection?.market?.selectedValue;

  if (
    allowWarningMessages &&
    hasSelection &&
    (!selectedOptions ||
      selectedOptions?.length === 0 ||
      selection?.market?.selectedValue.length > selectionSelected.length ||
      selection?.market?.values.length > selectionOptions.length)
  ) {
    message.warning(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorName.market,
      )}`,
      5,
    );
  }

  const hasSelectionWarning =
    hasSelection &&
    (selectionOptions.length > constructorQuantity ||
      selectionSelected.length > dashboardQuantity);

  dispatch(
    updateSelectorByKey({
      key: 'market',
      updates: {
        dictOptions: transformMarkets(el.available_markets),
        rawDictOptions: el.available_markets,
        options: hasSelection
          ? selectionOptions.slice(0, constructorQuantity)
          : canUseLocalStorageData
            ? availableStorageOptions.slice(0, constructorQuantity)
            : defaultSelectedMarkets.slice(0, constructorQuantity),
        selectedOptions: hasSelection
          ? selectedOptions
          : canUseLocalStorageData
            ? availableStorageSelected.slice(0, dashboardQuantity)
            : defaultSelectedMarkets.slice(0, dashboardQuantity),
        initialSelectedOptions: hasSelection
          ? selectedOptions
          : canUseLocalStorageData
            ? availableStorageSelected.slice(0, dashboardQuantity)
            : defaultSelectedMarkets.slice(0, dashboardQuantity),
        hasSelectionWarning,
      },
    }),
  );
};

export const getAvailableSavedMarketAllOption = (
  savedData: StorageSelectorData['marketAll'],
  availableMarkets: AvailableMarketsType[],
) => {
  const storageOptions = savedData?.values;
  const availableStorageOptions =
    storageOptions?.filter(option =>
      availableMarkets.find(element => element.MKT_TAG === option?.value),
    ) || [];
  const storageSelected = savedData?.selectedValue;

  const canUseLocalStorageData = availableStorageOptions.find(
    option => option?.value === storageSelected?.value,
  );
  return {
    availableStorageOptions,
    storageSelected,
    canUseLocalStorageData,
  };
};

export const handleMarketAllSelector = (
  el,
  localStorageData: StorageSelectorData['marketAll'],
  selection,
  dispatch,
  allowWarningMessages: boolean,
) => {
  const { availableStorageOptions, canUseLocalStorageData, storageSelected } =
    getAvailableSavedMarketAllOption(
      localStorageData,
      el.available_markets_100,
    );

  const default100SelectedMarkets = {
    ...el.selected_markets_100,
    value: el.selected_markets_100.MKT_TAG,
    label: el.selected_markets_100.MKT_NAME,
  };

  const {
    availableStorageOptions: selectionOptions,
    storageSelected: selectionSelected,
  } = getAvailableSavedMarketAllOption(
    selection?.marketAll,
    el.available_markets_100,
  );

  const hasSelection = !!selection?.marketAll?.selectedValue;

  if (
    allowWarningMessages &&
    hasSelection &&
    (!selectionSelected ||
      selection?.marketAll?.values.length > selectionOptions.length)
  ) {
    message.warning(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorName.marketAll,
      )}`,
      5,
    );
  }

  dispatch(
    updateSelectorByKey({
      key: 'marketAll',
      updates: {
        dictOptions: transformMarkets(el.available_markets_100),
        rawDictOptions: el.available_markets_100,
        options: hasSelection
          ? selectionOptions
          : canUseLocalStorageData
            ? availableStorageOptions
            : [default100SelectedMarkets],
        selectedOptions: hasSelection
          ? selectionSelected
          : canUseLocalStorageData
            ? storageSelected
            : default100SelectedMarkets,
        initialSelectedOptions: hasSelection
          ? selectionSelected
          : canUseLocalStorageData
            ? storageSelected
            : default100SelectedMarkets,
      },
    }),
  );
};

export const handleProductSelector = async (
  el,
  localStorageData: StorageSelectorData['product'],
  selection,
  dispatch,
  allowWarningMessages: boolean,
  dashboardQuantity = 1,
  constructorQuantity = 10,
  chosenHierarchy,
  onlyAdvancedMode = false,
) => {
  dispatch(
    updateSelectorByKey({
      key: 'product',
      updates: {
        isLoading: true,
      },
    }),
  );

  const defaultSelectedProducts = (
    el.selected_products?.length
      ? Array.from(
          new Map(
            el.selected_products.map(product => [
              product.prod_tag,
              {
                label: `${product.prod_name} ${product.prod_tag}`,
                value: product.prod_tag,
                title: product.prod_name,
                fullTitle: product.prod_name,
                type: product.prod_level_name,
                productMode: 'advanced',
                hierarchyId: product.prod_hier_level,
                level: product.prod_level,
              },
            ]),
          ).values(),
        )
      : []
  ).slice(0, dashboardQuantity);

  const storageOptions = localStorageData?.values || [];
  const storageSelected = normalizeProductOptions(
    localStorageData?.selectedValue,
  );

  const canUseLocalStorageData = storageOptions.length > 0;

  const selectionOptions = selection?.product?.values || [];
  const selectionSelectedOptions = normalizeProductOptions(
    selection?.product?.selectedValue,
  );
  let hasSelection = !!selection?.product?.values;

  if (hasSelection && onlyAdvancedMode) {
    if (hasCustomProduct(selection?.product)) {
      if (allowWarningMessages) {
        message.warning(
          t(
            "Can't apply Product selector. Custom products are unavailable for this dashboard",
          ),
          3,
        );
      }
      hasSelection = false;
    } else {
      const selectionSource = Array.isArray(selectionSelectedOptions)
        ? selectionSelectedOptions[0]
        : selectionSelectedOptions ??
          (Array.isArray(selectionOptions)
            ? selectionOptions[0]
            : selectionOptions);
      const selectionRawMode = (selectionSource as any)?.productMode;
      const selectionProductType: 'basic' | 'advanced' =
        selectionRawMode === 'dynamic'
          ? (selectionSource as any)?.dynamicData?.itemsMode || 'advanced'
          : selectionRawMode || 'advanced';

      if (selectionProductType === 'basic') {
        if (allowWarningMessages) {
          message.warning(
            t(
              "Can't apply Product selector. Basic products are unavailable for this dashboard",
            ),
            3,
          );
        }
        hasSelection = false;
      }
    }
  }

  const sourceOptions = hasSelection
    ? selectionOptions
    : canUseLocalStorageData
      ? storageOptions
      : defaultSelectedProducts;
  const sourceSelectedOptions = hasSelection
    ? selectionSelectedOptions
    : canUseLocalStorageData
      ? storageSelected
      : defaultSelectedProducts;

  const {
    options: resultOptions,
    selectedOptions: resultSelectedOptions,
    valuesTruncated,
    selectedTruncated,
    unavailableCustomTitles,
  } = await buildProductOptionsAndSelection({
    options: sourceOptions,
    selectedOptions: sourceSelectedOptions,
    valuesLimit: constructorQuantity,
    selectedLimit: dashboardQuantity,
  });

  if (unavailableCustomTitles.length > 0) {
    warnUnavailableCustomProducts(
      unavailableCustomTitles,
      hasSelection ? 'selection' : 'storage',
    );
  }

  if (
    allowWarningMessages &&
    hasSelection &&
    (!resultSelectedOptions || resultSelectedOptions.length === 0)
  ) {
    message.warning(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorName.product,
      )}`,
      5,
    );
  }

  const hasSelectionWarning =
    hasSelection && (valuesTruncated || selectedTruncated);

  dispatch(
    updateSelectorByKey({
      key: 'product',
      updates: {
        isLoading: false,
        selectedOptions: resultSelectedOptions,
        initialSelectedOptions: resultSelectedOptions,
        chosenHierarchy: {
          ...chosenHierarchy,
          ...buildChosenHierarchyObject(resultOptions),
        },
        options: resultOptions,
        optionsSource: hasSelection ? 'filterSelection' : 'default',
        hasSelectionWarning,
      },
    }),
  );
};

export const handleProductAllSelector = async (
  el,
  localStorageData: StorageSelectorData['productAll'],
  selection,
  dispatch,
  allowWarningMessages: boolean,
  quantity,
  chosenHierarchy,
  onlyAdvancedMode = false,
) => {
  dispatch(
    updateSelectorByKey({
      key: 'productAll',
      updates: {
        isLoading: true,
      },
    }),
  );

  const storageOptions = localStorageData?.values || [];
  const storageSelectedOptions = normalizeProductOptions(
    localStorageData?.selectedValue,
  );

  const selectedProducts100 = normalizeProductOptions(el.selected_products_100);

  const selectionOptions = selection?.productAll?.values || [];
  const selectionSelectedOptions = normalizeProductOptions(
    selection?.productAll?.selectedValue,
  );
  const defaultSelectedProducts = (
    selectedProducts100?.length
      ? Array.from(
          new Map(
            selectedProducts100.map(product => [
              product.prod_tag,
              {
                label: `${product.prod_name} ${product.prod_tag}`,
                value: product.prod_tag,
                title: product.prod_name,
                fullTitle: product.prod_name,
                type: product.prod_level_name,
                productMode: 'advanced',
                hierarchyId: product.prod_hier_level,
                level: product.prod_level,
              },
            ]),
          ).values(),
        )
      : []
  ).slice(0, quantity);

  const canUseLocalStorageData =
    storageOptions.length > 0 && !isEmpty(storageSelectedOptions);

  let hasSelection = !!selection?.productAll?.values;

  if (hasSelection && onlyAdvancedMode) {
    if (hasCustomProduct(selection?.productAll)) {
      if (allowWarningMessages) {
        message.warning(
          t(
            "Can't apply 100% Product selector. Custom products are unavailable for this dashboard",
          ),
          3,
        );
      }
      hasSelection = false;
    } else {
      const selectionSource = Array.isArray(selectionSelectedOptions)
        ? selectionSelectedOptions[0]
        : selectionSelectedOptions ??
          (Array.isArray(selectionOptions)
            ? selectionOptions[0]
            : selectionOptions);
      const selectionRawMode = (selectionSource as any)?.productMode;
      const selectionProductType: 'basic' | 'advanced' =
        selectionRawMode === 'dynamic'
          ? (selectionSource as any)?.dynamicData?.itemsMode || 'advanced'
          : selectionRawMode || 'advanced';

      if (selectionProductType === 'basic') {
        if (allowWarningMessages) {
          message.warning(
            t(
              "Can't apply 100% Product selector. Basic products are unavailable for this dashboard",
            ),
            3,
          );
        }
        hasSelection = false;
      }
    }
  }

  const sourceOptions = hasSelection
    ? selectionOptions
    : canUseLocalStorageData
      ? storageOptions
      : defaultSelectedProducts;
  const sourceSelectedOptions = hasSelection
    ? selectionSelectedOptions
    : canUseLocalStorageData
      ? storageSelectedOptions
      : defaultSelectedProducts;

  const {
    options: resultOptions,
    selectedOptions: resultSelectedOptions,
    valuesTruncated,
    selectedTruncated,
    unavailableCustomTitles,
  } = await buildProductOptionsAndSelection({
    options: sourceOptions,
    selectedOptions: sourceSelectedOptions,
    selectedLimit: quantity,
  });

  if (unavailableCustomTitles.length > 0) {
    warnUnavailableCustomProducts(
      unavailableCustomTitles,
      hasSelection ? 'selection' : 'storage',
    );
  }

  if (
    allowWarningMessages &&
    hasSelection &&
    (!resultSelectedOptions || resultSelectedOptions.length === 0)
  ) {
    message.warning(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorName.productAll,
      )}`,
      5,
    );
  }

  const hasSelectionWarning =
    hasSelection && (valuesTruncated || selectedTruncated);

  dispatch(
    updateSelectorByKey({
      key: 'productAll',
      updates: {
        isLoading: false,
        initialSelectedOptions:
          quantity === 1 ? resultSelectedOptions[0] : resultSelectedOptions,
        selectedOptions:
          quantity === 1 ? resultSelectedOptions[0] : resultSelectedOptions,
        chosenHierarchy: {
          ...chosenHierarchy,
          ...buildChosenHierarchyObject(resultOptions),
        },
        options: resultOptions,
        optionsSource: hasSelection ? 'filterSelection' : 'default',
        hasSelectionWarning,
      },
    }),
  );
};

export const getGroupSwapsUpdateData = (
  localGroupSwaps: StorageSelectorData['factsGroupSwaps'],
  groupSwaps: GroupSwap[],
) => {
  const updatedGroupSwaps: GroupSwap[] = groupSwaps.map(groupSwap => {
    const localGroupSwap = localGroupSwaps?.find(
      lgs => groupSwap.groupId === lgs.groupId,
    );

    if (!localGroupSwap) {
      return groupSwap;
    }
    const optionSwap = groupSwap.options.find(
      option => option.optionId === localGroupSwap.selectedOptionId,
    );
    if (!optionSwap) {
      return groupSwap;
    }

    return { ...groupSwap, selectedOptionId: localGroupSwap.selectedOptionId };
  });
  return updatedGroupSwaps;
};

export const getChartSwapsUpdateData = (
  localChartSwaps: StorageSelectorData['factsChartSwaps'],
  chartSwaps: ChartSwap[],
) => {
  const updatedChartSwaps: ChartSwap[] = chartSwaps.map(chartSwap => {
    const localChartSwap = localChartSwaps?.find(
      lcs =>
        chartSwap.datasouceId === lcs.datasourceId &&
        chartSwap.sliceId === lcs.sliceId,
    );

    if (!localChartSwap) {
      return chartSwap;
    }

    const newSwaps = chartSwap.swaps.map((swap, index) => {
      const localSwap = localChartSwap?.selectedSwapIds?.find(
        el => el.id === index,
      );

      if (!localSwap) {
        return swap;
      }

      // Восстанавливаем только факты, доступные на текущем ордере: те, у
      // которых не хватает базовых фактов, помечены `disable` в
      // `getAvailableSwapsData`
      const availableIds = (
        [swap.defaultValue, ...swap.swapValues] as Array<FactColumn | FactGroup>
      )
        .filter(value => !value.disable)
        .map(value => value.id);

      // Опции кастомизируемого плейсхолдера восстанавливаем до выбора: именно
      // они определяют, какие факты вообще доступны в селекторе
      const localOptions = (localSwap.options ?? []).filter(id =>
        availableIds.includes(id),
      );
      const customizedSwapIds =
        swap.canCustomize && localOptions.length
          ? localOptions
          : swap.customizedSwapIds;

      // Выбор плейсхолдера; `value` — legacy-форма одиночного выбора
      const localRawValues: (string | undefined)[] = localSwap.values?.length
        ? localSwap.values
        : [localSwap.value];
      const localValues = localRawValues.filter(
        (id): id is string => id !== undefined && availableIds.includes(id),
      );

      const nextSwap = {
        ...swap,
        ...(customizedSwapIds ? { customizedSwapIds } : {}),
        ...(localValues.length ? { selectedSwapIds: localValues } : {}),
      };

      // Выбор мог выпасть из восстановленного списка опций
      return isEqual(nextSwap, swap) ? swap : clampSwapSelection(nextSwap);
    });

    return { ...chartSwap, swaps: newSwaps };
  });

  return updatedChartSwaps;
};

// TODO: delete duplicate
export function formatFulldesc(
  unFormattedValue: string,
  options?: LevelOption,
) {
  if (typeof unFormattedValue !== 'string') return unFormattedValue;

  let value = unFormattedValue;

  if (unFormattedValue.split('|<--|').length) {
    value = unFormattedValue.split('|<--|')[0];
  }

  if (typeof value !== 'string') return value;

  const separator = localStorage.getItem('sep_func_separator') || '|-|';
  const joiner = localStorage.getItem('sep_func_joiner') || ' ';
  const storageLevels = localStorage.getItem('sep_func_level')
    ? +localStorage.getItem('sep_func_level')
    : 1;

  const splitedValues = value.toString().split(separator);

  if (!options || options.type === 'full') return splitedValues.join(joiner);

  if (options.type === 'short') return splitedValues[splitedValues.length - 1];
  if (options.type === 'custom')
    return splitedValues
      .reverse()
      .filter((_, i) => i < (options.customLevel || storageLevels))
      .reverse()
      .join(joiner);

  return value;
}

export const ensureSelectedOptions = (
  selectedOptions: unknown,
  selectorKey: (typeof selectorName)[keyof typeof selectorName],
) => {
  const isArray = Array.isArray(selectedOptions);
  const isEmptyArray = isArray && selectedOptions.length === 0;
  const isUndefined = selectedOptions === undefined;

  if (isUndefined || isEmptyArray) {
    const error = new Error(
      `${t('Saved selection contains values that are not available for')} ${t(
        selectorKey,
      )}`,
    );
    error.name = 'Selected options missing';
    throw error;
  }
};

export async function getSelectorsFromStorage(
  userId: number,
  dashboardId: number,
  orderId = -1,
  companyId = -1,
) {
  const storedSelectors = await getFromIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
  );

  if (!Array.isArray(storedSelectors)) {
    return undefined;
  }

  const user = storedSelectors.find(u => u.user_id === userId);
  const companies = user?.companies;
  if (!Array.isArray(companies)) {
    return undefined;
  }

  const company = companies.find(c => c.company_id === companyId);
  const orders = company?.orders;
  if (!Array.isArray(orders)) {
    return undefined;
  }

  const order = orders.find(o => o.order_id === orderId);
  const dashboards = order?.dashboards;
  if (!Array.isArray(dashboards)) {
    return undefined;
  }

  return dashboards.find(d => d.dashboard_id === dashboardId);
}

export function configureSelectorsValuesObject({
  selectors,
  chartSwaps,
  groupSwaps,
  lastNOptions,
  productGroupOptions,
  factFilters,
  byodLayout,
  othersEnabled,
  limit,
  selectionMode,
}: {
  selectors: InitialState['selectors'];
  chartSwaps?: ChartSwap[];
  groupSwaps?: GroupSwap[];
  lastNOptions?: LastNOptionsType;
  productGroupOptions?: ProductGroupOption;
  factFilters?: {
    // `tempFilters` is rebuilt as a mirror of `filters` on restore.
    filters: FactFilter[];
    filtersDisabled?: boolean;
    filteredProdTags: string[];
  };
  byodLayout?: ByodLayoutState;
  othersEnabled?: boolean;
  limit?: number;
  selectionMode?: Exclude<SelectionModeType, 'all'>;
}) {
  const result: StorageSelectorData = {};

  const activeSelectors = Object.entries(selectors).filter(
    ([key, selector]) => {
      if (!selector.isActive) return false;

      if (selectionMode) {
        if (selectionMode === setSelectionMode.period) {
          return (
            key === selectorModalType.comparisonPeriod ||
            key === selectorModalType.period
          );
        }
        return key === selectionMode;
      }
      return true;
    },
  );

  activeSelectors.forEach(([key, selector]) => {
    if (key === selectorModalType.period) {
      result[key] = {
        selectedValue: selector.selectedOptions,
        values: selector.options.filter(
          option => (option as PeriodOption).isCustom,
        ),
      };
    } else if (key === selectorModalType.comparisonPeriod) {
      result[key] = {
        selectedValue: selector.selectedOptions,
        dictionary: Object.entries(
          (selector as ComparisonPeriodType).dictOptions,
        ).map(([name, value]) => ({
          period: name,
          comparisons: value.filter(period => period.isCustom),
        })),
      };
    } else {
      const selectedOptions = Array.isArray(selector.selectedOptions)
        ? selector.selectedOptions.slice(0, limit)
        : selector.selectedOptions;
      const options = Array.isArray(selector.options)
        ? selector.options.slice(0, limit)
        : selector.options;

      // Remove dynamicData from product and productAll selectors before saving
      if (
        key === selectorModalType.product ||
        key === selectorModalType.productAll
      ) {
        // Remove dynamic product's items from options
        const removeDynamicDataItems = (item: any) => {
          if (!item) return item;
          const { dynamicData, ...rest } = item;
          const { items, elementsNum, ...restDynamicData } = dynamicData || {};
          return { ...rest, dynamicData: restDynamicData };
        };

        // Custom products carry their id in `value` ('custom-<id>'); the actual
        // contents are reloaded by id on apply/reload, so persist only the
        // minimal identity: productMode + the id trimmed out of `value`. `title`
        // is kept as a fallback label for products deleted before the next load.
        const CUSTOM_PRODUCT_PREFIX = 'custom-';
        const clearCustomProduct = (item: any) => {
          if (!item || item.productMode !== 'custom') {
            return item;
          }
          return {
            productMode: item.productMode,
            id: Number(String(item.value).slice(CUSTOM_PRODUCT_PREFIX.length)),
            title: item.title,
          };
        };

        const cleanedOptions = Array.isArray(options)
          ? options.map(removeDynamicDataItems).map(clearCustomProduct)
          : clearCustomProduct(removeDynamicDataItems(options));

        const cleanedSelected = Array.isArray(selectedOptions)
          ? selectedOptions.map(clearCustomProduct)
          : clearCustomProduct(selectedOptions);

        result[key] = {
          selectedValue: cleanedSelected,
          values: cleanedOptions,
        };
      } else {
        result[key] = {
          selectedValue: selectedOptions,
          values: options,
        };
      }
    }
  });

  if (
    selectionMode === setSelectionMode.period &&
    !result[selectorModalType.comparisonPeriod]
  ) {
    result[selectorModalType.comparisonPeriod] = {
      selectedValue: {
        label: 'Аналогичный период прошлого года',
        value: 'analogous_period_last_year',
        isNotActive: false,
      },
    };
  }

  if (
    !selectionMode &&
    (lastNOptions ||
      productGroupOptions ||
      factFilters ||
      byodLayout?.enabled ||
      othersEnabled !== undefined)
  ) {
    result.customizeOptions = {
      ...(lastNOptions && { lastN: lastNOptions }),
      ...(productGroupOptions && { productGroupOptions }),
      ...(factFilters && {
        factFilters: {
          filters: factFilters.filters,
          filtersDisabled: factFilters.filtersDisabled,
          filteredProdTags: factFilters.filteredProdTags,
        },
      }),
      ...(byodLayout?.enabled && {
        byodLayout: toPersistedByodLayout(byodLayout),
      }),
      ...(othersEnabled !== undefined && { othersEnabled }),
    };
  }

  if (!selectionMode && chartSwaps) {
    result.factsChartSwaps = chartSwaps.map(chartSwap => ({
      datasourceId: chartSwap.datasouceId,
      sliceId: chartSwap.sliceId,
      selectedSwapIds: chartSwap.swaps.map((swap, index) => ({
        id: index,
        values: swap.selectedSwapIds,
        options: swap.customizedSwapIds,
      })),
    }));
  }

  if (!selectionMode && groupSwaps) {
    result.factsGroupSwaps = groupSwaps.map(groupSwap => ({
      groupId: groupSwap.groupId,
      selectedOptionId: groupSwap.selectedOptionId,
    }));
  }

  return result;
}

/**
 * Пишет снимок селекторов дашборда в хранилище — при открытии дашборда
 * его восстанавливает useSelectorsLoader. Снимок того же формата, что и
 * selectors_value набора, поэтому сюда можно положить и сохранённый набор
 */
export async function writeSelectorsSnapshot(
  snapshot: StorageSelectorData,
  userId: number,
  dashboardId: number,
  orderId: number,
  companyId: number,
) {
  const updateSelectors = { ...snapshot };

  const storedData = await getFromIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
  );

  let userIndex = storedData.findIndex(user => user.user_id === userId);
  if (userIndex < 0) {
    storedData.push({
      user_id: userId,
      companies: [],
    });
    userIndex = storedData.length - 1;
  }

  const companiesState = storedData[userIndex].companies;
  let companyIndex = companiesState.findIndex(
    company => company.company_id === companyId,
  );
  if (companyIndex < 0) {
    companiesState.push({
      company_id: companyId,
      orders: [],
    });
    companyIndex = companiesState.length - 1;
  }

  const ordersState = companiesState[companyIndex].orders;
  let orderIndex = ordersState.findIndex(order => order.order_id === orderId);
  if (orderIndex < 0) {
    ordersState.push({
      order_id: orderId,
      dashboards: [],
    });
    orderIndex = ordersState.length - 1;
  }

  const dashboardsState = ordersState[orderIndex].dashboards;
  const dashboardIndex = dashboardsState.findIndex(
    dashboard => dashboard.dashboard_id === dashboardId,
  );
  if (dashboardIndex < 0) {
    dashboardsState.push({
      dashboard_id: dashboardId,
      ...updateSelectors,
    });
  } else {
    const previous = dashboardsState[dashboardIndex];
    // Selector apply replaces the whole dashboard snapshot. Keep a previously
    // saved BYOD layout when this write does not include one (BYOD off, or an
    // older caller that has not started persisting it yet).
    if (
      previous?.customizeOptions?.byodLayout &&
      !updateSelectors.customizeOptions?.byodLayout
    ) {
      updateSelectors.customizeOptions = {
        ...updateSelectors.customizeOptions,
        byodLayout: previous.customizeOptions.byodLayout,
      };
    }
    if (
      previous?.customizeOptions?.othersEnabled !== undefined &&
      updateSelectors.customizeOptions?.othersEnabled === undefined
    ) {
      updateSelectors.customizeOptions = {
        ...updateSelectors.customizeOptions,
        othersEnabled: previous.customizeOptions.othersEnabled,
      };
    }
    dashboardsState[dashboardIndex] = {
      dashboard_id: dashboardId,
      ...updateSelectors,
    };
  }

  await setInIDB(SELECTORS_STORAGE_KEYS.selectors, storedData);
}

export async function saveSelectors(
  selectors: InitialState['selectors'],
  chartSwaps: ChartSwap[],
  groupSwaps: GroupSwap[],
  lastNOptions: LastNOptionsType,
  productGroupOptions: ProductGroupOption,
  factFilters: {
    filters: FactFilter[];
    filtersDisabled?: boolean;
    filteredProdTags: string[];
  },
  userId: number,
  dashboardId: number,
  orderId: number,
  companyId: number,
  byodLayout?: ByodLayoutState,
  othersEnabled?: boolean,
) {
  if (!userId || !dashboardId || !orderId || !companyId) {
    return;
  }

  const lengthLimit = 500;

  const updateSelectors = configureSelectorsValuesObject({
    selectors,
    chartSwaps,
    groupSwaps,
    lastNOptions,
    productGroupOptions,
    factFilters,
    byodLayout,
    othersEnabled,
    limit: lengthLimit,
  });

  await writeSelectorsSnapshot(
    updateSelectors,
    userId,
    dashboardId,
    orderId,
    companyId,
  );
}

/**
 * Writes only the BYOD layout into the dashboard snapshot.
 *
 * Customize Apply must persist the layout immediately, but `saveSelectors`
 * would also freeze selector values the user has not applied yet.
 */
export async function saveByodLayoutToStorage({
  userId,
  dashboardId,
  orderId,
  companyId,
  byodLayout,
}: {
  userId: number;
  dashboardId: number;
  orderId: number;
  companyId: number;
  byodLayout?: ByodLayoutState;
}) {
  if (!userId || !dashboardId || !orderId || !companyId || !byodLayout?.enabled) {
    return;
  }

  const storedData = await getFromIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
  );

  let userIndex = storedData.findIndex(user => user.user_id === userId);
  if (userIndex < 0) {
    storedData.push({
      user_id: userId,
      companies: [],
    });
    userIndex = storedData.length - 1;
  }

  const companiesState = storedData[userIndex].companies;
  let companyIndex = companiesState.findIndex(
    company => company.company_id === companyId,
  );
  if (companyIndex < 0) {
    companiesState.push({
      company_id: companyId,
      orders: [],
    });
    companyIndex = companiesState.length - 1;
  }

  const ordersState = companiesState[companyIndex].orders;
  let orderIndex = ordersState.findIndex(order => order.order_id === orderId);
  if (orderIndex < 0) {
    ordersState.push({
      order_id: orderId,
      dashboards: [],
    });
    orderIndex = ordersState.length - 1;
  }

  const dashboardsState = ordersState[orderIndex].dashboards;
  const dashboardIndex = dashboardsState.findIndex(
    dashboard => dashboard.dashboard_id === dashboardId,
  );
  const persistedLayout = toPersistedByodLayout(byodLayout);
  if (dashboardIndex < 0) {
    dashboardsState.push({
      dashboard_id: dashboardId,
      customizeOptions: { byodLayout: persistedLayout },
    });
  } else {
    const record = dashboardsState[dashboardIndex];
    record.customizeOptions = {
      ...record.customizeOptions,
      byodLayout: persistedLayout,
    };
  }

  await setInIDB(SELECTORS_STORAGE_KEYS.selectors, storedData);
}

/**
 * Writes only the dashboard Others switch.
 *
 * The toggle applies immediately, so it must land in storage without waiting
 * for selector Apply — that path rewrites the whole snapshot and would also
 * freeze selector values the user has not applied yet.
 */
export async function saveOthersEnabledToStorage({
  userId,
  dashboardId,
  orderId,
  companyId,
  othersEnabled,
}: {
  userId: number;
  dashboardId: number;
  orderId: number;
  companyId: number;
  othersEnabled: boolean;
}) {
  if (!userId || !dashboardId || !orderId || !companyId) {
    return;
  }

  const storedData = await getFromIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
  );

  let userIndex = storedData.findIndex(user => user.user_id === userId);
  if (userIndex < 0) {
    storedData.push({
      user_id: userId,
      companies: [],
    });
    userIndex = storedData.length - 1;
  }

  const companiesState = storedData[userIndex].companies;
  let companyIndex = companiesState.findIndex(
    company => company.company_id === companyId,
  );
  if (companyIndex < 0) {
    companiesState.push({
      company_id: companyId,
      orders: [],
    });
    companyIndex = companiesState.length - 1;
  }

  const ordersState = companiesState[companyIndex].orders;
  let orderIndex = ordersState.findIndex(order => order.order_id === orderId);
  if (orderIndex < 0) {
    ordersState.push({
      order_id: orderId,
      dashboards: [],
    });
    orderIndex = ordersState.length - 1;
  }

  const dashboardsState = ordersState[orderIndex].dashboards;
  const dashboardIndex = dashboardsState.findIndex(
    dashboard => dashboard.dashboard_id === dashboardId,
  );
  if (dashboardIndex < 0) {
    dashboardsState.push({
      dashboard_id: dashboardId,
      customizeOptions: { othersEnabled },
    });
  } else {
    const record = dashboardsState[dashboardIndex];
    record.customizeOptions = {
      ...record.customizeOptions,
      othersEnabled,
    };
  }

  await setInIDB(SELECTORS_STORAGE_KEYS.selectors, storedData);
}

/**
 * Drops a single custom period from the saved dashboard state.
 *
 * `saveSelectors` rewrites the whole snapshot, so it would also persist
 * selections the user has not applied yet. Deleting a custom period has to land
 * in storage right away, hence this surgical read-modify-write.
 */
export async function removeCustomPeriodFromStorage({
  userId,
  dashboardId,
  orderId,
  companyId,
  key,
  value,
  periodValue,
  fallbackSelected,
}: {
  userId: number;
  dashboardId: number;
  orderId: number;
  companyId: number;
  key: 'period' | 'comparisonPeriod';
  value: string;
  periodValue?: string;
  fallbackSelected?: PeriodOption;
}) {
  if (!userId || !dashboardId || !orderId || !companyId) {
    return;
  }

  const storedData = await getFromIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
  );

  // If nothing was ever saved for this dashboard — nothing to clean up.
  const record = storedData
    .find(user => user.user_id === userId)
    ?.companies.find(company => company.company_id === companyId)
    ?.orders.find(order => order.order_id === orderId)
    ?.dashboards.find(dashboard => dashboard.dashboard_id === dashboardId);

  if (!record) {
    return;
  }

  // Periods are always single-valued, so an array here can only mean "not it".
  const isDeleted = (option: SelectorOption | SelectorOption[]) =>
    !Array.isArray(option) && option?.value === value;

  if (key === selectorModalType.period) {
    if (record.period) {
      record.period.values = (record.period.values || []).filter(
        option => !isDeleted(option),
      );
      if (isDeleted(record.period.selectedValue)) {
        record.period.selectedValue = fallbackSelected;
      }
    }
    // Custom comparison periods are keyed by the period they belong to,
    // so they need to be removed also.
    if (record.comparisonPeriod?.dictionary) {
      record.comparisonPeriod.dictionary =
        record.comparisonPeriod.dictionary.filter(
          entity => entity.period !== value,
        );
    }
  } else if (record.comparisonPeriod) {
    const entity = record.comparisonPeriod.dictionary?.find(
      item => item.period === periodValue,
    );
    if (entity) {
      entity.comparisons = entity.comparisons.filter(
        option => !isDeleted(option),
      );
    }
    if (isDeleted(record.comparisonPeriod.selectedValue)) {
      record.comparisonPeriod.selectedValue = fallbackSelected;
    }
  }

  await setInIDB(SELECTORS_STORAGE_KEYS.selectors, storedData);
}

/**
 * Flash the "filters weren't applied" notification when restored/applied fact
 * filters exist but resolve to no products.
 */
export function notifyIfFactFiltersNotApplied(
  factFilters:
    | {
        filters?: FactFilter[];
        filtersDisabled?: boolean;
        filteredProdTags?: string[];
      }
    | undefined,
  useFilters: boolean,
  errorColor: string,
): void {
  if (!useFilters || !factFilters) {
    return;
  }
  const hasFilters = (factFilters.filters ?? []).length > 0;
  const hasResolvedProducts = (factFilters.filteredProdTags ?? []).length > 0;
  if (!factFilters.filtersDisabled && hasFilters && !hasResolvedProducts) {
    message.error({
      content: t(
        'No products matches filters. Selected filters were not applied',
      ),
      duration: 5,
      style: { color: errorColor },
    });
  }
}
