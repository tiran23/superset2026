import {
  applyByodLayoutToFormData,
  assignFactToChart,
  BYOD_MARKET_COLUMN,
  BYOD_PERIOD_COLUMN,
  BYOD_PRODUCT_COLUMN,
  buildEnabledByodLayout,
  canApplyByodLayout,
  collectByodChartSources,
  createEmptyByodLayout,
  enforcePeriodRules,
  clampSelectorOptionsToQuantity,
  getByodSelectorSelectionUpdates,
  getClampedSelectorOptionsForByod,
  getDisplayedSlotLimit,
  getSelectorQuantityForDimension,
  inferByodLayout,
  inspectByodCharts,
  matchByodDimension,
  mergeStoredByodLayout,
  moveDimensionToSlot,
  removeFactFromChart,
  syncChartFactsWithDashboard,
  toPersistedByodLayout,
  unusedDimensions,
  validateByodLayout,
} from './index';
import { ByodLayoutState } from './types';

const marketColumn = {
  expressionType: 'SQL',
  label: 'Рынки',
  sqlExpression: "CONCAT(mkt_name, '|<--|', mkt_tag)",
};

const productColumn = {
  expressionType: 'SQL',
  label: 'Продукты',
  sqlExpression: "CONCAT(fulldesc, '|<--|', prod_tag)",
};

const periodColumn = {
  expressionType: 'SQL',
  label: 'Период',
  sqlExpression: 'per_name',
};

const volumeMetric = {
  aggregate: 'SUM',
  column: { column_name: 'V_CUR' },
  expressionType: 'SIMPLE',
  label: 'Продажи в деньгах',
};

const shareMetric = {
  aggregate: 'SUM',
  column: { column_name: 'SH_V' },
  expressionType: 'SIMPLE',
  label: 'Доля в рублях, %',
};

const pivotFormData = {
  viz_type: 'custom_pivot_table',
  groupbyRows: [productColumn],
  groupbyColumns: [marketColumn, periodColumn],
  metrics: [volumeMetric],
  metricsLayout: 'COLUMNS',
  group_by_period: false,
  hide_prev_in_result: false,
};

const barFormData = {
  viz_type: 'echarts_timeseries_bar',
  x_axis: periodColumn,
  groupby: [marketColumn],
  metrics: [volumeMetric],
  group_by_period: true,
};

describe('matchByodDimension', () => {
  it('matches hardcoded SQL columns by expression and by label', () => {
    expect(matchByodDimension(marketColumn)).toBe('market');
    expect(matchByodDimension({ label: 'Рынок' })).toBe('market');
    expect(matchByodDimension('Рынки')).toBe('market');
    expect(matchByodDimension(productColumn)).toBe('product');
    expect(matchByodDimension('fulldesc')).toBe('product');
    expect(matchByodDimension(periodColumn)).toBe('period');
    expect(matchByodDimension('per_name')).toBe('period');
  });

  it('matches market/product/period by tokens in strings or sqlExpression', () => {
    expect(
      matchByodDimension({
        label: 'Рынок',
        sqlExpression: "CONCAT(mkt_name, '|<--|', mkt_tag)",
        expressionType: 'SQL',
      }),
    ).toBe('market');
    expect(matchByodDimension({ sqlExpression: 'mkt_tag' })).toBe('market');
    expect(matchByodDimension("CONCAT(mkt_name, '|<--|', mkt_tag)")).toBe(
      'market',
    );

    expect(matchByodDimension({ sqlExpression: 'prod_tag' })).toBe('product');
    expect(
      matchByodDimension({
        label: 'Продукт',
        sqlExpression: "CONCAT(fulldesc, '|<--|', prod_tag)",
        expressionType: 'SQL',
      }),
    ).toBe('product');
    expect(matchByodDimension('prod_tag')).toBe('product');

    expect(matchByodDimension({ sqlExpression: 'per_name' })).toBe('period');
    expect(matchByodDimension('per_name')).toBe('period');
  });
});

describe('inferByodLayout from chart strings', () => {
  it('maps bar x_axis/groupby string columns onto constructor slots', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 20,
          formData: {
            viz_type: 'echarts_timeseries_bar',
            x_axis: 'mkt_name',
            groupby: ['fulldesc'],
            group_by_period: false,
          },
        },
      ],
      true,
    );

    expect(layout.slots.axis).toEqual(['market']);
    expect(layout.slots.dimension).toEqual(['product']);
  });
});

