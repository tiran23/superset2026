import { ObjectRawOption } from '../../../../../RatingPopover/types';
import { SortData } from './types';

export const SORT_FACT_EXT_CODES = ['V', 'U', 'E'];

// Названия по макету. В справочнике V и E называются иначе
// («Продажи, руб.» и «Натуральные продажи»), но правка справочника
// заденет другие места.
export const SORT_FACT_LABELS: Record<string, string> = {
  V: 'sales in money',
  U: 'sales in packages',
  E: 'sales in kg/l',
};

export const DIRECTION_OPTS: ObjectRawOption[] = [
  { label: 'ascending', value: 'asc' },
  { label: 'descending', value: 'desc' },
];

export const SELECT_WIDTH = 222;
export const DIRECTION_SELECT_WIDTH = 150;
export const LABEL_WIDTH = 110;

export const getDefaultSortData = (): SortData => ({
  measure: SORT_FACT_EXT_CODES[0],
  marketKey: undefined,
  periodKey: undefined,
  byAlphabet: false,
  direction: 'desc',
});
