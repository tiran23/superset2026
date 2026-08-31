// Реализация перенесена в пакет: реэкспорт из приложения в пакет создавал
// циклическую инициализацию модулей (@superset-ui/core -> код приложения ->
// @superset-ui/core), из-за которой `styled` был undefined на этапе вычисления
// модуля в jest и валил любую сюиту, импортирующую пакет.
export { externalCodesApplier } from '@superset-ui/core';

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