describe('inferByodLayout', () => {
  it('reads pivot rows/columns without assigning facts', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 1,
          formData: {
            ...pivotFormData,
            metrics: [volumeMetric, shareMetric],
          },
        },
      ],
      true,
    );

    expect(layout.vizType).toBe('custom_pivot_table');
    expect(layout.slots.row).toEqual(['product']);
    expect(layout.slots.column).toEqual(['market', 'period']);
    expect(layout.chartFacts).toEqual([]);
  });

  it('reads bar axis/groupby and forces period rules when period is absent', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 10,
          formData: {
            ...barFormData,
            x_axis: marketColumn,
            groupby: [productColumn],
            group_by_period: false,
            hide_prev_in_result: false,
          },
        },
      ],
      true,
    );

    expect(layout.slots.axis).toEqual(['market']);
    expect(layout.slots.dimension).toEqual(['product']);
    expect(layout.groupByPeriod).toBe(true);
    expect(layout.showComparisonPeriod).toBe(false);
  });

  it('reads table groupby columns', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 3,
          formData: {
            viz_type: 'table',
            groupby: ['fulldesc', 'mkt_name', 'per_name'],
            group_by_period: false,
            hide_prev_in_result: false,
          },
        },
      ],
      true,
    );

    expect(layout.vizType).toBe('table');
    expect(layout.slots.column).toEqual(['product', 'market', 'period']);
    expect(layout.groupByPeriod).toBe(false);
    expect(layout.showComparisonPeriod).toBe(true);
  });

  it('reads stacked bar x-axis, stack dimension as axis 2, and remaining groupby', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 4,
          formData: {
            viz_type: 'bar-custom-stack',
            x_axis: periodColumn,
            groupby: [productColumn, marketColumn],
            stackByDimension: true,
            stackDimension: 'Рынки',
            group_by_period: false,
          },
        },
      ],
      true,
    );

    expect(layout.vizType).toBe('bar-custom-stack');
    expect(layout.slots.axis).toEqual(['period']);
    expect(layout.slots.axis2).toEqual(['market']);
    expect(layout.slots.dimension).toEqual(['product']);
  });

  it('keeps stacked bar groupby in dimensions when stacking is off', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 5,
          formData: {
            viz_type: 'bar-custom-stack',
            x_axis: periodColumn,
            groupby: [productColumn, marketColumn],
            stackByDimension: false,
          },
        },
      ],
      true,
    );

    expect(layout.slots.axis).toEqual(['period']);
    expect(layout.slots.axis2).toEqual([]);
    expect(layout.slots.dimension).toEqual(['product', 'market']);
  });

  it('reads bubble entity and series dimensions', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 6,
          formData: {
            viz_type: 'bubble-custom',
            entity: productColumn,
            series: marketColumn,
            group_by_period: false,
          },
        },
      ],
      true,
    );

    expect(layout.vizType).toBe('bubble-custom');
    expect(layout.slots.entity).toEqual(['product']);
    expect(layout.slots.series).toEqual(['market']);
    expect(layout.groupByPeriod).toBe(true);
    expect(layout.showComparisonPeriod).toBe(false);
  });

  it('reads mixed timeseries shared axis and query A/B groupbys', () => {
    const layout = inferByodLayout(
      [
        {
          sliceId: 7,
          formData: {
            viz_type: 'mixed_timeseries',
            x_axis: periodColumn,
            groupby: [marketColumn],
            groupby_b: [productColumn],
            group_by_period: false,
            hide_prev_in_result: false,
          },
        },
      ],
      true,
    );

    expect(layout.vizType).toBe('mixed_timeseries');
    expect(layout.slots.axis).toEqual(['period']);
    expect(layout.slots.dimension).toEqual(['market']);
    expect(layout.slots.dimensionB).toEqual(['product']);
    expect(layout.groupByPeriod).toBe(false);
    expect(layout.showComparisonPeriod).toBe(true);
  });
});

