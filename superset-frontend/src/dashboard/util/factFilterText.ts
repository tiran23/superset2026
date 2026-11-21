import { t } from '@superset-ui/core';
import { Comparator } from '@superset-ui/chart-controls';
import { findPeriodMappingOption } from 'src/components/Chart/factsUtils/simpleHelpers';
import type {
  ConditionType,
  FactFilter,
  FactFilters,
  PeriodNameMappingOption,
} from 'src/dashboard/reducers/customizeSlice';

export interface FactFilterTextInput {
  factFilters?: FactFilters;
  periodNameMapping?: PeriodNameMappingOption[];
  selectors?: Record<string, any>;
}

const OPERATOR_TEXT: Record<string, string> = {
  [Comparator.GreaterThan]: '>',
  [Comparator.LessThan]: '<',
  [Comparator.GreaterOrEqual]: '>=',
  [Comparator.LessOrEqual]: '<=',
  [Comparator.Equal]: '=',
  [Comparator.NotEqual]: '≠',
};

const RANGE_TEXT: Record<string, [string, string]> = {
  [Comparator.Between]: ['>', '<'],
  [Comparator.BetweenOrEqual]: ['>=', '<='],
  [Comparator.BetweenOrLeftEqual]: ['>=', '<'],
  [Comparator.BetweenOrRightEqual]: ['>', '<='],
};

const conjunction = (condition: ConditionType) =>
  condition === 'or' ? 'или' : 'и';

function formatCondition({
  operator = Comparator.None,
  targetValue = 0,
  targetValueLeft = 0,
  targetValueRight = 0,
}: FactFilter['filterValue']) {
  if (RANGE_TEXT[operator]) {
    const [left, right] = RANGE_TEXT[operator];
    return `${left} ${targetValueLeft} и ${right} ${targetValueRight}`;
  }
  return OPERATOR_TEXT[operator] && `${OPERATOR_TEXT[operator]} ${targetValue}`;
}

function formatList(
  items: string[],
  condition: ConditionType,
  preposition: string,
  manyOrPreposition: string,
) {
  const last = items[items.length - 1];
  const list =
    items.length > 1
      ? `${items.slice(0, -1).join(', ')} ${conjunction(condition)} ${last}`
      : last;
  const isManyOr = items.length > 2 && condition === 'or';
  return `${isManyOr ? manyOrPreposition : preposition} ${list}`;
}

function getMarketLabel(tag: string, { selectors }: FactFilterTextInput) {
  const options = [
    selectors?.market?.selectedOptions,
    selectors?.marketAll?.selectedOptions,
  ].flat();
  return options.find(option => option?.value === tag)?.label || tag;
}

// ключи маппинга считаются так же, как в заголовке графика (chartHeader.ts)
function getPeriodLabel(
  tag: string,
  { selectors, periodNameMapping }: FactFilterTextInput,
) {
  const mappingKey = (selector: any) => {
    const value = selector?.isActive && selector.selectedOptions?.value;
    if (!value) return '';
    return selector.isValueCustom || String(value).includes(':')
      ? 'custom'
      : String(value);
  };
  const option = findPeriodMappingOption(
    periodNameMapping || [],
    mappingKey(selectors?.period),
    mappingKey(selectors?.comparisonPeriod) || 'analogous_period_last_year',
    tag === 'period' ? 'current' : (tag as 'comparison' | 'comparison_prev'),
  );
  const selectorLabel = {
    period: selectors?.period?.selectedOptions?.label,
    comparison: selectors?.comparisonPeriod?.selectedOptions?.label,
  }[tag];
  return option?.alias || selectorLabel || t('comparison period - 1');
}

function toParts(filter: FactFilter, input: FactFilterTextInput) {
  const condition = formatCondition(filter.filterValue || {});
  const { selectedMarketTags = [], selectedPeriodTags = [] } = filter;
  if (!condition || !selectedMarketTags.length || !selectedPeriodTags.length) {
    return null;
  }
  return {
    fact: filter.filtedFact?.sdesc_ru || filter.filtedFact?.ext_code || '',
    condition,
    markets: formatList(
      selectedMarketTags.map(tag => getMarketLabel(tag, input)),
      filter.marketCondition,
      'в',
      'среди',
    ),
    periods: formatList(
      selectedPeriodTags.map(tag => getPeriodLabel(tag, input)),
      filter.periodCondition,
      'за',
      'за любой из периодов:',
    ),
    join: filter.factCondition,
  };
}

export function buildFactFilterText(input: FactFilterTextInput): string | null {
  const { factFilters } = input;
  // как в ChartHolder.tsx: без найденных продуктов график фильтр не применяет
  const isApplied =
    factFilters?.useFilters &&
    !factFilters.filtersDisabled &&
    factFilters.tempFilters?.length &&
    factFilters.filteredProdTags?.length;
  if (!isApplied) return null;

  const seen = new Set<string>();
  const parts = (factFilters.filters || [])
    .map(filter => toParts(filter, input))
    .filter(<T>(item: T | null): item is T => item !== null)
    // одинаковые фильтры описываем один раз
    .filter(({ fact, condition, markets, periods }) => {
      const key = [fact, condition, markets, periods].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  if (!parts.length) return null;

  const isShared = (key: 'fact' | 'markets' | 'periods') =>
    parts.length > 1 && parts.every(item => item[key] === parts[0][key]);
  const sharedFact = isShared('fact');
  const sharedMarkets = isShared('markets');
  const sharedPeriods = isShared('periods');

  const body = parts.map((item, index) => {
    const text = [
      sharedFact && index > 0 ? null : item.fact,
      item.condition,
      sharedMarkets ? null : item.markets,
      sharedPeriods ? null : item.periods,
    ]
      .filter(Boolean)
      .join(' ');
    return index === 0 ? text : `${conjunction(item.join)} ${text}`;
  });

  return [
    ...body,
    sharedMarkets ? parts[0].markets : null,
    sharedPeriods ? parts[0].periods : null,
  ]
    .filter(Boolean)
    .join(' ');
}
