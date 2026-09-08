import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { Slice } from 'src/dashboard/types';

export type DashboardBiFactRow = Omit<
  ExternalCode,
  'ext_code' | 'id' | 'calc_rule_sql_parsed' | 'calc_rule_ecode'
>;

export type StringRecord = Record<string, unknown>;
export type SlicesById = Record<string | number, Slice>;

interface IMetricColumn {
  column_name?: string;
}

interface IMetricLike {
  label?: string;
  metric_name?: string;
  optionName?: string;
  column?: IMetricColumn;
}

interface IColumnLike {
  label?: string;
  column_name?: string;
}

// декларативные списки полей для фактов
// (все возможные, в том числе Bubble и Mixed charts)
export const METRIC_FIELDS = [
  'metric',
  'size',
  'x',
  'y',
  'dotted_x_axis',
  'dotted_y_axis',
] as const;

export const METRIC_ARRAY_FIELDS = [
  'metrics',
  'metrics_b',
  'metricsB',
] as const;

export const COLUMN_ARRAY_FIELDS = [
  'columns',
  'groupby',
  'groupby_b',
  'groupbyB',
  'all_columns',
  'entity',
  'series',
] as const;

type MetricField = (typeof METRIC_FIELDS)[number];
type MetricArrayField = (typeof METRIC_ARRAY_FIELDS)[number];
type ColumnArrayField = (typeof COLUMN_ARRAY_FIELDS)[number];

type MetricFields = {
  [K in MetricField]?: string | IMetricLike;
};
type MetricArrayFields = {
  [K in MetricArrayField]?: Array<string | IMetricLike>;
};
type ColumnArrayFields = {
  [K in ColumnArrayField]?: Array<string | IColumnLike>;
};

export interface IDashboardFormData
  extends MetricFields,
    MetricArrayFields,
    ColumnArrayFields {}

export interface IShowTabs {
  showAboutDashboards?: boolean;
  showBiFactsList?: boolean;
}
