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
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import {
  Checkbox as AntdCheckbox,
  Dropdown as AntdDropdown,
  Menu as AntdMenu,
  Tree as AntdTree,
} from 'antd';
import type { DataNode } from 'antd/es/tree';
import Icons from 'src/components/Icons';
import {
  matchesSearch,
  parseSearchQuery,
  splitTextByMatches,
} from 'src/utils/advancedSearch';
import { Input as Search } from '../Input';
import { Tooltip } from '../Tooltip';
import {
  computeNodesForAction,
  NodeMenuAction,
  NodeMenuTarget,
} from './Tree.utils';

export type { NodeMenuAction, NodeMenuTarget } from './Tree.utils';

export interface TreeProps {
  initialData: DataNode[];
  withSearch?: boolean;
  checkable?: boolean;
  checkStrictly?: boolean;
  formatTitle?: (value?: string) => string;
  handleCheck?: (checked: string[], info: DataNode) => void;
  checkedKeys?: DataNode[];
  handleSelectAllChange?: (
    e: React.ChangeEvent<HTMLInputElement>,
    allKeys: DataNode[],
    searchValue: string,
  ) => void;
  withCount?: boolean;
  withSelectAll?: boolean;
  withToggle?: boolean;
  withPagination?: boolean;
  height?: number;
  withNodeMenu?: boolean;
  onNodeMenuSelect?: (
    action: NodeMenuAction,
    node: DataNode,
    targetNodes: NodeMenuTarget[],
  ) => void;
}

const StyledTrashIcon = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

const StyledTrashIconDisabled = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
`;

const StyledSearchIcon = styled(Icons.Search)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const StyledSearchIconDisabled = styled(Icons.Search)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
  &:hover {
    cursor: not-allowed;
  }
`;

const StyledExpandIcon = styled(Icons.ExpandAll)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const StyledCollapseIcon = styled(Icons.CollapseAll)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const StyledToggleContainer = styled.div`
  display: flex;
  align-items: center;
  margin-top: 3px;
`;

const StyledNodeRow = styled.span`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const StyledNodeMenuIcon = styled(Icons.MoreHoriz)`
  flex-shrink: 0;
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const StyledTree = styled(AntdTree)`
  .ant-tree-checkbox {
    margin-right: ${({ theme }) => theme.gridUnit}px;
  }
  .ant-tree-indent-unit {
    width: ${({ theme }) => theme.gridUnit * 4}px;
  }
  .ant-tree-node-content-wrapper {
    width: 100%;
  }
  overflow-y: auto;
`;

const VISIBLE_VALUE = 200;
const SHOW_MORE_VALUE = 100;

