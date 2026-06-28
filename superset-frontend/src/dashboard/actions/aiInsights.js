import { SupersetClient, makeApi, t } from '@superset-ui/core';
import { addDangerToast } from 'src/components/MessageToasts/actions';
import { dashboardInfoChanged } from 'src/dashboard/actions/dashboardInfo';

export const SET_AI_INSIGHTS_LOADING = 'SET_AI_INSIGHTS_LOADING';
export const SET_AI_EXPLANATIONS = 'SET_AI_EXPLANATIONS';
export const CLEAR_AI_EXPLANATIONS = 'CLEAR_AI_EXPLANATIONS';

export function setAiInsightsLoading(loading) {
  return { type: SET_AI_INSIGHTS_LOADING, loading };
}

export function setAiExplanations(byChartId) {
  return { type: SET_AI_EXPLANATIONS, byChartId };
}

export function clearAiExplanations() {
  return { type: CLEAR_AI_EXPLANATIONS };
}

/**
 * Запрашивает объяснения по каждому графику у бэкенда (MCP + LLM) и сохраняет их
 * по id графика. Общий хелпер для ручного toggle и автозагрузки на открытии.
 */
function fetchExplanations() {
  return (dispatch, getState) => {
    const { dashboardInfo } = getState();
    dispatch(setAiInsightsLoading(true));
    return SupersetClient.post({
      endpoint: '/api/v1/ai_insights/explain',
      jsonPayload: { dashboard_id: dashboardInfo.id },
    })
      .then(({ json }) => {
        dispatch(setAiExplanations(json?.result?.explanations || {}));
      })
      .catch(() => {
        dispatch(setAiInsightsLoading(false));
        dispatch(addDangerToast(t('Failed to get AI explanation')));
      });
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