describe('applyByodLayoutToFormData', () => {
  it('writes canonical dimension columns and period flags onto a pivot', () => {
    const layout: ByodLayoutState = {
      enabled: true,
      vizType: 'custom_pivot_table',
      slots: {
        row: ['market'],
        column: ['product', 'period'],
      },
      groupByPeriod: true,
      showComparisonPeriod: false,
      chartFacts: [],
    };

    expect(applyByodLayoutToFormData(pivotFormData, layout, 1)).toEqual(
      expect.objectContaining({
        groupbyRows: [BYOD_MARKET_COLUMN],
        groupbyColumns: [BYOD_PRODUCT_COLUMN, BYOD_PERIOD_COLUMN],
        metrics: [volumeMetric],
        group_by_period: true,
        hide_prev_in_result: true,
      }),
    );
  });

  it('maps bar axis/groupby and keeps original metrics', () => {
    const pivotLayout = createEmptyByodLayout({
      enabled: true,
      vizType: 'custom_pivot_table',
      slots: { row: ['product'], column: ['period'] },
    });

    expect(applyByodLayoutToFormData(pivotFormData, pivotLayout, 1)).toEqual(
      expect.objectContaining({
        groupbyRows: [BYOD_PRODUCT_COLUMN],
        groupbyColumns: [BYOD_PERIOD_COLUMN],
        metrics: [volumeMetric],
      }),
    );

    const barLayout = createEmptyByodLayout({
      enabled: true,
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['product'], dimension: ['market'] },
    });

    expect(applyByodLayoutToFormData(barFormData, barLayout, 10)).toEqual(
      expect.objectContaining({
        x_axis: BYOD_PRODUCT_COLUMN,
        groupby: [BYOD_MARKET_COLUMN],
        metrics: [volumeMetric],
      }),
    );
  });

  it('writes table groupby from column slots', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'table',
      slots: { column: ['market', 'period'] },
      groupByPeriod: true,
      showComparisonPeriod: false,
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'table',
          groupby: ['fulldesc'],
          metrics: [volumeMetric],
        },
        layout,
        3,
      ),
    ).toEqual(
      expect.objectContaining({
        groupby: [BYOD_MARKET_COLUMN, BYOD_PERIOD_COLUMN],
        metrics: [volumeMetric],
        group_by_period: true,
        hide_prev_in_result: true,
      }),
    );
  });

  it('writes stacked bar x-axis, stack-by-dimension axis 2, and groupby', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'bar-custom-stack',
      slots: {
        axis: ['period'],
        axis2: ['market'],
        dimension: ['product'],
      },
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'bar-custom-stack',
          x_axis: marketColumn,
          groupby: [productColumn],
          stackByDimension: false,
          metric: volumeMetric,
        },
        layout,
        4,
      ),
    ).toEqual(
      expect.objectContaining({
        x_axis: BYOD_PERIOD_COLUMN,
        groupby: [BYOD_MARKET_COLUMN, BYOD_PRODUCT_COLUMN],
        stackByDimension: true,
        stackDimension: BYOD_MARKET_COLUMN.label,
        metric: volumeMetric,
      }),
    );
  });

  it('writes both x axes without a series dimension', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'bar-custom-stack',
      slots: {
        axis: ['period'],
        axis2: ['market'],
        dimension: [],
      },
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'bar-custom-stack',
          metric: volumeMetric,
        },
        layout,
        4,
      ),
    ).toEqual(
      expect.objectContaining({
        x_axis: BYOD_PERIOD_COLUMN,
        groupby: [BYOD_MARKET_COLUMN],
        stackByDimension: true,
        stackDimension: BYOD_MARKET_COLUMN.label,
      }),
    );
  });

  it('writes a regular bar when axis 2 is empty and several dimensions are set', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'bar-custom-stack',
      slots: {
        axis: ['period'],
        axis2: [],
        dimension: ['product', 'market'],
      },
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'bar-custom-stack',
          metric: volumeMetric,
        },
        layout,
        5,
      ),
    ).toEqual(
      expect.objectContaining({
        x_axis: BYOD_PERIOD_COLUMN,
        groupby: [BYOD_PRODUCT_COLUMN, BYOD_MARKET_COLUMN],
        stackByDimension: false,
        stackDimension: undefined,
      }),
    );
  });

  it('turns off stacked bar second axis when axis 2 is empty', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'bar-custom-stack',
      slots: {
        axis: ['period'],
        axis2: [],
        dimension: ['product'],
      },
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'bar-custom-stack',
          x_axis: periodColumn,
          groupby: [productColumn, marketColumn],
          stackByDimension: true,
          stackDimension: 'Рынки',
          metric: volumeMetric,
        },
        layout,
        5,
      ),
    ).toEqual(
      expect.objectContaining({
        x_axis: BYOD_PERIOD_COLUMN,
        groupby: [BYOD_PRODUCT_COLUMN],
        stackByDimension: false,
        stackDimension: undefined,
      }),
    );
  });

  it('writes bubble entity and dimension', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'bubble-custom',
      slots: { entity: ['market'], series: ['period'] },
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'bubble-custom',
          entity: productColumn,
          series: marketColumn,
          x: volumeMetric,
          y: shareMetric,
          size: volumeMetric,
        },
        layout,
        6,
      ),
    ).toEqual(
      expect.objectContaining({
        entity: BYOD_MARKET_COLUMN,
        series: BYOD_PERIOD_COLUMN,
        x: volumeMetric,
        y: shareMetric,
        size: volumeMetric,
      }),
    );
  });

  it('clears the bubble dimension when the slot is empty', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'bubble-custom',
      slots: { entity: ['product'], series: [] },
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'bubble-custom',
          entity: marketColumn,
          series: marketColumn,
        },
        layout,
        6,
      ),
    ).toEqual(
      expect.objectContaining({
        entity: BYOD_PRODUCT_COLUMN,
        series: undefined,
      }),
    );
  });

  it('writes mixed timeseries axis and query A/B dimensions', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'mixed_timeseries',
      slots: {
        axis: ['period'],
        dimension: ['product'],
        dimensionB: ['market'],
      },
      groupByPeriod: true,
      showComparisonPeriod: false,
    });

    expect(
      applyByodLayoutToFormData(
        {
          viz_type: 'mixed_timeseries',
          x_axis: marketColumn,
          groupby: [marketColumn],
          groupby_b: [productColumn],
          metrics: [volumeMetric],
          metrics_b: [shareMetric],
        },
        layout,
        7,
      ),
    ).toEqual(
      expect.objectContaining({
        x_axis: BYOD_PERIOD_COLUMN,
        groupby: [BYOD_PRODUCT_COLUMN],
        groupby_b: [BYOD_MARKET_COLUMN],
        metrics: [volumeMetric],
        metrics_b: [shareMetric],
        group_by_period: true,
        hide_prev_in_result: true,
      }),
    );
  });

  it('does not patch formData when BYOD is disabled', () => {
    expect(
      applyByodLayoutToFormData(pivotFormData, createEmptyByodLayout(), 1),
    ).toBe(pivotFormData);
  });
});

