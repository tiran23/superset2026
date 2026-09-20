/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/* eslint-disable camelcase */
import {
  selectorLabel,
  selectorType,
} from 'src/dashboard/components/nativeFilters/constants';
import {
  AdhocFilter,
  isQueryFormMetric,
  QueryObject,
  QueryObjectFilterClause,
} from './types';
import {
  QueryFieldAliases,
  QueryFormData,
  QueryFormMetric,
} from './types/QueryFormData';
import processFilters from './processFilters';
import extractExtras from './extractExtras';
import extractQueryFields from './extractQueryFields';
import { overrideExtraFormData } from './processExtraFormData';
import { isDefined } from '../utils';
import { injectMeric } from './injectGropMetrics';
import { injectFactSortMetric } from './injectFactSortMetric';
import { applyHundredPercentSelectorFallback } from './applyHundredPercentSelectorFallback';

/**
 * Build the common segments of all query objects (e.g. the granularity field derived from
 * SQLAlchemy). The segments specific to each viz type is constructed in the
 * buildQuery method for each viz type (see `wordcloud/buildQuery.ts` for an example).
 * Note the type of the formData argument passed in here is the type of the formData for a
 * specific viz, which is a subtype of the generic formData shared among all viz types.
 */
export default function buildQueryObject<T extends QueryFormData>(
  formData: T,
  queryFields?: QueryFieldAliases,
): QueryObject {
  const {
    annotation_layers = [],
    extra_form_data,
    time_range,
    since,
    until,
    row_limit,
    row_offset,
    order_desc,
    limit,
    timeseries_limit_metric,
    granularity,
    url_params = {},
    custom_params = {},
    series_columns,
    series_limit,
    series_limit_metric,
    selectedPeriod = 'No selector',
    selectedMarket = ['No selector'],
    selectedFact = 'No selector',
    selectedProducts = ['No selector'],
    customSelectedProducts = ['No selector'],
    selectedComparisonPeriod = 'No selector',
    selected100Markets = ['No selector'],
    selected100Products = ['No selector'],
    customSelected100Products = ['No selector'],

    rlsRestrictions = {},

    korusExportInfo = {},

    basicSelectedProducts = ['No selector'],
    basicSelected100Products = ['No selector'],

    group_by_period = false,
    use_comparison_period_prev = false,
    use_fixed_periods = false,
    fixed_weekly_period = 'last_week',
    fixed_monthly_period = 'last_month',
    fixed_comparison_period = 'none',
    periodType,

    ...residualFormData
  } = formData;

  const {
    selectedMarket: resolvedSelectedMarket,
    selectedProducts: resolvedSelectedProducts,
    customSelectedProducts: resolvedCustomSelectedProducts,
    basicSelectedProducts: resolvedBasicSelectedProducts,
  } = applyHundredPercentSelectorFallback({
    selectedMarket,
    selectedProducts,
    selected100Markets,
    selected100Products,
    basicSelectedProducts,
    basicSelected100Products,
    customSelectedProducts,
    customSelected100Products,
  });

  const {
    adhoc_filters: appendAdhocFilters = [],
    filters: appendFilters = [],
    custom_form_data = {},
    ...overrides
  } = extra_form_data || {};

  const numericRowLimit = Number(row_limit);
  const numericRowOffset = Number(row_offset);
  const { metrics, columns, orderby } = extractQueryFields(
    residualFormData,
    queryFields,
  );

  // collect all filters for conversion to simple filters/freeform clauses
  const extras = extractExtras(formData);
  const { filters: extraFilters } = extras;
  const filterFormData: {
    filters: QueryObjectFilterClause[];
    adhoc_filters: AdhocFilter[];
  } = {
    filters: [...extraFilters, ...appendFilters],
    adhoc_filters: [...(formData.adhoc_filters || []), ...appendAdhocFilters],
  };
  const extrasAndfilters = processFilters({
    ...formData,
    ...extras,
    ...filterFormData,
  });
  const normalizeSeriesLimitMetric = (metric: QueryFormMetric | undefined) => {
    if (isQueryFormMetric(metric)) {
      return metric;
    }
    return undefined;
  };

  let queryObject: QueryObject = {
    // fallback `null` to `undefined` so they won't be sent to the backend
    // (JSON.stringify will ignore `undefined`.)
    time_range: time_range || undefined,
    since: since || undefined,
    until: until || undefined,
    granularity: granularity || undefined,
    ...extras,
    ...extrasAndfilters,
    columns,
    // добавляем группирующие метрики в зависимости от настроек пользователя нужно для дашборда 6.4
    metrics: injectFactSortMetric({
      metrics: injectMeric({ metrics, formData }),
      formData,
    }),
    orderby,
    annotation_layers,
    row_limit:
      row_limit == null || Number.isNaN(numericRowLimit)
        ? undefined
        : numericRowLimit,
    row_offset:
      row_offset == null || Number.isNaN(numericRowOffset)
        ? undefined
        : numericRowOffset,
    series_columns,
    series_limit: series_limit ?? (isDefined(limit) ? Number(limit) : 0),
    series_limit_metric:
      normalizeSeriesLimitMetric(series_limit_metric) ??
      timeseries_limit_metric ??
      undefined,
    order_desc: typeof order_desc === 'undefined' ? true : order_desc,
    url_params: url_params || undefined,
    custom_params,
    selectors: [
      {
        label_selector: selectorLabel.period,
        selected_period: selectedPeriod.value,
        period_selector_type: selectedPeriod.type,
        type_selector: selectorType.period,
      },
      {
        label_selector: selectorLabel.market,
        type_selector: selectorType.market,
        selected_markets: resolvedSelectedMarket,
      },
      {
        label_selector: selectorLabel.product,
        type_selector: selectorType.product,
        selected_products: resolvedSelectedProducts,
        custom_selected_products: resolvedCustomSelectedProducts,
        basic_selected_products: resolvedBasicSelectedProducts,
      },

      {
        label_selector: selectorLabel.marketAll,
        type_selector: selectorType.marketAll,
        selected_markets_100: selected100Markets,
      },
      {
        label_selector: selectorLabel.productAll,
        type_selector: selectorType.productAll,
        selected_products_100: selected100Products,
        custom_selected_products_100: customSelected100Products,
        basic_selected_products_100: basicSelected100Products,
      },
      {
        label_selector: selectorLabel.comparisonPeriod,
        type_selector: 'Comparison Period',
        selected_comparison_period: selectedComparisonPeriod.value,
        comparison_period_selector_type: selectedComparisonPeriod.type,
      },

      {
        label_selector: 'Факт',
        type_selector: 'Fact',
        selected_fact: selectedFact,
      },
    ],
    rls_restriction: rlsRestrictions,
    korus_export_info: korusExportInfo,
    group_by_period,
    use_comparison_period_prev,
    fixed_period: use_fixed_periods
      ? {
        enabled: true,
        period_type: periodType,
        weekly: fixed_weekly_period,
        monthly: fixed_monthly_period,
        comparison: fixed_comparison_period,
        }
      : undefined,
  };

  // override extra form data used by native and cross filters
  queryObject = overrideExtraFormData(queryObject, overrides);

  return { ...queryObject, custom_form_data };
}
