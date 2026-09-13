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
import React from 'react';
import { t } from '@superset-ui/core';
import {
  act,
  createStore,
  fireEvent,
  render,
  screen,
} from 'spec/helpers/testing-library';
import AiChatPanel from 'src/dashboard/components/AiChatPanel';
import aiChat from 'src/dashboard/reducers/aiChat';
import { sendChatMessageStream } from 'src/dashboard/actions/aiChat';

// отправка ходит в сеть по вебсокету — в тестах интересен сам факт вызова
jest.mock('src/dashboard/actions/aiChat', () => ({
  __esModule: true,
  ...jest.requireActual('src/dashboard/actions/aiChat'),
  sendChatMessageStream: jest.fn(() => ({ type: 'noop' })),
}));

const renderPanel = (aiChatState: object) =>
  render(<AiChatPanel />, {
    useRedux: true,
    reducers: { aiChat },
    initialState: { aiChat: aiChatState },
  });

// jsdom не реализует конструктор PointerEvent, а fireEvent.pointerDown молча
// откатывается на голый Event и теряет clientX — собираем событие вручную
const pointerEvent = (type: string, clientX: number, pointerId = 1) =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX,
    pointerId,
  });

// hidden: true — вторую ручку (шторки) скрывает базовое правило `display: none`,
// показывает её медиазапрос, а его jsdom не считает
const widthHandle = () =>
  screen.getByRole('separator', {
    name: t('Resize chat panel'),
    hidden: true,
  });

// ширина уходит в стор не чаще кадра, поэтому кадры прогоняем вручную:
// без этого стор после pointermove ещё со старой шириной
const frames = new Map<number, FrameRequestCallback>();
let lastFrameId = 0;
const flushFrames = () => {
  const pending = Array.from(frames.values());
  frames.clear();
  act(() => {
    pending.forEach(frame => frame(0));
  });
};

const movePointer = (clientX: number, pointerId = 1) => {
  fireEvent(window, pointerEvent('pointermove', clientX, pointerId));
  flushFrames();
};

const realMatchMedia = window.matchMedia;

