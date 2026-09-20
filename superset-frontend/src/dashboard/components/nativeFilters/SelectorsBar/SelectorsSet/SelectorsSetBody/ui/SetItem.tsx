import React, { useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { AntdCheckbox } from '../../../../../../../components';
import Icons from '../../../../../../../components/Icons';
import { StyledButton } from '../style';
import { Dropdown } from '../../../../../../../components/Dropdown';
import SetDropdownMenu from './SetDropdownMenu';
import SetName from './SetName';
import { SetActionLink } from './SetModal/SetActionLink';
import { Tooltip } from '../../../../../../../components/Tooltip';
import { ShareTypeValue } from '../../types';
import { CopyType, SetActionModalType } from '../../constants';
import SetPreview from './SetPreview';
import SpinLoader from '../../../../components/SpinLoader';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  width: 100%;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const ButtonsContainer = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  margin-left: ${({ theme }) => theme.gridUnit}px;
`;

const StyledBarChartTile = styled(Icons.BarChartTile)`
  margin-left: ${({ theme }) => theme.gridUnit}px;
  margin-top: ${({ theme }) => -theme.gridUnit * 1.25}px;
  margin-bottom: ${({ theme }) => -theme.gridUnit}px;
  vertical-align: middle;

  && svg {
    width: ${({ theme }) => theme.gridUnit * 6}px;
    height: ${({ theme }) => theme.gridUnit * 6}px;
  }

  path {
    fill: ${({ theme }) => theme.colors.grayscale.light1};
  }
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
  makeCopy?: (title: string) => void;
  handleSelect?: (setId: number, selected: boolean) => void;
  selectedSets?: number[];
  onApply?: () => void;
  onRename?: () => void;
  onCopy?: () => void;
  onDeepCopy?: () => void;
  onOverwrite?: () => void;
  onShare?: (type: ShareTypeValue) => void;
  onUnshare?: () => void;
  onDelete?: () => void;
  isExternalUser?: boolean;
  isSharedAll?: boolean;
  isSharedInternal?: boolean;
  customProductIds?: number[];
  availableCustomCount?: number;
  canEditCustom?: boolean;
  onPreviewLoad?: () => Promise<any>;
  activeSelectors?: string[];
  previewVersion?: number;
  containDynamic?: boolean;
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
  onApply = () => {},
  onRename = () => {},
  onCopy = () => {},
  onDeepCopy = () => {},
  onOverwrite = () => {},
  onShare = () => {},
  onUnshare = () => {},
  onDelete = () => {},
  isExternalUser = true,
  isSharedAll = false,
  isSharedInternal = false,
  customProductIds = [],
  availableCustomCount = 0,
  canEditCustom = false,
  onPreviewLoad,
  activeSelectors = [],
  previewVersion = 0,
  containDynamic = false,
}: Props) => {
  const theme = useTheme();
  const [menuVisible, setMenuVisible] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);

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
            {containDynamic && <StyledBarChartTile />}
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
          {(isApplying || previewLoading) && (
            <SpinLoader size="s" style={{ marginRight: theme.gridUnit }} />
          )}
          <StyledButton buttonStyle="link" onClick={onApply}>
            {isSelectionMode ? (
              <Icons.Message iconSize="l" />
            ) : (
              <Icons.Rocket iconSize="l" />
            )}
          </StyledButton>
          {onPreviewLoad && (
            <SetPreview
              key={previewVersion}
              onLoad={onPreviewLoad}
              activeSelectors={activeSelectors}
              isSelectionMode={isSelectionMode}
              onLoadingChange={setPreviewLoading}
            />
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
              getPopupContainer={trigger =>
                trigger.parentElement || document.body
              }
              align={{ offset: [-theme.gridUnit * 1.5, theme.gridUnit * 0.2] }}
            />
          )}
          {canEdit &&
            !isMine &&
            (customProductIds.length > 0 ? (
              <SetActionLink
                modalType={SetActionModalType.COPY}
                onConfirm={copyType =>
                  copyType === CopyType.DEEP ? onDeepCopy() : onCopy()
                }
                isSelectionMode={isSelectionMode}
                isDeepCopyDisabled={
                  !canEditCustom ||
                  customProductIds.length > availableCustomCount
                }
              >
                <Icons.Save iconSize="l" />
              </SetActionLink>
            ) : (
              <StyledButton
                buttonStyle="link"
                style={{ marginRight: theme.gridUnit }}
                onClick={onCopy}
              >
                <Icons.Save iconSize="l" />
              </StyledButton>
            ))}
        </ButtonsContainer>
      </StyledContainer>
    </Wrapper>
  );
};

export default React.memo(SetItem);
