import { ReactNode } from 'react';
import {
  SelectionApiType,
  ShareTypeValue,
} from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/types';
import { ProductBaseType } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/types';

// Кнопки карточки считает бэк, фронт показывает только пришедшие
export type SaveAction = 'open' | 'share' | 'preview' | 'delete';

/**
 * Ответ POST /api/v1/<resource>/list/: страница своих и расшаренных
 * сущностей с учётом поиска, фильтров и сортировки
 */
export interface SavesListApiRef {
  id: number;
  name: string;
  available: boolean;
}

export interface SavesListApiItemBase {
  id: number;
  name: string;
  updated_at: string;
  owner_username: string;
  is_mine: boolean;
  is_shared: boolean;
  is_shared_internal: boolean;
  order: SavesListApiRef;
  company: SavesListApiRef;
  actions: SaveAction[];
}

export interface SetsListApiItem extends SavesListApiItemBase {
  dashboard: {
    id: number;
    title: string;
    slug: string | null;
    available: boolean;
    image_url: string | null;
    description: string | null;
  };
}

export interface SelectionsListApiItem extends SavesListApiItemBase {
  value_type: SelectionApiType;
}

export interface CustomProductsListApiItem extends SavesListApiItemBase {
  product_base_type: ProductBaseType;
}

export interface SavesListApiResponse<I extends SavesListApiItemBase> {
  count: number;
  selectable_ids: number[];
  created_count: number;
  limit: number;
  result: I[];
}

export interface SaveRef {
  id: number;
  name: string;
  isAvailable: boolean;
}

export interface SaveItem {
  id: number;
  name: string;
  updatedAt: string;
  ownerUsername: string;
  isMine: boolean;
  isShared: boolean;
  isSharedInternal: boolean;
  order: SaveRef;
  company: SaveRef;
  actions: SaveAction[];
}

export interface SetSaveItem extends SaveItem {
  dashboard: SaveRef & {
    slug: string | null;
    imageUrl: string | null;
    description: string | null;
  };
}

export interface SelectionSaveItem extends SaveItem {
  valueType: SelectionApiType;
}

export interface CustomProductSaveItem extends SaveItem {
  productBaseType: ProductBaseType;
}

export interface SavesPage<T extends SaveItem> {
  items: T[];
  // Подходящих под поиск и фильтры по всем страницам
  count: number;
  // Свои подходящие по всем страницам — для «выбрать все»
  selectableIds: number[];
  createdCount: number;
  limit: number;
}

export interface SavesMutationResult {
  ids: number[];
  errors: string[];
}

export type SavesSortKey =
  | 'newest'
  | 'oldest'
  | 'name'
  | 'dashboard'
  | 'slug'
  | 'value_type'
  | 'order';

export type FilterFieldType = 'text' | 'dateTime' | 'simplifiedFlag' | 'enum';

export interface FilterFieldOption {
  value: string;
  label: string;
}

export interface FilterField {
  // param_name в filter_params
  key: string;
  label: string;
  type: FilterFieldType;
  // Значения enum-поля; value уходит бэку как есть
  options?: FilterFieldOption[];
}

export type FilterConnector = 'and' | 'or';

// Дерево окна «Фильтры»: то же, что filter_params, но с id для React
export interface FilterCondition {
  id: string;
  type: 'condition';
  field: string;
  // condition_operator в filter_params
  operator: string;
  value: string | null;
}

export interface FilterGroup {
  id: string;
  type: 'group';
  relation: FilterConnector;
  children: FilterNode[];
}

export type FilterNode = FilterCondition | FilterGroup;

// Дерево filter_params
export interface FilterParamsCondition {
  type: 'condition';
  param_name: string;
  condition_operator: string;
  value: string;
}

export interface FilterParamsGroup {
  type: 'group';
  relation_in: FilterConnector;
  children: (FilterParamsGroup | FilterParamsCondition)[];
}

export interface SavesQuery {
  search: string;
  orderBy: SavesSortKey;
  filterParams: FilterParamsGroup | null;
  pageNumber: number;
  pageSize: number;
}

// Цвет заливки цветной метки; рамка — в него же, текст всегда тёмный
export type TagColor = string;

// Быстрый фильтр — чип в тулбаре: условие «поле <operator> key» в дереве
// фильтров, выбранные в одной группе объединяются по «ИЛИ»
export interface QuickFilter {
  key: string;
  label: string;
  // condition_operator; у операций без значения key в условие не попадает
  operator: string;
  // Цвет нажатого чипа
  color?: TagColor;
}

export interface QuickFilterGroup {
  // Поле из filterFields, по которому фильтруют чипы группы
  field: string;
  chips: QuickFilter[];
}

export interface SavesApi<T extends SaveItem> {
  fetchPage: (query: SavesQuery) => Promise<SavesPage<T>>;
  rename: (id: number, name: string) => Promise<void>;
  remove: (ids: number[]) => Promise<SavesMutationResult>;
  share: (ids: number[], type: ShareTypeValue) => Promise<SavesMutationResult>;
  unshare: (
    ids: number[],
    type: ShareTypeValue,
  ) => Promise<SavesMutationResult>;
}

export interface SavesTabConfig<T extends SaveItem> {
  api: SavesApi<T>;
  canEdit: boolean;
  // Поля окна «Фильтры» и ключи сортировки — у каждой вкладки свои
  filterFields: FilterField[];
  sortKeys: SavesSortKey[];
  // Наборы показываются крупнее — с превью дашборда
  isLarge?: boolean;
  renderThumbnail?: (item: T) => ReactNode;
  renderDetails: (item: T) => ReactNode;
  renderPreview: (item: T) => ReactNode;
  // Группы чипов связаны «И»
  quickFilters: QuickFilterGroup[];
  // Адрес «ракеты»; кнопка есть, только если бэк прислал open
  getOpenUrl?: (item: T) => string;
}
