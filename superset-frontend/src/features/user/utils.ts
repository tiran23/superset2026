import { ILookupItem, OptionType } from './types';

export const mapToOptionType = (option: ILookupItem): OptionType => ({
  id: option.id,
  label: option.name,
  value: option.id,
  isOnHold: option.on_hold,
  isFavorite: option.is_favorite,
  updatedAt: option.updated_at,
  lastPeriod: option.last_period,
});
