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
import { fireEvent, createStore } from 'spec/helpers/testing-library';
import aiChat from 'src/dashboard/reducers/aiChat';
import { toggleAiChat } from 'src/dashboard/actions/aiChat';
import { useChatSheet } from './useChatSheet';

const VISUAL_HEIGHT = 800;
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

// visualViewport в jsdom нет: подменяем на EventTarget с теми же полями,
// чтобы хук мог и читать геометрию, и получать события resize/scroll
const mockVisualViewport = (patch: object = {}) => {
  const viewport = Object.assign(new EventTarget(), {
    width: 390,
    height: VISUAL_HEIGHT,
    offsetLeft: 0,
    offsetTop: 0,
    scale: 1,
    ...patch,
  });
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    writable: true,
    value: viewport,
  });
  return viewport;
};

// jsdom не реализует конструктор PointerEvent, а fireEvent.pointerMove молча
// откатывается на голый Event и теряет clientY — событие собираем вручную
const pointerEvent = (type: string, clientY: number, pointerId = 1) =>
  Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientY,
    pointerId,
  });

// хук перерисовывается не чаще кадра, поэтому кадры прогоняем вручную:
// без этого состояние после pointermove или resize ещё старое
const frames = new Map<number, FrameRequestCallback>();
let lastFrameId = 0;
const flushFrames = () => {
  const pending = Array.from(frames.values());
  frames.clear();
  act(() => {
    pending.forEach(frame => frame(0));
  });
};

const sheetHeightVar = () =>
  document.documentElement.style.getPropertyValue('--ai-chat-sheet-height');

