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
import { Global } from '@emotion/react';
import { Popconfirm } from 'antd';
import { css, keyframes, SafeMarkdown, styled, t } from '@superset-ui/core';
import Button from 'src/components/Button';
import { AntdButton } from 'src/components';
import Icons from 'src/components/Icons';
import { TextArea } from 'src/components/Input';
import { EmptyStateSmall } from 'src/components/EmptyState';
import {
  addSuccessToast,
  addWarningToast,
} from 'src/components/MessageToasts/actions';
import copyTextToClipboard from 'src/utils/copy';
import {
  MAIN_HEADER_HEIGHT,
  NARROW_SCREEN_BREAKPOINT,
} from 'src/dashboard/constants';
import { RootState, AiChatMessage } from 'src/dashboard/types';
import {
  sendChatMessageStream,
  stopAiChatStream,
  toggleAiChat,
  clearAiChat,
} from 'src/dashboard/actions/aiChat';
import { setDirectPathToChild } from 'src/dashboard/actions/dashboardState';
import getLayoutComponentFromChartId from 'src/dashboard/util/getLayoutComponentFromChartId';
import { useChatPanelResize } from './useChatPanelResize';
import { useChatSheet } from './useChatSheet';
import { ZOOM_OUT_VAR } from './useVisualViewport';

// стартовые подсказки (пустое состояние) — что можно спросить у ассистента
const STARTER_PROMPTS = [
  'What is this dashboard about?',
  'Key changes this month',
  'Top 5 by profit',
  'Where did revenue drop?',
];

// человеческие подписи шагов «мышления»: имя MCP-инструмента ни о чём не говорит
const TOOL_LABELS: Record<string, string> = {
  get_dashboard: t('Reading dashboard structure'),
  get_chart_data: t('Reading chart data'),
  list_datasets: t('Browsing datasets'),
  get_dataset: t('Reading dataset details'),
  list_dashboards: t('Browsing dashboards'),
  query_dataset: t('Querying dataset'),
};

// текст ответа без markdown-ссылок на графики — то, что ожидаешь получить,
// вставляя ответ в письмо или заметку
function toPlainText(content: string): string {
  return (content || '').replace(/\[([^\]]+)\]\(#chart-[^)]*\)/g, '$1');
}

// На широком экране панель встроена в сетку дашборда (3-я колонка
// DashboardWrapper) и раздвигает контент, а не перекрывает его. Ширину колонки
// задаёт Redux (aiChat.width), поэтому панель заполняет колонку на 100% и реально
// меняет размер при ресайзе. Прилипает к верху и держит высоту вьюпорта, чтобы
// поле ввода было видно. На узком экране (медиазапрос ниже) — шторка снизу:
// колонка там сжала бы дашборд до нечитаемого.
const PanelWrap = styled.div`
  ${({ theme }) => css`
    grid-column: 3;
    grid-row: 1 / span 2;
    position: sticky;
    top: 0;
    align-self: start;
    /* Высота колонки на широком экране (в режиме шторки её задаёт инлайн-стиль
       из useChatSheet). Минус высота верхнего меню — иначе панель выше экрана и
       поле ввода уходит под нижний край. */
    height: calc(100vh - ${MAIN_HEADER_HEIGHT}px);
    /* На планшете колонка тоже широкая, а адресная строка там сворачивается и
       вылезает клавиатура — их учитывает dvh; строка выше — фолбэк для
       браузеров без dvh */
    height: calc(100dvh - ${MAIN_HEADER_HEIGHT}px);
    width: 100%;
    z-index: 100;

    /* Узкий экран: панель ложится шторкой снизу, дашборд остаётся виден и
       работает сверху (DashboardWrapper третью колонку здесь не заводит).
       left/top/width/height приходят инлайном из useChatSheet и считаются от
       visualViewport: vw/vh/dvh считаются от layout viewport, а он на телефоне
       больше экрана (без viewport-меты страница верстается в 980px и
       показывается в масштабе ~0.4), и при зуме шторка уезжала бы за видимую
       область вместе с полем ввода.
       z-index выше панели фильтров (101) — иначе она проступает сквозь шторку. */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      position: fixed;
      border-radius: ${theme.gridUnit * 3}px ${theme.gridUnit * 3}px 0 0;
      overflow: hidden;
      z-index: 102;
      box-shadow: 0 0 ${theme.gridUnit * 3}px ${theme.colors.grayscale.light1};
    }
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

    /* в режиме шторки ширина равна видимой области — тянут высоту, не ширину */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      display: none;
    }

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

