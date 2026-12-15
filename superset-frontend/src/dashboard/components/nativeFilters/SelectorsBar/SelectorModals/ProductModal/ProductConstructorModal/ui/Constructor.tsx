import { styled, t } from '@superset-ui/core';
import { Resizable } from 're-resizable';
import React, {
  Dispatch,
  memo,
  SetStateAction,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Popconfirm } from 'antd';
import { DataNode } from 'antd/es/tree';
import { isEqual } from 'lodash';
import ProductTitlePane from './ProductTitlePane';
import { calcSecondColWidth, getConstructorMaxQuantity } from '../utils';
import { SelectionInfoType } from '../../../types';
import {
  ProductDictOption,
  ProductOption,
} from '../../../../../../../features/selectors/types';
import CustomProductsList from './CustomProductsList';
import BasicHierarchy from './hierarchy/BasicHierarchy';
import AdvancedHierarchy from './hierarchy/AdvancedHierarchy';
import ProductTree from './ProductTree';
import ShareCustomProductsModal from './ShareCustomProductsModal';
import { ProductHierarchiesApiType } from '../../../../../FilterBar/types';
import { ShareTypeValue } from '../../../../SelectorsSet/types';
import Icons from '../../../../../../../../components/Icons';
import { Tooltip } from '../../../../../../../../components/Tooltip';
import { SortPopoverHandle } from './SortPopover';
import { SortData } from './SortPopover/types';

const Container = styled.div`
  min-height: 0;
  min-width: 0;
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
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  border-right: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

const TitlesContainer = styled.div`
  width: 100%;
  min-width: 0;
`;

const StyledTabTitle = styled.div`
  flex-shrink: 0;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  ${({ theme }) => `
    height: ${theme.gridUnit * 12}px;
    color: ${theme.colors.grayscale.dark1};
    border-bottom: 1px solid ${theme.colors.grayscale.light2};
    font-size: ${theme.typography.sizes.m}px;
    font-weight: ${theme.typography.weights.bold};
    padding: ${theme.gridUnit * 3}px;
  `}
