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
import { EchartsTimeseriesChartProps } from '../../src/types';
import transformProps from '../../src/Timeseries/transformProps';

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

const chartOptions = (
  extraFormData: Record<string, unknown>,
  { horizontal = false, datasource = {} } = {},
) => {
  const formData: SqlaFormData = {
    datasource: '3__table',
    viz_type: 'echarts_timeseries_bar',
    metrics: ['sum__num'],
    groupby: [],
    orientation: horizontal ? 'horizontal' : 'vertical',
    ...extraFormData,
  };
  const chartProps = new ChartProps({
    formData,
    width: 800,
    height: 600,
    queriesData: [{ data: [{ sum__num: VALUE, __timestamp: TIMESTAMP }] }],
    datasource,
    theme: supersetTheme,
  });
  return transformProps(chartProps as EchartsTimeseriesChartProps)
    .echartOptions;
};

const param = (seriesId: string, value: number, horizontal = false) => ({
  seriesId,
  seriesName: seriesId,
  marker: '',
  value: horizontal ? [value, TIMESTAMP] : [TIMESTAMP, value],
  data: horizontal ? [value, TIMESTAMP] : [TIMESTAMP, value],
});

const callTooltip = (
  echartOptions: ReturnType<typeof chartOptions>,
  params: unknown,
) =>
  (
    echartOptions.tooltip as { formatter: (params: unknown) => string }
  ).formatter(params);

const tooltipRow = (
  extraFormData: Record<string, unknown>,
  { rich = false, horizontal = false, datasource = {} } = {},
) => {
  const options = chartOptions(
    { ...extraFormData, rich_tooltip: rich },
    { horizontal, datasource },
  );
  const row = param('sum__num', VALUE, horizontal);
  return callTooltip(options, rich ? [row] : row);
};

// these cases pin the tooltip of charts saved before the option existed
describe('without a tooltip format the tooltip is unchanged', () => {
  test('it follows the axis format', () => {
    expect(tooltipRow({ y_axis_format: 'SMART_NUMBER' })).toContain('1.23M');
  });

  test('the threshold axis shows whole numbers', () => {
    // commas are replaced with spaces for the whole tooltip row
    expect(tooltipRow({ y_axis_format: 'treshold-billion' })).toContain(
      '1 234 568',
    );
  });

  test('the threshold axis shows whole numbers even in share mode', () => {
    expect(
      tooltipRow({
        y_axis_format: 'treshold-billion',
        contributionMode: 'row',
      }),
    ).toContain('1 234 568');
  });

  test('a metric format from the dataset applies', () => {
    expect(
      tooltipRow({}, { datasource: { columnFormats: { sum__num: ',.1f' } } }),
    ).toContain('1 234 567.9');
  });

  test('a currency from the dataset applies', () => {
    expect(
      tooltipRow(
        { y_axis_format: ',.2f' },
        {
          datasource: {
            currencyFormats: {
              sum__num: { symbol: 'USD', symbolPosition: 'prefix' },
            },
          },
        },
      ),
    ).toContain('$ 1 234 567.89');
  });

  test('a value saved under the old tooltipValueFormat key is ignored', () => {
    expect(
      tooltipRow({
        y_axis_format: 'treshold-billion',
        tooltipValueFormat: 'SMART_NUMBER',
      }),
    ).toContain('1 234 568');
  });
});

test.each([
  ['~g', '1 234 567.891'],
  [',.2f', '1 234 567.89'],
  ['SMART_NUMBER', '1.23M'],
])('tooltip format %s overrides the axis format', (format, expected) => {
  expect(
    tooltipRow({
      y_axis_format: 'treshold-billion',
      tooltipNumberFormat: format,
    }),
  ).toContain(expected);
});

test('the tooltip format overrides the dataset metric format and currency', () => {
  const row = tooltipRow(
    { tooltipNumberFormat: '~g' },
    {
      datasource: {
        columnFormats: { sum__num: ',.1f' },
        currencyFormats: {
          sum__num: { symbol: 'USD', symbolPosition: 'prefix' },
        },
      },
    },
  );
  expect(row).toContain('1 234 567.891');
  expect(row).not.toContain('$');
});

test('the tooltip format does not change the axis labels', () => {
  const yAxis = chartOptions({
    y_axis_format: ',d',
    tooltipNumberFormat: '~g',
  }).yAxis as { axisLabel: { formatter: (value: number) => string } };
  expect(yAxis.axisLabel.formatter(VALUE)).toBe('1,234,568');
});

test.each([
  ['single', false, false],
  ['rich', true, false],
  ['single horizontal', false, true],
  ['rich horizontal', true, true],
])('%s tooltip uses the tooltip format', (_, rich, horizontal) => {
  expect(
    tooltipRow({ tooltipNumberFormat: ',.2f' }, { rich, horizontal }),
  ).toContain('1 234 567.89');
});

test('forecast trend and interval use the tooltip format', () => {
  const options = chartOptions({
    rich_tooltip: true,
    tooltipNumberFormat: ',.2f',
  });
  const row = callTooltip(options, [
    param('sum__num', VALUE),
    param('sum__num__yhat', VALUE),
    param('sum__num__yhat_lower', 1000000.5),
    param('sum__num__yhat_upper', 500000.25),
  ]);
  expect(row).toContain('ŷ = 1 234 567.89');
  // the upper bound is stored as a delta over the lower one
  expect(row).toContain('(1 000 000.50  1 500 000.75)');
});

test('share modes keep their percent tooltip when a tooltip format is set', () => {
  const row = tooltipRow({
    y_axis_format: 'SMART_NUMBER',
    contributionMode: 'row',
    tooltipNumberFormat: ',.2f',
  });
  expect(row).not.toContain('1 234 567.89');
  expect(row).toContain('%');
});

// getPercentFormatter keeps any non-adaptive axis format, so shares follow the axis here
test('with a tooltip format share mode follows the axis share format, not the whole-number rule', () => {
  const row = tooltipRow({
    y_axis_format: 'treshold-billion',
    contributionMode: 'row',
    tooltipNumberFormat: ',.2f',
  });
  expect(row).not.toContain('1 234 568');
  expect(row).toContain('1.2 млн');
});
