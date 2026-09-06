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
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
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

// во сколько раз браузер ужал страницу: в этом же масштабе нарисованы её
// элементы, поэтому на него домножаются и тап-цели, и резерв под меню
function zoomOutFor(scale: number): number {
  return Math.min(Math.max(1 / scale, 1), MAX_ZOOM_OUT);
}

// во всю видимую высоту минус полоска верхнего меню — чтобы шторка не
// перекрывала выход с дашборда; на ужатой странице полоска занимает во столько
// же раз больше видимой высоты
function maxRatioFor(visualHeight: number, scale: number): number {
  return Math.max(
    MIN_RATIO,
    1 - (MAIN_HEADER_HEIGHT * zoomOutFor(scale)) / visualHeight,
  );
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
  // scroll — это панорамирование увеличенной страницы (меняются offset'ы).
  // Пока чат закрыт, следить не за чем: геометрию берём заново при открытии
  // layout-эффект: геометрия считается до отрисовки, иначе при повторном
  // открытии после поворота/зума первый кадр рисуется по устаревшим размерам
  useLayoutEffect(() => {
    if (!open) return undefined;
    let frame: number | null = null;
    const sync = () => {
      frame = null;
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
    // события зума и панорамирования сыплются чаще кадра, а перерисовка шторки
    // чаще кадра всё равно не видна
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(sync);
    };
    sync();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [open]);

  const sheetRatio = Math.min(ratio, maxRatioFor(box.height, box.scale));
  const sheetHeight = Math.round(box.height * sheetRatio);

  const dragRef = useRef<{
    pointerId: number;
    startY: number;
    startRatio: number;
  } | null>(null);
  const latestRatioRef = useRef(sheetRatio);
  latestRatioRef.current = sheetRatio;
  const visualBoxRef = useRef(box);
  visualBoxRef.current = box;
  const moveFrameRef = useRef<number | null>(null);

  const cancelMoveFrame = useCallback(() => {
    if (moveFrameRef.current === null) return;
    cancelAnimationFrame(moveFrameRef.current);
    moveFrameRef.current = null;
  }, []);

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
    const { height: visualHeight, scale } = visualBoxRef.current;
    // свёрнутая вкладка и клавиатура умеют отдать нулевую высоту, а деление на
    // неё даёт NaN вместо доли
    if (!visualHeight) return;
    // тянем вверх — шторка выше
    const next = Math.min(
      Math.max(
        drag.startRatio + (drag.startY - e.clientY) / visualHeight,
        DRAG_MIN_RATIO,
      ),
      maxRatioFor(visualHeight, scale),
    );
    latestRatioRef.current = next;
    // pointermove приходит чаще кадра — перерисовываемся не чаще
    if (moveFrameRef.current !== null) return;
    moveFrameRef.current = requestAnimationFrame(() => {
      moveFrameRef.current = null;
      setRatio(latestRatioRef.current);
    });
  }, []);

  const handleDragEnd = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      // чужой палец не должен обрывать жест и тем более закрывать чат
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
      cancelMoveFrame();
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
    [cancelMoveFrame, dispatch, handleDragMove],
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

  // снять слушатели и запланированный кадр, если панель размонтировали посреди
  // перетаскивания
  useEffect(
    () => () => {
      cancelMoveFrame();
      window.removeEventListener('pointermove', handleDragMove);
      window.removeEventListener('pointerup', handleDragEnd);
      window.removeEventListener('pointercancel', handleDragEnd);
    },
    [cancelMoveFrame, handleDragMove, handleDragEnd],
  );

  return {
    style: narrow
      ? ({
          top: box.offsetTop + box.height - sheetHeight,
          left: box.offsetLeft,
          width: box.width,
          height: sheetHeight,
          // тап-цели и поле ввода добирают до физических 44px и 16px
          // в масштабе устройства
          [ZOOM_OUT_VAR]: zoomOutFor(box.scale).toFixed(2),
        } as React.CSSProperties)
      : undefined,
    onHandlePointerDown: handleDragStart,
  };
}
