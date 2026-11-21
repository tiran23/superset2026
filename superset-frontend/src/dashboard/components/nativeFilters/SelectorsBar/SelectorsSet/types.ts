import { CopyType, SetActionModalType, ShareType } from './constants';
import { setSelectionMode } from '../../constants';

export type SelectionApiType =
  | 'MARKET'
  | 'MARKET_100'
  | 'PRODUCT'
  | 'PRODUCT_100'
  | 'PERIOD';

export type SelectionModeType = keyof typeof setSelectionMode;

export interface CreateSelectorsSet {
  name: string;
  company_id: number;
  order_id: number;
  dashboard_id?: number;
  selectors_value: any;
  value_type?: SelectionApiType;
}

export interface CreateSelectorsSetResponse {
  id: number;
  name: string;
  updated_at: string;
  company_id: number;
  order_id: number;
  dashboard_id?: number;
  owner_id: number;
  is_shared: boolean;
  is_shared_internal: boolean;
  selectors_value: any;
  value_type?: SelectionApiType;
}

export const COPY_TYPE = {
  mine: 'mine',
  shared: 'shared',
} as const;

export type CopyType = (typeof COPY_TYPE)[keyof typeof COPY_TYPE];

export type UserSelectorsSet = {
  id: number;
  name: string;
  updated_at: string;
  contain_dynamic: boolean;
  custom_product_ids: number[];
  is_mine: boolean;
  owner_username: string;
  is_shared?: boolean;
  is_shared_internal?: boolean;
  value_type?: SelectionApiType;
  value_count?: number | string;
  values_preview?: string[];
};

/**
 * Выбранная выборка. В списке нет значения, а при восстановлении по id —
 * метаданных списка, поэтому гарантированы только id и name
 */
export type UserSelectorsSetWithValue = Pick<UserSelectorsSet, 'id' | 'name'> &
  Partial<UserSelectorsSet> & {
    selectors_value?: any;
  };

export type GetSelectorsSetsResponse = {
  result: UserSelectorsSet[];
  can_create: boolean;
  created_count: number;
  available_custom_count: number;
  set_limit: number;
};

export type GetSelectorsSetValueResponse = {
  company_id: number;
  dashboard_id?: number;
  id: number;
  is_shared: boolean;
  is_shared_internal: boolean;
  name: string;
  order_id: number;
  owner_id: number;
  selectors_value: any;
  updated_at: string;
  value_type?: SelectionApiType;
};

export interface UpdateSelectorsSet {
  name?: string;
  selectors_value?: any;
}

export interface UpdateSelectorsSetResponse {
  id: number;
  name: string;
  updated_at: string;
  company_id: number;
  order_id: number;
  dashboard_id?: number;
  owner_id: number;
  is_shared: boolean;
  is_shared_internal: boolean;
  selectors_value: any;
  value_type?: SelectionApiType;
}

export interface DeleteSelectorsSetResponse {
  deleted_ids: number[];
  errors?: {
    error_message: string;
    id: number;
  }[];
}

export interface ShareSelectorsSetResponse {
  shared_ids: number[];
  errors?: {
    error_message: string;
    id: number;
  }[];
}

export type SetModalType =
  (typeof SetActionModalType)[keyof typeof SetActionModalType];

export type ShareTypeValue = (typeof ShareType)[keyof typeof ShareType];

export type CopyTypeValue = (typeof CopyType)[keyof typeof CopyType];
