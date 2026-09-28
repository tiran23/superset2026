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
import Button from '../Button';
import { StyledModal } from '../Modal';
import Icons from '../Icons';
import ErrorBoundary from '../ErrorBoundary';
import { TextArea } from '../Input';
import { DEFAULT_HELP_TEMPLATE_TEXT, MAX_MARKDOWN_LENGTH } from './utils';
import { SafeAnchor } from './SafeAnchor';
import { Counter } from './Counter';
import Tabs from '../Tabs';
import { DashboardBiFactsTable } from './DashboardBiFactsTable';
import { PageHeaderWithActionsProps } from '.';
import Checkbox from '../Checkbox';
import type { IShowTabs } from './types';

const MODAL_MARGIN = 16;
const MODAL_WIDTH = '66.6667vw'; // 2/3 от всего viewport

const HeaderButton = styled(Button)`
  padding: 0;
`;

const StyledModalWrapper = styled(StyledModal)`
  min-width: 0;
  width: ${MODAL_WIDTH} !important;
  max-width: calc(100vw - ${MODAL_MARGIN * 2}px);

  @media (max-width: 768px) {
    width: 100% !important;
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

interface HelpModalProps
  extends Pick<
    PageHeaderWithActionsProps,
    'onSaveHelpCenterOptions' | 'editableTitleProps'
  > {
  dashboardDescriptionExtra?: string;
  showTabs?: IShowTabs;
}

export const HelpModal = ({
  editableTitleProps,
  onSaveHelpCenterOptions,
  dashboardDescriptionExtra,
  showTabs,
}: HelpModalProps) => {
  const theme = useTheme();

  const [isHelpOpen, setHelpOpen] = useState<boolean>(false);
  const [helpText, setHelpText] = useState<string>(DEFAULT_HELP_TEMPLATE_TEXT);
  const [isPreview, setIsPreview] = useState<boolean>(true);
  const [showAboutDashboards, setShowAboutDashboards] =
    useState<boolean>(false);
  const [showBiFactsList, setShowBiFactsList] = useState<boolean>(false);
  const currentHelpTextLength = helpText?.length || 0;

  useEffect(() => {
    setShowAboutDashboards(showTabs?.showAboutDashboards ?? false);
    setShowBiFactsList(showTabs?.showBiFactsList ?? false);
    if (dashboardDescriptionExtra) setHelpText(dashboardDescriptionExtra);
  }, [dashboardDescriptionExtra, showTabs]);

  const openHelp = useCallback(() => {
    setHelpOpen(true);
  }, []);

  const closeHelp = useCallback(() => {
    setIsPreview(true);
    setHelpOpen(false);
  }, []);

  const handleSaveDescriptionExtraText = () => {
    if (onSaveHelpCenterOptions) {
      onSaveHelpCenterOptions(helpText, {
        showAboutDashboards,
        showBiFactsList,
      });
    }
    closeHelp();
  };

  const MarkDownWindow = () => (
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
  );

  if (!editableTitleProps.canEdit && !showAboutDashboards && !showBiFactsList)
    return null;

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
          editableTitleProps.canEdit && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                width: '100%',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  gap: 16,
                  alignItems: 'center',
                }}
              >
                <div>
                  <Checkbox
                    checked={showAboutDashboards}
                    onChange={e => setShowAboutDashboards(e)}
                  />
                  <span className="m-l-5">
                    {t('Show Tab About Dashboards')}
                  </span>
                </div>
                <div>
                  <Checkbox
                    checked={showBiFactsList}
                    onChange={e => setShowBiFactsList(e)}
                  />
                  <span className="m-l-5">{t('Show Tab Bi Facts List')}</span>
                </div>
              </div>
              <div>
                <Button
                  key="preview"
                  onClick={() => setIsPreview(!isPreview)}
                  buttonStyle="tertiary"
                >
                  {isPreview ? t('Edit') : t('Preview')}
                </Button>
                <Button
                  key="save"
                  onClick={handleSaveDescriptionExtraText}
                  disabled={currentHelpTextLength > MAX_MARKDOWN_LENGTH}
                  buttonStyle="primary"
                >
                  {t('Save')}
                </Button>
                <Button key="close" onClick={closeHelp} buttonStyle="default">
                  {t('Cancel')}
                </Button>
              </div>
            </div>
          )
        }
      >
        <ErrorBoundary>
          <StyledModalBody style={{ paddingInline: theme.gridUnit * 4 }}>
            {isPreview ? (
              <div style={{ width: '100%', height: '100%', overflowY: 'auto' }}>
                {editableTitleProps.canEdit ? (
                  <MarkDownWindow />
                ) : (
                  <Tabs style={{ marginTop: 0 }}>
                    {showAboutDashboards && (
                      <Tabs.TabPane tab={t('Help')} key="help">
                        <MarkDownWindow />
                      </Tabs.TabPane>
                    )}
                    {showBiFactsList && (
                      <Tabs.TabPane tab={t('BI_FACTS')} key="bi_facts">
                        <DashboardBiFactsTable />
                      </Tabs.TabPane>
                    )}
                  </Tabs>
                )}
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