describe('validateByodLayout', () => {
  it('does not block apply based on chart facts', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      chartFacts: [
        { sliceId: 1, facts: [] },
        { sliceId: 2, facts: [{ columnName: 'V_CUR' }] },
      ],
    });

    expect(validateByodLayout(layout)).toEqual(
      expect.objectContaining({
        valid: true,
        errors: [],
        missingRequiredSlots: [],
      }),
    );
    expect(canApplyByodLayout(layout)).toBe(true);
  });

  it('requires configured slots for supported chart types', () => {
    expect(
      validateByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'echarts_timeseries_bar',
          slots: { axis: [], dimension: ['market'] },
        }),
      ),
    ).toEqual(
      expect.objectContaining({
        valid: false,
        errors: ['missing_required_slots'],
        missingRequiredSlots: ['axis'],
      }),
    );

    expect(
      canApplyByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'custom_pivot_table',
          slots: { row: ['market'], column: [] },
        }),
      ),
    ).toBe(true);

    expect(
      canApplyByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'bar-custom-stack',
          slots: {
            axis: ['period'],
            axis2: ['market'],
            dimension: ['product'],
          },
        }),
      ),
    ).toBe(true);

    expect(
      canApplyByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'bar-custom-stack',
          slots: {
            axis: ['period'],
            axis2: [],
            dimension: ['product', 'market'],
          },
        }),
      ),
    ).toBe(true);

    expect(
      canApplyByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'bar-custom-stack',
          slots: {
            axis: ['period'],
            axis2: ['market'],
            dimension: [],
          },
        }),
      ),
    ).toBe(true);

    expect(
      canApplyByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'bar-custom-stack',
          slots: {
            axis: ['period'],
            axis2: [],
            dimension: [],
          },
        }),
      ),
    ).toBe(true);

    expect(
      canApplyByodLayout(
        createEmptyByodLayout({
          enabled: true,
          vizType: 'table',
          slots: { column: [] },
        }),
      ),
    ).toBe(false);
  });
});

