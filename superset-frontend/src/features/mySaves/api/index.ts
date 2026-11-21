import { SupersetClient } from '@superset-ui/core';
import { getClientErrorObject } from 'src/utils/getClientErrorObject';
import {
  deleteSelectionSets,
  deleteSets,
  shareSelectionSetAll,
  shareSelectionSetInternal,
  shareSetAll,
  shareSetInternal,
  unshareSelectionSetAll,
  unshareSelectionSetInternal,
  unshareSetAll,
  unshareSetInternal,
  updateSelectionSet,
  updateSet,
} from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/api/selectorsSetApi';
import {
  deleteCustomProducts,
  shareCustomProductsAll,
  shareCustomProductsInternal,
  unshareCustomProductsAll,
  unshareCustomProductsInternal,
  updateCustomProduct,
} from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/api/customProductsApi';
import { ShareType } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/constants';
import { ShareTypeValue } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/types';
import {
  CustomProductSaveItem,
  CustomProductsListApiItem,
  SaveItem,
  SavesApi,
  SavesListApiItemBase,
  SavesListApiRef,
  SavesListApiResponse,
  SavesMutationResult,
  SavesPage,
  SavesQuery,
  SelectionSaveItem,
  SelectionsListApiItem,
  SetSaveItem,
  SetsListApiItem,
} from '../types';

const fetchList = async <I extends SavesListApiItemBase>(
  resource: string,
  { search, orderBy, filterParams, pageNumber, pageSize }: SavesQuery,
): Promise<SavesListApiResponse<I>> => {
  const params = new URLSearchParams({
    search_string: search,
    page_number: String(pageNumber),
    page_size: String(pageSize),
  });
  try {
    const response = await SupersetClient.post({
      endpoint: `/api/v1/${resource}/list/?${params}`,
      jsonPayload: {
        order_by: orderBy,
        filter_params: filterParams,
      },
    });
    return response.json?.result;
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch saves');
  }
};

const toSaveRef = (ref: SavesListApiRef) => ({
  id: ref.id,
  name: ref.name,
  isAvailable: ref.available,
});

const toSaveItem = (item: SavesListApiItemBase): SaveItem => ({
  id: item.id,
  name: item.name,
  updatedAt: item.updated_at,
  ownerUsername: item.owner_username,
  isMine: item.is_mine,
  isShared: item.is_shared,
  isSharedInternal: item.is_shared_internal,
  order: toSaveRef(item.order),
  company: toSaveRef(item.company),
  actions: item.actions,
});

const toSavesPage = <I extends SavesListApiItemBase, T extends SaveItem>(
  response: SavesListApiResponse<I>,
  toItem: (item: I) => T,
): SavesPage<T> => ({
  items: response.result.map(toItem),
  count: response.count,
  selectableIds: response.selectable_ids,
  createdCount: response.created_count,
  limit: response.limit,
});

type MutationResponse = {
  deleted_ids?: number[];
  shared_ids?: number[];
  errors?: { id: number; error_message?: string }[];
};

const toMutationResult = (
  response: MutationResponse | undefined,
  ids: 'deleted_ids' | 'shared_ids',
): SavesMutationResult => ({
  ids: response?.[ids] ?? [],
  errors: (response?.errors ?? []).map(
    error => error.error_message || String(error.id),
  ),
});

type ShareFn = (ids: number[]) => Promise<MutationResponse | undefined>;

const shareBy =
  (all: ShareFn, internal: ShareFn) =>
  async (ids: number[], type: ShareTypeValue) =>
    toMutationResult(
      await (type === ShareType.ALL ? all(ids) : internal(ids)),
      'shared_ids',
    );

export const setsApi: SavesApi<SetSaveItem> = {
  fetchPage: async query =>
    toSavesPage(
      await fetchList<SetsListApiItem>('user_selectors', query),
      item => ({
        ...toSaveItem(item),
        dashboard: {
          id: item.dashboard.id,
          name: item.dashboard.title,
          slug: item.dashboard.slug,
          imageUrl: item.dashboard.image_url,
          description: item.dashboard.description,
          isAvailable: item.dashboard.available,
        },
      }),
    ),
  rename: async (id, name) => {
    await updateSet(id, { name });
  },
  remove: async ids => toMutationResult(await deleteSets(ids), 'deleted_ids'),
  share: shareBy(shareSetAll, shareSetInternal),
  unshare: shareBy(unshareSetAll, unshareSetInternal),
};

export const selectionsApi: SavesApi<SelectionSaveItem> = {
  fetchPage: async query =>
    toSavesPage(
      await fetchList<SelectionsListApiItem>('user_custom_selectors', query),
      item => ({ ...toSaveItem(item), valueType: item.value_type }),
    ),
  rename: async (id, name) => {
    await updateSelectionSet(id, { name });
  },
  remove: async ids =>
    toMutationResult(await deleteSelectionSets(ids), 'deleted_ids'),
  share: shareBy(shareSelectionSetAll, shareSelectionSetInternal),
  unshare: shareBy(unshareSelectionSetAll, unshareSelectionSetInternal),
};

export const customProductsApi: SavesApi<CustomProductSaveItem> = {
  fetchPage: async query =>
    toSavesPage(
      await fetchList<CustomProductsListApiItem>('custom_products', query),
      item => ({
        ...toSaveItem(item),
        productBaseType: item.product_base_type,
      }),
    ),
  rename: async (id, name) => {
    await updateCustomProduct(id, { name });
  },
  remove: async ids =>
    toMutationResult(await deleteCustomProducts(ids), 'deleted_ids'),
  share: shareBy(shareCustomProductsAll, shareCustomProductsInternal),
  unshare: shareBy(unshareCustomProductsAll, unshareCustomProductsInternal),
};
