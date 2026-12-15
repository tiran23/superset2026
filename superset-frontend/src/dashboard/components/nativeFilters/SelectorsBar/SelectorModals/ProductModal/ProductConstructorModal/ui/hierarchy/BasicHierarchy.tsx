import React, { Dispatch, SetStateAction } from 'react';
import { styled, useTheme } from '@superset-ui/core';
import { DataNode } from 'antd/es/tree';
import { isEqual } from 'lodash';
import { HierarchySelector } from './HierarchySelector';
import { ClearFiltersButton } from './ClearFiltersButton';
import { FilterItem } from './FilterItem';
import { ClearItemsButton } from './ClearItemsButton';
import { ShowCustomProductsToggle } from './ShowCustomProductsToggle';

const StyledItemsContainer = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow-y: auto;
`;

interface BasicHierarchyProps {
  mode: 'basic' | 'advanced';
  formatTitle: (value: any, options?: any) => any;
  treeId: number | string;
  itemsList: string[];
  chosenItems: string[];
  setChosenItems: Dispatch<SetStateAction<string[]>>;
  chosenFilters: Record<string, string[]>;
  setChosenFilters: Dispatch<SetStateAction<Record<string, string[]>>>;
  openedFilters: Record<string, boolean>;
  hierarchyItems: {
    label: React.ReactNode;
    key: string | number;
    value: string | number;
    items: string[];
  }[];
  handleHierarchyChange: (
    value: string,
    options: DataNode & { items: string[] },
  ) => void;
  countInfo: {
    allCount: number;
    checkedCount: number;
  };
  handleItemsClear: () => void;
  handleFilterClear: () => void;
  toggleOpenedFilters: (key: string) => void;
  getItemFilters: (
    item: string,
    search?: string,
    controller?: AbortController,
  ) => Promise<string[]>;
  setIsTreeLoading: Dispatch<SetStateAction<boolean>>;
  isFilterLoading: boolean;
  setIsFilterLoading: Dispatch<SetStateAction<boolean>>;
  showCustomProducts: boolean;
  onToggleShowCustomProducts: (show: boolean) => void;
  showCustomProductsToggle?: boolean;
}

const BasicHierarchy = ({
  mode,
  formatTitle,
  treeId,
  itemsList,
  chosenItems,
  setChosenItems,
  chosenFilters,
  setChosenFilters,
  openedFilters,
  hierarchyItems,
  countInfo,
  handleHierarchyChange,
  handleItemsClear,
  handleFilterClear,
  toggleOpenedFilters,
  getItemFilters,
  setIsTreeLoading,
  setIsFilterLoading,
  isFilterLoading,
  showCustomProducts,
  onToggleShowCustomProducts,
  showCustomProductsToggle = true,
}: BasicHierarchyProps) => {
  const theme = useTheme();
  const toggleItem = (item: string) => {
    setIsTreeLoading(true);
    if (chosenItems.includes(item) && !!chosenFilters[item]?.length) {
      setChosenFilters(prev => ({ ...prev, [item]: [] }));
    }
    setChosenItems(prev => {
      const updated = prev.includes(item)
        ? prev.filter(i => i !== item)
        : [...prev, item];
      return updated.sort(
        (a, b) => itemsList.indexOf(a) - itemsList.indexOf(b),
      );
    });
  };

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        margin: theme.gridUnit * 2,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexShrink: 0,
          alignItems: 'center',
          width: '100%',
          gap: theme.gridUnit * 2,
          zIndex: 1,
          boxShadow: `0 ${theme.gridUnit * 2}px ${theme.gridUnit * 2}px ${
            theme.colors.grayscale.light5
          }`,
          paddingBottom: theme.gridUnit * 0.5,
          borderBottom: `solid ${theme.gridUnit}px ${theme.colors.grayscale.light5}`,
        }}
      >
        <ClearItemsButton
          isActive={chosenItems.length > 0}
          onClick={handleItemsClear}
        />
        <div style={{ color: theme.colors.grayscale.light1 }}>
          {countInfo.checkedCount}/{countInfo.allCount}
        </div>
        <HierarchySelector
          formatTitle={formatTitle}
          value={treeId}
          onChange={handleHierarchyChange}
          hierarchyItems={hierarchyItems}
          disabled={showCustomProducts}
        />
        <ClearFiltersButton
          isActive={
            !isEqual(
              Object.values(chosenFilters).filter(val => val.length !== 0),
              [],
            )
          }
          onClick={handleFilterClear}
        />
      </div>

      <StyledItemsContainer>
        {itemsList?.map((item, index) => (
          <FilterItem
            key={item}
            disabled={
              showCustomProducts ||
              (mode === 'basic' &&
                item !== 'ITEM' &&
                chosenItems.includes('ITEM'))
            }
            mode={mode}
            formatTitle={formatTitle}
            item={item}
            index={index}
            isActive={chosenItems.includes(item)}
            onToggle={() => toggleItem(item)}
            filterVisible={openedFilters[item]}
            toggleFilterVisible={toggleOpenedFilters}
            filterCount={chosenFilters[item]?.length}
            getFilteredOptions={getItemFilters}
            apiSearch
            selectedFilters={chosenFilters[item]}
            onFilterChange={(item: string, value: string[]) => {
              setChosenFilters(prev => ({ ...prev, [item]: value }));
              if (!chosenItems.includes(item) && value.length > 0) {
                toggleItem(item);
              }
            }}
            isFilterLoading={isFilterLoading}
            setIsFilterLoading={setIsFilterLoading}
            setIsTreeLoading={setIsTreeLoading}
          />
        ))}
      </StyledItemsContainer>
      {showCustomProductsToggle && (
        <ShowCustomProductsToggle
          active={showCustomProducts}
          onToggle={onToggleShowCustomProducts}
          disabled
        />
      )}
    </div>
  );
};

export default BasicHierarchy;
