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
import {
  ChartProps,
  QueryFormMetric,
  SqlaFormData,
  supersetTheme,
} from '@superset-ui/core';
import { EchartsTimeseriesChartProps } from '../../src/types';
import transformProps from '../../src/Timeseries/Regular/BarMultiple/transformProps';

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
const PERIOD = 'R 2024 01';
// an item of the chart's metric CollectionControl, which QueryFormMetric does not model
const METRIC_COLLECTION = {
  key: 'a1',
  metrics: ['sum__num'],
} as unknown as QueryFormMetric;

const tooltipRow = (extraFormData: Record<string, unknown>) => {
  const formData: SqlaFormData = {
    datasource: '3__table',
    viz_type: 'echarts_timeseries_bar_multiple',
    x_axis: 'per_name',
    metrics: [METRIC_COLLECTION],
    groupby: [],
    rich_tooltip: true,
    ...extraFormData,
  };
  const chartProps = new ChartProps({
    formData,
    width: 800,
    height: 600,
    queriesData: [
      {
        data: [{ per_name: PERIOD, sum__num: VALUE }],
        label_map: { per_name: ['per_name'], sum__num: ['sum__num'] },
      },
    ],
    theme: supersetTheme,
  });
  const { echartOptions } = transformProps(
    chartProps as EchartsTimeseriesChartProps,
  );
  const param = {
    seriesId: 'sum__num',
    seriesName: 'sum__num',
    marker: '',
    value: [0, VALUE],
    data: [0, VALUE],
  };
  const { formatter } = echartOptions.tooltip as {
    formatter: (params: unknown) => string;
  };
  return formatter([param]);
};

test('without a tooltip format the threshold axis still shows whole numbers', () => {
  // commas are replaced with spaces for the whole tooltip row
  expect(tooltipRow({ y_axis_format: 'treshold-billion' })).toContain(
    '1 234 568',
  );
});

test('a value saved under the old tooltipValueFormat key is ignored', () => {
  expect(
    tooltipRow({
      y_axis_format: 'treshold-billion',
      tooltipValueFormat: 'SMART_NUMBER',
    }),
  ).toContain('1 234 568');
});

test('the tooltip format overrides the axis format', () => {
  expect(
    tooltipRow({
      y_axis_format: 'treshold-billion',
      tooltipNumberFormat: '~g',
    }),
  ).toContain('1 234 567.891');
});

test('a series format from column formatting stays above the tooltip format', () => {
  expect(
    tooltipRow({
      tooltipNumberFormat: '~g',
      column_formatting: { sum__num: { d3NumberFormat: ',.1f' } },
    }),
  ).toContain('1 234 567.9');
});

test('share modes keep their percent tooltip when a tooltip format is set', () => {
  const row = tooltipRow({
    contributionMode: 'row',
    tooltipNumberFormat: '~g',
  });
  expect(row).not.toContain('1 234 567.891');
  expect(row).toContain('%');
});

// getPercentFormatter keeps any non-adaptive axis format, so shares follow the axis here
test('with a tooltip format share mode follows the axis share format, not the whole-number rule', () => {
  const row = tooltipRow({
    y_axis_format: 'treshold-billion',
    contributionMode: 'row',
    tooltipNumberFormat: '~g',
  });
  expect(row).not.toContain('1 234 568');
  expect(row).toContain('1.2 млн');
});
