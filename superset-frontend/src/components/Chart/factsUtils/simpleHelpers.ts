// Впомогательные функции

import { t } from '@superset-ui/core';
import { PeriodNameMappingOption } from 'src/dashboard/reducers/customizeSlice';
import { InitialState } from 'src/dashboard/features/selectors/types';
import { getProductDataTag } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils/basicProductKey';
import { CoordinateKeys } from './types';

export const JOIN_SYMBOL = '|<--|';

// Ищет префикс ключа для отправки того в соответствующиий массив 100х элементов
export const getPrefixFromKey = (key: string, posfixes: string[]) =>
  posfixes.find(px => {
    const splitedKey = key.split(px);
    return splitedKey.length === 2 && splitedKey[1] === '';
  });
// Ищет ключ без префикса для присвоение базовому факту значения 100% элемента
export const getKeyFromPrefixKey = (key: string, posfixes: string[]) => {
  const found = posfixes.find(px => {
    const splitedKey = key.split(px);
    return splitedKey.length === 2 && splitedKey[1] === '';
  });

  return found ? key.split(found)[0] : null;
};

// оставляем только те ключи, которые есть в queryKeys
export const cleanData = (data: any[], queryKeys: string[] | Set<string>) => {
  const queryKeysSet =
    queryKeys instanceof Set ? queryKeys : new Set(queryKeys);
  return data.map((item: any) =>
    Object.entries(item)
      .filter(([key]: any) => queryKeysSet.has(key))
      .reduce((acc: any, [key, value]: any) => {
        acc[key] = value;
        return acc;
      }, {}),
  );
};

// находим ключ для присвоения значения 100% элементу
export const findKey = (
  factKey: string,
  keyType: string,
  posfixes: string[],
  coordinateKeys: any,
) => {
  const hasPostfix = posfixes.some(posfix => factKey.includes(posfix));
  if (!hasPostfix) return null;
  if (keyType === coordinateKeys.totalProductTotalMarket) {
    return coordinateKeys.totalProductTotalMarket;
  }
  if (keyType === coordinateKeys.totalMarket) {
    if (factKey.includes(coordinateKeys.totalProduct)) {
      return coordinateKeys.totalProductTotalMarket;
    }
    return null;
  }
  if (keyType === coordinateKeys.totalProduct) {
    if (factKey.includes(coordinateKeys.totalMarket)) {
      return coordinateKeys.totalProductTotalMarket;
    }
    return null;
  }
  return null;
};

// группируем по периодам (уже не нужно аггрегация на бэке)
export function groupByPeriods(
  data: any[],
  currentPer: string[],
  coordinateKeys: any,
  periodName: string,
): any[] {
  const periodSet = new Set(currentPer);

  // Берем только строки из нужных периодов
  const filtered = data.filter(row => periodSet.has(row.per_name));

  // Группируем по (fulldesc, mkt_tag) и суммируем числовые поля
  const groupedMap = new Map<string, any>();

  filtered.forEach(row => {
    const key = `${row[coordinateKeys.product]}|||${
      row[coordinateKeys.market]
    }`;
    const existing = groupedMap.get(key);

    if (!existing) {
      // Клонируем объект и заменяем per_name на periodName
      const clone: any = { ...row, per_name: periodName };
      groupedMap.set(key, clone);
    } else {
      // Суммируем все числовые поля
      Object.entries(row).forEach(([k, v]) => {
        if (typeof v === 'number' && typeof existing[k] === 'number') {
          const prev = (existing[k] as number) + v;
          (existing as any)[k] = prev;
        }
      });
      // Убедимся, что per_name установлен как список периодов
      existing.per_name = periodName;
    }
  });

  return Array.from(groupedMap.values());
}

// если в конструкторе заменили название колонок, подменяем их тут
export const adoptDataKeys = (
  data: any,
  keys: { name: string; label: string }[],
) => {
  const hasNoLabels = keys.filter(
    (item: any) => !Object.keys(data?.[0] || {}).includes(item.label),
  );

  if (hasNoLabels.length) {
    return data.map((item: any) => {
      const newItem = { ...item };
      hasNoLabels.forEach((item: any) => {
        newItem[item.label] = newItem[item.name] || null;
      });
      return newItem;
    });
  }

  return data;
};

/**
 * Извлекает названия фактов из формулы
 * Название факта - это часть до постфикса _COMP или _CUR (и возможных постфиксов тоталов _TM, _TP, _TP_TM)
 * Например: "V_COMP" -> "V", "SGV_CUM_COMP" -> "SGV_CUM", "SGV_UNIV_CUR_TP" -> "SGV_UNIV"
 */
