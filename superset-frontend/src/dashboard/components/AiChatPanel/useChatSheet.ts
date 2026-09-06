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
import { RootState } from 'src/dashboard/types';
import { toggleAiChat } from 'src/dashboard/actions/aiChat';
import { MAIN_HEADER_HEIGHT } from 'src/dashboard/constants';
import isNarrowScreen from 'src/dashboard/util/isNarrowScreen';

const DEFAULT_RATIO = 0.55;
const MIN_RATIO = 0.25;
// ниже этой доли отпускание ручки закрывает шторку
const CLOSE_RATIO = 0.18;
// тянуть даём чуть ниже порога закрытия, иначе до него не добраться
const DRAG_MIN_RATIO = 0.1;
// защита от абсурдного множителя, если браузер отдаст масштаб около нуля
const MAX_ZOOM_OUT = 4;
const RATIO_STORAGE_KEY = 'superset_ai_chat_sheet_ratio';
const SHEET_HEIGHT_VAR = '--ai-chat-sheet-height';
const ZOOM_OUT_VAR = '--ai-chat-zoom-out';

type VisualBox = {
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
  scale: number;
};

export type ChatSheet = {
  /** геометрия шторки для PanelWrap; на широком экране её нет */
  style?: React.CSSProperties;
  onHandlePointerDown: (e: React.PointerEvent) => void;
};

// Видимая область экрана. visualViewport знает про зум и открытую клавиатуру,
// а vw/vh считаются от layout viewport: без viewport-меты телефон верстает
// страницу в 980px и показывает её в масштабе ~0.4, поэтому «100vw» — это не
// ширина экрана, и шторка, натянутая на vw/vh, вылезает за видимую область.
function readVisualBox(): VisualBox {
  const vv = window.visualViewport;
  if (!vv) {
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      offsetLeft: 0,
      offsetTop: 0,
      scale: 1,
    };
  }
  return {
    width: vv.width,
    height: vv.height,
    offsetLeft: vv.offsetLeft,
    offsetTop: vv.offsetTop,
    scale: vv.scale || 1,
  };
}

function readStoredRatio(): number {
  try {
    const stored = Number(localStorage.getItem(RATIO_STORAGE_KEY));
    return stored >= MIN_RATIO && stored <= 1 ? stored : DEFAULT_RATIO;
  } catch (e) {
    // недоступный localStorage — берём высоту по умолчанию
    return DEFAULT_RATIO;
  }
}

// во всю видимую высоту минус полоска верхнего меню — чтобы шторка не
// перекрывала выход с дашборда
function maxRatioFor(visualHeight: number): number {
  return Math.max(MIN_RATIO, 1 - MAIN_HEADER_HEIGHT / visualHeight);
}

/**
 * Шторка снизу на узких экранах: высота как доля видимой высоты экрана,
 * ручка тянется пальцем, свайп ниже порога закрывает, доля запоминается.
 *
 * Хук вызывается всегда, и на широком экране тоже: там панель — колонка грида,
 * поэтому геометрии он не даёт, а обработчик ручки выходит сразу.
 */
