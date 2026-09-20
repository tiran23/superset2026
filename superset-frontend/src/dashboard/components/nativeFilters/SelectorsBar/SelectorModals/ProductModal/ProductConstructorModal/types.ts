export type ProductBaseType = 'basic' | 'advanced';

/**
 * A single product contained in a custom product, as returned by the detail
 * endpoint. `name` is only present when the request is made with
 * `full_data=true`. `dynamic_value` is intentionally ignored for now.
 */
export interface CustomProductStaticItem {
  tag: string;
  name?: string;
}

export interface CreateCustomProduct {
  name: string;
  company_id: number;
  order_id: number;
  product_base_type: ProductBaseType;
  // Persisted as a plain list of product tags, e.g. ["tag1", "tag2"].
  static_value: string[];
  dynamic_value?: Record<string, unknown> | null;
}

export interface UpdateCustomProduct {
  name?: string;
  product_base_type?: ProductBaseType;
  static_value?: string[];
  dynamic_value?: Record<string, unknown> | null;
}

export interface CustomProductResponse {
  id: number;
  name: string;
  company_id: number;
  order_id: number;
  owner_username: string;
  product_base_type: ProductBaseType;
  static_value: CustomProductStaticItem[];
  dynamic_value: Record<string, unknown> | null;
  is_shared: boolean;
  is_shared_internal: boolean;
  updated_at: string;
}

export const COPY_TYPE = {
  mine: 'mine',
  shared: 'shared',
} as const;

export type CopyType = (typeof COPY_TYPE)[keyof typeof COPY_TYPE];

export interface CustomProductListItem {
  id: number;
  name: string;
  owner_username: string;
  product_base_type: ProductBaseType;
  is_mine: boolean;
  is_shared: boolean;
  is_shared_internal: boolean;
  updated_at: string;
}

export interface GetCustomProductsListResponse {
  result: CustomProductListItem[];
  can_create: boolean;
  created_count: number;
  custom_products_limit: number;
}

export interface DeleteCustomProductsResponse {
  deleted_ids: number[];
  errors?: CustomProductError[];
}

export interface ShareCustomProductsResponse {
  shared_ids: number[];
  errors?: CustomProductError[];
}

export interface CustomProductError {
  id: number;
  error_message?: string;
}
