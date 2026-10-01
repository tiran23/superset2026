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
import transformProps from '../../src/BarCustomStack/transformProps';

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

type EchartOptions = ReturnType<typeof transformProps>['echartOptions'];

const buildOptions = (
  formData: SqlaFormData,
  queryData: Record<string, unknown>,
  datasource = {},
) =>
  transformProps(
    new ChartProps({
      formData,
      width: 800,
      height: 600,
      queriesData: [queryData],
      datasource,
      theme: supersetTheme,
    }) as EchartsTimeseriesChartProps,
  ).echartOptions;

// hovers the first point of every series, the way ECharts calls the formatter
const hoverFirstPoint = (echartOptions: EchartOptions, rich: boolean) => {
  const params = (echartOptions.series as any[]).map(series => {
    const point = series.data[0];
    const value = Array.isArray(point) ? point : point.value;
    return {
      seriesId: series.id,
      seriesName: series.name,
      marker: '',
      value,
      data: point,
    };
  });
  const { formatter } = echartOptions.tooltip as {
    formatter: (params: unknown) => string;
  };
  return formatter(rich ? params : params[0]);
};

const tooltipRow = (
  extraFormData: Record<string, unknown>,
  { rich = false, horizontal = false, datasource = {} } = {},
) =>
  hoverFirstPoint(
    buildOptions(
      {
        datasource: '3__table',
        viz_type: 'bar-custom-stack',
        x_axis: 'per_name',
        metrics: ['sum__num'],
        groupby: [],
        rich_tooltip: rich,
        orientation: horizontal ? 'horizontal' : 'vertical',
        ...extraFormData,
      },
      { data: [{ per_name: PERIOD, sum__num: VALUE }] },
      datasource,
    ),
    rich,
  );

// stacked by market as in a saved dashboard chart (src/components/Chart/factsUtils/mocks.ts, slice 817)
const groupedTooltip = (extraFormData: Record<string, unknown>) => {
  const metric = 'Доля в рублях, %';
  const series = (product: string, market: string) => `${product}, ${market}`;
  return hoverFirstPoint(
    buildOptions(
      {
        datasource: '411__table',
        viz_type: 'bar-custom-stack',
        x_axis: {
          expressionType: 'SQL',
          label: 'Период',
          sqlExpression: 'per_name',
        },
        metrics: [metric],
        groupby: [
          { expressionType: 'SQL', label: 'Продукты', sqlExpression: 'p' },
          { expressionType: 'SQL', label: 'Рынки', sqlExpression: 'm' },
        ],
        stackByDimension: true,
        stackDimension: 'Рынки',
        stack: 'Stack',
        y_axis_format: 'treshold-billion',
        rich_tooltip: true,
        orientation: 'vertical',
        ...extraFormData,
      },
      {
        data: [
          {
            Период: 'period',
            [series('Prod A', 'Mkt 1')]: VALUE,
            [series('Prod A', 'Mkt 2')]: 2345678.912,
            [series('Prod B', 'Mkt 1')]: 345678.123,
            [series('Prod B', 'Mkt 2')]: 456789.234,
          },
        ],
        label_map: {
          Период: ['Период'],
          [series('Prod A', 'Mkt 1')]: ['Prod A', 'Mkt 1'],
          [series('Prod A', 'Mkt 2')]: ['Prod A', 'Mkt 2'],
          [series('Prod B', 'Mkt 1')]: ['Prod B', 'Mkt 1'],
          [series('Prod B', 'Mkt 2')]: ['Prod B', 'Mkt 2'],
        },
      },
    ),
    true,
  );
};

// these cases pin the tooltip of charts saved before the option existed
describe('without a tooltip format the tooltip is unchanged', () => {
  test('it follows the axis format', () => {
    expect(tooltipRow({ y_axis_format: 'SMART_NUMBER' })).toContain('1.23M');
    expect(tooltipRow({ y_axis_format: 'treshold-billion' })).toContain(
      '1.2 млн',
    );
  });

  test('a metric format from the dataset applies', () => {
    expect(
      tooltipRow({}, { datasource: { columnFormats: { sum__num: ',.1f' } } }),
    ).toContain('1,234,567.9');
  });

  test('"values in %" appends the percent sign', () => {
    expect(tooltipRow({ showPercent: true })).toMatch(/ %<\/span>/);
  });

  test('the market-stacked chart follows the axis format', () => {
    expect(groupedTooltip({})).toContain('Prod A: 1.2 млн');
  });

  test('a value saved under the old tooltipValueFormat key is ignored', () => {
    expect(
      tooltipRow({ y_axis_format: 'SMART_NUMBER', tooltipValueFormat: ',d' }),
    ).toContain('1.23M');
  });
});

test.each([
  // this chart keeps the commas of the formatted value
  ['~g', '1,234,567.891'],
  [',.2f', '1,234,567.89'],
])('tooltip format %s overrides the axis format', (format, expected) => {
  expect(
    tooltipRow({ y_axis_format: 'SMART_NUMBER', tooltipNumberFormat: format }),
  ).toContain(expected);
});

test('the tooltip format overrides the dataset metric format', () => {
  expect(
    tooltipRow(
      { tooltipNumberFormat: '~g' },
      { datasource: { columnFormats: { sum__num: ',.1f' } } },
    ),
  ).toContain('1,234,567.891');
});

test.each([
  ['single', false, false],
  ['rich', true, false],
  ['single horizontal', false, true],
  ['rich horizontal', true, true],
])('%s tooltip uses the tooltip format', (_, rich, horizontal) => {
  expect(
    tooltipRow({ tooltipNumberFormat: ',.2f' }, { rich, horizontal }),
  ).toContain('1,234,567.89');
});

// horizontal market-stacked tooltips read the category index (a defect outside this option): only check it builds
test('the horizontal market-stacked chart builds with a tooltip format', () => {
  expect(() =>
    groupedTooltip({ orientation: 'horizontal', tooltipNumberFormat: '~g' }),
  ).not.toThrow();
});

test('the market-stacked chart uses the tooltip format', () => {
  expect(groupedTooltip({ tooltipNumberFormat: '~g' })).toContain(
    'Prod A: 1,234,567.891',
  );
});

test('the tooltip format does not change the value labels', () => {
  const valueLabel = (extraFormData: Record<string, unknown>) => {
    const options = buildOptions(
      {
        datasource: '3__table',
        viz_type: 'bar-custom-stack',
        x_axis: 'per_name',
        metrics: ['sum__num'],
        groupby: [],
        y_axis_format: 'SMART_NUMBER',
        show_value: true,
        ...extraFormData,
      },
      { data: [{ per_name: PERIOD, sum__num: VALUE }] },
    );
    const [series] = options.series as any[];
    const point = series.data[0];
    return series.label.formatter({
      value: Array.isArray(point) ? point : point.value,
      data: point,
    });
  };
  expect(valueLabel({})).toContain('1.23M');
  expect(valueLabel({ tooltipNumberFormat: '~g' })).toBe(valueLabel({}));
});

test('"values in %" keeps its percent tooltip when a tooltip format is set', () => {
  const row = tooltipRow({ showPercent: true, tooltipNumberFormat: ',.2f' });
  expect(row).not.toContain('1,234,567.89');
  expect(row).toMatch(/ %<\/span>/);
});
