import { SupersetClient, t, useTheme } from '@superset-ui/core';
import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { message } from 'antd';
import {
  setRequiresChartUpdate,
  updateSelectorByKey,
} from 'src/dashboard/features/selectors/selectorsSlice';
import { triggerQuery } from 'src/components/Chart/chartAction';
import {
  applyConfig,
  LastNOptionsType,
  ProductGroupOption,
  restoreFactFilters,
  setProductGroupOptions,
} from 'src/dashboard/reducers/customizeSlice';
import {
  setHasMissingBaseFacts,
  updateAllChartSwaps,
  updateAllGroupSwaps,
} from 'src/dashboard/features/facts/factsSlice';
import {
  FactsSelectorConfig,
  resolveFactSwapsForOrder,
} from 'src/dashboard/features/facts/utils';
import { ChartSwap, GroupSwap } from 'src/dashboard/features/facts/types';
import { RootState } from 'src/dashboard/types';
import {
  shouldLogDashboardOpen,
  useBusinessEventLogger,
} from 'src/dashboard/util/businessLogging';
import { InitialState } from 'src/dashboard/features/selectors/types';
import { SelectionSetsState } from '../../../reducers/selectionSetsSlice';
import { selectorName, selectorType } from '../constants';
import {
  getChartSwapsUpdateData,
  getGroupSwapsUpdateData,
  getSelectorsFromStorage,
  notifyIfFactFiltersNotApplied,
  handleComparisonPeriodSelector,
  handleMarketAllSelector,
  handleMarketSelector,
  handlePeriodSelector,
  handleProductAllSelector,
  handleProductSelector,
} from './utils';
import { ProductHierarchiesApiType, StorageSelectorData } from './types';