export const extractFactNamesFromFormula = (
  formula: string,
  periodTypes: { current: string; previous: string },
  totalSuffixes: {
    totalMarket: string;
    totalProduct: string;
    totalProductTotalMarket: string;
  },
): Set<string> => {
  const factNames = new Set<string>();

  // Регулярное выражение для поиска идентификаторов (переменных)
  // Ищем последовательности букв, цифр и подчеркиваний, которые могут быть фактами
  const identifierRegex = /[A-Za-z_][A-Za-z0-9_]*/g;
  const matches = formula.match(identifierRegex);

  if (!matches) {
    return factNames;
  }

  // Порядок важен: сначала проверяем самые длинные постфиксы тоталов
  const totalSuffixesOrdered = [
    totalSuffixes.totalProductTotalMarket, // _TP_TM - самый длинный
    totalSuffixes.totalMarket, // _TM
    totalSuffixes.totalProduct, // _TP
  ];

  // Обрабатываем каждый найденный идентификатор
  matches.forEach(identifier => {
    // Игнорируем математические функции и константы
    if (
      ['log', 'ln', 'SUM', 'abs', 'sqrt', 'pow', 'exp'].includes(
        identifier.toLowerCase(),
      )
    ) {
      return;
    }

    let factName: string | null = null;

    // Проверяем, заканчивается ли идентификатор на _COMP или _CUR с возможными постфиксами тоталов
    // Сначала проверяем постфиксы с тоталами (например, _CUR_TP, _COMP_TM)
    totalSuffixesOrdered.find(totalSuffix => {
      if (totalSuffix && identifier.endsWith(totalSuffix)) {
        // Удаляем постфикс тотала
        const withoutTotal = identifier.slice(0, -totalSuffix.length);

        // Проверяем, заканчивается ли оставшаяся часть на _COMP или _CUR
        if (withoutTotal.endsWith(periodTypes.previous)) {
          factName = withoutTotal.slice(0, -periodTypes.previous.length);
          return true;
        }
        if (withoutTotal.endsWith(periodTypes.current)) {
          factName = withoutTotal.slice(0, -periodTypes.current.length);
          return true;
        }
      }
      return false;
    });

    // Если не нашли с тоталами, проверяем просто _COMP или _CUR
    if (!factName) {
      if (identifier.endsWith(periodTypes.previous)) {
        // Убираем постфикс _COMP
        factName = identifier.slice(0, -periodTypes.previous.length);
      } else if (identifier.endsWith(periodTypes.current)) {
        // Убираем постфикс _CUR
        factName = identifier.slice(0, -periodTypes.current.length);
      }
    }

    if (factName) {
      factNames.add(factName);
    }
  });

  return factNames;
};

/**
 * Генерирует все возможные ключи для факта с учетом всех вариаций
 * Вариации включают: _COMP/_CUR и _TM/_TP/_TP_TM
 */
export const generateFactKeyVariations = (
  factName: string,
  coordinateKeys: {
    periodTypes: { current: string; previous: string };
    totalMarket: string;
    totalProduct: string;
    totalProductTotalMarket: string;
  },
): Set<string> => {
  const keys = new Set<string>();

  const periodSuffixes = [
    coordinateKeys.periodTypes.current,
    coordinateKeys.periodTypes.previous,
  ];

  const totalSuffixes = [
    '', // базовая версия без тотала
    coordinateKeys.totalMarket,
    coordinateKeys.totalProduct,
    coordinateKeys.totalProductTotalMarket,
  ];

  // Генерируем все комбинации периодов и тоталов
  periodSuffixes.forEach(periodSuffix => {
    totalSuffixes.forEach(totalSuffix => {
      keys.add(`${factName}${periodSuffix}${totalSuffix}`);
    });
  });

  return keys;
};

/**
 * Фильтрует данные, оставляя только ключи, используемые в формулах фактов
 * Сохраняет все вариации для используемых фактов (с _COMP/_CUR и _TM/_TP/_TP_TM)
 * Также сохраняет все координатные ключи (prod_tag, mkt_tag, per_name, fulldesc)
 */

