/**
 * Извлекает значения селекторов из Redux state для формирования formData.
 * Повторяет логику ChartHolder.tsx, но без привязки к React-рендеру.
 */
import { applyHundredPercentSelectorFallback } from '@superset-ui/core';
import { getProductDataTag } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils/basicProductKey';
import { getClampedSelectorOptionsForByod } from 'src/dashboard/features/byod';

const CUSTOM_PRODUCT_PREFIX = 'custom-';
const getCustomProductId = (option: any) =>
  Number(String(option.value).slice(CUSTOM_PRODUCT_PREFIX.length));

const toProductOptionsArray = (opts: any) =>
  Array.isArray(opts) ? opts : opts ? [opts] : [];

const extractCustomProductIds = (opts: any): number[] =>
  toProductOptionsArray(opts)
    .filter((option: any) => option?.productMode === 'custom')
    .map(getCustomProductId)
    .filter((id): id is number => !Number.isNaN(id));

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
  const getLabel = (o: any) => (useTitle ? o.title || o.label : o.label);
  if (Array.isArray(opts)) {
    return opts.map((o: any) => ({
      key: getProductDataTag(o),
      label: getLabel(o),
    }));
  }
  // ключ как prod_tag в данных: по нему бэк сортирует строки выгрузки
  return [{ key: getProductDataTag(opts), label: getLabel(opts) }];
}

