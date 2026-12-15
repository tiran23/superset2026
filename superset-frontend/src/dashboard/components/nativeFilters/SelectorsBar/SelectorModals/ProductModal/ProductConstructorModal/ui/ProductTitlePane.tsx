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
import React, { useRef } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import type { DataNode } from 'antd/es/tree';
import { Skeleton } from 'antd';
import Icons from '../../../../../../../../components/Icons';
import { Input } from '../../../../../../../../components/Input';
import SelectorTitleContainer from '../../../components/SelectorTitleContainer/SelectorTitleContainer';
import { SelectionInfoType } from '../../../types';
import { ProductOption } from '../../../../../../../features/selectors/types';
import { Tooltip } from '../../../../../../../../components/Tooltip';
import { SortPopover, SortPopoverHandle } from './SortPopover';
import { SortData } from './SortPopover/types';

interface Props {
  onRemove: (id: string) => void;
  onChange: (id: string) => void;
  formatTitle: (value: string, options?: any) => string;
  currentProductId: string;
  checkedData: Array<DataNode & { fullTitle: string }>;
  clearAll: () => void;
  maxQuantity: number;
  onRearrange: (dragIndex: number, targetIndex: number) => void;
  onSortApply?: (data: SortData) => void;
  // Lets the constructor modal reach the sort popover to close it on Esc
  sortRef?: React.Ref<SortPopoverHandle>;
  isSorting?: boolean;
  dynamicWarning: {
    show: boolean;
    available: number;
    all: number;
  };
  selectionInfo?: SelectionInfoType;
  editingDynamicId: string | null;
  editingDynamicName: string;
  isDynamicEditApplyDisabled: boolean;
  onStartEditDynamic: (id: string) => void | Promise<void>;
  onCancelEditDynamic: () => void;
  onAcceptEditDynamic: () => void;
  onEditingNameChange: (name: string) => void;
  mode: 'basic' | 'advanced';
  // Custom product props
  onlyAdvancedMode: boolean;
  canEditCustom: boolean;
  canCreateCustom: boolean;
  isCustomMode: boolean;
  customProductName: string;
  onCustomProductNameChange: (name: string) => void;
  onEnterCustomMode: () => void;
  onStartEditCustom: (product: ProductOption) => void;
  onEnsureCustomLoaded: (product: ProductOption) => Promise<ProductOption>;
}

const StyledTabTitle = styled.div<{ isCustomMode?: boolean }>`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  ${({ theme, isCustomMode }) => `
    color: ${theme.colors.grayscale.dark1};
    border-bottom: 1px solid ${theme.colors.grayscale.light2};
    font-size: ${theme.typography.sizes.m}px;
    font-weight: ${theme.typography.weights.bold};
    padding: ${
      isCustomMode ? `${theme.gridUnit * 1.75}px` : `${theme.gridUnit * 3}px`
    };
  `}
`;

const TextContainer = styled.div`
  height: 100%;
  width: 100%;
  display: flex;
  justify-content: center;
`;

const TabsContainer = styled.div`
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
`;

const StyledTrashIconDisabled = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
`;

const StyledTrashIconActive = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

const SelectionContainer = styled.div`
  position: absolute;
  left: ${({ theme }) => theme.gridUnit * 3}px;
  font-weight: 400;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 1.5}px;
`;

const ActionsContainer = styled.div`
  position: absolute;
  right: ${({ theme }) => theme.gridUnit * 3}px;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const StyledIconButton = styled.button<{ disabled?: boolean }>`
  border: none;
  background: none;
  padding: 0;
  display: flex;
  align-items: center;
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};
  opacity: ${({ disabled }) => (disabled ? 0.3 : 1)};
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  line-height: 1;
  transition: color 0.2s;
  &:hover {
    color: ${({ theme, disabled }) =>
      disabled ? theme.colors.grayscale.dark1 : theme.colors.primary.base};
  }
`;

const StyledCustomButton = styled(StyledIconButton)`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: 700;
`;

const SortingSkeleton = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  .ant-skeleton-input {
    border-radius: ${({ theme }) => theme.gridUnit}px;
    height: ${({ theme }) => theme.gridUnit * 8}px;
    width: 100%;
  }