`;

const StyledBtnTabTitle = styled.button<{
  isActive: boolean;
  onlyAdvancedMode?: boolean;
  disabled?: boolean;
}>`
  width: 50%;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  ${({ theme, isActive, onlyAdvancedMode, disabled }) => `
  cursor: ${
    disabled || (onlyAdvancedMode && !isActive) ? 'not-allowed' : 'pointer'
  };
  opacity: ${disabled ? 0.4 : 1};
  color: ${
    isActive ? theme.colors.grayscale.dark1 : theme.colors.grayscale.base
  };
  background-color: ${theme.colors.grayscale.light5};
  &:hover {
    color: ${
      !isActive && !onlyAdvancedMode && !disabled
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
  flex-shrink: 0;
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

const StyledShareIconWrapper = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.gridUnit * 3}px;
  display: flex;
  align-items: center;
`;

const StyledShareIcon = styled(Icons.Full)`
  cursor: pointer;
  color: ${({ theme }) => theme.colors.grayscale.base};
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

interface ConstructorProps {
  className?: string;
  formatTitle: (value: any, options?: any) => any;
  modalType: 'product' | 'productAll';
  quantity: number;
  mode: 'basic' | 'advanced';
  setMode: (nextMode: 'basic' | 'advanced') => void;
  treeData: ProductDictOption[];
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
  isDefaultSelection: boolean;
  onlyAdvancedMode: boolean;
  isTreeLoading?: boolean;
  setIsTreeLoading: Dispatch<SetStateAction<boolean>>;
  isFilterLoading: boolean;
  setIsFilterLoading: Dispatch<SetStateAction<boolean>>;
  getItemFilters: (
    item: string,
    search?: string,
    controller?: AbortController,
  ) => Promise<string[]>;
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
  onSortApply: (data: SortData) => void;
  // Lets the constructor modal reach the sort popover to close it on Esc
  sortRef?: React.Ref<SortPopoverHandle>;
  isSorting: boolean;
  editingDynamicId: string | null;
  editingDynamicName: string;
  isDynamicEditApplyDisabled: boolean;
  onStartEditDynamic: (id: string) => void | Promise<void>;
  onCancelEditDynamic: () => void;
  onAcceptEditDynamic: () => void;
  onEditingNameChange: (name: string) => void;
  // Custom product props
  canEditCustom: boolean;
  canCreateCustom: boolean;
  isCustomMode: boolean;
  customProductName: string;
  onCustomProductNameChange: (name: string) => void;
  onEnterCustomMode: () => void;
  editingCustomId: string | null;
  showCustomProducts: boolean;
  onToggleShowCustomProducts: (show: boolean) => void;
  myCustomProducts: ProductOption[];
  commonCustomProducts: ProductOption[];
  customProductsLoading: boolean;
  onEnsureCustomProductLoaded: (
    product: ProductOption,
  ) => Promise<ProductOption>;
  onEditCustomProduct: (product: ProductOption) => void;
  onCopyCustomProduct: (product: ProductOption) => void;
  onDeleteCustomProduct: (product: ProductOption) => void;
  onShareCustomProduct: (product: ProductOption, type: ShareTypeValue) => void;
  onShareCustomProducts: (ids: number[], type: ShareTypeValue) => void;
  onUnshareCustomProduct: (product: ProductOption) => void;
  onSharedSaveCustomProduct: (product: ProductOption) => void;
  isExternalUser: boolean;
}

export const Constructor = memo(
  ({
    formatTitle,
    modalType,
    quantity,
    treeData,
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
    onSortApply,
    sortRef,
    isSorting,
    editingDynamicId,
    editingDynamicName,
    isDynamicEditApplyDisabled,
    onStartEditDynamic,
    onCancelEditDynamic,
    onAcceptEditDynamic,
    onEditingNameChange,
    // Custom product props
    canEditCustom,
    canCreateCustom,
    isCustomMode,
    customProductName,
    onCustomProductNameChange,
    onEnterCustomMode,
    editingCustomId,
    showCustomProducts,
    onToggleShowCustomProducts,
    myCustomProducts,
    commonCustomProducts,
    customProductsLoading,
    onEnsureCustomProductLoaded,
    onEditCustomProduct,
    onCopyCustomProduct,
    onDeleteCustomProduct,
    onShareCustomProduct,
    onShareCustomProducts,
    onUnshareCustomProduct,
    onSharedSaveCustomProduct,
    isExternalUser,
  }: ConstructorProps) => {
    const {
      value: initialTreeId,
      chosenItems: initialChosenItems,
      chosenFilters: initialChosenFilters,
    } = chosenHierarchy;

    const [firstColWidth, setFirstColWidth] = useState(33);
    const [shareModalOpen, setShareModalOpen] = useState(false);

    const [openedFilters, setOpenedFilters] = useState<{
      [key: string]: boolean;
    }>({});

    const isEditMode = editingDynamicId !== null;
    const isModeSwitchDisabled = isEditMode || isCustomMode;

    const showCustomProductsToggle =
      !onlyAdvancedMode &&
      !isCustomMode &&
      editingCustomId === null &&
      !isEditMode;

    useEffect(() => {
      // When the chosen hierarchy has no value fall back to the first available
      const matchedHierarchy =
        availableHierarchies.find(tree => tree.value === initialTreeId) ||
        availableHierarchies[0];
      setTreeId(matchedHierarchy?.value ?? initialTreeId);
      setChosenItems(initialChosenItems);
      setChosenFilters(initialChosenFilters);
      setItemsList(matchedHierarchy?.items || []);
    }, [initialTreeId, initialChosenItems, initialChosenFilters]);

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
        // Новый массив запускает проверку дерева и при быстром повторном выборе всех уровней.
        setChosenItems([...itemsList]);
      } else {
        setChosenItems([]);
      }
    };

    const toggleOpenedFilters = (key: string) => {
      setOpenedFilters(prevState => {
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
      if (isModeSwitchDisabled) return;
      setChosenFilters({});
      setOpenedFilters({});
      setChosenItems([]);
      setCheckedData([]);
      // Custom products are unavailable in basic mode
      if (newMode === 'basic' && showCustomProducts) {
        onToggleShowCustomProducts(false);
      }
      setMode(newMode);
    };

    const handleHierarchyChange = (
      value: string | number,
      options: DataNode & { items: string[] },
    ) => {
      setOpenedFilters({});
      setChosenItems([]);
      setTreeId(value);
      setItemsList(options.items);
      setChosenFilters({});
    };

    const handleFilterClear = () => {
      setOpenedFilters({});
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
      if (isEditMode) return;
      const newOrderedCheckedData = [...checkedData];
      const removed = newOrderedCheckedData.splice(dragIndex, 1)[0];
      newOrderedCheckedData.splice(targetIndex, 0, removed);
      setCheckedData(newOrderedCheckedData);
    };

    const maxQuantity = useMemo(
      () => getConstructorMaxQuantity(modalType, quantity),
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

    const selectionInfo: SelectionInfoType = isCustomMode
      ? { selectedDataCount: checkedData.length, maxQuantity: Infinity }
      : { selectedDataCount, maxQuantity };

    const emptyHierarchyList = availableHierarchies.length === 0;

    const isDefaultCheckedData = useMemo(
      () => isDefaultSelection && isEqual(checkedData, initialCheckedData),
      [isDefaultSelection, checkedData, initialCheckedData],
    );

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
                {isDefaultCheckedData || checkedData.length === 0 ? (
                  <StyledBtnTabTitle
                    isActive={mode === 'basic'}
                    disabled={isModeSwitchDisabled}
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
                    disabled={mode === 'basic' || isModeSwitchDisabled}
                  >
                    <StyledBtnTabTitle
                      isActive={mode === 'basic'}
                      disabled={isModeSwitchDisabled}
                    >
                      {t('Basic Mode')}
                    </StyledBtnTabTitle>
                  </Popconfirm>
                )}
                {isDefaultSelection && checkedData.length === 0 ? (
                  <StyledBtnTabTitle
                    isActive={mode === 'advanced'}
                    disabled={isModeSwitchDisabled}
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
                    disabled={mode === 'advanced' || isModeSwitchDisabled}
                  >
                    <StyledBtnTabTitle
                      isActive={mode === 'advanced'}
                      disabled={isModeSwitchDisabled}
                    >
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
                openedFilters={openedFilters}
                countInfo={countInfo}
                handleItemsClear={handleItemsClear}
                handleFilterClear={handleFilterClear}
                toggleOpenedFilters={toggleOpenedFilters}
                getItemFilters={getItemFilters}
                setIsTreeLoading={setIsTreeLoading}
                isFilterLoading={isFilterLoading}
                setIsFilterLoading={setIsFilterLoading}
                showCustomProducts={showCustomProducts}
                onToggleShowCustomProducts={onToggleShowCustomProducts}
                showCustomProductsToggle={showCustomProductsToggle}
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
                openedFilters={openedFilters}
                countInfo={countInfo}
                handleSelectAllHierarchyChange={handleSelectAllHierarchyChange}
                handleFilterClear={handleFilterClear}
                toggleOpenedFilters={toggleOpenedFilters}
                getItemFilters={getItemFilters}
                isFilterLoading={isFilterLoading}
                setIsFilterLoading={setIsFilterLoading}
                setIsTreeLoading={setIsTreeLoading}
                availableSoftChars={availableSoftChars}
                setAvailableSoftChars={setAvailableSoftChars}
                chosenSoftChars={chosenSoftChars}
                setChosenSoftChars={setChosenSoftChars}
                showCustomProducts={showCustomProducts}
                onToggleShowCustomProducts={onToggleShowCustomProducts}
                showCustomProductsToggle={showCustomProductsToggle}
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
            <StyledTabTitle>
              {showCustomProducts && !isCustomMode ? (
                <>
                  {t('Custom products')}
                  {canEditCustom && (
                    <StyledShareIconWrapper>
                      <Tooltip title={t('Share custom products')}>
                        <StyledShareIcon
                          iconSize="l"
                          onClick={() => setShareModalOpen(true)}
                        />
                      </Tooltip>
                    </StyledShareIconWrapper>
                  )}
                </>
              ) : (
                t('Preview')
              )}
            </StyledTabTitle>
            <ShareCustomProductsModal
              isOpen={shareModalOpen}
              onClose={() => setShareModalOpen(false)}
              products={myCustomProducts}
              formatTitle={formatTitle}
              onEnsureLoaded={onEnsureCustomProductLoaded}
              onApply={onShareCustomProducts}
              isExternalUser={isExternalUser}
            />
            {showCustomProducts && !isCustomMode ? (
              <CustomProductsList
                canEditCustom={canEditCustom}
                myCustomProducts={myCustomProducts}
                commonCustomProducts={commonCustomProducts}
                checkedData={checkedData}
                setCheckedData={setCheckedData}
                selectionInfo={selectionInfo}
                formatTitle={formatTitle}
                loading={customProductsLoading}
                onEnsureLoaded={onEnsureCustomProductLoaded}
                onCopy={onCopyCustomProduct}
                onEdit={onEditCustomProduct}
                onDelete={onDeleteCustomProduct}
                onShare={onShareCustomProduct}
                onUnshare={onUnshareCustomProduct}
                onSharedSave={onSharedSaveCustomProduct}
                isExternalUser={isExternalUser}
              />
            ) : (
              <ProductTree
                selectionInfo={selectionInfo}
                mode={mode}
                formatTitle={formatTitle}
                treeData={treeData}
                setCurrentProductId={setCurrentProductId}
                checkedData={checkedData}
                setCheckedData={setCheckedData}
                chosenItems={chosenItems}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                isLoading={isTreeLoading}
                isEditMode={isEditMode}
              />
            )}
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
            onSortApply={onSortApply}
            sortRef={sortRef}
            isSorting={isSorting}
            formatTitle={formatTitle}
            selectionInfo={selectionInfo}
            dynamicWarning={dynamicWarning}
            editingDynamicId={editingDynamicId}
            editingDynamicName={editingDynamicName}
            isDynamicEditApplyDisabled={isDynamicEditApplyDisabled}
            onStartEditDynamic={onStartEditDynamic}
            onCancelEditDynamic={onCancelEditDynamic}
            onAcceptEditDynamic={onAcceptEditDynamic}
            onEditingNameChange={onEditingNameChange}
            mode={mode}
            // Custom product props
            onlyAdvancedMode={onlyAdvancedMode}
            canEditCustom={canEditCustom}
            canCreateCustom={canCreateCustom}
            isCustomMode={isCustomMode}
            customProductName={customProductName}
            onCustomProductNameChange={onCustomProductNameChange}
            onEnterCustomMode={onEnterCustomMode}
            onStartEditCustom={onEditCustomProduct}
            onEnsureCustomLoaded={onEnsureCustomProductLoaded}
          />
        </TitlesContainer>
      </Container>
    );
  },
);
