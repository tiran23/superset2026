import React, { useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { Radio } from 'src/components/Radio';
import { StyledModal } from '../../../../../../../../../../components/Modal';
import { SetModalType, ShareTypeValue } from '../../../../../types';
import { SetActionModalType, ShareType } from '../../../../../constants';
import Button from '../../../../../../../../../../components/Button';

const StyledModalWrapper = styled(StyledModal)`
  width: ${({ theme }) => theme.gridUnit * 80}px !important;
  .ant-modal-body {
    padding: 0;
  }
`;

const StyledModalBody = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  display: flex;
  flex-direction: column;
`;

interface SetActionModalProps {
  modalType: SetModalType;
  isOpen: boolean;
  onCancel: () => void;
  onSave: (type?: ShareTypeValue) => void;
  isExternalUser?: boolean;
  isSelectionMode?: boolean;
}

export const Modal = ({
  modalType,
  isOpen,
  onCancel,
  onSave,
  isExternalUser,
  isSelectionMode,
}: SetActionModalProps) => {
  const theme = useTheme();
  const [shareType, setShareType] = useState<ShareTypeValue>(ShareType.ALL);

  const getModalConfig = () => {
    switch (modalType) {
      case SetActionModalType.DELETE:
        return {
          title: t('Delete'),
          description: t('Selected element will be deleted for all users.'),
          primaryButtonName: t('Delete'),
          primaryButtonType: 'danger' as const,
        };
      case SetActionModalType.SHARE:
        return {
          title: t('Share'),
          description: isExternalUser
            ? t(
                'Are you sure you want to share the selected element with everyone?',
              )
            : t('Choose who to share with:'),
          options: (
            <Radio.Group
              value={shareType}
              onChange={e => setShareType(e.target.value)}
              style={{ display: 'flex', flexDirection: 'column' }}
            >
              <Radio
                value={ShareType.ALL}
                style={{ margin: `${theme.gridUnit * 2}px 0px` }}
              >
                {t('Share with everyone')}
              </Radio>
              <Radio value={ShareType.INTERNAL}>
                {t('Share internally only')}
              </Radio>
            </Radio.Group>
          ),
          primaryButtonName: t('Share'),
          primaryButtonType: 'primary' as const,
        };
      case SetActionModalType.UNSHARE:
        return {
          title: t('Unshare'),
          description: t(
            'Are you sure you want to unshare the selected element? It will no longer be available to other users.',
          ),
          primaryButtonName: t('Unshare'),
          primaryButtonType: 'danger' as const,
        };
      case SetActionModalType.OVERWRITE:
        return {
          title: t('Overwrite'),
          description: t(
            isSelectionMode
              ? 'Are you sure you want to overwrite saved selection?'
              : 'Are you sure you want to overwrite set?',
          ),
          primaryButtonName: t('Overwrite'),
          primaryButtonType: 'danger' as const,
        };
      default:
        return {
          title: t('Action'),
          description: '',
          primaryButtonName: t('Confirm'),
          primaryButtonType: 'primary' as const,
          confirmationText: '',
          showConfirmation: false,
        };
    }
  };

  const config = getModalConfig();

  return (
    <StyledModalWrapper
      closable={false}
      visible={isOpen}
      title={config.title}
      destroyOnClose
      centered
      footer={[
        <Button onClick={onCancel}>{t('Cancel')}</Button>,
        <Button
          onClick={() =>
            modalType === SetActionModalType.SHARE
              ? onSave(shareType)
              : onSave()
          }
          buttonStyle={config.primaryButtonType}
        >
          {t(config.primaryButtonName)}
        </Button>,
      ]}
    >
      <StyledModalBody>
        {config.description}
        {!isExternalUser && config.options}
      </StyledModalBody>
    </StyledModalWrapper>
  );
};
