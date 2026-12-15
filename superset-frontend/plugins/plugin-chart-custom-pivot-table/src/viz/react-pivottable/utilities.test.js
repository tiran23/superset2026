import { PivotData, localizeRowAttrSpans } from './utilities';

jest.mock('@superset-ui/core', () => ({
  formatFulldesc: value => {
    if (typeof value !== 'string') {
      return value;
    }
    return value.split('|<--|')[0];
  },
  t: value => value,
}));

const aggregatorsFactory = () => ({
  Count: () => () => ({
    push() {},
    value() {
      return 0;
    },
    format() {
      return '';
    },
  }),
});

const selectedSelectors = {
  selectedMarkets100: ['Total Market'],
  selectedMarkets: ['Discounters', 'Hard Discounters'],
  selectedProducts100: [],
  selectedProducts: ['FOOD', 'FRESH'],
};

const sortKeys = {
  market: 'Рынок',
  product: 'Продукт',
  period: 'Период',
};

const data = [
  {
    Рынок: 'Hard Discounters|<--|2',
    Продукт: 'FRESH',
    Период: 'W2',
    value: 1,
  },
  {
    Рынок: 'Discounters|<--|1',
    Продукт: 'FRESH',
    Период: 'W1',
    value: 2,
  },
  {
    Рынок: 'Total Market',
    Продукт: 'FOOD',
    Период: 'W2',
    value: 3,
  },
  {
    Рынок: 'Hard Discounters|<--|2',
    Продукт: 'FOOD',
    Период: 'W1',
    value: 4,
  },
  {
    Рынок: 'Discounters|<--|1',
    Продукт: 'FOOD',
    Период: 'W2',
    value: 5,
  },
  {
    Рынок: 'Total Market',
    Продукт: 'FRESH',
    Период: 'W1',
    value: 6,
  },
  {
    Рынок: 'Discounters|<--|1',
    Продукт: 'FOOD',
    Период: 'W1',
    value: 7,
  },
  {
    Рынок: 'Hard Discounters|<--|2',
    Продукт: 'FRESH',
    Период: 'W1',
    value: 8,
  },
];

const buildPivot = (rows, cols = []) =>
  new PivotData(
    {
      data,
      rows,
      cols,
      vals: ['value'],
      aggregatorName: 'Count',
      aggregatorsFactory,
      selectedSelectors,
      sortKeys,
    },
    { rowEnabled: false, colEnabled: false },
  );

// Периоды идут в порядке первого появления в данных: W2, затем W1.
const expectedOrder = [
  ['Total Market', 'FOOD', 'W2'],
  ['Total Market', 'FRESH', 'W1'],
  ['Discounters|<--|1', 'FOOD', 'W2'],
  ['Discounters|<--|1', 'FOOD', 'W1'],
  ['Discounters|<--|1', 'FRESH', 'W1'],
  ['Hard Discounters|<--|2', 'FOOD', 'W1'],
  ['Hard Discounters|<--|2', 'FRESH', 'W2'],
  ['Hard Discounters|<--|2', 'FRESH', 'W1'],
];

const project = (attrs, order) => {
  const indexes = {
    Рынок: 0,
    Продукт: 1,
    Период: 2,
  };
  return order.map(row => attrs.map(attr => row[indexes[attr]]));
};

test('row order stays market, product, period for any row layout', () => {
  const layouts = [
    ['Рынок', 'Продукт', 'Период'],
    ['Продукт', 'Рынок', 'Период'],
    ['Период', 'Продукт', 'Рынок'],
    ['Продукт', 'Период', 'Рынок'],
  ];

  layouts.forEach(rows => {
    const pivot = buildPivot(rows);
    expect(pivot.getRowKeys()).toEqual(project(rows, expectedOrder));
  });
});

test('column order stays market, product, period for any column layout', () => {
  const cols = ['Период', 'Рынок', 'Продукт'];
  const pivot = buildPivot(['value'], cols);
  expect(pivot.getColKeys()).toEqual(project(cols, expectedOrder));
});

