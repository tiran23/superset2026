/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import type { DataNode } from 'antd/es/tree';

export type NodeMenuAction = 'current' | 'oneBelow' | 'allBelow' | 'lowest';

export type NodeMenuTarget = { key: DataNode['key']; title: string };

const isShowMoreKey = (key: DataNode['key']): boolean =>
  typeof key === 'string' && key.includes('__show_more');

// Глубина узла в дереве (корни = 0)
export const getNodeDepth = (
  data: DataNode[],
  key: DataNode['key'],
  depth = 0,
): number | null => {
  for (let i = 0; i < data.length; i++) {
    const node = data[i];
    if (node.key === key) {
      return depth;
    }
    if (node.children) {
      const found = getNodeDepth(node.children, key, depth + 1);
      if (found !== null) {
        return found;
      }
    }
  }
  return null;
};

// Все узлы на заданной глубине по всему дереву (без привязки к родителю)
export const collectNodesAtDepth = (
  data: DataNode[],
  targetDepth: number,
  depth = 0,
  acc: NodeMenuTarget[] = [],
): NodeMenuTarget[] => {
  data.forEach(node => {
    if (isShowMoreKey(node.key)) {
      return;
    }
    if (depth === targetDepth) {
      acc.push({ key: node.key, title: node.title as string });
    } else if (node.children) {
      collectNodesAtDepth(node.children, targetDepth, depth + 1, acc);
    }
  });
  return acc;
};

// Прямые дети узла (на один уровень ниже, в рамках этого узла).
export const collectDirectChildren = (node: DataNode): NodeMenuTarget[] =>
  (node.children ?? [])
    .filter(child => !isShowMoreKey(child.key))
    .map(child => ({ key: child.key, title: child.title as string }));

// Все потомки узла на всех уровнях ниже (сам узел не включается).
export const collectDescendants = (
  node: DataNode,
  acc: NodeMenuTarget[] = [],
): NodeMenuTarget[] => {
  (node.children ?? []).forEach(child => {
    if (isShowMoreKey(child.key)) {
      return;
    }
    acc.push({ key: child.key, title: child.title as string });
    collectDescendants(child, acc);
  });
  return acc;
};

// Листья поддерева узла (узлы без вложенных уровней).
// Если у самого узла нет детей — листом считается он сам.
export const collectLeaves = (
  node: DataNode,
  acc: NodeMenuTarget[] = [],
): NodeMenuTarget[] => {
  if (isShowMoreKey(node.key)) {
    return acc;
  }
  const children = (node.children ?? []).filter(
    child => !isShowMoreKey(child.key),
  );
  if (children.length === 0) {
    acc.push({ key: node.key, title: node.title as string });
  } else {
    children.forEach(child => collectLeaves(child, acc));
  }
  return acc;
};

export const computeNodesForAction = (
  action: NodeMenuAction,
  node: DataNode,
  data: DataNode[],
): NodeMenuTarget[] => {
  switch (action) {
    case 'current': {
      // Все элементы на том же уровне, что и текущий узел
      const depth = getNodeDepth(data, node.key);
      return depth === null ? [] : collectNodesAtDepth(data, depth);
    }
    case 'oneBelow': {
      // Прямые дети текущего узла (на один уровень ниже, в рамках узла)
      return collectDirectChildren(node);
    }
    case 'allBelow': {
      // Все потомки текущего узла на всех уровнях ниже (сам узел не включается)
      return collectDescendants(node);
    }
    case 'lowest': {
      // Самые нижние элементы (листья) в рамках поддерева текущего узла
      return collectLeaves(node);
    }
    default:
      return [];
  }
};
