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
  toggleAiInsights,
  SET_AI_INSIGHTS_LOADING,
} from 'src/dashboard/actions/aiInsights';

describe('aiInsights async actions', () => {
  let sockets = [];

  // минимальный двойник: действия только вешают обработчики и закрывают сокет —
  // события за сервер подаёт сам тест
  class FakeWebSocket {
    constructor(url) {
      this.url = url;
      this.closed = false;
      sockets.push(this);
    }

    close() {
      this.closed = true;
    }
  }

  const realWebSocket = global.WebSocket;
  let postStub;

  // тикет приходит промисом — даём отработать его обработчику
  const flushTicket = () => new Promise(resolve => setTimeout(resolve, 0));

  // запрос объяснений доступен только изнутри toggleAiInsights, который
  // диспатчит его функцией — значит dispatch обязан уметь thunk'и
  const setup = () => {
    const state = {
      aiInsights: { loading: false, visible: false, byChartId: {} },
      // флаг уже в метаданных — сохранять его нечем, PUT дашборда не полетит
      dashboardInfo: { id: 42, metadata: { ai_insights_enabled: true } },
    };
    const getState = () => state;
    const actions = [];
    function dispatch(action) {
      actions.push(action);
      return typeof action === 'function' ? action(dispatch, getState) : action;
    }
    return { getState, dispatch, actions };
  };

  beforeEach(() => {
    sockets = [];
    global.WebSocket = FakeWebSocket;
    postStub = sinon.stub(SupersetClient, 'post').resolves({
      json: { result: { ticket: 'tkt', ws_url: 'ws://ai/ws/chat' } },
    });
  });

  afterEach(() => {
    global.WebSocket = realWebSocket;
    postStub.restore();
  });

  // повтор по REST — это второй прогон LLM и второе ожидание ради того же отказа
  it('does not retry over REST when the server reports an error', async () => {
    const { getState, dispatch, actions } = setup();

    const shown = toggleAiInsights()(dispatch, getState);
    await flushTicket();
    sockets[0].onmessage({ data: JSON.stringify({ type: 'error' }) });
    await shown;

    expect(sockets[0].closed).toBe(true);
    // единственный POST — за тикетом, /explain не запрашивался
    expect(postStub.callCount).toBe(1);
    expect(postStub.getCall(0).args[0].endpoint).toBe(
      '/api/v1/ai_insights/chat/ticket',
    );

    const loading = actions.filter(a => a.type === SET_AI_INSIGHTS_LOADING);
    expect(loading[loading.length - 1].loading).toBe(false);
  });
});
