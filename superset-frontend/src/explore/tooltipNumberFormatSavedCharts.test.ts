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
import { ChartProps, SqlaFormData, supersetTheme } from '@superset-ui/core';
import {
  BarCustomStackTransformProps,
  EchartsCustomBarStackPlugin,
  EchartsMixedTimeseriesChartPlugin,
  EchartsTimeseriesBarChartPlugin,
  EchartsTimeseriesChartProps,
  TimeseriesTransformProps,
} from '@superset-ui/plugin-chart-echarts';
import { applyDefaultFormData } from 'src/explore/store';

// @superset-ui/core re-exports app code from SwapsSelector; stubbing it breaks the import cycle in tests
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({
    externalCodesApplier: (formData: unknown) => formData,
    mockColsApplier: (formData: unknown) => formData,
    factsApplier: (formData: unknown) => formData,
  }),
);

const VALUE = 1234567.891;
const TIMESTAMP = 599616000000;

// registered under the same keys as in MainPreset
const plugins = [
  new EchartsTimeseriesBarChartPlugin().configure({
    key: 'echarts_timeseries_bar',
  }),
  new EchartsCustomBarStackPlugin().configure({ key: 'bar-custom-stack' }),
  new EchartsMixedTimeseriesChartPlugin().configure({
    key: 'mixed_timeseries',
  }),
];

beforeAll(() => plugins.forEach(plugin => plugin.register()));
afterAll(() => plugins.forEach(plugin => plugin.unregister()));

// a chart saved before this option; some saved charts also carry tooltipValueFormat='SMART_NUMBER'
const savedFormData = (vizType: string): SqlaFormData => ({
  datasource: '3__table',
  viz_type: vizType,
  x_axis: 'per_name',
  metrics: ['sum__num'],
  groupby: [],
  y_axis_format: 'treshold-billion',
  rich_tooltip: false,
  tooltipValueFormat: 'SMART_NUMBER',
});

// what the dashboard and Explore do with a saved chart on load (store.js is untyped)
const loadSavedChart = (vizType: string) =>
  applyDefaultFormData(savedFormData(vizType)) as SqlaFormData;

const tooltipText = (
  transformProps: typeof TimeseriesTransformProps,
  formData: SqlaFormData,
  queryRow: Record<string, unknown>,
  value: number[],
) => {
  const { echartOptions } = transformProps(
    new ChartProps({
      formData,
      width: 800,
      height: 600,
      queriesData: [{ data: [queryRow] }],
      theme: supersetTheme,
    }) as EchartsTimeseriesChartProps,
  );
  const { formatter } = echartOptions.tooltip as {
    formatter: (params: unknown) => string;
  };
  return formatter({
    seriesId: 'sum__num',
    seriesName: 'sum__num',
    marker: '',
    value,
    data: value,
  });
};

test.each(['echarts_timeseries_bar', 'bar-custom-stack', 'mixed_timeseries'])(
  'loading a saved %s chart leaves the tooltip formats empty',
  vizType => {
    const formData = loadSavedChart(vizType);
    expect(formData.tooltipNumberFormat).toBeUndefined();
    expect(formData.tooltipNumberFormatSecondary).toBeUndefined();
  },
);

test('a saved Bar chart keeps its whole-number tooltip', () => {
  const formData = loadSavedChart('echarts_timeseries_bar');
  expect(
    tooltipText(
      TimeseriesTransformProps,
      formData,
      { sum__num: VALUE, __timestamp: TIMESTAMP },
      [TIMESTAMP, VALUE],
    ),
  ).toContain('sum__num: 1 234 568');
});

test('a saved Custom Bar Stack chart keeps its axis-formatted tooltip', () => {
  const formData = loadSavedChart('bar-custom-stack');
  expect(
    tooltipText(
      BarCustomStackTransformProps,
      formData,
      { per_name: 'R 2024 01', sum__num: VALUE },
      [0, VALUE],
    ),
  ).toContain('sum__num: 1.2 млн');
});
