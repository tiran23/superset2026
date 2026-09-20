type Row = Record<string, any>;

interface PivotOptions {
  fill?: any; // чем заполнять пустоты (по умолчанию null)
  colSeparator?: string; // разделитель внутри заголовка столбца (по умолчанию ', ')
  colLabelBuilder?: (columnKeys: string[], row: Row) => string; // как собрать подпись колонки
  aggregation?: 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT' | 'COUNT_DISTINCT'; // тип агрегации
  aggregations?: Record<
    string,
    'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT' | 'COUNT_DISTINCT'
  >; // тип агрегации по каждой метрике
  preserveOrder?: boolean;
}

/**
 * Строит сводную таблицу по нескольким ключам строк и столбцов.
 *
 * rowKeys: поля, формирующие строку (например, ['genre'])
 * columnKeys: поля, формирующие колонку (например, ['platform', 'year'])
 * valueKeys: метрики (например, ['SUM(na_sales)', 'SUM(eu_sales)'])
 *
 * Результирующие колонки имеют вид: "<metric>, <colKey1Val> | <colKey2Val> | ..."
 */
export function pivotByMulti(
  data: Row[],
  rowKeys: string[], // ключи строк
  columnKeys: string[], // ключи столбцов
  valueKeys: string[], // метрики
  options: PivotOptions = {},
): Row[] {
  const {
    fill = null,
    colSeparator = ', ',
    colLabelBuilder,
    preserveOrder = false,
  } = options;

  if (!data.length) return [];

  // Уникальные комбинации значений для колонок
  const uniqueColCombos: Row[] = [];
  const seenColCombos = new Set<string>();

  const keyOf = (keys: string[], row: Row) =>
    keys.map(k => String(row[k])).join('\u0001'); // внутренний безопасный сепаратор

  for (const row of data) {
    const key = keyOf(columnKeys, row);
    if (!seenColCombos.has(key)) {
      seenColCombos.add(key);
      uniqueColCombos.push(row);
    }
  }

  // Группируем по комбинациям rowKeys
  const rowsMap = new Map<string, Row[]>();
  for (const row of data) {
    const k = keyOf(rowKeys, row);
    if (!rowsMap.has(k)) rowsMap.set(k, []);
    rowsMap.get(k)!.push(row);
  }

  // Хелпер: собрать подпись колонки для комбинации значений
  const buildColLabel = (comboRow: Row) => {
    if (colLabelBuilder) return colLabelBuilder(columnKeys, comboRow);
    // По умолчанию берём сами значения (без имён ключей), как в вашем примере
    const vals = columnKeys.map(k => String(comboRow[k]));
    return vals.join(' | ');
  };

  // Для агрегации значений по комбинации rowKeys+columnKeys
  const aggType = options.aggregation || 'SUM';
  type MetricStats = {
    sum: number;
    count: number; // количество ненулевых значений
    min: number | null;
    max: number | null;
    distinct: Set<any>;
  };
  const statsByKey = new Map<
    string,
    { base: Row; metrics: Record<string, MetricStats> }
  >();

  const ensureMetric = (obj: Record<string, MetricStats>, metric: string) => {
    if (!obj[metric]) {
      obj[metric] = {
        sum: 0,
        count: 0,
        min: null,
        max: null,
        distinct: new Set<any>(),
      };
    }
    return obj[metric];
  };

  data.forEach(row => {
    const key = `${keyOf(rowKeys, row)}\u0002${keyOf(columnKeys, row)}`;
    const rec = statsByKey.get(key) || { base: { ...row }, metrics: {} };
    valueKeys.forEach(metric => {
      const v = (row as any)[metric];
      const m = ensureMetric(rec.metrics, metric);
      if (v !== null && v !== undefined) {
        if (typeof v === 'number') {
          m.sum += v;
          m.count += 1;
          m.min = m.min === null ? v : Math.min(m.min, v);
          m.max = m.max === null ? v : Math.max(m.max, v);
        } else {
          // Для нечисловых значений учитываем только COUNT/COUNT_DISTINCT
          m.count += 1;
        }
        m.distinct.add(v);
      }
    });
    statsByKey.set(key, rec);
  });

  // Преобразуем статистику в итоговые строки по выбранной агрегации
  const aggregatedByRowAndCol = new Map<string, Row>();
  statsByKey.forEach((rec, key) => {
    const outRow: Row = { ...rec.base };
    valueKeys.forEach(metric => {
      const m = rec.metrics[metric];
      let val: number | null = null;
      if (m) {
        const aggForMetric =
          (options.aggregations && options.aggregations[metric]) || aggType;
        switch (aggForMetric) {
          case 'SUM':
            val = m.sum;
            break;
          case 'AVG':
            val = m.count > 0 ? m.sum / m.count : null;
            break;
          case 'MIN':
            val = m.min === null ? null : m.min;
            break;
          case 'MAX':
            val = m.max === null ? null : m.max;
            break;
          case 'COUNT':
            val = m.count;
            break;
          case 'COUNT_DISTINCT':
            val = m.distinct.size;
            break;
          default:
            val = m.sum;
        }
      }
      (outRow as any)[metric] = val;
    });
    aggregatedByRowAndCol.set(key, outRow);
  });

  const result: Row[] = [];

  // Формируем итоговые строки
  for (const [rowComboKey, rowsOfGroup] of rowsMap.entries()) {
    // базовые поля строк: каждое из rowKeys переносим
    const anyRow = rowsOfGroup[0];
    const out: Row = {};
    for (const rk of rowKeys) out[rk] = anyRow[rk];

    // Для каждой уникальной комбинации колонок создаём колонки по метрикам
    for (const colComboRow of uniqueColCombos) {
      const colLabel = buildColLabel(colComboRow);
      const idxKey = `${rowComboKey}\u0002${keyOf(columnKeys, colComboRow)}`;
      const match = aggregatedByRowAndCol.get(idxKey);

      for (const metric of valueKeys) {
        // Если только одна метрика, не добавляем её название к лейблу колонки
        const outKey =
          valueKeys.length === 1
            ? colLabel
            : `${metric}${colSeparator}${colLabel}`;
        out[outKey] = match && metric in match ? match[metric] : fill;
      }
    }

    result.push(out);
  }

  if (!preserveOrder) {
    result.sort((a, b) => {
      for (const rk of rowKeys) {
        const av = String(a[rk] ?? '');
        const bv = String(b[rk] ?? '');
        const cmp = av.localeCompare(bv);
        if (cmp !== 0) return cmp;
      }
      return 0;
    });
  }

  return result;
}
