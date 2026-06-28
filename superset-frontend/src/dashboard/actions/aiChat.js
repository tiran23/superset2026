import { SupersetClient, t } from '@superset-ui/core';
import { addDangerToast } from 'src/components/MessageToasts/actions';

export const TOGGLE_AI_CHAT = 'TOGGLE_AI_CHAT';
export const SET_AI_CHAT_WIDTH = 'SET_AI_CHAT_WIDTH';
export const ADD_AI_CHAT_MESSAGE = 'ADD_AI_CHAT_MESSAGE';
export const SET_AI_CHAT_LOADING = 'SET_AI_CHAT_LOADING';
export const CLEAR_AI_CHAT = 'CLEAR_AI_CHAT';
// стриминг «процесса мышления» по WebSocket
export const START_AI_CHAT_STREAM = 'START_AI_CHAT_STREAM';
export const ADD_AI_CHAT_STAGE = 'ADD_AI_CHAT_STAGE';
export const ADD_AI_CHAT_TOOL = 'ADD_AI_CHAT_TOOL';
export const APPEND_AI_CHAT_TOKEN = 'APPEND_AI_CHAT_TOKEN';
export const FINISH_AI_CHAT_STREAM = 'FINISH_AI_CHAT_STREAM';
export const ABORT_AI_CHAT_STREAM = 'ABORT_AI_CHAT_STREAM';
// восстановление сохранённого диалога (per-dashboard) после перезагрузки
export const RESTORE_AI_CHAT = 'RESTORE_AI_CHAT';

// сколько последних ходов диалога отправляем как контекст
const HISTORY_DEPTH = 6;

export function restoreAiChat(payload) {
  return { type: RESTORE_AI_CHAT, payload };
}

// готовые AI-объяснения графиков дашборда → доп. контекст для чата
function buildInsights(getState) {
  const ai = getState().aiInsights;
  if (!ai || !ai.visible || !ai.byChartId) {
    return [];
  }
  return Object.entries(ai.byChartId)
    .filter(([, text]) => text)
    .map(([chartId, text]) => ({ chart_id: chartId, text }));
}

export function toggleAiChat(open) {
  return { type: TOGGLE_AI_CHAT, open };
}

export function setAiChatWidth(width) {
  return { type: SET_AI_CHAT_WIDTH, width };
}

export function addAiChatMessage(message) {
  return { type: ADD_AI_CHAT_MESSAGE, message };
}

export function setAiChatLoading(loading) {
  return { type: SET_AI_CHAT_LOADING, loading };
}

export function clearAiChat() {
  return { type: CLEAR_AI_CHAT };
}

export function startAiChatStream() {
  return { type: START_AI_CHAT_STREAM };
}

export function addAiChatStage(stage) {
  return { type: ADD_AI_CHAT_STAGE, stage };
}

export function addAiChatTool(name) {
  return { type: ADD_AI_CHAT_TOOL, name };
}

export function appendAiChatToken(text) {
  return { type: APPEND_AI_CHAT_TOKEN, text };
}

export function finishAiChatStream(payload) {
  return { type: FINISH_AI_CHAT_STREAM, payload };
}

export function abortAiChatStream() {
  return { type: ABORT_AI_CHAT_STREAM };
}

// история = предыдущие завершённые ходы (без текущего вопроса и стрим-заглушки)
function buildHistory(aiChat) {
  return aiChat.messages
    .filter(m => !m.streaming)
    .slice(-HISTORY_DEPTH)
    .map(({ role, content }) => ({ role, content }));
}

// общий REST-запрос ответа (используется и напрямую, и как фолбэк стриминга)
function postChat(dispatch, { message, dashboardId, history, insights }) {
  return SupersetClient.post({
    endpoint: '/api/v1/ai_insights/chat',
    jsonPayload: { message, dashboard_id: dashboardId, history, insights },
  })
    .then(({ json }) => {
      const result = json?.result || {};
      dispatch(
        addAiChatMessage({
          role: 'assistant',
          content: result.reply || t('No answer received'),
          references: result.references || [],
          suggestions: result.suggestions || [],
          ts: Date.now(),
        }),
      );
      dispatch(setAiChatLoading(false));
    })
    .catch(() => {
      dispatch(setAiChatLoading(false));
      dispatch(addDangerToast(t('Failed to get AI answer')));
    });
}

