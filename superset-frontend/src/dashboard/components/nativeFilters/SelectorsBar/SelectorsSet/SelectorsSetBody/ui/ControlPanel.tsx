import React, { useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { Divider as AntdDivider, Popconfirm } from 'antd';
import Icons from '../../../../../../../components/Icons';
import { StyledButton } from '../style';
import CreateConfirmTitle from './CreateConfirmTitle';
import ShareConfirmTitle from './ShareConfirmTitle';
import DeleteConfirmTitle from './DeleteConfirmTitle';
import { ShareType } from '../../constants';
import { ShareTypeValue } from '../../types';

const Wrapper = styled.div`
  display: flex;
  justify-content: space-evenly;
  align-items: center;
  margin: auto;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Divider = styled(AntdDivider)`
  border-color: ${({ theme }) => theme.colors.grayscale.light2};
  margin: 0;
`;

interface Props {
  createAction: () => void;
  shareAction: (type: ShareTypeValue) => void;
  deleteAction: () => void;
  canCreate: boolean;
  selectedSets: number[];
  isExternalUser: boolean;
  createdCount: number;
  limit: number;
  isSelectionMode: boolean;
}
const ControlPanel = ({
  createAction,
  shareAction,
  deleteAction,
  canCreate,
  selectedSets,
  isExternalUser,
  createdCount,
  limit,
  isSelectionMode,
}: Props) => {
  const theme = useTheme();
  const [shareType, setShareType] = useState<ShareTypeValue>(
    isExternalUser ? ShareType.ALL : ShareType.INTERNAL,
  );

  return (
    <Wrapper>
      <Popconfirm
        title={
          <CreateConfirmTitle
            isSelectionMode={isSelectionMode}
            createdCount={createdCount}
            limit={limit}
          />
        }
        overlayInnerStyle={{ borderRadius: theme.gridUnit }}
        disabled={canCreate}
        okButtonProps={{ type: 'link' }}
        cancelButtonProps={{ style: { display: 'none' } }}
        placement="bottom"
        getPopupContainer={trigger =>
          (trigger && (trigger.parentElement as HTMLElement)) || document.body
        }
      >
        <StyledButton
          buttonStyle="link"
          onClick={canCreate ? createAction : () => {}}
        >
          <Icons.PlusLarge iconSize="l" />
          <span style={{ marginTop: theme.gridUnit * 0.5 }}>{t('Create')}</span>
        </StyledButton>
      </Popconfirm>
      <Divider type="vertical" />

      <Popconfirm
        title={
          <ShareConfirmTitle
            isExternal={isExternalUser}
            shareType={shareType}
            setShareType={setShareType}
          />
        }
        overlayInnerStyle={{ borderRadius: theme.gridUnit }}
        okButtonProps={{ type: 'link' }}
        okText={t('Apply')}
        cancelText={t('Cancel')}
        cancelButtonProps={{ type: 'link', danger: true }}
        placement="bottom"
        getPopupContainer={trigger =>
          (trigger && (trigger.parentElement as HTMLElement)) || document.body
        }
        onConfirm={() => shareAction(shareType)}
      >
        <StyledButton buttonStyle="link" disabled={selectedSets.length === 0}>
          <Icons.Full iconSize="l" />
          <span style={{ marginTop: theme.gridUnit * 0.5 }}>{t('Share')}</span>
        </StyledButton>
      </Popconfirm>
      <Divider type="vertical" />
      <Popconfirm
        title={<DeleteConfirmTitle />}
        overlayInnerStyle={{ borderRadius: theme.gridUnit }}
        okButtonProps={{ type: 'link' }}
        okText={t('Apply')}
        cancelText={t('Cancel')}
        cancelButtonProps={{ type: 'link', danger: true }}
        placement="bottom"
        getPopupContainer={trigger =>
          (trigger && (trigger.parentElement as HTMLElement)) || document.body
        }
        onConfirm={deleteAction}
      >
        <StyledButton buttonStyle="link" disabled={selectedSets.length === 0}>
          <Icons.Trash iconSize="l" />
          <span style={{ marginTop: theme.gridUnit * 0.5 }}>{t('Delete')}</span>
        </StyledButton>
      </Popconfirm>
    </Wrapper>
  );
};

export default ControlPanel;
