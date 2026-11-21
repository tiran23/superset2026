import {
  applyAxisAlignOverrides,
  applySharedGridToEchartsOptions,
  computeAlignedValueBounds,
  computeSharedAxisSettings,
  computeSharedYAxisBounds,
  estimateXLabelGridBottom,
  extractAxisMetrics,
  extractValueExtentFromEchartsOptions,
} from './utils';
import { AxisMetrics } from './types';

describe('axisAlign utils', () => {
  const baseMetrics = (overrides: Partial<AxisMetrics> = {}): AxisMetrics => ({
    rotate: 0,
    fontSize: 12,
    xAxisMargin: 0,
    maxNameLength: 10,
    useTruncate: false,
    xLabelLineCount: 1,
    headerRowLimit: 1,
    subheaderRowLimit: 0,
    gridTop: 0,
    gridBottom: 0,
    legendOutsideTop: 0,
    legendOutsideBottom: 0,
    legendOutsideLeft: 0,
    legendOutsideRight: 0,
    legendMaxHeightPct: 20,
    legendMaxWidthPct: 50,
    dataMin: 0,
    dataMax: 10,
    hasNegative: false,
    ...overrides,
  });

  it('computes worst-case shared settings and min/max ratio', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({
        rotate: 45,
        fontSize: 14,
        xAxisMargin: 4,
        headerRowLimit: 1,
        subheaderRowLimit: 0,
        dataMax: 10,
      }),
      baseMetrics({
        rotate: 90,
        fontSize: 10,
        xAxisMargin: 8,
        headerRowLimit: 2,
        subheaderRowLimit: 1,
        dataMin: -100,
        dataMax: 100,
        hasNegative: true,
      }),
      baseMetrics({
        rotate: 0,
        fontSize: 12,
        maxNameLength: 20,
        useTruncate: true,
        headerRowLimit: 0,
        subheaderRowLimit: 2,
        dataMax: 1_000_000,
      }),
    ]);

    expect(shared).toMatchObject({
      rotate: 90,
      fontSize: 10,
      xAxisMargin: 8,
      maxNameLength: 20,
      useTruncate: true,
      headerRowLimit: 2,
      subheaderRowLimit: 2,
      valueMinRatio: 1,
      forceLegendSpace: false,
    });
    expect(shared!.gridBottom).toBeGreaterThan(0);
  });

  it('forces legend reserve when any chart shows a legend', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({
        legendOutsideTop: 48,
        legendMaxHeightPct: 24,
        legendOrientation: 'top',
      }),
      baseMetrics({
        legendOutsideTop: 0,
        legendOrientation: undefined,
      }),
    ]);
    expect(shared?.forceLegendSpace).toBe(true);
    expect(shared?.legendOutsideTop).toBe(48);
    expect(shared?.legendMaxHeightPct).toBe(24);
    expect(shared?.legendOrientation).toBe('top');

    const hiddenChartForm = applyAxisAlignOverrides(
      {
        viz_type: 'echarts_timeseries',
        showLegend: 'hidden',
        legendOrientation: 'top',
        legendMaxHeight: 10,
      },
      shared!,
    );
    expect(hiddenChartForm.showLegend).toBe('reserved');
    expect(hiddenChartForm.legendMaxHeight).toBe(24);
  });

  it('does not force left/right legend space onto other charts', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({
        legendOutsideLeft: 80,
        legendMaxWidthPct: 40,
        legendOrientation: 'left',
      }),
      baseMetrics({
        legendOutsideLeft: 0,
        legendOrientation: undefined,
      }),
    ]);
    expect(shared?.forceLegendSpace).toBe(false);
    expect(shared?.legendOutsideLeft).toBe(0);
    expect(shared?.legendMaxWidthPct).toBe(0);

    const hiddenChartForm = applyAxisAlignOverrides(
      {
        viz_type: 'echarts_timeseries',
        showLegend: 'hidden',
      },
      shared!,
    );
    expect(hiddenChartForm.showLegend).toBe('hidden');
    expect(hiddenChartForm.legendMaxWidth).toBeUndefined();
  });

  it('keeps a local left/right legend when siblings reserve top/bottom space', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({
        legendOutsideTop: 48,
        legendMaxHeightPct: 24,
        legendOrientation: 'top',
      }),
      baseMetrics({
        legendOutsideLeft: 80,
        legendMaxWidthPct: 40,
        legendOrientation: 'left',
      }),
    ]);
    expect(shared?.forceLegendSpace).toBe(true);
    expect(shared?.legendOrientation).toBe('top');
    expect(shared?.legendMaxWidthPct).toBe(0);

    const leftChartForm = applyAxisAlignOverrides(
      {
        viz_type: 'echarts_timeseries',
        showLegend: 'shown',
        legendOrientation: 'left',
        legendMaxWidth: 40,
        legendMaxHeight: 10,
      },
      shared!,
    );
    expect(leftChartForm.legendOrientation).toBe('left');
    expect(leftChartForm.legendMaxWidth).toBe(40);
    expect(leftChartForm.legendMaxHeight).toBe(10);
    expect(leftChartForm.showLegend).toBe('shown');
  });

  it('ignores skipped metrics when computing shared settings', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({ skipped: true, rotate: 90, fontSize: 8 }),
      baseMetrics({ rotate: 45, fontSize: 12 }),
    ]);
    expect(shared).toMatchObject({
      rotate: 45,
      fontSize: 12,
      xAxisMargin: 0,
      maxNameLength: 10,
      useTruncate: false,
      headerRowLimit: 1,
      subheaderRowLimit: 0,
      valueMinRatio: 0,
    });
  });

  it('does not force y-bounds when every chart is all-positive', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({ dataMin: 3, dataMax: 10 }),
      baseMetrics({ dataMin: 50, dataMax: 100 }),
      baseMetrics({ dataMin: 456, dataMax: 1000 }),
    ]);
    expect(shared?.valueMinRatio).toBe(0);
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: 3, dataMax: 10 }),
        shared!.valueMinRatio,
      ),
    ).toBeUndefined();
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: 50, dataMax: 100 }),
        shared!.valueMinRatio,
      ),
    ).toBeUndefined();

    const form = applyAxisAlignOverrides(
      { viz_type: 'echarts_timeseries', yAxisBounds: [0, 1] },
      shared!,
      baseMetrics({ dataMin: 3, dataMax: 10 }),
    );
    // Leave existing / auto bounds alone — do not lock min/max to data extent.
    expect(form.yAxisBounds).toEqual([0, 1]);
    expect(form.truncateYAxis).toBeUndefined();
  });

  it('aligns value-axis min by shared |min|/max ratio only when some chart is negative', () => {
    const shared = computeSharedAxisSettings([
      baseMetrics({ dataMin: -5, dataMax: 10, hasNegative: true }),
      baseMetrics({ dataMin: 50, dataMax: 100 }),
      baseMetrics({ dataMin: 456, dataMax: 1000 }),
    ]);
    expect(shared?.valueMinRatio).toBeCloseTo(0.5);
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: -5, dataMax: 10 }),
        shared!.valueMinRatio,
      ),
    ).toEqual([-5, 10]);
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: 50, dataMax: 100 }),
        shared!.valueMinRatio,
      ),
    ).toEqual([-50, 100]);
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: 456, dataMax: 1000 }),
        shared!.valueMinRatio,
      ),
    ).toEqual([-500, 1000]);
  });

  it('shares one absolute primary Y range when syncYAxis is on', () => {
    const charts = [
      baseMetrics({ dataMin: -5, dataMax: 10, hasNegative: true }),
      baseMetrics({ dataMin: 50, dataMax: 100 }),
      baseMetrics({ dataMin: 456, dataMax: 1000 }),
    ];
    const shared = computeSharedAxisSettings(charts, { syncYAxis: true });
    expect(computeSharedYAxisBounds(charts)).toEqual([-5, 1000]);
    expect(shared).toMatchObject({
      syncYAxis: true,
      yAxisMin: -5,
      yAxisMax: 1000,
    });

    charts.forEach(metrics => {
      const form = applyAxisAlignOverrides(
        {
          viz_type: 'mixed_timeseries',
          yAxisBoundsSecondary: [0, 1],
          y_axis_bounds_secondary: [0, 1],
        },
        shared!,
        metrics,
      );
      expect(form.yAxisBounds).toEqual([-5, 1000]);
      expect(form.y_axis_bounds).toEqual([-5, 1000]);
      expect(form.yAxisBoundsSecondary).toEqual([0, 1]);
      expect(form.truncateYAxis).toBe(true);
      expect(form.dynamicYAxisMin).toBe(false);
      expect(form.dynamicYAxisMax).toBe(false);
    });
  });

  it('syncs all-positive charts to the group data extent', () => {
    const shared = computeSharedAxisSettings(
      [
        baseMetrics({ dataMin: 3.12345, dataMax: 10 }),
        baseMetrics({ dataMin: 50, dataMax: 100.98765 }),
      ],
      { syncYAxis: true },
    );
    expect(shared?.yAxisMin).toBe(3.123);
    expect(shared?.yAxisMax).toBe(100.988);
    const form = applyAxisAlignOverrides(
      { viz_type: 'echarts_timeseries' },
      shared!,
      baseMetrics({ dataMin: 3.12345, dataMax: 10 }),
    );
    expect(form.yAxisBounds).toEqual([3.123, 100.988]);
  });

  it('keeps relative zero-line alignment when syncYAxis is off', () => {
    const shared = computeSharedAxisSettings(
      [
        baseMetrics({ dataMin: -5, dataMax: 10, hasNegative: true }),
        baseMetrics({ dataMin: 50, dataMax: 100 }),
      ],
      { syncYAxis: false },
    );
    expect(shared?.syncYAxis).toBe(false);
    expect(shared?.yAxisMin).toBeUndefined();
    expect(
      applyAxisAlignOverrides(
        { viz_type: 'echarts_timeseries' },
        shared!,
        baseMetrics({ dataMin: 50, dataMax: 100 }),
      ).yAxisBounds,
    ).toEqual([-50, 100]);
  });

  it('ignores the secondary Y series when reading the value extent', () => {
    const extent = extractValueExtentFromEchartsOptions({
      series: [
        {
          type: 'line',
          yAxisIndex: 0,
          data: [
            [0, 10],
            [1, 20],
          ],
        },
        {
          type: 'bar',
          yAxisIndex: 1,
          data: [
            [0, 1000],
            [1, -500],
          ],
        },
      ],
    });
    expect(extent).toEqual({ dataMin: 10, dataMax: 20, hasNegative: false });
  });

  it('rounds aligned min/max to 3 decimal places without clipping data', () => {
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: 0, dataMax: 10.123456789 }),
        0.5,
      ),
    ).toEqual([-5.062, 10.124]);
    expect(
      computeAlignedValueBounds(
        baseMetrics({ dataMin: -1.234567, dataMax: 2 }),
        0.6172835,
      ),
    ).toEqual([-1.235, 2]);
  });

  it('applies shared overrides including header/subheader row limits', () => {
    const shared = {
      rotate: 90,
      fontSize: 10,
      xAxisMargin: 8,
      maxNameLength: 15,
      useTruncate: true,
      headerRowLimit: 2,
      subheaderRowLimit: 1,
      gridTop: 12,
      gridBottom: 64,
      legendOutsideTop: 0,
      legendOutsideBottom: 0,
      legendOutsideLeft: 0,
      legendOutsideRight: 0,
      legendMaxHeightPct: 20,
      legendMaxWidthPct: 50,
      forceLegendSpace: false,
      valueMinRatio: 0.25,
    };
    const next = applyAxisAlignOverrides(
      {
        viz_type: 'echarts_timeseries',
        xAxisAutoScale: true,
        xAxisLabelRotation: 0,
        headerRowLimit: 1,
        subheaderRowLimit: 0,
      },
      shared,
      baseMetrics({ dataMin: -5, dataMax: 20, hasNegative: true }),
    );

    expect(next.xAxisAutoScale).toBe(false);
    expect(next.xAxisLabelRotation).toBe(90);
    expect(next.xAxisLabelFontSize).toBe(10);
    expect(next.headerRowLimit).toBe(2);
    expect(next.subheaderRowLimit).toBe(1);
    expect(next.yAxisBounds).toEqual([-5, 20]);
    expect(next.y_axis_bounds).toEqual([-5, 20]);
    expect(next.__axisAlignKey).toContain('90:10');
  });

  it('reserves subheader rows when metrics show in subheader even if limit is 0', () => {
    const metrics = extractAxisMetrics({
      formData: {
        viz_type: 'echarts_timeseries',
        subheaderRowLimit: 0,
        showHeaderMetrics: 'showInSubheader',
      },
      chartWidth: 400,
      queriesData: [],
    });
    expect(metrics.subheaderRowLimit).toBe(1);
  });

  it('skips horizontal charts in metrics extraction', () => {
    const metrics = extractAxisMetrics({
      formData: {
        viz_type: 'echarts_timeseries',
        orientation: 'horizontal',
      },
      chartWidth: 400,
      queriesData: [],
    });
    expect(metrics.skipped).toBe(true);
    expect(metrics.skipReason).toBe('horizontal');
  });

  it('reads Others negatives from final echartOptions', () => {
    const metrics = extractAxisMetrics({
      formData: {
        viz_type: 'echarts_timeseries_bar',
        xAxisLabelRotation: 0,
        xAxisLabelFontSize: 12,
      },
      chartWidth: 400,
      echartOptions: {
        xAxis: { axisLabel: { rotate: 45, fontSize: 10, margin: 6 } },
        yAxis: { type: 'value' },
        series: [
          { type: 'bar', data: [['a', 10], ['b', 20]] },
          { type: 'bar', name: 'Others', data: [['a', -5], ['b', null]] },
        ],
      },
    });

    expect(metrics.skipped).toBeFalsy();
    expect(metrics.hasNegative).toBe(true);
    expect(metrics.dataMin).toBe(-5);
    expect(metrics.dataMax).toBe(20);
    expect(metrics.rotate).toBe(45);
    expect(metrics.fontSize).toBe(10);
  });

  it('uses stacked category sums for value extent (not per-segment min/max)', () => {
    const metrics = extractAxisMetrics({
      formData: {
        viz_type: 'bar-custom-stack',
        xAxisLabelRotation: 0,
        xAxisLabelFontSize: 12,
      },
      chartWidth: 400,
      echartOptions: {
        xAxis: { axisLabel: { rotate: 0, fontSize: 12 } },
        yAxis: { type: 'value' },
        series: [
          {
            type: 'bar',
            stack: 'stack',
            data: [
              ['a', 10],
              ['b', 5],
            ],
          },
          {
            type: 'bar',
            stack: 'stack',
            data: [
              ['a', 20],
              ['b', 15],
            ],
          },
          {
            type: 'bar',
            stack: 'stack',
            data: [
              ['a', -5],
              ['b', -2],
            ],
          },
        ],
      },
    });

    expect(metrics.skipped).toBeFalsy();
    expect(metrics.hasNegative).toBe(true);
    // Visible top = max positive stack (10+20=30), not max segment (20).
    // computeDynamicYAxisMax may nice-ceil; lower bound is the true stack top.
    expect(metrics.dataMax).toBeGreaterThanOrEqual(30);
    // Visible bottom = min negative stack (-5), with dynamic min padding.
    expect(metrics.dataMin).toBeLessThanOrEqual(-5);
    // Per-segment max would be 20 and would clip the stack — must not regress.
    expect(metrics.dataMax).toBeGreaterThan(20);

    const bounds = computeAlignedValueBounds(metrics, 0.5);
    expect(bounds).toBeDefined();
    expect(bounds![1]).toBeGreaterThanOrEqual(30);
  });

  it('keeps local Y-label gutters when containLabel is turned off', () => {
    const shared = computeSharedAxisSettings([baseMetrics()])!;
    const patched = applySharedGridToEchartsOptions(
      {
        grid: { containLabel: true, left: 0, right: 0, top: 8, bottom: 24 },
        yAxis: {
          min: -500000,
          max: 1000000,
          axisLabel: { fontSize: 12, margin: 8 },
        },
      },
      shared,
    );

    expect(patched.grid.containLabel).toBe(false);
    expect(patched.grid.left).toBeGreaterThan(40);
    expect(patched.grid.right).toBe(0);
  });

  it('does not shrink an already-large local left inset', () => {
    const shared = computeSharedAxisSettings([baseMetrics()])!;
    const patched = applySharedGridToEchartsOptions(
      {
        grid: { containLabel: true, left: 180, right: 12, top: 8, bottom: 24 },
        yAxis: { min: 0, max: 10, axisLabel: { fontSize: 12 } },
      },
      shared,
    );

    expect(patched.grid.left).toBe(180);
    expect(patched.grid.right).toBeGreaterThanOrEqual(12);
  });

  it('reserves the right gutter for a right-hand Y axis only', () => {
    const shared = computeSharedAxisSettings([baseMetrics()])!;
    const patched = applySharedGridToEchartsOptions(
      {
        grid: { containLabel: true, left: 0, right: 0 },
        yAxis: [
          { show: false },
          {
            position: 'right',
            min: 1000,
            max: 999999,
            axisLabel: { fontSize: 12, margin: 8 },
          },
        ],
      },
      shared,
    );

    expect(patched.grid.left).toBe(0);
    expect(patched.grid.right).toBeGreaterThan(40);
  });

  it('reserves grid.bottom for wrapped X labels (3 lines)', () => {
    const oneLine = estimateXLabelGridBottom(0, 12, 10, 0, 400, 1);
    const threeLines = estimateXLabelGridBottom(0, 12, 10, 0, 400, 3);
    expect(threeLines).toBeGreaterThan(oneLine * 2);
    expect(threeLines).toBeGreaterThanOrEqual(Math.ceil(12 * 1.25 * 3 + 8));
  });
});
