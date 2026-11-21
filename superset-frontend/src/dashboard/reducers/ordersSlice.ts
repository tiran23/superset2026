import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SupersetClient } from '@superset-ui/core';
import {
  fetchUserCompanyOptions,
  fetchUserOrderOptions,
} from 'src/features/user/api';
import { OptionType } from 'src/features/user/types';
import { getFromStorage } from './utils/utils';
import { ORDERS_STORAGE_KEYS } from '../../constants';

export type SliceKey = 'orders' | 'companies';

type CommonEntityState = {
  filteredOptions: OptionType[];
  selectedValue: OptionType | null;
  loaded: boolean;
  allOptions: OptionType[];
  favoritesOnly: boolean;
};

export type OrdersStateType = Record<SliceKey, CommonEntityState>;

const initialState: OrdersStateType = {
  orders: {
    filteredOptions: [],
    allOptions: [],
    selectedValue: null,
    loaded: false,
    favoritesOnly: false,
  },
  companies: {
    filteredOptions: [],
    allOptions: [],
    selectedValue: null,
    loaded: false,
    favoritesOnly: false,
  },
};

export const getUserCompanies = createAsyncThunk<{
  options: OptionType[];
  selected: OptionType | null;
}>('companies/getUserCompanies', async () => {
  try {
    const options = await fetchUserCompanyOptions();
    const stored = getFromStorage<OptionType | null>(
      ORDERS_STORAGE_KEYS.companies,
      null,
    );
    // сверяем сохранённый выбор со списком: защита от битого/устаревшего значения
    const selected =
      options.find((option: OptionType) => option.id === stored?.id) ??
      options[0] ??
      null;
    return { options, selected };
  } catch {
    return { options: [], selected: null };
  }
});

export const getUserOrders = createAsyncThunk<
  { options: OptionType[]; selected: OptionType | null },
  { companyId: number; dashboardId?: number }
>('orders/getUserOrders', async ({ companyId, dashboardId }) => {
  try {
    const options = await fetchUserOrderOptions({ companyId, dashboardId });
    const storedOrder = getFromStorage<OptionType>(
      ORDERS_STORAGE_KEYS.orders,
      null,
    );
    const matchedOrder = options.find(
      order =>
        order.id === storedOrder?.id && order.value === storedOrder?.value,
    );
    const selected = matchedOrder ?? options[0] ?? null;
    return { options, selected };
  } catch {
    return { options: [], selected: null };
  }
});

export const getFilteredCompanies = createAsyncThunk<
  { options: OptionType[] },
  string
>('companies/getFilteredCompanies', async (query = '') => {
  try {
    const options = await fetchUserCompanyOptions(query);
    return { options };
  } catch {
    return { options: [] };
  }
});

export const getFilteredOrders = createAsyncThunk<
  { options: OptionType[] },
  { companyId: number; query?: string; dashboardId?: number }
>(
  'orders/getFilteredOrders',
  async ({ companyId, query = '', dashboardId }) => {
    try {
      const options = await fetchUserOrderOptions({
        companyId,
        dashboardId,
        query,
      });
      return { options };
    } catch {
      return { options: [], selected: null };
    }
  },
);

export const toggleFavorite = createAsyncThunk<
  void,
  { key: SliceKey; id: number; isFavorite: boolean }
>('orders/toggleFavorite', async ({ key, id, isFavorite }) => {
  await SupersetClient.request({
    method: isFavorite ? 'POST' : 'DELETE',
    endpoint: `/api/v1/me/${key}/${id}/favorite/`,
  });
});

const setFavoriteInLists = (
  state: OrdersStateType,
  key: SliceKey,
  id: number,
  isFavorite: boolean,
) => {
  [state[key].allOptions, state[key].filteredOptions].forEach(list =>
    list.forEach(option => {
      if (option.id === id) {
        option.isFavorite = isFavorite;
      }
    }),
  );
};

// Ответ по компании, которую уже сменили, устарел: иначе он перетрёт ордер,
// выбранный позже (переключение в шапке, набор из ссылки), ордером чужой
// компании
const isStaleOrdersRequest = (state: OrdersStateType, companyId: number) =>
  companyId !== state.companies.selectedValue?.id;

export const ordersSlice = createSlice({
  name: 'ordersSlice',
  initialState,
  reducers: {
    updateEntity: <K extends SliceKey>(
      state: OrdersStateType,
      action: PayloadAction<{ key: K; option: OptionType }>,
    ) => {
      const { key, option } = action.payload;
      state[key].selectedValue = option;
    },
    resetEntityFilter: <K extends SliceKey>(
      state: OrdersStateType,
      action: PayloadAction<{ key: K }>,
    ) => {
      const { key } = action.payload;
      state[key].filteredOptions = state[key].allOptions;
    },
    setFavoritesOnly: <K extends SliceKey>(
      state: OrdersStateType,
      action: PayloadAction<{ key: K; value: boolean }>,
    ) => {
      const { key, value } = action.payload;
      state[key].favoritesOnly = value;
    },
  },
  extraReducers: builder => {
    builder.addCase(getUserCompanies.fulfilled, (state, action) => {
      state.companies.filteredOptions = action.payload.options;
      state.companies.allOptions = action.payload.options;
      state.companies.selectedValue = action.payload.selected;
      state.companies.loaded = true;
    });
    builder.addCase(getFilteredCompanies.fulfilled, (state, action) => {
      state.companies.filteredOptions = action.payload.options;
      state.companies.loaded = true;
    });

    builder.addCase(getUserOrders.fulfilled, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      // сбрасываем фильтр избранного, если среди ордеров компании нет избранных
      if (
        state.orders.favoritesOnly &&
        !action.payload.options.some(option => option.isFavorite)
      ) {
        state.orders.favoritesOnly = false;
      }

      if (!action.payload.selected) {
        state.orders.filteredOptions = state.orders.selectedValue
          ? [state.orders.selectedValue]
          : [];
        state.orders.allOptions = state.orders.selectedValue
          ? [state.orders.selectedValue]
          : [];

        return;
      }

      state.orders.filteredOptions = action.payload.options;
      state.orders.allOptions = action.payload.options;
      state.orders.selectedValue = action.payload.selected;
      state.orders.loaded = true;
    });
    builder.addCase(getFilteredOrders.fulfilled, (state, action) => {
      state.orders.filteredOptions = action.payload.options;
      state.orders.loaded = true;
    });
    builder.addCase(getFilteredOrders.rejected, state => {
      state.orders.loaded = true;
    });
    builder.addCase(getUserOrders.rejected, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      state.orders.loaded = true;
    });

    // оптимистичное обновление звёздочки: красим сразу, откатываем при ошибке
    builder.addCase(toggleFavorite.pending, (state, action) => {
      const { key, id, isFavorite } = action.meta.arg;
      setFavoriteInLists(state, key, id, isFavorite);
    });
    builder.addCase(toggleFavorite.rejected, (state, action) => {
      const { key, id, isFavorite } = action.meta.arg;
      setFavoriteInLists(state, key, id, !isFavorite);
    });
  },
});

export const { updateEntity, resetEntityFilter, setFavoritesOnly } =
  ordersSlice.actions;

export const selectEntityAndSetOrder = createAsyncThunk<
  void,
  { key: SliceKey; option: OptionType }
>('orders/selectEntityAndSetOrder', async ({ key, option }, { dispatch }) => {
  dispatch(updateEntity({ key, option }));
});

export default ordersSlice.reducer;
