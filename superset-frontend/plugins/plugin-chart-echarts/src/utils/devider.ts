import { SeriesOption } from 'echarts';

const BUSINESS_DIVIDER_YEAR_RE = /\b(19|20)\d{2}\b/;

const getYear = (value: unknown): string | undefined => {
  const match = String(value ?? '').match(BUSINESS_DIVIDER_YEAR_RE);
  return match?.[0];
};

export const getDividerIndex = (
  orderedCategories?: unknown[],
): number | undefined => {
  if (!orderedCategories?.length) return undefined;

  let previousYear = getYear(orderedCategories[0]);

  for (let index = 1; index < orderedCategories.length; index += 1) {
    const currentYear = getYear(orderedCategories[index]);

    if (previousYear && currentYear && currentYear !== previousYear) {
      return index;
    }

    previousYear = currentYear || previousYear;
  }

  return undefined;
};

export const addDividerMarkLine = (
  series: SeriesOption[],
  orderedCategories?: unknown[],
  isHorizontal = false,
): SeriesOption[] => {
  const dividerIndex = getDividerIndex(orderedCategories);

  if (dividerIndex === undefined) return series;

  let dividerAdded = false;

  return series.map(entry => {
    if (
      dividerAdded ||
      entry.markLine ||
      entry.name === undefined ||
      entry.type === 'custom'
    ) {
      return entry;
    }

    dividerAdded = true;

    return {
      ...entry,
      markLine: {
        silent: true,
        symbol: 'none',
        label: { show: false },
        lineStyle: {
          type: 'dashed',
          color: '#999',
          width: 1,
        },
        data: [
          isHorizontal
            ? { yAxis: dividerIndex - 0.5 }
            : { xAxis: dividerIndex - 0.5 },
        ],
      },
    };
  });
};