export function useSelectorsLoader() {
  const theme = useTheme();
  const dispatch = useDispatch();

  const {
    selectors,
    selectorsToGet,
    selectorsInfoLoaded,
    requiresChartUpdate,
    initialSelectorsToGet,
    defaultDashboardTab,
  }: InitialState = useSelector((state: RootState) => state.selectors);

  const {
    orders: { loaded: isOrderLoaded, selectedValue: selectedOrder },
    companies: { selectedValue: selectedCompany },
  } = useSelector((state: RootState) => state.orders);

  const dashboardId = useSelector<any, number>(
    ({ dashboardInfo }) => dashboardInfo?.id,
  );
  const userId = useSelector<any, number>(({ user }) => user?.userId);

  const selectionSets = useSelector((state: RootState) => state.selectionSets);
  const charts = useSelector(state => state.charts);
  const chartsIds = Object.keys(charts);

  const { chartSwaps, groupSwaps } = useSelector(
    (state: RootState) => state.facts,
  );

  // Конфигурация свапов лежит в json_metadata дашборда: по ней пересчитывается
  // доступность фактов при смене ордера
  const factsSelectorConfig = useSelector<any, FactsSelectorConfig | undefined>(
    ({ dashboardInfo }) =>
      dashboardInfo?.metadata?.selector_configuration?.find(
        (el: { type_selector: string }) =>
          el.type_selector === selectorType.facts,
      ),
  );

  const factFiltersEnabled = useSelector(
    (state: RootState) => state.customizeOptions.factFilters.useFilters,
  );

  const prevOrderIdRef = useRef(selectedOrder?.id);
  const isMountedRef = useRef(true);

  // «дашборд готов» достигается из нескольких веток ниже, поэтому дедуплицируем
  const logBusinessEvent = useBusinessEventLogger();
  const logDashboardOpen = (isDefaultState: boolean) => {
    // до загрузки ордера ключ ещё поменяется, и open задвоится
    if (!dashboardId || !isOrderLoaded) return;
    const key = `${dashboardId}:${selectedOrder?.id ?? ''}`;
    if (!shouldLogDashboardOpen(key)) return;
    logBusinessEvent('open', { is_default_state: isDefaultState });
  };
  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  const selectorsError = () => {
    message.error({
      content: t(
        'Selectors are temporarily unavailable. Please try again later or contact support',
      ),
      duration: 5,
      style: { color: theme.colors.error.dark1 },
    });
  };

  const waitForChartData = async (chartId: string) =>
    new Promise((resolve, reject) => {
      const interval = setInterval(() => {
        if (!isMountedRef.current) {
          clearInterval(interval);
          reject(new Error('Component unmounted'));
          return;
        }
        const chart = charts[chartId];
        if (!chart) {
          clearInterval(interval);
          reject(new Error(`Chart with ID ${chartId} is not available.`));
          return;
        }
        if (chart.form_data || chart.latestQueryFormData) {
          clearInterval(interval);
          resolve(chart);
        }
      }, 100);
    });

  const getSelectorsData = async (selectorsToFetch: any[]) => {
    const chartId = chartsIds[0];
    const chart = await waitForChartData(chartId);

    if (!chart) {
      throw new Error(`Chart with ID ${chartId} is not available.`);
    }

    const rlsRestriction = selectedOrder
      ? { column: 'order_id', value: selectedOrder.value }
      : {};

    const [selectorsResponse, hierarchiesResponse] = await Promise.all([
      SupersetClient.post({
        endpoint: '/api/v1/chart/check_selectors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectors: selectorsToFetch,
          rls_restriction: rlsRestriction,
        }),
      }),
      SupersetClient.post({
        endpoint: '/api/v1/chart/product_hierarchies',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rls_restriction: rlsRestriction }),
      }),
    ]);

    return {
      selectors: selectorsResponse.json.selectors,
      hierarchies: hierarchiesResponse.json.result,
    };
  };

  const updateSelectorsFromResponse = async (
    selectorsData: any[],
    storageSelectors: StorageSelectorData | undefined,
    sets: SelectionSetsState,
  ) => {
    const allowWarningMessages = defaultDashboardTab === 'selectors';
    const asyncTasks: Promise<void>[] = [];

    selectorsData.forEach((el: any) => {
      if (el.type_selector === selectorType.period) {
        handlePeriodSelector(
          el,
          storageSelectors?.period,
          sets.period?.selectedValue?.selectors_value,
          dispatch,
          allowWarningMessages,
        );
      }
      if (el.type_selector === selectorType.comparisonPeriod) {
        handleComparisonPeriodSelector(
          selectorsData,
          el,
          selectors.period,
          storageSelectors?.period?.selectedValue?.value,
          storageSelectors?.comparisonPeriod,
          sets.period?.selectedValue?.selectors_value,
          dispatch,
          allowWarningMessages,
        );
      }
      if (el.type_selector === selectorType.market) {
        handleMarketSelector(
          el,
          storageSelectors?.market,
          sets.market?.selectedValue?.selectors_value,
          dispatch,
          allowWarningMessages,
          selectors.market.dashboardQuantity,
          selectors.market.constructorQuantity,
        );
      }
      if (el.type_selector === selectorType.marketAll) {
        handleMarketAllSelector(
          el,
          storageSelectors?.marketAll,
          sets.marketAll?.selectedValue?.selectors_value,
          dispatch,
          allowWarningMessages,
        );
      }
      if (el.type_selector === selectorType.product) {
        const {
          chosenHierarchy,
          dashboardQuantity,
          constructorQuantity,
          onlyAdvancedMode,
        } = selectors.product;
        asyncTasks.push(
          handleProductSelector(
            el,
            storageSelectors?.product,
            sets.product?.selectedValue?.selectors_value,
            dispatch,
            allowWarningMessages,
            dashboardQuantity,
            constructorQuantity,
            chosenHierarchy,
            onlyAdvancedMode,
          ),
        );
      }
      if (el.type_selector === selectorType.productAll) {
        const { dashboardQuantity } = selectors.product;
        const { chosenHierarchy, onlyAdvancedMode } = selectors.productAll;
        asyncTasks.push(
          handleProductAllSelector(
            el,
            storageSelectors?.productAll,
            sets.productAll?.selectedValue?.selectors_value,
            dispatch,
            allowWarningMessages,
            dashboardQuantity,
            chosenHierarchy,
            onlyAdvancedMode,
          ),
        );
      }
    });

    if (asyncTasks.length > 0) {
      await Promise.all(asyncTasks);
    }
  };

  const updateAvailableHierarchiesFromResponse = (
    hierarchies: ProductHierarchiesApiType,
  ) => {
    dispatch(
      updateSelectorByKey({
        key: 'product',
        updates: { availableHierarchies: hierarchies },
      }),
    );
    dispatch(
      updateSelectorByKey({
        key: 'productAll',
        updates: { availableHierarchies: hierarchies },
      }),
    );
  };

  const updateLastNOptionsFromStorage = (
    customizeOptions: LastNOptionsType | undefined,
  ) => {
    if (customizeOptions) {
      dispatch(applyConfig({ config: customizeOptions }));
    }
  };

  const updateProductGroupOptionsFromStorage = (
    productGroupOptions: ProductGroupOption | undefined,
  ) => {
    if (productGroupOptions) {
      dispatch(
        setProductGroupOptions({ ...productGroupOptions, hasChanges: false }),
      );
    }
  };

  const updateFactFiltersFromStorage = (
    factFilters: NonNullable<
      StorageSelectorData['customizeOptions']
    >['factFilters'],
  ) => {
    if (factFilters) {
      const filters = factFilters.filters ?? [];
      dispatch(
        restoreFactFilters({
          filters,
          // Only applied `filters` are persisted; rebuild `tempFilters` as their
          // mirror so `filters`/`tempFilters`/`filteredProdTags` stay consistent.
          filtersDisabled: factFilters.filtersDisabled,
          filteredProdTags: factFilters.filteredProdTags ?? [],
        }),
      );
      notifyIfFactFiltersNotApplied(
        factFilters,
        factFiltersEnabled,
        theme.colors.error.dark1,
      );
    } else {
      // No saved fact filters — reset to defaults
      dispatch(
        restoreFactFilters({
          filters: [],
          filtersDisabled: undefined,
          filteredProdTags: [],
        }),
      );
    }
  };

  const updateChartSwapsFromStorage = (
    localChartSwaps: StorageSelectorData['factsChartSwaps'],
    localGroupSwaps: StorageSelectorData['factsGroupSwaps'],
    // Пересчитанные под текущий ордер свапы: в стейте их ещё нет, а
    // восстанавливать сохранённый выбор нужно уже поверх них
    availableSwaps?: {
      chartSwaps: ChartSwap[];
      groupSwaps?: GroupSwap[];
    },
  ) => {
    // Недоступные на текущем ордере факты отсекаются точечно, внутри
    // `getChartSwapsUpdateData` / `getGroupSwapsUpdateData`: недостающий базовый
    // факт у одного значения не должен отменять восстановление целиком
    const updatedChartSwaps = getChartSwapsUpdateData(
      localChartSwaps,
      availableSwaps?.chartSwaps ?? chartSwaps,
    );
    const updatedGroupSwaps = getGroupSwapsUpdateData(
      localGroupSwaps,
      availableSwaps?.groupSwaps ?? groupSwaps,
    );
    dispatch(updateAllGroupSwaps({ groupSwaps: updatedGroupSwaps }));
    dispatch(updateAllChartSwaps({ swaps: updatedChartSwaps }));
  };

  const flashUnavailableSelectionsWarning = () => {
    if (defaultDashboardTab !== 'selectors') return;
    const activeSelectors = Object.entries(selectors)
      .map(([key, val]) => val.isActive && key)
      .filter(Boolean);
    const unavailableSelections = Object.entries(selectionSets)
      .map(([key, val]) => val.selectedValue && key)
      .filter(el => Boolean(el) && !activeSelectors.includes(el as string));
    unavailableSelections.forEach(selector => {
      message.warning(
        `${t('Saved selection not applied to selector')} ${t(
          selectorName[selector as string],
        )}. ${t('This selector is not used on the current dashboard')}`,
        5,
      );
    });
  };

  const loadAndSetSelectors = async (
    selectorsToFetch: any[],
    orderChanged = false,
  ) => {
    try {
      const [res, storedSelectors] = await Promise.all([
        getSelectorsData(selectorsToFetch),
        getSelectorsFromStorage(
          userId,
          dashboardId,
          selectedOrder?.id ?? -1,
          selectedCompany?.id ?? -1,
        ),
      ]);
      // Restore fact filters BEFORE the selectors
      updateFactFiltersFromStorage(
        storedSelectors?.customizeOptions?.factFilters,
      );
      await updateSelectorsFromResponse(
        res.selectors,
        storedSelectors,
        selectionSets,
      );
      flashUnavailableSelectionsWarning();
      updateAvailableHierarchiesFromResponse(res.hierarchies);
      updateLastNOptionsFromStorage(storedSelectors?.customizeOptions?.lastN);
      updateProductGroupOptionsFromStorage(
        storedSelectors?.customizeOptions?.productGroupOptions,
      );
      // Доступность фактов считается для конкретного ордера, поэтому на смену
      // ордера её нужно пересчитать — и строго до восстановления из хранилища
      const availableSwaps =
        orderChanged && factsSelectorConfig
          ? await resolveFactSwapsForOrder(
              factsSelectorConfig,
              Object.values(charts),
              selectedOrder?.id,
            )
          : undefined;
      if (availableSwaps?.hasMissingFacts) {
        dispatch(setHasMissingBaseFacts(true));
      }
      updateChartSwapsFromStorage(
        storedSelectors?.factsChartSwaps,
        storedSelectors?.factsGroupSwaps,
        availableSwaps,
      );
      logDashboardOpen(!storedSelectors);
      chartsIds.forEach(id => dispatch(triggerQuery(true, id)));
    } catch (error) {
      selectorsError();
    }
  };

  useEffect(() => {
    const orderChanged =
      prevOrderIdRef.current !== undefined &&
      prevOrderIdRef.current !== selectedOrder?.id;
    prevOrderIdRef.current = selectedOrder?.id;

    const requiresSelectorsUpdate =
      charts?.[chartsIds[0]] &&
      selectorsInfoLoaded &&
      selectorsToGet?.length > 0;

    if (requiresSelectorsUpdate && isOrderLoaded) {
      loadAndSetSelectors(selectorsToGet, orderChanged);
    }
    if (!requiresSelectorsUpdate && requiresChartUpdate) {
      chartsIds.forEach(id => dispatch(triggerQuery(true, id)));
      dispatch(setRequiresChartUpdate(false));
    }
    if (selectorsInfoLoaded && initialSelectorsToGet?.length === 0) {
      logDashboardOpen(true);
      chartsIds.forEach(id => dispatch(triggerQuery(true, id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selectorsToGet,
    selectorsInfoLoaded,
    requiresChartUpdate,
    isOrderLoaded,
    selectedOrder?.id,
  ]);
}
