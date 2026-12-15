import React, { useEffect, useMemo, useState } from 'react';
import { isEqual } from 'lodash';
import { css, styled, t, useTheme } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import { Skeleton } from 'antd';
import type { DataNode, TreeProps } from 'antd/es/tree';
import Icons from 'src/components/Icons';
import ErrorBoundary from 'src/components/ErrorBoundary';
import { StyledModal } from 'src/components/Modal';
import { Tree } from 'src/components/Tree';
import useEffectEvent from 'src/hooks/useEffectEvent';
import Footer from 'src/dashboard/components/nativeFilters/components/Footer/Footer';
import { matchesSearch, parseSearchQuery } from 'src/utils/advancedSearch';
import {
  FactColumn,
  FactGroup,
  SwapData,
} from 'src/dashboard/features/facts/types';
import { RootState } from 'src/dashboard/types';
import SwapCustomizePane from './SwapCustomizePane';
import {
  buildSwapFolderTreeData,
  collectSwapFactKeys,
  getExternalCodeLabel,
} from '../utils';
import { fetchSwapFolders, SwapFoldersResponse } from '../api/swapFoldersApi';
import { getTextFromElement } from '../../../SelectorModals/utils';
import { SelectionInfoType } from '../../../SelectorModals/types';

const MODAL_MARGIN = 16;
const MIN_WIDTH = 880;

const StyledModalWrapper = styled(StyledModal)<{ expanded: boolean }>`
  min-width: ${MIN_WIDTH}px;
  width: ${({ expanded }) => (expanded ? '100%' : MIN_WIDTH)} !important;

  @media (max-width: ${MIN_WIDTH + MODAL_MARGIN * 2}px) {
    width: 100% !important;
    min-width: auto;
  }

  .ant-modal-body {
    display: flex;
    flex-direction: column;
    height: 550px;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }

  .ant-modal-header,
  .ant-modal-footer {
    flex: 0 0 auto;
  }

  ${({ expanded }) =>
    expanded &&
    css`
      height: 100%;

      .ant-modal-body {
        flex: 1 1 auto;
      }
      .ant-modal-content {
        height: 100%;
      }
    `}
`;

const StyledModalBody = styled.div`
  display: flex;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  flex-direction: row;
  flex: 1;
`;

const StyledExpandButtonWrapper = styled.div`
  margin-left: ${({ theme }) => theme.gridUnit * 4}px;
`;

type CheckedFact = { key: string; title: string };

export interface SwapCustomizeConfigModalProps {
  isOpen: boolean;
  swap: SwapData;
  onSave: (checkedFacts: CheckedFact[]) => void;
  onCancel: () => void;
}

