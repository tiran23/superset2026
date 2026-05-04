import type { DataNode } from 'antd/es/tree';
import { formatFulldesc } from '../../../../../FilterBar/utils';
import { ProductDictOption } from '../../../../../../../features/selectors/types';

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

// export const generateKey = (type: string, title: string) =>
//   `${type}-${title}`.replace(/\s+/g, '-').toLowerCase();
export const generateKey = (title: string) => title;
// title.replace(/\s+/g, '-').toLowerCase();

export const filterTree = (
  treeData: ProductDictOption[],
  selectedTypes: string[] = [],
) => {
  function filterNode(node) {
    const safeSelectedTypes = Array.isArray(selectedTypes) ? selectedTypes : [];
    const matchesTypeOrTitle =
      safeSelectedTypes.includes(node.type) ||
      safeSelectedTypes.includes(node.title);

    if (matchesTypeOrTitle) {
      const newNode = { ...node };
      if (node.children) {
        const filteredChildren = node.children
          .map(filterNode)
          .filter(Boolean)
          .flat(Infinity);

        if (filteredChildren.length > 0) {
          newNode.children = filteredChildren;
        } else {
          delete newNode.children;
        }
      }
      return newNode;
    }

    if (node.children) {
      return node.children.map(filterNode).filter(Boolean);
    }

    return null;
  }
  const res = treeData.map(filterNode).flat(Infinity).filter(Boolean);
  return res;
};

const mergeMetadata = (child, parent) => ({
  ...parent,
  ...child,
  key: child.key,
  title: child.title,
});

const flattenBasicTree = (
  nodes,
  parentTitle = '',
  parentMeta = {},
  parentSegments: { level: number; type: string; name: string }[] = [],
) => {
  let result = [];

  nodes.forEach(node => {
    const fullTitle = parentTitle
      ? `${parentTitle}|-|${node.title}`
      : node.title;
    const currentSegment = {
      level: node.level,
      type: node.type,
      name: formatFulldesc(node.title, { type: 'short' }),
    };
    const nextSegments = [...parentSegments, currentSegment];

    if (node.children?.length) {
      result = result.concat(
        flattenBasicTree(
          node.children,
          fullTitle,
          mergeMetadata(node, parentMeta),
          nextSegments,
        ),
      );
    } else {
      const leaf = {
        ...mergeMetadata(node, parentMeta),
        fullTitle,
        containedProducts: nextSegments,
      };
      result.push(leaf);
    }
  });

  return result;
};

export const transformTree = (
  filteredTree: any[],
  flag: 'basic' | 'advanced',
) => {
  if (flag === 'advanced') return filteredTree;

  const flatBasicList = flattenBasicTree(filteredTree);

  const map = new Map<
    string,
    {
      title: string;
      fullTitle: string;
      productMode: string;
      key: string;
      value: string;
      hierarchyId: number;
      containedProducts: {
        level: number;
        type: string;
        name: string;
      }[];
    }
  >();

  flatBasicList.forEach(item => {
    const formattedTitle = item.containedProducts
      .map(prod => prod.name)
      .join(' ');

    if (!map.has(formattedTitle)) {
      map.set(formattedTitle, {
        title: formattedTitle,
        fullTitle: item.fullTitle,
        productMode: 'basic',
        key: formattedTitle,
        value: formattedTitle,
        hierarchyId: item.hierarchyId,
        containedProducts: item.containedProducts || [],
      });
    }
  });

  return Array.from(map.values());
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