export const Tree: React.FC<TreeProps> = ({
  initialData,
  withSearch = false,
  checkable = false,
  checkStrictly = false,
  withCount = false,
  withSelectAll = false,
  handleSelectAllChange,
  handleCheck,
  checkedKeys,
  formatTitle,
  withToggle = false,
  withPagination = false,
  height,
  withNodeMenu = false,
  onNodeMenuSelect,
}) => {
  const theme = useTheme();

  const renderNodeMenu = (node: DataNode) => {
    const items: { key: NodeMenuAction; label: string }[] = [
      { key: 'current', label: t('All at current level') },
      { key: 'oneBelow', label: t('All one level below') },
      { key: 'allBelow', label: t('All descendants') },
      { key: 'lowest', label: t('All at the lowest level') },
    ];

    const overlay = (
      <AntdMenu
        onClick={({ key, domEvent }) => {
          domEvent.stopPropagation();
          const action = key as NodeMenuAction;
          onNodeMenuSelect?.(
            action,
            node,
            computeNodesForAction(action, node, initialData),
          );
        }}
      >
        {items.map(item => (
          <AntdMenu.Item key={item.key}>{item.label}</AntdMenu.Item>
        ))}
      </AntdMenu>
    );

    return (
      <AntdDropdown trigger={['click']} overlay={overlay}>
        <StyledNodeMenuIcon
          iconSize="m"
          onClick={e => e.stopPropagation()}
          onMouseDown={e => e.stopPropagation()}
        />
      </AntdDropdown>
    );
  };

  const generateList = (
    data: TreeDataNode[],
    list: { key: string | number; title: string; fullTitle: string }[],
  ) => {
    for (let i = 0; i < data.length; i++) {
      const node = data[i];
      if (typeof node.key === 'string' && node.key.includes('__show_more')) {
        continue;
      }
      const { key, title, fullTitle } = node;
      list.push({ key, title, fullTitle });
      if (node.children) {
        generateList(node.children, list);
      }
    }
    return list;
  };
  const dataList = useMemo(() => generateList(initialData, []), [initialData]);

  const getParentKey = (
    key: string | number,
    tree: TreeDataNode[],
  ): string | number => {
    let parentKey: string | number;
    for (let i = 0; i < tree.length; i++) {
      const node = tree[i];
      if (node.children) {
        if (node.children.some(item => item.key === key)) {
          parentKey = node.key;
        } else if (getParentKey(key, node.children)) {
          parentKey = getParentKey(key, node.children);
        }
      }
    }
    return parentKey!;
  };

  const [filteredData, setFilteredData] = useState([]);
  const [expandedKeys, setExpandedKeys] = useState<string | number[]>([]);
  const [query, setQuery] = useState('');
  const [searchValue, setSearchValue] = useState('');
  const [autoExpandParent, setAutoExpandParent] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>(
    {},
  );

  const iconMouseDownRef = useRef(false);

  useEffect(() => {
    setExpandedKeys(checkedKeys);
  }, []);

  const onExpand = (newExpandedKeys: string | number[]) => {
    setExpandedKeys(newExpandedKeys);
    setAutoExpandParent(false);
  };

  const onSearch = () => {
    setNotFound(false);
    const parsed = parseSearchQuery(query);
    const newExpandedKeys = dataList
      .map(item => {
        if (typeof item.key === 'string' && item.key.includes('__show_more')) {
          return null;
        }
        if (matchesSearch(item.title, parsed)) {
          return getParentKey(item.key, initialData);
        }
        return null;
      })
      .filter(
        (item, i, self): item is string | number =>
          !!(item && self.indexOf(item) === i),
      );
    if (!dataList.some(item => matchesSearch(item.title, parsed))) {
      setNotFound(true);
    }
    setExpandedKeys(newExpandedKeys);
    setSearchValue(query);
    setAutoExpandParent(true);
  };

  const handleKeyDown = () => {
    if (query || searchValue) onSearch();
  };

  const clearSearch = () => {
    setNotFound(false);
    setQuery('');
    setSearchValue('');
  };

  const handleSearchInputBlur = () => {
    if (iconMouseDownRef.current) return;
    if (searchValue !== query) {
      setQuery(searchValue);
    }
  };

  const paginateTreeNodes = (
    nodes: DataNode[],
    parentKey = '__root__',
  ): DataNode[] => {
    const visibleCount = visibleCounts[parentKey] ?? VISIBLE_VALUE;
    const visibleNodes = nodes.slice(0, visibleCount);

    const hasMore = nodes.length > visibleCount;

    const paginatedNodes = visibleNodes.map(node => {
      const children = node.children ?? [];

      const paginatedChildren = children.length
        ? paginateTreeNodes(children, node.key.toString())
        : [];

      return {
        ...node,
        children: paginatedChildren,
      };
    });

    if (hasMore) {
      paginatedNodes.push({
        key: `${parentKey}__show_more`,
        title: (
          <span
            onClick={e => {
              e.stopPropagation();
              setVisibleCounts(prev => ({
                ...prev,
                [parentKey]:
                  (prev[parentKey] ?? VISIBLE_VALUE) + SHOW_MORE_VALUE,
              }));
              setExpandedKeys(prev =>
                Array.from(new Set([...prev, parentKey])),
              );
            }}
            style={{
              color: theme.colors.primary.base,
              cursor: 'pointer',
            }}
          >
            {t('Show more')}
          </span>
        ),
        checkable: false,
        selectable: false,
        isLeaf: true,
      } as any);
    }
    return paginatedNodes;
  };

  const treeData = useMemo(() => {
    const parsedSearch = parseSearchQuery(searchValue);
    const filterTree = (data: DataNode[]): DataNode[] =>
      data
        .map(item => {
          if (item.key.toString().includes('__show_more')) {
            return item;
          }
          const strTitle = formatTitle
            ? formatTitle(item.title as string)
            : (item.title as string);

          const matched = matchesSearch(strTitle, parsedSearch);

          const highlightedTitle = (
            <span>
              {splitTextByMatches(strTitle, parsedSearch).map((part, i) =>
                part.matched ? (
                  <span
                    // eslint-disable-next-line react/no-array-index-key
                    key={i}
                    style={{
                      color: `${theme.colors.primary.base}`,
                      fontWeight: 'bold',
                    }}
                  >
                    {part.text}
                  </span>
                ) : (
                  part.text
                ),
              )}
            </span>
          );

          const showMenu = withNodeMenu && !searchValue;
          const { tooltip } = item as DataNode & { tooltip?: string };
          const title = (
            <StyledNodeRow>
              {tooltip ? (
                // eslint-disable-next-line jsx-a11y/no-static-element-interactions
                <span
                  onClick={e => {
                    // подсказка рисуется порталом, но клик из неё всплывает по React-дереву до строки узла
                    if (!e.currentTarget.contains(e.target as Node)) {
                      e.stopPropagation();
                    }
                  }}
                >
                  <Tooltip
                    title={
                      <span style={{ whiteSpace: 'pre-line' }}>{tooltip}</span>
                    }
                    mouseEnterDelay={0.5}
                  >
                    {highlightedTitle}
                  </Tooltip>
                </span>
              ) : (
                highlightedTitle
              )}
              {showMenu && renderNodeMenu(item)}
            </StyledNodeRow>
          );
          const filteredChildren = item.children
            ? filterTree(item.children)
            : [];
          if (
            matched ||
            filteredChildren.filter(
              item => !item.key.toString().includes('__show_more'),
            ).length > 0
          ) {
            return {
              ...item,
              title,
              textTitle: item.title,
              children: filteredChildren,
            };
          }
          return null;
        })
        .filter(Boolean) as DataNode[];
    const filteredTree = filterTree(initialData);
    setFilteredData(filteredTree);

    if (withPagination) {
      const hasValues =
        filteredTree.filter(
          item => !item.key.toString().includes('__show_more'),
        ).length > 0;
      const paginated = paginateTreeNodes(filteredTree);
      return hasValues ? paginated : [];
    }

    return filteredTree;
  }, [searchValue, initialData, visibleCounts]);

  useEffect(() => {
    setNotFound(treeData.length === 0);
  }, [treeData]);

  const onCollapseAll = () => {
    setExpandedKeys([]);
  };

  const allKeys = useMemo(
    () =>
      dataList
        .filter(
          el => !(typeof el.key === 'string' && el.key.includes('__show_more')),
        )
        .map(el => el.key),
    [dataList],
  );

  const onExpandAll = () => {
    setExpandedKeys(allKeys);
  };

  // Ключи узлов, которые пользователь действительно может отметить. Узлы вроде
  // папок (checkable: false) показаны только для навигации, поэтому ни в
  // счётчик, ни в состояние «выбрать всё» они не входят.
  const collectCheckableKeys = (data: DataNode[]): DataNode['key'][] =>
    data.flatMap(item => {
      if (typeof item.key === 'string' && item.key.includes('__show_more')) {
        return [];
      }
      return [
        ...(item.checkable === false ? [] : [item.key]),
        ...collectCheckableKeys(item.children ?? []),
      ];
    });

  const currentTreeKeys = useMemo(
    () => collectCheckableKeys(treeData),
    [treeData],
  );

  return (
    <>
      {withSearch && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            width: '100%',
            gap: theme.gridUnit * 2,
            marginBottom: theme.gridUnit * 2,
            zIndex: 1,
            boxShadow: `0 ${theme.gridUnit * 2}px ${theme.gridUnit * 2}px ${
              theme.colors.grayscale.light5
            }`,
            borderBottom: `solid ${theme.gridUnit}px ${theme.colors.grayscale.light5}`,
          }}
        >
          {withSelectAll && (
            <AntdCheckbox
              onChange={e => handleSelectAllChange(e, dataList, searchValue)}
              disabled={currentTreeKeys.length === 0}
              checked={currentTreeKeys.every(key => checkedKeys.includes(key))}
              indeterminate={
                currentTreeKeys.some(key => checkedKeys.includes(key)) &&
                !currentTreeKeys.every(key => checkedKeys.includes(key))
              }
            />
          )}
          {withCount && (
            <div
              style={{
                color: theme.colors.grayscale.light1,
              }}
            >
              {checkedKeys?.filter(key => currentTreeKeys.includes(key)).length}
              /{collectCheckableKeys(filteredData).length}
            </div>
          )}
          {withToggle && (
            <StyledToggleContainer>
              <StyledExpandIcon iconSize="l" onClick={onExpandAll} />
              <StyledCollapseIcon iconSize="l" onClick={onCollapseAll} />
            </StyledToggleContainer>
          )}
          <Search
            allowClear
            value={query}
            placeholder={t('Search')}
            onChange={e => setQuery(e.target.value)}
            onPressEnter={() => handleKeyDown()}
            onBlur={() => handleSearchInputBlur()}
          />
          {query || searchValue ? (
            <StyledSearchIcon
              iconSize="xl"
              onClick={() => onSearch()}
              onMouseDown={() => {
                iconMouseDownRef.current = true;
              }}
              onMouseUp={() =>
                setTimeout(() => {
                  iconMouseDownRef.current = false;
                }, 0)
              }
            />
          ) : (
            <StyledSearchIconDisabled iconSize="xl" />
          )}
          {searchValue ? (
            <StyledTrashIcon
              iconSize="xl"
              alt="ClearAll"
              onClick={() => {
                clearSearch();
              }}
              onMouseDown={() => {
                iconMouseDownRef.current = true;
              }}
              onMouseUp={() =>
                setTimeout(() => {
                  iconMouseDownRef.current = false;
                }, 0)
              }
            />
          ) : (
            <StyledTrashIconDisabled iconSize="xl" />
          )}
        </div>
      )}
      {notFound && <div>{t('No results found')}</div>}
      <StyledTree
        checkable={checkable}
        checkStrictly={checkStrictly}
        onExpand={onExpand}
        expandedKeys={expandedKeys}
        autoExpandParent={autoExpandParent}
        treeData={treeData}
        onCheck={handleCheck}
        checkedKeys={checkedKeys}
        height={height}
      />
    </>
  );
};
