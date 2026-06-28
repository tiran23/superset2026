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
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { css, keyframes, SafeMarkdown, styled, t } from '@superset-ui/core';
import Button from 'src/components/Button';
import { AntdButton } from 'src/components';
import Icons from 'src/components/Icons';
import { TextArea } from 'src/components/Input';
import { EmptyStateSmall } from 'src/components/EmptyState';
import { addWarningToast } from 'src/components/MessageToasts/actions';
import { MAIN_HEADER_HEIGHT } from 'src/dashboard/constants';
import { RootState, AiChatMessage } from 'src/dashboard/types';
import {
  sendChatMessageStream,
  toggleAiChat,
  clearAiChat,
} from 'src/dashboard/actions/aiChat';
import { setDirectPathToChild } from 'src/dashboard/actions/dashboardState';
import getLayoutComponentFromChartId from 'src/dashboard/util/getLayoutComponentFromChartId';
import { useChatPanelResize } from './useChatPanelResize';

// стартовые подсказки (пустое состояние) — что можно спросить у ассистента
const STARTER_PROMPTS = [
  'What is this dashboard about?',
  'Key changes this month',
  'Top 5 by profit',
  'Where did revenue drop?',
];

// Панель встроена в сетку дашборда (3-я колонка DashboardWrapper) и раздвигает
// контент, а не перекрывает его. Ширину колонки задаёт Redux (aiChat.width),
// поэтому панель заполняет колонку на 100% и реально меняет размер при ресайзе.
// Прилипает к верху и держит высоту вьюпорта, чтобы поле ввода было видно.
const PanelWrap = styled.div`
  ${() => css`
    grid-column: 3;
    grid-row: 1 / span 2;
    position: sticky;
    top: 0;
    align-self: start;
    /* минус высота верхнего меню — иначе панель выше экрана и поле ввода уходит
       под нижний край (приходилось прокручивать, чтобы увидеть подсказку Enter) */
    height: calc(100vh - ${MAIN_HEADER_HEIGHT}px);
    width: 100%;
    z-index: 100;
  `}
`;

// Ручка ресайза на левом крае панели: тянем влево — шире, вправо — уже.
const ResizeHandle = styled.div`
  ${({ theme }) => css`
    position: absolute;
    top: 0;
    left: -3px;
    width: 7px;
    height: 100%;
    cursor: col-resize;
    z-index: 2;
    touch-action: none;

    &::after {
      display: block;
      content: '';
      width: 1px;
      height: 100%;
      margin: 0 auto;
      background-color: ${theme.colors.grayscale.light2};
      transition: background-color 0.15s ease;
    }
    &:hover::after,
    &:active::after {
      width: 2px;
      background-color: ${theme.colors.primary.base};
    }
  `}
`;

const Chrome = styled.div`
  ${({ theme }) => css`
    height: 100%;
    display: flex;
    flex-direction: column;
    background-color: ${theme.colors.grayscale.light5};
    border-left: 1px solid ${theme.colors.grayscale.light2};
  `}
`;

const Header = styled.div`
  ${({ theme }) => css`
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${theme.gridUnit * 2}px;
    padding: ${theme.gridUnit * 3}px ${theme.gridUnit * 4}px;
    border-bottom: 1px solid ${theme.colors.grayscale.light2};
  `}
`;

const Title = styled.div`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    gap: ${theme.gridUnit * 2}px;
    font-size: ${theme.typography.sizes.m}px;
    font-weight: ${theme.typography.weights.bold};
    color: ${theme.colors.grayscale.dark1};
  `}
`;

const HeaderActions = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const Messages = styled.div`
  ${({ theme }) => css`
    flex: 1 1 auto;
    overflow-y: auto;
    padding: ${theme.gridUnit * 4}px;
    display: flex;
    flex-direction: column;
    gap: ${theme.gridUnit * 3}px;
  `}
`;

// Группа «подпись отправителя + пузырь»: выравнивается целиком по стороне
// (Вы — справа, AI — слева), подпись стоит над пузырём.
const MessageGroup = styled.div<{ messageRole: AiChatMessage['role'] }>`
  ${({ theme, messageRole }) => css`
    display: flex;
    flex-direction: column;
    gap: ${theme.gridUnit / 2}px;
    max-width: 88%;
    align-self: ${messageRole === 'user' ? 'flex-end' : 'flex-start'};
    align-items: ${messageRole === 'user' ? 'flex-end' : 'flex-start'};
  `}
