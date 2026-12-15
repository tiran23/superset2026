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

/* eslint-disable no-param-reassign */
import {
  DataMask,
  DataMaskStateWithId,
  DataMaskWithId,
  Filter,
  isNativeFilter,
  SLOW_DEBOUNCE,
  styled,
  t,
  usePrevious,
} from '@superset-ui/core';
import { debounce, isEmpty, isEqual } from 'lodash';
import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useHistory } from 'react-router-dom';
import { URL_PARAMS } from 'src/constants';
import { FilterBarOrientation, RootState } from 'src/dashboard/types';
import { clearDataMask, updateDataMask } from 'src/dataMask/actions';
import { getInitialDataMask } from 'src/dataMask/reducer';
import { useTabId } from 'src/hooks/useTabId';
import { logEvent } from 'src/logger/actions';
import { LOG_ACTIONS_CHANGE_DASHBOARD_FILTER } from 'src/logger/LogUtils';
import { UserWithPermissionsAndRoles } from 'src/types/bootstrapTypes';
import { getUrlParam } from 'src/utils/urlUtils';
import { useImmer } from 'use-immer';
import {
  InitialState,
  SelectorOption,
} from 'src/dashboard/features/selectors/types';
import {
  updateInitialSelectedOptions,
  updateSelectedOptions,
  updateSelectorByKey,
} from 'src/dashboard/features/selectors/selectorsSlice';
import {
  canApplyByodLayout,
  canBuildYourOwnDashboard,
  getByodSelectorSelectionUpdates,
} from 'src/dashboard/features/byod';
import { triggerQuery } from 'src/components/Chart/chartAction';
import {
  applyTempConfig,
  clearTempConfig,
  fetchProductAttributes,
  getFactsByOrderId,
  setFilteredProdTags,
  resetAdditionalProductData,
} from 'src/dashboard/reducers/customizeSlice';
import { message } from 'antd';
import { theme } from 'src/preamble';
import { setChangesFlag } from 'src/dashboard/features/facts/factsSlice';
import { hasEmptySwapSelection } from 'src/dashboard/features/facts/swapUtils';
import { useSelectFiltersInScope } from '../state';
import FilterActionButtons from './FilterActionButtons';
import Horizontal from './Horizontal';
import { createFilterKey, updateFilterKey } from './keyValue';
import {
  useApplyLoading,
  useFilters,
  useFilterUpdates,
  useInitialization,
  useNativeFiltersDataMask,
} from './state';
import { FiltersBarProps } from './types';
import { checkIsApplyDisabled, saveDashboardCustomization } from './utils';
import Vertical from './Vertical';
import SelectorsActionButtons from './SelectorsActionButtons';
import SetsEmptyFooter from './SetsEmptyFooter';
import { useSelectorsLoader } from './useSelectorsLoader';
import { useSelectorApply } from './useSelectorApply';
import { getFactFilterData } from '../SelectorsBar/FactFiltersModal';

// FilterBar is just being hidden as it must still
// render fully due to encapsulated logics
const HiddenFilterBar = styled.div`
  display: none;
`;

const EXCLUDED_URL_PARAMS: string[] = [
  URL_PARAMS.nativeFilters.name,
  URL_PARAMS.permalinkKey.name,
  // Одноразовый: useApplySetFromUrl читает его при монтировании и убирает.
  // Без исключения ответ filter_state вернул бы его в адрес
  URL_PARAMS.applySet.name,
];

