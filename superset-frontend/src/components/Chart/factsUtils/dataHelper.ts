import { t } from '@superset-ui/core';
import {
  evaluateMathExpression,
  substituteVariables,
} from './calculateHelpers';
import {
  findKey,
  getKeyFromPrefixKey,
  getPrefixFromKey,
  groupByPeriods,
  filterDataByUsedFacts,
  formPeriods,
  JOIN_SYMBOL,
  addNullElementsToData,
  addNullKeysToData,
} from './simpleHelpers';
import { CoordinateKeys } from './types';

export const calculateColumnsValues = (
  data: any,
  formData: any,
  query: any,
  coordinateKeys: CoordinateKeys,
  facts: any = [],
  state: any,
) => {
  const dropNulls = formData.drop_nulls || false;

  if (dropNulls) {
    const start = performance.now();
    addNullKeysToData(data, query.colnames);
    const end = performance.now();
    console.log(`[addNullKeysToData] Time: ${end - start}ms`);
  }

  // Фильтруем данные, оставляя только ключи, используемые в формулах фактов
  // Это ускоряет обработку больших массивов данных

  const filteredData = filterDataByUsedFacts(data, facts, coordinateKeys);
  // список периодов текущего
  const groupByPeriod = formData.group_by_period || false;

  const { comparsionPeriodListValues, periodListValues } = formPeriods(
    query,
    groupByPeriod,
    false,
    Object.keys(data[0] || {}).includes(coordinateKeys.periodIdentifier),
  );

  // Оптимизация: создаем Set для быстрого поиска периодов O(1)
  const periodListSet = new Set(periodListValues);
  const comparsionPeriodListSet = new Set(comparsionPeriodListValues);

  // Создаем Map для быстрого поиска периода сравнения по текущему периоду
  const periodToComparisonMap = new Map<string, string>();
  periodListValues.forEach((period: string, index: number) => {
    if (comparsionPeriodListValues[index]) {
      periodToComparisonMap.set(period, comparsionPeriodListValues[index]);
    }
  });
  comparsionPeriodListValues.forEach((period: string, index: number) => {
    if (periodListValues[index]) {
      periodToComparisonMap.set(period, periodListValues[index]);
    }
  });

  const resultItems = {};

  const regularItems: typeof data = [];

  const hasTotalProductInSelectors =
    formData.selectedProducts?.includes(
      formData.selected100Products?.[0] || '',
    ) || false;
  const hasTotalMarketInSelectors =
    formData.selectedMarket?.includes(formData.selected100Markets?.[0] || '') ||
    false;

  const hidePrevInResult = formData.hide_prev_in_result || false;
  const needFullfill = formData.need_fullfill || false;
  const needTransferPrevToCur = formData.need_transfer_prev_to_cur || false;
  const dropPrevInTransfer = formData.drop_prev_in_transfer || false;
  const useGroupOnPeriods = formData.use_group_on_periods || false;
  const dropRegularProducts = formData.drop_regular_products || false;
  const applyPeviousData = formData.applyPeviousData || false;
  const dropPeriodIdentifier = formData.drop_period_identifier || false;
  // Блок для работы с others
  const othersType =
    formData.othersType || coordinateKeys.totalProductTotalMarket;
  const addOthersInResult = formData.addOthersInResult || false;
  const othersValue = addOthersInResult ? othersType : null;

  // Важно!!!! от сложного к простому чтобы в getPrefixFromKey не было бага с длинными ключами
  const postfixes = [
    coordinateKeys.totalProductTotalMarket,
    coordinateKeys.totalMarket,
    coordinateKeys.totalProduct,
  ];

  const showOnlyTpTm =
    dropRegularProducts &&
    formData.use_total_market &&
    formData.use_total_product;

  const showMarket = hasTotalMarketInSelectors || formData.use_total_market;
  const showProduct = hasTotalProductInSelectors || formData.use_total_product;

  const formDataApplied = {
    [coordinateKeys.totalProductTotalMarket]:
      (showMarket && showProduct) ||
      formData.use_total_product_total_market ||
      false,
    [coordinateKeys.totalMarket]:
      (!dropRegularProducts && hasTotalMarketInSelectors) ||
      (!showOnlyTpTm && formData.use_total_market) ||
      false,
    [coordinateKeys.totalProduct]:
      (!dropRegularProducts && hasTotalProductInSelectors) ||
      (!showOnlyTpTm && formData.use_total_product) ||
      false,
  };

  postfixes.forEach(postfix => {
    resultItems[postfix] = [];
  });

  // if (addNullData) {
  //   addNullElementsToData(
  //     filteredData,
  //     coordinateKeys,
  //     periodListSet,
  //     comparsionPeriodListSet,
  //     periodToComparisonMap,
  //   );
  // }

  // Дополнение текущего периода элементами из периода сравнения при отсутствии
  if (applyPeviousData) {
    // Карта существующих элементов текущего периода по координатам
    const currentItemsMap = new Map<string, any>();
    filteredData.forEach(inner => {
      const period = inner[coordinateKeys.period];
      if (periodListSet.has(period)) {
        const product = inner[coordinateKeys.product] || '';
        const market = inner[coordinateKeys.market] || '';
        currentItemsMap.set(`${product}|||${market}|||${period}`, inner);
      }
    });

    // Проходим по элементам периода сравнения
    const additions: any[] = [];
    filteredData.forEach(compItem => {
      const compPeriod = compItem[coordinateKeys.period];
      if (!comparsionPeriodListSet.has(compPeriod)) return;

      const targetPeriod = periodToComparisonMap.get(compPeriod);
      if (!targetPeriod) return;

      const product = compItem[coordinateKeys.product] || '';
      const market = compItem[coordinateKeys.market] || '';
      const targetKey = `${product}|||${market}|||${targetPeriod}`;

      if (!currentItemsMap.has(targetKey)) {
        // Клонируем и меняем период и суффиксы _CUR/_COMP местами
        const swapped: any = {};
        const appliedKeys: string[] = [];
        Object.keys(compItem).forEach(k => {
          const v = compItem[k];
          if (typeof k === 'string') {
            if (k.includes(coordinateKeys.periodTypes.current)) {
              const newKey = k.replace(
                coordinateKeys.periodTypes.current,
                coordinateKeys.periodTypes.previous,
              );
              swapped[newKey] = v;
            } else if (k.includes(coordinateKeys.periodTypes.previous)) {
              const newKey = k.replace(
                coordinateKeys.periodTypes.previous,
                coordinateKeys.periodTypes.current,
              );
              if (typeof v === 'number') {
                appliedKeys.push(newKey);
              }
              swapped[newKey] = v;
            } else {
              swapped[k] = v;
            }
          } else {
            swapped[k] = v;
          }
        });
        swapped[coordinateKeys.addedDataIndefier] = appliedKeys;
        swapped[coordinateKeys.period] = targetPeriod;
        additions.push(swapped);
        currentItemsMap.set(targetKey, swapped);
        // добавляем ключ по которому потом будем заменять значение группировки в новом элементе
        compItem.donor = targetKey;
      }
    });
    if (additions.length) {
      filteredData.push(...additions);
    }
  }

  // этап разбиения на обычные элементы или 100% элементы
  filteredData.forEach(item => {
    const filteredKeys = Object.keys(item)

      .flatMap((key: string) => {
        if (item[key] !== null && postfixes.some(px => key.includes(px))) {
          const idx = postfixes.findIndex(postfix => key.endsWith(postfix));
          return { value: key, idx };
        }
        return [];
      })
      // сначала всё с совпавшим постфиксом в порядке postfixes,
      // потом то, что не подошло ни к одному (idx === -1)
      .sort((a, b) => {
        if (a.idx === -1 && b.idx === -1) return 0;
        if (a.idx === -1) return 1;
        if (b.idx === -1) return -1;
        return a.idx - b.idx;
      })
      .map(item => item.value);
    if (filteredKeys.length) {
      const prefix = getPrefixFromKey(filteredKeys[0], postfixes);
      if (prefix) {
        resultItems[prefix].push(item);
      }
    }
    if (filteredKeys.length === 0) {
      regularItems.push(item);
    }
  });

  const findSimilarItem = (() => {
    // кешируем карты по postfix и ссылке на items, чтобы не строить их каждый вызов
    const postfixCache = new Map<string, WeakMap<any, Map<string, any>>>();

    return (items: any, item: any, postfix?: string, onlyPeriod?: boolean) => {
      const itemPeriod = item[coordinateKeys.period];
      const findingPeriod = periodToComparisonMap.get(itemPeriod);

      if (onlyPeriod) return findingPeriod;
      if (!findingPeriod || !items?.length) return undefined;

      const postfixKey = postfix || '__default__';
      let itemsCache = postfixCache.get(postfixKey);
      if (!itemsCache) {
        itemsCache = new WeakMap();
        postfixCache.set(postfixKey, itemsCache);
      }

      let itemsByPeriodMap = itemsCache.get(items);
      if (!itemsByPeriodMap) {
        itemsByPeriodMap = new Map<string, any>();
        items.forEach((inner_item: any) => {
          const period = inner_item[coordinateKeys.period];
          let mapKey = period;
          if (postfix === coordinateKeys.totalMarket) {
            mapKey = `${period}|||${inner_item[coordinateKeys.product]}`;
          } else if (postfix === coordinateKeys.totalProduct) {
            mapKey = `${period}|||${inner_item[coordinateKeys.market]}`;
          }
          if (!itemsByPeriodMap?.has(mapKey)) {
            itemsByPeriodMap?.set(mapKey, inner_item);
          }
        });
        itemsCache.set(items, itemsByPeriodMap);
      }

      if (postfix === coordinateKeys.totalProductTotalMarket) {
        return itemsByPeriodMap.get(findingPeriod);
      }
      if (postfix === coordinateKeys.totalMarket) {
        return itemsByPeriodMap.get(
          `${findingPeriod}|||${item[coordinateKeys.product]}`,
        );
      }
      if (postfix === coordinateKeys.totalProduct) {
        return itemsByPeriodMap.get(
          `${findingPeriod}|||${item[coordinateKeys.market]}`,
        );
      }
      return itemsByPeriodMap.get(findingPeriod);
    };
  })();

  // Оптимизация: создаем Map для элементов totalProductTotalMarket один раз
  const tpTmItems = resultItems[coordinateKeys.totalProductTotalMarket] || [];
  const tpTmMapByPeriod = new Map<string, any>();
  tpTmItems.forEach((inner_item: any) => {
    tpTmMapByPeriod.set(inner_item[coordinateKeys.period], inner_item);
  });

  // этап рассчета присвоения базовых показателей 100% элементам
  Object.entries(resultItems).forEach(([prefix, items]) => {
    (items as any[]).forEach((item: any) => {
      // Оптимизация: создаем Set ключей один раз для этого элемента
      const itemKeysSet = new Set(Object.keys(item));

      Object.keys(item).forEach(key_inner => {
        if (prefix === coordinateKeys.totalProductTotalMarket) {
          // для 100: прод и 100: маркет элементов забираем значение из базового элемента и раскидываем по всем ключам
          const key = getKeyFromPrefixKey(key_inner, postfixes);
          if (key && itemKeysSet.has(key) && item[key] == null) {
            item[key] = item[key_inner];
          }

          const totalKey = findKey(
            key_inner,
            prefix,
            postfixes,
            coordinateKeys,
          );

          if (totalKey) {
            const joinedKey = `${key}${totalKey}`;
            if (item[key_inner] == null) {
              item[key_inner] = item[joinedKey];
            }
          }
        } else {
          const key = getKeyFromPrefixKey(key_inner, postfixes);
          if (key && itemKeysSet.has(key) && item[key] == null) {
            item[key] = item[key_inner];
          }
          // Оптимизация: используем предварительно созданный Map
          const foundElemTpTm = tpTmMapByPeriod.get(
            item[coordinateKeys.period],
          );

          if (foundElemTpTm) {
            const totalKey = findKey(
              key_inner,
              prefix,
              postfixes,
              coordinateKeys,
            );

            if (totalKey) {
              const joinedKey = `${key}${totalKey}`;
              if (item[key_inner] == null) {
                item[key_inner] = foundElemTpTm[joinedKey];
              }
            }
          }
        }
      });
    });
  });
  if (needFullfill) {
    Object.entries(resultItems).forEach(([prefix, items]) => {
      (items as any[]).forEach((item: any) => {
        // refactor
        const foundSimilar = findSimilarItem(items, item, prefix);
        Object.keys(item).forEach((key: any) => {
          if (item[key] == null) {
            item[key] = foundSimilar?.[key] || null;
          }
        });
      });
    });
  }
  // Оптимизация: используем более легкое клонирование только если нужно
  // В большинстве случаев можно использовать ссылки, так как данные не мутируются напрямую
  const items100percent = resultItems; // Убрали глубокое клонирование - обычно не требуется

  // этап сбора итогового списка для рассчета всех фактов
  const allItems = [
    ...(dropRegularProducts ? [] : regularItems),
    ...Object.entries(resultItems)
      .map(([key, items]: [string, any[]]) =>
        formDataApplied[key]
          ? items.map(item => ({ ...item, factType: key }))
          : // Блок для работы с others (если ключ совпадает с othersValue то этот тип элементов мы все равно добавляем, но с флагом dropTempFact чтобы потом удалить)
            othersValue === key
            ? items.map(item => ({
                ...item,
                factType: key,
                dropTempFact: true,
              }))
            : [],
      )
      .flat(),
  ];

  // Оптимизация: создаем индексы для быстрого поиска элементов по периодам и координатам
  const items100percentMaps: Record<string, Map<string, any>> = {};
  Object.entries(items100percent).forEach(([postfix, items]: [string, any]) => {
    if (Array.isArray(items) && items.length) {
      const map = new Map<string, any>();
      items.forEach((inner_item: any) => {
        const period = inner_item[coordinateKeys.period];
        // Создаем ключ для поиска в зависимости от типа postfix
        let mapKey = period;
        if (postfix === coordinateKeys.totalMarket) {
          mapKey = `${period}|||${inner_item[coordinateKeys.product]}`;
        } else if (postfix === coordinateKeys.totalProduct) {
          mapKey = `${period}|||${inner_item[coordinateKeys.market]}`;
        }
        if (!map.has(mapKey) || needFullfill) {
          map.set(mapKey, inner_item);
        }
      });
      items100percentMaps[postfix] = map;
    }
  });

  // Оптимизация: создаем Map для поиска похожих элементов
  const dataMapForSimilar = needFullfill
    ? (() => {
        const map = new Map<string, any>();
        filteredData.forEach((item_inner: any) => {
          const period = item_inner[coordinateKeys.period];
          const product = item_inner[coordinateKeys.product];
          const market = item_inner[coordinateKeys.market];
          const key = `${period}|||${product || ''}|||${market || ''}`;
          map.set(key, item_inner);
        });
        return map;
      })()
    : null;

  //  этап подстановки фактов из 100х элементов в обычные элементы + перенос prev => cur
  allItems.forEach(item => {
    const itemKeys = Object.keys(item);
    const itemKeysSet = new Set(itemKeys);
    const hasProdTag = itemKeysSet.has(coordinateKeys.product);
    const hasMktTag = itemKeysSet.has(coordinateKeys.market);

    let foundSimilarItem: any;
    if (needFullfill && dataMapForSimilar) {
      const findingPeriod = findSimilarItem(
        data,
        item,
        coordinateKeys.totalProductTotalMarket,
        true,
      );
      const product = hasProdTag ? item[coordinateKeys.product] : '';
      const market = hasMktTag ? item[coordinateKeys.market] : '';
      const lookupKey = `${findingPeriod}|||${product}|||${market}`;
      foundSimilarItem = dataMapForSimilar.get(lookupKey);
    }

    itemKeys.forEach(key => {
      if (
        item[key] === null &&
        [
          coordinateKeys.periodTypes.previous,
          coordinateKeys.periodTypes.current,
        ].some(t => key.includes(t))
      ) {
        const postfix = getPrefixFromKey(key, postfixes);

        if (postfix) {
          const itemsMap = items100percentMaps[postfix];
          if (itemsMap) {
            let lookupKey: string;
            if (postfix === coordinateKeys.totalProductTotalMarket) {
              lookupKey = item[coordinateKeys.period];
            } else if (postfix === coordinateKeys.totalMarket) {
              lookupKey = `${item[coordinateKeys.period]}|||${
                item[coordinateKeys.product]
              }`;
            } else {
              lookupKey = `${item[coordinateKeys.period]}|||${
                item[coordinateKeys.market]
              }`;
            }

            const foundItem = itemsMap.get(lookupKey);
            if (foundItem) {
              if (needFullfill && foundItem[key]) {
                item[key] = foundItem[key];
              } else if (!needFullfill) {
                item[key] = foundItem[key];
              }
            }
          }
        } else if (needFullfill && foundSimilarItem) {
          item[key] = foundSimilarItem[key] || null;
        }
      }
    });

    if (
      needTransferPrevToCur &&
      comparsionPeriodListSet.has(item[coordinateKeys.period])
    ) {
      itemKeys.forEach(key => {
        const replacedKey = key?.replace(
          coordinateKeys.periodTypes.previous,
          coordinateKeys.periodTypes.current,
        );
        if (
          key.includes(coordinateKeys.periodTypes.previous) &&
          typeof item[key] === 'number' &&
          itemKeysSet.has(replacedKey)
        ) {
          item[replacedKey] = item[key];
          // if (dropPrevInTransfer) {
          //   item[key] = null;
          // }
        }
      });
    }
  });

  // Оптимизация: создаем Map для поиска похожих элементов по координатам
  const allItemsMapByCoords = useGroupOnPeriods
    ? (() => {
        const map = new Map<string, any>();
        allItems.forEach((inner_item: any) => {
          const product = inner_item[coordinateKeys.product];
          const market = inner_item[coordinateKeys.market];
          const period = inner_item[coordinateKeys.period];
          const key = `${product}|||${market}|||${period}`;
          map.set(key, inner_item);
        });
        return map;
      })()
    : null;

  // тут подставляем значения из текущего в предыдущий период если пустое
  // возможно дублирует 684 - 728
  if (useGroupOnPeriods && allItemsMapByCoords) {
    allItems.forEach(item => {
      if (periodListSet.has(item[coordinateKeys.period])) {
        const findingPeriod = findSimilarItem(
          filteredData,
          item,
          coordinateKeys.totalProductTotalMarket,
          true,
        );
        Object.keys(item).forEach(key => {
          if (item[key] === null) {
            const lookupKey = `${item[coordinateKeys.product]}|||${
              item[coordinateKeys.market]
            }|||${findingPeriod}`;
            const similarItem = allItemsMapByCoords.get(lookupKey);
            if (similarItem) {
              item[key] = similarItem[key];
            }
          }
        });
      }
    });
  }
  if (dropPeriodIdentifier) {
    allItems.forEach(item => {
      delete item[coordinateKeys.periodIdentifier];
      item[coordinateKeys.period] =
        item[coordinateKeys.period]?.split(JOIN_SYMBOL)?.[0] || '';
    });
  }

  let filteredItems = allItems;

  if (hidePrevInResult) {
    if (formData.useGroups && state.selectors?.groupsEnabled) {
      filteredItems.forEach(item => {
        if (comparsionPeriodListSet.has(item[coordinateKeys.period])) {
          item.needToDrop = true;
        }
      });
    } else {
      filteredItems = filteredItems.filter(
        item => !comparsionPeriodListSet.has(item[coordinateKeys.period]),
      );
    }
  }

  // добавлено автозаполнение нулями базовых фактов если их значение null
  if (!formData.show_null_facts) {
    filteredItems.forEach(el => {
      Object.keys(el).forEach(key => {
        if (
          el[key] === null &&
          (key.includes(coordinateKeys.periodTypes.current) ||
            key.includes(coordinateKeys.periodTypes.previous))
        ) {
          el[key] = 0;
        }
      });
    });
  }

  // Возвращаем данные и значение others удаляя временные элементы которые мы добавляли для others
  return {
    data: filteredItems.filter(item => !item.dropTempFact),
    othersValue: othersValue
      ? filteredItems.filter(item => item.factType === othersValue)
      : null,
  };
};