// Ручка шторки: тянем вверх — выше, вниз — ниже, ниже порога — закрывается.
// Только для узкого экрана: на широком высоту держит грид дашборда.
// Полоска-«pill» внутри тап-цели в 44px: сама полоска тонкая, промахнуться по
// ней пальцем нельзя.
const SheetHandle = styled.div`
  ${({ theme }) => css`
    display: none;

    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 44px;
      cursor: row-resize;
      touch-action: none;

      &::after {
        display: block;
        content: '';
        width: 36px;
        height: 5px;
        border-radius: 3px;
        background-color: ${theme.colors.grayscale.light1};
      }
    }
  `}
`;

// Содержимое шторки. На узком экране рисуется в масштабе устройства: страница
// без viewport-меты показана телефоном примерно в масштабе 0.4, и всё, что
// набрано в десктопных CSS-пикселях, становится нечитаемым (текст сообщений —
// 5–6 физических пикселей). zoom стоит здесь, а не на PanelWrap: у того
// инлайн-геометрия в layout-пикселях, и zoom умножил бы заодно её.
const Chrome = styled.div`
  ${({ theme }) => css`
    height: 100%;
    display: flex;
    flex-direction: column;
    background-color: ${theme.colors.grayscale.light5};
    border-left: 1px solid ${theme.colors.grayscale.light2};

    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      zoom: var(${ZOOM_OUT_VAR}, 1);
    }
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

    /* высоту строке задают кнопки в 44px, поэтому вертикальные отступы
       минимальные: вместе с ручкой шапка съедает 96px высоты шторки */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      padding: ${theme.gridUnit}px ${theme.gridUnit * 3}px;
    }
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
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    gap: ${theme.gridUnit}px;

    /* палец крупнее курсора: на узких экранах «Очистить» и «Закрыть» добираем
       до 44px и разводим их, чтобы не промахиваться */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      gap: ${theme.gridUnit * 2}px;

      button {
        min-width: 44px;
        min-height: 44px;
      }
    }
  `}
`;

// Обёртка ленты: даёт точку отсчёта для плавающей кнопки «вниз» (сама лента
// прокручивается, поэтому кнопка не может лежать внутри неё).
const MessagesWrap = styled.div`
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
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

    &:hover .ai-chat-message-actions {
      opacity: 1;
    }
  `}
`;

// Имя отправителя над сообщением («AI-ассистент» / «Вы»).
const Sender = styled.span`
  ${({ theme }) => css`
    font-size: ${theme.typography.sizes.xs}px;
    font-weight: ${theme.typography.weights.bold};
    color: ${theme.colors.grayscale.base};
    padding: 0 ${theme.gridUnit}px;

    /* на телефоне подпись в 10px серым по белому теряется рядом с текстом
       сообщения, а места она занимает столько же */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.grayscale.dark1};
    }
  `}
`;

const Bubble = styled.div<{ messageRole: AiChatMessage['role'] }>`
  ${({ theme, messageRole }) => css`
    padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
    border-radius: ${theme.borderRadius}px;
    line-height: 1.5;
    /* переносы пользовательского ввода сохраняем как есть; ответ ассистента —
       markdown, там pre-wrap дублировал бы отступы блоков */
    white-space: ${messageRole === 'user' ? 'pre-wrap' : 'normal'};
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
    table {
      border-collapse: collapse;
      margin: ${theme.gridUnit}px 0;
    }
    th,
    td {
      border: 1px solid ${theme.colors.grayscale.light2};
      padding: ${theme.gridUnit / 2}px ${theme.gridUnit}px;
      font-size: ${theme.typography.sizes.s}px;
    }
    code {
      background: ${theme.colors.grayscale.light3};
      padding: 0 ${theme.gridUnit / 2}px;
      border-radius: 2px;
    }
    pre {
      overflow-x: auto;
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

// Заголовок-раскрывашка «мышления» у завершённого ответа: по умолчанию трейс
// свёрнут, чтобы готовый ответ читался, а не тонул в служебных шагах.
const TraceToggle = styled.button`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    gap: ${theme.gridUnit}px;
    margin-bottom: ${theme.gridUnit}px;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
    font-size: ${theme.typography.sizes.s}px;
    color: ${theme.colors.grayscale.base};

    &:hover {
      color: ${theme.colors.grayscale.dark1};
    }
  `}
`;

// Ошибка живёт в самом пузыре: текст + повтор рядом, без ловли исчезающего тоста.
const ErrorNote = styled.div`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: ${theme.gridUnit * 2}px;
    padding: ${theme.gridUnit}px ${theme.gridUnit * 2}px;
    border-radius: ${theme.borderRadius}px;
    background-color: ${theme.colors.error.light2};
    color: ${theme.colors.error.dark1};
    font-size: ${theme.typography.sizes.s}px;
  `}
