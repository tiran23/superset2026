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
} from './simpleHelpers';
import { CoordinateKeys } from './types';

/**
 * Утилита для разбиения работы на части с передачей управления браузеру
 */
const yieldToBrowser = (): Promise<void> => {
  return new Promise(resolve => {
    setTimeout(resolve, 0);
  });
};

/**
 * Оптимизированная асинхронная версия calculateColumnsValues
 * Разбивает обработку на чанки для работы с большими массивами (200k+ элементов)
 */
export const calculateColumnsValuesAsync = async (
  data: any,
  formData: any,
  query: any,
  coordinateKeys: CoordinateKeys,
  options: {
    chunkSize?: number;
    yieldEvery?: number;
  } = {},
  facts: any = [],
): Promise<any> => {
  // мелкие чанки уменьшают время блокировки, более редкие yield снижают overhead
  const { chunkSize = 500, yieldEvery = 5000 } = options;

  // Фильтруем данные, оставляя только ключи, используемые в формулах фактов
  // Это ускоряет обработку больших массивов данных
  const filteredData = filterDataByUsedFacts(data, facts, coordinateKeys);

  const groupByPeriod = formData.group_by_period || false;
  const { comparsionPeriodListValues, periodListValues } = formPeriods(
    query,
    groupByPeriod,
    false,
    Object.keys(data[0] || {}).includes(coordinateKeys.periodIdentifier),
  );
  const useComparisonPeriodPrev = formData.use_comparison_period_prev || false;
  const hasPeriodIdentifier = Object.keys(data[0] || {}).includes(
    coordinateKeys.periodIdentifier,
  );
  const comparisonPeriodPrevRawValues = useComparisonPeriodPrev
    ? [...(query?.selected_period?.comparison_period_prev || [])]
    : [];
  const comparisonPeriodPrevListValues =
    groupByPeriod && comparisonPeriodPrevRawValues.length > 1
      ? ['comparison_period-1']
      : comparisonPeriodPrevRawValues;
  const comparisonPeriodPrevListWithIdentifier = hasPeriodIdentifier
    ? comparisonPeriodPrevListValues.map(
        (period: string) => `${period}${JOIN_SYMBOL}comparison_period_prev`,
      )
    : comparisonPeriodPrevListValues;

  // Оптимизация: создаем Set для быстрого поиска периодов O(1)
  const periodListSet = new Set(periodListValues);
  const comparsionPeriodListSet = new Set(comparsionPeriodListValues);
  const comparisonPeriodPrevListSet = new Set(
    comparisonPeriodPrevListWithIdentifier,
  );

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
  const periodToRelatedMap = new Map(periodToComparisonMap);
  const comparisonToPrevPeriodMap = new Map<string, string>();
  const comparisonPrevToComparisonMap = new Map<string, string>();

  if (useComparisonPeriodPrev) {
    comparsionPeriodListValues.forEach((period: string, index: number) => {
      const prevPeriod = comparisonPeriodPrevListWithIdentifier[index];
      if (prevPeriod) {
        periodToRelatedMap.set(period, prevPeriod);
        comparisonToPrevPeriodMap.set(period, prevPeriod);
      }
    });

    comparisonPeriodPrevListWithIdentifier.forEach(
      (period: string, index: number) => {
        const comparisonPeriod = comparsionPeriodListValues[index];
        if (comparisonPeriod) {
          periodToRelatedMap.set(period, comparisonPeriod);
          comparisonPrevToComparisonMap.set(period, comparisonPeriod);
        }
      },
    );
  }

  const resultItems: Record<string, any[]> = {};
  const regularItems: any[] = [];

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
  const formDataApplied = {
    [coordinateKeys.totalProductTotalMarket]:
      (hasTotalProductInSelectors && hasTotalMarketInSelectors) ||
      formData.use_total_product_total_market ||
      false,
    [coordinateKeys.totalMarket]:
      hasTotalMarketInSelectors || formData.use_total_market || false,
    [coordinateKeys.totalProduct]:
      hasTotalProductInSelectors || formData.use_total_product || false,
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
    const currentItemsMap = new Map<string, any>();
    for (const inner of filteredData) {
      const period = inner[coordinateKeys.period];
      if (periodListSet.has(period)) {
        const product = inner[coordinateKeys.product] || '';
        const market = inner[coordinateKeys.market] || '';
        currentItemsMap.set(`${product}|||${market}|||${period}`, inner);
      }
    }

    const additions: any[] = [];
    for (const compItem of filteredData) {
      const compPeriod = compItem[coordinateKeys.period];
      if (!comparsionPeriodListSet.has(compPeriod)) continue;
      const targetPeriod = periodToComparisonMap.get(compPeriod);
      if (!targetPeriod) continue;

      const product = compItem[coordinateKeys.product] || '';
      const market = compItem[coordinateKeys.market] || '';
      const targetKey = `${product}|||${market}|||${targetPeriod}`;

      if (!currentItemsMap.has(targetKey)) {
        const swapped: any = {};
        const appliedKeys: string[] = [];
        const keys = Object.keys(compItem);
        for (const k of keys) {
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
        }
        swapped[coordinateKeys.period] = targetPeriod;
        additions.push(swapped);
        currentItemsMap.set(targetKey, swapped);
      }
    }

    if (additions.length) {
      filteredData.push(...additions);
    }
  }

  // Оптимизация: разбиваем обработку на чанки
  // этап разбиения на обычные элементы или 100% элементы
  for (let i = 0; i < filteredData.length; i += chunkSize) {
    const chunk = filteredData.slice(i, i + chunkSize);

    for (const item of chunk) {
      const filteredKeys = Object.keys(item)
        .flatMap((key: string) => {
          if (item[key] !== null && postfixes.some(px => key.includes(px))) {
            const idx = postfixes.findIndex(postfix => key.endsWith(postfix));
            return { value: key, idx };
          }
          return [];
        })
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
          continue;
        }
      }

      regularItems.push(item);
    }

    // Передаем управление браузеру после каждого чанка
    if ((i + chunkSize) % yieldEvery === 0 || i + chunkSize >= data.length) {
      await yieldToBrowser();
    }
  }

  const findSimilarItem = (() => {
    // кешируем карты по postfix и ссылке на items, чтобы не строить их каждый вызов
    const postfixCache = new Map<string, WeakMap<any, Map<string, any>>>();

    return (items: any, item: any, postfix?: string, onlyPeriod?: boolean) => {
      const itemPeriod = item[coordinateKeys.period];
      const findingPeriod = periodToRelatedMap.get(itemPeriod);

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
          if (period === findingPeriod) {
            let mapKey = period;
            if (postfix === coordinateKeys.totalMarket) {
              mapKey = `${period}|||${inner_item[coordinateKeys.product]}`;
            } else if (postfix === coordinateKeys.totalProduct) {
              mapKey = `${period}|||${inner_item[coordinateKeys.market]}`;
            }
            if (!itemsByPeriodMap.has(mapKey)) {
              itemsByPeriodMap.set(mapKey, inner_item);
            }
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
  // Обрабатываем чанками
  const resultItemsEntries = Object.entries(resultItems);
  for (let i = 0; i < resultItemsEntries.length; i++) {
    const [prefix, items] = resultItemsEntries[i];

    for (let j = 0; j < (items as any[]).length; j += chunkSize) {
      const itemsChunk = (items as any[]).slice(j, j + chunkSize);

      for (const item of itemsChunk) {
        // Оптимизация: создаем Set ключей один раз для этого элемента
        const itemKeysSet = new Set(Object.keys(item));

        for (const key_inner of Object.keys(item)) {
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
        }
      }

      // Передаем управление после каждого чанка
      if ((j + chunkSize) % yieldEvery === 0 || j + chunkSize >= items.length) {
        await yieldToBrowser();
      }
    }
  }

  if (needFullfill) {
    for (const [prefix, items] of Object.entries(resultItems)) {
      for (let i = 0; i < (items as any[]).length; i += chunkSize) {
        const itemsChunk = (items as any[]).slice(i, i + chunkSize);

        for (const item of itemsChunk) {
          const foundSimilar = findSimilarItem(items, item, prefix);
          const itemKeys = Object.keys(item);
          for (const key of itemKeys) {
            if (item[key] == null) {
              item[key] = foundSimilar?.[key] || null;
            }
          }
        }

        if (
          (i + chunkSize) % yieldEvery === 0 ||
          i + chunkSize >= items.length
        ) {
          await yieldToBrowser();
        }
      }
    }
  }

  const items100percent = resultItems;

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
  for (const [postfix, items] of Object.entries(items100percent)) {
    if (Array.isArray(items) && items.length) {
      const map = new Map<string, any>();
      for (const inner_item of items) {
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
      }
      items100percentMaps[postfix] = map;
    }
  }

  // Оптимизация: создаем Map для поиска похожих элементов
  const needDataMapForSimilar =
    needFullfill || (needTransferPrevToCur && useComparisonPeriodPrev);
  const dataMapForSimilar = needDataMapForSimilar
    ? (() => {
        const map = new Map<string, any>();
        for (const item_inner of filteredData) {
          const period = item_inner[coordinateKeys.period];
          const product = item_inner[coordinateKeys.product];
          const market = item_inner[coordinateKeys.market];
          const key = `${period}|||${product || ''}|||${market || ''}`;
          map.set(key, item_inner);
        }
        return map;
      })()
    : null;

  //  этап подстановки фактов из 100х элементов в обычные элементы + перенос prev=>cur
  // объединен в один проход по чанкам для уменьшения количества обходов
  for (let i = 0; i < allItems.length; i += chunkSize) {
    const chunk = allItems.slice(i, i + chunkSize);

    for (const item of chunk) {
      const itemKeys = Object.keys(item);
      const itemKeysSet = new Set(itemKeys);
      const hasProdTag = itemKeysSet.has(coordinateKeys.product);
      const hasMktTag = itemKeysSet.has(coordinateKeys.market);

      let foundSimilarItem: any;
      if (needFullfill && dataMapForSimilar) {
        const findingPeriod = findSimilarItem(
          filteredData,
          item,
          coordinateKeys.totalProductTotalMarket,
          true,
        );
        const product = hasProdTag ? item[coordinateKeys.product] : '';
        const market = hasMktTag ? item[coordinateKeys.market] : '';
        const lookupKey = `${findingPeriod}|||${product}|||${market}`;
        foundSimilarItem = dataMapForSimilar.get(lookupKey);
      }

      for (const key of itemKeys) {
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
      }

      if (
        needTransferPrevToCur &&
        (comparsionPeriodListSet.has(item[coordinateKeys.period]) ||
          comparisonPeriodPrevListSet.has(item[coordinateKeys.period]))
      ) {
        const itemPeriod = item[coordinateKeys.period];
        const transferCompPeriod = comparisonToPrevPeriodMap.get(itemPeriod);
        const transferPrevPeriod =
          comparisonPrevToComparisonMap.get(itemPeriod);
        const transferPeriod = transferCompPeriod || transferPrevPeriod;
        const shouldReplacePreviousFromTransfer = Boolean(transferCompPeriod);
        const transferProduct = hasProdTag ? item[coordinateKeys.product] : '';
        const transferMarket = hasMktTag ? item[coordinateKeys.market] : '';
        const transferLookupKey = `${transferPeriod}|||${transferProduct}|||${transferMarket}`;
        const transferItem = transferPeriod
          ? dataMapForSimilar?.get(transferLookupKey)
          : null;

        for (const key of itemKeys) {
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
            if (
              useComparisonPeriodPrev &&
              shouldReplacePreviousFromTransfer &&
              transferItem &&
              itemKeysSet.has(key) &&
              Object.prototype.hasOwnProperty.call(transferItem, key)
            ) {
              item[key] = transferItem[key];
            }
            if (dropPrevInTransfer) {
              item[key] = null;
            }
          }
        }
      }
    }

    if (
      (i + chunkSize) % yieldEvery === 0 ||
      i + chunkSize >= allItems.length
    ) {
      await yieldToBrowser();
    }
  }

  // Оптимизация: создаем Map для поиска похожих элементов по координатам
  const allItemsMapByCoords = useGroupOnPeriods
    ? (() => {
        const map = new Map<string, any>();
        for (const inner_item of allItems) {
          const product = inner_item[coordinateKeys.product];
          const market = inner_item[coordinateKeys.market];
          const period = inner_item[coordinateKeys.period];
          const key = `${product}|||${market}|||${period}`;
          map.set(key, inner_item);
        }
        return map;
      })()
    : null;

  // тут подставляем значения из текущего в предыдущий период если пустое
  if (useGroupOnPeriods && allItemsMapByCoords) {
    for (let i = 0; i < allItems.length; i += chunkSize) {
      const chunk = allItems.slice(i, i + chunkSize);

      for (const item of chunk) {
        if (periodListSet.has(item[coordinateKeys.period])) {
          const findingPeriod = findSimilarItem(
            filteredData,
            item,
            coordinateKeys.totalProductTotalMarket,
            true,
          );
          const itemKeys = Object.keys(item);
          for (const key of itemKeys) {
            if (item[key] === null) {
              const lookupKey = `${item[coordinateKeys.product]}|||${
                item[coordinateKeys.market]
              }|||${findingPeriod}`;
              const similarItem = allItemsMapByCoords.get(lookupKey);
              if (similarItem) {
                item[key] = similarItem[key];
              }
            }
          }
        }
      }

      if (
        (i + chunkSize) % yieldEvery === 0 ||
        i + chunkSize >= allItems.length
      ) {
        await yieldToBrowser();
      }
    }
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
    filteredItems = filteredItems.filter(
      item => !comparsionPeriodListSet.has(item[coordinateKeys.period]),
    );
  }

  // Возвращаем данные и значение others удаляя временные элементы которые мы добавляли для others
  return {
    data: filteredItems.filter(item => !item.dropTempFact),
    othersValue: othersValue
      ? filteredItems.filter(item => item.factType === othersValue)
      : null,
  };
};