`;

const ProductTitlePane: React.FC<Props> = ({
  onChange,
  onRemove,
  currentProductId,
  checkedData,
  clearAll,
  maxQuantity,
  onRearrange,
  onSortApply,
  sortRef,
  isSorting = false,
  formatTitle,
  dynamicWarning,
  selectionInfo = null,
  editingDynamicId,
  editingDynamicName,
  isDynamicEditApplyDisabled,
  onStartEditDynamic,
  onCancelEditDynamic,
  onAcceptEditDynamic,
  onEditingNameChange,
  mode,
  onlyAdvancedMode,
  canEditCustom,
  canCreateCustom,
  isCustomMode,
  customProductName,
  onCustomProductNameChange,
  onEnterCustomMode,
  onStartEditCustom,
  onEnsureCustomLoaded,
}) => {
  const productContainerRef = useRef<HTMLDivElement>(null);
  const theme = useTheme();

  const isAnyEditMode = !!editingDynamicId || isCustomMode;
  // Custom products are an advanced-mode feature; disable creating them in basic.
  // Also disable if the user lacks permission to create custom products.
  // onlyAdvancedMode users hide the button entirely
  const isCustomDisabled =
    isAnyEditMode || mode === 'basic' || !canCreateCustom || onlyAdvancedMode;

  const isSortDisabled = checkedData.length === 0 || !!editingDynamicId;

  return (
    <TabsContainer>
      <StyledTabTitle isCustomMode={isCustomMode}>
        {!isCustomMode && selectionInfo && (
          <SelectionContainer>
            {`${selectionInfo.selectedDataCount}/${selectionInfo.maxQuantity}`}
            {dynamicWarning.show && (
              <Tooltip
                placement="right"
                title={`${t(
                  'The number of products in the dynamic elements exceeds the constructor limit',
                )}. ${t('The resulting selection included')} ${
                  dynamicWarning.available
                }/${dynamicWarning.all} ${t('products from the preview area')}`}
              >
                <Icons.AlertSolid
                  iconSize="m"
                  iconColor={theme.colors.warning.base}
                />
              </Tooltip>
            )}
          </SelectionContainer>
        )}
        {isCustomMode ? (
          <Input
            value={customProductName}
            onChange={e => onCustomProductNameChange(e.target.value)}
            placeholder={t('Custom product name')}
            style={{
              maxWidth: theme.gridUnit * 62,
              fontWeight: theme.typography.weights.bold,
              textAlign: 'center',
            }}
            autoFocus
          />
        ) : (
          <TextContainer>{t('Selection')}</TextContainer>
        )}
        <ActionsContainer>
          {!isCustomMode && !onlyAdvancedMode && canEditCustom && (
            <Tooltip
              title={
                !canCreateCustom
                  ? t('The maximum number of custom products has been reached')
                  : t('Create custom product')
              }
            >
              <StyledCustomButton
                onClick={onEnterCustomMode}
                disabled={isCustomDisabled}
              >
                ∑
              </StyledCustomButton>
            </Tooltip>
          )}
          {!isCustomMode && (
            <SortPopover
              ref={sortRef}
              disabled={isSortDisabled}
              onApply={onSortApply}
            />
          )}
          {checkedData.length > 0 && !editingDynamicId ? (
            <StyledTrashIconActive
              iconSize="xl"
              onClick={event => {
                event.stopPropagation();
                clearAll();
              }}
              alt="ClearAll"
            />
          ) : (
            <StyledTrashIconDisabled iconSize="xl" />
          )}
        </ActionsContainer>
      </StyledTabTitle>
      <div
        css={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          marginTop: theme.gridUnit * 2,
        }}
      >
        {isSorting ? (
          <SortingSkeleton>
            {Array.from({ length: 8 }).map((_, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <Skeleton.Input key={i} active size="small" />
            ))}
          </SortingSkeleton>
        ) : (
          <SelectorTitleContainer
            ref={productContainerRef}
            currentSelectorId={currentProductId}
            onChange={onChange}
            onRemove={onRemove}
            formatTitle={formatTitle}
            checkedData={checkedData}
            maxQuantity={maxQuantity}
            onRearrange={onRearrange}
            type="product"
            editingDynamicId={editingDynamicId}
            editingDynamicName={editingDynamicName}
            isDynamicEditApplyDisabled={isDynamicEditApplyDisabled}
            onStartEditDynamic={onStartEditDynamic}
            onCancelEditDynamic={onCancelEditDynamic}
            onAcceptEditDynamic={onAcceptEditDynamic}
            onEditingNameChange={onEditingNameChange}
            onStartEditCustom={onStartEditCustom}
            onEnsureCustomLoaded={onEnsureCustomLoaded}
            isCustomMode={isCustomMode}
            canEditCustom={canEditCustom}
          />
        )}
      </div>
    </TabsContainer>
  );
};

export default ProductTitlePane;