describe('period and selector helpers', () => {
  it('forces grouped periods without comparison when period is not placed', () => {
    expect(
      enforcePeriodRules(
        createEmptyByodLayout({
          slots: { row: ['product'], column: ['market'] },
          groupByPeriod: false,
          showComparisonPeriod: true,
        }),
      ),
    ).toEqual(
      expect.objectContaining({
        groupByPeriod: true,
        showComparisonPeriod: false,
      }),
    );
  });

  it('collapses product/market selectors to one value when they are not on the layout', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      slots: { axis: ['period'], dimension: [] },
    });

    expect(getSelectorQuantityForDimension(layout, 'product', 2)).toBe(1);
    expect(getSelectorQuantityForDimension(layout, 'market', 2)).toBe(1);
  });

  it('keeps the first selected market/product when they leave the layout', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      slots: { axis: ['period'], dimension: [] },
    });
    const markets = [
      { value: 'm1', label: 'Market 1' },
      { value: 'm2', label: 'Market 2' },
    ];
    const products = [
      { value: 'p1', label: 'Product 1' },
      { value: 'p2', label: 'Product 2' },
    ];

    expect(clampSelectorOptionsToQuantity(markets, 1)).toEqual([markets[0]]);
    expect(
      getClampedSelectorOptionsForByod(layout, 'market', markets, 2),
    ).toEqual([markets[0]]);
    expect(
      getByodSelectorSelectionUpdates(layout, {
        market: { selectedOptions: markets, dashboardQuantity: 2 },
        product: { selectedOptions: products, dashboardQuantity: 2 },
      }),
    ).toEqual([
      { key: 'market', options: [markets[0]] },
      { key: 'product', options: [products[0]] },
    ]);
  });

  it('does not rewrite selections that already fit the BYOD quantity', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      slots: { row: ['market'], column: ['product'] },
    });
    const markets = [
      { value: 'm1', label: 'Market 1' },
      { value: 'm2', label: 'Market 2' },
    ];

    expect(getClampedSelectorOptionsForByod(layout, 'market', markets, 2)).toBe(
      markets,
    );
    expect(
      getByodSelectorSelectionUpdates(layout, {
        market: { selectedOptions: markets, dashboardQuantity: 2 },
      }),
    ).toEqual([]);
  });
});