`;

// Ряд действий под готовым ответом (копирование): проявляется по наведению
// на сообщение, чтобы не шуметь в спокойном состоянии.
const MessageActions = styled.div`
  ${({ theme }) => css`
    display: flex;
    gap: ${theme.gridUnit}px;
    margin-top: ${theme.gridUnit / 2}px;
    opacity: 0;
    transition: opacity 0.15s ease;

    &:focus-within {
      opacity: 1;
    }
  `}
`;

// «К последнему ответу»: появляется, когда пользователь ушёл вверх по истории.
const ScrollToBottom = styled.button`
  ${({ theme }) => css`
    position: absolute;
    right: ${theme.gridUnit * 4}px;
    bottom: ${theme.gridUnit * 2}px;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: center;
    width: ${theme.gridUnit * 8}px;
    height: ${theme.gridUnit * 8}px;
    border-radius: 50%;
    border: 1px solid ${theme.colors.grayscale.light2};
    background-color: ${theme.colors.grayscale.light5};
    color: ${theme.colors.grayscale.dark1};
    cursor: pointer;
    box-shadow: 0 2px 6px ${theme.colors.grayscale.light2};

    &:hover {
      background-color: ${theme.colors.grayscale.light4};
    }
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

    /* Композер под палец: поле и кнопка отправки стоят в одну строку, иначе
       на телефоне не считывается, куда писать и чем отправлять. Поле выделено
       рамкой и фоном как единственное место ввода. 16px — порог, ниже которого
       браузер телефона зумит страницу при тапе в поле; шторка нарисована в
       масштабе устройства, поэтому это и есть физические 16px. */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      flex-direction: row;
      align-items: flex-end;

      textarea {
        font-size: 16px;
        border-color: ${theme.colors.primary.light2};
        background-color: ${theme.colors.grayscale.light5};
        border-radius: ${theme.gridUnit * 3}px;
      }
    }
  `}
`;

const ComposerActions = styled.div`
  ${({ theme }) => css`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${theme.gridUnit * 2}px;

    /* Круглая кнопка 44×44 рядом с полем — как в мобильных мессенджерах.
       Отключённая остаётся узнаваемой отправкой: штатный серый фон на телефоне
       читается как «сломанный квадрат в углу». */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      flex: 0 0 auto;

      button {
        width: 44px;
        min-width: 44px;
        height: 44px;
        min-height: 44px;
        padding: 0;
        border-radius: 50%;
        touch-action: manipulation;
      }

      button[disabled],
      button[disabled]:hover {
        background-color: ${theme.colors.primary.base};
        color: ${theme.colors.grayscale.light5};
        opacity: 0.4;
      }
    }
  `}
`;

const Hint = styled.span`
  ${({ theme }) => css`
    font-size: ${theme.typography.sizes.xs}px;
    color: ${theme.colors.grayscale.base};

    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.grayscale.dark1};
    }
  `}
`;

// Подсказка про Enter — только для физической клавиатуры: на экранной Enter
// переносит строку, и на телефоне подсказка звала бы нажимать не то.
const ComposerHint = styled(Hint)`
  @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
    display: none;
  }
`;

// Знак «стоп» для круглой кнопки: иконки остановки в реестре нет, а залитый
// квадрат читается без подписи.
const StopGlyph = styled.span`
  ${({ theme }) => css`
    width: ${theme.gridUnit * 3}px;
    height: ${theme.gridUnit * 3}px;
    border-radius: 2px;
    background-color: currentColor;
  `}
