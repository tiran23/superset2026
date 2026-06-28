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

// Ширина/ресайз/персист панели в одном месте. Возвращает обработчик mousedown для
// ручки ресайза. Ширину держит grid-колонка (Redux aiChat.width), поэтому панель
// реально меняет размер. Тянем влево — шире, вправо — уже.
export function useChatPanelResize(): (e: React.MouseEvent) => void {
  const dispatch = useDispatch();
  const width = useSelector<RootState, number>(state => state.aiChat.width);

  // восстановить ширину из localStorage один раз
  useEffect(() => {
    const stored = Number(localStorage.getItem(WIDTH_STORAGE_KEY));
    if (stored && stored >= MIN_WIDTH && stored <= MAX_WIDTH) {
      dispatch(setAiChatWidth(stored));
    }
  }, [dispatch]);

  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const latestWidthRef = useRef(width);
  latestWidthRef.current = width;

  const handleResizeMove = useCallback(
    (e: MouseEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const next = Math.min(
        Math.max(drag.startWidth + (drag.startX - e.clientX), MIN_WIDTH),
        MAX_WIDTH,
      );
      latestWidthRef.current = next;
      dispatch(setAiChatWidth(next));
    },
    [dispatch],
  );

  const handleResizeEnd = useCallback(() => {
    dragRef.current = null;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    window.removeEventListener('mousemove', handleResizeMove);
    window.removeEventListener('mouseup', handleResizeEnd);
    try {
      localStorage.setItem(WIDTH_STORAGE_KEY, String(latestWidthRef.current));
    } catch (e) {
      // localStorage может быть недоступен — не критично
    }
  }, [handleResizeMove]);

  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      dragRef.current = { startX: e.clientX, startWidth: width };
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      window.addEventListener('mousemove', handleResizeMove);
      window.addEventListener('mouseup', handleResizeEnd);
    },
    [width, handleResizeMove, handleResizeEnd],
  );

  // снять слушатели, если панель размонтировали посреди ресайза
  useEffect(
    () => () => {
      window.removeEventListener('mousemove', handleResizeMove);
      window.removeEventListener('mouseup', handleResizeEnd);
    },
    [handleResizeMove, handleResizeEnd],
  );

  return handleResizeStart;
}
