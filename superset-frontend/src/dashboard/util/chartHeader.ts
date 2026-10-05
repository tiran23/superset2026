/**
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
// Сборка заголовка/подзаголовка графика. Чистые функции без React: при выгрузке
// дашборда в Excel компоненты неактивных табов размонтированы.
import { FACT_STAR, t } from '@superset-ui/core';
import { findPeriodMappingOption } from 'src/components/Chart/factsUtils/simpleHelpers';

export const SHOW_IN_HEADER = 'showInHeader';
export const SHOW_IN_SUBHEADER = 'showInSubheader';
// продукт и рынок в этих режимах выводятся только значениями, без подписи «Продукт:»
const NO_LABEL_MODES = {
  [SHOW_IN_HEADER]: 'showInHeaderNoLabel',
  [SHOW_IN_SUBHEADER]: 'showInSubheaderNoLabel',
};
export const PERIOD_PLACEHOLDER = '…';
const PERIOD_SOURCE_MAPPING = 'mapping';
const MAPPING_MODE_ALIAS_WITH_LAST_PERIOD = 'aliasWithLastPeriod';

const PERIOD_LABELS: Record<string, string> = {
  last_month: 'Last month',
  last_2_month: 'Last 2 months',
  last_3_month: 'Last 3 months',
  last_6_month: 'Last 6 months',
  last_12_month: 'Last 12 months',
  last_week: 'Last week',
  last_4_week: 'Last 4 weeks',
  last_5_week: 'Last 5 weeks',
  last_8_week: 'Last 8 weeks',
  last_9_week: 'Last 9 weeks',
  last_12_week: 'Last 12 weeks',
  last_13_week: 'Last 13 weeks',
  last_26_week: 'Last 26 weeks',
  last_52_week: 'Last 52 weeks',
  YTD_month: 'YTD',
  YTD_week: 'YTD',
  analogous_period_last_year: 'Analogous period of last year',
  previous_period: 'Previous period',
};

type SelectedPeriod = {
  value?: string;
  type?: string;
  label?: string;
};

export interface ChartHeaderInput {
  formData: Record<string, any>;
  sliceName?: string;
  queriesResponse?: any[];
  // false — при выгрузке: вместо плейсхолдера «…» показываем текст селектора
  placeholder?: boolean;
}

function formatLabeledList(
  prefixKey: string,
  labels?: string[],
  withLabel = true,
) {
  const filtered = (labels || [])
    .filter(Boolean)
    // |-| технический разделитель уровней иерархии заменяется на пробел
    .map(label =>
      typeof label === 'string' ? label.split('|-|').join(' ') : label,
    );
  if (!filtered.length) return null;
  const list = filtered.join(', ');
  return withLabel ? `${t(prefixKey)}: ${list}` : list;
}

export function getMetricNames(
  formData: Record<string, any>,
  queriesResponse?: any[],
): string[] {
  let metrics: (string | undefined)[] = [];
  if (formData?.metric) {
    metrics.push(formData.metric.column?.column_name);
  }
  if (formData?.metrics) {
    metrics = [
      ...metrics,
      ...formData.metrics.map((metric: any) => metric?.column?.column_name),
    ];
  }
  if (formData?.metrics_b) {
    metrics = [
      ...metrics,
      ...formData.metrics_b.map((metric: any) => metric?.column?.column_name),
    ];
  }
  if (formData?.size) {
    metrics.push(formData.size.column?.column_name);
  }

  if (metrics.length > 0) {
    const externalCodes = formData?.customizeOptions?.externalCodes || [];
    const estimatedFacts = new Set<string>(
      (queriesResponse || []).flatMap(
        (result: any) => result?.estimatedFacts || [],
      ),
    );
    return metrics
      .map(name => {
        const label = externalCodes.find(
          (code: any) => code.ext_code === name,
        )?.sdesc_ru;
        if (!label) return label;
        return name && estimatedFacts.has(name)
          ? `${label}${FACT_STAR}`
          : label;
      })
      .filter(Boolean);
  }
  return metrics.filter(Boolean) as string[];
}

export function getLastAvailablePeriod(formData: Record<string, any>) {
  const periods = formData?.selectors?.selectors?.period?.availablePeriods;
  if (!periods?.length) return null;
  const last = periods[periods.length - 1];
  if (last.includes('W')) {
    const [year, week] = last.split('W');
    return `W ${year} ${week}`;
  }
  if (last.includes('-')) {
    const [year, month] = last.split('-');
    return `M ${year} ${month}`;
  }
  return last;
}

function getPeriodDisplay(selected?: SelectedPeriod) {
  const periodValue = selected?.value;
  if (!periodValue || periodValue === 'No selector') return null;
  const selectorLabel =
    selected?.label && selected.label !== 'No selector' ? selected.label : null;
  if (selected?.type === 'Custom' || periodValue.includes(':')) {
    return selectorLabel ?? periodValue;
  }
  // Подпись берём из селектора; словарь — запасной вариант, когда метки нет
  // (например, для фиксированных периодов графика)
  return (
    selectorLabel ??
    (PERIOD_LABELS[periodValue] ? t(PERIOD_LABELS[periodValue]) : periodValue)
  );
}

function getMappingPeriodDisplay({ formData }: ChartHeaderInput) {
  const {
    selectedPeriod,
    selectedComparisonPeriod,
    headerPeriodMappingMode,
    customizeOptions,
  } = formData ?? {};

  const mapping = customizeOptions?.periodNameMapping;
  if (!mapping?.length) return null;

  const isCustom = (period?: SelectedPeriod) =>
    period?.type === 'Custom' || period?.value?.includes(':');
  const isCustomPeriod = isCustom(selectedPeriod);
  const periodValue = isCustomPeriod ? 'custom' : selectedPeriod?.value || '';
  const comparisonValue =
    !selectedComparisonPeriod?.value ||
    selectedComparisonPeriod.value === 'No selector'
      ? 'analogous_period_last_year'
      : isCustom(selectedComparisonPeriod)
        ? 'custom'
        : selectedComparisonPeriod.value;

  const option = findPeriodMappingOption(
    mapping,
    periodValue,
    comparisonValue,
    'current',
  );
  if (!option) return null;

  const selectedLabel =
    selectedPeriod?.label && selectedPeriod.label !== 'No selector'
      ? selectedPeriod.label
      : null;
  const displayText = option.alias || selectedLabel;
  if (!displayText) return null;

  // Для кастомного периода последний доступный период не добавляем: показываем только алиас
  if (
    headerPeriodMappingMode === MAPPING_MODE_ALIAS_WITH_LAST_PERIOD &&
    !isCustomPeriod
  ) {
    const lastPeriod = getLastAvailablePeriod(formData);
    return lastPeriod ? `${displayText} - ${lastPeriod}` : displayText;
  }
  return displayText;
}

function getHeaderPeriodDisplay(
  variant: 'current' | 'comparison',
  selected: SelectedPeriod | undefined,
  input: ChartHeaderInput,
) {
  const { formData, queriesResponse, placeholder = true } = input;
  const { headerPeriodSource, customizeOptions } = formData ?? {};
  // NIQ-1014: источник «из меппинга» действует только на период,
  // период сравнения всегда отображается из селектора
  if (variant === 'current' && headerPeriodSource === PERIOD_SOURCE_MAPPING) {
    const isReady =
      customizeOptions?.periodNameMappingLoaded && queriesResponse?.length;
    if (!isReady && placeholder) {
      return PERIOD_PLACEHOLDER;
    }
    const fromMapping = getMappingPeriodDisplay(input);
    if (fromMapping) return fromMapping;
  }
  return getPeriodDisplay(selected);
}

function buildParts(
  mode: typeof SHOW_IN_HEADER | typeof SHOW_IN_SUBHEADER,
  metrics: string[],
  input: ChartHeaderInput,
): string[] {
  const { formData } = input;
  const {
    showHeaderMetrics,
    showHeaderMarket,
    showHeader100Market,
    showHeaderProduct,
    showHeader100Product,
    showHeaderPeriod,
    showHeaderComparisonPeriod,
    selectedPeriod,
    selectedComparisonPeriod,
    selectedMarketLabels,
    selected100MarketLabels,
    selectedProductLabels,
    selected100ProductLabels,
  } = formData ?? {};

  const parts: string[] = [];
  if (showHeaderMetrics === mode && metrics.length) {
    parts.push(metrics.join('; '));
  }

  const selectorSegment = (
    setting: string | undefined,
    prefixKey: string,
    selectedLabels?: string[],
  ) => {
    if (setting === mode) return formatLabeledList(prefixKey, selectedLabels);
    if (setting === NO_LABEL_MODES[mode]) {
      return formatLabeledList(prefixKey, selectedLabels, false);
    }
    return null;
  };

  const factsSegments = [
    selectorSegment(showHeaderMarket, 'Market', selectedMarketLabels),
    selectorSegment(
      showHeader100Market,
      '100% Market',
      selected100MarketLabels,
    ),
    selectorSegment(showHeaderProduct, 'Product', selectedProductLabels),
    selectorSegment(
      showHeader100Product,
      '100% Product',
      selected100ProductLabels,
    ),
  ].filter(Boolean) as string[];
  if (factsSegments.length) parts.push(factsSegments.join('; '));

  const periodDisplay =
    showHeaderPeriod === mode
      ? getHeaderPeriodDisplay('current', selectedPeriod, input)
      : null;
  const comparisonDisplay =
    showHeaderComparisonPeriod === mode
      ? getHeaderPeriodDisplay('comparison', selectedComparisonPeriod, input)
      : null;

  if (
    periodDisplay === PERIOD_PLACEHOLDER &&
    comparisonDisplay === PERIOD_PLACEHOLDER
  ) {
    parts.push(PERIOD_PLACEHOLDER);
  } else if (periodDisplay && comparisonDisplay) {
    parts.push(`${periodDisplay} vs ${comparisonDisplay}`);
  } else if (periodDisplay) {
    parts.push(periodDisplay);
  } else if (comparisonDisplay) {
    parts.push(comparisonDisplay);
  }

  return parts;
}

export function buildHeaderText(
  metrics: string[],
  input: ChartHeaderInput,
): string {
  const { formData, sliceName } = input;
  const nameParts = formData?.hideHeader ? [] : [sliceName ?? ''];
  return [...nameParts, ...buildParts(SHOW_IN_HEADER, metrics, input)]
    .filter(Boolean)
    .join('; ');
}

export function buildSubheaderRows(
  metrics: string[],
  input: ChartHeaderInput,
): string[] {
  return buildParts(SHOW_IN_SUBHEADER, metrics, input);
}