export interface SelectorValues {
  selectedPeriod: { value: string; type: string; label: string };
  selectedMarket: string[];
  selectedProducts: string[];
  customSelectedProducts: number[];
  selectedComparisonPeriod: { value: string; type: string; label: string };
  selected100Markets: string[];
  selected100Products: string[];
  customSelected100Products: number[];
  selectedFact: 'No selector';
  selectedMarketLabels: (string | undefined)[];
  selected100MarketLabels: (string | undefined)[];
  selectedProductLabels: (string | undefined)[];
  selected100ProductLabels: (string | undefined)[];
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
  customizeOptions: any = {},
): SelectorValues {
  const selectors = selectorsState.selectors || {};
  const byodLayout = customizeOptions.byodLayout;
  const marketSelectedOptions = getClampedSelectorOptionsForByod(
    byodLayout,
    'market',
    selectors.market?.selectedOptions,
    selectors.market?.dashboardQuantity ?? 1,
  );
  const marketAllSelectedOptions = getClampedSelectorOptionsForByod(
    byodLayout,
    'market',
    selectors.marketAll?.selectedOptions,
    selectors.marketAll?.dashboardQuantity ?? 1,
  );
  const productSelectedOptionsClamped = getClampedSelectorOptionsForByod(
    byodLayout,
    'product',
    selectors.product?.selectedOptions,
    selectors.product?.dashboardQuantity ?? 1,
  );
  const productAllSelectedOptionsClamped = getClampedSelectorOptionsForByod(
    byodLayout,
    'product',
    selectors.productAll?.selectedOptions,
    selectors.productAll?.dashboardQuantity ?? 1,
  );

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

  const selectedMarket = extractOptionValues({
    ...selectors.market,
    selectedOptions: marketSelectedOptions,
  });
  const selected100Markets = extractOptionValues({
    ...selectors.marketAll,
    selectedOptions: marketAllSelectedOptions,
  });

  // если включены кастомные фильтры фотавляем только те что проходят по условиям
  const isFiltersUsed =
    customizeOptions.factFilters.useFilters &&
    !customizeOptions.factFilters.filtersDisabled &&
    customizeOptions.factFilters.tempFilters.length > 0 &&
    customizeOptions.factFilters.filteredProdTags.length > 0;

  const productOpts = selectors.product?.isActive
    ? isFiltersUsed
      ? toProductOptionsArray(productSelectedOptionsClamped).filter(
          (option: any) =>
            customizeOptions.factFilters.filteredProdTags.includes(
              getProductDataTag(option),
            ),
        )
      : productSelectedOptionsClamped
    : null;
  const product100Opts = selectors.productAll?.isActive
    ? productAllSelectedOptionsClamped
    : null;

  const CUSTOM_PRODUCT_PREFIX = 'custom-';
  const getCustomProductId = (option: any) =>
    Number(String(option.value).slice(CUSTOM_PRODUCT_PREFIX.length));
  const toArray = (opts: any) =>
    Array.isArray(opts) ? opts : opts ? [opts] : [];

  const productOptsArray = toArray(productOpts);
  const product100OptsArray = toArray(product100Opts);

  const selectedProducts = productOpts
    ? productOptsArray
        .filter((o: any) => o?.productMode !== 'custom')
        .map((o: any) => o.value)
    : ['No selector'];
  const selected100Products = product100Opts
    ? product100OptsArray
        .filter((o: any) => o?.productMode !== 'custom')
        .map((o: any) => o.value)
    : ['No selector'];

  const basicSelectedProducts = extractBasicProducts(productOpts);
  const basicSelected100Products = extractBasicProducts(product100Opts);
  const customSelectedProducts = extractCustomProductIds(productOpts);
  const customSelected100Products = extractCustomProductIds(product100Opts);

  const {
    selectedMarket: requestSelectedMarket,
    selectedProducts: requestSelectedProducts,
    basicSelectedProducts: requestBasicSelectedProducts,
    customSelectedProducts: requestCustomSelectedProducts,
  } = applyHundredPercentSelectorFallback({
    selectedMarket,
    selectedProducts,
    selected100Markets,
    selected100Products,
    basicSelectedProducts,
    basicSelected100Products,
    customSelectedProducts,
    customSelected100Products,
  });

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
    products: {
      items: extractKeyLabels(
        { ...selectors.product, selectedOptions: productOpts },
        true,
      ),
    },
    products_100: {
      items: extractKeyLabels(
        { ...selectors.productAll, selectedOptions: product100Opts },
        true,
      ),
    },
    markets: {
      items: extractKeyLabels({
        ...selectors.market,
        selectedOptions: marketSelectedOptions,
      }),
    },
    markets_100: {
      items: extractKeyLabels({
        ...selectors.marketAll,
        selectedOptions: marketAllSelectedOptions,
      }),
    },
  };

  // подписи для заголовка графика — правила как в ChartHolder.tsx
  // (без гейта на isActive, продукты с учётом факт-фильтров и fullTitle)
  const productHeaderLabel = (option: any) =>
    option?.productMode === 'basic'
      ? option?.label || option?.fullTitle
      : option?.fullTitle || option?.label;

  const headerProductOptions = isFiltersUsed
    ? toArray(productSelectedOptionsClamped).filter((option: any) =>
        customizeOptions.factFilters.filteredProdTags.includes(
          getProductDataTag(option),
        ),
      )
    : toArray(productSelectedOptionsClamped);

  const selectedMarketLabels = toArray(marketSelectedOptions).map(
    (option: any) => option?.label,
  );
  const selected100MarketLabels = toArray(marketAllSelectedOptions).map(
    (option: any) => option?.label,
  );
  const selectedProductLabels = headerProductOptions.map(productHeaderLabel);
  const selected100ProductLabels = toArray(
    productAllSelectedOptionsClamped,
  ).map(productHeaderLabel);

  return {
    selectedPeriod,
    selectedMarket: requestSelectedMarket,
    selectedProducts: requestSelectedProducts,
    customSelectedProducts: requestCustomSelectedProducts,
    selectedComparisonPeriod,
    selected100Markets,
    selected100Products,
    customSelected100Products,
    selectedFact: 'No selector',
    selectedMarketLabels,
    selected100MarketLabels,
    selectedProductLabels,
    selected100ProductLabels,
    basicSelectedProducts: requestBasicSelectedProducts,
    basicSelected100Products,
    filteredSelectorsState: { ...selectorsState, selectors: filteredSelectors },
    selectedSelectors,
  };
}
