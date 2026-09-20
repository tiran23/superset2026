import { ProductOption } from 'src/dashboard/features/selectors/types';
import {
  CreateCustomProduct,
  CustomProductListItem,
  CustomProductResponse,
  CustomProductStaticItem,
  ProductBaseType,
  UpdateCustomProduct,
} from '../types';
import { getCustomProduct } from '../api/customProductsApi';

const CUSTOM_PRODUCT_PREFIX = 'custom-';

/**
 * Map the products included in a custom product to the backend `static_value`
 * shape: a plain list of product tags (each option's `value`).
 */
export const toStaticValue = (items: ProductOption[]): string[] =>
  items.map(item => item.key);

/**
 * Infer the product base type of a custom product from its draft items.
 * Custom products are built within a single constructor mode, so the first
 * item's mode is representative; we fall back to the passed mode.
 */
export const resolveBaseType = (
  items: ProductOption[],
  mode: 'basic' | 'advanced',
): ProductBaseType => {
  const itemMode = items[0]?.productMode;
  if (itemMode === 'basic' || itemMode === 'advanced') {
    return itemMode;
  }
  return mode;
};

export const toCreatePayload = ({
  name,
  items,
  mode,
  orderId,
  companyId,
}: {
  name: string;
  items: ProductOption[];
  mode: 'basic' | 'advanced';
  orderId: number;
  companyId: number;
}): CreateCustomProduct => ({
  name,
  company_id: companyId,
  order_id: orderId,
  product_base_type: resolveBaseType(items, mode),
  static_value: toStaticValue(items),
  dynamic_value: null,
});

export const toUpdatePayload = ({
  name,
  items,
  mode,
}: {
  name: string;
  items: ProductOption[];
  mode: 'basic' | 'advanced';
}): UpdateCustomProduct => ({
  name,
  product_base_type: resolveBaseType(items, mode),
  static_value: toStaticValue(items),
  dynamic_value: null,
});

/**
 * Build a single contained product option from a detail-response item. `name`
 * is only present when fetched with `full_data=true`; otherwise we fall back to
 * the tag for display.
 */
const staticItemToOption = (
  { tag, name }: CustomProductStaticItem,
  baseType: ProductBaseType,
): ProductOption => {
  const label = name ?? tag;
  return {
    key: tag,
    value: tag,
    label,
    title: label,
    fullTitle: label,
    type: baseType,
    productMode: baseType,
    hierarchyId: 0,
    level: 0,
  };
};

/**
 * Build a `custom` ProductOption from a lightweight list item. The contained
 * `items` are left empty and filled in lazily via {@link fromResponse} once the
 * detail endpoint is hit.
 */
export const fromListItem = (item: CustomProductListItem): ProductOption => ({
  key: `custom-${item.id}`,
  value: `custom-${item.id}`,
  label: item.name,
  title: item.name,
  fullTitle: item.name,
  type: 'custom',
  productMode: 'custom',
  hierarchyId: 0,
  level: 0,
  customData: {
    items: [],
    baseType: item.product_base_type,
    id: item.id,
    ownerUsername: item.owner_username,
    isMine: item.is_mine,
    isShared: item.is_shared,
    isSharedInternal: item.is_shared_internal,
  },
});

/**
 * Build a fully populated `custom` ProductOption from the detail response,
 * including its contained products reconstructed from `static_value`.
 */
export const fromResponse = (res: CustomProductResponse): ProductOption => ({
  key: `custom-${res.id}`,
  value: `custom-${res.id}`,
  label: res.name,
  title: res.name,
  fullTitle: res.name,
  type: 'custom',
  productMode: 'custom',
  hierarchyId: 0,
  level: 0,
  customData: {
    items: (res.static_value ?? []).map(staticItem =>
      staticItemToOption(staticItem, res.product_base_type),
    ),
    baseType: res.product_base_type,
    id: res.id,
    updatedAt: res.updated_at,
    ownerUsername: res.owner_username,
    // `is_mine` is not returned by the detail endpoint, so it is intentionally
    // left unset here.
    isShared: res.is_shared,
    isSharedInternal: res.is_shared_internal,
  },
});

/**
 * Stripped custom product as persisted by `configureSelectorsValuesObject`:
 * only its identity (`productMode`, `id`) plus `title` for an
 * unavailable-fallback label. Hydrated options instead carry `value`/
 * `customData`, so the absence of `value` marks an item that still needs
 * hydrating.
 */
export interface StrippedCustomProduct {
  productMode: 'custom';
  id: number;
  title?: string;
}

export const isStrippedCustomProduct = (
  item: any,
): item is StrippedCustomProduct =>
  item?.productMode === 'custom' &&
  typeof item?.id === 'number' &&
  item?.value == null;

const buildCustomProductCache = async (
  items: ProductOption[],
  fullData = true,
): Promise<Map<number, ProductOption | null>> => {
  const cache = new Map<number, ProductOption | null>();
  const idSet = new Set<number>();
  items.forEach(item => {
    if (isStrippedCustomProduct(item)) {
      idSet.add(item.id);
    }
  });
  await Promise.all(
    [...idSet].map(async id => {
      try {
        cache.set(id, fromResponse(await getCustomProduct(id, fullData)));
      } catch {
        // Deleted or inaccessible: dropped from the lists below
        cache.set(id, null);
      }
    }),
  );
  return cache;
};

/**
 * Replace stripped custom products (persisted as `{ productMode, id, title }`)
 * in both the option list and the current selection with fully populated
 * options fetched by id. `options` and `selectedOptions` share a single fetch
 * cache so each id is requested only once. Custom products that no longer
 * resolve are dropped from both lists; their persisted titles are returned in
 * `unavailableTitles` so the caller can notify the user.
 */
export const hydrateCustomProductsPair = async (
  options: ProductOption[],
  selectedOptions: ProductOption[],
): Promise<{
  options: ProductOption[];
  selectedOptions: ProductOption[];
  unavailableTitles: string[];
}> => {
  const cache = await buildCustomProductCache([...options, ...selectedOptions]);

  const unavailable = new Map<number, string>();
  [...options, ...selectedOptions].forEach(item => {
    if (isStrippedCustomProduct(item) && !cache.get(item.id)) {
      unavailable.set(
        item.id,
        item.title ?? `${CUSTOM_PRODUCT_PREFIX}${item.id}`,
      );
    }
  });

  const resolve = (items: ProductOption[]): ProductOption[] =>
    items
      .map(item =>
        isStrippedCustomProduct(item) ? (cache.get(item.id) ?? null) : item,
      )
      .filter((item): item is ProductOption => Boolean(item));

  return {
    options: resolve(options),
    selectedOptions: resolve(selectedOptions),
    unavailableTitles: [...unavailable.values()],
  };
};

/**
 * Resolve stripped custom products and return a map of id -> current
 * name, or `null` for ones that no longer exist. Used by read-only previews to
 * show the up-to-date name and to flag unavailable ones
 */
export const resolveCustomProductNames = async (
  items: ProductOption[],
): Promise<Map<number, string | null>> => {
  const cache = await buildCustomProductCache(items, false);
  const names = new Map<number, string | null>();
  items.forEach(item => {
    if (isStrippedCustomProduct(item)) {
      const resolved = cache.get(item.id);
      names.set(item.id, resolved ? (resolved.title ?? null) : null);
    }
  });
  return names;
};
