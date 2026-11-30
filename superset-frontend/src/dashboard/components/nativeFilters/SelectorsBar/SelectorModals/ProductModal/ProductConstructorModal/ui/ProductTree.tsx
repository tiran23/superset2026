import React, {
  Dispatch,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Checkbox as AntdCheckbox, Skeleton } from 'antd';
import { Input as Search } from 'src/components/Input';
import { t, useTheme } from '@superset-ui/core';
import type { DataNode, TreeProps } from 'antd/es/tree';
import { ProductDictOption } from 'src/dashboard/features/selectors/types';
import { parseSearchQuery, splitTextByMatches } from 'src/utils/advancedSearch';
import { Tree } from '../../Tree';
import { getTextFromElement } from '../../../utils';
import { getKeys } from '../utils';
import {
  StyledSearchIcon,
  StyledSearchIconDisabled,
  StyledTrashIcon,
  StyledTrashIconDisabled,
} from '../components';
import { StyledShowMoreButton } from '../../../components/SelectorTitleContainer/StyledComponents';
import { SelectionInfoType } from '../../../types';

const VISIBLE_VALUE = 150;
const SHOW_MORE_VALUE = 100;

const TREE_HEADER_HEIGHT = 44;

interface ProductTreeProps {
  selectionInfo: SelectionInfoType;
  mode: 'basic' | 'advanced';
  formatTitle: (value: any, options?: any) => any;
  treeData: ProductDictOption[];
  setCurrentProductId: Dispatch<SetStateAction<string>>;
  checkedData: ProductDictOption[];
  setCheckedData: Dispatch<SetStateAction<ProductDictOption[]>>;
  chosenItems: string[];
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  isLoading?: boolean;
  isEditMode?: boolean;
}

