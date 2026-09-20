import { useSelector } from 'react-redux';
import { Key, useEffect, useMemo, useState } from 'react';
import { DataNode } from 'antd/lib/tree';
import { SupersetClient } from '@superset-ui/core';
import { RootState } from 'src/dashboard/types';
import { prepareTreeItems } from './utils';
import { RatingData } from './types';
import { MARKET_TYPE } from './const';
import { selectorType } from '../../constants';
import { transformMarkets } from '../../FilterBar/utils';
import { buildBasicProductKey } from '../SelectorModals/ProductModal/ProductConstructorModal/utils';

interface UseRatingReturn {
  ratedProducts: Array<DataNode & { checked: boolean }>;
  marketDictOptions: any[];
  periodDictOptions: any[];
  loadAndSetProducts: (
    o: RatingData,
    chosenItems: any[],
    selectionItems: any,
    mode: 'basic' | 'advanced',
  ) => void;
  checkProduct: (key?: string) => void;
  clearRatedProducts: () => void;
  loading: boolean;
  avaliableCount: number;
  isAdded: (product: { key?: Key }) => boolean;
}

export const useRating = (
  chosenItemsLength?: number,
  // When building a custom product the constructor quantity limit does not apply
  unlimited = false,
  // Ключи продуктов, которые уже лежат в выборке конструктора
  addedProductKeys: string[] = [],
): UseRatingReturn => {
  const addedKeysSet = useMemo(
    () => new Set(addedProductKeys),
    [addedProductKeys],
  );
  const isAdded = (product: { key?: Key }) =>
    addedKeysSet.has(String(product.key));

  const { dictOptions } = useSelector(
    state => state.selectors?.selectors?.product,
  );
  const {
    orders: { selectedValue: selectedOrder },
  } = useSelector((state: RootState) => state.orders);

  const products = prepareTreeItems(
    Array.isArray(dictOptions) ? dictOptions : [],
  );

  const { options: tempPeriodDictOptions } = useSelector(
    state => state.selectors?.selectors?.period,
  );

  const { dictOptions: tempMarketDictOptions } = useSelector(
    state => state.selectors?.selectors?.[MARKET_TYPE],
  );

  const { constructorQuantity, options } = useSelector(
    state => state.selectors?.selectors.product,
  );
  const p = useSelector(state => state.selectors?.selectors.product);

  const [ratedProducts, setRatedProducts] = useState<
    Array<DataNode & { checked: boolean }>
  >([]);

  const [loading, setLoading] = useState(false);

  const [avaliableCount, setAvaliableCount] = useState(
    (constructorQuantity || 0) - (chosenItemsLength || 0) || 0,
  );

  const [periodDictOptions, setPeriodDictOptions] = useState<any[]>([]);

  const [marketDictOptions, setMarketDictOptions] = useState<any[]>([]);

  const rlsRestriction = selectedOrder
    ? { column: 'order_id', value: selectedOrder.value }
    : {};

  const loadAndSetProducts = async (
    options: RatingData,
    chosenItems: any[],
    selectionItems: any,
    mode: 'basic' | 'advanced',
  ) => {
    setLoading(true);

    try {
      const response = await SupersetClient.post({
        endpoint: `/api/v1/chart/raiting`,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          count_product: +options.count,
          fact: options.measure,
          indicator: options.quality,
          selected_market: options.marketKey,
          selected_period: options.periodKey,
          rls_restriction: rlsRestriction,
          selected_options: selectionItems,
          mode,
        }),
      });
      const data = await response.json.result;
      // console.log('rating data', data);

      // SupersetClient.post({
      //   endpoint: `/api/v1/chart/raiting_debug`,
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify({
      //     count_product: +options.count,
      //     fact: options.measure,
      //     indicator: options.quality,
      //     selected_market: options.marketKey,
      //     selected_period: options.periodKey,
      //     selected_product_hierarchy: {
      //       start_product_tag: selectionItems.start_product_tag,
      //       hierarhy: selectionItems.hierarhy,
      //     },
      //     rls_restriction: rlsRestriction,
      //     selected_options: selectionItems,
      //     mode,
      //   }),
      // });

      const type = selectionItems?.hierarhy?.find(s => s.selected)?.name;
      const typeIndex =
        selectionItems?.hierarhy?.map((s: any) => s.name)?.indexOf(type) || 0;

      if (Array.isArray(data)) {
        const limit = unlimited ? data.length : avaliableCount;
        if (unlimited) {
          setAvaliableCount(data.length);
        }
        const items = data.map(d =>
          mode === 'basic'
            ? {
                key: buildBasicProductKey(
                  selectionItems.hierarhy_id,
                  d.containedProducts,
                ),
                title: d.containedProducts?.map(el => el.name).join(' '),
                fullTitle: d.containedProducts?.map(el => el.name).join(' '),
                productMode: 'basic',
                hierarchyId: selectionItems.hierarhy_id,
                type,
                level:
                  d.containedProducts[d.containedProducts?.length - 1]?.level,
                containedProducts: d.containedProducts,
              }
            : {
                key: d.prod_tag,
                title: d.prod_name,
                productMode: 'advanced',
                hierarchyId: selectionItems.hierarhy_id,
                type,
                level: typeIndex + 1,
                fullTitle: d.prod_name,
              },
        );
        // Галки получают первые N продуктов, которых ещё нет в выборке
        let slotsTaken = 0;
        setRatedProducts(
          items.map(item => {
            const checked = !isAdded(item) && slotsTaken < limit;
            if (checked) slotsTaken += 1;
            return { ...item, checked };
          }),
        );
      }

      return response.json.result;
    } catch (e) {
      // setRatedProducts(
      //   products
      //     .filter((_, i) => i < +options.count)
      //     .map((el, i) => ({
      //       key: el.value,
      //       title: el.label,
      //       fullTitle: el.label,
      //       checked: i < avaliableCount ? true : false,
      //     })),
      // );
    } finally {
      setLoading(false);
    }
  };

  // Уже добавленные в выборку продукты не переключаются и не занимают лимит
  const checkProduct = (key?: string) => {
    if (key) {
      return setRatedProducts(prev => {
        const target = prev.find(el => el.key === key);
        if (!target || isAdded(target)) return prev;

        const noItemsLeft =
          prev.filter(e => e.checked && !isAdded(e)).length >= avaliableCount;

        return prev.map(el =>
          el.key === key
            ? { ...el, checked: noItemsLeft ? false : !el.checked }
            : el,
        );
      });
    }
    return setRatedProducts(prev => {
      const available = prev.filter(e => !isAdded(e));
      const allSelected =
        available.length > 0 && available.every(e => e.checked);

      let slotsTaken = 0;
      return prev.map(e => {
        if (isAdded(e)) return { ...e, checked: false };
        const checked = !allSelected && slotsTaken < avaliableCount;
        if (checked) slotsTaken += 1;
        return { ...e, checked };
      });
    });
  };

  // Reload market/period options whenever the selected order changes
  useEffect(() => {
    if (tempMarketDictOptions?.length && tempPeriodDictOptions?.length) {
      setMarketDictOptions(tempMarketDictOptions);
      setPeriodDictOptions(tempPeriodDictOptions);
    } else {
      SupersetClient.post({
        endpoint: '/api/v1/chart/check_selectors',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectors: ['Market', 'Period'],
          rls_restriction: rlsRestriction,
        }),
      }).then(res => {
        res.json?.selectors?.forEach((el: any) => {
          if (el.type_selector === selectorType.period) {
            const readyPeriods = el.avaliable_periods?.map((option: any) => ({
              ...option,
              isNotActive: !option.available,
            }));
            Array.isArray(readyPeriods) && setPeriodDictOptions(readyPeriods);
          }
          if (el.type_selector === selectorType.market) {
            const readyMarkets = transformMarkets(el.available_markets);
            Array.isArray(readyMarkets) && setMarketDictOptions(readyMarkets);
          }
        });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrder?.value, tempMarketDictOptions, tempPeriodDictOptions]);

  useEffect(() => {
    if (unlimited) return;
    setAvaliableCount((constructorQuantity || 0) - (chosenItemsLength || 0));
  }, [constructorQuantity, options, chosenItemsLength, unlimited]);

  const clearRatedProducts = () => setRatedProducts([]);

  return {
    ratedProducts,
    loadAndSetProducts,
    checkProduct,
    clearRatedProducts,
    loading,
    avaliableCount,
    periodDictOptions,
    marketDictOptions,
    isAdded,
  };
};
