import CategoricalScheme from '../color/CategoricalScheme';
import getCategoricalSchemeRegistry from '../color/CategoricalSchemeRegistrySingleton';
import { applyEntityColorBinding } from './applyEntityColorBinding';

const SCHEME = 'binding_test';

getCategoricalSchemeRegistry().registerValue(
  SCHEME,
  new CategoricalScheme({
    id: SCHEME,
    colors: ['#111111', '#222222'],
  }),
);

const productColumn = {
  label: 'Продукт',
  sqlExpression: "CONCAT(fulldesc, '|<--|', prod_tag)",
};

const formData = (overrides: Record<string, unknown> = {}) => ({
  vizType: 'echarts_timeseries_bar',
  colorScheme: SCHEME,
  colorBinding: { enabled: true, source: 'product' },
  allowColorBinding: true,
  usePeriodHatching: true,
  groupby: [productColumn],
  selectors: {
    selectors: {
      product: {
        selectedOptions: [
          { label: 'Cola', value: 'cola', title: 'Cola|<--|cola' },
          {
            label: 'My set',
            value: 'custom-1',
            productMode: 'custom',
            customData: {
              items: [
                { label: 'Water', value: 'water' },
                { label: 'Juice', value: 'juice' },
              ],
            },
          },
        ],
      },
      productAll: {
        selectedOptions: [
          { label: 'Total', value: 'total', title: 'Total|<--|total' },
        ],
      },
    },
  },
  ...overrides,
});

const bar = (name: string, data: unknown[] = [['x', 1]]) => ({
  type: 'bar',
  name,
  data,
  itemStyle: { color: '#999999' },
});

