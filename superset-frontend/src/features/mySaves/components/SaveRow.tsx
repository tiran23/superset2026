import React, { ReactNode } from 'react';
import moment from 'moment';
import { styled, t } from '@superset-ui/core';
import { AntdCheckbox } from 'src/components';
import Icons from 'src/components/Icons';
import { Tooltip } from 'src/components/Tooltip';
import { SaveItem } from '../types';
import { IconButton, IconLink } from './IconButton';
import { MetaField } from './MetaField';
import { SaveName } from './SaveName';

const ACTION_SIZE = 24;
const CHECKBOX_SIZE = 18;

const Row = styled.div<{ isLarge: boolean; hasThumbnail: boolean }>`
  display: grid;
  grid-template-columns: ${({ theme, hasThumbnail }) =>
    [
      `${CHECKBOX_SIZE - theme.gridUnit * 2}px`,
      hasThumbnail ? `${theme.gridUnit * 22}px` : null,
      'minmax(0, 1fr)',
      `minmax(0, ${theme.gridUnit * 45}px)`,
      `minmax(0, ${theme.gridUnit * 40}px)`,
      `${ACTION_SIZE * 3 + 16}px`,
    ]
      .filter(Boolean)
      .join(' ')};
  column-gap: ${({ theme }) => theme.gridUnit * 6}px;
  align-items: center;
  padding: ${({ theme, isLarge }) =>
      isLarge ? theme.gridUnit * 1.5 : theme.gridUnit * 1.5}px
    ${({ theme }) => theme.gridUnit * 4}px;
  border-radius: ${({ theme }) => theme.gridUnit}px;
  transition: background 0.2s;
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light3};

  &:hover {
    background: ${({ theme }) => theme.colors.grayscale.light4};
  }
`;

const Column = styled.div<{ alignEnd?: boolean }>`
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: ${({ alignEnd }) => (alignEnd ? 'flex-end' : 'stretch')};
  text-align: ${({ alignEnd }) => (alignEnd ? 'right' : 'left')};
  gap: ${({ theme }) => theme.gridUnit * 1.5}px;
  min-width: 0;
`;

const Secondary = styled.div`
  min-width: 0;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

// Сетка 3×2: иконки стоят на своих местах, даже если соседних нет
const Actions = styled.div`
  display: grid;
  grid-template-columns: repeat(3, ${ACTION_SIZE}px);
  grid-auto-rows: ${ACTION_SIZE}px;
  column-gap: 8px;
  row-gap: ${({ theme }) => theme.gridUnit * 1.5}px;
  justify-content: end;
  align-items: center;
  justify-items: center;
`;

const Cell = styled.div<{ column: number; row: number }>`
  grid-column: ${({ column }) => column};
  grid-row: ${({ row }) => row};
  display: flex;
`;

interface Props<T extends SaveItem> {
  item: T;
  isLarge: boolean;
  thumbnail?: ReactNode;
  details: ReactNode;
  preview: ReactNode;
  canEdit: boolean;
  isSelected: boolean;
  onSelect: (checked: boolean) => void;
  isRenaming: boolean;
  onStartRename: () => void;
  onCancelRename: () => void;
  onRename: (name: string) => void;
  onShare: () => void;
  onDelete: () => void;
  // «Ракета»: дашборд с применённым набором, в новой вкладке; показываем,
  // если бэк прислал open
  openUrl?: string;
}

export function SaveRow<T extends SaveItem>({
  item,
  isLarge,
  thumbnail,
  details,
  preview,
  canEdit,
  isSelected,
  onSelect,
  isRenaming,
  onStartRename,
  onCancelRename,
  onRename,
  onShare,
  onDelete,
  openUrl,
}: Props<T>) {
  // Чекбокс и переименование — только у своих; остальные кнопки решает бэк
  const canManage = canEdit && item.isMine;
  const canShare = canEdit && item.actions.includes('share');
  const canDelete = canEdit && item.actions.includes('delete');
  const isItemShared = item.isShared || item.isSharedInternal;
  // На вкладке с «ракетой» (наборы) share стоит перед ней, на остальных —
  // во второй колонке, как раньше
  const hasApplyAction = !!openUrl;
  const formattedUpdatedAt = moment(item.updatedAt).format('DD.MM.YYYY HH:mm');

  return (
    <Row
      isLarge={isLarge}
      hasThumbnail={!!thumbnail}
      data-test="save-row"
      data-id={item.id}
    >
      <div>
        {canManage && (
          <AntdCheckbox
            checked={isSelected}
            onChange={e => onSelect(e.target.checked)}
            data-test="save-row-checkbox"
          />
        )}
      </div>
      {thumbnail}
      <Column>
        <SaveName
          name={item.name}
          isLarge={isLarge}
          isShared={item.isShared}
          isSharedInternal={item.isSharedInternal}
          containDynamic={item.containDynamic}
          canRename={canManage}
          isRenaming={isRenaming}
          onStartRename={onStartRename}
          onCancelRename={onCancelRename}
          onRename={onRename}
        />
        <Secondary>{details}</Secondary>
      </Column>
      <Column alignEnd>
        <MetaField
          label={t('Base')}
          hideLabel
          value={item.order.name}
          isAvailable={item.order.isAvailable}
          unavailableHint={t('You have no access to this order')}
        />
        <MetaField
          label={t('Company')}
          hideLabel
          value={item.company.name}
          isAvailable={item.company.isAvailable}
          unavailableHint={t('You have no access to this company')}
        />
      </Column>
      <Column>
        <MetaField
          label={t('Author')}
          hideLabel
          value={item.ownerUsername}
          variant="italic"
        />
        <Tooltip
          title={t('Last modified: %s', formattedUpdatedAt)}
          placement="top"
        >
          <Secondary>{formattedUpdatedAt}</Secondary>
        </Tooltip>
      </Column>
      <Actions>
        {openUrl && item.actions.includes('open') && (
          <Cell column={2} row={1}>
            <IconLink
              tooltip={t('Open dashboard with this set')}
              href={openUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-test="save-open"
            >
              <Icons.Rocket iconSize="l" />
            </IconLink>
          </Cell>
        )}
        {canShare && (
          <Cell column={hasApplyAction ? 1 : 2} row={1}>
            <IconButton
              tooltip={isItemShared ? t('Unshare') : t('Share')}
              onClick={onShare}
              data-test="save-share"
            >
              <Icons.Full iconSize="l" />
            </IconButton>
          </Cell>
        )}
        {item.actions.includes('preview') && (
          <Cell column={3} row={1}>
            {preview}
          </Cell>
        )}
        {canDelete && (
          <Cell column={3} row={2}>
            <IconButton
              variant="danger"
              onClick={onDelete}
              data-test="save-delete"
            >
              <Icons.Trash iconSize="l" />
            </IconButton>
          </Cell>
        )}
      </Actions>
    </Row>
  );
}
