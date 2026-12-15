import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  updateInitialSelectedOptions,
  updateSelectedOptions,
  updateSelectorByKey,
} from 'src/dashboard/features/selectors/selectorsSlice';
import {
  getByodSelectorSelectionUpdates,
  canBuildYourOwnDashboard,
} from 'src/dashboard/features/byod';
import { SelectorOption } from 'src/dashboard/features/selectors/types';
import { triggerQuery } from 'src/components/Chart/chartAction';
import { applyChartSwaps } from 'src/dashboard/features/facts/factsSlice';
import {
  setGroupOptionsFlag,
  FactFilter,
} from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import { useBusinessEventLogger } from 'src/dashboard/util/businessLogging';
import { saveSelectors } from './utils';

type FactFiltersToSave = {
  filters: FactFilter[];
  filtersDisabled?: boolean;
  filteredProdTags: string[];
};

const INITIAL_SELECTOR_KEYS = [
  'period',
  'comparisonPeriod',
  'market',
  'marketAll',
  'product',
  'productAll',
];

// The only selectors that can hold custom products.
const PRODUCT_SELECTOR_KEYS = ['product', 'productAll'] as const;

export function useSelectorApply() {
  const dispatch = useDispatch();
  const logBusinessEvent = useBusinessEventLogger();
  const selectors = useSelector(
    (state: RootState) => state.selectors.selectors,
  );
  const charts = useSelector(state => state.charts);
  const chartsIds = Object.keys(charts);
  const {
    tempLastNOptions,
    productGroupOptions,
    factFilters,
    tempByodLayout,
    tempOthersEnabled,
  } = useSelector((state: RootState) => state.customizeOptions);
  const { tempChartSwaps, tempGroupSwaps } = useSelector(
    (state: RootState) => state.facts,
  );
  const user = useSelector((state: RootState) => state.user);
  const dashboardId = useSelector<any, number>(
    ({ dashboardInfo }) => dashboardInfo?.id,
  );
  const {
    orders: { selectedValue: selectedOrder },
    companies: { selectedValue: selectedCompany },
  } = useSelector((state: RootState) => state.orders);

  const handleSelectorApply = useCallback(
    (factFiltersOverride?: FactFiltersToSave) => {
      logBusinessEvent('apply');

      dispatch(setGroupOptionsFlag());
      dispatch(applyChartSwaps());

      const nextSelectors = { ...selectors };
      if (canBuildYourOwnDashboard(user?.roles)) {
        getByodSelectorSelectionUpdates(tempByodLayout, selectors).forEach(
          ({ key, options }) => {
            const clampedOptions = options as SelectorOption | SelectorOption[];
            dispatch(
              updateSelectedOptions({
                key,
                options: clampedOptions,
              }),
            );
            nextSelectors[key] = {
              ...nextSelectors[key],
              selectedOptions: clampedOptions,
            };
          },
        );
      }

      INITIAL_SELECTOR_KEYS.forEach(key => {
        dispatch(
          updateInitialSelectedOptions({
            key,
            options: nextSelectors[key].selectedOptions,
          }),
        );
      });

      // The edited custom products are now part of the applied selection.
      PRODUCT_SELECTOR_KEYS.forEach(key => {
        dispatch(
          updateSelectorByKey({ key, updates: { customProductsDirty: false } }),
        );
      });

      chartsIds.forEach(id => dispatch(triggerQuery(true, id)));

      const factFiltersToSave: FactFiltersToSave = factFiltersOverride ?? {
        filters: factFilters.filters,
        filtersDisabled: factFilters.filtersDisabled,
        filteredProdTags: factFilters.filteredProdTags,
      };

      return saveSelectors(
        nextSelectors,
        tempChartSwaps,
        tempGroupSwaps,
        tempLastNOptions,
        productGroupOptions,
        factFiltersToSave,
        user?.userId as number,
        dashboardId,
        selectedOrder?.id as number,
        selectedCompany?.id as number,
        canBuildYourOwnDashboard(user?.roles) ? tempByodLayout : undefined,
        tempOthersEnabled,
      );
    },
    [
      selectors,
      tempByodLayout,
      tempChartSwaps,
      tempGroupSwaps,
      tempLastNOptions,
      productGroupOptions,
      factFilters,
      tempOthersEnabled,
      user?.userId,
      user?.roles,
      dashboardId,
      selectedOrder?.id,
      selectedCompany?.id,
      logBusinessEvent,
    ],
  );

  return { handleSelectorApply };
}
