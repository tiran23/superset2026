/**
 * Извлекает значения селекторов из Redux state для формирования formData.
 * Повторяет логику ChartHolder.tsx, но без привязки к React-рендеру.
 */

function extractOptionValues(selector: any): string[] {
  if (!selector?.isActive) return ['No selector'];
  const opts = selector.selectedOptions;
  if (Array.isArray(opts)) return opts.map((o: any) => o.value);
  return opts?.value ? [opts.value] : ['No selector'];
}

function mapContainedProducts(opt: any) {
  return opt?.containedProducts?.map((p: any) => ({
    PROD_NAME: p.name,
    PROD_LEVEL: p.level,
    PROD_LEVEL_NAME: p.type,
    PROD_HIER_LEVEL: opt.hierarchyId,
  }));
}

function extractBasicProducts(selectedOptions: any): any[] {
  if (!selectedOptions) return ['No selector'];
  const mode = Array.isArray(selectedOptions)
    ? selectedOptions[0]?.productMode
    : selectedOptions?.productMode;
  if (mode !== 'basic') return ['No selector'];
  return Array.isArray(selectedOptions)
    ? selectedOptions.map(mapContainedProducts)
    : [mapContainedProducts(selectedOptions)];
}

function extractKeyLabels(
  selector: any,
  useTitle = false,
): Array<{ key: string; label: string }> {
  if (!selector?.isActive) return [];
  const opts = selector.selectedOptions;
  if (!opts) return [];
  const getLabel = (o: any) =>
    useTitle ? o.title || o.label : o.label;
  if (Array.isArray(opts)) {
    return opts.map((o: any) => ({ key: o.value, label: getLabel(o) }));
  }
  return [{ key: opts.value, label: getLabel(opts) }];
}

export interface SelectorValues {
  selectedPeriod: { value: string; type: string; label: string };
  selectedMarket: string[];
  selectedProducts: string[];
  selectedComparisonPeriod: { value: string; type: string; label: string };
  selected100Markets: string[];
  selected100Products: string[];
  selectedFact: 'No selector';
  basicSelectedProducts: any[];
  basicSelected100Products: any[];
  filteredSelectorsState: any;
  selectedSelectors: {
    products: { items: Array<{ key: string; label: string }> };
    products_100: { items: Array<{ key: string; label: string }> };
    markets: { items: Array<{ key: string; label: string }> };
    markets_100: { items: Array<{ key: string; label: string }> };
  };
}


/**
 * Извлекает значения селекторов из Redux state, как это делает ChartHolder.
 * Учитывает фиксированные периоды конкретного чарта.
 */
export default function extractSelectorValues(
  selectorsState: any,
  chartFormData: any,
): SelectorValues {
  const selectors = selectorsState.selectors || {};

  const periodSelector = selectors.period;
  const periodSelectorValue = periodSelector?.isActive
    ? periodSelector.selectedOptions?.value || 'last_month'
    : 'No selector';
  const periodType = periodSelector?.isValueCustom ? 'Custom' : 'Predefined';

  const useFixedPeriods = chartFormData.use_fixed_periods;
  const currentPeriodType = periodSelector?.periodType;

  let selectedPeriod: { value: string; type: string; label: string };
  if (useFixedPeriods && currentPeriodType) {
    const isWeekly = currentPeriodType === 'W';
    const fixedValue = isWeekly
      ? chartFormData.fixed_weekly_period || 'last_week'
      : chartFormData.fixed_monthly_period || 'last_month';
    selectedPeriod = { value: fixedValue, type: 'Predefined', label: '' };
  } else {
    selectedPeriod = {
      value: periodSelectorValue,
      type: periodType,
      label: periodSelector?.selectedOptions?.label || '',
    };
  }

  const compSelector = selectors.comparisonPeriod;
  const compValue = compSelector?.isActive
    ? compSelector.selectedOptions?.value || ''
    : 'No selector';
  const compType = compSelector?.isValueCustom ? 'Custom' : 'Predefined';

  let selectedComparisonPeriod: { value: string; type: string; label: string };
  if (useFixedPeriods) {
    const fixed = chartFormData.fixed_comparison_period || 'none';
    selectedComparisonPeriod =
      fixed === 'none'
        ? { value: 'No selector', type: 'Predefined', label: '' }
        : { value: fixed, type: 'Predefined', label: '' };
  } else {
    selectedComparisonPeriod = {
      value: compValue,
      type: compType,
      label: compSelector?.selectedOptions?.label || '',
    };
  }

  const selectedMarket = extractOptionValues(selectors.market);
  const selected100Markets = extractOptionValues(selectors.marketAll);

  const productOpts = selectors.product?.isActive
    ? selectors.product.selectedOptions
    : null;
  const product100Opts = selectors.productAll?.isActive
    ? selectors.productAll.selectedOptions
    : null;

  const toValues = (opts: any) =>
    Array.isArray(opts)
      ? opts.map((o: any) => o.value)
      : opts
        ? [opts.value]
        : ['No selector'];

  const selectedProducts = toValues(productOpts);
  const selected100Products = toValues(product100Opts);

  const basicSelectedProducts = extractBasicProducts(productOpts);
  const basicSelected100Products = extractBasicProducts(product100Opts);

  const filteredSelectors: Record<string, any> = {};
  Object.entries(selectors).forEach(([key, value]: [string, any]) => {
    filteredSelectors[key] = {
      ...value,
      options: [],
      dictOptions: [],
      initialSelectedOptions: [],
    };
  });

  const selectedSelectors = {
    products: { items: extractKeyLabels(selectors.product, true) },
    products_100: { items: extractKeyLabels(selectors.productAll, true) },
    markets: { items: extractKeyLabels(selectors.market) },
    markets_100: { items: extractKeyLabels(selectors.marketAll) },
  };

  return {
    selectedPeriod,
    selectedMarket,
    selectedProducts,
    selectedComparisonPeriod,
    selected100Markets,
    selected100Products,
    selectedFact: 'No selector',
    basicSelectedProducts,
    basicSelected100Products,
    filteredSelectorsState: { ...selectorsState, selectors: filteredSelectors },
    selectedSelectors,
  };
}
