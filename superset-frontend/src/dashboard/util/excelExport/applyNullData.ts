/**
 * Дополнение данных нулевыми строками для выгрузки сводной таблицы.
 *
 * ВНИМАНИЕ: копия блока addNullData из
 * plugins/plugin-chart-custom-pivot-table/src/plugin/transformProps.ts.
 * График дополняет данные при отрисовке, выгрузка забирает их раньше -
 * поэтому без этой копии в файле не будет строк, которые видны на экране.
 * При правках логики на графике те же правки нужны здесь.
 */
import { DataRecord, formatFulldesc } from '@superset-ui/core';

type NullDataOptions = {
  formData: Record<string, any>;
  selectedMarkets100: string[];
};

const labelOf = (item: any): string =>
  (typeof item === 'object' ? item?.label : item) ?? '';

export function applyNullData(
  data: DataRecord[],
  { formData, selectedMarkets100 }: NullDataOptions,
): DataRecord[] {
  if (!data?.length) {
    return data;
  }

  const coordinateKeys = {
    product: labelOf(formData.groupbyRows?.[0]) || 'prod_tag',
    market: labelOf(formData.groupbyColumns?.[0]) || 'mkt_tag',
  };

  const showProductAttributeColumns = Boolean(
    formData.showProductAttributeColumns ??
      formData.show_product_attribute_columns,
  );
  const levels =
    formData.additionalProductLevels ?? formData.additional_product_levels;
  const additionalProductLevels: string[] = Array.isArray(levels) ? levels : [];
  // плавающие характеристики приходят отдельным списком, но ведут себя так же
  const softChars =
    formData.additionalSoftChars ?? formData.additional_soft_chars;
  const additionalSoftChars: string[] = Array.isArray(softChars) ? softChars : [];

  const currentItemsMap = new Map<string, true>();
  const keys = Object.keys(data[0]);
  const attributeKeys = showProductAttributeColumns
    ? [...additionalProductLevels, ...additionalSoftChars].filter(level =>
        keys.includes(level),
      )
    : [];
  const zeroItemBase = Object.fromEntries(
    keys
      .filter(
        key =>
          key !== coordinateKeys.market &&
          key !== coordinateKeys.product &&
          !attributeKeys.includes(key),
      )
      .map(key => [key, 0]),
  );

  const selectedMarket100Name = selectedMarkets100?.[0];

  const productsIn100Market = new Set<unknown>();
  const selectedMarkets = new Set<unknown>();
  const productAttributes = new Map<unknown, DataRecord>();

  data.forEach((inner: DataRecord) => {
    const product = inner[coordinateKeys.product] || '';
    const market = inner[coordinateKeys.market] || '';
    currentItemsMap.set(`${product}|||${market}`, true);

    if (attributeKeys.length && !productAttributes.has(product)) {
      productAttributes.set(
        product,
        Object.fromEntries(attributeKeys.map(level => [level, inner[level]])),
      );
    }

    if (
      selectedMarket100Name &&
      formatFulldesc(String(market)) === selectedMarket100Name
    ) {
      productsIn100Market.add(product);
      return;
    }

    selectedMarkets.add(market);
  });

  const additions: DataRecord[] = [];
  selectedMarkets.forEach(market => {
    productsIn100Market.forEach(product => {
      const compositeKey = `${product}|||${market}`;
      if (!currentItemsMap.has(compositeKey)) {
        currentItemsMap.set(compositeKey, true);
        additions.push({
          [coordinateKeys.product]: product,
          [coordinateKeys.market]: market,
          ...zeroItemBase,
          ...(productAttributes.get(product) ?? {}),
        } as DataRecord);
      }
    });
  });

  // оригинал дописывает строки в исходный массив, мы возвращаем новый:
  // ответ чарта используется дальше для подписей оценочных фактов
  return additions.length ? [...data, ...additions] : data;
}

function selectedMarkets100From(stateForExcel: any): string[] {
  const selectorsState = stateForExcel?.selectors;
  const marketAll =
    selectorsState?.selectors?.marketAll ?? selectorsState?.marketAll;
  const options = marketAll?.selectedOptions;

  return (Array.isArray(options) ? options : [options])
    .map((option: any) => option?.label)
    .filter(Boolean);
}

/**
 * Дополняет ответ чарта нулевыми строками перед отправкой на выгрузку.
 * Для остальных визуализаций и при выключенной опции возвращает ответ как есть.
 */
export function applyNullDataToResponses(
  responses: any,
  formData: Record<string, any>,
  stateForExcel: any,
): any {
  const enabled =
    formData?.viz_type === 'custom_pivot_table' &&
    Boolean(formData.addNullData ?? formData.add_null_data);

  if (!enabled || !Array.isArray(responses) || !responses.length) {
    return responses;
  }

  const [first, ...rest] = responses;
  if (!first?.data?.length) {
    return responses;
  }

  return [
    {
      ...first,
      data: applyNullData(first.data, {
        formData,
        selectedMarkets100: selectedMarkets100From(stateForExcel),
      }),
    },
    ...rest,
  ];
}