test('period order inside one market and product follows the incoming rows', () => {
  const periodData = [
    {
      Рынок: 'Total Market',
      Продукт: 'FOOD',
      Период: 'W2',
      value: 1,
    },
    {
      Рынок: 'Discounters',
      Продукт: 'FOOD',
      Период: 'W1',
      value: 2,
    },
    {
      Рынок: 'Discounters',
      Продукт: 'FOOD',
      Период: 'W2',
      value: 3,
    },
  ];
  const pivot = new PivotData(
    {
      data: periodData,
      rows: ['Период', 'Продукт', 'Рынок'],
      cols: [],
      vals: ['value'],
      aggregatorName: 'Count',
      aggregatorsFactory,
      selectedSelectors,
      sortKeys,
    },
    { rowEnabled: false, colEnabled: false },
  );

  expect(pivot.getRowKeys()).toEqual([
    ['W2', 'FOOD', 'Total Market'],
    ['W1', 'FOOD', 'Discounters'],
    ['W2', 'FOOD', 'Discounters'],
  ]);
});

test('metric sort keeps the incoming row order', () => {
  const rows = ['Рынок', 'Продукт'];
  const pivot = new PivotData(
    {
      data,
      rows,
      cols: [],
      vals: ['value'],
      aggregatorName: 'Count',
      aggregatorsFactory,
      selectedSelectors,
      sortKeys,
      selectedSort: { metricName: 'value' },
    },
    { rowEnabled: false, colEnabled: false },
  );

  const firstSeen = [];
  data.forEach(row => {
    const key = [row['Рынок'], row['Продукт']];
    if (!firstSeen.some(item => item.join() === key.join())) {
      firstSeen.push(key);
    }
  });

  expect(pivot.getRowKeys()).toEqual(firstSeen);
});

test('row group label is repeated when a span starts on a previous page', () => {
  // One market spanning four products. Page size 2.
  const spans = [
    [4, 1],
    [-1, 1],
    [-1, 1],
    [-1, 1],
  ];
  const page = (indexes, markPageEnd = true) =>
    localizeRowAttrSpans(
      spans,
      indexes.map(actualIdx => ({ actualIdx })),
      markPageEnd,
    );

  const firstPage = page([0, 1]);
  expect(firstPage.spans[0]).toEqual([2, 1]);
  expect(firstPage.spans[1]).toEqual([-1, 1]);
  expect(firstPage.pageEndKeys.has('0:0')).toBe(true);

  const secondPage = page([2, 3]);
  expect(secondPage.spans[2]).toEqual([2, 1]);
  expect(secondPage.spans[3]).toEqual([-1, 1]);
  expect(secondPage.pageEndKeys.has('2:0')).toBe(true);
  // Full-list spans stay intact for rows that are not on this page.
  expect(secondPage.spans[0]).toEqual([4, 1]);
});

test('row group span stops at the next group on the same page', () => {
  const spans = [
    [2, 1],
    [-1, 1],
    [2, 1],
    [-1, 1],
  ];
  const { spans: localized, pageEndKeys } = localizeRowAttrSpans(
    spans,
    [0, 1, 2, 3].map(actualIdx => ({ actualIdx })),
    true,
  );
  expect(localized.map(row => row[0])).toEqual([2, -1, 2, -1]);
  expect(pageEndKeys.has('0:0')).toBe(false);
  expect(pageEndKeys.has('2:0')).toBe(true);
});

test('pinned row keeps the group label across the page it still covers', () => {
  const spans = [
    [4, 1],
    [-1, 1],
    [-1, 1],
    [-1, 1],
  ];
  // Pinned first row, then page 2 of the same group.
  const { spans: localized } = localizeRowAttrSpans(
    spans,
    [0, 2, 3].map(actualIdx => ({ actualIdx })),
    true,
  );
  expect(localized[0]).toEqual([3, 1]);
  expect(localized[2]).toEqual([-1, 1]);
  expect(localized[3]).toEqual([-1, 1]);
});

test('pinned row does not cover a different group on the page', () => {
  const spans = [
    [2, 1],
    [-1, 1],
    [2, 1],
    [-1, 1],
  ];
  const { spans: localized, pageEndKeys } = localizeRowAttrSpans(
    spans,
    [0, 2, 3].map(actualIdx => ({ actualIdx })),
    false,
  );
  expect(localized[0]).toEqual([1, 1]);
  expect(localized[2]).toEqual([2, 1]);
  expect(localized[3]).toEqual([-1, 1]);
  expect(pageEndKeys.size).toBe(0);
});