`;

// Подсказки-«таблетки»: стартовые (пустое состояние) и follow-up (под ответом).
const Chips = styled.div`
  ${({ theme }) => css`
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.gridUnit}px;
    margin-top: ${theme.gridUnit * 2}px;

    /* На узкой шторке перенос съедал бы половину высоты ленты, поэтому
       подсказки листаются пальцем по горизонтали. Полоса прокрутки на телефоне
       не нужна: жест и так очевиден, а места она занимает как строка текста. */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      /* строка прокрутки не должна ужиматься вместе с лентой: как flex-элемент
         она иначе сжимается ниже высоты тап-цели и обрезает подсказки */
      flex: 0 0 auto;
      flex-wrap: nowrap;
      overflow-x: auto;
      scroll-snap-type: x proximity;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: none;

      &::-webkit-scrollbar {
        display: none;
      }
    }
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

    /* тап-цель под палец в строке, которая не переносится; primary.dark1 даёт
       на белом 4.28:1 — для подписи на телефоне мало (нужно 4.5:1) */
    @media (max-width: ${NARROW_SCREEN_BREAKPOINT}px) {
      flex: 0 0 auto;
      min-height: 44px;
      padding: 0 ${theme.gridUnit * 3}px;
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.primary.dark2};
      white-space: nowrap;
      scroll-snap-align: start;
      touch-action: manipulation;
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
  // индексы сообщений, у которых трейс «мышления» раскрыт вручную
  const [openTraces, setOpenTraces] = useState<Record<number, boolean>>({});
  const messagesRef = useRef<HTMLDivElement>(null);
  const handleResizeStart = useChatPanelResize();
  const sheet = useChatSheet();
  // «прилипание» к низу: пока пользователь у последнего сообщения, новые токены
  // догоняют его сами; стоит уйти вверх по истории — прокрутка его не дёргает
  const stickToBottom = useRef(true);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesRef.current;
    if (!el) return;
    stickToBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setShowScrollDown(!stickToBottom.current);
  }, []);

  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    stickToBottom.current = true;
    setShowScrollDown(false);
  }, []);

  useEffect(() => {
    const el = messagesRef.current;
    if (el && stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, loading]);

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if (!text || loading) return;
    setDraft('');
    dispatch(sendChatMessageStream(text));
  }, [draft, loading, dispatch]);

  const handleCopy = useCallback(
    (content: string) => {
      copyTextToClipboard(() => Promise.resolve(toPlainText(content))).then(
        () => dispatch(addSuccessToast(t('Copied to clipboard'))),
      );
    },
    [dispatch],
  );

  const toggleTrace = useCallback((idx: number) => {
    setOpenTraces(prev => ({ ...prev, [idx]: !prev[idx] }));
  }, []);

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
    // на экранной клавиатуре Enter ожидаемо переносит строку, отправка — кнопкой
    if (!sheet.narrow && e.key === 'Enter' && !e.shiftKey) {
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
    <PanelWrap style={sheet.style}>
      {/* штатный фокус на графике (AnchorLink -> scrollIntoView) не знает про
          шторку и оставлял бы график под ней */}
      <Global
        styles={css`
          .anchor-link-container {
            scroll-margin-bottom: var(--ai-chat-sheet-height, 0px);
          }
        `}
      />
      <ResizeHandle
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Resize chat panel')}
        onPointerDown={handleResizeStart}
      />
      <Chrome data-test="ai-chat-panel">
        <SheetHandle
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('Resize chat height')}
          onPointerDown={sheet.onHandlePointerDown}
          data-test="ai-chat-sheet-handle"
        />
        <Header>
          <Title>
            <Icons.Bolt iconSize="m" />
            {t('AI assistant')}
          </Title>
          <HeaderActions>
            <Popconfirm
              title={t('Clear chat history?')}
              okText={t('Clear')}
              cancelText={t('Cancel')}
              okButtonProps={{ danger: true }}
              placement="bottomRight"
              disabled={loading || messages.length === 0}
              onConfirm={() => dispatch(clearAiChat())}
              // всплывашка живёт внутри панели, а не в body: на узком экране
              // панель уменьшена через zoom, и вынесенная наружу подсказка
              // рисовалась бы в другом масштабе
              getPopupContainer={trigger =>
                trigger.parentElement || document.body
              }
            >
              <AntdButton
                type="text"
                icon={<Icons.Trash iconSize="m" />}
                aria-label={t('Clear chat history')}
                disabled={loading || messages.length === 0}
              />
            </Popconfirm>
            <AntdButton
              type="text"
              icon={<Icons.Close iconSize="m" />}
              onClick={() => dispatch(toggleAiChat(false))}
              aria-label={t('Close')}
            />
          </HeaderActions>
        </Header>

        <MessagesWrap>
          <Messages
            ref={messagesRef}
            onScroll={handleMessagesScroll}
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
                    {/* во время стрима трейс развёрнут (это и есть обратная связь),
                      у готового ответа — свёрнут под заголовок */}
                    {steps.length > 0 && !m.streaming && (
                      <TraceToggle
                        type="button"
                        onClick={() => toggleTrace(idx)}
                        aria-expanded={!!openTraces[idx]}
                        data-test="ai-chat-thinking-toggle"
                      >
                        {openTraces[idx] ? (
                          <Icons.CaretUp iconSize="s" />
                        ) : (
                          <Icons.CaretDown iconSize="s" />
                        )}
                        {`${t('How I got this answer')} (${steps.length})`}
                      </TraceToggle>
                    )}
                    {steps.length > 0 && (m.streaming || openTraces[idx]) && (
                      <ThinkingTrace data-test="ai-chat-thinking">
                        {steps.map((stepItem, i) => {
                          const isActive =
                            !!m.streaming && i === steps.length - 1;
                          const label =
                            stepItem.kind === 'tool'
                              ? TOOL_LABELS[stepItem.name || ''] ||
                                stepItem.name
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
                    {m.error && (
                      <ErrorNote data-test="ai-chat-error">
                        <Icons.ErrorSolidSmall iconSize="m" />
                        <span>{t('Failed to get an answer')}</span>
                        <Button
                          buttonStyle="secondary"
                          buttonSize="xsmall"
                          onClick={() =>
                            dispatch(sendChatMessageStream(m.retryText || ''))
                          }
                          data-test="ai-chat-retry"
                        >
                          {t('Retry')}
                        </Button>
                      </ErrorNote>
                    )}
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
                  {m.role === 'assistant' && !m.streaming && !!m.content && (
                    <MessageActions className="ai-chat-message-actions">
                      <AntdButton
                        type="text"
                        size="small"
                        icon={<Icons.Copy iconSize="s" />}
                        onClick={() => handleCopy(m.content)}
                        aria-label={t('Copy answer')}
                        data-test="ai-chat-copy"
                      />
                    </MessageActions>
                  )}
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
          {showScrollDown && (
            <ScrollToBottom
              type="button"
              onClick={scrollToBottom}
              aria-label={t('Scroll to the latest message')}
              data-test="ai-chat-scroll-down"
            >
              <Icons.CaretDown iconSize="m" />
            </ScrollToBottom>
          )}
        </MessagesWrap>

        <Composer>
          <TextArea
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              sheet.narrow
                ? t('Ask about your data…')
                : t('Ask anything about your data…')
            }
            autoSize={
              sheet.narrow
                ? { minRows: 1, maxRows: 4 }
                : { minRows: 2, maxRows: 8 }
            }
            disabled={loading}
            aria-label={t('Message')}
            data-test="ai-chat-input"
          />
          <ComposerActions>
            <ComposerHint>
              {t('Enter to send · Shift+Enter for a new line')}
            </ComposerHint>
            {loading ? (
              <Button
                buttonStyle="danger"
                buttonSize="small"
                onClick={() => dispatch(stopAiChatStream())}
                aria-label={t('Stop')}
                data-test="ai-chat-stop"
              >
                {sheet.narrow ? <StopGlyph aria-hidden /> : t('Stop')}
              </Button>
            ) : (
              <Button
                buttonStyle="primary"
                buttonSize="small"
                onClick={handleSend}
                disabled={!draft.trim()}
                aria-label={t('Send')}
                data-test="ai-chat-send"
              >
                {sheet.narrow ? (
                  <Icons.Message iconSize="xl" aria-hidden />
                ) : (
                  t('Send')
                )}
              </Button>
            )}
          </ComposerActions>
        </Composer>
      </Chrome>
    </PanelWrap>
  );
}
