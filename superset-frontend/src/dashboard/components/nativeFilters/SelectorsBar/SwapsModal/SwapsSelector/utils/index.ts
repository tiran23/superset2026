import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { resolveSortByFactOnFormData } from 'src/dashboard/features/facts/resolveSortByFact';
import {
  FactColumn,
  FactGroup,
  FactsState,
  SwapData,
} from 'src/dashboard/features/facts/types';

/**
 * Ключи `formData`, в которых находится объект/массив значений с `label`
 * (и которые могут потребовать подстановки названия факта).
 */
const FORM_DATA_LABEL_KEYS = [
  'x',
  'y',
  'size',
  'metric',
  'metrics',
  'metrics_b',
  'percent_metrics',
  'dotted_x_axis',
  'dotted_y_axis',
] as const;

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

export const externalCodesApplier = (
  formData: any,
  externalCodes: ExternalCode[],
) => {
  const externalCodeToLabel = new Map(
    externalCodes.map(code => [code.ext_code, code.sdesc_ru]),
  );

  // Поверхностная копия, чтобы не мутировать исходный объект напрямую.
  const nextFormData: Record<string, any> = { ...formData };

  FORM_DATA_LABEL_KEYS.forEach(key => {
    const currentValue = nextFormData[key];
    if (!currentValue) return;

    const replaceLabel = (label: string, columnName: string) => {
      const externalLabel = externalCodeToLabel.get(columnName);
      return replaceTextInParentheses(label, externalLabel ?? label, {
        replaceAll: true,
      });
    };

    if (Array.isArray(currentValue)) {
      nextFormData[key] = currentValue.map((item: any) => {
        const columnName = item?.column?.column_name;
        if (!columnName) return item;

        return {
          ...item,
          label: replaceLabel(item.label, columnName),
        };
      });
      return;
    }

    const columnName = currentValue?.column?.column_name;
    if (!columnName) return;

    nextFormData[key] = {
      ...currentValue,
      label: replaceLabel(currentValue.label, columnName),
    };
  });

  return nextFormData;
};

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

  // В плейсхолдере может быть выбрано несколько фактов (dashboardCount > 1)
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

export const mockColsApplier = (formData: any, mockCols: any[]) => {
  const filteredMockCols = mockCols.filter(mockCol => {
    const colValue = formData[mockCol.formDataName];
    if (!colValue) return false;

    // В `formData[ключ]` может лежать:
    // - массив строк / объектов
    // - строка (column_name)
    // - объект колонки
    if (Array.isArray(colValue)) {
      return colValue.some((value: any) => {
        if (typeof value === 'string') {
          return value === mockCol.column_name;
        }
        return value?.column?.column_name === mockCol.column_name;
      });
    }

    if (typeof colValue === 'string') {
      return colValue === mockCol.column_name;
    }

    return colValue?.column?.column_name === mockCol.column_name;
  });

  return { ...formData, mockCols: filteredMockCols };
};