export const filterDataByUsedFacts = (
  data: any[],
  facts: any[],
  coordinateKeys: CoordinateKeys,
): any[] => {
  if (!facts || facts.length === 0) {
    return data;
  }

  if (true) {
    const hasPeriodIdentifier = Object.keys(data[0] || {}).includes(
      coordinateKeys.periodIdentifier,
    );

    if (hasPeriodIdentifier) {
      const current_period_value = 'period';
      const previous_period_value = 'comparison_period';

      data.forEach((item: any) => {
        item[coordinateKeys.period] = `${
          item[coordinateKeys.period]
        }${JOIN_SYMBOL}${item[coordinateKeys.periodIdentifier]}`;

        Object.keys(item).forEach(key => {
          if (
            item[coordinateKeys.periodIdentifier] === current_period_value &&
            key.includes(coordinateKeys.periodTypes.previous)
          ) {
            item[key] = null;
          }
          if (
            item[coordinateKeys.periodIdentifier] === previous_period_value &&
            key.includes(coordinateKeys.periodTypes.current)
          ) {
            item[key] = null;
          }
        });
      });
    }

    return data;
  }

  // Собираем все названия фактов из всех формул
  const usedFactNames = new Set<string>();
  facts.forEach(fact => {
    if (fact.fact_formula) {
      const factNames = extractFactNamesFromFormula(
        fact.fact_formula,
        coordinateKeys.periodTypes,
        {
          totalMarket: coordinateKeys.totalMarket,
          totalProduct: coordinateKeys.totalProduct,
          totalProductTotalMarket: coordinateKeys.totalProductTotalMarket,
        },
      );
      factNames.forEach(name => usedFactNames.add(name));
    }
  });

  if (usedFactNames.size === 0) {
    return data;
  }

  // Генерируем все возможные ключи для используемых фактов
  const allowedKeys = new Set<string>();

  // Добавляем координатные ключи (они всегда нужны)
  allowedKeys.add(coordinateKeys.product);
  allowedKeys.add(coordinateKeys.market);
  allowedKeys.add(coordinateKeys.period);
  allowedKeys.add(coordinateKeys.fulldesc);

  // Генерируем все вариации для каждого используемого факта
  usedFactNames.forEach(factName => {
    const variations = generateFactKeyVariations(factName, coordinateKeys);
    variations.forEach(key => allowedKeys.add(key));
  });

  // Фильтруем только ключи фактов с суффиксами периода (_CUR/_COMP).
  // Все прочие (пользовательские) ключи сохраняем как есть.
  const hasPeriodSuffix = (key: string) =>
    key.includes(coordinateKeys.periodTypes.current) ||
    key.includes(coordinateKeys.periodTypes.previous);

  return data.map((item: any) => {
    const filteredItem: any = {};

    Object.keys(item).forEach(key => {
      if (!hasPeriodSuffix(key)) {
        // Пользовательские/неклассифицированные ключи оставляем
        filteredItem[key] = item[key];
        return;
      }

      // Ключи с периодами оставляем только если они реально нужны
      if (allowedKeys.has(key)) {
        filteredItem[key] = item[key];
      }
    });

    return filteredItem;
  });
};

export const findColLabel = (query: any) => {
  const { columns = [] } = query;

  return {
    market:
      columns.find((c: any) => c.sqlExpression?.includes('mkt_name'))?.label ||
      'mkt_name',
    product:
      columns.find((c: any) => c.sqlExpression?.includes('fulldesc'))?.label ||
      'fulldesc',
    period:
      columns.find((c: any) => c.sqlExpression?.includes('per_name'))?.label ||
      'per_name',
  };
};

// функция для формирования списков периодов (в том числе для кейсов где периоды могут быть одинаковыми и там и там)
export const formPeriods = (
  query: any,
  groupByPeriod = false,
  needTranslate = false,
  addPeriodKey = false,
) => {
  const {
    period = [],
    comparison_period = [],
    comparison_period_prev = [],
  } = query?.selected_period || {
    period: [],
    comparison_period: [],
    comparison_period_prev: [],
  };

  const periodListValues = groupByPeriod
    ? [needTranslate ? t('Period') : 'period']
    : [...period];
  // уже не нужно но пока оставим
  // ||
  //   filteredData
  //     .filter((item: any) =>
  //       Object.entries(item).some(
  //         ([key, value]: any) =>
  //           key.includes(coordinateKeys.periodTypes.current) &&
  //           value !== null,
  //       ),
  //     )
  //     .map((item: any) => item[coordinateKeys.period]);
  // список периодов сравнения
  const comparsionPeriodListValues = groupByPeriod
    ? [needTranslate ? t('Comparison Period') : 'comparison_period']
    : [...comparison_period];

  const comparisonPeriodPrevListValues = groupByPeriod
    ? [needTranslate ? t('Comparison Period - 1') : 'comparison_period_prev']
    : [...comparison_period_prev];
  // ||
  //   filteredData
  //     .filter((item: any) =>
  //       Object.entries(item).some(
  //         ([key, value]: any) =>
  //           key.includes(coordinateKeys.periodTypes.previous) &&
  //           value !== null,
  //       ),
  //     )
  //     .map((item: any) => item[coordinateKeys.period]);

  if (addPeriodKey) {
    const periodKey = 'period';
    const comparisonPeriodKey = 'comparison_period';
    const comparisonPeriodPrevKey = 'comparison_period_prev';

    periodListValues.forEach((period: string, index: number) => {
      periodListValues[index] = `${period}${JOIN_SYMBOL}${periodKey}`;
    });
    comparsionPeriodListValues.forEach((period: string, index: number) => {
      comparsionPeriodListValues[index] =
        `${period}${JOIN_SYMBOL}${comparisonPeriodKey}`;
    });
    comparisonPeriodPrevListValues.forEach((period: string, index: number) => {
      comparisonPeriodPrevListValues[index] =
        `${period}${JOIN_SYMBOL}${comparisonPeriodPrevKey}`;
    });
  }

  return {
    periodListValues,
    comparsionPeriodListValues,
    comparisonPeriodPrevListValues,
  };
};