`;

// Имя отправителя над сообщением («AI-ассистент» / «Вы»).
const Sender = styled.span`
  ${({ theme }) => css`
    font-size: ${theme.typography.sizes.xs}px;
    font-weight: ${theme.typography.weights.bold};
    color: ${theme.colors.grayscale.base};
    padding: 0 ${theme.gridUnit}px;
  `}
`;

const Bubble = styled.div<{ messageRole: AiChatMessage['role'] }>`
  ${({ theme, messageRole }) => css`
    padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
    border-radius: ${theme.borderRadius}px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    color: ${theme.colors.grayscale.dark1};
    background-color: ${messageRole === 'user'
      ? theme.colors.primary.light4
      : theme.colors.grayscale.light4};
  `}
`;

// Контейнер для markdown-ответа ассистента. Сбрасывает pre-wrap пузыря (markdown
// сам управляет переносами) и задаёт компактные отступы внутри чата. Ссылки на
// графики (#chart-<id>) оформляются как полужирные «таблетки» — по клику панель
// прокручивает к графику и подсвечивает его (делегирование клика на контейнере).
const MarkdownBody = styled.div`
  ${({ theme }) => css`
    white-space: normal;

    p {
      margin: 0 0 ${theme.gridUnit}px;
    }
    p:last-child {
      margin-bottom: 0;
    }
    ul,
    ol {
      margin: 0 0 ${theme.gridUnit}px;
      padding-left: ${theme.gridUnit * 4}px;
    }
    li {
      margin-bottom: ${theme.gridUnit / 2}px;
    }
    li:last-child {
      margin-bottom: 0;
    }
    a {
      color: ${theme.colors.primary.base};
      &:hover {
        text-decoration: underline;
      }
    }
    a[href^='#chart-'] {
      font-weight: ${theme.typography.weights.bold};
      text-decoration: none;
      cursor: pointer;
      &:hover {
        text-decoration: underline;
      }
    }
  `}
`;

const blink = keyframes`
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
`;

const pulse = keyframes`
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(0.6); opacity: 0.5; }
`;

const Cursor = styled.span`
  ${({ theme }) => css`
    display: inline-block;
    width: ${theme.gridUnit}px;
    height: ${theme.typography.sizes.m}px;
    margin-left: 2px;
    vertical-align: text-bottom;
    background-color: ${theme.colors.grayscale.base};
    @media (prefers-reduced-motion: no-preference) {
      animation: ${blink} 1s step-start infinite;
    }
  `}
`;

const ThinkingTrace = styled.div`
  ${({ theme }) => css`
    margin-bottom: ${theme.gridUnit * 2}px;
    padding-left: ${theme.gridUnit * 2}px;
    border-left: 2px solid ${theme.colors.grayscale.light2};
    display: flex;
    flex-direction: column;
    gap: ${theme.gridUnit}px;
    font-size: ${theme.typography.sizes.s}px;
    color: ${theme.colors.grayscale.base};
  `}
`;

const Step = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Dot = styled.span<{ active?: boolean }>`
  ${({ theme, active }) => css`
    flex: 0 0 auto;
    width: ${theme.gridUnit}px;
    height: ${theme.gridUnit}px;
    border-radius: 50%;
    background-color: ${active
      ? theme.colors.primary.base
      : theme.colors.grayscale.light1};
    ${active &&
    css`
      @media (prefers-reduced-motion: no-preference) {
        animation: ${pulse} 1.2s ease-in-out infinite;
      }
    `}
  `}
`;

const References = styled.div`
  ${({ theme }) => css`
    margin-top: ${theme.gridUnit * 2}px;
    display: flex;
    flex-direction: column;
    gap: ${theme.gridUnit / 2}px;
    font-size: ${theme.typography.sizes.s}px;
    a {
      color: ${theme.colors.primary.base};
      &:hover {
        text-decoration: underline;
      }
    }
  `}
`;

const Composer = styled.div`
  ${({ theme }) => css`
    flex: 0 0 auto;
    border-top: 1px solid ${theme.colors.grayscale.light2};
    padding: ${theme.gridUnit * 3}px;
    display: flex;
    flex-direction: column;
    gap: ${theme.gridUnit * 2}px;
  `}
`;

const ComposerActions = styled.div`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${theme.gridUnit * 2}px;
  `}
`;

const Hint = styled.span`
  ${({ theme }) => css`
    font-size: ${theme.typography.sizes.xs}px;
    color: ${theme.colors.grayscale.base};
  `}
`;

// Подсказки-«таблетки»: стартовые (пустое состояние) и follow-up (под ответом).
const Chips = styled.div`
  ${({ theme }) => css`
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.gridUnit}px;
    margin-top: ${theme.gridUnit * 2}px;
  `}
`;

