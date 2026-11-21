import { ProductOption } from 'src/dashboard/features/selectors/types';
import { SortData, SortDirection } from './types';

export type FactValues = Record<string, number | null>;

export type FactItem = {
  id: string;
  tags?: string[];
  hierarchy_id?: number;
  levels?: { level: number; name: string }[];
};

const CHAR_CLASS_DIGIT = 0;
const CHAR_CLASS_CYRILLIC = 1;
const CHAR_CLASS_LATIN = 2;
const CHAR_CLASS_OTHER = 3;

const collator = new Intl.Collator('ru', {
  numeric: true,
  sensitivity: 'base',
});

const charClass = (value: string): number => {
  const char = value.trimStart().charAt(0);
  if (/\d/.test(char)) return CHAR_CLASS_DIGIT;
  if (/[а-яё]/i.test(char)) return CHAR_CLASS_CYRILLIC;
  if (/[a-z]/i.test(char)) return CHAR_CLASS_LATIN;
  return CHAR_CLASS_OTHER;
};

export const compareTitles = (a: string, b: string): number =>
  charClass(a) - charClass(b) || collator.compare(a, b);

export const isDynamic = (item: ProductOption): boolean =>
  item.productMode === 'dynamic';

export const buildFactItems = (
  items: ProductOption[],
  mode: 'basic' | 'advanced',
): FactItem[] => {
  if (mode === 'basic') {
    return items
      .filter(item => !isDynamic(item))
      .map(item => ({
        id: String(item.key),
        hierarchy_id: Number(item.hierarchyId),
        levels: (item.containedProducts ?? []).map(contained => ({
          level: Number(contained.level),
          name: contained.name,
        })),
      }))
      .filter(item => Boolean(item.hierarchy_id) && item.levels.length > 0);
  }

  return items
    .filter(item => !isDynamic(item))
    .map(item => ({
      id: String(item.key),
      tags:
        item.productMode === 'custom'
          ? (item.customData?.items ?? []).map(inner => String(inner.key))
          : [String(item.key)],
    }))
    .filter(item => item.tags.length > 0);
};

const sortByAlphabet = (
  items: ProductOption[],
  direction: SortDirection,
  formatTitle: (value: string) => string,
): ProductOption[] => {
  const sign = direction === 'asc' ? 1 : -1;
  // Ключи считаем один раз, а не внутри компаратора: formatTitle читает
  // localStorage, и на большой выборке это сотни тысяч синхронных чтений.
  return items
    .map(item => ({ item, sortKey: formatTitle(item.title) }))
    .sort((a, b) => sign * compareTitles(a.sortKey, b.sortKey))
    .map(({ item }) => item);
};

const sortByFact = (
  items: ProductOption[],
  direction: SortDirection,
  values: Record<string, number | null | undefined>,
): ProductOption[] => {
  const hasValue = (item: ProductOption) =>
    typeof values[String(item.key)] === 'number';

  const withValue = items.filter(hasValue);
  const withoutValue = items.filter(item => !hasValue(item));

  const sign = direction === 'asc' ? 1 : -1;
  const sorted = [...withValue].sort((a, b) => {
    const diff =
      (values[String(a.key)] as number) - (values[String(b.key)] as number);
    return diff !== 0 // если значения факта одинаковые, сортируем по prod тегу
      ? sign * diff
      : String(a.key).localeCompare(String(b.key));
  });


  return [...sorted, ...withoutValue];
};

export const sortSelection = (
  items: ProductOption[],
  data: SortData,
  formatTitle: (value: string) => string,
  factValues: Record<string, number | null | undefined> = {},
): ProductOption[] => {
  const statics = items.filter(item => !isDynamic(item));
  const dynamics = items.filter(isDynamic);

  const sorted = data.byAlphabet
    ? sortByAlphabet(statics, data.direction, formatTitle)
    : sortByFact(statics, data.direction, factValues);

  return [...sorted, ...dynamics];
};