export const addNullElementsToData = (
  allItems: any[],
  coordinateKeys: CoordinateKeys,
  periodListSet: Set<string>,
  comparsionPeriodListSet: Set<string>,
  periodToComparisonMap: Map<string, string>,
) => {
  // Карта существующих элементов текущего периода по координатам
  const currentItemsMap = new Map<string, any>();
  const previousItemsMap = new Map<string, any>();
  allItems.forEach(inner => {
    const period = inner[coordinateKeys.period];
    if (periodListSet.has(period)) {
      const product = inner[coordinateKeys.product] || '';
      const market = inner[coordinateKeys.market] || '';
      currentItemsMap.set(`${product}|||${market}|||${period}`, inner);
    }
    if (comparsionPeriodListSet.has(period)) {
      const product = inner[coordinateKeys.product] || '';
      const market = inner[coordinateKeys.market] || '';
      previousItemsMap.set(`${product}|||${market}|||${period}`, inner);
    }
  });

  const additions: any[] = [];
  allItems.forEach(item => {
    const itemPeriod = item[coordinateKeys.period];
    const isCurrentPeriod = periodListSet.has(itemPeriod);
    const isPreviousPeriod = comparsionPeriodListSet.has(itemPeriod);

    if (!(isCurrentPeriod || isPreviousPeriod)) return;

    const targetPeriod = periodToComparisonMap.get(itemPeriod);
    if (!targetPeriod) return;

    const product = item[coordinateKeys.product] || '';
    const market = item[coordinateKeys.market] || '';
    const targetKey = `${product}|||${market}|||${targetPeriod}`;

    const mapElement = isCurrentPeriod ? currentItemsMap : previousItemsMap;
    const searchedPeriodPostfix = isCurrentPeriod
      ? coordinateKeys.periodTypes.current
      : coordinateKeys.periodTypes.previous;
    const postfixToReplace = isCurrentPeriod
      ? coordinateKeys.periodTypes.previous
      : coordinateKeys.periodTypes.current;

    if (!mapElement.has(targetKey)) {
      // Клонируем и меняем период и суффиксы _CUR/_COMP местами
      const swapped: any = {};
      Object.keys(item).forEach(k => {
        const v = item[k];
        if (typeof k === 'string') {
          if (k.includes(searchedPeriodPostfix)) {
            const newKey = k.replace(searchedPeriodPostfix, postfixToReplace);
            swapped[newKey] = typeof v === 'number' ? 0 : v;
          } else if (k.includes(postfixToReplace)) {
            const newKey = k.replace(postfixToReplace, searchedPeriodPostfix);

            swapped[newKey] = typeof v === 'number' ? 0 : v;
          } else {
            swapped[k] = v;
          }
        } else {
          swapped[k] = v;
        }
      });
      swapped[coordinateKeys.period] = targetPeriod;
      additions.push(swapped);
      mapElement.set(targetKey, swapped);
    }
  });

  if (additions.length) {
    allItems.push(...additions);
  }
  return allItems;
};

export const addInfoColumnHelper = (
  data: any[],
  state: any,
  coordinateKeys: CoordinateKeys,
  infoColumnName: string,
  infoColumnNameTotal: string,
  valueForInfoColumn: number,
) => {
  // Оптимизация: выносим подготовку данных за пределы map
  const { groups = [], externalCodeToGroup } =
    state.customizeOptions.productGroupOptions;

  const isInd = externalCodeToGroup?.ext_code?.includes('IND');

  // Создаем Map для быстрого поиска группы по имени O(1)
  const activeGroups = [];
  const groupsMap = new Map<string, any>();
  groups.forEach((group: any, index: number) => {
    if (group.active) {
      activeGroups.push(group);
      groupsMap.set(group.name, { group, index });
    }
  });

  const caluclateForInd = (value: number, total: number) =>
    (total * value) / 100;
  const calulateForValue = (value: number, total: number) =>
    (value / total) * 100;

  return data.map((item: any) => {
    const itemGroup = item[coordinateKeys.fulldesc];
    const groupInfo = groupsMap.get(itemGroup);

    const getValue = (
      isInd: boolean,
      value: number,
      total: number,
      colType: string,
    ) => {
      if (colType === 'info') {
        return isInd ? value : calulateForValue(value, total)?.toFixed(2);
      }
      if (colType === 'info_total') {
        return isInd ? caluclateForInd(value, total)?.toFixed(2) : value;
      }
      return value;
    };

    if (groupInfo) {
      const { group: foundGroup, index: foundGroupIndex } = groupInfo;
      const fountPrevGroup = groups[foundGroupIndex - 1];
      const isLastGroup = foundGroupIndex === activeGroups.length - 1;

      const infoCol = {
        [infoColumnName]: isLastGroup
          ? `${
              fountPrevGroup
                ? `от ${getValue(
                    isInd,
                    fountPrevGroup.lessThen,
                    valueForInfoColumn,
                    'info',
                  )}`
                : ''
            }`
          : `${
              fountPrevGroup
                ? `от ${getValue(
                    isInd,
                    fountPrevGroup.lessThen,
                    valueForInfoColumn,
                    'info',
                  )}`
                : ''
            } до ${getValue(
              isInd,
              foundGroup.lessThen,
              valueForInfoColumn,
              'info',
            )}`,
      };
      const infoColTotal = {
        [infoColumnNameTotal]: isLastGroup
          ? `${
              fountPrevGroup
                ? `от ${getValue(
                    isInd,
                    fountPrevGroup.lessThen,
                    valueForInfoColumn,
                    'info_total',
                  )}`
                : ''
            }`
          : `${
              fountPrevGroup
                ? `от ${getValue(
                    isInd,
                    fountPrevGroup.lessThen,
                    valueForInfoColumn,
                    'info_total',
                  )}`
                : ''
            } до ${getValue(
              isInd,
              foundGroup.lessThen,
              valueForInfoColumn,
              'info_total',
            )}`,
      };

      return {
        ...item,
        ...infoCol,
        ...infoColTotal,
      };
    }
    return item;
  });
};

