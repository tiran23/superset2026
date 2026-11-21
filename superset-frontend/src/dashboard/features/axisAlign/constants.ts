/** Viz types that participate in X-axis alignment (v1) */
export const AXIS_ALIGN_SUPPORTED_VIZ_TYPES = new Set([
  'echarts_timeseries',
  'echarts_timeseries_bar',
  'echarts_timeseries_bar_multiple',
  'echarts_timeseries_line',
  'echarts_timeseries_scatter',
  'echarts_timeseries_smooth',
  'echarts_timeseries_step',
  'mixed_timeseries',
  'bar-custom-stack',
  'bubble-custom',
]);

/** Max wait for sibling charts before rendering without sync */
export const AXIS_ALIGN_TIMEOUT_MS = 5000;

export const AXIS_ALIGN_SELECTOR_TYPE = 'axis_align';