const publishDataMask = debounce(
  async (
    history,
    dashboardId,
    updateKey,
    dataMaskSelected: DataMaskStateWithId,
    tabId,
  ) => {
    const { location } = history;
    const { search } = location;
    const previousParams = new URLSearchParams(search);
    const newParams = new URLSearchParams();
    let dataMaskKey: string | null;
    previousParams.forEach((value, key) => {
      if (!EXCLUDED_URL_PARAMS.includes(key)) {
        newParams.append(key, value);
      }
    });

    const nativeFiltersCacheKey = getUrlParam(URL_PARAMS.nativeFiltersKey);
    const dataMask = JSON.stringify(dataMaskSelected);
    if (
      updateKey &&
      nativeFiltersCacheKey &&
      (await updateFilterKey(
        dashboardId,
        dataMask,
        nativeFiltersCacheKey,
        tabId,
      ))
    ) {
      dataMaskKey = nativeFiltersCacheKey;
    } else {
      dataMaskKey = await createFilterKey(dashboardId, dataMask, tabId);
    }
    if (dataMaskKey) {
      newParams.set(URL_PARAMS.nativeFiltersKey.name, dataMaskKey);
    }

    // pathname could be updated somewhere else through window.history
    // keep react router history in sync with window history
    // replace params only when current page is /superset/dashboard
    // this prevents a race condition between updating filters and navigating to Explore
    if (window.location.pathname.includes('/superset/dashboard')) {
      history.replace({
        pathname: decodeURI(window.location.pathname), // explicit decoded pathname
        search: newParams.toString(),
      });
    }
  },
  SLOW_DEBOUNCE,
);

