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
import transformProps from '../../src/MixedTimeseries/transformProps';
import { EchartsMixedTimeseriesProps } from '../../src/MixedTimeseries/types';

// @superset-ui/core re-exports app code from SwapsSelector; stubbing it breaks the import cycle in tests
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({
    externalCodesApplier: (formData: unknown) => formData,
    mockColsApplier: (formData: unknown) => formData,
    factsApplier: (formData: unknown) => formData,
  }),
);

const VALUE_A = 1234567.891;
const VALUE_B = 7654321.123;
const TIMESTAMP = 599616000000;

const queryData = (metric: string, value: number) => ({
  data: [{ [metric]: value, ds: TIMESTAMP }],
  label_map: { ds: ['ds'], [metric]: [metric] },
});

// query A sits on the primary y-axis, query B on the secondary one
const tooltip = (extraFormData: Record<string, unknown>) => {
  const formData: SqlaFormData = {
    datasource: '3__table',
    viz_type: 'mixed_timeseries',
    x_axis: 'ds',
    metrics: ['sum__num'],
    metricsB: ['count'],
    groupby: [],
    groupbyB: [],
    yAxisIndex: 0,
    yAxisIndexB: 1,
    rich_tooltip: true,
    ...extraFormData,
  };
  const chartProps = new ChartProps({
    formData,
    width: 800,
    height: 600,
    queriesData: [queryData('sum__num', VALUE_A), queryData('count', VALUE_B)],
    theme: supersetTheme,
  });
  const { echartOptions } = transformProps(
    chartProps as EchartsMixedTimeseriesProps,
  );
  const param = (seriesId: string, value: number) => ({
    seriesId,
    seriesName: seriesId,
    marker: '',
    value: [TIMESTAMP, value],
    data: [TIMESTAMP, value],
  });
  const { formatter } = echartOptions.tooltip as {
    formatter: (params: unknown) => string;
  };
  return formatter([param('sum__num', VALUE_A), param('count', VALUE_B)]);
};

test('without tooltip formats each axis keeps its own format', () => {
  const text = tooltip({
    y_axis_format: 'SMART_NUMBER',
    y_axis_format_secondary: ',d',
  });
  expect(text).toContain('1.23M');
  expect(text).toContain('7,654,321');
});

test('a value saved under the old tooltipValueFormat key is ignored', () => {
  expect(
    tooltip({ y_axis_format: 'SMART_NUMBER', tooltipValueFormat: ',d' }),
  ).toContain('1.23M');
});

test('each axis takes its own tooltip format', () => {
  const text = tooltip({
    y_axis_format: 'SMART_NUMBER',
    y_axis_format_secondary: 'SMART_NUMBER',
    tooltipNumberFormat: '~g',
    tooltipNumberFormatSecondary: ',.1f',
  });
  expect(text).toContain('1,234,567.891');
  expect(text).toContain('7,654,321.1');
});

test('the primary tooltip format leaves the secondary axis on its axis format', () => {
  const text = tooltip({
    y_axis_format_secondary: 'SMART_NUMBER',
    tooltipNumberFormat: '~g',
  });
  expect(text).toContain('1,234,567.891');
  expect(text).toContain('7.65M');
});

test('share mode keeps its percent tooltip when tooltip formats are set', () => {
  const text = tooltip({
    contributionMode: 'row',
    tooltipNumberFormat: '~g',
    tooltipNumberFormatSecondary: '~g',
  });
  expect(text).not.toContain('1,234,567.891');
  expect(text).not.toContain('7,654,321.123');
  expect(text.match(/\d%/g)).toHaveLength(2);
});
