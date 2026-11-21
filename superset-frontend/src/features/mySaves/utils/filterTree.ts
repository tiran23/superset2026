import { FILTER_OPERATORS, VALUELESS_OPERATORS } from '../constants';
import {
  FilterCondition,
  FilterConnector,
  FilterField,
  FilterGroup,
  FilterNode,
  FilterParamsCondition,
  FilterParamsGroup,
  QuickFilter,
  QuickFilterGroup,
} from '../types';

export const isValuelessOperator = (operator: string) =>
  VALUELESS_OPERATORS.includes(operator);

// Значение из одних пробелов не считаем заполненным
export const isCompleteCondition = (condition: FilterCondition) =>
  isValuelessOperator(condition.operator) || !!condition.value?.trim();

let nodeIdCounter = 0;
const nextNodeId = () => {
  nodeIdCounter += 1;
  return `filter-node-${nodeIdCounter}`;
};

export const createCondition = (field: FilterField): FilterCondition => ({
  id: nextNodeId(),
  type: 'condition',
  field: field.key,
  operator: FILTER_OPERATORS[field.type][0].value,
  value: null,
});

export const createGroup = (
  relation: FilterConnector = 'and',
  children: FilterNode[] = [],
): FilterGroup => ({
  id: nextNodeId(),
  type: 'group',
  relation,
  children,
});

const isNode = (node: FilterNode | null): node is FilterNode => node !== null;

// update возвращает новый узел или null — удалить его. Корень не удаляется
export const updateFilterNode = (
  root: FilterGroup,
  id: string,
  update: (node: FilterNode) => FilterNode | null,
): FilterGroup => {
  const visit = (node: FilterNode): FilterNode | null => {
    if (node.id === id) {
      return update(node);
    }
    if (node.type === 'condition') {
      return node;
    }
    return { ...node, children: node.children.map(visit).filter(isNode) };
  };
  const next = visit(root);
  return next?.type === 'group' ? next : root;
};

const pruneNode = (node: FilterNode): FilterNode | null => {
  if (node.type === 'condition') {
    return isCompleteCondition(node) ? node : null;
  }
  const children = node.children.map(pruneNode).filter(isNode);
  return children.length > 0 ? { ...node, children } : null;
};

// Без незаполненных условий и опустевших групп; корень остаётся всегда
export const pruneFilter = (root: FilterGroup): FilterGroup => ({
  ...root,
  children: root.children.map(pruneNode).filter(isNode),
});

export const countConditions = (node: FilterNode): number =>
  node.type === 'condition'
    ? Number(isCompleteCondition(node))
    : node.children.reduce((sum, child) => sum + countConditions(child), 0);

const toParamsCondition = (
  condition: FilterCondition,
): FilterParamsCondition => ({
  type: 'condition',
  param_name: condition.field,
  condition_operator: condition.operator,
  value: isValuelessOperator(condition.operator)
    ? ''
    : condition.value?.trim() ?? '',
});

const toParamsGroup = (group: FilterGroup): FilterParamsGroup => ({
  type: 'group',
  relation_in: group.relation,
  children: group.children.map(child =>
    child.type === 'condition'
      ? toParamsCondition(child)
      : toParamsGroup(child),
  ),
});

export const toFilterParams = (root: FilterGroup): FilterParamsGroup | null => {
  const pruned = pruneFilter(root);
  return pruned.children.length > 0 ? toParamsGroup(pruned) : null;
};

/**
 * Быстрые чипы не хранят своё состояние, а читают и правят дерево.
 * Узел группы чипов — условие одного из её чипов или группа «ИЛИ» из таких
 * условий: сам корень или единственный такой потомок корня «И». Если
 * пользователь перестроил его в окне «Фильтры» (другая операция, чужое
 * условие, вложил глубже), это уже обычные условия: чипы гаснут, а
 * следующий клик добавит новый узел через «И»
 */
const conditionValue = (chip: QuickFilter) =>
  isValuelessOperator(chip.operator) ? null : chip.key;

const findChip = (node: FilterNode, group: QuickFilterGroup) =>
  node.type === 'condition' && node.field === group.field
    ? group.chips.find(
        chip =>
          chip.operator === node.operator &&
          (isValuelessOperator(chip.operator) || chip.key === node.value),
      )
    : undefined;

const isChipCondition = (
  node: FilterNode,
  group: QuickFilterGroup,
): node is FilterCondition => !!findChip(node, group);

const isChipNode = (node: FilterNode, group: QuickFilterGroup) =>
  isChipCondition(node, group) ||
  (node.type === 'group' &&
    node.children.length > 0 &&
    (node.relation === 'or' || node.children.length === 1) &&
    node.children.every(child => isChipCondition(child, group)));

// У корня из одного потомка связка ни на что не влияет
const isAndGroup = (group: FilterGroup) =>
  group.relation === 'and' || group.children.length <= 1;

const findChipNode = (root: FilterGroup, group: QuickFilterGroup) => {
  if (isChipNode(root, group)) {
    return root;
  }
  if (!isAndGroup(root)) {
    return null;
  }
  const matches = root.children.filter(child => isChipNode(child, group));
  return matches.length === 1 ? matches[0] : null;
};

const chipConditions = (node: FilterNode) =>
  (node.type === 'condition' ? [node] : node.children) as FilterCondition[];

export const getQuickFilterValues = (
  root: FilterGroup,
  group: QuickFilterGroup,
): string[] => {
  const node = findChipNode(root, group);
  return node
    ? Array.from(
        new Set(
          chipConditions(node).map(
            condition => findChip(condition, group)!.key,
          ),
        ),
      )
    : [];
};

export const setQuickFilterValues = (
  root: FilterGroup,
  group: QuickFilterGroup,
  values: string[],
): FilterGroup => {
  const existing = findChipNode(root, group);
  // Оставшиеся условия сохраняют id — строки в окне не перерисовываются
  const previous = new Map(
    existing
      ? chipConditions(existing).map(condition => [
          findChip(condition, group)!.key,
          condition,
        ])
      : [],
  );
  const conditions = group.chips
    .filter(chip => values.includes(chip.key))
    .map(
      chip =>
        previous.get(chip.key) ?? {
          id: nextNodeId(),
          type: 'condition' as const,
          field: group.field,
          operator: chip.operator,
          value: conditionValue(chip),
        },
    );

  let chipNode: FilterNode | null = null;
  if (conditions.length === 1) {
    [chipNode] = conditions;
  } else if (conditions.length > 1) {
    chipNode =
      existing?.type === 'group' && existing !== root
        ? { ...existing, relation: 'or', children: conditions }
        : createGroup('or', conditions);
  }

  // Чипы — отдельным узлом под корнем «И»: условие, добавленное в окне
  // в корень, сузит выборку, а не добавит вариант через «ИЛИ»
  if (existing === root) {
    return { ...root, relation: 'and', children: chipNode ? [chipNode] : [] };
  }

  if (existing) {
    return {
      ...root,
      children: root.children.flatMap(child => {
        if (child !== existing) {
          return [child];
        }
        return chipNode ? [chipNode] : [];
      }),
    };
  }
  if (!chipNode) {
    return root;
  }
  if (isAndGroup(root)) {
    return { ...root, relation: 'and', children: [chipNode, ...root.children] };
  }
  // Корень «ИЛИ»: чипы должны сузить всё выражение, а не добавить вариант
  return createGroup('and', [chipNode, root]);
};