function SwapCustomizeConfigModal({
  isOpen,
  swap,
  onSave,
  onCancel,
}: SwapCustomizeConfigModalProps) {
  const { externalCodes = [] } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const theme = useTheme();

  const maxQuantity = swap.constructorCount ?? 1;
  // Факт по умолчанию — то, что показывает селектор, пока кастомизации нет.
  // Это просто значение по умолчанию: его можно снять, как и любое другое
  const defaultFactKey = `${swap.defaultValue.id}`;

  const [folders, setFolders] = useState<SwapFoldersResponse>({
    folders: [],
    links: [],
  });
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;

    let isActual = true;
    setIsLoading(true);
    fetchSwapFolders()
      .then(foldersResponse => {
        if (isActual) setFolders(foldersResponse);
      })
      .finally(() => {
        if (isActual) setIsLoading(false);
      });

    return () => {
      isActual = false;
    };
  }, [isOpen]);

  // Недоступные для ордера факты в дерево не попадают: они помечены `disable`
  // в `getAvailableSwapsData`
  const treeData = useMemo(
    () => buildSwapFolderTreeData(swap, externalCodes, folders),
    [swap, externalCodes, folders],
  );
  // Отмечать можно только сами факты, папки показаны для навигации
  const checkableKeys = useMemo(
    () => collectSwapFactKeys(treeData),
    [treeData],
  );

  // При повторном открытии модалки восстанавливаем ранее сохранённую выборку
  const initialCheckedData: CheckedFact[] = useMemo(() => {
    const values = [swap.defaultValue, ...swap.swapValues] as Array<
      FactColumn | FactGroup
    >;
    const savedIds = swap.customizedSwapIds?.length
      ? swap.customizedSwapIds
      : [defaultFactKey];

    return savedIds
      .map(id => values.find(value => `${value.id}` === id))
      .filter(Boolean)
      .map(value => ({
        key: `${value!.id}`,
        title:
          'columnName' in value!
            ? getExternalCodeLabel(externalCodes, value!.columnName)
            : value!.groupName,
      }));
  }, [swap, externalCodes, defaultFactKey]);

  const [checkedData, setCheckedData] =
    useState<CheckedFact[]>(initialCheckedData);
  const [currentFactId, setCurrentFactId] = useState<string>(
    initialCheckedData[0]?.key ?? '0',
  );
  const [saveAlertVisible, setSaveAlertVisible] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setCheckedData(initialCheckedData);
    setCurrentFactId(initialCheckedData[0]?.key ?? '0');
  }, [initialCheckedData]);

  const getKeys = (data: CheckedFact[]) => data.map(element => element.key);

  const handleCheck: TreeProps['onCheck'] = (_, info) => {
    if (info.checked && checkedData.length === maxQuantity) {
      return;
    }
    const checkedNodes = info.checked
      ? [
          ...checkedData,
          {
            title: getTextFromElement(info.node.title),
            key: `${info.node.key}`,
          },
        ]
      : checkedData.filter(node => node.key !== info.node.key);

    setCheckedData(checkedNodes);
    setCurrentFactId(checkedNodes.length ? checkedNodes[0].key : '0');
  };

  const handleSelectAllChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    allKeys: DataNode[],
    searchValue = '',
  ) => {
    const parsedSearch = parseSearchQuery(searchValue);
    const searchedData = allKeys
      .filter(item => checkableKeys.has(item.key))
      .filter(item => matchesSearch((item.title as string) ?? '', parsedSearch))
      .map(item => ({ key: `${item.key}`, title: item.title as string }));

    setCheckedData(prev => {
      if (!e.target.checked) {
        return prev.filter(
          item => !searchedData.some(node => node.key === item.key),
        );
      }

      const toAdd = searchedData.filter(
        node => !prev.some(item => item.key === node.key),
      );
      // Повторный клик по выбранной группе снимает с неё отметку
      if (!toAdd.length || prev.length === maxQuantity) {
        return prev.filter(
          item => !searchedData.some(node => node.key === item.key),
        );
      }

      return [...prev, ...toAdd].slice(0, maxQuantity);
    });
  };

  const handleRearrange = (dragIndex: number, targetIndex: number) => {
    const newOrderedCheckedData = [...checkedData];
    const removed = newOrderedCheckedData.splice(dragIndex, 1)[0];
    newOrderedCheckedData.splice(targetIndex, 0, removed);
    setCheckedData(newOrderedCheckedData);
  };

  const handleRemoveItem = (deletedId: string) => {
    setCheckedData(currentData =>
      currentData.filter(node => node.key !== deletedId),
    );
  };

  const handleClearAllItems = () => {
    setCheckedData([]);
    setCurrentFactId('0');
  };

  const resetForm = () => {
    setCheckedData(initialCheckedData);
    setCurrentFactId(initialCheckedData[0]?.key ?? '0');
    setSaveAlertVisible(false);
  };

  const handleSave = () => {
    onSave(checkedData);
  };

  const handleConfirmCancel = () => {
    resetForm();
    onCancel();
  };

  const handleCancel = () => {
    if (!isEqual(checkedData, initialCheckedData)) {
      setSaveAlertVisible(true);
    } else {
      handleConfirmCancel();
    }
  };

  const toggleExpand = useEffectEvent(() => {
    setExpanded(!expanded);
  });
  const ToggleIcon = expanded
    ? Icons.FullscreenExitOutlined
    : Icons.FullscreenOutlined;

  const factsTree = useMemo(
    () => (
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
        {isLoading ? (
          <Skeleton active paragraph={{ rows: 6 }} title={false} />
        ) : (
          <Tree
            initialData={treeData}
            handleCheck={handleCheck}
            checkedKeys={checkedData.length ? getKeys(checkedData) : []}
            handleSelectAllChange={handleSelectAllChange}
            withSearch
            fillHeight
            checkable
            checkStrictly
            withCount
            withSelectAll
            withToggle
          />
        )}
      </div>
    ),
    [treeData, checkedData, isLoading],
  );

  const selectionInfo: SelectionInfoType = {
    selectedDataCount: checkedData.length,
    maxQuantity,
  };

  const swapName = swap?.name || '';

  return (
    <StyledModalWrapper
      visible={isOpen}
      maskClosable={false}
      title={`${t('Facts')}: ${swapName}`}
      expanded={expanded}
      destroyOnClose
      onCancel={handleCancel}
      onOk={handleSave}
      centered
      footer={
        <div
          css={css`
            display: flex;
            justify-content: flex-end;
            align-items: flex-end;
          `}
        >
          <Footer
            applyTitle="Apply"
            onDismiss={() => setSaveAlertVisible(false)}
            onCancel={handleCancel}
            handleSave={handleSave}
            canSave={
              !isEqual(checkedData, initialCheckedData) && !!checkedData.length
            }
            saveAlertVisible={saveAlertVisible}
            onConfirmCancel={handleConfirmCancel}
          />
          {!saveAlertVisible && (
            <StyledExpandButtonWrapper>
              <ToggleIcon
                iconSize="l"
                iconColor={theme.colors.grayscale.dark2}
                onClick={toggleExpand}
              />
            </StyledExpandButtonWrapper>
          )}
        </div>
      }
    >
      <ErrorBoundary>
        <StyledModalBody>
          <SwapCustomizePane
            onRemove={handleRemoveItem}
            onChange={setCurrentFactId}
            currentFactId={currentFactId}
            checkedData={checkedData}
            clearAll={handleClearAllItems}
            onRearrange={handleRearrange}
            selectionInfo={selectionInfo}
            maxQuantity={maxQuantity}
          >
            {factsTree}
          </SwapCustomizePane>
        </StyledModalBody>
      </ErrorBoundary>
    </StyledModalWrapper>
  );
}

export default React.memo(SwapCustomizeConfigModal);
