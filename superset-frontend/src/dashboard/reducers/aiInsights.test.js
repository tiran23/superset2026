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
import aiInsightsReducer from './aiInsights';
import {
  setAiInsightsLoading,
  setAiExplanations,
  clearAiExplanations,
  setAiExplanationsTotal,
  addAiExplanation,
} from '../actions/aiInsights';

describe('aiInsights reducer', () => {
  const initial = { visible: false, loading: false, byChartId: {}, total: 0, done: 0 };

  it('fills explanations progressively and counts them', () => {
    let state = aiInsightsReducer(initial, setAiInsightsLoading(true));
    state = aiInsightsReducer(state, setAiExplanationsTotal(2));
    expect(state.total).toBe(2);
    expect(state.done).toBe(0);

    state = aiInsightsReducer(state, addAiExplanation(11, 'первое'));
    expect(state.visible).toBe(true);
    expect(state.byChartId).toEqual({ 11: 'первое' });
    expect(state.done).toBe(1);

    state = aiInsightsReducer(state, addAiExplanation(12, 'второе'));
    expect(state.done).toBe(2);
    expect(state.byChartId[12]).toBe('второе');
  });

  it('keeps the REST path behaviour of setAiExplanations', () => {
    const state = aiInsightsReducer(
      { ...initial, loading: true },
      setAiExplanations({ 7: 'текст' }),
    );
    expect(state).toMatchObject({
      visible: true,
      loading: false,
      byChartId: { 7: 'текст' },
    });
  });

  it('resets progress on clear', () => {
    const filled = aiInsightsReducer(
      aiInsightsReducer(initial, setAiExplanationsTotal(3)),
      addAiExplanation(1, 'x'),
    );
    expect(aiInsightsReducer(filled, clearAiExplanations())).toEqual(initial);
  });
});
