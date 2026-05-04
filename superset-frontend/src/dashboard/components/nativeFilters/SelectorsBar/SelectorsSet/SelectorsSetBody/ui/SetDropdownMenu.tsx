import React from 'react';
import { t } from '@superset-ui/core';
import { StyledButton, StyledDropdown } from '../style';
import { SetActionLink } from './SetModal/SetActionLink';
import { SetActionModalType } from '../../constants';
import { ShareTypeValue } from '../../types';

interface Props {
  onClick: () => void;
  onRename: () => void;
  onCopy: () => void;
  onOverwrite: () => void;
  onApply: () => void;
  onDelete: () => void;
  onShare: (type: ShareTypeValue) => void;
  onUnshare: () => void;
  isExternalUser: boolean;
  isShared: boolean;
  isSelectionMode: boolean;
}
const SetDropdownMenu = ({
  onClick,
  onRename,
  onCopy,
  onOverwrite,
  onApply,
  onDelete,
  onShare,
  onUnshare,
  isExternalUser,
  isShared,
  isSelectionMode,
}: Props) => {
  const handleRename = () => {
    onRename();
    onClick();
  };
  const handleCopy = () => {
    onCopy();
    onClick();
  };
  const handleOverwrite = () => {
    onOverwrite();
    onClick();
  };
  const handleApply = () => {
    onApply();
    onClick();
  };
  const handleDelete = () => {
    onDelete();
    onClick();
  };
  const handleShare = (type: ShareTypeValue) => {
    onShare(type);
    onClick();
  };
  const handleUnshare = () => {
    onUnshare();
    onClick();
  };
  return (
    <StyledDropdown>
      <StyledButton buttonStyle="link" onClick={handleApply}>
        {t('Apply')}
      </StyledButton>
      <StyledButton buttonStyle="link" onClick={handleCopy}>
        {t('Copy')}
      </StyledButton>
      <StyledButton buttonStyle="link" onClick={handleRename}>
        {t('Rename')}
      </StyledButton>
      <SetActionLink
        modalType={SetActionModalType.OVERWRITE}
        onConfirm={handleOverwrite}
        onClick={onClick}
        isSelectionMode={isSelectionMode}
      >
        {t('Overwrite')}
      </SetActionLink>
      <SetActionLink
        modalType={SetActionModalType.SHARE}
        onConfirm={handleShare}
        onClick={onClick}
        isExternalUser={isExternalUser}
      >
        {t('Share')}
      </SetActionLink>
      {isShared && (
        <SetActionLink
          modalType={SetActionModalType.UNSHARE}
          onConfirm={handleUnshare}
          onClick={onClick}
        >
          {t('Unshare')}
        </SetActionLink>
      )}
      <SetActionLink
        modalType={SetActionModalType.DELETE}
        onConfirm={handleDelete}
        onClick={onClick}
      >
        {t('Delete')}
      </SetActionLink>
    </StyledDropdown>
  );
};
export default SetDropdownMenu;