export function useChatSheet(): ChatSheet {
  const dispatch = useDispatch();
  const open = useSelector<RootState, boolean>(state => state.aiChat.open);
  const [narrow, setNarrow] = useState(isNarrowScreen);
  const [box, setBox] = useState(readVisualBox);
  const [ratio, setRatio] = useState(readStoredRatio);

  // видимая область меняется от зума, поворота экрана и открытия клавиатуры;
  // scroll — это панорамирование увеличенной страницы (меняются offset'ы)
  useEffect(() => {
    const sync = () => {
      setNarrow(isNarrowScreen());
      setBox(prev => {
        const next = readVisualBox();
        return prev.width === next.width &&
          prev.height === next.height &&
          prev.offsetLeft === next.offsetLeft &&
          prev.offsetTop === next.offsetTop &&
          prev.scale === next.scale
          ? prev
          : next;
      });
    };
    const vv = window.visualViewport;
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    return () => {
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  const sheetRatio = Math.min(ratio, maxRatioFor(box.height));
  const sheetHeight = Math.round(box.height * sheetRatio);

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startRatio: number;
  } | null>(null);
  const latestRatioRef = useRef(sheetRatio);
  latestRatioRef.current = sheetRatio;
  const visualHeightRef = useRef(box.height);
  visualHeightRef.current = box.height;

  // подсветку графика из ответа скроллит штатный AnchorLink; переменную читает
  // scroll-margin-bottom, иначе график уезжает под шторку
  useEffect(() => {
    const root = document.documentElement;
    if (!narrow || !open) {
      root.style.removeProperty(SHEET_HEIGHT_VAR);
      return undefined;
    }
    root.style.setProperty(SHEET_HEIGHT_VAR, `${sheetHeight}px`);
    return () => {
      root.style.removeProperty(SHEET_HEIGHT_VAR);
    };
  }, [narrow, open, sheetHeight]);

  const handleDragMove = useCallback((e: PointerEvent) => {
    const drag = dragRef.current;
    // слушатели висят на window, поэтому сюда доезжают и события второго
    // пальца (страница в масштабе 0.4 — пинч-зум тут норма): тянет только тот
    // указатель, которым жест начали
    if (!drag || e.pointerId !== drag.pointerId) return;
    const visualHeight = visualHeightRef.current;
    // тянем вверх — шторка выше
    const next = Math.min(
      Math.max(
        drag.startRatio + (drag.startY - e.clientY) / visualHeight,
        DRAG_MIN_RATIO,
      ),
      maxRatioFor(visualHeight),
    );
    latestRatioRef.current = next;
    setRatio(next);
  }, []);

  const handleDragEnd = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      // чужой палец не должен обрывать жест и тем более закрывать чат
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
      window.removeEventListener('pointermove', handleDragMove);
      window.removeEventListener('pointerup', handleDragEnd);
      window.removeEventListener('pointercancel', handleDragEnd);
      if (latestRatioRef.current < CLOSE_RATIO) {
        // свайп вниз закрывает; высоту не запоминаем и возвращаем сохранённую —
        // панель не размонтируется, иначе она откроется схлопнутой
        const restored = readStoredRatio();
        latestRatioRef.current = restored;
        setRatio(restored);
        dispatch(toggleAiChat(false));
        return;
      }
      const settled = Math.max(latestRatioRef.current, MIN_RATIO);
      latestRatioRef.current = settled;
      setRatio(settled);
      try {
        localStorage.setItem(RATIO_STORAGE_KEY, String(settled));
      } catch (e) {
        // localStorage может быть недоступен — не критично
      }
    },
    [dispatch, handleDragMove],
  );

  const handleDragStart = useCallback(
    (e: React.PointerEvent) => {
      // на широком экране высоту держит грид — тянут только ширину;
      // второй палец на ручке не перехватывает уже начатый жест
      if (!isNarrowScreen() || dragRef.current) return;
      e.preventDefault();
      // захват указателя: движение и отпускание доезжают до нас, даже когда
      // палец ушёл с узкой ручки (в jsdom метода нет — оттого `?.`)
      e.currentTarget.setPointerCapture?.(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startY: e.clientY,
        startRatio: latestRatioRef.current,
      };
      window.addEventListener('pointermove', handleDragMove);
      window.addEventListener('pointerup', handleDragEnd);
      window.addEventListener('pointercancel', handleDragEnd);
    },
    [handleDragMove, handleDragEnd],
  );

  // снять слушатели, если панель размонтировали посреди перетаскивания
  useEffect(
    () => () => {
      window.removeEventListener('pointermove', handleDragMove);
      window.removeEventListener('pointerup', handleDragEnd);
      window.removeEventListener('pointercancel', handleDragEnd);
    },
    [handleDragMove, handleDragEnd],
  );

  return {
    style: narrow
      ? ({
          top: box.offsetTop + box.height - sheetHeight,
          left: box.offsetLeft,
          width: box.width,
          height: sheetHeight,
          // во сколько раз браузер ужал страницу: тап-цели и поле ввода
          // добирают до физических 44px и 16px в масштабе устройства
          [ZOOM_OUT_VAR]: Math.min(
            Math.max(1 / box.scale, 1),
            MAX_ZOOM_OUT,
          ).toFixed(2),
        } as React.CSSProperties)
      : undefined,
    onHandlePointerDown: handleDragStart,
  };
}
