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
  fillMissingSelectorRows,
} from './simpleHelpers';
import { CoordinateKeys } from './types';
import { MOCK_DATA_WITH_COMPARISON_PERIOD_PREV } from './mocks';

export const calculateColumnsValues = (
  data: any,
  formData: any,
  query: any,
  coordinateKeys: CoordinateKeys,
  facts: any = [],
  state: any,
) => {
  // Флаг: нужно ли заранее добавить в строки отсутствующие колонки (с null),
  // чтобы дальше не падала логика, которая ожидает ключи в каждом элементе.
  const dropNulls = formData.drop_nulls || false;

  if (dropNulls) {
    const start = performance.now();
    addNullKeysToData(data, query.colnames);
    const end = performance.now();
    console.log(`[addNullKeysToData] Time: ${end - start}ms`);
  }

  // Восстанавливаем отсутствующие комбинации product/market/period из селекторов
  // (с 0 в "своём" слоте фактов), чтобы они отображались на чарте.
  if (formData.fill_missing_selector_rows) {
    const start = performance.now();
    fillMissingSelectorRows(data, formData, query, coordinateKeys, state);
    const end = performance.now();
    console.log(`[fillMissingSelectorRows] Time: ${end - start}ms`);
  }

  // Оставляем в данных только нужные поля из формул фактов.
  // Это заметно ускоряет дальнейшие проходы по большим массивам.
  const filteredData = filterDataByUsedFacts(data, facts, coordinateKeys);

  // Режим, в котором периоды могут схлопываться до технических значений
  // ('period', 'comparison_period'), если пользователь группирует по периоду.
  const groupByPeriod = formData.group_by_period || false;

  // Базовые списки: текущий период и период сравнения.
  const {
    comparsionPeriodListValues,
    periodListValues,
    comparisonPeriodPrevListValues,
  } = formPeriods(
    query,
    groupByPeriod,
    false,
    Object.keys(data[0] || {}).includes(coordinateKeys.periodIdentifier),
  );

  // Новый режим с "comparison_period_prev" (период сравнения-1).
  // Если флаг выключен - логика ниже не активируется.
  const useComparisonPeriodPrev = formData.use_comparison_period_prev || false;
  const hasPeriodIdentifier = Object.keys(data[0] || {}).includes(
    coordinateKeys.periodIdentifier,
  );

  // formPeriods уже добавляет идентификатор к comparison_period_prev, повторно добавлять не нужно
  const comparisonPeriodPrevListWithIdentifier = comparisonPeriodPrevListValues;

  // Sets нужны для быстрых проверок "принадлежит ли строка периоду X" за O(1).
  const periodListSet = new Set(periodListValues);
  const comparsionPeriodListSet = new Set(comparsionPeriodListValues);
  const comparisonPeriodPrevListSet = new Set(
    comparisonPeriodPrevListWithIdentifier,
  );

  // Карта соответствий периодов "в обе стороны":
  // period -> comparison_period и comparison_period -> period.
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

  // Если включен comparison_period_prev, перестраиваем "соседние" связи:
  // comparison_period <-> comparison_period_prev.
  // Это используется там, где нужно брать "похожую строку" из соседнего периода.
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
          // periodToRelatedMap.set(period, period);
          // console.log(period, comparisonPeriod);
          comparisonPrevToComparisonMap.set(period, period);
        }
      },
    );
  }

  const resultItems = {};

  // Сюда складываем "обычные" строки (не 100% market/product/tp_tm).
  const regularItems: typeof data = [];

  const hasTotalProductInSelectors =
    formData.selectedProducts?.includes(
      formData.selected100Products?.[0] || '',
    ) || false;
  const hasTotalMarketInSelectors =
    formData.selectedMarket?.includes(formData.selected100Markets?.[0] || '') ||
    false;

  // Ниже набор пользовательских флагов, которые включают/отключают этапы
  // трансформации. Храним их в локальных константах для читаемости.
  const hidePrevInResult = formData.hide_prev_in_result || false;
  const hideComparisonPrevInResult =
    formData.hide_comparison_prev_in_result || false;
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

  // Порядок важен: сначала самый длинный постфикс.
  // Иначе getPrefixFromKey может ошибиться на пересекающихся суффиксах.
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

  // Решаем, какие "тоталы" должны попасть в итоговую выдачу.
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

  // Под каждый тип тотала заранее создаем массив.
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

  // Если включено applyPeviousData:
  // 1) ищем отсутствующие строки текущего периода,
  // 2) достраиваем их из comparison_period,
  // 3) при этом меняем _CUR <-> _COMP, чтобы значения оказались в правильных полях.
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

    // Проходим только по строкам comparison_period и пытаемся создать "доноров"
    // для отсутствующих строк текущего периода.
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
        // Создаем новую строку и меняем _CUR/_COMP местами.
        // Это нужно, т.к. строка переедет в другой период.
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

  // Делим все строки на 2 группы:
  // - строки с постфиксами тоталов (TP/TM/TP_TM),
  // - обычные строки (regularItems).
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
    // Локальный "поисковик похожей строки":
    // по текущей строке находит соответствующую строку из соседнего периода.
    // Внутри кешируем индексы, чтобы не пересобирать Map на каждом вызове.
    const postfixCache = new Map<string, WeakMap<any, Map<string, any>>>();

    return (items: any, item: any, postfix?: string, onlyPeriod?: boolean) => {
      const itemPeriod = item[coordinateKeys.period];
      const findingPeriod = periodToRelatedMap.get(itemPeriod);

      // Режим только для получения имени "соседнего" периода.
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

  // Быстрый доступ к TP_TM строкам по периоду.
  // Нужен на этапе заполнения null-ов в totalProduct/totalMarket строках.
  const tpTmItems = resultItems[coordinateKeys.totalProductTotalMarket] || [];
  const tpTmMapByPeriod = new Map<string, any>();
  tpTmItems.forEach((inner_item: any) => {
    tpTmMapByPeriod.set(inner_item[coordinateKeys.period], inner_item);
  });

  // Заполняем значения в 100%-строках:
  // - если есть базовое значение, переносим его в парный ключ,
  // - если нет, пробуем взять из TP_TM строки того же периода.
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
  // Дополнительное "дозаполнение": если в строке остались null,
  // берем их из похожей строки соседнего периода.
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
  // Здесь оставляем ссылку на resultItems.
  // Клонирование не делаем, чтобы не раздувать память.
  const items100percent = resultItems; // Убрали глубокое клонирование - обычно не требуется

  // Формируем общий набор строк:
  // - regularItems (если не скрыты),
  // - 100%-строки, которые пользователь разрешил показывать,
  // - временные строки others (потом удалим из data, но вернем отдельно).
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

  // Индексы 100%-строк для быстрого поиска "донора" по периоду/координатам.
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

  // Индекс всех строк по (period, product, market), нужен для:
  // - needFullfill,
  // - логики transfer prev -> cur в режиме comparison_period_prev.
  const needDataMapForSimilar =
    needFullfill || (needTransferPrevToCur && useComparisonPeriodPrev);
  const dataMapForSimilar = needDataMapForSimilar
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

  // Главный проход по итоговым строкам:
  // 1) подставляем пропущенные значения из 100%-строк,
  // 2) при needTransferPrevToCur копируем _COMP -> _CUR,
  // 3) в режиме comparison_period_prev для comparison_period
  //    подменяем _COMP значениями из comparison_period_prev.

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
    // Перенос "_COMP -> _CUR" делаем только для строк периодов сравнения.
    if (
      needTransferPrevToCur &&
      (comparsionPeriodListSet.has(item[coordinateKeys.period]) ||
        comparisonPeriodPrevListSet.has(item[coordinateKeys.period]))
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
  // если включен useComparisonPeriodPrev, то переносим значения из comparison_period_prev в comparison_period
  if (useComparisonPeriodPrev) {
    allItems.forEach(item => {
      if (
        needTransferPrevToCur &&
        comparsionPeriodListSet.has(item[coordinateKeys.period])
      ) {
        const itemKeys = Object.keys(item);
        const itemKeysSet = new Set(itemKeys);
        const hasProdTag = itemKeysSet.has(coordinateKeys.product);
        const hasMktTag = itemKeysSet.has(coordinateKeys.market);
        const itemPeriod = item[coordinateKeys.period];
        const transferCompPeriod = comparisonToPrevPeriodMap.get(itemPeriod);
        const transferPrevPeriod =
          comparisonPrevToComparisonMap.get(itemPeriod);
        const transferPeriod = transferCompPeriod || transferPrevPeriod;
        const transferProduct = hasProdTag ? item[coordinateKeys.product] : '';
        const transferMarket = hasMktTag ? item[coordinateKeys.market] : '';
        const transferLookupKey = `${transferPeriod}|||${transferProduct}|||${transferMarket}`;
        const transferItem = transferPeriod
          ? dataMapForSimilar?.get(transferLookupKey)
          : null;
        if (transferItem) {
          itemKeys.forEach(key => {
            if (
              key.includes(coordinateKeys.periodTypes.previous) &&
              typeof transferItem[key] === 'number'
            ) {
              item[key] = transferItem[key];
            }
          });
        }
      }
    });
  }

  // Индекс для режима группировки по периодам:
  // по (product, market, period) ищем строку-донора.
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

  // Если включен useGroupOnPeriods, дозаполняем null-значения
  // значениями из связанного периода по тем же координатам.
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
  // filteredItems - финальный список перед возвратом.
  let filteredItems = allItems;

  // Скрываем comparison_period строки из выдачи, если включен флаг.
  // В режиме групп помечаем needToDrop, чтобы не сломать групповую логику.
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

  // Если период сравнения не скрыт, убираем его копии недель, которые уже есть в текущем периоде.
  // Бэк присылает пересекающиеся недели (W33-W35) дважды: с типом period и comparison_period.
  const periodNamesSet = new Set(
    periodListValues.map((period: string) => period.split(JOIN_SYMBOL)[0]),
  );
  const comparisonCopyListSet = new Set(
    comparsionPeriodListValues.filter((period: string) =>
      periodNamesSet.has(period.split(JOIN_SYMBOL)[0]),
    ),
  );
  if (!hidePrevInResult && hasPeriodIdentifier) {
    if (formData.useGroups && state.selectors?.groupsEnabled) {
      filteredItems.forEach(item => {
        if (comparisonCopyListSet.has(item[coordinateKeys.period])) {
          item.needToDrop = true;
        }
      });
    } else {
      filteredItems = filteredItems.filter(
        item => !comparisonCopyListSet.has(item[coordinateKeys.period]),
      );
    }
  }

  // Скрываем comparison_period_prev строки из выдачи, если включен флаг.
  if (hideComparisonPrevInResult) {
    // Без метки роли одна неделя может одновременно входить в несколько периодов.
    const onlyComparisonPrev = (period: string) =>
      comparisonPeriodPrevListSet.has(period) &&
      !periodListSet.has(period) &&
      !comparsionPeriodListSet.has(period);
    if (formData.useGroups && state.selectors?.groupsEnabled) {
      filteredItems.forEach(item => {
        if (onlyComparisonPrev(item[coordinateKeys.period])) {
          item.needToDrop = true;
        }
      });
    } else {
      filteredItems = filteredItems.filter(
        item => !onlyComparisonPrev(item[coordinateKeys.period]),
      );
    }
  }
  // Сначала фильтруем строки по роли периода, затем убираем её из подписи.
  if (dropPeriodIdentifier) {
    filteredItems.forEach(item => {
      delete item[coordinateKeys.periodIdentifier];
      item[coordinateKeys.period] =
        item[coordinateKeys.period]?.split(JOIN_SYMBOL)?.[0] || '';
    });
  }

  // Если "показывать null-факты" выключено - заменяем null на 0
  // только в ключах периодных значений (_CUR/_COMP).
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

  // Возвращаем:
  // - data: основной результат без временных others-строк,
  // - othersValue: отдельный набор others, если он включен.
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
