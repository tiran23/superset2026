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
