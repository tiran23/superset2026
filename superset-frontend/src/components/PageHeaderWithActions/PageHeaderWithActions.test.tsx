/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import React, { ReactNode, ReactElement, useCallback, useState } from 'react';
import { css, styled, SupersetTheme, t, useTheme } from '@superset-ui/core';
import { AntdDropdown, AntdDropdownProps } from 'src/components';
import { TooltipPlacement } from 'src/components/Tooltip';
import Markdown from 'markdown-to-jsx';
import {
  DynamicEditableTitle,
  DynamicEditableTitleProps,
} from '../DynamicEditableTitle';
import CertifiedBadge, { CertifiedBadgeProps } from '../CertifiedBadge';
import FaveStar, { FaveStarProps } from '../FaveStar';
import Icons from '../Icons';
import Button from '../Button';
import { StyledModal } from '../Modal';
import ErrorBoundary from '../ErrorBoundary';
import { TextArea } from '../Input';

export const menuTriggerStyles = (theme: SupersetTheme) => css`
  width: ${theme.gridUnit * 8}px;
  height: ${theme.gridUnit * 8}px;
  padding: 0;
  border: 1px solid ${theme.colors.primary.dark2};

  &.ant-btn > span.anticon {
    line-height: 0;
    transition: inherit;
  }

  &:hover:not(:focus) > span.anticon {
    color: ${theme.colors.primary.light1};
  }
`;

const headerStyles = (theme: SupersetTheme) => css`
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: nowrap;
  justify-content: space-between;
  background-color: ${theme.colors.grayscale.light5};
  height: ${theme.gridUnit * 16}px;
  padding: 0 ${theme.gridUnit * 4}px;

  .editable-title {
    overflow: hidden;

    & > input[type='button'],
    & > span {
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
      white-space: nowrap;
    }
  }

  span[role='button'] {
    display: flex;
    height: 100%;
  }

  .title-panel {
    display: flex;
    align-items: center;
    min-width: 0;
    margin-right: ${theme.gridUnit * 12}px;
  }

  .right-button-panel {
    display: flex;
    align-items: center;
  }
`;

const buttonsStyles = (theme: SupersetTheme) => css`
  display: flex;
  align-items: center;
  padding-left: ${theme.gridUnit * 2}px;

  & .fave-unfave-icon {
    padding: 0 ${theme.gridUnit}px;

    &:first-of-type {
      padding-left: 0;
    }
  }
`;

const additionalActionsContainerStyles = (theme: SupersetTheme) => css`
  margin-left: ${theme.gridUnit * 2}px;
`;

const MODAL_MARGIN = 16;
const MIN_WIDTH = 960;

const StyledModalWrapper = styled(StyledModal)`
  min-width: ${MIN_WIDTH}px;
  width: ${MIN_WIDTH} !important;

  @media (max-width: ${MIN_WIDTH + MODAL_MARGIN * 2}px) {
    width: 100% !important;
    min-width: auto;
  }

  .ant-modal-body {
    padding: 0px;
  }
`;

export const StyledModalBody = styled.div`
  display: flex;
  height: ${({ theme }) => theme.gridUnit * 148}px;
  flex-direction: row;
  flex: 1;
  .filters-list {
    width: ${({ theme }) => theme.gridUnit * 50}px;
    overflow: auto;
  }
`;

const HeaderButton = styled(Button)`
  padding: 0;
`;

const useModalState = () => {
  const [isOpen, setOpen] = useState(false);

  const open = useCallback(() => {
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  return { isOpen, open, close };
};

test('Renders', async () => {
  render(<PageHeaderWithActions {...defaultProps} />);
  expect(screen.getByText('Test title')).toBeVisible();
  expect(screen.getByTestId('fave-unfave-icon')).toBeVisible();
  expect(screen.getByText('Title panel button')).toBeVisible();
  expect(screen.getByText('Save')).toBeVisible();

export const PageHeaderWithActions = ({
  editableTitleProps,
  showTitlePanelItems,
  certificatiedBadgeProps,
  showFaveStar,
  faveStarProps,
  titlePanelAdditionalItems,
  rightPanelAdditionalItems,
  additionalActionsMenu,
  menuDropdownProps,
  showMenuDropdown = true,
  tooltipProps,
}: PageHeaderWithActionsProps) => {
  const theme = useTheme();
  const {
    isOpen: isHelpOpen,
    open: openHelp,
    close: closeHelp,
  } = useModalState();
  const [helpText, setHelpText] = useState(`**${t('If you encounter a problem on the dashboard, we would appreciate your feedback at bi.support@n-df.ru.')}**\n\n`);
  const [isPreview, setIsPreview] = useState(false);
  return (
    <div css={headerStyles} className="header-with-actions">
      <div className="title-panel">
        <DynamicEditableTitle {...editableTitleProps} />
        {showTitlePanelItems && (
          <div css={buttonsStyles}>
            {certificatiedBadgeProps?.certifiedBy && (
              <CertifiedBadge {...certificatiedBadgeProps} />
            )}
            {showFaveStar && <FaveStar {...faveStarProps} />}
            {titlePanelAdditionalItems}
          </div>
        )}
      </div>
      <div className="right-button-panel">
        {rightPanelAdditionalItems}
        <HeaderButton
          buttonStyle="link"
          buttonSize="xsmall"
          onClick={openHelp}
          css={additionalActionsContainerStyles}
          tooltip={t('Help Center')}
        >
          <Icons.QuestionCircleOutlined
            iconColor={theme.colors.primary.dark2}
          />
        </HeaderButton>
        <StyledModalWrapper
          visible={isHelpOpen}
          maskClosable={true}
          onCancel={closeHelp}
          title={t('Help Center')}
          destroyOnClose
          centered
          width={800}
          footer={[
            <Button
              key="preview"
              onClick={() => setIsPreview(!isPreview)}
              buttonStyle="tertiary"
            >
              {isPreview ? t('Edit') : t('Preview')}
            </Button>,
            <Button key="close" onClick={closeHelp} buttonStyle="primary">
              {t('Close')}
            </Button>,
          ]}
        >
          <ErrorBoundary>
            <StyledModalBody style={{ padding: theme.gridUnit * 4 }}>
              {isPreview ? (
                <div
                  style={{ width: '100%', height: '100%', overflowY: 'auto' }}
                >
                  <Markdown>{helpText}</Markdown>
                </div>
              ) : (
                <TextArea
                  value={helpText}
                  onChange={e => setHelpText(e.target.value)}
                  style={{ width: '100%', height: '100%', resize: 'none' }}
                  placeholder={t('Enter help text in Markdown format...')}
                />
              )}
            </StyledModalBody>
          </ErrorBoundary>
        </StyledModalWrapper>
        <div css={additionalActionsContainerStyles}>
          {showMenuDropdown && (
            <AntdDropdown
              trigger={['click']}
              overlay={additionalActionsMenu}
              {...menuDropdownProps}
            >
              <Button
                css={menuTriggerStyles}
                buttonStyle="tertiary"
                aria-label={t('Menu actions trigger')}
                tooltip={tooltipProps?.text}
                placement={tooltipProps?.placement}
                data-test="actions-trigger"
              >
                <Icons.MoreHoriz
                  iconColor={theme.colors.primary.dark2}
                  iconSize="l"
                />
              </Button>
            </AntdDropdown>
          )}
        </div>
      </div>
    </div>
  );
};
