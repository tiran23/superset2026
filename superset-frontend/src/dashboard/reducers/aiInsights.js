import {
  SET_AI_INSIGHTS_LOADING,
  SET_AI_EXPLANATIONS,
  CLEAR_AI_EXPLANATIONS,
  SET_AI_EXPLANATIONS_TOTAL,
  ADD_AI_EXPLANATION,
} from '../actions/aiInsights';

const initialState = {
  visible: false,
  loading: false,
  byChartId: {},
  // прогресс стриминга объяснений (0/0 — REST-путь без прогресса)
  total: 0,
  done: 0,
};

export default function aiInsightsReducer(state = initialState, action) {
  switch (action.type) {
    case SET_AI_INSIGHTS_LOADING:
      return { ...state, loading: action.loading };
    case SET_AI_EXPLANATIONS_TOTAL:
      return { ...state, total: action.total, done: 0 };
    case ADD_AI_EXPLANATION:
      // объяснение показываем сразу, не дожидаясь остальных графиков
      return {
        ...state,
        visible: true,
        byChartId: { ...state.byChartId, [action.chartId]: action.text },
        done: state.done + 1,
      };
    case SET_AI_EXPLANATIONS:
      return {
        ...state,
        visible: true,
        loading: false,
        byChartId: action.byChartId,
      };
    case CLEAR_AI_EXPLANATIONS:
      return { ...initialState };
    default:
      return state;
  }
}
