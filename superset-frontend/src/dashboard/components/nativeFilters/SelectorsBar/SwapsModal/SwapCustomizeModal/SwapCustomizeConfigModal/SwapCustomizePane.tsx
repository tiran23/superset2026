import React from 'react';
import { styled, t } from '@superset-ui/core';
import type { DataNode } from 'antd/es/tree';
import SwapTitlePane from './SwapTitlePane';
import { SelectionInfoType } from '../../../SelectorModals/types';

interface Props {
  children?: React.ReactNode;
  onChange: (activeKey: string) => void;
  onRemove: (id: string) => void;
  currentFactId: string;
  checkedData: DataNode[];
  clearAll: () => void;
  onRearrange: (dragIndex: number, targetIndex: number) => void;
  selectionInfo?: SelectionInfoType;
  maxQuantity: number;
}

const Container = styled.div`
  min-height: 0;
  min-width: 0;
  display: flex;
  height: 100%;
  width: 100%;
`;

const ContentHolder = styled.div`
  width: 50%;
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  border-right: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
`;

const TitlesContainer = styled.div`
  min-width: 0;
  width: 50%;
`;

const StyledTabTitle = styled.div`
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  ${({ theme }) => `
  color: ${theme.colors.grayscale.dark1};
  font-size: ${theme.typography.sizes.m}px;
  font-weight: 600;
  padding: ${theme.gridUnit * 3}px;
`}
`;

const SwapCustomizePane: React.FC<Props> = ({
  onChange,
  onRemove,
  children,
  currentFactId,
  checkedData,
  clearAll,
  onRearrange,
  selectionInfo,
  maxQuantity,
}) => (
  <Container>
    <ContentHolder>
      <StyledTabTitle>{t('Hierarchy')}</StyledTabTitle>
      {children}
    </ContentHolder>
    <TitlesContainer>
      <SwapTitlePane
        currentFactId={currentFactId}
        onChange={onChange}
        onRemove={(id: string) => onRemove(id)}
        checkedData={checkedData}
        clearAll={clearAll}
        onRearrange={onRearrange}
        selectionInfo={selectionInfo}
        maxQuantity={maxQuantity}
      />
    </TitlesContainer>
  </Container>
);

export default SwapCustomizePane;
