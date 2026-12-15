import React, { useRef } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import type { DataNode } from 'antd/es/tree';
import Icons from 'src/components/Icons';
import SelectorTitleContainer from '../../../SelectorModals/components/SelectorTitleContainer/SelectorTitleContainer';
import { SelectionInfoType } from '../../../SelectorModals/types';

interface Props {
  onRemove: (id: string) => void;
  onChange: (id: string) => void;
  currentFactId: string;
  checkedData: DataNode[];
  clearAll: () => void;
  onRearrange: (dragIndex: number, targetIndex: number) => void;
  selectionInfo?: SelectionInfoType;
  maxQuantity: number;
}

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

const TextContainer = styled.div`
  height: 100%;
  width: 100%;
  display: flex;
  justify-content: center;
  margin-left: 40px;
`;

const SelectionContainer = styled.div`
  font-weight: 400;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  margin-right: 40px;
`;

const TabsContainer = styled.div`
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
`;

const StyledTrashIconDisabled = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.light3};
  margin-right: ${({ theme }) => theme.gridUnit * 3}px;
`;

const StyledTrashIconActive = styled(Icons.Trash)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin-right: ${({ theme }) => theme.gridUnit * 3}px;
  cursor: pointer;
`;

const SwapTitlePane: React.FC<Props> = ({
  onChange,
  onRemove,
  currentFactId,
  checkedData,
  clearAll,
  onRearrange,
  selectionInfo = null,
  maxQuantity,
}) => {
  const factsContainerRef = useRef<HTMLDivElement>(null);
  const theme = useTheme();

  const hasRemovableFacts = checkedData.length > 0;

  return (
    <TabsContainer>
      <StyledTabTitle>
        <TextContainer>{t('Selection')}</TextContainer>
        {selectionInfo && (
          <SelectionContainer>
            {selectionInfo.selectedDataCount}/{selectionInfo.maxQuantity}
          </SelectionContainer>
        )}
        {hasRemovableFacts ? (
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
      </StyledTabTitle>
      <div
        css={{
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          marginTop: theme.gridUnit * 2,
        }}
      >
        <SelectorTitleContainer
          ref={factsContainerRef}
          currentSelectorId={currentFactId}
          onChange={onChange}
          onRemove={onRemove}
          checkedData={checkedData}
          onRearrange={onRearrange}
          formatTitle={value => value}
          type="fact"
          maxQuantity={maxQuantity}
        />
      </div>
    </TabsContainer>
  );
};

export default SwapTitlePane;
