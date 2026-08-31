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
import aiChatReducer, { DEFAULT_AI_CHAT_WIDTH } from './aiChat';
import {
  toggleAiChat,
  setAiChatWidth,
  addAiChatMessage,
  setAiChatLoading,
  clearAiChat,
  startAiChatStream,
  addAiChatStage,
  addAiChatTool,
  appendAiChatToken,
  finishAiChatStream,
  abortAiChatStream,
  failAiChat,
} from '../actions/aiChat';

describe('aiChat reducer', () => {
  const initial = {
    open: false,
    loading: false,
    messages: [],
    width: DEFAULT_AI_CHAT_WIDTH,
  };

  it('toggles open without explicit value', () => {
    const next = aiChatReducer(initial, toggleAiChat());
    expect(next.open).toBe(true);
  });

  it('sets open explicitly', () => {
    const next = aiChatReducer({ ...initial, open: true }, toggleAiChat(false));
    expect(next.open).toBe(false);
  });

  it('appends messages in order', () => {
    const a = aiChatReducer(
      initial,
      addAiChatMessage({ role: 'user', content: 'hi' }),
    );
    const b = aiChatReducer(
      a,
      addAiChatMessage({ role: 'assistant', content: 'hello' }),
    );
    expect(b.messages.map(m => m.content)).toEqual(['hi', 'hello']);
  });

  it('updates width and loading', () => {
    expect(aiChatReducer(initial, setAiChatWidth(500)).width).toBe(500);
    expect(aiChatReducer(initial, setAiChatLoading(true)).loading).toBe(true);
  });

  it('clears messages but keeps open and width', () => {
    const populated = {
      open: true,
      loading: true,
      messages: [{ role: 'user', content: 'x' }],
      width: 500,
    };
    const next = aiChatReducer(populated, clearAiChat());
    expect(next.messages).toEqual([]);
    expect(next.open).toBe(true);
    expect(next.width).toBe(500);
    expect(next.loading).toBe(false);
  });
});

describe('aiChat reducer — стриминг', () => {
  const base = {
    open: true,
    loading: false,
    width: DEFAULT_AI_CHAT_WIDTH,
    messages: [{ role: 'user', content: 'где прибыль' }],
  };

  it('начинает стрим: добавляет пустое assistant-сообщение и включает loading', () => {
    const s = aiChatReducer(base, startAiChatStream());
    const last = s.messages[s.messages.length - 1];
    expect(s.loading).toBe(true);
    expect(last.role).toBe('assistant');
    expect(last.streaming).toBe(true);
    expect(last.content).toBe('');
    expect(last.thinking).toEqual([]);
  });

  it('накапливает стадии, инструменты и токены в последнем сообщении', () => {
    let s = aiChatReducer(base, startAiChatStream());
    s = aiChatReducer(s, addAiChatStage({ stage: 'triage', label: 'Анализирую запрос' }));
    s = aiChatReducer(s, addAiChatTool('list_datasets'));
    s = aiChatReducer(s, appendAiChatToken('данные '));
    s = aiChatReducer(s, appendAiChatToken('по прибыли'));
    const last = s.messages[s.messages.length - 1];
    expect(last.thinking).toEqual([
      { kind: 'stage', stage: 'triage', label: 'Анализирую запрос' },
      { kind: 'tool', name: 'list_datasets' },
    ]);
    expect(last.content).toBe('данные по прибыли');
  });

  it('финализирует стрим: канонический reply, references, streaming=false, loading=false', () => {
    let s = aiChatReducer(base, startAiChatStream());
    s = aiChatReducer(s, appendAiChatToken('частичный'));
    s = aiChatReducer(
      s,
      finishAiChatStream({
        reply: 'данные по прибыли',
        references: [{ type: 'dashboard', slug: 'profit' }],
      }),
    );
    const last = s.messages[s.messages.length - 1];
    expect(last.streaming).toBe(false);
    expect(last.content).toBe('данные по прибыли');
    expect(last.references).toEqual([{ type: 'dashboard', slug: 'profit' }]);
    expect(s.loading).toBe(false);
  });

  it('abort убирает пустую стрим-заглушку', () => {
    const s = aiChatReducer(base, startAiChatStream());
    const aborted = aiChatReducer(s, abortAiChatStream());
    expect(aborted.messages).toHaveLength(1);
    expect(aborted.messages[0].role).toBe('user');
  });

  it('FAIL_AI_CHAT помечает стрим-сообщение ошибкой и хранит текст для повтора', () => {
    let s = aiChatReducer(base, startAiChatStream());
    s = aiChatReducer(s, appendAiChatToken('частич'));
    s = aiChatReducer(s, failAiChat('где прибыль'));
    const last = s.messages[s.messages.length - 1];
    expect(last.error).toBe(true);
    expect(last.retryText).toBe('где прибыль');
    expect(last.streaming).toBe(false);
    expect(s.loading).toBe(false);
  });

  it('FAIL_AI_CHAT на REST-пути добавляет отдельное сообщение с ошибкой', () => {
    const s = aiChatReducer({ ...base, loading: true }, failAiChat('где прибыль'));
    expect(s.messages).toHaveLength(2);
    const last = s.messages[1];
    expect(last.role).toBe('assistant');
    expect(last.error).toBe(true);
    expect(last.retryText).toBe('где прибыль');
    expect(s.loading).toBe(false);
  });
});