const renderSheet = (open = true) => {
  const store = createStore(
    { aiChat: { open, loading: false, messages: [], width: 400 } },
    { aiChat },
  );
  const rendered = renderHook(() => useChatSheet(), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  return { ...rendered, store };
};

const dragHandle = (
  result: { current: ReturnType<typeof useChatSheet> },
  from: number,
  pointerId = 1,
) =>
  act(() => {
    result.current.onHandlePointerDown({
      preventDefault: jest.fn(),
      currentTarget: {},
      clientY: from,
      pointerId,
    } as unknown as React.PointerEvent);
  });

const movePointer = (clientY: number, pointerId = 1) => {
  act(() => {
    fireEvent(window, pointerEvent('pointermove', clientY, pointerId));
  });
  flushFrames();
};

const releasePointer = (clientY: number, pointerId = 1) =>
  act(() => {
    fireEvent(window, pointerEvent('pointerup', clientY, pointerId));
  });

describe('useChatSheet', () => {
  beforeEach(() => {
    localStorage.clear();
    frames.clear();
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(frame => {
      lastFrameId += 1;
      frames.set(lastFrameId, frame);
      return lastFrameId;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
      frames.delete(id);
    });
    mockScreen(true);
    mockVisualViewport();
  });

  afterEach(() => {
    window.matchMedia = realMatchMedia;
    jest.restoreAllMocks();
  });

  it('opens as a bottom sheet over 55% of the visible height', () => {
    const { result } = renderSheet();
    expect(result.current.style).toMatchObject({
      height: 440,
      top: VISUAL_HEIGHT - 440,
      left: 0,
      width: 390,
    });
  });

  it('grows when the handle is dragged up', () => {
    const { result } = renderSheet();
    dragHandle(result, 500);
    movePointer(400);
    // 100px вверх при видимой высоте 800 — это +12.5% высоты шторки
    expect(result.current.style).toMatchObject({ height: 540, top: 260 });
  });

  it('repaints the dragged sheet once per frame', () => {
    const { result } = renderSheet();
    dragHandle(result, 500);
    act(() => {
      fireEvent(window, pointerEvent('pointermove', 450));
      fireEvent(window, pointerEvent('pointermove', 400));
    });
    expect(frames.size).toBe(1);
    // кадр отрисовывает последнюю позицию указателя, а не первую
    flushFrames();
    expect(result.current.style).toMatchObject({ height: 540 });
  });

  it('remembers the chosen height', () => {
    const { result } = renderSheet();
    dragHandle(result, 500);
    movePointer(400);
    releasePointer(400);
    expect(Number(localStorage.getItem('superset_ai_chat_sheet_ratio'))).toBe(
      0.675,
    );
    // после отпускания шторка за указателем не тянется
    movePointer(200);
    expect(result.current.style).toMatchObject({ height: 540 });
    // и при следующем открытии высота берётся из localStorage
    const reopened = renderSheet();
    expect(reopened.result.current.style).toMatchObject({ height: 540 });
  });

  it.each(['0.05', '5', 'garbage'])(
    'falls back to the default height when the stored ratio is %p',
    stored => {
      localStorage.setItem('superset_ai_chat_sheet_ratio', stored);
      const { result } = renderSheet();
      expect(result.current.style).toMatchObject({ height: 440 });
    },
  );

  // слушатели висят на window, поэтому события второго пальца (пинч-зум на
  // ужатой странице — штатный жест) доезжают до обработчиков драга
  it('keeps the drag with the pointer that started it', () => {
    const { result, store } = renderSheet();
    dragHandle(result, 500);
    movePointer(820, 2);
    releasePointer(820, 2);
    expect(store.getState()).toMatchObject({ aiChat: { open: true } });
    expect(result.current.style).toMatchObject({ height: 440 });
    // жест первого пальца не оборван
    movePointer(400);
    expect(result.current.style).toMatchObject({ height: 540 });
  });

  it('ignores a second pointer landing on the handle mid-drag', () => {
    const { result } = renderSheet();
    dragHandle(result, 500);
    dragHandle(result, 700, 2);
    movePointer(400);
    expect(result.current.style).toMatchObject({ height: 540 });
  });

  it('closes the chat when the handle is dragged below the threshold', () => {
    const { result, store } = renderSheet();
    dragHandle(result, 500);
    movePointer(820);
    releasePointer(820);
    expect(store.getState()).toMatchObject({ aiChat: { open: false } });
    // высота свайпа не запоминается, иначе чат откроется схлопнутым
    expect(localStorage.getItem('superset_ai_chat_sheet_ratio')).toBeNull();
    expect(result.current.style).toMatchObject({ height: 440 });
  });

  it('stops the sheet below the top menu', () => {
    const { result } = renderSheet();
    dragHandle(result, 500);
    movePointer(0);
    // 800 минус полоска меню в 53px
    expect(result.current.style).toMatchObject({ height: 747, top: 53 });
  });

  it('reserves more room for the top menu when the page is zoomed out', () => {
    mockVisualViewport({ scale: 0.4 });
    const { result } = renderSheet();
    dragHandle(result, 500);
    movePointer(0);
    // резерв 53px в масштабе 0.4 — это 132.5px видимой высоты, при масштабе 1
    // шторка доходит до 747
    expect(result.current.style).toMatchObject({ height: 668 });
  });

  it('scales the sheet controls by how far the browser zoomed the page out', () => {
    mockVisualViewport({ scale: 0.4 });
    const { result } = renderSheet();
    expect(result.current.style).toMatchObject({
      '--ai-chat-zoom-out': '2.50',
    });
  });

  it('clamps the scale factor on a near-zero zoom', () => {
    mockVisualViewport({ scale: 0.0001 });
    const { result } = renderSheet();
    expect(result.current.style).toMatchObject({
      '--ai-chat-zoom-out': '4.00',
    });
  });

  it('keeps the height a number when the visible area collapses', () => {
    mockVisualViewport({ height: 0 });
    const { result } = renderSheet();
    dragHandle(result, 500);
    // на нулевой высоте дельта того же указателя — это 0/0, и без раннего
    // выхода в стиль уезжает NaN
    movePointer(500);
    expect(result.current.style).toMatchObject({ height: 0, top: 0 });
  });

  it('follows the visible area when it shrinks', () => {
    const viewport = mockVisualViewport();
    const { result } = renderSheet();
    act(() => {
      Object.assign(viewport, { height: 400, offsetTop: 120 });
      viewport.dispatchEvent(new Event('resize'));
    });
    flushFrames();
    expect(result.current.style).toMatchObject({ height: 220, top: 300 });
  });

  it('recomputes the geometry only once per frame', () => {
    const viewport = mockVisualViewport();
    renderSheet();
    act(() => {
      Object.assign(viewport, { height: 400, offsetTop: 120 });
      viewport.dispatchEvent(new Event('resize'));
      viewport.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('resize'));
    });
    expect(frames.size).toBe(1);
  });

  it('ignores the visible area while the chat is closed and catches up when it opens', () => {
    const viewport = mockVisualViewport();
    const { result, store } = renderSheet(false);
    act(() => {
      Object.assign(viewport, { height: 400, offsetTop: 120 });
      viewport.dispatchEvent(new Event('resize'));
    });
    flushFrames();
    expect(result.current.style).toMatchObject({ height: 440, top: 360 });

    act(() => {
      store.dispatch(toggleAiChat(true));
    });
    expect(result.current.style).toMatchObject({ height: 220, top: 300 });
  });

  it('gives no sheet geometry on a wide screen', () => {
    mockScreen(false);
    const { result } = renderSheet();
    expect(result.current.style).toBeUndefined();
    expect(sheetHeightVar()).toBe('');
  });

  // высоту читает scroll-margin-bottom подсвечиваемого графика — переменная
  // должна жить ровно столько, сколько шторка на экране
  it('publishes the sheet height while the sheet is on screen', () => {
    const { unmount } = renderSheet();
    expect(sheetHeightVar()).toBe('440px');
    unmount();
    expect(sheetHeightVar()).toBe('');
  });

  it('publishes no sheet height while the chat is closed', () => {
    renderSheet(false);
    expect(sheetHeightVar()).toBe('');
  });
});
