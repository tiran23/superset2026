export type ByodDimension = 'market' | 'product' | 'period' | 'fact';

export type ByodSlot =
  | 'row'
  | 'column'
  | 'axis'
  | 'axis2'
  | 'dimension'
  | 'dimensionB'
  | 'entity'
  | 'series';

export const BYOD_SELECTOR_TYPE = 'byod_layout';

export const BYOD_VIZ_TYPES_WAVE_1 = [
  'custom_pivot_table',
  'echarts_timeseries_bar',
  'echarts_timeseries_line',
] as const;

export const BYOD_VIZ_TYPES_WAVE_2 = ['table', 'bar-custom-stack'] as const;

export const BYOD_VIZ_TYPES_WAVE_3 = [
  'bubble-custom',
  'mixed_timeseries',
] as const;

export const BYOD_VIZ_TYPES = [
  ...BYOD_VIZ_TYPES_WAVE_1,
  ...BYOD_VIZ_TYPES_WAVE_2,
  ...BYOD_VIZ_TYPES_WAVE_3,
] as const;

export type ByodSupportedVizType = (typeof BYOD_VIZ_TYPES)[number];

export interface ByodAdhocColumn {
  label: string;
  sqlExpression: string;
  expressionType: 'SQL';
}

export interface ByodFact {
  columnName: string;
  label?: string;
  metric?: unknown;
}

export interface ByodChartFacts {
  sliceId: number;
  facts: ByodFact[];
}

export interface ByodLayoutState {
  enabled: boolean;
  vizType: string;
  slots: Partial<Record<ByodSlot, ByodDimension[]>>;
  groupByPeriod: boolean;
  showComparisonPeriod: boolean;
  chartFacts: ByodChartFacts[];
}

export interface ByodChartSource {
  sliceId: number;
  formData: Record<string, any>;
}

export type ByodLayoutValidationError =
  | 'empty_chart_facts'
  | 'duplicate_facts'
  | 'missing_required_slots';

export interface ByodLayoutValidation {
  valid: boolean;
  errors: ByodLayoutValidationError[];
  duplicateColumnNames: string[];
  emptySliceIds: number[];
  missingRequiredSlots: ByodSlot[];
}