/**
 * REST-вариант (без стриминга). Также служит фолбэком, если WebSocket недоступен.
 */
export function sendChatMessage(text) {
  return (dispatch, getState) => {
    const trimmed = (text || '').trim();
    if (!trimmed) {
      return Promise.resolve();
    }
    const { aiChat, dashboardInfo } = getState();
    if (aiChat.loading) {
      return Promise.resolve();
    }
    const history = buildHistory(aiChat);
    const insights = buildInsights(getState);
    dispatch(addAiChatMessage({ role: 'user', content: trimmed, ts: Date.now() }));
    dispatch(setAiChatLoading(true));
    return postChat(dispatch, {
      message: trimmed,
      dashboardId: dashboardInfo.id,
      history,
      insights,
    });
  };
}

// открывает WebSocket к сервису ai-insights и транслирует события в стор;
// resolve — когда пришёл final/error, reject — если соединение упало раньше.
function streamOverWs(
  dispatch,
  { ticket, ws_url: wsUrl },
  { message, history, insights },
) {
  return new Promise((resolve, reject) => {
    let socket;
    let finished = false;
    try {
      socket = new WebSocket(`${wsUrl}?ticket=${encodeURIComponent(ticket)}`);
    } catch (err) {
      reject(err);
      return;
    }
    dispatch(startAiChatStream());

    socket.onopen = () =>
      socket.send(JSON.stringify({ message, history, insights }));
    socket.onmessage = event => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch (err) {
        return;
      }
      switch (data.type) {
        case 'stage':
          dispatch(addAiChatStage(data));
          break;
        case 'tool':
          dispatch(addAiChatTool(data.name));
          break;
        case 'token':
          dispatch(appendAiChatToken(data.text));
          break;
        case 'final':
          finished = true;
          dispatch(finishAiChatStream(data));
          socket.close();
          resolve();
          break;
        case 'error':
          finished = true;
          dispatch(finishAiChatStream({ reply: '' }));
          dispatch(setAiChatLoading(false));
          dispatch(addDangerToast(t('Failed to get AI answer')));
          socket.close();
          resolve();
          break;
        default:
          break;
      }
    };
    socket.onerror = () => {
      if (!finished) {
        socket.close();
        reject(new Error('ws error'));
      }
    };
    socket.onclose = () => {
      if (!finished) {
        reject(new Error('ws closed'));
      }
    };
  });
}

/**
 * Основной отправитель: получает тикет у Superset, открывает WebSocket к сервису и
 * стримит «процесс мышления» (стадии/инструменты/токены). При недоступности WS —
 * прозрачный фолбэк на REST.
 */
export function sendChatMessageStream(text) {
  return (dispatch, getState) => {
    const trimmed = (text || '').trim();
    if (!trimmed) {
      return Promise.resolve();
    }
    const { aiChat, dashboardInfo } = getState();
    if (aiChat.loading) {
      return Promise.resolve();
    }
    const history = buildHistory(aiChat);
    const insights = buildInsights(getState);
    dispatch(addAiChatMessage({ role: 'user', content: trimmed, ts: Date.now() }));
    dispatch(setAiChatLoading(true));

    const restFallback = () => {
      dispatch(abortAiChatStream());
      return postChat(dispatch, {
        message: trimmed,
        dashboardId: dashboardInfo.id,
        history,
        insights,
      });
    };

    return SupersetClient.post({
      endpoint: '/api/v1/ai_insights/chat/ticket',
      jsonPayload: { dashboard_id: dashboardInfo.id },
    })
      .then(({ json }) => {
        const result = json?.result || {};
        if (!result.ticket || !result.ws_url || typeof WebSocket === 'undefined') {
          return restFallback();
        }
        return streamOverWs(dispatch, result, {
          message: trimmed,
          history,
          insights,
        }).catch(restFallback);
      })
      .catch(restFallback);
  };
}
