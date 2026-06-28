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
import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState, AiChatMessage } from 'src/dashboard/types';
import { restoreAiChat } from 'src/dashboard/actions/aiChat';

const KEY_PREFIX = 'superset_ai_chat_dialog_';

// Невидимый компонент: хранит диалог чата per-dashboard в localStorage, чтобы он
// не пропадал после перезагрузки. Вынесен отдельно (а не в AiChatPanel), потому
// что панель размонтируется при закрытии, а персист должен жить всегда.
export default function AiChatPersistence() {
  const dispatch = useDispatch();
  const dashboardId = useSelector<RootState, number | undefined>(
    state => state.dashboardInfo?.id,
  );
  const messages = useSelector<RootState, AiChatMessage[]>(
    state => state.aiChat?.messages,
  );
  const open = useSelector<RootState, boolean>(state => !!state.aiChat?.open);
  const restored = useRef(false);

  // восстановить один раз, когда известен id дашборда
  useEffect(() => {
    if (restored.current || !dashboardId) {
      return;
    }
    restored.current = true;
    try {
      const raw = localStorage.getItem(`${KEY_PREFIX}${dashboardId}`);
      if (!raw) {
        return;
      }
      const saved = JSON.parse(raw);
      // снимаем «стриминговые» флаги и выкидываем недозаполненные заглушки
      const clean = (saved.messages || [])
        .filter((m: AiChatMessage) => m && (m.content || (m.references || []).length))
        .map((m: AiChatMessage) => ({ ...m, streaming: false, thinking: [] }));
      dispatch(restoreAiChat({ open: !!saved.open, messages: clean }));
    } catch (e) {
      // повреждённый/недоступный localStorage — игнорируем
    }
  }, [dashboardId, dispatch]);

  // сохранять изменения диалога (с дебаунсом, чтобы не писать на каждый токен)
  useEffect(() => {
    if (!restored.current || !dashboardId) {
      return undefined;
    }
    const handle = setTimeout(() => {
      try {
        const toSave = (messages || [])
          .filter(m => !m.streaming)
          .map(({ role, content, references, suggestions, ts }) => ({
            role,
            content,
            references,
            suggestions,
            ts,
          }));
        localStorage.setItem(
          `${KEY_PREFIX}${dashboardId}`,
          JSON.stringify({ open, messages: toSave }),
        );
      } catch (e) {
        // localStorage может быть недоступен/переполнен — не критично
      }
    }, 400);
    return () => clearTimeout(handle);
  }, [dashboardId, messages, open]);

  return null;
}
