export type SortDirection = 'asc' | 'desc';

export interface SortData {
  measure: string;
  marketKey: string | undefined;
  periodKey: string | undefined;
  byAlphabet: boolean;
  direction: SortDirection;
}
