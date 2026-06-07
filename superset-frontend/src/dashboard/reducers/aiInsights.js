import {
  SET_AI_INSIGHTS_LOADING,
  SET_AI_EXPLANATIONS,
  CLEAR_AI_EXPLANATIONS,
} from '../actions/aiInsights';

const initialState = {
  visible: false,
  loading: false,
  byChartId: {},
};

export default function aiInsightsReducer(state = initialState, action) {
  switch (action.type) {
    case SET_AI_INSIGHTS_LOADING:
      return { ...state, loading: action.loading };
    case SET_AI_EXPLANATIONS:
      return { visible: true, loading: false, byChartId: action.byChartId };
    case CLEAR_AI_EXPLANATIONS:
      return { ...initialState };
    default:
      return state;
  }
}
