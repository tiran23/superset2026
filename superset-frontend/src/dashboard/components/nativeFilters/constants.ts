export const selectorType = {
  product: 'Product',
  productAll: '100_Product',
  market: 'Market',
  marketAll: '100_Market',
  period: 'Period',
  comparisonPeriod: 'Comparison_period',
  facts: 'Facts',
};

export const selectorLabel = {
  product: 'Продукт',
  productAll: '100% Продукт',
  market: 'Рынок',
  marketAll: '100% Рынок',
  period: 'Период',
  comparisonPeriod: 'Период сравнения',
  facts: 'Факты',
};

export const selectorName = {
  product: 'Product',
  productAll: '100% Product',
  market: 'Market',
  marketAll: '100% Market',
  period: 'Period',
  comparisonPeriod: 'Comparison Period',
  facts: 'Fact',
} as const;

export const selectorNamePlural = {
  products: 'Products',
  productsAll: '100% Products',
  markets: 'Markets',
  marketsAll: '100% Markets',
  periods: 'Periods',
  comparisonPeriods: 'Comparison Periods',
  facts: 'Facts',
} as const;

export const selectorSingleToPluralMap = {
  product: 'products',
  productAll: 'productsAll',
  market: 'markets',
  marketAll: 'marketsAll',
  period: 'periods',
  comparisonPeriod: 'comparisonPeriods',
  fact: 'facts',
} as const;

export const selectorModalType = {
  product: 'product',
  productAll: 'productAll',
  market: 'market',
  marketAll: 'marketAll',
  period: 'period',
  comparisonPeriod: 'comparisonPeriod',
  facts: 'facts',
} as const;

export const setSelectionMode = {
  all: 'all',
  market: 'market',
  marketAll: 'marketAll',
  product: 'product',
  productAll: 'productAll',
  period: 'period',
} as const;

export const selectionTypeMap = {
  market: 'MARKET',
  marketAll: 'MARKET_100',
  product: 'PRODUCT',
  productAll: 'PRODUCT_100',
  period: 'PERIOD',
} as const;

export const periodGranularity = {
  week: 'W',
  month: 'R',
};

export const periodValueType = {
  custom: 'Custom',
  predefined: 'Predefined',
};