const Chip = styled.button`
  ${({ theme }) => css`
    border: 1px solid ${theme.colors.primary.light2};
    background-color: ${theme.colors.grayscale.light5};
    color: ${theme.colors.primary.dark1};
    border-radius: ${theme.gridUnit * 4}px;
    padding: ${theme.gridUnit / 2}px ${theme.gridUnit * 2}px;
    font-size: ${theme.typography.sizes.xs}px;
    line-height: 1.6;
    cursor: pointer;
    transition:
      background-color 0.15s ease,
      border-color 0.15s ease;

    &:hover:not(:disabled) {
      background-color: ${theme.colors.primary.light4};
      border-color: ${theme.colors.primary.base};
    }
    &:disabled {
      cursor: default;
      opacity: 0.5;
    }
  `}
`;

export default function AiChatPanel() {
  const dispatch = useDispatch();
  const open = useSelector<RootState, boolean>(state => state.aiChat.open);
  const loading = useSelector<RootState, boolean>(
    state => state.aiChat.loading,
  );
  const messages = useSelector<RootState, AiChatMessage[]>(
    state => state.aiChat.messages,
  );
  // раскладка дашборда — чтобы по chartId найти компонент и путь к нему
  // (optional chaining: в юнит-тестах панели стора dashboardLayout может не быть)
  const dashboardLayout = useSelector(
    (state: RootState) => state.dashboardLayout?.present,
  );
  const [draft, setDraft] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);
  const handleResizeStart = useChatPanelResize();

  // авто-скролл вниз при новых сообщениях/токенах
  useEffect(() => {
    if (messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if (!text || loading) return;
    setDraft('');
    dispatch(sendChatMessageStream(text));
  }, [draft, loading, dispatch]);

  // отправка по клику на подсказку-таблетку (стартовую или follow-up)
  const handleSuggestion = useCallback(
    (text: string) => {
      if (loading || !text) return;
      dispatch(sendChatMessageStream(text));
    },
    [loading, dispatch],
  );

  // клик по ссылке-графику: если график на другой вкладке дашборда —
  // переключаемся на неё, затем подсвечиваем и скроллим к нему. Используем
  // штатный механизм Superset setDirectPathToChild: по пути от корня до графика
  // Tabs активируют нужную вкладку, а ChartHolder подсвечивает и скроллит
  // (тот же путь, что и при фокусе по ?focused_chart= в hydrate.js).
  const highlightChart = useCallback(
    (chartId?: number) => {
      if (chartId == null) return;
      const component = getLayoutComponentFromChartId(
        dashboardLayout || {},
        chartId,
      );
      if (!component) {
        // графика нет в раскладке текущего дашборда — не молчим, подсказываем
        dispatch(
          addWarningToast(t('This chart is not on the current dashboard')),
        );
        return;
      }
      const path = (component.parents || []).slice();
      path.push(component.id);
      dispatch(setDirectPathToChild(path));
    },
    [dashboardLayout, dispatch],
  );

  // клик по inline-ссылке на график в markdown-тексте (href="#chart-<id>"):
  // перехватываем делегированием, чтобы не уходить по якорю, а подсветить график
  const handleContentClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const anchor = (e.target as HTMLElement).closest('a');
      if (!anchor) return;
      const match = (anchor.getAttribute('href') || '').match(/^#chart-(\d+)$/);
      if (match) {
        e.preventDefault();
        highlightChart(Number(match[1]));
      }
    },
    [highlightChart],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!open) {
    return null;
  }

  const lastIsStreaming =
    messages.length > 0 && !!messages[messages.length - 1].streaming;

  return (
    <PanelWrap>
      <ResizeHandle
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Resize chat panel')}
        onMouseDown={handleResizeStart}
      />
      <Chrome data-test="ai-chat-panel">
          <Header>
            <Title>
              <Icons.Bolt iconSize="m" />
              {t('AI assistant')}
            </Title>
            <HeaderActions>
              <AntdButton
                type="text"
                icon={<Icons.Trash iconSize="m" />}
                onClick={() => dispatch(clearAiChat())}
                aria-label={t('Clear chat history')}
                disabled={loading || messages.length === 0}
              />
              <AntdButton
                type="text"
                icon={<Icons.Close iconSize="m" />}
                onClick={() => dispatch(toggleAiChat(false))}
                aria-label={t('Close')}
              />
            </HeaderActions>
          </Header>

          <Messages
            ref={messagesRef}
            role="log"
            aria-live="polite"
            aria-busy={loading}
          >
            {messages.length === 0 && (
              <>
                <EmptyStateSmall
                  image={<Icons.Message iconSize="xl" />}
                  title={t('Ask about your data')}
                  description={t(
                    'For example: "Where can I find profit data?" — I will look it up and tell you which dashboard to open.',
                  )}
                />
                <Hint>{t('Try asking')}</Hint>
                <Chips data-test="ai-chat-starters">
                  {STARTER_PROMPTS.map(prompt => (
                    <Chip
                      key={prompt}
                      type="button"
                      onClick={() => handleSuggestion(t(prompt))}
                    >
                      {t(prompt)}
                    </Chip>
                  ))}
                </Chips>
              </>
            )}
            {messages.map((m, idx) => {
              const steps = m.thinking || [];
              // сноски-источники: только дашборды/датасеты (графики — inline в тексте)
              const dashRefs = (m.references || []).filter(
                ref => ref.type !== 'chart',
              );
              return (
                // eslint-disable-next-line react/no-array-index-key
                <MessageGroup key={idx} messageRole={m.role}>
                  <Sender>
                    {m.role === 'user' ? t('You') : t('AI assistant')}
                  </Sender>
                  <Bubble messageRole={m.role}>
                  {steps.length > 0 && (
                    <ThinkingTrace data-test="ai-chat-thinking">
                      {steps.map((stepItem, i) => {
                        const isActive = !!m.streaming && i === steps.length - 1;
                        const label =
                          stepItem.kind === 'tool'
                            ? `${t('data request')}: ${stepItem.name}`
                            : stepItem.label || stepItem.stage;
                        return (
                          // eslint-disable-next-line react/no-array-index-key
                          <Step key={`${stepItem.kind}-${i}`}>
                            <Dot active={isActive} />
                            <span>{label}</span>
                          </Step>
                        );
                      })}
                    </ThinkingTrace>
                  )}
                  {m.role === 'assistant' && m.content ? (
                    <MarkdownBody onClick={handleContentClick}>
                      <SafeMarkdown source={m.content} />
                    </MarkdownBody>
                  ) : (
                    m.content
                  )}
                  {m.streaming && <Cursor aria-hidden />}
                  {/* графики теперь кликабельны ПО МЕСТУ в тексте (inline),
                      поэтому в сноски выносим только дашборды/датасеты */}
                  {dashRefs.length > 0 && (
                    <References>
                      {dashRefs.map((ref, i) => {
                        const label = ref.title || ref.slug || ref.url || '';
                        const key = `${ref.type}-${ref.slug ?? label}-${i}`;
                        return ref.url ? (
                          <a key={key} href={ref.url}>
                            {`→ ${label}`}
                          </a>
                        ) : (
                          <span key={key}>{`→ ${label}`}</span>
                        );
                      })}
                    </References>
                  )}
                  </Bubble>
                </MessageGroup>
              );
            })}
            {loading && !lastIsStreaming && (
              <MessageGroup messageRole="assistant">
                <Sender>{t('AI assistant')}</Sender>
                <Bubble messageRole="assistant">
                  <Step>
                    <Dot active />
                    <span>{t('Thinking…')}</span>
                  </Step>
                </Bubble>
              </MessageGroup>
            )}
            {(() => {
              // follow-up подсказки — под последним готовым ответом ассистента
              const last = messages[messages.length - 1];
              if (
                loading ||
                !last ||
                last.role !== 'assistant' ||
                !last.suggestions?.length
              ) {
                return null;
              }
              return (
                <Chips data-test="ai-chat-suggestions">
                  {last.suggestions.map(s => (
                    <Chip
                      key={s}
                      type="button"
                      onClick={() => handleSuggestion(s)}
                    >
                      {s}
                    </Chip>
                  ))}
                </Chips>
              );
            })()}
          </Messages>

          <Composer>
            <TextArea
              value={draft}
              onChange={e => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t('Ask anything about your data…')}
              autoSize={{ minRows: 2, maxRows: 8 }}
              disabled={loading}
              aria-label={t('Message')}
              data-test="ai-chat-input"
            />
            <ComposerActions>
              <Hint>{t('Enter to send · Shift+Enter for a new line')}</Hint>
              <Button
                buttonStyle="primary"
                buttonSize="small"
                onClick={handleSend}
                loading={loading}
                disabled={loading || !draft.trim()}
                data-test="ai-chat-send"
              >
                {t('Send')}
              </Button>
            </ComposerActions>
          </Composer>
      </Chrome>
    </PanelWrap>
  );
}
