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
import sinon from 'sinon';
import { SupersetClient } from '@superset-ui/core';
import {
  sendChatMessage,
  sendChatMessageStream,
  stopAiChatStream,
  ADD_AI_CHAT_MESSAGE,
  SET_AI_CHAT_LOADING,
  START_AI_CHAT_STREAM,
} from 'src/dashboard/actions/aiChat';

describe('aiChat async actions', () => {
  const mockState = {
    aiChat: { open: true, loading: false, messages: [], width: 400 },
    dashboardInfo: { id: 42 },
    charts: {},
    sliceEntities: { slices: {} },
  };

  function setup(stateOverrides) {
    const state = { ...mockState, ...stateOverrides };
    const getState = sinon.spy(() => state);
    const dispatch = sinon.spy();
    return { getState, dispatch, state };
  }

  let postStub;
  afterEach(() => {
    if (postStub) {
      postStub.restore();
      postStub = undefined;
    }
  });

  it('does nothing for empty input', () => {
    const { getState, dispatch } = setup();
    sendChatMessage('   ')(dispatch, getState);
    expect(dispatch.called).toBe(false);
  });

  it('does nothing while a request is in flight', () => {
    const { getState, dispatch } = setup({
      aiChat: { ...mockState.aiChat, loading: true },
    });
    sendChatMessage('hello')(dispatch, getState);
    expect(dispatch.called).toBe(false);
  });

  it('dispatches the user message, posts, then dispatches the reply', () => {
    postStub = sinon.stub(SupersetClient, 'post').resolves({
      json: {
        result: {
          reply: 'Прибыль тут',
          references: [{ type: 'dashboard', slug: 'profit' }],
        },
      },
    });
    const { getState, dispatch } = setup();

    return sendChatMessage('где прибыль')(dispatch, getState).then(() => {
      const types = dispatch.getCalls().map(c => c.args[0].type);
      expect(types).toContain(ADD_AI_CHAT_MESSAGE);
      expect(types).toContain(SET_AI_CHAT_LOADING);

      // POST на верный эндпоинт с message/dashboard_id
      expect(postStub.callCount).toBe(1);
      const { endpoint, jsonPayload } = postStub.getCall(0).args[0];
      expect(endpoint).toBe('/api/v1/ai_insights/chat');
      expect(jsonPayload.message).toBe('где прибыль');
      expect(jsonPayload.dashboard_id).toBe(42);

      // последнее ADD_AI_CHAT_MESSAGE — ответ ассистента
      const addCalls = dispatch
        .getCalls()
        .filter(c => c.args[0].type === ADD_AI_CHAT_MESSAGE);
      const assistant = addCalls[addCalls.length - 1].args[0].message;
      expect(assistant.role).toBe('assistant');
      expect(assistant.content).toBe('Прибыль тут');
      expect(assistant.references).toEqual([
        { type: 'dashboard', slug: 'profit' },
      ]);
    });
  });

  describe('streaming over WebSocket', () => {
    let sockets = [];

    // минимальный двойник: действия только вешают обработчики, шлют вопрос и
    // закрывают сокет — события за сервер подаёт сам тест
    class FakeWebSocket {
      constructor(url) {
        this.url = url;
        this.closed = false;
        sockets.push(this);
      }

      send(payload) {
        this.sent = payload;
      }

      close() {
        this.closed = true;
      }
    }

    const realWebSocket = global.WebSocket;

    // тикет приходит промисом — даём отработать его обработчику
    const flushTicket = () => new Promise(resolve => setTimeout(resolve, 0));

    beforeEach(() => {
      sockets = [];
      global.WebSocket = FakeWebSocket;
      postStub = sinon.stub(SupersetClient, 'post').resolves({
        json: { result: { ticket: 'tkt', ws_url: 'ws://ai/ws/chat' } },
      });
    });

    afterEach(() => {
      global.WebSocket = realWebSocket;
    });

    it('opens no socket when Stop lands while the ticket is in flight', async () => {
      const { getState, dispatch } = setup();

      const sent = sendChatMessageStream('где прибыль')(dispatch, getState);
      stopAiChatStream()(dispatch, getState);
      await sent;
      await flushTicket();

      expect(sockets).toHaveLength(0);
      const types = dispatch.getCalls().map(c => c.args[0].type);
      expect(types).not.toContain(START_AI_CHAT_STREAM);
    });

    it('keeps the live socket when a stopped one reports its close', async () => {
      const { getState, dispatch } = setup();

      sendChatMessageStream('первый вопрос')(dispatch, getState);
      await flushTicket();
      stopAiChatStream()(dispatch, getState);

      sendChatMessageStream('второй вопрос')(dispatch, getState);
      await flushTicket();
      const [first, second] = sockets;
      expect(second).toBeDefined();

      // закрытие первого сокета приезжает уже после отправки второго вопроса
      first.onclose();
      stopAiChatStream()(dispatch, getState);
      expect(second.closed).toBe(true);
    });
  });
});
