import {
  createTotalsMatcher,
  PIN_TOTALS_VIZ_TYPES,
  pinTotalsFirst,
  unwrapSortByFactColumn,
} from '@superset-ui/core';
import { CoordinateKeys } from './types';
import { formPeriods } from './simpleHelpers';

const NO_SELECTOR_VALUE = 'No selector';

const appendUnique = (target: any[], value: unknown) => {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    value === NO_SELECTOR_VALUE ||
    target.includes(value)
  ) {
    return;
  }
  target.push(value);
};

const createOrderMap = (values: any[]) =>
  values.reduce((acc: Map<any, number>, value, index) => {
    if (!acc.has(value)) {
      acc.set(value, index);
    }
    return acc;
  }, new Map<any, number>());

const getOrderIndex = (orderMap: Map<any, number>, value: any) => {
  if (orderMap.has(value)) {
    return orderMap.get(value) as number;
  }
  return Number.MAX_SAFE_INTEGER;
};

export const sortData = (
  data: any,
  formData: any,
  coordinateKeys: CoordinateKeys,
  query: any = { selected_period: {} },
  colLabel: any = {
    market: 'mkt_name',
    product: 'fulldesc',
    period: 'per_name',
  },
  mappedPeriodValues?: any[] | undefined,
) => {
  const sortByFact =
    (formData.use_sort_by_fact &&
      unwrapSortByFactColumn(formData.sort_by_fact)) ||
    false;
  const sortByFactDesc = formData.sort_by_fact_desc || false;
  if (sortByFact) {
    const mappedFact =
      (formData.customizeOptions?.externalCodes || []).find(
        (el: any) => el.ext_code === sortByFact,
      )?.sdesc_ru || sortByFact;

    const factExistsInData = data?.[0] ? mappedFact in data[0] : false;
    // Если колонки с фактом нет — это pivoted-данные. Возвращаем как есть
    if (!factExistsInData) {
      return data;
    }

    const hasGroupBy = Boolean(formData.groupby);

    const xAxisKey =
      formData.x_axis && typeof formData.x_axis === 'object'
        ? formData.x_axis.label
        : formData.x_axis;

    // 100% рынок/продукт не участвуют в сортировке и идут первыми:
    // по категории оси X, а без оси — по рынку/продукту строки
    const totals = createTotalsMatcher({ formData });
    const totalsRankOf = totals
      ? (item: any) =>
          xAxisKey
            ? totals.rank(item?.[xAxisKey])
            : totals.rank([item?.[colLabel.market], item?.[colLabel.product]])
      : null;

    // Когда нет измерения
    if (!hasGroupBy) {
      return pinTotalsFirst(
        data.sort((a: any, b: any) =>
          sortByFactDesc
            ? b[mappedFact] - a[mappedFact]
            : a[mappedFact] - b[mappedFact],
        ),
        totalsRankOf,
      );
    }

    const xAxisAggMap = new Map<string, number>();
    data.forEach((item: any) => {
      const xAxisValue = item[xAxisKey];
      const factValue = Number(item[mappedFact]) || 0;
      xAxisAggMap.set(
        xAxisValue,
        (xAxisAggMap.get(xAxisValue) || 0) + factValue,
      );
    });

    return pinTotalsFirst(
      data.sort((a: any, b: any) => {
        const aAgg = xAxisAggMap.get(a[xAxisKey]) || 0;
        const bAgg = xAxisAggMap.get(b[xAxisKey]) || 0;
        return sortByFactDesc ? bAgg - aAgg : aAgg - bAgg;
      }),
      totalsRankOf,
    );
  }

  const groupByPeriod = formData.group_by_period || false;

  const {
    periodListValues: periodListValuesForSort,
    comparsionPeriodListValues: comparsionPeriodListValuesForSort,
    comparisonPeriodPrevListValues: comparisonPeriodPrevListValuesForSort,
  } = formPeriods(
    query,
    groupByPeriod,
    true,
    Object.keys(data[0] || {}).includes(coordinateKeys.periodIdentifier),
  );
  const periodListValues = mappedPeriodValues || [
    ...comparisonPeriodPrevListValuesForSort,
    ...comparsionPeriodListValuesForSort,
    ...periodListValuesForSort,
  ];

  if (!Array.isArray(data) || !formData?.selectors) {
    return data;
  }

  const { selectors: selectorsData = {} } = formData;
  const { selectors = {} } = selectorsData;

  const useTotalProductTotalMarket =
    formData.use_total_product_total_market || false;
  const useTotalMarket = formData.use_total_market || false;
  const useTotalProduct = formData.use_total_product || false;
  const add100Market = useTotalMarket || useTotalProductTotalMarket;
  const add100Product = useTotalProduct || useTotalProductTotalMarket;

  const selectedMarketsLabels = Array.isArray(selectors.market.selectedOptions)
    ? selectors.market.selectedOptions.map((el: any) => el.label)
    : [selectors.market.selectedOptions.label];
  const selectedMarketsLabels100 = Array.isArray(
    selectors.marketAll.selectedOptions,
  )
    ? selectors.marketAll.selectedOptions.map((el: any) => el.label)
    : [selectors.marketAll.selectedOptions.label];

  const selectedProductsLabels = Array.isArray(
    selectors.product.selectedOptions,
  )
    ? selectors.product.selectedOptions.map((el: any) =>
        el.productMode === 'basic'
          ? el.label || el.fullTitle
          : el.fullTitle || el.label,
      )
    : [
        selectors.product.selectedOptions?.productMode === 'basic'
          ? selectors.product.selectedOptions.label ||
            selectors.product.selectedOptions.fullTitle
          : selectors.product.selectedOptions.fullTitle ||
            selectors.product.selectedOptions.label,
      ];

  const selectedProductsLabels100 = Array.isArray(
    selectors.productAll.selectedOptions,
  )
    ? selectors.productAll.selectedOptions.map((el: any) =>
        el.productMode === 'basic'
          ? el.label || el.fullTitle
          : el.fullTitle || el.label,
      )
    : [
        selectors.productAll.selectedOptions?.productMode === 'basic'
          ? selectors.productAll.selectedOptions.label ||
            selectors.productAll.selectedOptions.fullTitle
          : selectors.productAll.selectedOptions.fullTitle ||
            selectors.productAll.selectedOptions.label,
      ];

  const groupsEnabled = formData.selectors.groupsEnabled || false;
  const selectedSelectorsForSorting: {
    selectedMarkets: string[];
    selectedProducts: string[];
  } = {
    selectedMarkets: [
      ...(add100Market ? selectedMarketsLabels100 : []),
      ...(add100Market
        ? selectedMarketsLabels.filter(
            (label: string) => !selectedMarketsLabels100.includes(label),
          )
        : selectedMarketsLabels),
    ],
    // в режиме сегментов порядок продуктов задают сегменты, но 100% продукт
    // (если строки с ним есть) у графиков с закреплением всё равно идёт первым
    selectedProducts: groupsEnabled
      ? [
          ...(add100Product && PIN_TOTALS_VIZ_TYPES.has(formData.viz_type)
            ? selectedProductsLabels100
            : []),
          ...formData.customizeOptions.productGroupOptions.groups.map(
            (g: any) => g.name,
          ),
        ]
      : [
          ...(add100Product ? selectedProductsLabels100 : []),
          ...(add100Product
            ? selectedProductsLabels.filter(
                (label: string) => !selectedProductsLabels100.includes(label),
              )
            : selectedProductsLabels),
        ],
  };

  const MARKET_KEY = colLabel.market;
  const PRODUCT_KEY = colLabel.product;
  const PERIOD_KEY = colLabel.period;

  const hasMarketKey = data.some(item => item && MARKET_KEY in item);
  const hasProductKey = data.some(item => item && PRODUCT_KEY in item);
  const hasPeriodKey = data.some(item => item && PERIOD_KEY in item);

  if (!hasMarketKey && !hasProductKey && !hasPeriodKey) {
    return data;
  }

  const marketOrder: any[] = [];
  const productOrder: any[] = [];
  const periodOrder: any[] = periodListValues;

  if (hasMarketKey) {
    selectedSelectorsForSorting.selectedMarkets.forEach((value: string) =>
      appendUnique(marketOrder, value),
    );
    data.forEach(item => appendUnique(marketOrder, item[MARKET_KEY]));
  }

  if (hasProductKey) {
    selectedSelectorsForSorting.selectedProducts.forEach((value: string) =>
      appendUnique(productOrder, value),
    );
    data.forEach(item => appendUnique(productOrder, item[PRODUCT_KEY]));
  }

  if (hasPeriodKey) {
    data.forEach(item => appendUnique(periodOrder, item[PERIOD_KEY]));
  }

  const marketOrderMap = createOrderMap(marketOrder);
  const productOrderMap = createOrderMap(productOrder);

  const dataWithIndex = data.map((item, index) => ({ item, index }));

  const prepareValue = (value: unknown) => {
    if (value === null || value === undefined) {
      return value;
    }

    return String(value).split('|<--|')[0];
  };
  // убираем |<--|period (тип периода) из порядка периодов, иначе ключи не совпадают с данными
  const periodOrderMap = createOrderMap(periodOrder.map(prepareValue));

  dataWithIndex.sort((a, b) => {
    if (hasMarketKey) {
      const marketIndexDiff =
        getOrderIndex(marketOrderMap, prepareValue(a.item?.[MARKET_KEY])) -
        getOrderIndex(marketOrderMap, prepareValue(b.item?.[MARKET_KEY]));
      if (marketIndexDiff !== 0) {
        return marketIndexDiff;
      }
    }

    if (hasProductKey) {
      const productIndexDiff =
        getOrderIndex(productOrderMap, prepareValue(a.item?.[PRODUCT_KEY])) -
        getOrderIndex(productOrderMap, prepareValue(b.item?.[PRODUCT_KEY]));
      if (productIndexDiff !== 0) {
        return productIndexDiff;
      }
    }

    if (hasPeriodKey) {
      const periodIndexDiff =
        getOrderIndex(periodOrderMap, prepareValue(a.item?.[PERIOD_KEY])) -
        getOrderIndex(periodOrderMap, prepareValue(b.item?.[PERIOD_KEY]));
      if (periodIndexDiff !== 0) {
        return periodIndexDiff;
      }
    }

    return a.index - b.index;
  });

  return dataWithIndex.map(({ item }) => item);
};
