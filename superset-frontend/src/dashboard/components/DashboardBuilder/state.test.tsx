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
import { Provider } from 'react-redux';
import { act, renderHook } from '@testing-library/react-hooks';
import { createStore } from 'spec/helpers/testing-library';
import { useNativeFilters } from './state';

let mockFilters: Record<string, object> = {};

jest.mock('../nativeFilters/FilterBar/state', () => ({
  useFilters: () => mockFilters,
  useNativeFiltersDataMask: () => ({}),
}));

// jsdom не реализует matchMedia — подставляем ответ на медиазапрос ширины
const mockScreen = (narrow: boolean) => {
  window.matchMedia = jest.fn().mockImplementation(query => ({
    matches: narrow,
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
};

const renderNativeFilters = () => {
  const store = createStore(
    {
      dashboardInfo: { dash_edit_perm: true },
      selectors: { defaultDashboardTab: 'selectors' },
    },
    { dashboardInfo: (state = {}) => state, selectors: (state = {}) => state },
  );
  return renderHook(() => useNativeFilters(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
};

describe('useNativeFilters', () => {
  beforeEach(() => {
    mockFilters = {};
  });

  it('opens the selectors panel by default on a wide screen', () => {
    mockScreen(false);
    const { result } = renderNativeFilters();
    expect(result.current.dashboardSelectorsOpen).toBe(true);
  });

  it('starts with the selectors panel collapsed on a narrow screen', () => {
    // 260px панели съедают дашборд на телефоне, поэтому стартуем свёрнутыми
    mockScreen(true);
    const { result } = renderNativeFilters();
    expect(result.current.dashboardSelectorsOpen).toBe(false);
  });

  it('lets the user open the panel manually on a narrow screen', () => {
    mockScreen(true);
    const { result, rerender } = renderNativeFilters();
    act(() => result.current.toggleDashboardSelectorsOpen(true));
    expect(result.current.dashboardSelectorsOpen).toBe(true);

    // подъехавшие фильтры перезапускают эффект раскладки: выбор пользователя
    // он не отменяет
    mockFilters = { region: { id: 'region', name: 'Region' } };
    rerender();
    expect(result.current.dashboardSelectorsOpen).toBe(true);
  });

  it('keeps the panels collapsed when filters arrive on a narrow screen', () => {
    mockScreen(true);
    const { result, rerender } = renderNativeFilters();

    mockFilters = { region: { id: 'region', name: 'Region' } };
    rerender();
    expect(result.current.dashboardFiltersOpen).toBe(false);
    expect(result.current.dashboardSelectorsOpen).toBe(false);
  });
});
