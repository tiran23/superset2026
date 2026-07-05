import { Slice } from 'src/dashboard/types';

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

export interface IDashboardFormData {
  metric?: string | IMetricLike;
  size?: string | IMetricLike;
  metrics?: Array<string | IMetricLike>;
  metrics_b?: Array<string | IMetricLike>;
  columns?: Array<string | IColumnLike>;
  groupby?: Array<string | IColumnLike>;
  all_columns?: Array<string | IColumnLike>;
}
