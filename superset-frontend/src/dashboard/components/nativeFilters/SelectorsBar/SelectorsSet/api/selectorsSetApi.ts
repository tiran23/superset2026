import { SupersetClient } from '@superset-ui/core';
import {
  CopyType,
  CreateSelectorsSet,
  CreateSelectorsSetResponse,
  DeleteSelectorsSetResponse,
  GetSelectorsSetsResponse,
  GetSelectorsSetValueResponse,
  SelectionApiType,
  ShareSelectorsSetResponse,
  UpdateSelectorsSet,
  UpdateSelectorsSetResponse,
  UserSelectorsSet,
} from '../types';
import { getClientErrorObject } from '../../../../../../utils/getClientErrorObject';

export const getAllSets = async (
  dashboardId: number,
  companyId: number,
  orderId: number,
): Promise<{
  mySets: UserSelectorsSet[];
  sharedSets: UserSelectorsSet[];
  canCreate: boolean;
  limit: number;
  createdCount: number;
  availableCustomCount: number;
}> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/user_selectors/?dashboard_id=${dashboardId}&order_id=${orderId}&company_id=${companyId}`,
    });
    const {
      result: sets,
      can_create: canCreate,
      set_limit: limit,
      created_count: createdCount,
      available_custom_count: availableCustomCount,
    }: GetSelectorsSetsResponse = response.json?.result || {};
    const mySets = sets.filter((set: UserSelectorsSet) => set.is_mine);
    const sharedSets = sets.filter((set: UserSelectorsSet) => !set.is_mine);

    return {
      mySets,
      sharedSets,
      canCreate,
      limit,
      createdCount,
      availableCustomCount,
    };
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch sets');
  }
};

export const getSet = async (
  id: number,
): Promise<GetSelectorsSetValueResponse> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/user_selectors/${id}`,
    });
    return response.json?.result;
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch set');
  }
};

export const getSetValue = async (
  id: number,
): Promise<{
  selectorsValue: any;
}> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/user_selectors/${id}`,
    });
    const { selectors_value }: GetSelectorsSetValueResponse =
      response.json?.result || {};

    return { selectorsValue: selectors_value };
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch set value');
  }
};

export const createSet = async (
  setData: CreateSelectorsSet,
): Promise<CreateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: '/api/v1/user_selectors/',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setData),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to create set');
  }
};

export const updateSet = async (
  setId: number,
  updateData: UpdateSelectorsSet,
): Promise<UpdateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: `/api/v1/user_selectors/${setId}`,
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updateData),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to update set');
  }
};

export const deleteSets = async (
  setIds: number[],
): Promise<DeleteSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.delete({
      endpoint: '/api/v1/user_selectors/',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to delete sets');
  }
};

export const shareSetAll = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_selectors/share_all',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared: true }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to share set');
  }
};

export const shareSetInternal = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_selectors/share_int',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared_internal: true }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to share set');
  }
};

export const unshareSetAll = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_selectors/share_all',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared: false }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to unshare set');
  }
};

export const unshareSetInternal = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_selectors/share_int',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared_internal: false }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to unshare set');
  }
};

export const copySet = async (
  id: number,
  copyType: CopyType,
): Promise<CreateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: `/api/v1/user_selectors/${id}/copy`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copy_type: copyType }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to copy set');
  }
};

export const deepCopySet = async (
  id: number,
  copyType: CopyType,
): Promise<CreateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: `/api/v1/user_selectors/${id}/deep_copy`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copy_type: copyType }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to deep copy set');
  }
};

export const getSelectionSets = async (
  companyId: number,
  orderId: number,
  selectionType: SelectionApiType,
): Promise<{
  mySets: UserSelectorsSet[];
  sharedSets: UserSelectorsSet[];
  canCreate: boolean;
  limit: number;
  createdCount: number;
  availableCustomCount: number;
}> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/user_custom_selectors/?order_id=${orderId}&company_id=${companyId}&value_type=${selectionType}`,
    });
    const {
      result: sets,
      can_create: canCreate,
      set_limit: limit,
      created_count: createdCount,
      available_custom_count: availableCustomCount,
    }: GetSelectorsSetsResponse = response.json?.result || {};
    const mySets = sets.filter((set: UserSelectorsSet) => set.is_mine);
    const sharedSets = sets.filter((set: UserSelectorsSet) => !set.is_mine);

    return {
      mySets,
      sharedSets,
      canCreate,
      limit,
      createdCount,
      availableCustomCount,
    };
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch sets');
  }
};

export const getSelectionSetValue = async (
  id: number,
): Promise<{
  selectorsValue: any;
}> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/user_custom_selectors/${id}`,
    });
    const { selectors_value }: GetSelectorsSetValueResponse =
      response.json?.result || {};

    return { selectorsValue: selectors_value };
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch selection value');
  }
};

export const getSelectionSet = async (
  id: number,
): Promise<GetSelectorsSetValueResponse> => {
  try {
    const response = await SupersetClient.get({
      endpoint: `/api/v1/user_custom_selectors/${id}`,
    });
    return response.json?.result;
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(clientError.message || 'Failed to fetch selection');
  }
};

export const createSelectionSet = async (
  setData: CreateSelectorsSet,
): Promise<CreateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: '/api/v1/user_custom_selectors/',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(setData),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to create selection');
  }
};

export const updateSelectionSet = async (
  setId: number,
  updateData: UpdateSelectorsSet,
): Promise<UpdateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: `/api/v1/user_custom_selectors/${setId}`,
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updateData),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to update selection');
  }
};

export const deleteSelectionSets = async (
  setIds: number[],
): Promise<DeleteSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.delete({
      endpoint: '/api/v1/user_custom_selectors/',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to delete selection');
  }
};

export const shareSelectionSetAll = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_custom_selectors/share_all',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared: true }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to share selection');
  }
};

export const shareSelectionSetInternal = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_custom_selectors/share_int',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared_internal: true }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to share selection');
  }
};

export const unshareSelectionSetAll = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_custom_selectors/share_all',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared: false }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to unshare set');
  }
};

export const unshareSelectionSetInternal = async (
  setIds: number[],
): Promise<ShareSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.request({
      endpoint: '/api/v1/user_custom_selectors/share_int',
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: setIds, is_shared_internal: false }),
    });

    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to unshare set');
  }
};

export const copySelectionSet = async (
  id: number,
  copyType: CopyType,
): Promise<CreateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: `/api/v1/user_custom_selectors/${id}/copy`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copy_type: copyType }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to copy selection');
  }
};

export const deepCopySelectionSet = async (
  id: number,
  copyType: CopyType,
): Promise<CreateSelectorsSetResponse> => {
  try {
    const response = await SupersetClient.post({
      endpoint: `/api/v1/user_custom_selectors/${id}/deep_copy`,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copy_type: copyType }),
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to deep copy selection');
  }
};