describe('stored BYOD layout', () => {
  it('replays saved slots onto the current enabled layout', () => {
    const current = createEmptyByodLayout({
      enabled: true,
      vizType: 'custom_pivot_table',
      slots: { row: ['market', 'product'], column: ['period'] },
    });
    const stored = toPersistedByodLayout(
      createEmptyByodLayout({
        vizType: 'custom_pivot_table',
        slots: { row: ['period'], column: ['product'] },
        groupByPeriod: false,
        showComparisonPeriod: true,
      }),
    );

    expect(mergeStoredByodLayout(current, stored)).toEqual(
      expect.objectContaining({
        enabled: true,
        vizType: 'custom_pivot_table',
        slots: { row: ['period'], column: ['product'] },
        groupByPeriod: false,
        showComparisonPeriod: true,
      }),
    );
  });

  it('ignores a layout saved for a different chart type', () => {
    const current = createEmptyByodLayout({
      enabled: true,
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['period'], dimension: ['market'] },
    });

    expect(
      mergeStoredByodLayout(current, {
        vizType: 'custom_pivot_table',
        slots: { row: ['product'], column: ['market'] },
        groupByPeriod: true,
        showComparisonPeriod: false,
      }),
    ).toBeNull();
  });

  it('does not restore a layout when BYOD is disabled', () => {
    expect(
      mergeStoredByodLayout(
        createEmptyByodLayout({
          enabled: false,
          vizType: 'custom_pivot_table',
        }),
        {
          vizType: 'custom_pivot_table',
          slots: { row: ['market'], column: [] },
          groupByPeriod: true,
          showComparisonPeriod: false,
        },
      ),
    ).toBeNull();
  });

  it('keeps the chart bubble dimension when an older layout has no series slot', () => {
    const current = createEmptyByodLayout({
      enabled: true,
      vizType: 'bubble-custom',
      slots: { entity: ['product'], series: ['market'] },
    });

    const restored = mergeStoredByodLayout(current, {
      vizType: 'bubble-custom',
      slots: { entity: ['period'] },
      groupByPeriod: true,
      showComparisonPeriod: false,
    });

    expect(restored?.slots).toEqual({
      entity: ['period'],
      series: ['market'],
    });
  });

  it('restores the same dimension into mixed timeseries Query A and B', () => {
    const current = createEmptyByodLayout({
      enabled: true,
      vizType: 'mixed_timeseries',
      slots: { axis: ['period'], dimension: [], dimensionB: [] },
    });

    expect(
      mergeStoredByodLayout(current, {
        vizType: 'mixed_timeseries',
        slots: {
          axis: ['period'],
          dimension: ['market'],
          dimensionB: ['market'],
        },
        groupByPeriod: false,
        showComparisonPeriod: true,
      }),
    ).toEqual(
      expect.objectContaining({
        slots: {
          axis: ['period'],
          dimension: ['market'],
          dimensionB: ['market'],
        },
      }),
    );
  });
});

describe('collectByodChartSources', () => {
  it('reads charts from an array or a keyed object', () => {
    expect(
      collectByodChartSources([
        {
          slice_id: 11,
          form_data: { viz_type: 'custom_pivot_table' },
        },
      ]),
    ).toEqual([
      {
        sliceId: 11,
        formData: { viz_type: 'custom_pivot_table' },
      },
    ]);

    expect(
      collectByodChartSources({
        22: { id: 22, form_data: { viz_type: 'echarts_timeseries_bar' } },
      }),
    ).toEqual([
      {
        sliceId: 22,
        formData: { viz_type: 'echarts_timeseries_bar' },
      },
    ]);
  });
});

describe('inspectByodCharts and buildEnabledByodLayout', () => {
  it('flags mixed and unsupported chart types without blocking', () => {
    expect(
      inspectByodCharts([
        { sliceId: 1, formData: { viz_type: 'custom_pivot_table' } },
        { sliceId: 2, formData: { viz_type: 'echarts_timeseries_bar' } },
      ]),
    ).toEqual({
      firstVizType: 'custom_pivot_table',
      uniqueVizTypes: ['custom_pivot_table', 'echarts_timeseries_bar'],
      hasMixedVizTypes: true,
      isUnsupported: false,
    });

    expect(
      inspectByodCharts([{ sliceId: 1, formData: { viz_type: 'pie' } }]),
    ).toEqual(
      expect.objectContaining({
        firstVizType: 'pie',
        isUnsupported: true,
      }),
    );
  });

  it('builds an enabled layout from dashboard charts', () => {
    const { layout, warnings } = buildEnabledByodLayout([
      {
        slice_id: 1,
        form_data: pivotFormData,
      },
      {
        slice_id: 2,
        form_data: { ...barFormData, viz_type: 'table' },
      },
    ]);

    expect(layout.enabled).toBe(true);
    expect(layout.vizType).toBe('custom_pivot_table');
    expect(layout.chartFacts).toEqual([]);
    expect(warnings).toEqual([
      expect.objectContaining({
        code: 'mixed_viz',
        firstVizType: 'custom_pivot_table',
      }),
    ]);
  });
});

