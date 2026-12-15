import { DataRecordValue } from '@superset-ui/core';

export type HistogramMaxValues = Map<string, { sum: number; max: number }>;

export type ExcludedHistogramRow = {
  // оси строк сводной (props.rows), в том же порядке, что и значения ключа
  attrs: string[];
  rowKey: DataRecordValue[];
};

/**
 * Запись относится к строке сводной, если совпадает по всем уровням её ключа.
 * Ключ подытога короче осей строк - тогда совпадение по префиксу,
 * т.е. исключается вся группа. Отсутствующее поле PivotData кладёт в ключ как 'null'.
 */
const belongsToRow = (
  record: Record<string, any>,
  { attrs, rowKey }: ExcludedHistogramRow,
) =>
  rowKey.every((value, index) => {
    const attr = attrs[index];
    return (attr in record ? record[attr] : 'null') === value;
  });

/**
 * Шкала гистограмм сводной: максимум по каждой колонке (метрика + значения колонок)
 * среди исходных записей, до лимита фактов - так же считает Excel-выгрузка
 * (korus_plugin/excel/cell_formatting.py, _scale_values).
 */
export function buildHistogramMaxValues(
  records: Record<string, any>[],
  {
    metricNames,
    metricKey,
    groupbyColumns,
    combineMetric,
    excludedRow,
  }: {
    metricNames: string[];
    metricKey: string;
    groupbyColumns: string[];
    combineMetric: boolean;
    excludedRow?: ExcludedHistogramRow;
  },
): HistogramMaxValues {
  const valuesMap: HistogramMaxValues = new Map();

  records.forEach(sourceRecord => {
    metricNames.forEach(name => {
      const value = sourceRecord[name];
      if (value === null || value === undefined) {
        return;
      }

      const record = { ...sourceRecord, [metricKey]: name };
      if (excludedRow && belongsToRow(record, excludedRow)) {
        return;
      }

      const columnValues = groupbyColumns.map(c => record[c]).filter(Boolean);
      const key = combineMetric
        ? [...columnValues, name]
        : [name, ...columnValues];
      const stringKey = JSON.stringify(key);
      const existing = valuesMap.get(stringKey);

      if (existing) {
        existing.sum += value;
        existing.max = Math.max(existing.max, value);
      } else {
        valuesMap.set(stringKey, { sum: value, max: value });
      }
    });
  });

  return valuesMap;
}