export const addNullKeysToData = (
  data: any[] = [],
  dataKeys: string[] = [],
) => {
  data.forEach(item => {
    dataKeys.forEach(key => {
      if (!item[key]) {
        item[key] = null;
      }
    });
  });
};

const toSelectedOptionsArray = (selectedOptions: any): any[] => {
  if (!selectedOptions) return [];
  return Array.isArray(selectedOptions) ? selectedOptions : [selectedOptions];
};

const getSelectorProductLabel = (option: any): string => {
  if (!option) return '';
  if (option.productMode === 'basic') {
    return option.label || option.fullTitle || option.title || '';
  }
  return option.fullTitle || option.title || option.label || '';
};

const getSelectorMarketLabel = (option: any): string =>
  option?.label || option?.MKT_NAME || '';

const getSelectorTag = (option: any): string =>
  // Базовые продукты приходят в данных под меткой-комбинацией, а не под своим
  // ключом селекции — сопоставляем строки по ней.
  getProductDataTag(option) || option?.MKT_TAG || option?.PROD_TAG || '';

type SelectorDimension = {
  tag: string;
  label: string;
  isTotal: boolean;
};

const MARKET_NAME_KEY = 'mkt_name';

/** Разбивает аргументы SQL-функции с учётом строковых литералов. */
const splitSqlFunctionArgs = (argsString: string): string[] => {
  const args: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < argsString.length; i += 1) {
    const char = argsString[i];
    if (quote) {
      current += char;
      if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === "'" || char === '"') {
      quote = char;
      current += char;
      continue;
    }
    if (char === ',') {
      args.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }

  if (current.trim()) {
    args.push(current.trim());
  }

  return args;
};

/**
 * Вычисляет простые sqlExpression колонок groupby:
 * - прямая ссылка на поле (per_name, fulldesc, ...)
 * - CONCAT(field, 'literal', field, ...)
 */
export const evaluateGroupbySqlExpression = (
  sqlExpression: string,
  values: Record<string, string>,
): string | null => {
  if (!sqlExpression || typeof sqlExpression !== 'string') {
    return null;
  }

  const trimmed = sqlExpression.trim();
  if (values[trimmed] !== undefined) {
    return values[trimmed];
  }

  const concatMatch = /^CONCAT\s*\(([\s\S]*)\)$/i.exec(trimmed);
  if (!concatMatch) {
    return null;
  }

  return splitSqlFunctionArgs(concatMatch[1])
    .map(arg => {
      const literalMatch = /^'(.*)'$/.exec(arg) || /^"(.*)"$/.exec(arg);
      if (literalMatch) {
        return literalMatch[1];
      }
      if (values[arg] !== undefined) {
        return values[arg];
      }
      return '';
    })
    .join('');
};

const getGroupbyColumnDefs = (formData: any, query: any): any[] => {
  const fromFormData = Array.isArray(formData?.groupby) ? formData.groupby : [];
  const fromQuery = Array.isArray(query?.columns) ? query.columns : [];
  return [...fromFormData, ...fromQuery];
};

/**
 * Дополняет data недостающими комбинациями product × market × period
 * из селекторов. Для отсутствующих строк выставляет 0 только в "своём"
 * слоте фактов (_CUR/_COMP + ''/_TM/_TP/_TP_TM), остальные факты — null.
 */
