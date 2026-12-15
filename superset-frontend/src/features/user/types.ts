export interface GetIsExternalUserResponse {
  is_external: boolean;
}

export type OptionType = {
  id: number;
  label: string;
  value: number;
  isOnHold?: boolean;
  isFavorite?: boolean;
  updatedAt?: string;
  lastPeriod?: string;
};

export type ILookupItem = {
  id: number;
  name: string;
  on_hold?: boolean;
  is_favorite?: boolean;
  updated_at?: string;
  last_period?: string;
};
