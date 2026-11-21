import { ObjectRawOption } from '../../../../../RatingPopover/types';
import { SortData } from './types';

export const DIRECTION_OPTS: ObjectRawOption[] = [
  { label: 'ascending', value: 'asc' },
  { label: 'descending', value: 'desc' },
];

export const SELECT_WIDTH = 222;
export const DIRECTION_SELECT_WIDTH = 150;
export const LABEL_WIDTH = 110;

export const getDefaultSortData = (): SortData => ({
  measure: '',
  marketKey: undefined,
  periodKey: undefined,
  byAlphabet: false,
  direction: 'desc',
});
