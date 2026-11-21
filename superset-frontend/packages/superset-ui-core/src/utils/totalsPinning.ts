// Закрепление 100% рынка/продукта первыми вне сортировки.
// Строки к моменту отрисовки теряют признак «это 100%», поэтому элементы
// опознаются по коду: значения рынка и продукта в данных приходят как
// 'подпись|<--|код' (CONCAT(mkt_name, '|<--|', mkt_tag)), а коды 100% лежат в
// селекторах 100% рынка/продукта. Если ось — простая колонка (fulldesc без
// CONCAT), кода в значении нет, и элемент опознаётся по подписи выбранной
// 100%-опции.

export const PIN_TOTALS_VIZ_TYPES = new Set([
  'echarts_timeseries_bar',
  'bar-custom-stack',
  'echarts_timeseries_line',
  'mixed_timeseries',
  'table',
  'custom_pivot_table',
]);

const NO_SELECTOR_VALUE = 'No selector';
const CODE_SEPARATOR = '|<--|';

// колонки рынка и продукта в запросах графиков с фактами — в порядке
// вложенности, в котором их сортирует sortData
const TOTALS_DIMENSION_COLUMNS = ['mkt_name', 'fulldesc'];

export interface TotalsMatcher {
  /**
   * Место среди закреплённых: сначала 100% рынки, потом 100% продукты, каждые
   * в порядке селектора; -1 — обычный элемент. Принимает значение из данных
   * ('подпись|<--|код' или подпись без кода) или массив таких значений
   * (ключ строки сводной).
   */
  rank: (value: unknown) => number;
  isTotal: (value: unknown) => boolean;
}

export type TotalsRank = (value: unknown) => number;

// тип элементов выводится только из массива: иначе TotalsRank
// ((value: unknown) => number) сводит T к unknown
type NoInfer<T> = [T][T extends any ? 0 : never];

const toCodeList = (values: unknown): string[] =>
  (Array.isArray(values) ? values : [values]).filter(
    (value): value is string =>
      typeof value === 'string' && value !== '' && value !== NO_SELECTOR_VALUE,
  );

const selectedOptionsOf = (selector: any): any[] => {
  const options = selector?.selectedOptions;
  if (!options) {
    return [];
  }
  return Array.isArray(options) ? options : [options];
};

const codesFromSelector = (selector: any): unknown[] =>
  selectedOptionsOf(selector).map(option => option?.value);

// подписи, под которыми опция может прийти в данных без кода: fullTitle —
// как fulldesc, label у продукта бывает с кодом в хвосте, title — запасной
const OPTION_NAME_KEYS = ['fullTitle', 'label', 'title'];

// код элемента из значения данных: 'подпись|<--|код' → 'код'
const codeOf = (value: string): string | null => {
  const index = value.lastIndexOf(CODE_SEPARATOR);
  return index === -1
    ? null
    : value.slice(index + CODE_SEPARATOR.length).trim();
};

const readFlag = (formData: any, snake: string, camel: string): boolean =>
  Boolean(formData?.[snake] ?? formData?.[camel]);

/**
 * Матчер 100%-элементов для графика или null, если закреплять нечего:
 * тип графика не из списка, не включён ни один Show total… или нет кодов.
 * 100% рынок закрепляется при Show total market / Show total product total
 * market, 100% продукт — при Show total product / Show total product total
 * market. Коды — из выбранных вариантов селекторов (их порядок задаёт место),
 * дополненные selected100Markets / selected100Products. Значение без кода
 * сравнивается с подписями выбранных вариантов (fullTitle / label / title).
 */
export function createTotalsMatcher({
  formData,
}: {
  formData: any;
}): TotalsMatcher | null {
  const vizType = formData?.viz_type ?? formData?.vizType;
  if (!PIN_TOTALS_VIZ_TYPES.has(vizType)) {
    return null;
  }

  const totalProductTotalMarket = readFlag(
    formData,
    'use_total_product_total_market',
    'useTotalProductTotalMarket',
  );
  const pinMarkets =
    totalProductTotalMarket ||
    readFlag(formData, 'use_total_market', 'useTotalMarket');
  const pinProducts =
    totalProductTotalMarket ||
    readFlag(formData, 'use_total_product', 'useTotalProduct');
  if (!pinMarkets && !pinProducts) {
    return null;
  }

  const selectors = formData?.selectors?.selectors;
  const marketCodes = pinMarkets
    ? [
        ...toCodeList(codesFromSelector(selectors?.marketAll)),
        ...toCodeList(formData?.selected100Markets),
      ]
    : [];
  const productCodes = pinProducts
    ? [
        ...toCodeList(codesFromSelector(selectors?.productAll)),
        ...toCodeList(formData?.selected100Products),
      ]
    : [];

  const rankByCode = new Map<string, number>();
  [...marketCodes, ...productCodes].forEach(code => {
    const trimmed = code.trim();
    if (trimmed && !rankByCode.has(trimmed)) {
      rankByCode.set(trimmed, rankByCode.size);
    }
  });
  if (!rankByCode.size) {
    return null;
  }

  // место по подписи — то же, что у кода опции
  const rankByName = new Map<string, number>();
  [
    ...(pinMarkets ? selectedOptionsOf(selectors?.marketAll) : []),
    ...(pinProducts ? selectedOptionsOf(selectors?.productAll) : []),
  ].forEach(option => {
    const optionRank =
      typeof option?.value === 'string'
        ? rankByCode.get(option.value.trim())
        : undefined;
    if (optionRank === undefined) {
      return;
    }
    OPTION_NAME_KEYS.forEach(key => {
      const name = option[key];
      if (typeof name !== 'string') {
        return;
      }
      const trimmed = name.trim();
      if (trimmed && !rankByName.has(trimmed)) {
        rankByName.set(trimmed, optionRank);
      }
    });
  });

  const rank = (value: unknown): number => {
    if (Array.isArray(value)) {
      return value.reduce<number>((acc, item) => {
        const itemRank = rank(item);
        return itemRank !== -1 && (acc === -1 || itemRank < acc)
          ? itemRank
          : acc;
      }, -1);
    }
    if (typeof value !== 'string') {
      return -1;
    }
    const code = codeOf(value);
    if (code !== null) {
      return rankByCode.get(code) ?? -1;
    }
    return rankByName.get(value.trim()) ?? -1;
  };

  return { rank, isTotal: value => rank(value) !== -1 };
}

