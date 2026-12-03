import { SupersetClient } from '@superset-ui/core';
import rison from 'rison';
import { getClientErrorObject } from 'src/utils/getClientErrorObject';
import {
  CompanyPalettesResponse,
  DeleteMyCompanyPaletteResponse,
  GetIsExternalUserResponse,
  OptionType,
  SaveMyCompanyPalettePayload,
  SaveMyCompanyPaletteResponse,
  SelectActiveCompanyPaletteResponse,
} from './types';
import { mapToOptionType } from './utils';

export const checkIsExternalUser =
  async (): Promise<GetIsExternalUserResponse> => {
    try {
      const response = await SupersetClient.get({
        endpoint: '/api/v1/me/is_external/',
      });
      return response.json?.result;
    } catch (err) {
      const clientError = await getClientErrorObject(err);
      throw new Error(clientError.message || 'Failed to fetch user status');
    }
  };

// Компании и ордера, доступные пользователю, — те же списки, что в шапке
export const fetchUserCompanyOptions = async (
  query?: string,
): Promise<OptionType[]> => {
  const res = await SupersetClient.get({
    endpoint:
      query === undefined
        ? `/api/v1/me/companies/`
        : `/api/v1/me/companies/?s=${query}`,
  });
  return res.json.result.companies.map(mapToOptionType);
};

export const fetchUserOrderOptions = async ({
  companyId,
  dashboardId,
  query,
}: {
  companyId: number;
  dashboardId?: number;
  query?: string;
}): Promise<OptionType[]> => {
  const params: Record<string, any> = { company_id: companyId };
  if (query !== undefined) {
    params.s = query;
  }
  if (dashboardId) {
    params.dashboard_id = dashboardId;
  }
  const res = await SupersetClient.get({
    endpoint: `/api/v1/me/orders/?q=${rison.encode(params)}`,
  });
  return res.json.result.orders.map(mapToOptionType);
};

export const fetchCompanyPalettes = async (
  companyId: number,
): Promise<CompanyPalettesResponse> => {
  const res = await SupersetClient.get({
    endpoint: `/api/v1/me/companies/${companyId}/palettes/`,
  });
  return res.json.result;
};

export const saveMyCompanyPalette = async (
  companyId: number,
  payload: SaveMyCompanyPalettePayload,
): Promise<SaveMyCompanyPaletteResponse> => {
  const res = await SupersetClient.put({
    endpoint: `/api/v1/me/companies/${companyId}/palettes/mine/`,
    jsonPayload: payload,
  });
  return res.json.result;
};

export const deleteMyCompanyPalette = async (
  companyId: number,
): Promise<DeleteMyCompanyPaletteResponse> => {
  const res = await SupersetClient.delete({
    endpoint: `/api/v1/me/companies/${companyId}/palettes/mine/`,
  });
  return res.json.result;
};

export const selectActiveCompanyPalette = async (
  companyId: number,
  paletteId: number | null,
): Promise<SelectActiveCompanyPaletteResponse> => {
  const res = await SupersetClient.put({
    endpoint: `/api/v1/me/companies/${companyId}/palettes/active/`,
    jsonPayload: { palette_id: paletteId },
  });
  return res.json.result;
};
