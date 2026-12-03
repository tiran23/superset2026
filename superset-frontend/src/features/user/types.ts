export interface GetIsExternalUserResponse {
  is_external: boolean;
}

export type OptionType = {
  id: number;
  label: string;
  value: number;
  isOnHold?: boolean;
  isFavorite?: boolean;
};

export type ILookupItem = {
  id: number;
  name: string;
  on_hold?: boolean;
  is_favorite?: boolean;
};

export type CompanyPalette = {
  id: number;
  company_id: number;
  owner_id: number;
  owner_name: string;
  name: string | null;
  colors: string[];
  is_shared: boolean;
  updated_at: string | null;
};

export type CompanyPalettesResponse = {
  my_palette: CompanyPalette | null;
  shared_palettes: CompanyPalette[];
  active_palette_id: number | null;
};

export type SaveMyCompanyPalettePayload = {
  colors: string[];
  is_shared: boolean;
  name?: string | null;
  activate?: boolean;
};

export type SaveMyCompanyPaletteResponse = {
  my_palette: CompanyPalette;
  active_palette_id: number | null;
};

export type DeleteMyCompanyPaletteResponse = {
  deleted: boolean;
  active_palette_id: number | null;
};

export type SelectActiveCompanyPaletteResponse = {
  active_palette_id: number | null;
};
