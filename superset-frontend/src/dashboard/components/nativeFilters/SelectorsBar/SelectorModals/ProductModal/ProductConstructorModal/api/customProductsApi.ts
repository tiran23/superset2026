import { SupersetClient } from '@superset-ui/core';
import { getClientErrorObject } from 'src/utils/getClientErrorObject';
import {
  CopyType,
  CreateCustomProduct,
  CustomProductListItem,
  CustomProductResponse,
  DeleteCustomProductsResponse,
  GetCustomProductsListResponse,
  ShareCustomProductsResponse,
  UpdateCustomProduct,
} from '../types';

export const getAllCustomProducts = async (
  orderId: number,
  companyId: number,
): Promise<{
  myProducts: CustomProductListItem[];
  sharedProducts: CustomProductListItem[];
  canCreate: boolean;
  limit: number;
  createdCount: number;
}> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/custom_products/?order_id=${orderId}&company_id=${companyId}`,
    });
    const {
      result: products,
      can_create: canCreate,
      custom_products_limit: limit,
      created_count: createdCount,
    }: GetCustomProductsListResponse = response.json.result || {};
    const myProducts = products.filter((p: CustomProductListItem) => p.is_mine);
    const sharedProducts = products.filter(
      (p: CustomProductListItem) => !p.is_mine,
    );

    return { myProducts, sharedProducts, canCreate, limit, createdCount };
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch custom products');
  }
};

export const getCustomProduct = async (
  id: number,
  fullData = false,
): Promise<CustomProductResponse> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/custom_products/${id}${
        fullData ? '?full_data=true' : ''
      }`,
    });
    return response.json?.result;
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch custom product');
  }
};

export const createCustomProduct = async (
  data: CreateCustomProduct,
): Promise<CustomProductResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: '/api/v1/custom_products/',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to create custom product');
  }
};

export const copyCustomProduct = async (
  id: number,
  copyType: CopyType,
): Promise<CustomProductResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: `/api/v1/custom_products/${id}/copy`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copy_type: copyType }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to copy custom product');
  }
};

export const updateCustomProduct = async (
  id: number,
  data: UpdateCustomProduct,
): Promise<CustomProductResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: `/api/v1/custom_products/${id}`,
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to update custom product');
  }
};

export const deleteCustomProducts = async (
  ids: number[],
): Promise<DeleteCustomProductsResponse> => {
  try {
    const response = await SupersetClient.delete({
      endpoint: '/api/v1/custom_products/',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to delete custom products');
  }
};

export const shareCustomProductsAll = async (
  ids: number[],
): Promise<ShareCustomProductsResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/custom_products/share_all',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, is_shared: true }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to share custom products');
  }
};

export const shareCustomProductsInternal = async (
  ids: number[],
): Promise<ShareCustomProductsResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/custom_products/share_int',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, is_shared_internal: true }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to share custom products');
  }
};

export const unshareCustomProductsAll = async (
  ids: number[],
): Promise<ShareCustomProductsResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/custom_products/share_all',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, is_shared: false }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to unshare custom products');
  }
};

export const unshareCustomProductsInternal = async (
  ids: number[],
): Promise<ShareCustomProductsResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/custom_products/share_int',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, is_shared_internal: false }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to unshare custom products');
  }
};