export const FilterBarScrollContext = createContext(false);
const FilterBar: React.FC<FiltersBarProps> = ({
  orientation = FilterBarOrientation.Vertical,
  verticalConfig,
  hidden = false,
}) => {
  const history = useHistory();
  const dataMaskApplied: DataMaskStateWithId = useNativeFiltersDataMask();
  const [dataMaskSelected, setDataMaskSelected] =
    useImmer<DataMaskStateWithId>(dataMaskApplied);
  const dispatch = useDispatch();
  const [updateKey, setUpdateKey] = useState(0);
  const tabId = useTabId();
  const filters = useFilters();
  const previousFilters = usePrevious(filters);
  const filterValues = Object.values(filters);
  const nativeFilterValues = filterValues.filter(isNativeFilter);
  const dashboardId = useSelector<any, number>(
    ({ dashboardInfo }) => dashboardInfo?.id,
  );
  const previousDashboardId = usePrevious(dashboardId);
  const canEdit = useSelector<RootState, boolean>(
    ({ dashboardInfo }) => dashboardInfo.dash_edit_perm,
  );
  const {
    lastNOptions,
    tempLastNOptions,
    productGroupOptions,
    customChartSettings,
    tempCustomChartSettings,
    factFilters: {
      useFilters: hasFactFilters,
      filters: factFilters,
      tempFilters: tempFactFilters,
      filtersDisabled,
      filteredProdTags,
    },
    additionalProductLevels,
    tempAdditionalProductLevels,
    byodLayout,
    tempByodLayout,
    additionalSoftChars,
    tempAdditionalSoftChars,
    othersEnabled,
    tempOthersEnabled,
  } = useSelector((state: RootState) => state.customizeOptions);
  const state = useSelector((state: RootState) => state);
  const { hasChanges, tempChartSwaps } = useSelector(
    (state: RootState) => state.facts,
  );
  const user: UserWithPermissionsAndRoles = useSelector<
    RootState,
    UserWithPermissionsAndRoles
  >(state => state.user);

  const { selectors } = useSelector((state: RootState) => state.selectors);

  const {
    orders: { selectedValue: selectedOrder },
    companies: { selectedValue: selectedCompany },
  } = useSelector((state: RootState) => state.orders);

  const charts = useSelector(state => state.charts);
  const chartsIds = Object.keys(charts);

  useSelectorsLoader();
  const { handleSelectorApply } = useSelectorApply();

  const resetComparisonPeriod = (value: string) => {
    const updateOptions = selectors.comparisonPeriod.dictOptions[value];
    const updateOption = updateOptions?.filter(
      option => !option.isNotActive,
    )[0];
    dispatch(
      updateSelectorByKey({
        key: 'comparisonPeriod',
        updates: {
          options: updateOptions || [],
          selectedOptions: updateOption || undefined,
          isValueCustom: !!updateOption?.isCustom,
        },
      }),
    );
  };

  const updateCustomFlag = (
    key: keyof InitialState['selectors'],
    option?: SelectorOption,
  ) => {
    dispatch(
      updateSelectorByKey({
        key,
        updates: {
          isValueCustom: !!option?.isCustom,
        },
      }),
    );
  };

  const updateSelected = (
    key: keyof InitialState['selectors'],
    options: SelectorOption,
  ) => {
    dispatch(
      updateSelectedOptions({
        key,
        options,
      }),
    );
    if (key === 'period') {
      resetComparisonPeriod(options?.value.toString());
      updateCustomFlag(key, options);
    }
    if (key === 'comparisonPeriod') {
      updateCustomFlag(key, options);
    }
  };
  const [filtersLoading, setFiltersLoading] = useState(false);
  const { isApplyLoading, startApplyLoading, stopApplyLoading } =
    useApplyLoading();
  const [filtersInScope] = useSelectFiltersInScope(nativeFilterValues);

  const dataMaskSelectedRef = useRef(dataMaskSelected);
  dataMaskSelectedRef.current = dataMaskSelected;
  const handleFilterSelectionChange = useCallback(
    (
      filter: Pick<Filter, 'id'> & Partial<Filter>,
      dataMask: Partial<DataMask>,
    ) => {
      setDataMaskSelected(draft => {
        // force instant updating on initialization for filters with `requiredFirst` is true or instant filters
        if (
          // filterState.value === undefined - means that value not initialized
          dataMask.filterState?.value !== undefined &&
          dataMaskSelectedRef.current[filter.id]?.filterState?.value ===
            undefined &&
          filter.requiredFirst
        ) {
          dispatch(updateDataMask(filter.id, dataMask));
        }
        draft[filter.id] = {
          ...(getInitialDataMask(filter.id) as DataMaskWithId),
          ...dataMask,
        };
      });
    },
    [dispatch, setDataMaskSelected],
  );

  useEffect(() => {
    if (previousFilters && dashboardId === previousDashboardId) {
      const updates = {};
      Object.values(filters).forEach(currentFilter => {
        const previousFilter = previousFilters?.[currentFilter.id];
        if (!previousFilter) {
          return;
        }
        const currentType = currentFilter.filterType;
        const currentTargets = currentFilter.targets;
        const currentDataMask = currentFilter.defaultDataMask;
        const previousType = previousFilter?.filterType;
        const previousTargets = previousFilter?.targets;
        const previousDataMask = previousFilter?.defaultDataMask;
        const typeChanged = currentType !== previousType;
        const targetsChanged = !isEqual(currentTargets, previousTargets);
        const dataMaskChanged = !isEqual(currentDataMask, previousDataMask);

        if (typeChanged || targetsChanged || dataMaskChanged) {
          updates[currentFilter.id] = getInitialDataMask(currentFilter.id);
        }
      });

      if (!isEmpty(updates)) {
        setDataMaskSelected(draft => ({ ...draft, ...updates }));
        Object.keys(updates).forEach(key => dispatch(clearDataMask(key)));
      }
    }
  }, [
    JSON.stringify(filters),
    JSON.stringify(previousFilters),
    previousDashboardId,
  ]);

  const dataMaskAppliedText = JSON.stringify(dataMaskApplied);

  useEffect(() => {
    setDataMaskSelected(() => dataMaskApplied);
  }, [dataMaskAppliedText, setDataMaskSelected]);

  useEffect(() => {
    // embedded users can't persist filter combinations
    if (user?.userId) {
      publishDataMask(history, dashboardId, updateKey, dataMaskApplied, tabId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dashboardId, dataMaskAppliedText, history, updateKey, tabId]);

  useEffect(() => {
    if (selectedOrder?.id) {
      dispatch(getFactsByOrderId({ orderId: selectedOrder.id }));
    }
  }, [selectedOrder?.id]);

  const handleFilterApply = useCallback(() => {
    dispatch(logEvent(LOG_ACTIONS_CHANGE_DASHBOARD_FILTER, {}));
    const filterIds = Object.keys(dataMaskSelected);
    setUpdateKey(1);
    filterIds.forEach(filterId => {
      if (dataMaskSelected[filterId]) {
        dispatch(updateDataMask(filterId, dataMaskSelected[filterId]));
      }
    });
  }, [dataMaskSelected, dispatch]);

  const handleFilterClearAll = useCallback(() => {
    const clearDataMaskIds: string[] = [];
    let dispatchAllowed = false;
    filtersInScope.filter(isNativeFilter).forEach(filter => {
      const { id } = filter;
      if (dataMaskSelected[id]) {
        if (filter.controlValues?.enableEmptyFilter) {
          dispatchAllowed = false;
        }
        clearDataMaskIds.push(id);
        setDataMaskSelected(draft => {
          if (draft[id].filterState?.value !== undefined) {
            draft[id].filterState!.value = undefined;
          }
        });
      }
    });
    if (dispatchAllowed) {
      clearDataMaskIds.forEach(id => dispatch(clearDataMask(id)));
    }
  }, [dataMaskSelected, dispatch, filtersInScope, setDataMaskSelected]);

  useFilterUpdates(dataMaskSelected, setDataMaskSelected);
  const isFilterApplyDisabled = checkIsApplyDisabled(
    dataMaskSelected,
    dataMaskApplied,
    filtersInScope.filter(isNativeFilter),
  );
  const isInitialized = useInitialization();

  const collectAdvancedProducts = useCallback(() => {
    const allSelected = [
      ...(Array.isArray(selectors.product?.selectedOptions)
        ? selectors.product.selectedOptions
        : selectors.product?.selectedOptions
          ? [selectors.product.selectedOptions]
          : []),
      ...(Array.isArray(selectors.productAll?.selectedOptions)
        ? selectors.productAll.selectedOptions
        : selectors.productAll?.selectedOptions
          ? [selectors.productAll.selectedOptions]
          : []),
    ];
    return allSelected
      .flatMap((opt: any) => {
        if (
          opt?.productMode === 'dynamic' &&
          Array.isArray(opt.dynamicData?.items)
        ) {
          return opt.dynamicData.items;
        }
        return [opt];
      })
      .filter(
        (opt: any) =>
          opt?.value &&
          opt?.hierarchyId != null &&
          (opt?.productMode === 'advanced' || opt?.productMode === 'dynamic'),
      )
      .map((opt: any) => ({
        prod_tag: String(opt.value),
        hier_num: Number(opt.hierarchyId),
      }));
  }, [selectors.product, selectors.productAll]);

  const hasAdvancedProducts = useMemo(
    () => collectAdvancedProducts().length > 0,
    [collectAdvancedProducts],
  );

  const dispatchFetchProductAttributes = useCallback(
    (levels: string[], softChars: string[]) => {
      const products = collectAdvancedProducts();
      const rls_restriction = selectedOrder
        ? { column: 'order_id', value: selectedOrder.value }
        : {};
      return dispatch(
        fetchProductAttributes({
          products,
          levels,
          soft_chars: softChars,
          rls_restriction,
        }),
      );
    },
    [dispatch, collectAdvancedProducts, selectedOrder],
  );

  // Если advanced-продуктов больше нет — сбрасываем уровни/атрибуты и перезапрашиваем чарты,
  // чтобы доп. колонки исчезли и таблица вернулась в исходный вид.
  useEffect(() => {
    if (!hasAdvancedProducts) {
      if (
        additionalProductLevels.length > 0 ||
        tempAdditionalProductLevels.length > 0 ||
        additionalSoftChars.length > 0 ||
        tempAdditionalSoftChars.length > 0
      ) {
        dispatch(resetAdditionalProductData());
        chartsIds.forEach(id => dispatch(triggerQuery(true, id)));
      }
    }
  }, [
    hasAdvancedProducts,
    additionalProductLevels,
    selectors.product?.selectedOptions,
    selectors.productAll?.selectedOptions,
  ]);

  // Применяет черновик настроек дашборда в стор, без записи в хранилище и перезапроса чартов.
  const applyCustomizeDraft = async () => {
    let appliedProdTags = filteredProdTags;
    // Only re-resolve prod tags when the fact filters actually changed since
    // the last apply;
    const factFiltersChanged = !isEqual(factFilters, tempFactFilters);
    const filtersActive =
      hasFactFilters && tempFactFilters.length > 0 && !filtersDisabled;
    try {
      if (filtersActive && factFiltersChanged) {
        setFiltersLoading(true);
        const resolvedProdTags = await getFactFilterData(state as RootState);
        setFiltersLoading(false);
        if (resolvedProdTags.length === 0 && tempFactFilters.length > 0) {
          message.error({
            content: `${t(
              'No products matches filters. Selected filters were not applied',
            )}`,
            duration: 5,
            style: {
              color: theme.colors.error.dark1,
            },
          });
        }
        appliedProdTags = resolvedProdTags;
        dispatch(setFilteredProdTags(resolvedProdTags));
      } else if (tempFactFilters.length === 0 && filteredProdTags.length > 0) {
        // Filters were cleared entirely — drop the previously resolved tags
        appliedProdTags = [];
        dispatch(setFilteredProdTags([]));
      }
    } catch (error) {
      setFiltersLoading(false);
      message.error({
        content: `${t(
          'Failed to get fact filter data. Please try again later.',
        )}`,
        duration: 5,
        style: { color: theme.colors.error.dark1 },
      });
    }

    dispatch(applyTempConfig());

    if (canBuildYourOwnDashboard(user?.roles)) {
      getByodSelectorSelectionUpdates(tempByodLayout, selectors).forEach(
        ({ key, options }) => {
          dispatch(
            updateSelectedOptions({
              key,
              options: options as SelectorOption | SelectorOption[],
            }),
          );
          dispatch(
            updateInitialSelectedOptions({
              key,
              options: options as SelectorOption | SelectorOption[],
            }),
          );
        },
      );
    }

    if (
      tempAdditionalProductLevels.length > 0 ||
      tempAdditionalSoftChars.length > 0
    ) {
      await dispatchFetchProductAttributes(
        tempAdditionalProductLevels,
        tempAdditionalSoftChars,
      );
    }

    return appliedProdTags;
  };

  // «Применить» настроек дашборда: селекторы не меняются, поэтому сохраняем
  // только настройки и сами перезапрашиваем чарты.
  const handleCustomizeOptionsApply = async () => {
    await applyCustomizeDraft();

    await saveDashboardCustomization(
      {
        userId: user?.userId as number,
        dashboardId,
        orderId: selectedOrder?.id as number,
        companyId: selectedCompany?.id as number,
      },
      canBuildYourOwnDashboard(user?.roles) ? tempByodLayout : undefined,
      tempOthersEnabled,
    ).catch(() => message.warning(t('Failed to save dashboard selectors')));

    requestAnimationFrame(() =>
      chartsIds.forEach(id => {
        dispatch(triggerQuery(true, id));
      }),
    );
  };

  const handleSelectorApplyWithFactFilters = async () => {
    startApplyLoading();
    // Let the browser paint the spinner first: the apply below fires a burst
    // of synchronous dispatches (selector updates, triggerQuery per chart)
    // that blocks the main thread until charts are already reloading.
    await new Promise<void>(resolve =>
      requestAnimationFrame(() => setTimeout(resolve, 0)),
    );
    try {
      // Сохранение и перезапрос чартов делает handleSelectorApply.
      const appliedProdTags = await applyCustomizeDraft();

      await handleSelectorApply({
        filters: tempFactFilters,
        filtersDisabled,
        filteredProdTags: appliedProdTags,
      });
    } catch (error) {
      stopApplyLoading();
      throw error;
    }
  };

  const handleSelectorClearAll = useCallback(() => {
    Object.keys(selectors).forEach(key => {
      updateSelected(key, selectors[key].initialSelectedOptions);
    });
  }, [selectors]);

  const isSelectorsValueChanged = useMemo(
    () =>
      Object.keys(selectors).some(
        key =>
          !isEqual(
            selectors[key].selectedOptions,
            selectors[key].initialSelectedOptions,
          ),
      ),
    [selectors],
  );

  const hasCustomProductEdits =
    Boolean(selectors.product?.customProductsDirty) ||
    Boolean(selectors.productAll?.customProductsDirty);

  // Плейсхолдер без выбранного факта подставлять в график нечем, поэтому
  // применять такой набор нельзя — независимо от остальных изменений
  const hasEmptySwaps = useMemo(
    () => hasEmptySwapSelection(tempChartSwaps),
    [tempChartSwaps],
  );

  const isSelectorApplyDisabled = useMemo(
    () =>
      (!isSelectorsValueChanged && !hasChanges && !hasCustomProductEdits) ||
      // TODO: refactor facts in selectors
      Object.values(selectors)
        .filter(selector => selector.name !== 'Fact')
        .some(
          selector =>
            selector.isActive &&
            (!selector.selectedOptions ||
              (Array.isArray(selector.selectedOptions) &&
                selector.selectedOptions?.length === 0) ||
              (typeof selector.selectedOptions === 'object' &&
                Object.keys(selector.selectedOptions)?.length === 0)),
        ),
    [isSelectorsValueChanged, hasChanges, hasCustomProductEdits, selectors],
  );

  const filterActions = useMemo(
    () => (
      <FilterActionButtons
        filterBarOrientation={orientation}
        width={verticalConfig?.width}
        onApply={handleFilterApply}
        onClearAll={handleFilterClearAll}
        dataMaskSelected={dataMaskSelected}
        dataMaskApplied={dataMaskApplied}
        isApplyDisabled={isFilterApplyDisabled}
      />
    ),
    [
      orientation,
      verticalConfig?.width,
      handleFilterApply,
      handleFilterClearAll,
      dataMaskSelected,
      dataMaskApplied,
      isFilterApplyDisabled,
    ],
  );

  const selectorActions = useMemo(
    () => (
      <SelectorsActionButtons
        filterBarOrientation={orientation}
        width={verticalConfig?.width}
        onApply={handleSelectorApplyWithFactFilters}
        onClearAll={handleSelectorClearAll}
        isApplyDisabled={
          filtersLoading ||
          hasEmptySwaps ||
          !canApplyByodLayout(tempByodLayout) ||
          (!hasChanges &&
            JSON.stringify(factFilters) === JSON.stringify(tempFactFilters) &&
            JSON.stringify(byodLayout) === JSON.stringify(tempByodLayout) &&
            isSelectorApplyDisabled &&
            !productGroupOptions.hasChanges)
        }
        isApplyLoading={isApplyLoading}
        valueChanged={
          isSelectorsValueChanged ||
          JSON.stringify(byodLayout) !== JSON.stringify(tempByodLayout)
        }
      />
    ),
    [
      orientation,
      verticalConfig?.width,
      handleSelectorApply,
      handleSelectorClearAll,
      hasChanges,
      hasEmptySwaps,
      isSelectorApplyDisabled,
      productGroupOptions.hasChanges,
      isSelectorsValueChanged,
      factFilters,
      tempFactFilters,
      byodLayout,
      tempByodLayout,
      filtersLoading,
      isApplyLoading,
    ],
  );

  const customizeActions = useMemo(
    () => (
      <SelectorsActionButtons
        filterBarOrientation={orientation}
        width={verticalConfig?.width}
        onApply={() => {
          dispatch(setChangesFlag(false));
          handleCustomizeOptionsApply();
        }}
        onClearAll={() => dispatch(clearTempConfig())}
        isApplyDisabled={
          filtersLoading ||
          !canApplyByodLayout(tempByodLayout) ||
          (JSON.stringify(factFilters) === JSON.stringify(tempFactFilters) &&
            JSON.stringify(lastNOptions) === JSON.stringify(tempLastNOptions) &&
            JSON.stringify(customChartSettings) ===
              JSON.stringify(tempCustomChartSettings) &&
            JSON.stringify(additionalProductLevels) ===
              JSON.stringify(tempAdditionalProductLevels) &&
            JSON.stringify(byodLayout) === JSON.stringify(tempByodLayout) &&
            JSON.stringify(additionalSoftChars) ===
              JSON.stringify(tempAdditionalSoftChars) &&
            othersEnabled === tempOthersEnabled &&
            !hasChanges)
        }
        valueChanged={
          hasChanges ||
          JSON.stringify(factFilters) !== JSON.stringify(tempFactFilters) ||
          JSON.stringify(lastNOptions) !== JSON.stringify(tempLastNOptions) ||
          JSON.stringify(customChartSettings) !==
            JSON.stringify(tempCustomChartSettings) ||
          JSON.stringify(additionalProductLevels) !==
            JSON.stringify(tempAdditionalProductLevels) ||
          JSON.stringify(byodLayout) !== JSON.stringify(tempByodLayout) ||
          JSON.stringify(additionalSoftChars) !==
            JSON.stringify(tempAdditionalSoftChars) ||
          othersEnabled !== tempOthersEnabled
        }
      />
    ),
    [
      orientation,
      verticalConfig?.width,
      handleCustomizeOptionsApply,
      dispatch,
      lastNOptions,
      tempLastNOptions,
      customChartSettings,
      tempCustomChartSettings,
      hasChanges,
      additionalProductLevels,
      tempAdditionalProductLevels,
      byodLayout,
      tempByodLayout,
      additionalSoftChars,
      tempAdditionalSoftChars,
      othersEnabled,
      tempOthersEnabled,
    ],
  );

  const [selectorsSetActionsWidth, setSelectorsSetActionsWidth] =
    useState<number>();
  const [factFiltersActionsWidth, setFactFiltersActionsWidth] =
    useState<number>();
  const selectorsSetActions = useMemo(
    () => (
      <SetsEmptyFooter
        filterBarOrientation={orientation}
        width={selectorsSetActionsWidth}
      />
    ),
    [orientation, selectorsSetActionsWidth],
  );

  const factFiltersActions = useMemo(
    () => (
      <SetsEmptyFooter
        filterBarOrientation={orientation}
        width={factFiltersActionsWidth}
      />
    ),
    [orientation, factFiltersActionsWidth],
  );

  const filterBarComponent =
    orientation === FilterBarOrientation.Horizontal ? (
      <Horizontal
        actions={filterActions}
        canEdit={canEdit}
        dashboardId={dashboardId}
        dataMaskSelected={dataMaskSelected}
        filterValues={filterValues}
        isInitialized={isInitialized}
        onSelectionChange={handleFilterSelectionChange}
      />
    ) : verticalConfig ? (
      <Vertical
        filterActions={filterActions}
        selectorActions={selectorActions}
        customizeActions={customizeActions}
        selectorsSetActions={selectorsSetActions}
        setSelectorsSetActionsWidth={setSelectorsSetActionsWidth}
        setFactFiltersActionsWidth={setFactFiltersActionsWidth}
        factFiltersActions={factFiltersActions}
        canEdit={canEdit}
        dataMaskSelected={dataMaskSelected}
        filtersOpen={verticalConfig.filtersOpen}
        selectorsOpen={verticalConfig.selectorsOpen}
        selectorsSetOpen={verticalConfig.selectorsSetOpen}
        customizerOpen={verticalConfig.customizerOpen}
        factFiltersOpen={verticalConfig.factFiltersOpen}
        filterValues={filterValues}
        isInitialized={isInitialized}
        height={verticalConfig.height}
        offset={verticalConfig.offset}
        onSelectionChange={handleFilterSelectionChange}
        toggleFiltersBar={verticalConfig.toggleFiltersBar}
        toggleSelectorsBar={verticalConfig.toggleSelectorsBar}
        toggleCustomizerBar={verticalConfig.toggleCustomizerBar}
        toggleSelectorsSetBar={verticalConfig.toggleSelectorsSetBar}
        toggleFactFilterBar={verticalConfig.toggleFactFilterBar}
        width={verticalConfig.width}
        selectors={selectors}
        updateSelected={updateSelected}
      />
    ) : null;

  return hidden ? (
    <HiddenFilterBar>{filterBarComponent}</HiddenFilterBar>
  ) : (
    filterBarComponent
  );
};
export default React.memo(FilterBar);