const mockNarrowScreen = () => {
  window.matchMedia = jest.fn().mockImplementation(query => ({
    matches: true,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
};

describe('AiChatPanel', () => {
  beforeEach(() => {
    (sendChatMessageStream as jest.Mock).mockClear();
    frames.clear();
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(frame => {
      lastFrameId += 1;
      frames.set(lastFrameId, frame);
      return lastFrameId;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
      frames.delete(id);
    });
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('renders nothing when closed', () => {
    const { container } = renderPanel({
      open: false,
      loading: false,
      messages: [],
      width: 400,
    });
    expect(
      container.querySelector('[data-test="ai-chat-panel"]'),
    ).not.toBeInTheDocument();
  });

  it('renders input, send button and placeholder when open and empty', () => {
    renderPanel({ open: true, loading: false, messages: [], width: 400 });
    expect(screen.getByTestId('ai-chat-panel')).toBeInTheDocument();
    expect(screen.getByTestId('ai-chat-input')).toBeInTheDocument();
    expect(screen.getByTestId('ai-chat-send')).toBeInTheDocument();
  });

  it('renders existing messages and dashboard references', () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [
        { role: 'user', content: 'где прибыль' },
        {
          role: 'assistant',
          content: 'Смотрите дашборд «Прибыль»',
          references: [
            {
              type: 'dashboard',
              title: 'Прибыль',
              url: '/superset/dashboard/profit/',
            },
          ],
        },
      ],
    });
    expect(screen.getByText('где прибыль')).toBeInTheDocument();
    expect(screen.getByText('Смотрите дашборд «Прибыль»')).toBeInTheDocument();
    const link = screen.getByText('→ Прибыль');
    expect(link).toHaveAttribute('href', '/superset/dashboard/profit/');
  });

  it('asks for confirmation before clearing the chat', async () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [{ role: 'user', content: 'где прибыль' }],
    });
    fireEvent.click(
      screen.getByRole('button', { name: t('Clear chat history') }),
    );
    // до подтверждения история на месте
    expect(
      await screen.findByText(t('Clear chat history?')),
    ).toBeInTheDocument();
    expect(screen.getByText('где прибыль')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t('Clear') }));
    expect(screen.queryByText('где прибыль')).not.toBeInTheDocument();
  });

  it('keeps the chat when the clearing is cancelled', async () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [{ role: 'user', content: 'где прибыль' }],
    });
    fireEvent.click(
      screen.getByRole('button', { name: t('Clear chat history') }),
    );
    fireEvent.click(await screen.findByRole('button', { name: t('Cancel') }));
    expect(screen.getByText('где прибыль')).toBeInTheDocument();
  });

  it('passes assistant content through the markdown renderer', () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [
        {
          role: 'assistant',
          content:
            'Итог **важно** и [Vaccine per Phase](#chart-5) (гистограмма)',
        },
      ],
    });
    // react-markdown глобально замокан (spec/helpers/shim.tsx) и отдаёт
    // children как есть, поэтому проверяем не HTML-результат рендера, а что
    // контент ассистента дошёл до markdown-рендерера нетронутым (включая
    // inline-ссылку [name](#chart-<id>), которую перехватывает UI).
    expect(
      screen.getByText(
        'Итог **важно** и [Vaccine per Phase](#chart-5) (гистограмма)',
      ),
    ).toBeInTheDocument();
  });

  it('shows sender labels: "You" for the user and "AI assistant" for the AI', () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [
        { role: 'user', content: 'привет' },
        { role: 'assistant', content: 'здравствуйте' },
      ],
    });
    // подпись пользователя (regex — на случай локали EN/RU)
    expect(screen.getByText(/^(You|Вы)$/)).toBeInTheDocument();
    // «AI assistant» есть и в шапке, и подписью ответа — минимум одна
    expect(
      screen.getAllByText(/^(AI assistant|AI-ассистент)$/).length,
    ).toBeGreaterThanOrEqual(1);
  });

  it('swaps Send for Stop while a request is in flight', () => {
    renderPanel({ open: true, loading: true, messages: [], width: 400 });
    expect(screen.getByTestId('ai-chat-stop')).toBeInTheDocument();
    expect(screen.queryByTestId('ai-chat-send')).not.toBeInTheDocument();
  });

  it('renders an inline error with a retry button', () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [
        { role: 'user', content: 'где прибыль' },
        { role: 'assistant', content: '', error: true, retryText: 'где прибыль' },
      ],
    });
    expect(screen.getByTestId('ai-chat-error')).toBeInTheDocument();
    expect(screen.getByTestId('ai-chat-retry')).toBeInTheDocument();
  });

  it('offers copy on a finished answer but not on a streaming one', () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [{ role: 'assistant', content: 'готовый ответ' }],
    });
    expect(screen.getByTestId('ai-chat-copy')).toBeInTheDocument();

    renderPanel({
      open: true,
      loading: true,
      width: 400,
      messages: [{ role: 'assistant', content: 'ещё пишу', streaming: true }],
    });
    expect(screen.getAllByTestId('ai-chat-copy')).toHaveLength(1);
  });

  it('resizes the panel through pointer events, so touch drags work too', () => {
    const store = createStore(
      { aiChat: { open: true, loading: false, messages: [], width: 400 } },
      { aiChat },
    );
    render(<AiChatPanel />, { store });

    fireEvent(widthHandle(), pointerEvent('pointerdown', 600));
    movePointer(540);
    // ручку тянут влево на 60px — панель на столько же шире
    expect(store.getState().aiChat.width).toBe(460);

    fireEvent(window, pointerEvent('pointerup', 540));
    movePointer(400);
    // после отпускания панель за указателем не тянется
    expect(store.getState().aiChat.width).toBe(460);
  });

  // ширина в сторе пересчитывает mapStateToProps всех графиков дашборда,
  // поэтому за кадр она меняется один раз
  it('resizes the panel once per frame', () => {
    const store = createStore(
      { aiChat: { open: true, loading: false, messages: [], width: 400 } },
      { aiChat },
    );
    render(<AiChatPanel />, { store });

    fireEvent(widthHandle(), pointerEvent('pointerdown', 600));
    fireEvent(window, pointerEvent('pointermove', 580));
    fireEvent(window, pointerEvent('pointermove', 540));
    // промежуточные позиции указателя в стор не уходят
    expect(store.getState().aiChat.width).toBe(400);

    flushFrames();
    // кадр применяет последнюю позицию, а не первую
    expect(store.getState().aiChat.width).toBe(460);
  });

  // слушатели висят на window, поэтому события второго указателя доезжают до
  // обработчиков ресайза
  it('keeps the resize with the pointer that started it', () => {
    const store = createStore(
      { aiChat: { open: true, loading: false, messages: [], width: 400 } },
      { aiChat },
    );
    render(<AiChatPanel />, { store });

    fireEvent(widthHandle(), pointerEvent('pointerdown', 600));
    fireEvent(widthHandle(), pointerEvent('pointerdown', 300, 2));
    movePointer(500, 2);
    fireEvent(window, pointerEvent('pointerup', 500, 2));
    expect(store.getState().aiChat.width).toBe(400);

    // жест первого указателя не оборван
    movePointer(540);
    expect(store.getState().aiChat.width).toBe(460);
  });

  it('clears the body styles when the panel unmounts mid-resize', () => {
    const { unmount } = renderPanel({
      open: true,
      loading: false,
      messages: [],
      width: 400,
    });
    fireEvent(widthHandle(), pointerEvent('pointerdown', 600));
    expect(document.body).toHaveStyle({
      cursor: 'col-resize',
      userSelect: 'none',
    });

    unmount();
    expect(document.body).not.toHaveStyle({ cursor: 'col-resize' });
    expect(document.body).not.toHaveStyle({ userSelect: 'none' });
  });

  it('offers a width handle for the column layout and a height handle for the sheet', () => {
    renderPanel({ open: true, loading: false, messages: [], width: 400 });
    expect(widthHandle()).toHaveAttribute('aria-orientation', 'vertical');
    const sheetHandle = screen.getByTestId('ai-chat-sheet-handle');
    expect(sheetHandle).toHaveAttribute('aria-orientation', 'horizontal');
    expect(sheetHandle).toHaveAttribute('aria-label', t('Resize chat height'));
  });

  it('sizes the panel from the visible area only on a narrow screen', () => {
    // раскладку переключает медиазапрос, который jsdom не считает; в JS от
    // ширины экрана зависит геометрия шторки — её и проверяем
    const panelWrap = (rendered: { container: HTMLElement }) =>
      rendered.container.querySelector('[data-test="ai-chat-panel"]')
        ?.parentElement as HTMLElement;

    const wide = renderPanel({
      open: true,
      loading: false,
      messages: [],
      width: 400,
    });
    // 55% от высоты видимой области (в jsdom это window.innerHeight = 768)
    expect(panelWrap(wide)).not.toHaveStyle({ height: '422px' });

    mockNarrowScreen();
    const narrow = renderPanel({
      open: true,
      loading: false,
      messages: [],
      width: 400,
    });
    expect(panelWrap(narrow)).toHaveStyle({ height: '422px', top: '346px' });
  });

  it('sends by Enter on a wide screen', () => {
    renderPanel({ open: true, loading: false, messages: [], width: 400 });
    const input = screen.getByTestId('ai-chat-input');
    fireEvent.change(input, { target: { value: 'где прибыль' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(sendChatMessageStream).toHaveBeenCalledWith('где прибыль');
  });

  // на экранной клавиатуре Enter — это перенос строки, а не отправка
  it('sends by the button and not by Enter on a narrow screen', () => {
    mockNarrowScreen();
    renderPanel({ open: true, loading: false, messages: [], width: 400 });
    const input = screen.getByTestId('ai-chat-input');
    fireEvent.change(input, { target: { value: 'где прибыль' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(sendChatMessageStream).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: t('Send') }));
    expect(sendChatMessageStream).toHaveBeenCalledWith('где прибыль');
  });

  it('collapses the thinking trace on a finished answer and expands it on click', () => {
    renderPanel({
      open: true,
      loading: false,
      width: 400,
      messages: [
        {
          role: 'assistant',
          content: 'ответ',
          thinking: [{ kind: 'tool', name: 'get_chart_data' }],
        },
      ],
    });
    expect(screen.queryByTestId('ai-chat-thinking')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ai-chat-thinking-toggle'));
    expect(screen.getByTestId('ai-chat-thinking')).toBeInTheDocument();
    // подпись шага — человеческая, а не имя MCP-инструмента
    expect(screen.queryByText('get_chart_data')).not.toBeInTheDocument();
  });
});
