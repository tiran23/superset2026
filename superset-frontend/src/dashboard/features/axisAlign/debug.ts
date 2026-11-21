import { AxisAlignGroup, AxisAlignGroupRuntime, AxisMetrics } from './types';

const DEBUG_KEY = 'axis_align_debug';

export const isAxisAlignDebugEnabled = (): boolean => {
  try {
    return localStorage.getItem(DEBUG_KEY) === '1';
  } catch {
    return false;
  }
};

export const axisAlignLog = (
  event: string,
  payload?: Record<string, unknown>,
) => {
  if (!isAxisAlignDebugEnabled()) return;
  // eslint-disable-next-line no-console
  console.log(`[axisAlign] ${event}`, payload ?? '');
};

export const dumpAxisAlignState = (state: {
  axisAlignGroups?: AxisAlignGroup[];
  axisAlignRuntime?: Record<string, AxisAlignGroupRuntime>;
}) => {
  const groups = state.axisAlignGroups || [];
  const runtime = state.axisAlignRuntime || {};
  return groups.map(group => {
    const rt = runtime[group.id];
    return {
      id: group.id,
      name: group.name,
      chartIds: group.chartIds,
      status: rt?.status ?? 'missing_runtime',
      generation: rt?.generation,
      failedChartIds: rt?.failedChartIds,
      skippedChartIds: rt?.skippedChartIds,
      shared: rt?.shared,
      metricsByChartId: rt?.metricsByChartId,
      reportedIds: Object.keys(rt?.metricsByChartId || {}).map(Number),
      missingIds: group.chartIds
        .map(Number)
        .filter(
          id =>
            !(rt?.metricsByChartId || {})[id] &&
            !(rt?.skippedChartIds || []).includes(id),
        ),
    };
  });
};

export const summarizeMetricsDiff = (
  metricsByChartId: Record<number, AxisMetrics> = {},
) => {
  const entries = Object.entries(metricsByChartId).map(([id, m]) => ({
    chartId: Number(id),
    ...m,
  }));
  if (!entries.length) return null;

  return {
    charts: entries,
    diffs: {
      rotate: [...new Set(entries.map(e => e.rotate))],
      fontSize: [...new Set(entries.map(e => e.fontSize))],
      xAxisMargin: [...new Set(entries.map(e => e.xAxisMargin))],
      headerRowLimit: [...new Set(entries.map(e => e.headerRowLimit))],
      subheaderRowLimit: [...new Set(entries.map(e => e.subheaderRowLimit))],
      hasNegative: [...new Set(entries.map(e => e.hasNegative))],
      dataMin: entries.map(e => ({ chartId: e.chartId, v: e.dataMin })),
      dataMax: entries.map(e => ({ chartId: e.chartId, v: e.dataMax })),
    },
  };
};