export const fillMissingSelectorRows = (
  data: any[] = [],
  formData: any,
  query: any,
  coordinateKeys: CoordinateKeys,
  state?: any,
): any[] => {
  const selectors =
    formData?.selectors?.selectors ||
    state?.selectors?.selectors ||
    formData?.selectors ||
    {};

  const groupByPeriod = Boolean(formData?.group_by_period);
  const useComparisonPeriodPrev = Boolean(formData?.use_comparison_period_prev);

  // Те же периоды, что дальше в calculateColumnsValues:
  // при group_by_period — 'period' / 'comparison_period' [/ 'comparison_period_prev'],
  // иначе — значения из selected_period.
  const {
    periodListValues,
    comparsionPeriodListValues,
    comparisonPeriodPrevListValues,
  } = formPeriods(query, groupByPeriod, false, false);

  // Значения korus_period_type, которые бэк пишет в _annotate_virtual_table_period_type.
  // При "предыдущем периоде" одна и та же неделя есть и в period, и в comparison_period.
  // Без этой метки filterDataByUsedFacts склеивает период как "W 2025 35|<--|undefined",
  // и ось рисует неделю второй раз рядом с реальной строкой.
  const PERIOD_ROLE_CURRENT = 'period';
  const PERIOD_ROLE_COMPARISON = 'comparison_period';
  const PERIOD_ROLE_COMPARISON_PREV = 'comparison_period_prev';

  const periodEntries: {
    period: string;
    periodType: string;
    periodRole: string;
  }[] = [
    ...periodListValues.map(period => ({
      period,
      periodType: coordinateKeys.periodTypes.current,
      periodRole: PERIOD_ROLE_CURRENT,
    })),
    ...comparsionPeriodListValues.map(period => ({
      period,
      periodType: coordinateKeys.periodTypes.previous,
      periodRole: PERIOD_ROLE_COMPARISON,
    })),
  ];

  // Пустой список от сервера означает, что для −1 не хватает истории.
  if (
    useComparisonPeriodPrev &&
    query?.selected_period?.comparison_period_prev?.length !== 0
  ) {
    comparisonPeriodPrevListValues.forEach(period => {
      if (!period) return;
      periodEntries.push({
        period,
        periodType: coordinateKeys.periodTypes.previous,
        periodRole: PERIOD_ROLE_COMPARISON_PREV,
      });
    });
  }

  if (!periodEntries.length) {
    return data;
  }

  const colnames: string[] =
    Array.isArray(query?.colnames) && query.colnames.length > 0
      ? query.colnames
      : Object.keys(data[0] || {});

  if (!colnames.length) {
    return data;
  }

  const products: SelectorDimension[] = [
    ...toSelectedOptionsArray(selectors.product?.selectedOptions).map(
      (option: any) => ({
        tag: getSelectorTag(option),
        label: getSelectorProductLabel(option),
        isTotal: false,
      }),
    ),
    ...toSelectedOptionsArray(selectors.productAll?.selectedOptions).map(
      (option: any) => ({
        tag: getSelectorTag(option),
        label: getSelectorProductLabel(option),
        isTotal: true,
      }),
    ),
  ].filter(item => item.tag);

  const markets: SelectorDimension[] = [
    ...toSelectedOptionsArray(selectors.market?.selectedOptions).map(
      (option: any) => ({
        tag: getSelectorTag(option),
        label: getSelectorMarketLabel(option),
        isTotal: false,
      }),
    ),
    ...toSelectedOptionsArray(selectors.marketAll?.selectedOptions).map(
      (option: any) => ({
        tag: getSelectorTag(option),
        label: getSelectorMarketLabel(option),
        isTotal: true,
      }),
    ),
  ].filter(item => item.tag);

  if (!products.length || !markets.length) {
    return data;
  }

  const getTotalPostfix = (
    product: SelectorDimension,
    market: SelectorDimension,
  ) => {
    if (product.isTotal && market.isTotal) {
      return coordinateKeys.totalProductTotalMarket;
    }
    if (product.isTotal) {
      return coordinateKeys.totalProduct;
    }
    if (market.isTotal) {
      return coordinateKeys.totalMarket;
    }
    return '';
  };

  const periodIdentifierKey = coordinateKeys.periodIdentifier;
  // Колонка есть на строках virtual table, но её может не быть в query.colnames.
  const shouldSetPeriodIdentifier =
    colnames.includes(periodIdentifierKey) ||
    data.some(
      item =>
        item && Object.prototype.hasOwnProperty.call(item, periodIdentifierKey),
    );

  const makeRowKey = (
    product: string,
    market: string,
    period: string,
    periodRole = '',
  ) =>
    shouldSetPeriodIdentifier
      ? `${product}|||${market}|||${period}|||${periodRole}`
      : `${product}|||${market}|||${period}`;

  const existingKeys = new Set<string>();
  data.forEach(item => {
    const product = item[coordinateKeys.product] || '';
    const market = item[coordinateKeys.market] || '';
    const period = item[coordinateKeys.period] || '';
    existingKeys.add(
      makeRowKey(product, market, period, item[periodIdentifierKey] || ''),
    );
  });

  // Колонки groupby с sqlExpression (например CONCAT(mkt_name, '|<--|', mkt_tag) → "Рынки")
  const columnByLabel = new Map<string, any>();
  getGroupbyColumnDefs(formData, query).forEach((column: any) => {
    if (column && typeof column === 'object' && column.label) {
      columnByLabel.set(column.label, column);
    }
  });

  const additions: any[] = [];

  products.forEach(product => {
    markets.forEach(market => {
      const totalPostfix = getTotalPostfix(product, market);
      periodEntries.forEach(({ period, periodType, periodRole }) => {
        const rowKey = makeRowKey(product.tag, market.tag, period, periodRole);
        if (existingKeys.has(rowKey)) {
          return;
        }

        const activeFactEnding = `${periodType}${totalPostfix}`;
        const dimensionValues: Record<string, string> = {
          [coordinateKeys.fulldesc]: product.label,
          [MARKET_NAME_KEY]: market.label,
          [coordinateKeys.product]: product.tag,
          [coordinateKeys.market]: market.tag,
          [coordinateKeys.period]: period,
        };
        if (shouldSetPeriodIdentifier) {
          dimensionValues[periodIdentifierKey] = periodRole;
        }

        const stub: any = {};

        colnames.forEach((key: string) => {
          if (dimensionValues[key] !== undefined) {
            stub[key] = dimensionValues[key];
            return;
          }

          const columnDef = columnByLabel.get(key);
          if (columnDef?.sqlExpression) {
            const evaluated = evaluateGroupbySqlExpression(
              columnDef.sqlExpression,
              dimensionValues,
            );
            stub[key] = evaluated !== null ? evaluated : null;
            return;
          }

          if (typeof key === 'string' && key.endsWith(activeFactEnding)) {
            stub[key] = 0;
            return;
          }
          stub[key] = null;
        });

        // query.colnames часто не содержит korus_period_type — проставляем явно,
        // иначе период склеится с пустым типом и задвоится на оси.
        if (shouldSetPeriodIdentifier) {
          stub[periodIdentifierKey] = periodRole;
        }

        additions.push(stub);
        existingKeys.add(rowKey);
      });
    });
  });

  if (additions.length) {
    data.push(...additions);
  }

  return data;
};

