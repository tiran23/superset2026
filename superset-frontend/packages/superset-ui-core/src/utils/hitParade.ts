import { formatFulldesc } from './formatters';

export type HitParadeOptions = {
  showNewItems?: boolean;
  showHiddenItems?: boolean;
  firstColumn?: string;
  firstRow?: string;
  firstMetric?: string;
  secondMetric?: string;
  useTwoMetrics?: boolean;
  market100?: unknown;
};

const FIRST_METRIC_DIGITS = 4;

// значение колонки 100% рынка (или продукта) в строках сводной
export const findMarket100 = (
  rows: any[],
  firstColumn: string | undefined,
  toFind: string | undefined,
) =>
  rows.find(el => formatFulldesc(el[firstColumn as string]) === toFind)?.[
    firstColumn as string
  ];

// хит-парад 5.4: «новинки 100% рынка» и «отсутствующие в рынке»
export const filterHitParadeRows = (
  rows: any[],
  noPeriodRows: any[],
  {
    showNewItems,
    showHiddenItems,
    firstColumn,
    firstRow,
    firstMetric,
    secondMetric,
    useTwoMetrics,
    market100,
  }: HitParadeOptions,
) => {
  const column = firstColumn as string;
  const row = firstRow as string;
  const metric = firstMetric as string;
  const hiddenMetric = (useTwoMetrics ? secondMetric : firstMetric) as string;
  let data: any[] = [];

  if (!showHiddenItems && !showNewItems) {
    data = rows;
  }
  if (showNewItems) {
    // TODO add logic
    // noPeriodData
    const nullDataItems = rows.flatMap((item, index) => {
      const noPeriodDataItem =
        noPeriodRows?.find(
          el => el[column] === item[column] && el[row] === item[row],
        ) || noPeriodRows[index];

      if (
        item?.[column] === market100 &&
        noPeriodDataItem?.[column] === market100 &&
        (+noPeriodDataItem?.[metric] || 0) > 0 &&
        noPeriodDataItem[metric]?.toFixed(FIRST_METRIC_DIGITS) ===
          item[metric]?.toFixed(FIRST_METRIC_DIGITS)
      ) {
        return item[row];
      }
      return [];
    });

    data = [...rows.filter(item => nullDataItems.includes(item[row]))];
  }

  if (showHiddenItems && firstColumn && market100 && firstMetric) {
    const nullDataItems = rows.flatMap(item =>
      item[column] !== market100 && (item[hiddenMetric] || 0) === 0
        ? item[row]
        : [],
    );

    const resultData = rows.filter(
      item =>
        nullDataItems.includes(item[row]) &&
        (item[column] === market100
          ? item[metric] !== 0
          : (item[hiddenMetric] || 0) === 0),
    );

    if (showNewItems) {
      data = data.filter(item =>
        Boolean(
          resultData.find(
            el => el[column] === item[column] && el[row] === item[row],
          ),
        ),
      );
    } else {
      data = [...resultData];
    }
  }

  return data;
};
