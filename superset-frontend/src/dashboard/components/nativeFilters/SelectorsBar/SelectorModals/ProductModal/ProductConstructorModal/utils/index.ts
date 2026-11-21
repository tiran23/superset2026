import type { DataNode } from 'antd/es/tree';
import { formatFulldesc } from '../../../../../FilterBar/utils';
import {
  AvailableProductsType,
  BasicProductsResponse,
  ProductLevelMap,
} from '../../../../../FilterBar/types';
import { ProductDictOption } from '../../../../../../../features/selectors/types';
import { buildBasicProductKey } from './basicProductKey';
import { selectorModalType } from '../../../../../constants';

export { buildBasicProductKey };

// У «100 % продукта» лимит фиксированный, настройка конструктора не действует
export const PRODUCT_ALL_MAX_QUANTITY = 30;

export const getConstructorMaxQuantity = (
  modalType: 'product' | 'productAll',
  constructorQuantity: number,
) =>
  modalType === selectorModalType.product
    ? constructorQuantity
    : PRODUCT_ALL_MAX_QUANTITY;

export const calcSecondColWidth = (firstColWidth: number) => {
  const thirdColMinWidth = 25;

  const secondColMaxWidth = Math.max(
    20,
    100 - firstColWidth - thirdColMinWidth,
  );

  return secondColMaxWidth;
};

export const getKeys = (data: DataNode[]): (string | number)[] =>
  data.map(element => element.key);

// Maps the backend `basic_products` payload (returned by `product_set` when
// mode is 'basic') to flat basic-product options.
const transformBasicProducts = (basicProducts: BasicProductsResponse) =>
  Object.entries(basicProducts || {}).map(([name, { h, cp }]) => {
    const containedProducts = cp
      .map(({ n, l, t }) => ({
        name: formatFulldesc(n, { type: 'short' }),
        level: l,
        type: t,
      }))
      .sort((a, b) => a.level - b.level);
    const deepest = containedProducts[containedProducts.length - 1];
    const key = buildBasicProductKey(h, containedProducts);

    return {
      title: name,
      fullTitle: cp.map(({ n }) => n).join('|-|'),
      productMode: 'basic' as const,
      key,
      value: key,
      label: name,
      hierarchyId: h,
      type: deepest?.type ?? '',
      level: deepest?.level ?? 0,
      containedProducts,
    };
  });

// Maps the backend `products` + `levels` payload (returned by `product_set`
// in advanced mode) to a nested tree of options.
const transformHierarchy = (
  data: AvailableProductsType,
  levelMap: ProductLevelMap[],
  hierarchyId: number,
): ProductDictOption[] => {
  const mutate = (items: Record<string, any>, depth = 0): any[] =>
    Object.entries(items).map(([key, item]) => {
      const currentLevel = levelMap[depth] || { '#': '', n: '' };

      const transformed: ProductDictOption = {
        key,
        title: item.n,
        fullTitle: item.n,
        productMode: 'advanced',
        hierarchyId,
        type: currentLevel.n,
        level: Number(currentLevel['#']),
      };

      if (item.c) {
        transformed.children = mutate(item.c, depth + 1);
      }

      return transformed;
    });

  return mutate(data, 0) as ProductDictOption[];
};

// Parses the products part of a `product_set` response into constructor
// options: a nested tree in advanced mode, a flat basic-product list in
// basic mode.
export const transformProductSetResponse = (
  json: {
    products?: AvailableProductsType;
    levels?: ProductLevelMap[];
    basic_products?: BasicProductsResponse;
  },
  mode: 'basic' | 'advanced',
  hierarchyId: number,
): ProductDictOption[] => {
  if (mode === 'basic') {
    return transformBasicProducts(json.basic_products ?? {});
  }
  return json.products && json.levels
    ? transformHierarchy(json.products, json.levels, hierarchyId)
    : [];
};

/**
 * mockdata generator
 */

type ProductNode = {
  prod_level: number;
  prod_level_name: string;
  prod_parent_tag: string;
  prod_tag: string;
  prod_name: string;
};

type SchemaLevel = {
  name: string; // "BRAND", "ITEM"
  count: number; // number of children at this level
};

/**
 * Generates mock hierarchical product data based on a schema.
 * @param schema - Array describing the levels of the hierarchy.
 * @param rootCount - Number of root-level entries to generate.
 * @returns Array of product nodes with hierarchy metadata.
 */
export const generateHierarchicalMockData = (
  schema: SchemaLevel[],
  rootCount = 1,
): ProductNode[] => {
  const data: ProductNode[] = [];
  let idCounter = 1;

  const getTag = (): string => `P${String(idCounter++).padStart(3, '0')}`;

  const generateLevel = (
    levelIndex: number,
    parentTag: string | null,
    parentName: string | null,
    path: string[],
  ): void => {
    const levelConfig = schema[levelIndex];
    if (!levelConfig) return;

    for (let i = 0; i < levelConfig.count; i++) {
      const tag = getTag();
      const name = `${levelConfig.name} ${i + 1}${
        parentName ? ` OF ${parentName}` : ''
      }`;
      const entry: ProductNode = {
        prod_level: levelIndex + 1,
        prod_level_name: levelConfig.name.toUpperCase(),
        prod_parent_tag: parentTag || '',
        prod_tag: tag,
        prod_name: name,
      };

      data.push(entry);
      generateLevel(levelIndex + 1, tag, name, [...path, tag]);
    }
  };

  for (let r = 0; r < rootCount; r++) {
    generateLevel(0, null, null, []);
  }

  return data;
};

//
// const schema: SchemaLevel[] = [
//   { name: 'Category', count: 2 },
//   { name: 'Subcategory', count: 3 },
//   { name: 'Variant', count: 2 },
// ];
//
// const mockData = generateHierarchicalMockData(schema, 2);
//
