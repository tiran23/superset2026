import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';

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
