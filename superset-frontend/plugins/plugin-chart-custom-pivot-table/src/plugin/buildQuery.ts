import {
  AdhocColumn,
  buildQueryContext,
  ensureIsArray,
  isPhysicalColumn,
  QueryFormColumn,
  QueryFormOrderBy,
} from '@superset-ui/core';
import { PivotTableQueryFormData } from '../types';
import { getPeriodSelector } from '../viz/utils';

export default function buildQuery(formData: PivotTableQueryFormData) {
  const { groupbyColumns = [], groupbyRows = [], extra_form_data } = formData;
  const time_grain_sqla =
    extra_form_data?.time_grain_sqla || formData.time_grain_sqla;

  const columns = Array.from(
    new Set([
      ...ensureIsArray<QueryFormColumn>(groupbyColumns),
      ...ensureIsArray<QueryFormColumn>(groupbyRows),
    ]),
  ).map(col => {
    if (
      isPhysicalColumn(col) &&
      time_grain_sqla &&
      (formData?.temporal_columns_lookup?.[col] ||
        formData.granularity_sqla === col)
    ) {
      return {
        timeGrain: time_grain_sqla,
        columnType: 'BASE_AXIS',
        sqlExpression: col,
        label: col,
        expressionType: 'SQL',
      } as AdhocColumn;
    }
    return col;
  });

  return buildQueryContext(formData, baseQueryObject => {
    const { series_limit_metric, metrics, order_desc } = baseQueryObject;
    let orderBy: QueryFormOrderBy[] | undefined;
    if (series_limit_metric) {
      orderBy = [[series_limit_metric, !order_desc]];
    } else if (Array.isArray(metrics) && metrics[0]) {
      orderBy = [[metrics[0], !order_desc]];
    }

    const queries = formData.useTwoQueries
      ? [
          {
            ...baseQueryObject,
            orderby: orderBy,
            columns,
          },
          {
            ...baseQueryObject,
            orderby: orderBy,
            columns,
            selectors: Array.isArray(baseQueryObject.selectors)
              ? baseQueryObject.selectors.map(selector => {
                  if (selector.type_selector === 'Period') {
                    return getPeriodSelector(formData, selector);
                  }
                  return selector;
                })
              : undefined,
          },
        ]
      : [
          {
            ...baseQueryObject,
            orderby: orderBy,
            columns,
          },
        ];
    return queries;
  });
}
