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
import React, { useCallback, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import { setAiChatWidth } from 'src/dashboard/actions/aiChat';

const MIN_WIDTH = 320;
const MAX_WIDTH = 720;
const WIDTH_STORAGE_KEY = 'superset_ai_chat_width';

// Ширина/ресайз/персист панели в одном месте. Возвращает обработчик pointerdown
// для ручки ресайза — pointer-события покрывают и мышь, и палец, и стилус одним
// кодом. Ширину держит grid-колонка (Redux aiChat.width), поэтому панель реально
// меняет размер. Тянем влево — шире, вправо — уже.
export function useChatPanelResize(): (e: React.PointerEvent) => void {
  const dispatch = useDispatch();
  const width = useSelector<RootState, number>(state => state.aiChat.width);

  // восстановить ширину из localStorage один раз
  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(WIDTH_STORAGE_KEY));
      if (stored && stored >= MIN_WIDTH && stored <= MAX_WIDTH) {
        dispatch(setAiChatWidth(stored));
      }
    } catch (e) {
      // во встроенном дашборде сторонним хранилищем распоряжается родительский
      // сайт: чтение бросает — остаётся ширина по умолчанию
    }
  }, [dispatch]);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startWidth: number;
  } | null>(null);
  const latestWidthRef = useRef(width);
  latestWidthRef.current = width;
  const moveFrameRef = useRef<number | null>(null);

  const cancelMoveFrame = useCallback(() => {
    if (moveFrameRef.current === null) return;
    cancelAnimationFrame(moveFrameRef.current);
    moveFrameRef.current = null;
  }, []);

  const handleResizeMove = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      // слушатели висят на window, поэтому сюда доезжают и события второго
      // указателя: тянет только тот, которым жест начали
      if (!drag || e.pointerId !== drag.pointerId) return;
      const next = Math.min(
        Math.max(drag.startWidth + (drag.startX - e.clientX), MIN_WIDTH),
        MAX_WIDTH,
      );
      latestWidthRef.current = next;
      // pointermove приходит чаще кадра, а каждая ширина в сторе пересчитывает
      // mapStateToProps всех графиков дашборда
      if (moveFrameRef.current !== null) return;
      moveFrameRef.current = requestAnimationFrame(() => {
        moveFrameRef.current = null;
        dispatch(setAiChatWidth(latestWidthRef.current));
      });
    },
    [dispatch],
  );

  const handleResizeEnd = useCallback(
    (e: PointerEvent) => {
      const drag = dragRef.current;
      // чужой указатель не должен обрывать жест
      if (!drag || e.pointerId !== drag.pointerId) return;
      dragRef.current = null;
      // отпустить успели раньше запланированного кадра — применяем последнюю
      // ширину сами, иначе в localStorage уедет ширина, которой панель не приняла
      if (moveFrameRef.current !== null) {
        cancelMoveFrame();
        dispatch(setAiChatWidth(latestWidthRef.current));
      }
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', handleResizeMove);
      window.removeEventListener('pointerup', handleResizeEnd);
      window.removeEventListener('pointercancel', handleResizeEnd);
      try {
        localStorage.setItem(WIDTH_STORAGE_KEY, String(latestWidthRef.current));
      } catch (err) {
        // localStorage может быть недоступен — не критично
      }
    },
    [cancelMoveFrame, dispatch, handleResizeMove],
  );

  const handleResizeStart = useCallback(
    (e: React.PointerEvent) => {
      // второй указатель на ручке не перехватывает уже начатый жест
      if (dragRef.current) return;
      e.preventDefault();
      // захват указателя: движение и отпускание доезжают до нас, даже когда
      // палец/курсор ушёл с узкой ручки (в jsdom метода нет — оттого `?.`)
      e.currentTarget.setPointerCapture?.(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startWidth: width,
      };
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      window.addEventListener('pointermove', handleResizeMove);
      window.addEventListener('pointerup', handleResizeEnd);
      window.addEventListener('pointercancel', handleResizeEnd);
    },
    [width, handleResizeMove, handleResizeEnd],
  );

  // снять слушатели, запланированный кадр и следы жеста на body, если панель
  // размонтировали посреди ресайза: pointerup до неё уже не доедет
  useEffect(
    () => () => {
      cancelMoveFrame();
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', handleResizeMove);
      window.removeEventListener('pointerup', handleResizeEnd);
      window.removeEventListener('pointercancel', handleResizeEnd);
    },
    [cancelMoveFrame, handleResizeMove, handleResizeEnd],
  );

  return handleResizeStart;
}
