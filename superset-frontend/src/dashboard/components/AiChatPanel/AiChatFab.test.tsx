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
  createStore,
  fireEvent,
  render,
  screen,
} from 'spec/helpers/testing-library';
import AiChatFab from 'src/dashboard/components/AiChatPanel/AiChatFab';
import aiChat from 'src/dashboard/reducers/aiChat';

const realMatchMedia = window.matchMedia;

// jsdom не считает медиазапросы — узкий экран задаём ответом matchMedia
const mockScreen = (narrow: boolean) => {
  window.matchMedia = jest.fn().mockImplementation(query => ({
    matches: narrow,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
};

const renderFab = (open: boolean) => {
  const store = createStore(
    { aiChat: { open, loading: false, messages: [], width: 400 } },
    { aiChat },
  );
  return { ...render(<AiChatFab />, { store }), store };
};

const fab = () => screen.queryByRole('button', { name: t('Ask AI') });

describe('AiChatFab', () => {
  afterEach(() => {
    window.matchMedia = realMatchMedia;
    jest.restoreAllMocks();
  });

  it('opens the chat from a narrow screen', () => {
    mockScreen(true);
    const { store } = renderFab(false);
    fireEvent.click(fab() as HTMLElement);
    expect(store.getState()).toMatchObject({ aiChat: { open: true } });
  });

  it('stays away on a wide screen: there the chat opens from the header', () => {
    mockScreen(false);
    renderFab(false);
    expect(fab()).not.toBeInTheDocument();
  });

  it('stays away while the chat is open, so it never covers the sheet', () => {
    mockScreen(true);
    renderFab(true);
    expect(fab()).not.toBeInTheDocument();
  });
});
