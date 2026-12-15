import { ProductBaseType } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/types';
import {
  FilterField,
  FilterFieldType,
  QuickFilterGroup,
  SavesSortKey,
} from './types';

export const MY_SAVES_PATH = '/my-saves/';

export const PRODUCT_TYPE_LABELS: Record<ProductBaseType, string> = {
  basic: 'Basic Mode',
  advanced: 'Advanced Mode',
};

export const MY_SAVES_TABS = {
  sets: { path: `${MY_SAVES_PATH}sets/`, label: 'Sets' },
  selections: { path: `${MY_SAVES_PATH}selections/`, label: 'Selectors' },
  customProducts: {
    path: `${MY_SAVES_PATH}custom-products/`,
    label: 'Custom products',
  },
} as const;

export const PAGE_SIZE = 50;
// Предел page_size на бэке: «тихий» перезапрос берёт все загруженные
// страницы одним запросом, но не больше
export const MAX_PAGE_SIZE = 500;

export const DEFAULT_SORT: SavesSortKey = 'newest';

export const SORT_LABELS: Record<SavesSortKey, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  name: 'By name',
  dashboard: 'By dashboard',
  slug: 'By dashboard code',
  value_type: 'By selector type',
  order: 'By base',
};

// Порядок как в меню; вкладки добавляют свои ключи
export const sortKeysWith = (...extra: SavesSortKey[]): SavesSortKey[] => [
  'newest',
  'oldest',
  'name',
  ...extra,
  'order',
];

const NAME_FIELD: FilterField = {
  key: 'name',
  label: 'Save name',
  type: 'text',
};

const COMMON_FILTER_FIELDS: FilterField[] = [
  { key: 'order', label: 'Base', type: 'text' },
  { key: 'company', label: 'Company', type: 'text' },
  { key: 'owner', label: 'Author', type: 'text' },
  { key: 'updated_at', label: 'Modified at', type: 'dateTime' },
  { key: 'is_mine', label: 'My', type: 'simplifiedFlag' },
  { key: 'is_shared', label: 'Shared', type: 'simplifiedFlag' },
  {
    key: 'is_shared_internal',
    label: 'Shared internally',
    type: 'simplifiedFlag',
  },
  { key: 'available', label: 'Is available', type: 'simplifiedFlag' },
];

// Поля окна «Фильтры»: вкладки добавляют свои после названия
export const filterFieldsWith = (...extra: FilterField[]): FilterField[] => [
  NAME_FIELD,
  ...extra,
  ...COMMON_FILTER_FIELDS,
];

const OWNERSHIP_QUICK_FILTERS: QuickFilterGroup = {
  field: 'is_mine',
  chips: [
    { key: 'mine', label: 'My', operator: 'is true' },
    { key: 'common', label: 'Shared', operator: 'is false' },
  ],
};

// Быстрые фильтры: «Мои/Общие» есть везде, вкладки добавляют свои после
export const quickFiltersWith = (
  ...extra: QuickFilterGroup[]
): QuickFilterGroup[] => [OWNERSHIP_QUICK_FILTERS, ...extra];

// condition_operator → подпись; порядок как в списке операций
export const FILTER_OPERATORS: Record<
  FilterFieldType,
  { value: string; label: string }[]
> = {
  text: [
    { value: '=', label: 'equals' },
    { value: '≠', label: 'not equals' },
    { value: 'contains', label: 'contains' },
    { value: 'not contains', label: 'does not contain' },
    { value: 'start with', label: 'starts with' },
    { value: 'end with', label: 'ends with' },
    { value: 'is empty', label: 'is empty' },
    { value: 'is not empty', label: 'is not empty' },
  ],
  dateTime: [
    { value: '=', label: 'equals' },
    { value: '≠', label: 'not equals' },
    { value: '>', label: 'later than' },
    { value: '<', label: 'earlier than' },
  ],
  simplifiedFlag: [
    { value: 'is true', label: 'Yes' },
    { value: 'is false', label: 'No' },
  ],
  enum: [
    { value: '=', label: 'equals' },
    { value: '≠', label: 'not equals' },
  ],
};

// Операции без значения: value бэк игнорирует
export const VALUELESS_OPERATORS = [
  'is empty',
  'is not empty',
  'is true',
  'is false',
];

export const FILTER_DATE_FORMAT = 'YYYY-MM-DD';

// Вложенность групп в окне «Фильтры» (корень — 0). Бэк режет дерево глубже
// 10 уровней, а чипы могут обернуть корень ещё в одну группу
export const MAX_FILTER_GROUP_DEPTH = 5;
