import React from 'react';
import { styled, t } from '@superset-ui/core';
import { Tooltip } from 'src/components/Tooltip';
import Icons from 'src/components/Icons';
import { useSwapClipboard } from './SwapClipboardContext';
import { SwapClipboardPayload } from '../utils/swapClipboard';

export type CopyPasteMode = 'option' | 'group-item';

const ButtonsRow = styled.div`
  display: inline-flex;
  align-items: stretch;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid ${({ theme }) => theme.colors.primary.light2};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background-color: ${({ theme }) => theme.colors.grayscale.light5};

  & > span {
    display: inline-flex;
  }
`;

const ActionButton = styled.button<{
  disabled?: boolean;
  $withDivider?: boolean;
}>`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  margin: 0;
  padding: ${({ theme }) => theme.gridUnit}px
    ${({ theme }) => theme.gridUnit * 2}px;
  border: none;
  border-right: ${({ theme, $withDivider }) =>
    $withDivider ? `1px solid ${theme.colors.primary.light2}` : 'none'};
  background: transparent;
  color: ${({ theme, disabled }) =>
    disabled ? theme.colors.grayscale.light1 : theme.colors.primary.base};
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  font-weight: ${({ theme }) => theme.typography.weights.medium};
  line-height: 1;
  white-space: nowrap;
  height: 100%;

  &:hover:not(:disabled) {
    background-color: ${({ theme }) => theme.colors.primary.light4};
  }

  &:disabled {
    background-color: ${({ theme }) => theme.colors.grayscale.light4};
  }
`;

const getCopyTooltip = (mode: CopyPasteMode) =>
  mode === 'option'
    ? t('Copy this swap option as JSON to the clipboard.')
    : t('Copy this fact group as JSON to the clipboard.');

const getPasteTooltip = (
  mode: CopyPasteMode,
  payload: SwapClipboardPayload | null,
) => {
  if (!payload) {
    return t('Paste JSON from the clipboard.');
  }

  if (mode === 'option') {
    if (payload.kind === 'group-item') {
      return t(
        'Paste the copied fact group as a new group in this option. Facts missing from the dataset will be skipped.',
      );
    }
    if (payload.group) {
      return t(
        'Paste the copied group option here. Replaces the name and groups. Cannot be pasted into a single option.',
      );
    }
    return t(
      'Paste the copied single option here. Replaces the name and facts. Cannot be pasted into a group option.',
    );
  }

  if (payload.kind === 'group-item') {
    return t(
      'Replace this group with the copied fact group. Facts missing from the dataset will be skipped.',
    );
  }
  return t(
    'A full swap option is copied. Paste it with the option Copy/Paste buttons, not into a single group.',
  );
};

interface CopyPasteButtonsProps {
  onCopy: () => void;
  onPaste: () => void;
  mode: CopyPasteMode;
  copyDisabled?: boolean;
}

export const CopyPasteButtons = ({
  onCopy,
  onPaste,
  mode,
  copyDisabled = false,
}: CopyPasteButtonsProps) => {
  const { payload } = useSwapClipboard();

  return (
    <ButtonsRow
      onClick={event => event.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
    >
      <Tooltip
        title={getCopyTooltip(mode)}
        overlayInnerStyle={{ maxWidth: 280 }}
      >
        <span>
          <ActionButton
            type="button"
            $withDivider
            disabled={copyDisabled}
            aria-label={getCopyTooltip(mode)}
            onClick={event => {
              event.stopPropagation();
              if (!copyDisabled) {
                onCopy();
              }
            }}
          >
            <Icons.CopyOutlined iconSize="m" />
            {t('Copy')}
          </ActionButton>
        </span>
      </Tooltip>
      <Tooltip
        title={getPasteTooltip(mode, payload)}
        overlayInnerStyle={{ maxWidth: 280 }}
      >
        <span>
          <ActionButton
            type="button"
            aria-label={getPasteTooltip(mode, payload)}
            onClick={event => {
              event.stopPropagation();
              onPaste();
            }}
          >
            <Icons.SnippetsOutlined iconSize="m" />
            {t('Paste')}
          </ActionButton>
        </span>
      </Tooltip>
    </ButtonsRow>
  );
};