export const calculateFacts = (
  formedData: any,
  facts: any = [],
  state: any,
  showNullFacts = false,
) => {
  const showLogs = localStorage.getItem('facts_show_logs') || false;

  if (showLogs) {
    console.log('formed data', formedData);
  }

  if (!facts.length) return formedData;

  // Оптимизация: создаем Map для быстрого поиска externalCodes
  const externalCodesMap = new Map<string, any>();
  state?.customizeOptions?.externalCodes?.forEach((e: any) => {
    if (e.sdesc_ru) externalCodesMap.set(e.sdesc_ru, e);
    if (e.ext_code) externalCodesMap.set(e.ext_code, e);
  });

  // Оптимизация: предварительно обрабатываем факты и создаем массив для быстрой обработки
  const processedFacts = facts.flatMap((fact: any) => {
    if (fact.fact_formula) {
      const foundFact = externalCodesMap.get(fact.fact_name);
      return {
        formula: fact.fact_formula,
        resultKey: foundFact?.sdesc_ru || fact.fact_name,
      };
    }
    return [];
  });

  if (!processedFacts.length) return formedData;

  // Оптимизация: используем цикл for вместо map для лучшей производительности на больших массивах
  const dataLength = formedData.length;
  const calculatedData = new Array(dataLength);

  for (let i = 0; i < dataLength; i++) {
    const item = formedData[i];
    const fullItem: any = { ...item };

    // добавляем расчтетные факты
    for (let j = 0; j < processedFacts.length; j++) {
      const { formula, resultKey } = processedFacts[j];

      try {
        const readyFormula = substituteVariables(formula, item, showNullFacts);
        fullItem[resultKey] = evaluateMathExpression(readyFormula);
      } catch (error) {
        if (showLogs) {
          console.log('error calculating fact', resultKey, error);
        }
        // fullItem[resultKey] = showNullFacts ? null : 0;
        fullItem[resultKey] = null;
      }
    }

    calculatedData[i] = fullItem;
  }

  if (showLogs) {
    console.log('calculated data', calculatedData);
  }

  return calculatedData;
};
