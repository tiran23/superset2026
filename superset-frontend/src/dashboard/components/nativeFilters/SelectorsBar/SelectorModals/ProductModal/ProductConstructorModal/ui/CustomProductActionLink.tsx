import React, { useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { Radio } from 'src/components/Radio';
import { StyledModal } from 'src/components/Modal';
import Button from '../../../../../../../../components/Button';
import { ShareType } from '../../../../SelectorsSet/constants';
import { ShareTypeValue } from '../../../../SelectorsSet/types';

/**
 * Local confirm/share modal trigger for custom product actions. Mirrors the
 * sets' SetActionLink UX but lives in (and is owned by) the product module,
 * trimmed to the actions custom products support: share / unshare / delete.
 */
export const CustomProductActionType = {
  SHARE: 'share',
  UNSHARE: 'unshare',
  DELETE: 'delete',
} as const;

export type CustomProductActionType =
  (typeof CustomProductActionType)[keyof typeof CustomProductActionType];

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

const StyledLinkButton = styled(Button)`
  display: flex;
  padding: 0;
  margin: 0;
  color: ${({ theme }) => theme.colors.grayscale.base};
  &.superset-button {
    margin: 0;
  }
  && span {
    margin: 0;
    display: flex;
  }
`;

interface Props {
  modalType: CustomProductActionType;
  onConfirm: (type?: ShareTypeValue) => void;
  onClick?: () => void;
  children?: React.ReactNode;
  isExternalUser?: boolean;
}

export const CustomProductActionLink: React.FC<Props> = ({
  modalType,
  onConfirm,
  onClick,
  children,
  isExternalUser = false,
}) => {
  const theme = useTheme();
  const [isOpen, setOpen] = useState(false);
  const [shareType, setShareType] = useState<ShareTypeValue>(
    isExternalUser ? ShareType.ALL : ShareType.INTERNAL,
  );

  const close = () => setOpen(false);

  const handleClick = () => {
    onClick?.();
    setOpen(true);
  };

  const handleConfirm = () => {
    if (modalType === CustomProductActionType.SHARE) {
      onConfirm(shareType);
    } else {
      onConfirm();
    }
    close();
  };

  const config = (() => {
    switch (modalType) {
      case CustomProductActionType.DELETE:
        return {
          title: t('Delete'),
          description: t('Selected element will be deleted for all users.'),
          primaryName: t('Delete'),
          primaryType: 'danger' as const,
        };
      case CustomProductActionType.UNSHARE:
        return {
          title: t('Unshare'),
          description: t(
            'Are you sure you want to unshare the selected element? It will no longer be available to other users.',
          ),
          primaryName: t('Unshare'),
          primaryType: 'danger' as const,
        };
      case CustomProductActionType.SHARE:
      default:
        return {
          title: t('Share'),
          description: isExternalUser
            ? t(
                'Are you sure you want to share the selected element with everyone?',
              )
            : t('Choose who to share with:'),
          primaryName: t('Share'),
          primaryType: 'primary' as const,
        };
    }
  })();

  return (
    <>
      <StyledLinkButton buttonStyle="link" onClick={handleClick}>
        {children}
      </StyledLinkButton>
      <StyledModalWrapper
        closable={false}
        visible={isOpen}
        title={config.title}
        destroyOnClose
        centered
        onCancel={close}
        footer={[
          <Button key="cancel" onClick={close}>
            {t('Cancel')}
          </Button>,
          <Button
            key="confirm"
            onClick={handleConfirm}
            buttonStyle={config.primaryType}
          >
            {config.primaryName}
          </Button>,
        ]}
      >
        <StyledModalBody>
          {config.description}
          {modalType === CustomProductActionType.SHARE && !isExternalUser && (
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
          )}
        </StyledModalBody>
      </StyledModalWrapper>
    </>
  );
};

export default CustomProductActionLink;
