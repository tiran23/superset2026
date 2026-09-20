import React, { useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import SetName from '../SelectorsSetBody/ui/SetName';
import { Tooltip } from '../../../../../../components/Tooltip';
import SetPreview from '../SelectorsSetBody/ui/SetPreview';
import SpinLoader from '../../../components/SpinLoader';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  width: 100%;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const ButtonsContainer = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  margin-left: ${({ theme }) => theme.gridUnit}px;
`;

const StyledContainer = styled.div<{ selected: boolean }>`
  ${({ theme, selected }) => `
    background: ${
      selected ? theme.colors.primary.light2 : theme.colors.grayscale.light4
    };
    transition: all 0.3s;
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    padding: 0 ${theme.gridUnit}px 0 ${theme.gridUnit * 2}px;
    border-radius: ${theme.gridUnit}px;
    cursor: pointer;
    :hover {
        background: ${
          selected ? theme.colors.primary.light1 : theme.colors.grayscale.light3
        };
    }
  `}
`;

interface Props {
  id: number;
  title: string;
  author?: string;
  showAuthor?: boolean;
  isMine: boolean;
  searchTerm: string;
  onPreviewLoad: () => Promise<any>;
  activeSelectors: string[];
  handleSelect: (setId: number) => void;
  selectedId: number | undefined;
}

const SelectionSetItem = ({
  id,
  title,
  author,
  showAuthor,
  isMine,
  searchTerm,
  onPreviewLoad,
  activeSelectors,
  handleSelect,
  selectedId,
}: Props) => {
  const theme = useTheme();
  const [previewLoading, setPreviewLoading] = useState(false);

  return (
    <Wrapper>
      <StyledContainer
        selected={id === selectedId}
        onClick={() => handleSelect(id)}
      >
        <Tooltip
          title={title.length > 100 && !searchTerm ? title : null}
          placement="topLeft"
          mouseEnterDelay={0.5}
          overlayInnerStyle={{ borderRadius: theme.gridUnit }}
        >
          <div style={{ margin: `${theme.gridUnit * 1.5}px 0` }}>
            <SetName title={title} searchTerm={searchTerm} maxLength={100} />
            {!isMine && showAuthor && author && (
              <span style={{ color: theme.colors.grayscale.light1 }}>{` (${t(
                'by',
              )} ${author})`}</span>
            )}
          </div>
        </Tooltip>
        <ButtonsContainer onClick={e => e.stopPropagation()}>
          {previewLoading && (
            <SpinLoader size="s" style={{ marginRight: theme.gridUnit }} />
          )}
          <SetPreview
            onLoad={onPreviewLoad}
            activeSelectors={activeSelectors}
            isSelectionMode
            onLoadingChange={setPreviewLoading}
          />
        </ButtonsContainer>
      </StyledContainer>
    </Wrapper>
  );
};
export default SelectionSetItem;
