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
import React, {
  Dispatch,
  SetStateAction,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useState,
} from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { Checkbox as AntdCheckbox, Tree as AntdTree } from 'antd';
import type { DataNode } from 'antd/es/tree';
import {
  matchesSearch,
  parseSearchQuery,
  splitTextByMatches,
} from 'src/utils/advancedSearch';
import Icons from '../../../../../../../components/Icons';
import { Input as Search } from '../../../../../../../components/Input';

export interface TreeProps {
  initialData: DataNode[];
  withSearch?: boolean;
  searchQuery?: string;
  setSearchQuery?: Dispatch<SetStateAction<string>>;
  checkable?: boolean;
  checkStrictly?: boolean;
  formatTitle?: (value?: string) => string;
  handleCheck?: (checked: string[], info: DataNode) => void;
  checkedKeys?: DataNode[];
  handleSelectAllChange?: (
    e: React.ChangeEvent<HTMLInputElement>,
    allKeys: DataNode[],
    searchQuery: string,
  ) => void;
  withCount?: boolean;
  withSelectAll?: boolean;
  withToggle?: boolean;
  withPagination?: boolean;
  height?: number;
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

const StyledTree = styled(AntdTree)`
  .ant-tree-checkbox {
    margin-right: ${({ theme }) => theme.gridUnit}px;
  }
  .ant-tree-indent-unit {
    width: ${({ theme }) => theme.gridUnit * 4}px;
  }
  overflow-y: auto;
`;

const VISIBLE_VALUE = 200;
const SHOW_MORE_VALUE = 100;

export const Tree: React.FC<TreeProps> = ({
  initialData,
  withSearch = false,
  searchQuery = '',
  setSearchQuery,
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
}) => {
  const theme = useTheme();

  const generateList = (
    data: TreeDataNode[],
    list: {
      key: string | number;
      title: string;
      fullTitle: string;
      hierarchyId: number;
      productMode: string;
      level: number;
      type: string;
    }[],
  ) => {
    for (let i = 0; i < data.length; i++) {
      const node = data[i];
      if (typeof node.key === 'string' && node.key.includes('__show_more')) {
        continue;
      }
      const { key, title, fullTitle, hierarchyId, productMode, level, type } =
        node;
      list.push({
        key,
        title,
        fullTitle,
        hierarchyId,
        productMode,
        level,
        type,
      });
      if (node.children) {
        generateList(node.children, list);
      }
    }
    return list;
  };
  const dataList = useMemo(() => generateList(initialData, []), [initialData]);

  const [filteredData, setFilteredData] = useState([]);
  const [expandedKeys, setExpandedKeys] = useState<string | number[]>([]);
  const [query, setQuery] = useState(searchQuery);
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>(
    {},
  );

  const iconMouseDownRef = useRef(false);

  useEffect(() => {
    setQuery(searchQuery);
  }, [searchQuery]);

  const onExpand = (newExpandedKeys: string | number[]) => {
    setExpandedKeys(newExpandedKeys);
  };

  const parentKeyMap = useMemo(() => {
    const map = new Map<string | number, string | number>();

    const buildParentMap = (
      nodes: TreeDataNode[],
      parentKey?: string | number,
    ) => {
      nodes.forEach(node => {
        if (parentKey !== undefined) {
          map.set(node.key, parentKey);
        }
        if (node.children) {
          buildParentMap(node.children, node.key);
        }
      });
    };

    buildParentMap(initialData);
    return map;
  }, [initialData]);

  const onSearch = useCallback(() => {
    if (withSearch) setSearchQuery(query);
  }, [dataList, query, parentKeyMap, withSearch, setSearchQuery]);

  const handleKeyDown = () => {
    if (query || searchQuery) onSearch();
  };

  const clearSearch = () => {
    setQuery('');
    if (withSearch) setSearchQuery('');
  };

  const handleSearchInputBlur = () => {
    if (iconMouseDownRef.current) return;
    if (searchQuery !== query) {
      setQuery(searchQuery);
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
    // The backend already filters the data by the search query (with its
    // special syntax), so nodes are only decorated with highlights here —
    // never pruned locally.
    const parsedSearch = parseSearchQuery(searchQuery);
    const decorateTree = (data: DataNode[]): DataNode[] =>
      data.map(item => {
        if (item.key.toString().includes('__show_more')) {
          return item;
        }
        const strTitle = formatTitle
          ? formatTitle(item.title as string)
          : (item.title as string);

        const title = (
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
        return {
          ...item,
          title,
          textTitle: item.title,
          children: item.children ? decorateTree(item.children) : [],
        };
      });
    const filteredTree = decorateTree(initialData);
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
  }, [searchQuery, initialData, visibleCounts]);

  useEffect(() => {
    if (searchQuery) {
      const parsedSearch = parseSearchQuery(searchQuery);
      const matchingItems = dataList.filter(item => {
        if (typeof item.key === 'string' && item.key.includes('__show_more')) {
          return false;
        }
        return matchesSearch(
          formatTitle(item.title, { type: 'full' }),
          parsedSearch,
        );
      });
      const newExpandedKeys = new Set<string | number>();
      matchingItems.forEach(item => {
        let currentKey = item.key;
        while (parentKeyMap.has(currentKey)) {
          const parentKey = parentKeyMap.get(currentKey);
          if (parentKey) {
            newExpandedKeys.add(parentKey);
            currentKey = parentKey;
          } else {
            break;
          }
        }
      });
      setExpandedKeys(Array.from(newExpandedKeys));
    }
  }, [treeData, dataList, parentKeyMap]);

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

  const currentTreeData = useMemo(() => generateList(treeData, []), [treeData]);

  const visibleItemCount = useMemo(() => {
    const countVisibleItems = (data: DataNode[]): number => {
      let count = 0;
      data.forEach(item => {
        if (typeof item.key === 'string' && item.key.includes('__show_more')) {
          return;
        }
        count += 1;
        if (item.children) {
          count += countVisibleItems(item.children);
        }
      });
      return count;
    };
    return countVisibleItems(filteredData);
  }, [filteredData]);

  const checkedKeysSet = useMemo(
    () => new Set(checkedKeys || []),
    [checkedKeys],
  );

  const currentTreeKeysSet = useMemo(
    () => new Set(dataList?.map(item => item.key) || []),
    [dataList],
  );

  const checkedCount = useMemo(() => {
    if (!checkedKeys || !currentTreeData) return 0;
    let count = 0;
    for (const key of checkedKeys) {
      if (currentTreeKeysSet.has(key)) {
        count++;
      }
    }
    return count;
  }, [checkedKeys, currentTreeKeysSet]);

  const selectAllState = useMemo(() => {
    if (!currentTreeData || currentTreeData.length === 0) {
      return { checked: false, indeterminate: false, disabled: true };
    }

    const allChecked = dataList.every(item => checkedKeysSet.has(item.key));
    const someChecked = dataList.some(item => checkedKeysSet.has(item.key));

    return {
      checked: allChecked,
      indeterminate: someChecked && !allChecked,
      disabled: false,
    };
  }, [currentTreeData, checkedKeysSet]);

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
              onChange={e => handleSelectAllChange(e, dataList, searchQuery)}
              disabled={!checkable || selectAllState.disabled}
              checked={selectAllState.checked}
              indeterminate={selectAllState.indeterminate}
            />
          )}
          {withCount && (
            <div
              style={{
                color: theme.colors.grayscale.light1,
              }}
            >
              {checkedCount}/{visibleItemCount}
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
          {query || searchQuery ? (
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
          {searchQuery ? (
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
      <StyledTree
        // the node row spans to the right edge, so a click anywhere on it toggles the check
        blockNode
        checkable={checkable}
        // a non-selectable tree toggles the node check on a title click
        selectable={false}
        checkStrictly={checkStrictly}
        onExpand={onExpand}
        expandedKeys={expandedKeys}
        treeData={treeData}
        onCheck={handleCheck}
        checkedKeys={checkedKeys}
        height={height}
      />
    </>
  );
};
