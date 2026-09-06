import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  css,
  sanitizeHtml,
  styled,
  SupersetTheme,
  t,
  useTheme,
} from '@superset-ui/core';
import Markdown from 'markdown-to-jsx';
import { RootState, Slice } from 'src/dashboard/types';
import { resolveAllBiFacts } from 'src/biFacts/resolveFactDependencies';
import { factsApplier } from 'src/dashboard/features/facts/applyFactSwaps';
import { useSelector } from 'react-redux';
import Button from '../Button';
import { StyledModal } from '../Modal';
import Icons from '../Icons';
import ErrorBoundary from '../ErrorBoundary';
import { TextArea } from '../Input';
import {
  DEFAULT_HELP_TEMPLATE_TEXT,
  getDashboardBiFactCodes,
  isDefaultDescription,
  MAX_MARKDOWN_LENGTH,
} from './utils';
import { SafeAnchor } from './SafeAnchor';
import { Counter } from './Counter';
import Tabs from '../Tabs';
import { DashboardBiFactsTable } from './DashboardBiFactsTable';
import { PageHeaderWithActionsProps } from '.';
import { DashboardBiFactRow } from './types';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { ColumnsType } from '../Table';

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

const WrappedCellText = styled.span`
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
`;

const renderWrappedText = (value?: React.ReactNode) => {
  const text = value ? String(value) : '';
  return <WrappedCellText title={text}>{text}</WrappedCellText>;
};

const columns: ColumnsType<DashboardBiFactRow> = [
  {
    title: t('Description'),
    dataIndex: 'sdesc_ru',
    key: 'sdesc_ru',
    width: 120,
    render: renderWrappedText,
  },
  {
    title: t('Long desc RU'),
    dataIndex: 'ldesc_ru',
    key: 'ldesc_ru',
    width: 260,
    render: renderWrappedText,
  },
  {
    title: t('Calculation rule RU'),
    dataIndex: 'calc_rule_ru',
    key: 'calc_rule_ru',
    render: renderWrappedText,
  },
  {
    title: t('Definition'),
    dataIndex: 'definition',
    key: 'definition',
    render: renderWrappedText,
  },
];

interface HelpModalProps
  extends Pick<
    PageHeaderWithActionsProps,
    'onSaveDescriptionExtraText' | 'editableTitleProps'
  > {
  dashboardDescriptionExtra: string;
  canWriteDashboard: boolean;
}

export const HelpModal = ({
  editableTitleProps,
  onSaveDescriptionExtraText,
  dashboardDescriptionExtra,
  canWriteDashboard,
}: HelpModalProps) => {
  const theme = useTheme();

  const { externalCodes } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const { slices } = useSelector(
    (state: RootState) =>
      state.sliceEntities as { slices: Record<string, Slice> },
  );

  const [isHelpOpen, setHelpOpen] = useState<boolean>(false);
  const [helpText, setHelpText] = useState<string>(DEFAULT_HELP_TEMPLATE_TEXT);
  const [isPreview, setIsPreview] = useState<boolean>(true);
  const [showHelpCenter, setShowHelpCenter] = useState<boolean>(true);
  const currentHelpTextLength = helpText?.length || 0;

  useEffect(() => {
    const showTab = isDefaultDescription(dashboardDescriptionExtra);
    if (!showTab && !canWriteDashboard) setShowHelpCenter(false);
    if (dashboardDescriptionExtra) setHelpText(dashboardDescriptionExtra);
  }, [dashboardDescriptionExtra, canWriteDashboard]);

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

  // явно используем уже имеющуюся логику от factsApplier
  const facts = useSelector((state: RootState) => state.facts);
  const dashboardBiFactCodes = useMemo(() => {
    const effectiveSlices = Object.fromEntries(
      Object.entries(slices).map(([id, slice]) => [
        id,
        {
          ...slice,
          form_data: factsApplier(
            { ...slice.form_data, slice_id: slice.slice_id },
            facts,
          ),
        },
      ]),
    );
    return getDashboardBiFactCodes(effectiveSlices);
  }, [slices, facts]);

  const data = useMemo<DashboardBiFactRow[]>(() => {
    const allRequiresCodes = resolveAllBiFacts(
      dashboardBiFactCodes,
      externalCodes,
    );
    const factsByCode = new Map(
      externalCodes.map(fact => [fact.ext_code, fact] as const),
    );

    return Array.from(allRequiresCodes)
      .map(code => factsByCode.get(code))
      .filter((fact): fact is ExternalCode => Boolean(fact))
      .map(fact => ({
        sdesc_ru: fact.sdesc_ru,
        ldesc_ru: fact.ldesc_ru,
        calc_rule_ru: fact.calc_rule_ru,
        definition: fact.definition,
      }));
  }, [dashboardBiFactCodes, externalCodes]);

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

  if (data.length === 0 && !showHelpCenter) return null;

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
                {editableTitleProps.canEdit ? (
                  <MarkDownWindow />
                ) : (
                  <Tabs>
                    {showHelpCenter && (
                      <Tabs.TabPane tab={t('Help')} key="help">
                        <MarkDownWindow />
                      </Tabs.TabPane>
                    )}
                    {data.length > 0 && (
                      <Tabs.TabPane tab={t('BI_FACTS')} key="bi_facts">
                        <DashboardBiFactsTable data={data} columns={columns} />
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