describe('layoutOps', () => {
  it('moves a dimension between slots and back to the pool', () => {
    const layout = createEmptyByodLayout({
      slots: { row: ['product'], column: ['market'] },
    });

    const swapped = moveDimensionToSlot(layout, 'product', 'column');
    expect(swapped.slots).toEqual({
      row: [],
      column: ['market', 'product'],
    });

    const pooled = moveDimensionToSlot(swapped, 'market', null);
    expect(pooled.slots.column).toEqual(['product']);
    expect(unusedDimensions(pooled, ['market', 'product', 'period'])).toEqual([
      'market',
      'period',
    ]);
  });

  it('replaces the previous dimension when a slot max is one', () => {
    const layout = createEmptyByodLayout({
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['period'], dimension: ['market'] },
    });

    const next = moveDimensionToSlot(layout, 'product', 'axis');
    expect(next.slots.axis).toEqual(['product']);
    expect(next.slots.dimension).toEqual(['market']);
    expect(unusedDimensions(next, ['market', 'product', 'period'])).toEqual([
      'period',
    ]);
  });

  it('keeps existing dimensions when a multi-value slot receives another field', () => {
    const layout = createEmptyByodLayout({
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['market'], dimension: ['product'] },
    });

    const next = moveDimensionToSlot(layout, 'market', 'dimension', 'axis');
    expect(next.slots.axis).toEqual([]);
    expect(next.slots.dimension).toEqual(['product', 'market']);
    expect(unusedDimensions(next, ['market', 'product', 'period'])).toEqual([
      'period',
    ]);
  });

  it('keeps several dimensions on a stacked bar when the second axis is empty', () => {
    const layout = createEmptyByodLayout({
      vizType: 'bar-custom-stack',
      slots: { axis: ['period'], axis2: [], dimension: ['product'] },
    });

    const next = moveDimensionToSlot(layout, 'market', 'dimension');
    expect(next.slots).toEqual({
      axis: ['period'],
      axis2: [],
      dimension: ['product', 'market'],
    });
  });

  it('caps a dimension slot at the developer limit and swaps when the limit is one', () => {
    const layout = createEmptyByodLayout({
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['market'], dimension: ['product'] },
      fieldPolicy: { dimension: { limit: 1 } },
    });

    const next = moveDimensionToSlot(layout, 'market', 'dimension', 'axis');
    expect(next.slots.axis).toEqual(['product']);
    expect(next.slots.dimension).toEqual(['market']);
  });

  it('keeps the third slot when two single-value slots swap', () => {
    const layout = createEmptyByodLayout({
      vizType: 'bar-custom-stack',
      slots: { axis: ['market'], axis2: ['product'], dimension: ['period'] },
    });

    const next = moveDimensionToSlot(layout, 'market', 'axis2', 'axis');
    expect(next.slots).toEqual({
      axis: ['product'],
      axis2: ['market'],
      dimension: ['period'],
    });
  });

  it('moves into an empty single-value slot without swapping', () => {
    const layout = createEmptyByodLayout({
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['market'], dimension: [] },
    });

    const next = moveDimensionToSlot(layout, 'market', 'dimension', 'axis');
    expect(next.slots).toEqual({ axis: [], dimension: ['market'] });
  });

  it('adds the field to a multi-value slot when the source slot is unknown', () => {
    const layout = createEmptyByodLayout({
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['market'], dimension: ['product'] },
    });

    const next = moveDimensionToSlot(layout, 'market', 'dimension');
    expect(next.slots.axis).toEqual([]);
    expect(next.slots.dimension).toEqual(['product', 'market']);
    expect(unusedDimensions(next, ['market', 'product', 'period'])).toEqual([
      'period',
    ]);
  });

  it('copies a shared dimension into the other mixed timeseries query', () => {
    const layout = createEmptyByodLayout({
      vizType: 'mixed_timeseries',
      slots: {
        axis: ['period'],
        dimension: ['product'],
        dimensionB: ['market'],
      },
    });

    const next = moveDimensionToSlot(
      layout,
      'market',
      'dimension',
      'dimensionB',
    );
    expect(next.slots).toEqual({
      axis: ['period'],
      dimension: ['product', 'market'],
      dimensionB: ['market'],
    });
  });

  it('allows the same dimension in mixed timeseries Query A and Query B', () => {
    const layout = createEmptyByodLayout({
      vizType: 'mixed_timeseries',
      slots: { axis: ['period'], dimension: ['market'], dimensionB: [] },
    });

    expect(unusedDimensions(layout, ['market', 'product', 'period'])).toEqual([
      'market',
      'product',
    ]);

    const both = moveDimensionToSlot(layout, 'market', 'dimensionB');
    expect(both.slots.dimension).toEqual(['market']);
    expect(both.slots.dimensionB).toEqual(['market']);
    expect(unusedDimensions(both, ['market', 'product', 'period'])).toEqual([
      'product',
    ]);

    const removedA = moveDimensionToSlot(both, 'market', null, 'dimension');
    expect(removedA.slots.dimension).toEqual([]);
    expect(removedA.slots.dimensionB).toEqual(['market']);
  });

  it('assigns unique facts to charts and can remove them', () => {
    const layout = createEmptyByodLayout({
      chartFacts: [
        { sliceId: 1, facts: [{ columnName: 'V_CUR' }] },
        { sliceId: 2, facts: [] },
      ],
    });

    const moved = assignFactToChart(layout, 2, { columnName: 'V_CUR' });
    expect(moved.chartFacts).toEqual([
      { sliceId: 1, facts: [] },
      { sliceId: 2, facts: [{ columnName: 'V_CUR' }] },
    ]);

    expect(removeFactFromChart(moved, 2, 'V_CUR').chartFacts[1].facts).toEqual(
      [],
    );
  });

  it('syncs chart facts with the current dashboard charts', () => {
    const layout = createEmptyByodLayout({
      chartFacts: [
        { sliceId: 1, facts: [{ columnName: 'V_CUR' }] },
        { sliceId: 99, facts: [{ columnName: 'SH_V' }] },
      ],
    });

    expect(syncChartFactsWithDashboard(layout, [1, 2]).chartFacts).toEqual([
      { sliceId: 1, facts: [{ columnName: 'V_CUR' }] },
      { sliceId: 2, facts: [] },
    ]);
  });

  it('does not move entities into or out of a locked slot', () => {
    const layout = createEmptyByodLayout({
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['product'], dimension: [] },
      fieldPolicy: { axis: { access: 'readonly' } },
    });

    expect(
      moveDimensionToSlot(layout, 'market', 'axis', null).slots.axis,
    ).toEqual(['product']);
    expect(
      moveDimensionToSlot(layout, 'product', null, 'axis').slots.axis,
    ).toEqual(['product']);
  });
});

