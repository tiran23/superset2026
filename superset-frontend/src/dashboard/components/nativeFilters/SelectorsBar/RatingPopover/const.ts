import { MarketType, ObjectRawOption, RawOption } from './types';

export const MARKET_TYPE: MarketType = 'market';
export const COUNT_OPTS: RawOption[] = [
  5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000,
];
export const QALITY_OPTS: ObjectRawOption[] = [
  { label: 'the best', value: 'best' },
  { label: 'the worst', value: 'worst' },
];
