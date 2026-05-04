import { useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { updateInitialSelectedOptions } from 'src/dashboard/features/selectors/selectorsSlice';
import { triggerQuery } from 'src/components/Chart/chartAction';
import { applyChartSwaps } from 'src/dashboard/features/facts/factsSlice';
import { setGroupOptionsFlag } from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import { saveSelectors } from './utils';

const INITIAL_SELECTOR_KEYS = [
  'period',
  'comparisonPeriod',
  'market',
  'marketAll',
  'product',
  'productAll',
];

export function useSelectorApply() {
  const dispatch = useDispatch();
  const selectors = useSelector(
    (state: RootState) => state.selectors.selectors,
  );
  const charts = useSelector(state => state.charts);
  const chartsIds = Object.keys(charts);
  const { tempLastNOptions, productGroupOptions } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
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

  const handleSelectorApply = useCallback(() => {
    dispatch(setGroupOptionsFlag());
    dispatch(applyChartSwaps());

    INITIAL_SELECTOR_KEYS.forEach(key => {
      dispatch(
        updateInitialSelectedOptions({
          key,
          options: selectors[key].selectedOptions,
        }),
      );
    });

    chartsIds.forEach(id => dispatch(triggerQuery(true, id)));

    saveSelectors(
      selectors,
      tempChartSwaps,
      tempGroupSwaps,
      tempLastNOptions,
      productGroupOptions,
      user?.userId as number,
      dashboardId,
      selectedOrder?.id as number,
      selectedCompany?.id as number,
    );
  }, [
    selectors,
    tempChartSwaps,
    tempGroupSwaps,
    tempLastNOptions,
    productGroupOptions,
    user?.userId,
    dashboardId,
    selectedOrder?.id,
    selectedCompany?.id,
  ]);

  return { handleSelectorApply };
}
