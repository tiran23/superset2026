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
import {
  createStore,
  fireEvent,
  render,
  screen,
} from 'spec/helpers/testing-library';
import AiChatPanel from 'src/dashboard/components/AiChatPanel';
import aiChat from 'src/dashboard/reducers/aiChat';

const renderPanel = (aiChatState: object) =>
  render(<AiChatPanel />, {
    useRedux: true,
    reducers: { aiChat },
    initialState: { aiChat: aiChatState },
  });

// jsdom не реализует конструктор PointerEvent, а fireEvent.pointerDown молча
// откатывается на голый Event и теряет clientX — собираем событие вручную
const pointerEvent = (type: string, clientX: number) =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX,
  });

describe('AiChatPanel', () => {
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

    fireEvent(screen.getByRole('separator'), pointerEvent('pointerdown', 600));
    fireEvent(window, pointerEvent('pointermove', 540));
    // ручку тянут влево на 60px — панель на столько же шире
    expect(store.getState().aiChat.width).toBe(460);

    fireEvent(window, pointerEvent('pointerup', 540));
    fireEvent(window, pointerEvent('pointermove', 400));
    // после отпускания панель за указателем не тянется
    expect(store.getState().aiChat.width).toBe(460);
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
