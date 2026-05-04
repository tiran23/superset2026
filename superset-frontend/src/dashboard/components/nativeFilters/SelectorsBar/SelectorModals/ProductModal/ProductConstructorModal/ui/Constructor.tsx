import { styled, t } from '@superset-ui/core';
import { Resizable } from 're-resizable';
import React, {
  Dispatch,
  memo,
  SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Popconfirm } from 'antd';
import { DataNode } from 'antd/es/tree';
import { isEqual } from 'lodash';
import ProductTitlePane from './ProductTitlePane';
import { calcSecondColWidth, filterTree } from '../utils';
import { SelectionInfoType } from '../../../types';
import { selectorModalType } from '../../../../../constants';
import {
  ProductDictOption,
  ProductOption,
} from '../../../../../../../features/selectors/types';
import BasicHierarchy from './hierarchy/BasicHierarchy';
import AdvancedHierarchy from './hierarchy/AdvancedHierarchy';
import ProductTree from './ProductTree';
import { LevelOption } from '../../../../../../../reducers/customizeSlice';
import { ProductHierarchiesApiType } from '../../../../../FilterBar/types';

const Container = styled.div`
  display: flex;
  height: 100%;
  width: 100%;
`;

const ContentHolder = styled.div<{
  width?: number;
}>`
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow-x: auto;
  border-right: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

const TitlesContainer = styled.div`
  width: 100%;
`;

const StyledTabTitle = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  ${({ theme }) => `
  color: ${theme.colors.grayscale.dark1};
  font-size: ${theme.typography.sizes.m}px;
  padding: ${theme.gridUnit * 3}px;
`}
`;

const StyledBtnTabTitle = styled.button<{
  isActive: boolean;
  onlyAdvancedMode?: boolean;
}>`
  width: 50%;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  ${({ theme, isActive, onlyAdvancedMode }) => `
  cursor: ${onlyAdvancedMode && !isActive ? 'not-allowed' : 'pointer'};
  color: ${
    isActive ? theme.colors.grayscale.dark1 : theme.colors.grayscale.base
  };
  background-color: ${theme.colors.grayscale.light5};
  &:hover {
    color: ${
      !isActive && !onlyAdvancedMode
        ? theme.colors.primary.base
        : theme.colors.grayscale.base
    };
  }
  font-size: ${theme.typography.sizes.m}px;
  font-weight: ${isActive ? '600' : '500'};
  padding-top: ${theme.gridUnit * 3}px;
  padding-bottom: ${theme.gridUnit * 3}px;
`}
`;

const StyledBtnContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  & :last-child {
    border-left: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  }
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

const StyledError = styled.div`
  display: flex;
  width: 100%;
  justify-content: center;
`;

interface ConstructorProps {
  className?: string;
  formatTitle: (value: any, options?: any) => any;
  modalType: 'product' | 'productAll';
  quantity: number;
  mode: 'basic' | 'advanced';
  setMode: (nextMode: 'basic' | 'advanced') => void;
  treeData: ProductDictOption[];
  filteredTreeData: ProductDictOption[];
  setFilteredTreeData: Dispatch<SetStateAction<ProductDictOption[]>>;
  treeId: number | string;
  setTreeId: Dispatch<SetStateAction<number | string>>;
  currentProductId: string;
  setCurrentProductId: Dispatch<SetStateAction<string>>;
  checkedData: ProductOption[];
  setCheckedData: Dispatch<SetStateAction<ProductOption[]>>;
  itemsList: string[];
  setItemsList: Dispatch<SetStateAction<string[]>>;
  chosenItems: string[];
  setChosenItems: Dispatch<SetStateAction<string[]>>;
  chosenFilters: Record<string, string[]>;
  setChosenFilters: Dispatch<SetStateAction<Record<string, string[]>>>;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  availableHierarchies: ProductHierarchiesApiType;
  chosenHierarchy: {
    value: number;
    chosenItems: string[];
    chosenFilters: {
      [p: string]: string[];
    };
  };
  initialCheckedData: ProductOption[];
  lastNOptions: LevelOption;
  isDefaultSelection: boolean;
  onlyAdvancedMode: boolean;
  isTreeLoading?: boolean;
  setIsTreeLoading: Dispatch<SetStateAction<boolean>>;
  isFilterLoading: boolean;
  setIsFilterLoading: Dispatch<SetStateAction<boolean>>;
  getItemFilters: (item: string) => Promise<string[]>;
  // плавающие характеристики
  availableSoftChars: Record<string, string[]>;
  setAvailableSoftChars: Dispatch<SetStateAction<Record<string, string[]>>>;
  chosenSoftChars: Record<string, string[]>;
  setChosenSoftChars: Dispatch<SetStateAction<Record<string, string[]>>>;
  handleAddDynamicSelection: (
    name: string,
    startProductTag?: string,
  ) => boolean;
  selectedDataCount: number;
}