export const PERIOD_MAP_JOIN_SYMBOL = '|-|';

export const findPeriodMappingOption = (
  periodNameMapping: PeriodNameMappingOption[],
  selectedPeriodValue: string,
  selectedComparisonPeriodValue: string,
  variant: 'current' | 'comparison' | 'comparison_prev',
) =>
  periodNameMapping.find(
    option =>
      option.period_value
        .split(PERIOD_MAP_JOIN_SYMBOL)
        .includes(selectedPeriodValue) &&
      option.comparison_period_value
        .split(PERIOD_MAP_JOIN_SYMBOL)
        .includes(selectedComparisonPeriodValue) &&
      option.period_variant.split(PERIOD_MAP_JOIN_SYMBOL).includes(variant),
  );

type PeriodRole = 'period' | 'comparison' | 'comparison_prev';

export const buildMappedPeriodName = (
  option: PeriodNameMappingOption | undefined,
  selectorLabel: string | undefined,
  periods: string[] = [],
) => {
  if (!option) return undefined;
  const resultValue = [];
  if (option.use_alias) {
    resultValue.push(option.alias);
  }
  if (option.use_label) {
    resultValue.push(selectorLabel);
  }
  if (option.use_last_period_date) {
    resultValue.push(periods?.[periods.length - 1]);
  }
  return resultValue.join(' - ');
};

// выбранные опции периода/сравнения (с фиксированными периодами чарта) и записи маппинга
export const resolvePeriodMapping = (
  formData: {
    use_fixed_periods?: boolean;
    fixed_comparison_period?: string;
    fixed_monthly_period?: string;
    fixed_weekly_period?: string;
  },
  periodNameMapping: PeriodNameMappingOption[],
  selectors: InitialState['selectors'],
) => {
  const {
    use_fixed_periods,
    fixed_comparison_period,
    fixed_monthly_period,
    fixed_weekly_period,
  } = formData;
  const { period, comparisonPeriod } = selectors;

  let selectorPeriodOption = { ...period.selectedOptions };
  let selectorComparisonPeriodOption = {
    ...(comparisonPeriod.selectedOptions &&
    Object.keys(comparisonPeriod.selectedOptions).length > 0
      ? comparisonPeriod.selectedOptions
      : {
          label: 'Аналогичный период прошлого года',
          value: 'analogous_period_last_year',
          isNotActive: false,
        }),
  };

  const useFixedPeriod = use_fixed_periods;
  const fixedPeriod =
    period?.periodType === 'W' ? fixed_weekly_period : fixed_monthly_period;
  const fixedComparisonPeriod =
    fixed_comparison_period === 'none'
      ? 'analogous_period_last_year'
      : fixed_comparison_period;

  if (useFixedPeriod) {
    if (fixedPeriod) {
      selectorPeriodOption = period.options.find(
        option => option.value === fixedPeriod,
      ) || {
        value: fixedPeriod,
        label: fixedPeriod,
        isCustom: false,
      };
    }
    if (fixedComparisonPeriod) {
      selectorComparisonPeriodOption = period.options.find(
        option => option.value === fixedComparisonPeriod,
      ) || {
        value: fixedComparisonPeriod,
        label: fixedComparisonPeriod,
        isCustom: false,
      };
    }
  }

  const isCustomPeriod = selectorPeriodOption?.isCustom;
  const isCustomComparisonPeriod = selectorComparisonPeriodOption?.isCustom;

  const selectedPeriodValue = isCustomPeriod
    ? 'custom'
    : selectorPeriodOption?.value || '';
  const selectedComparisonPeriodValue = isCustomComparisonPeriod
    ? 'custom'
    : selectorComparisonPeriodOption?.value || '';

  return {
    selectorPeriodOption,
    selectorComparisonPeriodOption,
    periodMappingOption: findPeriodMappingOption(
      periodNameMapping,
      selectedPeriodValue,
      selectedComparisonPeriodValue,
      'current',
    ),
    comparisonPeriodMappingOption: findPeriodMappingOption(
      periodNameMapping,
      selectedPeriodValue,
      selectedComparisonPeriodValue,
      'comparison',
    ),
    comparisonPeriodPrevMappingOption: findPeriodMappingOption(
      periodNameMapping,
      selectedPeriodValue,
      selectedComparisonPeriodValue,
      'comparison_prev',
    ),
  };
};

