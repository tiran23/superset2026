import { SupersetClient } from '@superset-ui/core';
import { getClientErrorObject } from '../../../../../../../utils/getClientErrorObject';

export interface SwapFolder {
  id: number;
  name: string;
  parent_id: number | null;
  display_order: number | null;
}

export interface SwapFolderLink {
  ext_code: string;
  id_folder: number;
  display_order: number | null;
}

export interface SwapFoldersResponse {
  folders: SwapFolder[];
  links: SwapFolderLink[];
}

/**
 * Иерархия папок с фактами для модалки кастомизации плейсхолдера.
 */

export const fetchSwapFolders = async (): Promise<SwapFoldersResponse> => {
  try {
    const response = await SupersetClient.get({
      endpoint: '/api/v1/bi_fact_folders/',
    });
    return response.json?.result;
  } catch (error) {
    const clientError = await getClientErrorObject(error);
    throw new Error(clientError.message || 'Failed to fetch fact folders');
  }
};
