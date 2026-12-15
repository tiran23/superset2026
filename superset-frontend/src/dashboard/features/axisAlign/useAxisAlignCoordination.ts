import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { RootState } from 'src/dashboard/types';
import {
  beginAxisAlignCollection,
  fallbackAxisAlignGroup,
  markAxisAlignChartFailed,
  reportAxisAlignMetrics,
  reportAxisAlignLayout,
} from 'src/dashboard/reducers/customizeSlice';
import { AXIS_ALIGN_TIMEOUT_MS } from './constants';
import {
  applyAxisAlignOverrides,
  applySharedGridToEchartsOptions,
  extractAxisMetrics,
  findAxisAlignGroup,
  isAxisAlignGroupDataLoading,
  isAxisAlignSupportedViz,
} from './utils';
import {
  axisAlignLog,
  dumpAxisAlignState,
  isAxisAlignDebugEnabled,
  summarizeMetricsDiff,
} from './debug';
import { AxisAlignGroupRuntime, SharedAxisSettings } from './types';

type UseAxisAlignArgs = {
  chartId: number;
  formData: any;
  chartStatus?: string | null;
  chartWidth?: number;
  chartHeight?: number;
  queriesResponse?: any[] | null;
  /** Existing postTransform from parent (composed, not replaced) */
  postTransformProps?: (props: any) => any;
};

type UseAxisAlignResult = {
  formData: any;
  isAxisAlignBlocking: boolean;
  postTransformProps?: (props: any) => any;
  groupId?: string;
  runtime?: AxisAlignGroupRuntime;
  shared?: SharedAxisSettings;
};

/**
 * Coordinates X-axis alignment for charts in a configured group.
 *
 * Value extent / effective X label style are taken from echartOptions AFTER
 * transformProps + applyCustomSettings (Others, stacks, dynamic bounds, …),
 * via a composed postTransformProps.
 */
