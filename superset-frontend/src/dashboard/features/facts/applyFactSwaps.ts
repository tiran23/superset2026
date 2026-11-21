import { resolveSortByFactOnFormData } from './resolveSortByFact';
import { FactColumn, FactGroup, FactsState, SwapData } from './types';

/**
 * Заменяет текст в строке:
 * - если есть `(` и `)` и `replaceAll=false`, то заменяет содержимое внутри скобок
 * - если `replaceAll=true`, заменяет всю строку целиком
 */
function replaceTextInParentheses(
  text: string | undefined,
  replacement: string | undefined,
  options?: { replaceAll?: boolean },
): string | undefined {
  if (!text) {
    return replacement;
  }

  const openIdx = text.indexOf('(');
  const closeIdx = text.indexOf(')');

  if (openIdx !== -1 && closeIdx !== -1 && openIdx < closeIdx) {
    if (options?.replaceAll) {
      return replacement;
    }

    return text.slice(0, openIdx + 1) + replacement + text.slice(closeIdx);
  }

  return replacement;
}

const prepareColumnObject = (
  givenObject: any,
  swappedColumn: FactColumn,
  formDataKey: string,
) => ({
  ...givenObject,
  // Если в label есть скобки, заменяем содержимое внутри них.
  label: replaceTextInParentheses(givenObject?.label, swappedColumn.columnName),
  optionName: `${formDataKey}_${swappedColumn.columnName}`,
  column: {
    ...givenObject.column,
    column_name: swappedColumn.columnName,
  },
});

function applySwapHandler(
  formData: any,
  swaps: SwapData[],
  initFormData = {},
  formDataKey: string,
): Record<string, any> {
  const nextFormData: Record<string, any> = { ...formData };

  const selectedValues = swaps
        .flatMap(s => {
      const availableValues = [s.defaultValue, ...s.swapValues];

      return (s.selectedSwapIds ?? []).map(id =>
        availableValues.find(v => v.id === id),
      );
    })
    .filter(Boolean) as Array<FactColumn | FactGroup>;

  // Сводим выбранные значения к списку FactColumn.
  const swapColumns = selectedValues.flatMap(value => {
    if ('columnName' in value) {
      return [value as FactColumn];
    }
    return (value as FactGroup).swapCols;
  });

  if (!selectedValues.length || !formDataKey || !nextFormData[formDataKey]) {
    return nextFormData;
  }

  const currentValue = nextFormData[formDataKey];
  const isArray = Array.isArray(currentValue);

  // 1) currentValue — массив
  if (isArray) {
    const isStringArray = currentValue.every((e: any) => typeof e === 'string');

    // Какие колонки нужно заменить из свопов (берем из defaultValue).
    const swapColumnNamesToReplace = swaps
      .map(s =>
        s.group
          ? (s.defaultValue as FactGroup).swapCols.map(c => c.columnName)
          : [(s.defaultValue as FactColumn).columnName],
      )
      .flat();

    // 1a) массив строк: ['col_a', 'col_b']
    if (isStringArray) {
      const baseArray = initFormData[formDataKey] || (currentValue as any[]);
      const filteredArray = baseArray.filter(
        (c: string) => !swapColumnNamesToReplace.includes(c),
      );

      nextFormData[formDataKey] = [
        ...filteredArray,
        ...swapColumns.map(c => c.columnName),
      ];

      return nextFormData;
    }

    // 1b) массив объектов: [{ column: { column_name }, label, ...}, ...]
    if (typeof currentValue?.[0] === 'object') {
      const baseArray = initFormData[formDataKey] || (currentValue as any[]);
      const filteredArray = baseArray.filter(
        (c: any) => !swapColumnNamesToReplace.includes(c?.column?.column_name),
      );

      const baseTemplate = currentValue[0];
      nextFormData[formDataKey] = [
        ...filteredArray,
        ...swapColumns.map(c =>
          prepareColumnObject(baseTemplate, c, formDataKey),
        ),
      ];

      return nextFormData;
    }

    return nextFormData;
  }

  // 2) currentValue — одиночное значение, свап один и он не групповой.
  if (swaps.length === 1 && !swaps[0]?.group) {
    const selectedSwapSingle = selectedValues[0] as FactColumn;
    const isString = typeof currentValue === 'string';

    if (isString) {
      nextFormData[formDataKey] = selectedSwapSingle.columnName;
      return nextFormData;
    }

    if (currentValue?.column) {
      nextFormData[formDataKey] = prepareColumnObject(
        currentValue,
        selectedSwapSingle,
        formDataKey,
      );
    }
  }

  return nextFormData;
}

export const factsApplier = (formData: any, facts: FactsState) => {
  const { chartSwaps = [] } = facts;

  let nextFormData = formData;

  const foundChartSwap = chartSwaps.find(s => +s.sliceId === formData.slice_id);
  if (!foundChartSwap) {
    return resolveSortByFactOnFormData(nextFormData, chartSwaps);
  }

  const touchedFormDataKeys = Array.from(
    new Set(foundChartSwap.swaps.map(s => s.formDataName)),
  );

  touchedFormDataKeys.forEach(formDataKey => {
    const selectedSwaps = foundChartSwap.swaps.filter(
      s => s.formDataName === formDataKey && s.selectedSwapIds?.length,
    );
    if (!selectedSwaps.length) return;

    // eslint-disable-next-line no-use-before-define
    // eslint-disable-next-line @typescript-eslint/no-use-before-define
    nextFormData = applySwapHandler(
      nextFormData,
      selectedSwaps,
      foundChartSwap.initFormData,
      formDataKey || '',
    );
  });

  return resolveSortByFactOnFormData(nextFormData, chartSwaps);
};