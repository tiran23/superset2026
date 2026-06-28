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
import { render, screen } from 'spec/helpers/testing-library';
import AiChatPanel from 'src/dashboard/components/AiChatPanel';
import aiChat from 'src/dashboard/reducers/aiChat';

const renderPanel = (aiChatState: object) =>
  render(<AiChatPanel />, {
    useRedux: true,
    reducers: { aiChat },
    initialState: { aiChat: aiChatState },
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

  it('renders assistant markdown: bold without raw asterisks and inline chart links', () => {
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
    // markdown отрендерен: жирный текст без сырых «**»
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
    expect(screen.getByText('важно').tagName).toBe('STRONG');
    // ссылка на график — inline, ведёт на якорь #chart-<id> (его перехватывает UI)
    expect(screen.getByText('Vaccine per Phase')).toHaveAttribute(
      'href',
      '#chart-5',
    );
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
});