const ProductTree = ({
  selectionInfo,
  mode,
  formatTitle,
  treeData,
  setCurrentProductId,
  checkedData,
  setCheckedData,
  chosenItems,
  searchQuery,
  setSearchQuery,
  isLoading = false,
  isEditMode = false,
}: ProductTreeProps) => {
  const [query, setQuery] = useState(searchQuery);

  const [visibleFlatCount, setVisibleFlatCount] = useState(VISIBLE_VALUE);
  const [containerHeight, setContainerHeight] = useState(440);

  const theme = useTheme();

  const iconMouseDownRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { maxQuantity, selectedDataCount } = selectionInfo;

  useEffect(() => {
    setVisibleFlatCount(VISIBLE_VALUE);
  }, [chosenItems]);

  useEffect(() => {
    setQuery(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (!containerRef.current) return;
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height - TREE_HEADER_HEIGHT);
      }
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  const handleSelectAllChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    allKeys: DataNode[],
  ) => {
    // The data is already filtered by the backend search, so select-all
    // targets every visible row.
    const searchedData = allKeys.filter(
      item => !item.key.toString().includes('__show_more'),
    ) as ProductDictOption[];

    const searchedKeys = new Set(searchedData.map(item => item.key));

    setCheckedData(prev => {
      if (e.target.checked) {
        const checkedKeys = new Set(prev.map(item => item.key));
        const newSearchedData = searchedData.filter(
          item => !checkedKeys.has(item.key),
        );

        if (selectedDataCount >= maxQuantity || newSearchedData.length === 0) {
          return prev.filter(item => !searchedKeys.has(item.key));
        }

        const remainingSlots = maxQuantity - selectedDataCount;
        return [...prev, ...newSearchedData.slice(0, remainingSlots)];
      }

      return prev.filter(item => !searchedKeys.has(item.key));
    });
  };

  const onSearch = () => {
    setSearchQuery(query);
  };

  const handleKeyDown = () => {
    if (query || searchQuery) onSearch();
  };

  const clearSearch = () => {
    setQuery('');
    setSearchQuery('');
  };

  const handleSearchInputBlur = () => {
    if (iconMouseDownRef.current) return;
    if (searchQuery !== query) {
      setQuery(searchQuery);
    }
  };

  const parsedSearch = useMemo(
    () => parseSearchQuery(searchQuery),
    [searchQuery],
  );

  // Индексы ключей вместо линейного поиска: на выборке в 15 тысяч позиций
  // связка every/some по двум массивам давала сотни миллионов сравнений.
  const checkedKeys = useMemo(
    () => new Set((checkedData ?? []).map(data => data.key)),
    [checkedData],
  );

  const highlightText = (text: string) =>
    splitTextByMatches(text, parsedSearch).map((part, index) =>
      part.matched ? (
        // eslint-disable-next-line react/no-array-index-key
        <span key={index} style={{ color: theme.colors.primary.base }}>
          {part.text}
        </span>
      ) : (
        part.text
      ),
    );

  const handleTreeCheck: TreeProps['onCheck'] = (_, info) => {
    const nodeInfo = info.node;
    if (info.checked && selectedDataCount === maxQuantity) {
      return;
    }
    if (nodeInfo.key.toString().includes('__show_more')) {
      return;
    }
    let checkedNodes;

    if (info.checked) {
      checkedNodes = [
        ...checkedData,
        {
          title: nodeInfo.textTitle || getTextFromElement(nodeInfo.title),
          key: nodeInfo.key,
          fullTitle: nodeInfo.fullTitle,
          productMode: nodeInfo.productMode,
          type: nodeInfo.type,
          hierarchyId: nodeInfo.hierarchyId,
          level: nodeInfo.level,
        },
      ];
    } else {
      checkedNodes = checkedData.filter(node => node?.key !== info.node?.key);
    }

    setCheckedData(checkedNodes);
    setCurrentProductId(checkedNodes[0]?.key || null);
  };

  const handleCheckboxChange = (checked: boolean, item) => {
    if (checked && selectedDataCount >= maxQuantity) {
      return;
    }
    setCheckedData(prev => {
      const exists = prev.some(data => data.key === item.key);

      if (exists) {
        return prev.filter(data => data.key !== item.key);
      }

      return [...prev, item];
    });
  };

  const renderCheckboxes = (transformedData: DataNode[]) => {
    const visibleData = transformedData.slice(0, visibleFlatCount);

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto',
        }}
      >
        {visibleData?.map(item => (
          <div
            key={item.key}
            style={{
              marginBottom: theme.gridUnit * 2,
              display: 'flex',
              gap: theme.gridUnit * 3,
            }}
          >
            <AntdCheckbox
              checked={checkedKeys.has(item.key)}
              onChange={e =>
                !isEditMode && handleCheckboxChange(e.target.checked, item)
              }
              disabled={isEditMode}
            />
            {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
            <div
              style={{ flex: 1, cursor: isEditMode ? undefined : 'pointer' }}
              onClick={() =>
                !isEditMode &&
                handleCheckboxChange(!checkedKeys.has(item.key), item)
              }
            >
              {highlightText(
                formatTitle(
                  item.title,
                  mode === 'basic' ? { type: 'short' } : undefined,
                ),
              )}
            </div>
          </div>
        ))}
        {transformedData.length > visibleFlatCount && (
          <StyledShowMoreButton
            onClick={() => setVisibleFlatCount(prev => prev + SHOW_MORE_VALUE)}
          >
            {t('Show more')}
          </StyledShowMoreButton>
        )}
      </div>
    );
  };

  const transformedData = useMemo(
    // Search filtering happens on the backend and basic products arrive
    // already flat; only strip service rows here.
    () =>
      mode === 'basic'
        ? treeData
        : treeData?.filter(
            item => !item.key.toString().includes('__show_more'),
          ),
    [treeData, mode],
  );

  const previewKeys = useMemo(
    () => new Set((transformedData ?? []).map(item => item.key)),
    [transformedData],
  );

  const showTree = treeData?.some(node => node.children) && mode !== 'basic';

  return (
    <div
      ref={containerRef}
      style={{
        height: '100%',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        margin: theme.gridUnit * 2,
      }}
    >
      {showTree && !isLoading ? (
        <Tree
          initialData={treeData}
          withSearch
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          withCount
          withSelectAll
          withToggle
          withPagination
          checkable={!isEditMode}
          checkStrictly
          formatTitle={formatTitle}
          handleCheck={handleTreeCheck}
          handleSelectAllChange={handleSelectAllChange}
          checkedKeys={checkedData.length ? getKeys(checkedData) : []}
          height={containerHeight}
        />
      ) : (
        <>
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
            <AntdCheckbox
              onChange={e => !isEditMode && handleSelectAllChange(e, treeData)}
              disabled={
                transformedData?.length === 0 || isLoading || isEditMode
              }
              checked={transformedData?.every(item =>
                checkedKeys.has(item.key),
              )}
              indeterminate={
                checkedData?.some(data => previewKeys.has(data.key)) &&
                !transformedData?.every(item => checkedKeys.has(item.key))
              }
            />
            <div style={{ color: theme.colors.grayscale.light1 }}>
              {!isLoading
                ? checkedData?.filter(data => previewKeys.has(data.key))?.length
                : 0}
              /{!isLoading ? transformedData?.length : 0}
            </div>
            <Search
              allowClear
              value={query}
              onChange={e => setQuery(e.target.value)}
              onPressEnter={() => handleKeyDown()}
              onBlur={() => handleSearchInputBlur()}
              placeholder={t('Search')}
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
          {treeData.length === 0 && !isLoading && (
            <div>{t('No results found')}</div>
          )}
          {isLoading ? (
            <Skeleton active paragraph={{ rows: 3 }} title={false} />
          ) : (
            renderCheckboxes(transformedData)
          )}
        </>
      )}
    </div>
  );
};

export default ProductTree;
