import type { Key } from 'react';
import type { DataNode } from 'antd/es/tree';
import {
  FactColumn,
  FactGroup,
  SwapData,
} from 'src/dashboard/features/facts/types';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { SwapFoldersResponse } from './api/swapFoldersApi';

export const getExternalCodeLabel = (
  externalCodes: ExternalCode[],
  columnName: string,
) =>
  externalCodes.find(code => code.ext_code === columnName)?.sdesc_ru ||
  columnName;

/**
 * Подсказка факта: `ldesc_ru` (иначе `sdesc_ru`), через пустую строку формула `calc_rule_ru`
 * (иначе `calc_rule_ecode` с кодами, заменёнными на `sdesc_ru`). У базовых формулы нет, только
 * название: их поля формулы пусты или ссылаются на сам факт (`V [Период]`), его двойник, имя.
 */
export const getFactTooltip = (
  externalCodes: ExternalCode[],
  columnName: string,
) => {
  const fact = externalCodes.find(code => code.ext_code === columnName);
  const name =
    fact?.ldesc_ru?.trim() || getExternalCodeLabel(externalCodes, columnName);
  if (!fact || fact.fact_type === 'Базовый') return name;
  // Код целиком, как в resolveFactDependencies: `V` не заменяется внутри `V_CUR`
  const formula =
    fact.calc_rule_ru?.trim() ||
    (fact.calc_rule_ecode ?? '')
      .replace(/\[[^\]]*\]|[A-Za-z_][A-Za-z0-9_%]*/g, token =>
        token.startsWith('[')
          ? token
          : getExternalCodeLabel(externalCodes, token),
      )
      .trim();
  return formula ? `${name}\n\n${formula}` : name;
};

export const getSwapName = (swap: SwapData, externalCodes: ExternalCode[]) =>
  swap.name || getExternalCodeLabel(externalCodes, swap.parentCol.columnName);

export const FOLDER_KEY_PREFIX = 'folder-';

const collator = new Intl.Collator('ru', {
  numeric: true,
  sensitivity: 'base',
});

interface OrderedItem {
  display_order: number | null;
  name: string;
}

/**
 * Порядок из справочника: сначала элементы с display_order по возрастанию его
 * значения, затем незаполненные. Внутри одинакового номера и внутри
 * незаполненных — по алфавиту.
 */
const byDisplayOrderThenName = (a: OrderedItem, b: OrderedItem) => {
  const byName = collator.compare(a.name, b.name);
  if (a.display_order == null && b.display_order == null) return byName;
  if (a.display_order == null) return 1;
  if (b.display_order == null) return -1;
  return a.display_order - b.display_order || byName;
};

/**
 * Иерархия для кастомизации плейсхолдера: факты плейсхолдера (факт по умолчанию
 * и факты из списка конструктора), разложенные по папкам справочника.
 *
 * Факты, для которых нет связи с папкой, в иерархию не попадают. Папки без
 * фактов (в том числе во вложенных уровнях) отбрасываются.
 *
 * Недоступные для текущего ордера факты помечены `disable` в
 * `getAvailableSwapsData` и в иерархию не попадают.
 *
 * Внутри уровня факты идут перед папками, а факты и папки между собой
 * упорядочены по `byDisplayOrderThenName`.
 */
export const buildSwapFolderTreeData = (
  swap: SwapData,
  externalCodes: ExternalCode[],
  { folders, links }: SwapFoldersResponse,
): DataNode[] => {
  // Группы фактов не имеют внешнего кода, поэтому в справочнике папок их нет
  const swapColumns = (
    [swap.defaultValue, ...swap.swapValues] as Array<FactColumn | FactGroup>
  ).filter(
    (value): value is FactColumn => 'columnName' in value && !value.disable,
  );

  const columnByExtCode = new Map(
    swapColumns.map(column => [column.columnName, column]),
  );
  const folderById = new Map(folders.map(folder => [folder.id, folder]));

  const usedExtCodes = new Set<string>();
  const factsByFolderId = new Map<
    number,
    Array<OrderedItem & { key: Key; tooltip: string }>
  >();

  links.forEach(link => {
    const column = columnByExtCode.get(link.ext_code);
    // Один и тот же факт показываем только в первой найденной папке,
    // иначе в дереве появятся узлы с одинаковыми ключами
    if (!column || usedExtCodes.has(link.ext_code)) return;
    if (!folderById.has(link.id_folder)) return;

    usedExtCodes.add(link.ext_code);
    factsByFolderId.set(link.id_folder, [
      ...(factsByFolderId.get(link.id_folder) ?? []),
      {
        key: column.id,
        name: getExternalCodeLabel(externalCodes, column.columnName),
        tooltip: getFactTooltip(externalCodes, column.columnName),
        display_order: link.display_order,
      },
    ]);
  });

  const childFolders = new Map<number | null, typeof folders>();
  folders.forEach(folder => {
    childFolders.set(folder.parent_id, [
      ...(childFolders.get(folder.parent_id) ?? []),
      folder,
    ]);
  });

  const buildFolderNodes = (parentId: number | null): DataNode[] =>
    [...(childFolders.get(parentId) ?? [])]
      .sort(byDisplayOrderThenName)
      .map(folder => {
        const factNodes = [...(factsByFolderId.get(folder.id) ?? [])]
          .sort(byDisplayOrderThenName)
          .map(({ key, name, tooltip }) => ({ key, title: name, tooltip }));
        // Если в папке есть и факты, и вложенные папки, факты идут первыми
        const children = [...factNodes, ...buildFolderNodes(folder.id)];

        return children.length
          ? {
              key: `${FOLDER_KEY_PREFIX}${folder.id}`,
              title: folder.name,
              checkable: false,
              selectable: false,
              children,
            }
          : null;
      })
      .filter(Boolean) as DataNode[];

  return buildFolderNodes(null);
};

/**
 * Ключи фактов дерева — отмечать можно только их, но не папки.
 */
export const collectSwapFactKeys = (nodes: DataNode[]): Set<Key> =>
  nodes.reduce((keys, node) => {
    if (node.checkable === false) {
      collectSwapFactKeys(node.children ?? []).forEach(key => keys.add(key));
    } else {
      keys.add(node.key);
    }
    return keys;
  }, new Set<Key>());