export const addPeriodNameMapping = (
  formData = {
    group_by_period: false,
    use_fixed_periods: false,
    fixed_comparison_period: 'none',
    fixed_monthly_period: 'last_12_month',
    fixed_weekly_period: 'last_52_week',
    use_comparison_period_prev: false,
  },
  data: any[],
  periodNameMapping: PeriodNameMappingOption[] = [],
  periodKey: string,
  periodValues: {
    comparsionPeriodListValues: string[];
    periodListValues: string[];
    comparisonPeriodPrevListValues: string[];
  },
  selectors: InitialState['selectors'],
  selectedPeriod: {
    period: string[];
    comparison_period: string[];
    comparison_period_prev: string[];
  } = {
    period: [],
    comparison_period: [],
    comparison_period_prev: [],
  },
) => {
  const {
    group_by_period,
    use_comparison_period_prev: useComparisonPeriodPrev,
  } = formData;

  if (!group_by_period || data.length === 0) {
    return { data, periodValues: undefined, periodRoleByLabel: {} };
  }

  const {
    selectorPeriodOption,
    selectorComparisonPeriodOption,
    periodMappingOption,
    comparisonPeriodMappingOption,
    comparisonPeriodPrevMappingOption,
  } = resolvePeriodMapping(formData, periodNameMapping, selectors);

  const {
    period: selectedPeriodValues,
    comparison_period: selectedComparisonPeriodValues,
    comparison_period_prev: selectedComparisonPeriodPrevValues,
  } = selectedPeriod;
  const {
    comparsionPeriodListValues,
    periodListValues,
    comparisonPeriodPrevListValues,
  } = periodValues;
  const comparisonPeriodValue = comparsionPeriodListValues[0] || '';
  const periodValue = periodListValues[0] || '';
  const comparisonPeriodPrevValue = comparisonPeriodPrevListValues[0] || '';

  const finalPeriodValues: any[] = useComparisonPeriodPrev
    ? [
        comparisonPeriodPrevValue === 'comparison_period_prev'
          ? t('Comparison Period - 1')
          : comparisonPeriodPrevValue,
        comparisonPeriodValue === 'comparison_period'
          ? t('Comparison Period')
          : comparisonPeriodValue,
        periodValue === 'period' ? t('Period') : periodValue,
      ]
    : [
        comparisonPeriodValue === 'comparison_period'
          ? t('Comparison Period')
          : comparisonPeriodValue,
        periodValue === 'period' ? t('Period') : periodValue,
      ];

  data.forEach(item => {
    const isPeriod =
      item[periodKey] ===
      (periodValue === 'period' ? t('Period') : periodValue);
    const isComparisonPeriod =
      item[periodKey] ===
      (comparisonPeriodValue === 'comparison_period'
        ? t('Comparison Period')
        : comparisonPeriodValue);
    const isComparisonPeriodPrev =
      item[periodKey] ===
      (comparisonPeriodPrevValue === 'comparison_period_prev'
        ? t('Comparison Period - 1')
        : comparisonPeriodPrevValue);

    if (isPeriod && periodMappingOption) {
      const name = buildMappedPeriodName(
        periodMappingOption,
        selectorPeriodOption?.label,
        selectedPeriodValues,
      );
      finalPeriodValues[useComparisonPeriodPrev ? 2 : 1] = name;
      item[periodKey] = name;
    }
    if (isComparisonPeriod && comparisonPeriodMappingOption) {
      const name = buildMappedPeriodName(
        comparisonPeriodMappingOption,
        selectorComparisonPeriodOption?.label,
        selectedComparisonPeriodValues,
      );
      finalPeriodValues[useComparisonPeriodPrev ? 1 : 0] = name;
      item[periodKey] = name;
    }
    if (isComparisonPeriodPrev && comparisonPeriodPrevMappingOption) {
      const name = buildMappedPeriodName(
        comparisonPeriodPrevMappingOption,
        selectorComparisonPeriodOption?.label,
        selectedComparisonPeriodPrevValues,
      );
      finalPeriodValues[0] = name;
      item[periodKey] = name;
    }
  });

  const periodRoleByLabel: Record<string, PeriodRole> = {};
  const assignPeriodRole = (label: unknown, role: PeriodRole) => {
    if (typeof label !== 'string') return;
    const key = label.trim().toLowerCase();
    if (key) periodRoleByLabel[key] = role;
  };
  if (useComparisonPeriodPrev) {
    assignPeriodRole(finalPeriodValues[0], 'comparison_prev');
    assignPeriodRole(finalPeriodValues[1], 'comparison');
    assignPeriodRole(finalPeriodValues[2], 'period');
  } else {
    assignPeriodRole(finalPeriodValues[0], 'comparison');
    assignPeriodRole(finalPeriodValues[1], 'period');
  }

  return { data, periodValues: finalPeriodValues, periodRoleByLabel };
};
