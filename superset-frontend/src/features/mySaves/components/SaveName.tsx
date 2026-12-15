import React, { useEffect, useRef, useState } from 'react';
import { styled, t, useTheme } from '@superset-ui/core';
import { Input } from 'src/components/Input';
import Icons from 'src/components/Icons';
import { Tooltip } from 'src/components/Tooltip';
import { IconButton } from './IconButton';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  min-width: 0;
`;

const Title = styled.span<{ isLarge: boolean }>`
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: ${({ theme, isLarge }) =>
    isLarge ? theme.typography.sizes.l : theme.typography.sizes.m}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  color: ${({ theme }) => theme.colors.grayscale.dark2};
`;

const StatusIcon = styled.span`
  flex-shrink: 0;
  display: flex;
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

// На всю ширину колонки названия, кнопка «Сохранить» — справа
const RenameInput = styled(Input)`
  flex: 1;
`;

interface Props {
  name: string;
  isLarge: boolean;
  isShared: boolean;
  isSharedInternal: boolean;
  containDynamic: boolean;
  canRename: boolean;
  isRenaming: boolean;
  onStartRename: () => void;
  onCancelRename: () => void;
  onRename: (name: string) => void;
}

const ShareStatus = ({
  isShared,
  isSharedInternal,
}: Pick<Props, 'isShared' | 'isSharedInternal'>) => {
  if (!isShared && !isSharedInternal) {
    return null;
  }
  return (
    <Tooltip
      title={
        isShared
          ? t('Available to all users in the company')
          : t('Shared with internal users only')
      }
    >
      <StatusIcon data-test="share-status">
        {isShared ? (
          <Icons.ShareAltOutlined iconSize="l" />
        ) : (
          <Icons.TeamOutlined iconSize="l" />
        )}
      </StatusIcon>
    </Tooltip>
  );
};

export const SaveName = ({
  name,
  isLarge,
  isShared,
  isSharedInternal,
  containDynamic,
  canRename,
  isRenaming,
  onStartRename,
  onCancelRename,
  onRename,
}: Props) => {
  const theme = useTheme();
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<any>(null);
  const titleRef = useRef<HTMLSpanElement>(null);
  const [isTruncated, setIsTruncated] = useState(false);

  // Как в MetaField: подсказка только у обрезанного названия
  const checkTruncation = () => {
    const element = titleRef.current;
    setIsTruncated(!!element && element.scrollWidth > element.clientWidth);
  };

  useEffect(() => {
    if (isRenaming) {
      setDraft(name);
      inputRef.current?.focus();
    }
  }, [isRenaming, name]);

  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === name) {
      onCancelRename();
      return;
    }
    onRename(trimmed);
  };

  if (isRenaming) {
    return (
      <Wrapper>
        <RenameInput
          ref={inputRef}
          value={draft}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setDraft(e.target.value)
          }
          onPressEnter={submit}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key === 'Escape') onCancelRename();
          }}
          onBlur={onCancelRename}
          data-test="rename-input"
        />
        {/* mousedown гасим, чтобы инпут не терял фокус и не отменял правку */}
        <IconButton
          tooltip={t('Save')}
          onMouseDown={e => e.preventDefault()}
          onClick={submit}
          data-test="rename-save"
        >
          <Icons.CheckOutlined iconSize="l" />
        </IconButton>
      </Wrapper>
    );
  }

  return (
    <Wrapper>
      <ShareStatus isShared={isShared} isSharedInternal={isSharedInternal} />
      {containDynamic && (
        <Tooltip title={t('Contain dynamic product')}>
          <StatusIcon data-test="dynamic-status">
            <Icons.BarChartTile iconSize="l" viewBox="5.5 4.5 15 15" />
          </StatusIcon>
        </Tooltip>
      )}
      <Tooltip
        title={isTruncated ? name : null}
        placement="topLeft"
        mouseEnterDelay={0.5}
      >
        <Title ref={titleRef} isLarge={isLarge} onMouseEnter={checkTruncation}>
          {name}
        </Title>
      </Tooltip>
      {canRename && (
        <IconButton
          tooltip={t('Rename')}
          onClick={onStartRename}
          data-test="rename"
          style={{ color: theme.colors.grayscale.dark1 }}
        >
          <Icons.EditOutlined iconSize="l" />
        </IconButton>
      )}
    </Wrapper>
  );
};