describe('developer field policy', () => {
  it('blocks apply until a developer-required slot is filled', () => {
    const empty = createEmptyByodLayout({
      enabled: true,
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['product'], dimension: [] },
      fieldPolicy: { dimension: { required: true } },
    });
    expect(canApplyByodLayout(empty)).toBe(false);

    const filled = moveDimensionToSlot(empty, 'market', 'dimension');
    expect(canApplyByodLayout(filled)).toBe(true);
  });

  it('shows a capacity hint only for limits of one or two', () => {
    expect(getDisplayedSlotLimit('echarts_timeseries_bar', 'axis')).toBe(1);
    expect(
      getDisplayedSlotLimit('echarts_timeseries_bar', 'dimension', {
        dimension: { limit: 2 },
      }),
    ).toBe(2);
    expect(getDisplayedSlotLimit('echarts_timeseries_bar', 'dimension')).toBe(
      null,
    );
    expect(
      getDisplayedSlotLimit('custom_pivot_table', 'column', {
        column: { limit: 'multiple' },
      }),
    ).toBeNull();
  });

  it('counts inherited entities toward the developer limit', () => {
    const layout = createEmptyByodLayout({
      enabled: true,
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['period'], dimension: ['market', 'product'] },
      fieldPolicy: { dimension: { limit: 1 } },
    });

    expect(validateByodLayout(layout)).toEqual(
      expect.objectContaining({
        valid: false,
        overLimitSlots: ['dimension'],
      }),
    );
  });

  it('keeps every chart entity in a locked slot when restoring a user layout', () => {
    const current = createEmptyByodLayout({
      enabled: true,
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['product'], dimension: ['market'] },
      fieldPolicy: { axis: { access: 'hidden' }, dimension: { limit: 1 } },
    });

    const restored = mergeStoredByodLayout(current, {
      vizType: 'echarts_timeseries_bar',
      slots: { axis: ['period'], dimension: ['market', 'product'] },
      groupByPeriod: true,
      showComparisonPeriod: false,
    });

    expect(restored?.slots).toEqual({
      axis: ['product'],
      dimension: ['market'],
    });
    expect(restored?.fieldPolicy.axis?.access).toBe('hidden');
  });
});
