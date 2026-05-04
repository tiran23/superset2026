import { DataRecord } from '@superset-ui/core';

export function sortPivotData(
  data: DataRecord[],
  columnKey: string,
  metricKey: string,
  targetColumnValue: string,
  sortOrder: 'asc' | 'desc' = 'desc',
): DataRecord[] {
  return [...data].sort((a, b) => {
    // Проверяем, относится ли запись к целевой колонке
    const aIsTargetColumn = a[columnKey] === targetColumnValue;
    const bIsTargetColumn = b[columnKey] === targetColumnValue;

    // Если обе записи относятся к целевой колонке, сортируем по метрике
    if (aIsTargetColumn && bIsTargetColumn) {
      const aValue = a[metricKey] as number;
      const bValue = b[metricKey] as number;
      return sortOrder === 'desc' ? bValue - aValue : aValue - bValue;
    }

    // Если только одна запись относится к целевой колонке, она должна быть выше
    if (aIsTargetColumn && !bIsTargetColumn) return -1;
    if (!aIsTargetColumn && bIsTargetColumn) return 1;

    // Если ни одна запись не относится к целевой колонке, сохраняем исходный порядок
    return 0;
  });
}

export function sortPivotDataByColumnMetric(
  data: DataRecord[],
  columnKey: string,
  metricKey: string,
  targetColumnValue: string,
  sortOrder: 'asc' | 'desc' = 'desc',
): DataRecord[] {
  // Создаем копию исходных данных
  const result = [...data];

  // Находим индексы элементов, которые относятся к целевой колонке
  const targetIndices: number[] = [];
  const targetValues: { index: number; value: number }[] = [];

  result.forEach((item, index) => {
    if (item[columnKey] === targetColumnValue) {
      targetIndices.push(index);
      targetValues.push({
        index,
        value: item[metricKey] as number,
      });
    }
  });

  // Сортируем значения целевой колонки
  targetValues.sort((a, b) => {
    return sortOrder === 'desc' ? b.value - a.value : a.value - b.value;
  });

  // Создаем временный массив для хранения отсортированных элементов целевой колонки
  const sortedTargetItems: DataRecord[] = [];
  targetValues.forEach(({ index }) => {
    sortedTargetItems.push(result[index]);
  });

  // Заменяем элементы целевой колонки на отсортированные
  targetIndices.forEach((originalIndex, i) => {
    result[originalIndex] = sortedTargetItems[i];
  });

  return result;
}

// transforms '2025W06' to 'W 2025 06' and '2025M06' to 'M 2025 06'
const transformPeriod = (period: string) => {
  if (period.includes('W')) {
    return `W ${period.split('W')[0]} ${period.split('W')[1]}`;
  }
  if (period.includes('-')) {
    return `M ${period.split('-')[0]} ${period.split('-')[1]}`;
  }
  return period;
};

export const getPeriodSelector = (formData: any, selector: any) => {
  const { selectors } = formData;

  if (!selectors?.selectors?.period) return selector;

  const periodSelector = selectors?.selectors?.period;

  if (!periodSelector) return selector;

  const firstPeriod = periodSelector.availablePeriods[0];
  const lastPeriod =
    periodSelector.availablePeriods[periodSelector.availablePeriods.length - 1];

  const endPeriod = selector.selected_period.split(':')[1];

  if (selector.period_selector_type === 'Custom')
    return {
      ...selector,
      selected_period: `${transformPeriod(firstPeriod)}:${endPeriod}`,
    };

  return {
    ...selector,
    period_selector_type: 'Custom',
    selected_period: `${transformPeriod(firstPeriod)}:${transformPeriod(
      lastPeriod,
    )}`,
  };
};
