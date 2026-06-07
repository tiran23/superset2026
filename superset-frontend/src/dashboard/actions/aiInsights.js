import { SupersetClient, t } from '@superset-ui/core';
import { addDangerToast } from 'src/components/MessageToasts/actions';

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
 * Переключает ИИ-объяснения на графиках дашборда. Если уже видны — скрывает;
 * иначе запрашивает объяснения по каждому графику у бэкенда
 * (который обращается к MCP-серверу + LLM) и сохраняет их по id графика.
 */
export function toggleAiInsights() {
  return (dispatch, getState) => {
    const { aiInsights, dashboardInfo } = getState();
    if (aiInsights.loading) {
      // запрос уже выполняется — не плодим дублирующие вызовы
      return Promise.resolve();
    }
    if (aiInsights.visible) {
      dispatch(clearAiExplanations());
      return Promise.resolve();
    }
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
