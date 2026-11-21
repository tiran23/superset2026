import { ByodAdhocColumn, ByodDimension } from './types';

export const BYOD_MARKET_COLUMN: ByodAdhocColumn = {
  label: 'Рынок',
  sqlExpression: "CONCAT(mkt_name, '|<--|', mkt_tag)",
  expressionType: 'SQL',
};

export const BYOD_PRODUCT_COLUMN: ByodAdhocColumn = {
  label: 'Продукт',
  sqlExpression: "CONCAT(fulldesc, '|<--|', prod_tag)",
  expressionType: 'SQL',
};

export const BYOD_PERIOD_COLUMN: ByodAdhocColumn = {
  label: 'Период',
  sqlExpression: 'per_name',
  expressionType: 'SQL',
};

export const BYOD_DIMENSION_COLUMNS: Record<
  Exclude<ByodDimension, 'fact'>,
  ByodAdhocColumn
> = {
  market: BYOD_MARKET_COLUMN,
  product: BYOD_PRODUCT_COLUMN,
  period: BYOD_PERIOD_COLUMN,
};

const MARKET_LABELS = new Set(['рынок', 'рынки', 'market', 'markets']);
const PRODUCT_LABELS = new Set(['продукт', 'продукты', 'product', 'products']);
const PERIOD_LABELS = new Set(['период', 'периоды', 'period', 'periods']);

/**
 * Text used to map a chart column onto a BYOD dimension.
 *
 * Charts store axes/groupbys either as plain strings (`'fulldesc'`) or as
 * adhoc SQL objects (`{ sqlExpression, label }`). Tokens below are matched as
 * substrings of that text (case-insensitive).
 */
const getMatchText = (column: unknown): string => {
  if (typeof column === 'string') {
    return column;
  }
  if (!column || typeof column !== 'object') {
    return '';
  }
  const typed = column as {
    sqlExpression?: string;
    column_name?: string;
    label?: string;
  };
  return [typed.sqlExpression, typed.column_name, typed.label]
    .filter((part): part is string => Boolean(part))
    .join('\n');
};

const normalizeLabel = (value?: string) => value?.trim().toLowerCase() ?? '';

const getLabel = (column: unknown): string => {
  if (typeof column === 'string') {
    return normalizeLabel(column);
  }
  if (!column || typeof column !== 'object') {
    return '';
  }
  return normalizeLabel((column as { label?: string }).label);
};

export const matchByodDimension = (
  column: unknown,
): Exclude<ByodDimension, 'fact'> | null => {
  const text = getMatchText(column).toLowerCase();
  const label = getLabel(column);

  // Prefer SQL / column-name tokens: a string column or sqlExpression that
  // mentions these fields maps unambiguously to a BYOD dimension.
  if (text.includes('mkt_name') || text.includes('mkt_tag')) {
    return 'market';
  }
  if (
    text.includes('fulldesc') ||
    text.includes('prod_tag') ||
    text.includes('prod_full_name')
  ) {
    return 'product';
  }
  if (text.includes('per_name')) {
    return 'period';
  }

  // Fallback for display-name-only columns (no SQL tokens in the value).
  if (MARKET_LABELS.has(label)) {
    return 'market';
  }
  if (PRODUCT_LABELS.has(label)) {
    return 'product';
  }
  if (PERIOD_LABELS.has(label)) {
    return 'period';
  }

  return null;
};

export const getByodDimensionColumn = (
  dimension: Exclude<ByodDimension, 'fact'>,
): ByodAdhocColumn => BYOD_DIMENSION_COLUMNS[dimension];
