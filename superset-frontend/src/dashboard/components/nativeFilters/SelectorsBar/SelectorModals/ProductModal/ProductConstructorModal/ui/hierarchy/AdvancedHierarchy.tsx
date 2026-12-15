import React, { Dispatch, SetStateAction } from 'react';
import { styled, useTheme } from '@superset-ui/core';
import { isEqual } from 'lodash';
import { DataNode } from 'antd/es/tree';
import { SelectAllCheckbox } from './SelectAllCheckbox';
import { ClearFiltersButton } from './ClearFiltersButton';
import { FilterItem } from './FilterItem';
import { HierarchySelector } from './HierarchySelector';
import { ShowCustomProductsToggle } from './ShowCustomProductsToggle';

const StyledItemsContainer = styled.div`
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow-y: auto;
`;

interface AdvancedHierarchyProps {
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
  handleSelectAllHierarchyChange: () => void;
  countInfo: {
    allCount: number;
    checkedCount: number;
  };
  handleFilterClear: () => void;
  toggleOpenedFilters: (key: string) => void;
  getItemFilters: (
    item: string,
    search?: string,
    controller?: AbortController,
  ) => Promise<string[]>;
  isFilterLoading: boolean;
  setIsFilterLoading: Dispatch<SetStateAction<boolean>>;
  setIsTreeLoading: Dispatch<SetStateAction<boolean>>;
  availableSoftChars: Record<string, string[]>;
  setAvailableSoftChars: Dispatch<SetStateAction<Record<string, string[]>>>;
  chosenSoftChars: Record<string, string[]>;
  setChosenSoftChars: Dispatch<SetStateAction<Record<string, string[]>>>;
  showCustomProducts: boolean;
  onToggleShowCustomProducts: (show: boolean) => void;
  showCustomProductsToggle?: boolean;
}

const AdvancedHierarchy = ({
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
  handleSelectAllHierarchyChange,
  handleFilterClear,
  toggleOpenedFilters,
  getItemFilters,
  isFilterLoading,
  setIsFilterLoading,
  setIsTreeLoading,
  availableSoftChars,
  setAvailableSoftChars,
  chosenSoftChars,
  setChosenSoftChars,
  showCustomProducts,
  onToggleShowCustomProducts,
  showCustomProductsToggle = true,
}: AdvancedHierarchyProps) => {
  const theme = useTheme();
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
        <SelectAllCheckbox
          itemsList={itemsList}
          chosenItems={chosenItems}
          onChange={handleSelectAllHierarchyChange}
          disabled={showCustomProducts}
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
            !(
              isEqual(
                Object.values(chosenFilters).filter(val => val.length !== 0),
                [],
              ) &&
              isEqual(
                Object.values(chosenSoftChars).filter(val => val.length !== 0),
                [],
              )
            )
          }
          onClick={handleFilterClear}
        />
      </div>

      <StyledItemsContainer>
        {itemsList?.map((item, index) => (
          <FilterItem
            key={item}
            mode={mode}
            disabled={showCustomProducts}
            formatTitle={formatTitle}
            item={item}
            index={index}
            isActive={chosenItems.includes(item)}
            onToggle={() => {
              setIsTreeLoading(true);
              setChosenItems(prev => {
                const updated = prev.includes(item)
                  ? prev.filter(i => i !== item)
                  : [...prev, item];
                return updated.sort(
                  (a, b) => itemsList.indexOf(a) - itemsList.indexOf(b),
                );
              });
            }}
            filterVisible={openedFilters[item]}
            toggleFilterVisible={toggleOpenedFilters}
            filterCount={chosenFilters[item]?.length}
            getFilteredOptions={getItemFilters}
            apiSearch
            selectedFilters={chosenFilters[item]}
            onFilterChange={(item: string, value: string[]) =>
              setChosenFilters(prev => ({ ...prev, [item]: value }))
            }
            isFilterLoading={isFilterLoading}
            setIsFilterLoading={setIsFilterLoading}
            setIsTreeLoading={setIsTreeLoading}
          />
        ))}
        {Object.keys(availableSoftChars).map(item => (
          <FilterItem
            key={item}
            mode={mode}
            disabled={false}
            formatTitle={formatTitle}
            item={item}
            disableCheckbox
            index={1}
            isActive
            onToggle={() => {}}
            filterVisible={openedFilters[item]}
            toggleFilterVisible={toggleOpenedFilters}
            filterCount={chosenSoftChars[item]?.length}
            getFilteredOptions={() => availableSoftChars[item]}
            selectedFilters={chosenSoftChars[item]}
            onFilterChange={(item: string, value: string[]) =>
              setChosenSoftChars(prev => ({ ...prev, [item]: value }))
            }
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
        />
      )}
    </div>
  );
};

export default AdvancedHierarchy;