/**
 * Подписи колонок рынка и продукта среди колонок запроса (строка или
 * adhoc-колонка с sqlExpression) — по ним опознаются 100%-строки таблиц.
 * Порядок — сначала рынок, потом продукт, как вложенность в sortData.
 */
export function getTotalsDimensionKeys(columns: unknown): string[] {
  if (!Array.isArray(columns)) {
    return [];
  }
  const keys: string[] = [];
  TOTALS_DIMENSION_COLUMNS.forEach(name => {
    columns.forEach((column: any) => {
      const label = typeof column === 'string' ? column : column?.label;
      const source =
        typeof column === 'string'
          ? column
          : column?.sqlExpression || column?.column_name || column?.label;
      if (
        typeof label === 'string' &&
        typeof source === 'string' &&
        source.includes(name) &&
        !keys.includes(label)
      ) {
        keys.push(label);
      }
    });
  });
  return keys;
}

const splitByTotals = <T>(
  items: T[],
  rankOf: (item: T) => number,
): { totals: T[]; rest: T[] } => {
  const ranked: { item: T; rank: number; index: number }[] = [];
  const rest: T[] = [];
  items.forEach((item, index) => {
    const rank = rankOf(item);
    if (rank === -1) {
      rest.push(item);
    } else {
      ranked.push({ item, rank, index });
    }
  });
  ranked.sort((a, b) => a.rank - b.rank || a.index - b.index);
  return { totals: ranked.map(({ item }) => item), rest };
};

/**
 * 100%-элементы вперёд в порядке селекторов, остальные — в исходном порядке.
 * С rankOf всегда возвращает новый массив, без него — исходный.
 */
export function pinTotalsFirst<T>(
  items: T[],
  rankOf?: ((item: NoInfer<T>) => number) | null,
): T[] {
  if (!rankOf || !items?.length) {
    return items;
  }
  const { totals, rest } = splitByTotals(items, rankOf);
  return [...totals, ...rest];
}

/**
 * Разворот, который не трогает 100%: они остаются первыми, развёрнута только
 * остальная часть. Без rankOf — обычный разворот (копия).
 */
export function reverseKeepingTotals<T>(
  items: T[],
  rankOf?: ((item: NoInfer<T>) => number) | null,
): T[] {
  if (!rankOf) {
    return [...items].reverse();
  }
  const { totals, rest } = splitByTotals(items, rankOf);
  return [...totals, ...rest.reverse()];
}

/**
 * Индексы элементов, которые остаются при лимите: все 100% (не больше limit,
 * в порядке селекторов) и первые limit − k обычных. Индексы возвращаются по
 * возрастанию, то есть относительный порядок элементов не меняется.
 */
export function limitIndicesKeepingTotals(
  count: number,
  limit: number,
  rankAt?: ((index: number) => number) | null,
): number[] {
  const all = Array.from({ length: count }, (_value, index) => index);
  if (!rankAt) {
    return all.slice(0, Math.max(limit, 0));
  }
  const { totals, rest } = splitByTotals(all, rankAt);
  const keptTotals = totals.slice(0, Math.max(limit, 0));
  const keptRest = rest.slice(0, Math.max(limit - keptTotals.length, 0));
  return [...keptTotals, ...keptRest].sort((a, b) => a - b);
}

/** limitIndicesKeepingTotals для массива: порядок элементов сохраняется */
export function limitKeepingTotals<T>(
  items: T[],
  limit: number,
  rankOf?: ((item: NoInfer<T>) => number) | null,
): T[] {
  if (!rankOf) {
    return items.slice(0, Math.max(limit, 0));
  }
  return limitIndicesKeepingTotals(items.length, limit, index =>
    rankOf(items[index]),
  ).map(index => items[index]);
}

/**
 * Разворот строк таблицы с закреплением по уровням вложенности (как их
 * строит sortData: рынок → продукт): на каждом уровне 100%-группы остаются
 * первыми, остальные группы развёрнуты; внутри последнего уровня — обычный
 * разворот. Если 100%-строк нет — простой разворот, как раньше.
 */
export function reverseRowsKeepingTotals<T extends Record<string, any>>(
  rows: T[],
  levelKeys: string[],
  rank?: TotalsRank | null,
): T[] {
  if (
    !rank ||
    !levelKeys.length ||
    !rows.some(row => levelKeys.some(key => rank(row[key]) !== -1))
  ) {
    return [...rows].reverse();
  }

  const arrange = (group: T[], depth: number): T[] => {
    if (depth >= levelKeys.length) {
      return [...group].reverse();
    }
    const key = levelKeys[depth];
    const groups = new Map<unknown, T[]>();
    group.forEach(row => {
      const value = row[key];
      if (!groups.has(value)) {
        groups.set(value, []);
      }
      groups.get(value)!.push(row);
    });
    const ordered = reverseKeepingTotals([...groups.keys()], rank);
    return ordered.flatMap(value => arrange(groups.get(value)!, depth + 1));
  };

  return arrange(rows, 0);
}