export const Constructor = memo(
  ({
    formatTitle,
    modalType,
    quantity,
    treeData,
    filteredTreeData,
    setFilteredTreeData,
    treeId,
    setTreeId,
    currentProductId,
    setCurrentProductId,
    checkedData,
    setCheckedData,
    itemsList,
    setItemsList,
    chosenItems,
    setChosenItems,
    chosenFilters,
    setChosenFilters,
    searchQuery,
    setSearchQuery,
    availableHierarchies,
    chosenHierarchy,
    initialCheckedData,
    lastNOptions,
    isDefaultSelection,
    onlyAdvancedMode,
    mode,
    setMode,
    isTreeLoading,
    setIsTreeLoading,
    isFilterLoading,
    setIsFilterLoading,
    getItemFilters,
    availableSoftChars,
    setAvailableSoftChars,
    chosenSoftChars,
    setChosenSoftChars,
    selectedDataCount,
  }: ConstructorProps) => {
    const {
      value: initialTreeId,
      chosenItems: initialChosenItems,
      chosenFilters: initialChosenFilters,
    } = chosenHierarchy;

    const hasInitialized = useRef(false);

    const [firstColWidth, setFirstColWidth] = useState(33);

    const [isSelectVisible, setIsSelectVisible] = useState<{
      [key: string]: boolean;
    }>({});

    useEffect(() => {
      if (!hasInitialized.current && initialCheckedData.length > 0) {
        setCheckedData(initialCheckedData);
        hasInitialized.current = true;
        const initialProductMode = initialCheckedData[0]?.productMode;
        const preferredMode =
          initialProductMode === 'dynamic'
            ? initialCheckedData[0]?.dynamicData?.itemsMode
            : initialProductMode;
        setMode((preferredMode as 'basic' | 'advanced') || 'advanced');
      }
    }, [initialCheckedData]);

    useEffect(() => {
      setTreeId(initialTreeId);
      setChosenItems(initialChosenItems);
      setChosenFilters(initialChosenFilters);
      const initialHierarchy = availableHierarchies.find(
        tree => tree.value === initialTreeId,
      );
      setItemsList(initialHierarchy?.items || []);
    }, [initialTreeId, initialChosenItems, initialChosenFilters]);

    useEffect(() => {
      let availableItems: string[] = [];
      if (mode === 'basic' && chosenItems.includes('ITEM')) {
        availableItems = ['ITEM'];
      } else {
        availableItems = [...chosenItems];
      }
      if (!isTreeLoading) {
        setFilteredTreeData(
          mode === 'basic' ? filterTree(treeData, availableItems) : treeData,
        );
      }
    }, [
      chosenItems,
      chosenFilters,
      itemsList,
      treeId,
      treeData,
      lastNOptions,
      isTreeLoading,
      mode,
    ]);

    const countInfo = useMemo(
      () => ({
        allCount: itemsList?.length,
        checkedCount: chosenItems?.length,
      }),
      [chosenItems, itemsList],
    );

    const handleSelectAllHierarchyChange = () => {
      setIsTreeLoading(true);
      if (!itemsList?.every(item => chosenItems.includes(item))) {
        setChosenItems(itemsList);
      } else {
        setChosenItems([]);
      }
    };

    const toggleIsSelectVisible = (key: string) => {
      setIsSelectVisible(prevState => {
        const newState = Object.keys(prevState).reduce((acc, curr) => {
          acc[curr] = false;
          return acc;
        }, {});
        return {
          ...newState,
          [key]: !prevState[key],
        };
      });
    };

    const handleModeChange = (newMode: typeof mode) => () => {
      setChosenFilters({});
      setIsSelectVisible({});
      setChosenItems([]);
      setCheckedData([]);
      setMode(newMode);
    };

    const handleHierarchyChange = (
      value: string | number,
      options: DataNode & { items: string[] },
    ) => {
      setFilteredTreeData([]);
      setChosenItems([]);
      setTreeId(value);
      setItemsList(options.items);
      setChosenFilters({});
    };

    const handleFilterClear = () => {
      setChosenFilters({});
      setChosenSoftChars({});
    };

    const handleItemsClear = () => {
      setChosenItems([]);
      handleFilterClear();
    };

    const handleProductTitleSelect = (productId: string) => {
      setCurrentProductId(productId);
    };

    const handleRemoveSelectedProduct = (deletedId: string) => {
      setCheckedData(currentData =>
        currentData.filter(node => node.key !== deletedId),
      );
    };

    const handleSelectedProductRearrange = (
      dragIndex: number,
      targetIndex: number,
    ) => {
      const newOrderedCheckedData = [...checkedData];
      const removed = newOrderedCheckedData.splice(dragIndex, 1)[0];
      newOrderedCheckedData.splice(targetIndex, 0, removed);
      setCheckedData(newOrderedCheckedData);
    };

    const maxQuantity = useMemo(
      () => (modalType === selectorModalType.product ? quantity : 30),
      [quantity, modalType],
    );

    const dynamicWarning = useMemo(() => {
      const truncated = checkedData.filter(
        item =>
          item.productMode === 'dynamic' &&
          item.dynamicData?.elementsNum !== undefined &&
          item.dynamicData.elementsNum > item.dynamicData.items.length,
      );
      if (truncated.length === 0) return { show: false, available: 0, all: 0 };
      const available = truncated.reduce(
        (sum, item) => sum + item.dynamicData!.items.length,
        0,
      );
      const all = truncated.reduce(
        (sum, item) => sum + item.dynamicData!.elementsNum!,
        0,
      );
      return { show: true, available, all };
    }, [checkedData]);

    const selectionInfo: SelectionInfoType = {
      selectedDataCount,
      maxQuantity,
    };

    const emptyHierarchyList = availableHierarchies.length === 0;

    return (
      <Container>
        <Resizable
          enable={{ left: false, right: true }}
          // onResizeStop={handleResizeFirst}
          onResize={(e, direction, ref) => {
            const newWidth = (ref.offsetWidth / window.innerWidth) * 100;
            setFirstColWidth(newWidth);
          }}
          minWidth="20%"
          maxWidth="50%"
          defaultSize={{
            width: '25%',
            height: '100%',
          }}
        >
          <ContentHolder>
            {onlyAdvancedMode ? (
              <StyledBtnContainer>
                <StyledBtnTabTitle isActive={mode === 'basic'} onlyAdvancedMode>
                  {t('Basic Mode')}
                </StyledBtnTabTitle>

                <StyledBtnTabTitle
                  isActive={mode === 'advanced'}
                  onlyAdvancedMode
                >
                  {t('Advanced Mode')}
                </StyledBtnTabTitle>
              </StyledBtnContainer>
            ) : (
              <StyledBtnContainer>
                {(isDefaultSelection &&
                  isEqual(checkedData, initialCheckedData)) ||
                checkedData.length === 0 ? (
                  <StyledBtnTabTitle
                    isActive={mode === 'basic'}
                    onClick={handleModeChange('basic')}
                  >
                    {t('Basic Mode')}
                  </StyledBtnTabTitle>
                ) : (
                  <Popconfirm
                    title={t('Changing mode will clear the selection')}
                    onConfirm={handleModeChange('basic')}
                    onCancel={() => {}}
                    okText={t('Change')}
                    cancelText={t('Cancel')}
                    okButtonProps={{ type: 'link' }}
                    cancelButtonProps={{ type: 'link', danger: true }}
                    disabled={mode === 'basic'}
                  >
                    <StyledBtnTabTitle
                      isActive={mode === 'basic'}
                      // disabled //remove when dev add when stage
                    >
                      {t('Basic Mode')}
                    </StyledBtnTabTitle>
                  </Popconfirm>
                )}
                {isDefaultSelection && checkedData.length === 0 ? (
                  <StyledBtnTabTitle
                    isActive={mode === 'advanced'}
                    onClick={handleModeChange('advanced')}
                  >
                    {t('Advanced Mode')}
                  </StyledBtnTabTitle>
                ) : (
                  <Popconfirm
                    title={t('Changing mode will clear the selection')}
                    onConfirm={handleModeChange('advanced')}
                    onCancel={() => {}}
                    okText={t('Change')}
                    cancelText={t('Cancel')}
                    okButtonProps={{ type: 'link' }}
                    cancelButtonProps={{ type: 'link', danger: true }}
                    disabled={mode === 'advanced'}
                    // disabled //remove when dev add when stage
                  >
                    <StyledBtnTabTitle isActive={mode === 'advanced'}>
                      {t('Advanced Mode')}
                    </StyledBtnTabTitle>
                  </Popconfirm>
                )}
              </StyledBtnContainer>
            )}
            {emptyHierarchyList ? (
              <StyledError>
                <h3>{t('No available data')}</h3>
              </StyledError>
            ) : mode === 'basic' ? (
              <BasicHierarchy
                mode={mode}
                formatTitle={formatTitle}
                treeId={treeId}
                handleHierarchyChange={handleHierarchyChange}
                hierarchyItems={availableHierarchies}
                itemsList={itemsList}
                chosenItems={chosenItems}
                setChosenItems={setChosenItems}
                chosenFilters={chosenFilters}
                setChosenFilters={setChosenFilters}
                isSelectVisible={isSelectVisible}
                countInfo={countInfo}
                handleItemsClear={handleItemsClear}
                handleFilterClear={handleFilterClear}
                toggleIsSelectVisible={toggleIsSelectVisible}
                getItemFilters={getItemFilters}
                setIsTreeLoading={setIsTreeLoading}
                isFilterLoading={isFilterLoading}
                setIsFilterLoading={setIsFilterLoading}
              />
            ) : (
              <AdvancedHierarchy
                mode={mode}
                formatTitle={formatTitle}
                treeId={treeId}
                handleHierarchyChange={handleHierarchyChange}
                hierarchyItems={availableHierarchies}
                itemsList={itemsList}
                chosenItems={chosenItems}
                setChosenItems={setChosenItems}
                chosenFilters={chosenFilters}
                setChosenFilters={setChosenFilters}
                isSelectVisible={isSelectVisible}
                countInfo={countInfo}
                handleSelectAllHierarchyChange={handleSelectAllHierarchyChange}
                handleFilterClear={handleFilterClear}
                toggleIsSelectVisible={toggleIsSelectVisible}
                getItemFilters={getItemFilters}
                isFilterLoading={isFilterLoading}
                setIsFilterLoading={setIsFilterLoading}
                setIsTreeLoading={setIsTreeLoading}
                availableSoftChars={availableSoftChars}
                setAvailableSoftChars={setAvailableSoftChars}
                chosenSoftChars={chosenSoftChars}
                setChosenSoftChars={setChosenSoftChars}
              />
            )}
          </ContentHolder>
        </Resizable>
        <Resizable
          enable={{ left: false, right: true }}
          minWidth="20%"
          maxWidth={`${calcSecondColWidth(firstColWidth)}%`}
          defaultSize={{
            width: '37.5%',
            height: '100%',
          }}
        >
          <ContentHolder>
            <StyledTabTitle>{t('Preview')}</StyledTabTitle>
            <ProductTree
              selectionInfo={selectionInfo}
              mode={mode}
              formatTitle={formatTitle}
              filteredTreeData={filteredTreeData}
              setCurrentProductId={setCurrentProductId}
              checkedData={checkedData}
              setCheckedData={setCheckedData}
              chosenItems={chosenItems}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              isLoading={isTreeLoading}
            />
          </ContentHolder>
        </Resizable>

        <TitlesContainer>
          <ProductTitlePane
            currentProductId={currentProductId}
            onChange={handleProductTitleSelect}
            onRemove={(id: string) => handleRemoveSelectedProduct(id)}
            checkedData={checkedData}
            clearAll={() => setCheckedData([])}
            maxQuantity={maxQuantity}
            onRearrange={handleSelectedProductRearrange}
            formatTitle={formatTitle}
            selectionInfo={selectionInfo}
            dynamicWarning={dynamicWarning}
          />
        </TitlesContainer>
      </Container>
    );
  },
);