export function useAxisAlignCoordination({
  chartId,
  formData,
  chartStatus,
  chartWidth = 0,
  chartHeight = 0,
  queriesResponse,
  postTransformProps: outerPostTransform,
}: UseAxisAlignArgs): UseAxisAlignResult {
  const dispatch = useDispatch();
  const groups = useSelector(
    (state: RootState) => state.customizeOptions.axisAlignGroups || [],
  );
  const runtimeMap = useSelector(
    (state: RootState) => state.customizeOptions.axisAlignRuntime || {},
  );
  const charts = useSelector((state: RootState) => state.charts);

  const group = useMemo(
    () => findAxisAlignGroup(groups, chartId),
    [groups, chartId],
  );
  const runtime = group ? runtimeMap[group.id] : undefined;

  const isGroupDataLoading = useMemo(
    () => isAxisAlignGroupDataLoading(group, charts),
    [group, charts],
  );

  const lastReportedKeyRef = useRef<string>('');
  const lastFailedGenRef = useRef<number | null>(null);
  const lastBeginKeyRef = useRef<string>('');

  // Keep latest values for postTransform (runs outside React render cycle)
  const ctxRef = useRef({
    group,
    runtime,
    formData,
    chartWidth,
    chartHeight,
    queriesResponse,
    chartId,
    supported: false,
  });

  const vizType = formData?.viz_type || formData?.vizType;
  const supported = isAxisAlignSupportedViz(vizType);

  ctxRef.current = {
    group,
    runtime,
    formData,
    chartWidth,
    chartHeight,
    queriesResponse,
    chartId,
    supported,
  };

  const groupId = group?.id;
  const previousWidth = useRef({ groupId, width: chartWidth });
  useEffect(() => {
    const previous = previousWidth.current;
    if (previous.groupId !== groupId || !previous.width) {
      previousWidth.current = { groupId, width: chartWidth };
      return undefined;
    }
    if (
      !groupId ||
      !supported ||
      chartWidth <= 0 ||
      previous.width === chartWidth
    ) {
      return undefined;
    }
    // Пересобираем общие параметры после завершения изменения ширины.
    const timer = window.setTimeout(() => {
      previousWidth.current = { groupId, width: chartWidth };
      dispatch(beginAxisAlignCollection({ groupId, force: true }));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [groupId, supported, chartWidth, dispatch]);

  // Expose a console helper for dashboard debugging
  useEffect(() => {
    (window as any).__axisAlignDebug = () => {
      const dump = dumpAxisAlignState({
        axisAlignGroups: groups,
        axisAlignRuntime: runtimeMap,
      });
      // eslint-disable-next-line no-console
      console.table(
        dump.map(g => ({
          id: g.id,
          name: g.name,
          status: g.status,
          charts: g.chartIds.join(','),
          reported: g.reportedIds.join(','),
          missing: g.missingIds.join(','),
          failed: (g.failedChartIds || []).join(','),
          skipped: (g.skippedChartIds || []).join(','),
          valueMinRatio: g.shared?.valueMinRatio,
        })),
      );
      dump.forEach(g => {
        // eslint-disable-next-line no-console
        console.log(`[axisAlign] group ${g.id}`, g);
        // eslint-disable-next-line no-console
        console.log(
          `[axisAlign] metrics diff`,
          summarizeMetricsDiff(g.metricsByChartId),
        );
      });
      return dump;
    };
    return () => {
      delete (window as any).__axisAlignDebug;
    };
  }, [groups, runtimeMap]);

  useEffect(() => {
    if (!group) {
      axisAlignLog('skip:not-in-group', { chartId, vizType });
      return;
    }
    if (!supported) {
      axisAlignLog('skip:unsupported-viz', {
        chartId,
        vizType,
        groupId: group.id,
      });
    }
  }, [group, supported, chartId, vizType]);

  useEffect(() => {
    if (!group || !supported) return;

    const current = runtimeMap[group.id];
    const id = Number(chartId);
    const alreadyContributed =
      Boolean(current?.metricsByChartId?.[id]) ||
      Boolean(current?.failedChartIds?.includes(id)) ||
      Boolean(current?.skippedChartIds?.includes(id));

    if (chartStatus === 'loading') {
      // Include status+generation so a later selector refresh can restart
      // collection. A stable `group:chart:loading` key blocked recompute.
      const prevStatus = current?.status ?? 'none';
      const key = `${group.id}:${chartId}:loading:${prevStatus}:${
        current?.generation ?? 0
      }`;
      if (lastBeginKeyRef.current === key) return;
      lastBeginKeyRef.current = key;

      const shouldRestart =
        !current || prevStatus !== 'collecting' || alreadyContributed;

      if (shouldRestart) {
        axisAlignLog('begin-collection', {
          chartId,
          groupId: group.id,
          chartStatus,
          force: Boolean(prevStatus === 'collecting' && alreadyContributed),
          prevStatus,
        });
        dispatch(
          beginAxisAlignCollection({
            groupId: group.id,
            force: Boolean(prevStatus === 'collecting' && alreadyContributed),
          }),
        );
        lastReportedKeyRef.current = '';
        lastFailedGenRef.current = null;
      }
      return;
    }

    if (
      (chartStatus === 'success' || chartStatus === 'rendered') &&
      (!current || current.status === 'idle')
    ) {
      const key = `${group.id}:bootstrap:${current?.generation ?? 0}`;
      if (lastBeginKeyRef.current === key) return;
      lastBeginKeyRef.current = key;
      dispatch(beginAxisAlignCollection({ groupId: group.id }));
      lastReportedKeyRef.current = '';
      lastFailedGenRef.current = null;
    }
  }, [group, supported, chartStatus, chartId, dispatch, runtimeMap]);

  useEffect(() => {
    if (!group || !runtime || runtime.status !== 'collecting') return undefined;

    const startedAt = runtime.collectingStartedAt || Date.now();
    const remaining = Math.max(
      0,
      AXIS_ALIGN_TIMEOUT_MS - (Date.now() - startedAt),
    );
    const timer = window.setTimeout(() => {
      axisAlignLog('timeout-fallback', {
        groupId: group.id,
        generation: runtime.generation,
        reported: Object.keys(runtime.metricsByChartId || {}),
      });
      dispatch(
        fallbackAxisAlignGroup({
          groupId: group.id,
          generation: runtime.generation,
        }),
      );
    }, remaining);

    return () => window.clearTimeout(timer);
  }, [group, runtime, dispatch]);

  useEffect(() => {
    if (!group || !runtime) return;
    if (runtime.status === 'ready') {
      axisAlignLog('group-ready', {
        groupId: group.id,
        shared: runtime.shared,
        metricsDiff: summarizeMetricsDiff(runtime.metricsByChartId),
      });
    }
  }, [group, runtime?.status, runtime?.generation, runtime?.shared]);

  // Failures only — success metrics come from postTransform (after applyCustomSettings)
  useEffect(() => {
    if (!group || !supported) return;
    if (!runtime || runtime.status !== 'collecting') return;
    if (chartStatus !== 'failed') return;

    if (lastFailedGenRef.current === runtime.generation) return;
    lastFailedGenRef.current = runtime.generation;
    dispatch(
      markAxisAlignChartFailed({
        groupId: group.id,
        chartId,
        generation: runtime.generation,
      }),
    );
  }, [group, supported, runtime, chartStatus, chartId, dispatch]);

  const reportFromTransformed = useCallback(
    (transformed: any, ctx: typeof ctxRef.current) => {
      if (!ctx.group || !ctx.supported) return;
      if (!ctx.runtime) return;

      const echartOptions = transformed?.echartOptions;
      // Wait until transform actually produced options (cartesian echarts charts)
      if (!echartOptions) return;

      if (ctx.runtime.status !== 'collecting') return;

      const metrics = extractAxisMetrics({
        formData: ctx.formData,
        chartWidth: transformed.width ?? ctx.chartWidth,
        chartHeight: transformed.height ?? ctx.chartHeight,
        queriesData: ctx.queriesResponse,
        echartOptions,
      });

      const key = [
        ctx.group.id,
        ctx.runtime.generation,
        ctx.chartId,
        metrics.rotate,
        metrics.fontSize,
        metrics.headerRowLimit,
        metrics.subheaderRowLimit,
        metrics.gridTop,
        metrics.gridBottom,
        metrics.dataMin,
        metrics.dataMax,
        metrics.hasNegative,
        metrics.skipped,
      ].join(':');
      if (lastReportedKeyRef.current === key) return;
      lastReportedKeyRef.current = key;

      axisAlignLog('report-metrics', {
        chartId: ctx.chartId,
        groupId: ctx.group.id,
        generation: ctx.runtime.generation,
        vizType: ctx.formData?.viz_type || ctx.formData?.vizType,
        metrics,
        gridBottom: metrics.gridBottom,
        gridTop: metrics.gridTop,
        xAxisLabel: (Array.isArray(echartOptions?.xAxis)
          ? echartOptions.xAxis[0]
          : echartOptions?.xAxis
        )?.axisLabel,
        yAxisBounds: {
          min: (Array.isArray(echartOptions?.yAxis)
            ? echartOptions.yAxis[0]
            : echartOptions?.yAxis
          )?.min,
          max: (Array.isArray(echartOptions?.yAxis)
            ? echartOptions.yAxis[0]
            : echartOptions?.yAxis
          )?.max,
        },
      });

      dispatch(
        reportAxisAlignMetrics({
          groupId: ctx.group.id,
          chartId: ctx.chartId,
          generation: ctx.runtime.generation,
          metrics,
        }),
      );
    },
    [dispatch],
  );

  const composedPostTransform = useCallback(
    (chartProps: any) => {
      let next = outerPostTransform
        ? outerPostTransform(chartProps)
        : chartProps;

      const ctx = ctxRef.current;
      const measured = next;
      // Second pass: lock identical grid chrome so X baselines match in-canvas
      if (
        ctx.runtime?.status === 'ready' &&
        ctx.runtime.shared &&
        !ctx.runtime.metricsByChartId[ctx.chartId]?.skipped &&
        ctx.formData?.orientation !== 'horizontal' &&
        next?.echartOptions
      ) {
        next = {
          ...next,
          echartOptions: applySharedGridToEchartsOptions(
            next.echartOptions,
            ctx.runtime.shared,
            { chartWidth: next.width, chartHeight: next.height },
          ),
        };
        // Замыкание привязано к поколению, чтобы старый рендер не менял новое.
        const { __axisAlignLayout: layout } = next.echartOptions;
        layout.onMeasured = (gridBottom: number) => {
          dispatch(
            reportAxisAlignLayout({
              groupId: ctx.group!.id,
              chartId: ctx.chartId,
              generation: ctx.runtime!.generation,
              gridBottom,
            }),
          );
        };
        axisAlignLog('apply-shared-grid', {
          chartId: ctx.chartId,
          gridTop: ctx.runtime.shared.gridTop,
          gridBottom: ctx.runtime.shared.gridBottom,
          width: next.width,
        });
      }

      // Defer Redux write out of the transform/render path
      queueMicrotask(() => reportFromTransformed(measured, ctx));

      return next;
    },
    [outerPostTransform, reportFromTransformed, dispatch],
  );

  if (!group || !supported) {
    return {
      formData,
      isAxisAlignBlocking: false,
      postTransformProps: outerPostTransform,
    };
  }

  const isSynced =
    runtime?.status === 'ready' &&
    Boolean(runtime.shared) &&
    !isGroupDataLoading;
  const isAxisAlignBlocking = runtime?.status !== 'fallback' && !isSynced;

  // Never reuse previous y-bounds while collecting — otherwise dataMin stays
  // at the last aligned floor instead of the new query extent.
  const formDataWithoutAlignedBounds = {
    ...formData,
    yAxisBounds: undefined,
    y_axis_bounds: undefined,
    axisAlignOriginalTruncateYAxis: Boolean(formData.truncateYAxis),
    truncateYAxis: false,
    dynamicYAxisMin: false,
    dynamicYAxisMax: false,
  };

  if (runtime?.status === 'ready' && runtime.shared && !isGroupDataLoading) {
    const localMetrics =
      runtime.metricsByChartId[Number(chartId)] ||
      extractAxisMetrics({
        formData,
        chartWidth,
        queriesData: queriesResponse,
      });
    const aligned = applyAxisAlignOverrides(
      formData,
      runtime.shared,
      localMetrics,
    );
    axisAlignLog('apply-shared', {
      chartId,
      groupId: group.id,
      shared: runtime.shared,
      localMetrics,
      overrides: {
        rotate: aligned.xAxisLabelRotation,
        fontSize: aligned.xAxisLabelFontSize,
        margin: aligned.xAxisMargin,
        headerRowLimit: aligned.headerRowLimit,
        subheaderRowLimit: aligned.subheaderRowLimit,
        gridTop: runtime.shared.gridTop,
        gridBottom: runtime.shared.gridBottom,
        showLegend: aligned.showLegend ?? aligned.show_legend,
        legendOrientation: aligned.legendOrientation,
        legendMaxHeight: aligned.legendMaxHeight,
        yAxisBounds: aligned.yAxisBounds,
        __axisAlignKey: aligned.__axisAlignKey,
      },
    });
    return {
      formData: aligned,
      isAxisAlignBlocking: false,
      postTransformProps: composedPostTransform,
      groupId: group.id,
      runtime,
      shared: runtime.shared,
    };
  }

  if (runtime?.status === 'fallback') {
    axisAlignLog('fallback-no-sync', {
      chartId,
      groupId: group.id,
      failedChartIds: runtime.failedChartIds,
      skippedChartIds: runtime.skippedChartIds,
    });
  }

  // Force SuperChart to re-transform while collecting so postTransform can
  // read echartOptions after applyCustomSettings (Others, stacks, …).
  const collectingFormData =
    runtime?.status === 'collecting' || isGroupDataLoading
      ? {
          ...formDataWithoutAlignedBounds,
          __axisAlignKey: `collecting:${runtime?.generation ?? 0}`,
        }
      : formData;

  return {
    formData: collectingFormData,
    isAxisAlignBlocking,
    postTransformProps: composedPostTransform,
    groupId: group.id,
    runtime,
    shared: runtime?.shared,
  };
}
