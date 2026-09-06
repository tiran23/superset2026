import { SupersetClient, makeApi, t } from '@superset-ui/core';
import { addDangerToast } from 'src/components/MessageToasts/actions';
import { dashboardInfoChanged } from 'src/dashboard/actions/dashboardInfo';

export const SET_AI_INSIGHTS_LOADING = 'SET_AI_INSIGHTS_LOADING';
export const SET_AI_EXPLANATIONS = 'SET_AI_EXPLANATIONS';
export const CLEAR_AI_EXPLANATIONS = 'CLEAR_AI_EXPLANATIONS';
// прогресс потоковой генерации: сколько графиков всего и что уже готово
export const SET_AI_EXPLANATIONS_TOTAL = 'SET_AI_EXPLANATIONS_TOTAL';
export const ADD_AI_EXPLANATION = 'ADD_AI_EXPLANATION';

export function setAiInsightsLoading(loading) {
  return { type: SET_AI_INSIGHTS_LOADING, loading };
}

export function setAiExplanationsTotal(total) {
  return { type: SET_AI_EXPLANATIONS_TOTAL, total };
}

export function addAiExplanation(chartId, text) {
  return { type: ADD_AI_EXPLANATION, chartId, text };
}

export function setAiExplanations(byChartId) {
  return { type: SET_AI_EXPLANATIONS, byChartId };
}

export function clearAiExplanations() {
  return { type: CLEAR_AI_EXPLANATIONS };
}

// общий отказ: гасим прогресс и сообщаем пользователю
function failExplanations(dispatch) {
  dispatch(setAiInsightsLoading(false));
  dispatch(addDangerToast(t('Failed to get AI explanation')));
}

// REST-путь: одним ответом, без прогресса. Фолбэк, когда WS недоступен.
function fetchExplanationsRest(dispatch, dashboardId) {
  return SupersetClient.post({
    endpoint: '/api/v1/ai_insights/explain',
    jsonPayload: { dashboard_id: dashboardId },
  })
    .then(({ json }) => {
      dispatch(setAiExplanations(json?.result?.explanations || {}));
    })
    .catch(() => {
      failExplanations(dispatch);
    });
}

// открывает WebSocket к сервису и наполняет объяснения по мере готовности;
// resolve — на final или отказе сервера, reject — если соединение упало раньше
// (только это и имеет смысл повторять по REST)
function streamExplanationsOverWs(dispatch, { ticket, ws_url: wsUrl }) {
  return new Promise((resolve, reject) => {
    let socket;
    let finished = false;
    try {
      socket = new WebSocket(
        `${wsUrl.replace('/ws/chat', '/ws/explain')}?ticket=${encodeURIComponent(
          ticket,
        )}`,
      );
    } catch (err) {
      reject(err);
      return;
    }
    socket.onmessage = event => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch (err) {
        return;
      }
      switch (data.type) {
        case 'total':
          dispatch(setAiExplanationsTotal(data.count));
          break;
        case 'explanation':
          dispatch(addAiExplanation(data.chart_id, data.text));
          break;
        case 'final':
          finished = true;
          dispatch(setAiExplanations(data.explanations || {}));
          socket.close();
          resolve();
          break;
        case 'error':
          // сервер отработал пайплайн и вернул отказ; повтор по REST — это
          // второй прогон LLM и второе ожидание ради того же ответа
          finished = true;
          failExplanations(dispatch);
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
 * Запрашивает объяснения по каждому графику у бэкенда (MCP + LLM) и сохраняет их
 * по id графика. Общий хелпер для ручного toggle и автозагрузки на открытии.
 * Основной путь — WebSocket с прогрессом; при его недоступности — REST.
 */
function fetchExplanations() {
  return (dispatch, getState) => {
    const { dashboardInfo } = getState();
    dispatch(setAiInsightsLoading(true));
    const restFallback = () => fetchExplanationsRest(dispatch, dashboardInfo.id);

    return SupersetClient.post({
      endpoint: '/api/v1/ai_insights/chat/ticket',
      jsonPayload: { dashboard_id: dashboardInfo.id },
    })
      .then(({ json }) => {
        const result = json?.result || {};
        if (!result.ticket || !result.ws_url || typeof WebSocket === 'undefined') {
          return restFallback();
        }
        return streamExplanationsOverWs(dispatch, result).catch(restFallback);
      })
      .catch(restFallback);
  };
}

/**
 * Сохраняет состояние кнопки AI в json_metadata дашборда, чтобы оно пережило
 * перезагрузку. «Лучшее усилие»: у не-владельца PUT вернёт 403 — тогда состояние
 * остаётся только в текущей сессии, а UI продолжает работать.
 */
function persistAiInsightsEnabled(enabled) {
  return async (dispatch, getState) => {
    const { id, metadata } = getState().dashboardInfo;
    if (!id) return;
    // нечего сохранять, если состояние в метаданных уже такое
    if (!!metadata?.ai_insights_enabled === enabled) return;

    const updateDashboard = makeApi({
      method: 'PUT',
      endpoint: `/api/v1/dashboard/${id}`,
    });
    try {
      const response = await updateDashboard({
        json_metadata: JSON.stringify({
          ...metadata,
          ai_insights_enabled: enabled,
        }),
      });
      if (response?.result?.json_metadata) {
        dispatch(
          dashboardInfoChanged({
            metadata: JSON.parse(response.result.json_metadata),
          }),
        );
      }
    } catch (e) {
      // нет прав на сохранение (не владелец) — не критично, работаем в сессии
    }
  };
}

/**
 * Переключает ИИ-объяснения на графиках дашборда и сохраняет состояние кнопки
 * в метаданных дашборда (переживает перезагрузку). Если уже видны — скрывает.
 */
export function toggleAiInsights() {
  return (dispatch, getState) => {
    const { aiInsights } = getState();
    if (aiInsights.loading) {
      // запрос уже выполняется — не плодим дублирующие вызовы
      return Promise.resolve();
    }
    if (aiInsights.visible) {
      dispatch(clearAiExplanations());
      dispatch(persistAiInsightsEnabled(false));
      return Promise.resolve();
    }
    dispatch(persistAiInsightsEnabled(true));
    return dispatch(fetchExplanations());
  };
}

/**
 * Автозагрузка при открытии дашборда: если в метаданных AI включён — сразу
 * показываем объяснения, чтобы состояние не терялось после перезагрузки.
 */
export function initAiInsightsFromMetadata() {
  return (dispatch, getState) => {
    const { aiInsights, dashboardInfo } = getState();
    const enabled = !!dashboardInfo?.metadata?.ai_insights_enabled;
    if (enabled && !aiInsights.visible && !aiInsights.loading) {
      return dispatch(fetchExplanations());
    }
    return Promise.resolve();
  };
}