describe('applyEntityColorBinding', () => {
  it('leaves the chart alone when binding is off', () => {
    const options = { series: [bar('Cola|<--|cola')] };
    const result = applyEntityColorBinding(
      options,
      formData({ colorBinding: { enabled: false, source: 'product' } }),
    );
    expect(result).toBe(options);
  });

  it('leaves non-bar charts alone', () => {
    const options = { series: [bar('Cola|<--|cola')] };
    const result = applyEntityColorBinding(
      options,
      formData({ vizType: 'echarts_timeseries_line' }),
    );
    expect(result).toBe(options);
  });

  it('leaves the chart alone when the bound dimension is absent', () => {
    const options = { series: [bar('Cola|<--|cola')] };
    const result = applyEntityColorBinding(
      options,
      formData({ groupby: ['per_name'], xAxis: '__timestamp' }),
    );
    expect(result).toBe(options);
  });

  it('colors series by selector position and shares a color across metrics', () => {
    const others = bar('Others');
    const result = applyEntityColorBinding(
      {
        series: [
          bar('Cola|<--|cola'),
          bar('Sales, Water|<--|water'),
          bar('Units, Juice|<--|juice'),
          others,
        ],
      },
      formData(),
    );

    expect(result.series[0].itemStyle.color).toBe('#111111');
    expect(result.series[1].itemStyle.color).toBe('#222222');
    expect(result.series[2].itemStyle.color).toBe('#222222');
    expect(result.series[3]).toBe(others);
  });

  it('repeats the palette when there are more entities than colors', () => {
    const result = applyEntityColorBinding(
      { series: [bar('Third|<--|third')] },
      formData({
        selectors: {
          selectors: {
            product: {
              selectedOptions: [
                { label: 'Cola', value: 'cola' },
                { label: 'Water', value: 'water' },
                { label: 'Third', value: 'third', title: 'Third|<--|third' },
              ],
            },
          },
        },
      }),
    );
    expect(result.series[0].itemStyle.color).toBe('#111111');
  });

  it('paints 100% series with a transparent fill, dark stroke, and comparison hatch', () => {
    const result = applyEntityColorBinding(
      {
        series: [
          bar('Total|<--|total'),
          bar('Total|<--|total__1 year ago'),
          bar('Cola|<--|cola__1 year ago'),
        ],
      },
      formData({ timeCompare: ['1 year ago'] }),
    );

    expect(result.series[0].itemStyle).toEqual(
      expect.objectContaining({
        color: 'transparent',
        borderColor: '#675d5d',
        borderWidth: 2,
      }),
    );
    expect(result.series[0].itemStyle.decal).toBeUndefined();
    expect(result.series[1].itemStyle.color).toBe('transparent');
    expect(result.series[1].itemStyle.decal.color).toBe('#675d5d');
    expect(result.series[1].itemStyle.decal.dashArrayY).toEqual([2, 7]);
    expect(result.series[2].itemStyle.color).toBe('#111111');
    expect(result.series[2].itemStyle.decal.color).toBe(
      'rgba(248, 247, 247, 1)',
    );
    expect(result.series[2].itemStyle.decal.rotation).toBe(Math.PI / 4);
  });

  it('uses a second hatch for the next comparison period', () => {
    const result = applyEntityColorBinding(
      { series: [bar('Cola|<--|cola__y-1')] },
      formData({ timeCompare: ['1 year ago', 'y-1'] }),
    );
    expect(result.series[0].itemStyle.decal.dashArrayY).toEqual([4, 3]);
    expect(result.series[0].itemStyle.decal.rotation).toBe(-Math.PI / 4);
  });

  it('colors axis categories and keeps one color per entity across metrics', () => {
    const categories = ['Cola|<--|cola', 'Water|<--|water', 'Total|<--|total'];
    const datum = (category: string, metric: number) => ({
      value: [category, metric],
    });
    const result = applyEntityColorBinding(
      {
        xAxis: { type: 'category', data: categories },
        series: [
          {
            type: 'bar',
            name: 'Sales',
            itemStyle: { color: '#999999' },
            data: categories.map(category => datum(category, 1)),
          },
          {
            type: 'bar',
            name: 'Units__y-1',
            itemStyle: { color: '#999999' },
            data: categories.map(category => datum(category, 2)),
          },
        ],
      },
      formData({
        groupby: [],
        xAxis: productColumn,
        timeCompare: ['y-1'],
      }),
    );

    expect(result.series[0].itemStyle.color).toBe('#999999');
    expect(result.series[0].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[0].data[1].itemStyle.color).toBe('#222222');
    expect(result.series[0].data[2].itemStyle).toEqual(
      expect.objectContaining({
        color: 'transparent',
        borderColor: '#675d5d',
      }),
    );
    expect(result.series[1].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[1].data[0].itemStyle.decal.dashArrayY).toEqual([2, 7]);
    expect(result.series[1].data[2].itemStyle.decal.color).toBe('#675d5d');
  });

  it('paints period dimensions with the entity fill and a comparison hatch', () => {
    const categories = ['Cola|<--|cola', 'Total|<--|total'];
    const datum = (category: string, metric: number) => ({
      value: [category, metric],
    });
    const series = (name: string) => ({
      type: 'bar',
      name,
      itemStyle: { color: '#999999' },
      data: categories.map(category => datum(category, 1)),
    });
    const result = applyEntityColorBinding(
      {
        xAxis: { type: 'category', data: categories },
        legend: {
          data: ['Период', 'Период сравнения', 'Sales, Период сравнения - 1'],
        },
        series: [
          series('Период'),
          series('Период сравнения'),
          series('Sales, Период сравнения - 1'),
        ],
      },
      formData({
        groupby: [{ label: 'Период', sqlExpression: 'per_name' }],
        xAxis: productColumn,
      }),
    );

    expect(result.series[0].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[0].data[0].itemStyle.decal).toBeUndefined();
    expect(result.series[0].data[1].itemStyle.color).toBe('transparent');
    expect(result.series[1].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[1].data[0].itemStyle.decal.dashArrayY).toEqual([2, 7]);
    expect(result.series[1].data[1].itemStyle).toEqual(
      expect.objectContaining({
        color: 'transparent',
        borderColor: '#675d5d',
      }),
    );
    expect(result.series[1].data[1].itemStyle.decal.color).toBe('#675d5d');
    expect(result.series[2].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[2].data[0].itemStyle.decal.dashArrayY).toEqual([4, 3]);
    expect(result.series[2].data[0].itemStyle.decal.rotation).toBe(
      -Math.PI / 4,
    );
    const { legendSwatches: swatches } = result;
    expect(swatches['Период']).toEqual(
      expect.objectContaining({
        color: '#ffffff',
        border: '#675d5d',
        hatch: null,
      }),
    );
    expect(swatches['Период сравнения'].hatch.color).toBe('#675d5d');
    expect(swatches['Период сравнения'].hatch.dash).toBe(2);
    expect(swatches['Sales, Период сравнения - 1'].hatch.dash).toBe(4);
    expect(result.legend.data[1].itemStyle.color).toBe('#ffffff');
    expect(result.legend.data[1].itemStyle.decal.color).toBe('#675d5d');
    expect(result.legend.data[1].itemStyle.decal.dashArrayY).toEqual([2, 7]);
  });

  it('uses the fact-mapper period labels instead of the default names', () => {
    const categories = ['Cola|<--|cola', 'Total|<--|total'];
    const datum = (category: string, metric: number) => ({
      value: [category, metric],
    });
    const series = (name: string) => ({
      type: 'bar',
      name,
      itemStyle: { color: '#999999' },
      data: categories.map(category => datum(category, 1)),
    });
    const result = applyEntityColorBinding(
      {
        xAxis: { type: 'category', data: categories },
        series: [series('YA'), series('PP'), series('Sales, PP-1')],
      },
      formData({
        groupby: [{ label: 'Период', sqlExpression: 'per_name' }],
        xAxis: productColumn,
      }),
      {
        queriesData: [
          {
            periodRoleByLabel: {
              YA: 'period',
              PP: 'comparison',
              'PP-1': 'comparison_prev',
            },
          },
        ],
      },
    );

    expect(result.series[0].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[0].data[0].itemStyle.decal).toBeUndefined();
    expect(result.series[1].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[1].data[0].itemStyle.decal.dashArrayY).toEqual([2, 7]);
    expect(result.series[1].data[1].itemStyle.color).toBe('transparent');
    expect(result.series[1].data[1].itemStyle.decal.color).toBe('#675d5d');
    expect(result.series[2].data[0].itemStyle.decal.dashArrayY).toEqual([4, 3]);
  });

  it('hatches a product series whose name also carries the comparison period', () => {
    const result = applyEntityColorBinding(
      { series: [bar('Cola|<--|cola, Comparison Period')] },
      formData(),
    );
    expect(result.series[0].itemStyle.color).toBe('#111111');
    expect(result.series[0].itemStyle.decal.dashArrayY).toEqual([2, 7]);
    const { legendSwatches: swatches } = result;
    expect(swatches['Cola|<--|cola, Comparison Period']).toEqual(
      expect.objectContaining({
        color: '#111111',
        outline: false,
      }),
    );
    expect(swatches['Cola|<--|cola, Comparison Period'].hatch.dash).toBe(2);
  });

  it('colors horizontal bars from category labels when point values are indices', () => {
    const result = applyEntityColorBinding(
      {
        yAxis: {
          type: 'category',
          data: ['Cola|<--|cola', 'Total|<--|total'],
        },
        series: [
          {
            type: 'bar',
            name: 'Sales',
            data: [{ value: [1, 0] }, { value: [2, 1] }],
          },
        ],
      },
      formData({
        groupby: [],
        xAxis: productColumn,
        orientation: 'horizontal',
      }),
    );

    expect(result.series[0].data[0].itemStyle.color).toBe('#111111');
    expect(result.series[0].data[1].itemStyle.color).toBe('transparent');
    expect(result.series[0].data[1].itemStyle.borderColor).toBe('#675d5d');
  });

  it('keeps the legend solid when the comparison period is an axis category', () => {
    const result = applyEntityColorBinding(
      {
        xAxis: { type: 'category', data: ['Период', 'Период сравнения'] },
        legend: { data: ['Cola|<--|cola'] },
        series: [
          bar('Cola|<--|cola', [
            { value: ['Период', 1] },
            { value: ['Период сравнения', 2] },
          ]),
        ],
      },
      formData({
        xAxis: { label: 'Период', sqlExpression: 'per_name' },
      }),
    );

    expect(result.series[0].data[1].itemStyle.decal.dashArrayY).toEqual([2, 7]);
    expect(result.legendSwatches['Cola|<--|cola'].hatch).toBeNull();
    expect(result.legend.data[0].itemStyle.decal).toBeUndefined();
  });

  it('keeps the 100% value label dark', () => {
    const result = applyEntityColorBinding(
      {
        series: [
          bar('Total|<--|total', [
            { value: ['x', 1], label: { show: true, position: 'inside' } },
          ]),
        ],
      },
      formData(),
    );

    expect(result.series[0].label.color).toBe('#262626');
    expect(result.series[0].data[0].label.color).toBe('#262626');
  });
});
