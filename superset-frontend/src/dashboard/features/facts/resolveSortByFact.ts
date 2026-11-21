import { parseSortByFactValue } from '@superset-ui/core';
import { ChartSwap, FactColumn, FactGroup, SwapData } from './types';

const columnNamesFromValue = (value: FactColumn | FactGroup | undefined) => {
  if (!value) {
    return [];
  }

  if ('columnName' in value) {
    return value.columnName ? [value.columnName] : [];
  }

  return (value.swapCols || []).map(col => col.columnName).filter(Boolean);
};

/**
 * Факты, которыми плейсхолдер заменён прямо сейчас, в порядке выбора.
 * Группа фактов разворачивается в свои колонки в том же порядке.
 */
const columnNamesFromSwap = (swap: SwapData) => {
  const available = [swap.defaultValue, ...swap.swapValues];
  const selectedIds = swap.selectedSwapIds?.length
    ? swap.selectedSwapIds
    : [swap.defaultValue?.id].filter(Boolean);

  return selectedIds.flatMap(id =>
    columnNamesFromValue(available.find(value => value?.id === id)),
  );
};

/**
 * `sort_by_fact` — либо колонка датасета, либо плейсхолдер.
 * Плейсхолдер с `can multiple` указывает на первый или последний факт
 * текущей замены (выбранные факты или колонки выбранной группы).
 */
export const resolveSortByFactColumn = (
  sortByFact: unknown,
  chartSwaps: ChartSwap[] = [],
  sliceId?: number | string,
): string | undefined => {
  const parsed = parseSortByFactValue(sortByFact);
  if (!parsed) {
    return undefined;
  }
  if (parsed.kind === 'column') {
    return parsed.column;
  }

  const { formDataName, columnName, position } = parsed.placeholder;
  const swap = chartSwaps
    .find(chartSwap => String(chartSwap.sliceId) === String(sliceId))
    ?.swaps.find(
      item =>
        item.parentCol?.columnName === columnName &&
        (item.formDataName || '') === (formDataName || ''),
    );

  if (!swap) {
    return columnName;
  }

  const columns = columnNamesFromSwap(swap);
  if (!columns.length) {
    return columnName;
  }

  return position === 'last' ? columns[columns.length - 1] : columns[0];
};

export const resolveSortByFactOnFormData = (
  formData: any,
  chartSwaps: ChartSwap[] = [],
) => {
  if (!formData?.use_sort_by_fact || !formData.sort_by_fact) {
    return formData;
  }

  const column = resolveSortByFactColumn(
    formData.sort_by_fact,
    chartSwaps,
    formData.slice_id,
  );
  if (!column || column === formData.sort_by_fact) {
    return formData;
  }

  return { ...formData, sort_by_fact: column };
};
