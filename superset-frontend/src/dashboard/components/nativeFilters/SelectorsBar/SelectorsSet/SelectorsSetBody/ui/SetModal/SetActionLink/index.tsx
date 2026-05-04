import React, { useCallback, useState } from 'react';
import { SetActionModal } from '../SetActionModal';
import { SetModalType, ShareTypeValue } from '../../../../types';
import { StyledButton } from '../../../style';

export interface Props {
  modalType: SetModalType;
  onConfirm: (type?: ShareTypeValue) => void;
  onClick?: () => void;
  children?: React.ReactNode;
  isExternalUser?: boolean;
  isSelectionMode?: boolean;
}

export const SetActionLink: React.FC<Props> = ({
  modalType,
  onConfirm,
  onClick,
  children,
  isExternalUser,
  isSelectionMode,
}) => {
  const [isOpen, setOpen] = useState(false);

  const close = useCallback(() => {
    setOpen(false);
  }, [setOpen]);

  const handleConfirm = useCallback(
    (type: ShareTypeValue) => {
      if (onConfirm) {
        if (type) {
          onConfirm(type);
        } else {
          onConfirm();
        }
      }
      close();
    },
    [onConfirm, close],
  );

  const handleClick = useCallback(() => {
    if (onClick) {
      onClick();
    }
    setOpen(true);
  }, [setOpen, onClick]);

  return (
    <>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <StyledButton buttonStyle="link" onClick={handleClick}>
        {children}
      </StyledButton>
      <SetActionModal
        isSelectionMode={isSelectionMode}
        modalType={modalType}
        isOpen={isOpen}
        onSave={handleConfirm}
        onCancel={close}
        isExternalUser={isExternalUser}
      />
    </>
  );
};

export default React.memo(SetActionLink);
