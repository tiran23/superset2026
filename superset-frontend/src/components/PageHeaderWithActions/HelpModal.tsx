import React, { useState, useCallback, useEffect } from 'react';
import {
  css,
  sanitizeHtml,
  styled,
  SupersetTheme,
  t,
  useTheme,
} from '@superset-ui/core';
import Markdown from 'markdown-to-jsx';
import { RootState } from 'src/dashboard/types';
import { useSelector } from 'react-redux';
import { PageHeaderWithActionsProps } from '.';
import Button from '../Button';
import { StyledModal } from '../Modal';
import Icons from '../Icons';
import ErrorBoundary from '../ErrorBoundary';
import { TextArea } from '../Input';
import { DEFAULT_HELP_TEMPLATE_TEXT, MAX_MARKDOWN_LENGTH } from './utils';
import { SafeAnchor } from './SafeAnchor';
import { Counter } from './Counter';

const MIN_WIDTH = 960;
const MODAL_MARGIN = 16;

const HeaderButton = styled(Button)`
  padding: 0;
`;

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

const additionalActionsContainerStyles = (theme: SupersetTheme) => css`
  margin-left: ${theme.gridUnit * 2}px;
`;

const StyledModalBody = styled.div`
  display: flex;
  height: ${({ theme }) => theme.gridUnit * 148}px;
  flex-direction: row;
  flex: 1;
  .filters-list {
    width: ${({ theme }) => theme.gridUnit * 50}px;
    overflow: auto;
  }
`;

export const HelpModal = ({
  editableTitleProps,
  onSaveDescriptionExtraText,
}: Pick<
  PageHeaderWithActionsProps,
  'onSaveDescriptionExtraText' | 'editableTitleProps'
>) => {
  const theme = useTheme();
  const [isHelpOpen, setHelpOpen] = useState<boolean>(false);
  const [helpText, setHelpText] = useState<string>(DEFAULT_HELP_TEMPLATE_TEXT);
  const [isPreview, setIsPreview] = useState<boolean>(true);
  const currentHelpTextLength = helpText?.length || 0;

  const { dashboard_description_extra: dashboardDescription } = useSelector(
    (state: RootState) => state.dashboardInfo.metadata,
  );

  useEffect(() => {
    if (dashboardDescription) setHelpText(dashboardDescription);
  }, [dashboardDescription]);

  const openHelp = useCallback(() => {
    setHelpOpen(true);
  }, []);

  const closeHelp = useCallback(() => {
    setHelpOpen(false);
  }, []);

  const handleSaveDescriptionExtraText = () => {
    if (onSaveDescriptionExtraText) {
      onSaveDescriptionExtraText(helpText);
    }
    closeHelp();
  };

  return (
    <>
      <HeaderButton
        buttonStyle="link"
        buttonSize="xsmall"
        onClick={openHelp}
        css={additionalActionsContainerStyles}
        tooltip={t('Help')}
      >
        <Icons.QuestionCircleOutlined iconColor={theme.colors.primary.dark2} />
      </HeaderButton>
      <StyledModalWrapper
        visible={isHelpOpen}
        maskClosable
        onCancel={closeHelp}
        title={t('Help Center')}
        destroyOnClose
        centered
        width={800}
        footer={
          editableTitleProps.canEdit && [
            <Button
              key="preview"
              onClick={() => setIsPreview(!isPreview)}
              buttonStyle="tertiary"
            >
              {isPreview ? t('Edit') : t('Preview')}
            </Button>,
            <Button
              key="save"
              onClick={handleSaveDescriptionExtraText}
              disabled={currentHelpTextLength > MAX_MARKDOWN_LENGTH}
              buttonStyle="primary"
            >
              {t('Save')}
            </Button>,
            <Button key="close" onClick={closeHelp} buttonStyle="default">
              {t('Cancel')}
            </Button>,
          ]
        }
      >
        <ErrorBoundary>
          <StyledModalBody style={{ padding: theme.gridUnit * 4 }}>
            {isPreview ? (
              <div style={{ width: '100%', height: '100%', overflowY: 'auto' }}>
                <Markdown
                  options={{
                    overrides: {
                      a: {
                        component: SafeAnchor,
                      },
                    },
                  }}
                >
                  {sanitizeHtml(helpText)}
                </Markdown>
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  width: '100%',
                  height: '100%',
                }}
              >
                <TextArea
                  value={helpText}
                  onChange={e => setHelpText(e.target.value)}
                  style={{ width: '100%', height: '100%', resize: 'none' }}
                  placeholder={t('Enter help text in Markdown format...')}
                />
                <Counter length={currentHelpTextLength} />
              </div>
            )}
          </StyledModalBody>
        </ErrorBoundary>
      </StyledModalWrapper>
    </>
  );
};
