import React, { useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { AntdCheckbox } from '../../../../../../../components';
import Icons from '../../../../../../../components/Icons';
import { StyledButton } from '../style';
import { Dropdown } from '../../../../../../../components/Dropdown';
import SetDropdownMenu from './SetDropdownMenu';
import SetName from './SetName';
import { Tooltip } from '../../../../../../../components/Tooltip';
import { ShareTypeValue } from '../../types';
import Popover from '../../../../../../../components/Popover';
import SetPreview from './SetPreview';
import SpinLoader from '../../../../components/SpinLoader';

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

const StyledContainer = styled.div`
  ${({ theme }) => `
    background: ${theme.colors.grayscale.light4};
    transition: all 0.3s;
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    padding: 0 ${theme.gridUnit}px 0 ${theme.gridUnit * 2}px;
    border-radius: ${theme.gridUnit}px;
    :hover {
        background: ${theme.colors.grayscale.light3};
    }
  `}
`;

interface Props {
  canEdit: boolean;
  id: number;
  title: string;
  author?: string;
  showAuthor?: boolean;
  isMine: boolean;
  searchTerm: string;
  isSelectionMode: boolean;
  isApplying: boolean;
  firstOptions: { items: string[]; count: number | string };
  makeCopy?: (title: string) => void;
  handleSelect?: (setId: number, selected: boolean) => void;
  selectedSets?: number[];
  onApply?: () => void;
  onRename?: () => void;
  onCopy?: () => void;
  onOverwrite?: () => void;
  onShare?: (type: ShareTypeValue) => void;
  onUnshare?: () => void;
  onDelete?: () => void;
  isExternalUser?: boolean;
  isSharedAll?: boolean;
  isSharedInternal?: boolean;
  onSharedSave?: (title: string) => void;
  onPreviewLoad?: () => Promise<any>;
  activeSelectors?: string[];
  previewVersion?: number;
}

const SetItem = ({
  id,
  canEdit,
  title,
  author,
  showAuthor,
  isMine,
  searchTerm,
  handleSelect,
  selectedSets,
  isSelectionMode,
  isApplying,
  firstOptions,
  onApply = () => {},
  onRename = () => {},
  onCopy = () => {},
  onOverwrite = () => {},
  onShare = () => {},
  onUnshare = () => {},
  onDelete = () => {},
  isExternalUser = true,
  isSharedAll = false,
  isSharedInternal = false,
  onSharedSave,
  onPreviewLoad,
  activeSelectors = [],
  previewVersion = 0,
}: Props) => {
  const theme = useTheme();
  const [menuVisible, setMenuVisible] = useState(false);

  return (
    <Wrapper>
      {canEdit && isMine && handleSelect && selectedSets && (
        <AntdCheckbox
          onChange={e => handleSelect(id, e.target.checked)}
          checked={selectedSets.includes(id)}
        />
      )}
      <StyledContainer>
        <Tooltip
          title={title.length > 100 && !searchTerm ? title : null}
          placement="topLeft"
          mouseEnterDelay={0.5}
          overlayInnerStyle={{ borderRadius: theme.gridUnit }}
        >
          <div style={{ margin: `${theme.gridUnit * 1.5}px 0` }}>
            <SetName title={title} searchTerm={searchTerm} />
            {!isMine && showAuthor && author && (
              <span style={{ color: theme.colors.grayscale.light1 }}>{` (${t(
                'from',
              )} ${author})`}</span>
            )}
            {isSharedAll && (
              <Icons.ShareAltOutlined
                iconSize="l"
                style={{
                  marginLeft: theme.gridUnit,
                  color: theme.colors.grayscale.light1,
                }}
              />
            )}
            {isSharedInternal && !isSharedAll && (
              <Icons.TeamOutlined
                iconSize="l"
                style={{
                  marginLeft: theme.gridUnit,
                  color: theme.colors.grayscale.light1,
                }}
              />
            )}
          </div>
        </Tooltip>
        <ButtonsContainer>
          {isApplying && (
            <SpinLoader size="s" style={{ marginRight: theme.gridUnit }} />
          )}
          <StyledButton buttonStyle="link" onClick={onApply}>
            {isSelectionMode ? (
              <Icons.Message iconSize="l" />
            ) : (
              <Icons.Rocket iconSize="l" />
            )}
          </StyledButton>
          {isSelectionMode ? (
            <Popover
              align={{ offset: [-theme.gridUnit * 0.5, -theme.gridUnit * 0.5] }}
              content={
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    borderRadius: theme.gridUnit,
                    gap: theme.gridUnit,
                  }}
                >
                  {firstOptions?.items?.length > 0 ? (
                    <>
                      {firstOptions.items.map((option, index) => (
                        <span key={index}>{option}</span>
                      ))}
                      {firstOptions.count > 0 && (
                        <span>{`... (+${firstOptions.count})`}</span>
                      )}
                    </>
                  ) : (
                    <span>{t('No options available')}</span>
                  )}
                </div>
              }
              trigger={['click']}
              placement="bottomLeft"
            >
              <div>
                <StyledButton buttonStyle="link">
                  <Icons.Eye iconSize="l" />
                </StyledButton>
              </div>
            </Popover>
          ) : (
            onPreviewLoad && (
              <SetPreview
                key={previewVersion}
                onLoad={onPreviewLoad}
                activeSelectors={activeSelectors}
              />
            )
          )}
          {canEdit && isMine && selectedSets?.length === 0 && (
            <Dropdown
              overlay={
                <SetDropdownMenu
                  onClick={() => setMenuVisible(false)}
                  onApply={onApply}
                  onRename={onRename}
                  onCopy={onCopy}
                  onOverwrite={onOverwrite}
                  onDelete={onDelete}
                  onShare={onShare}
                  onUnshare={onUnshare}
                  isExternalUser={isExternalUser}
                  isShared={isSharedAll || isSharedInternal}
                  isSelectionMode={isSelectionMode}
                />
              }
              trigger={['click']}
              arrow
              visible={menuVisible}
              onVisibleChange={flag => setMenuVisible(flag)}
            />
          )}
          {canEdit && !isMine && onSharedSave && (
            <StyledButton
              buttonStyle="link"
              style={{ marginRight: theme.gridUnit }}
              onClick={() => {
                const editedTitle = showAuthor
                  ? `${title} (${t('by')} ${author})`
                  : title;
                onSharedSave(editedTitle);
              }}
            >
              <Icons.Save iconSize="l" />
            </StyledButton>
          )}
        </ButtonsContainer>
      </StyledContainer>
    </Wrapper>
  );
};

export default React.memo(SetItem);
