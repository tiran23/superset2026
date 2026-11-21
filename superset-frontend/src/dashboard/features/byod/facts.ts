import { ByodFact } from './types';

export const getFactColumnName = (metric: unknown): string | null => {
  if (typeof metric === 'string' && metric) {
    return metric;
  }

  if (!metric || typeof metric !== 'object') {
    return null;
  }

  const typed = metric as {
    column?: { column_name?: string };
    sqlExpression?: string;
    label?: string;
  };

  return typed.column?.column_name || typed.sqlExpression || typed.label || null;
};

export const toByodFact = (metric: unknown): ByodFact | null => {
  const columnName = getFactColumnName(metric);
  if (!columnName) {
    return null;
  }

  const label =
    typeof metric === 'object' && metric
      ? (metric as { label?: string }).label
      : undefined;

  return {
    columnName,
    label,
    metric,
  };
};

export const createMetricFromFact = (fact: ByodFact): unknown => {
  if (fact.metric) {
    return fact.metric;
  }

  return {
    aggregate: 'SUM',
    column: {
      column_name: fact.columnName,
    },
    expressionType: 'SIMPLE',
    hasCustomLabel: Boolean(fact.label),
    label: fact.label || fact.columnName,
    optionName: `metric_${fact.columnName}`,
    sqlExpression: null,
  };
};

export const getFactIdentity = (fact: ByodFact): string => fact.columnName;
