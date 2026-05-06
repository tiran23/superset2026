import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { SupersetClient } from '@superset-ui/core';
import rison from 'rison';
import { getFromStorage } from './utils/utils';
import { ORDERS_STORAGE_KEYS } from '../../constants';

export type OrderStyle = {
  fontFamily?: string;
  fontSize?: number;
  textColor?: string;
  logoBase64?: string;
};

export type OptionType = {
  id: number;
  label: string;
  value: number;
  isOnHold?: boolean;
  colorPalette?: string[];
} & OrderStyle;

type ILookupItem = { id: number; name: string; on_hold?: boolean };
export type SliceKey = 'orders' | 'companies';

type CommonEntityState = {
  filteredOptions: OptionType[];
  selectedValue: OptionType | null;
  loaded: boolean;
  allOptions: OptionType[];
};

export type OrdersStateType = Record<SliceKey, CommonEntityState>;

const initialState: OrdersStateType = {
  orders: {
    filteredOptions: [],
    allOptions: [],
    selectedValue: null,
    loaded: false,
  },
  companies: {
    filteredOptions: [],
    allOptions: [],
    selectedValue: null,
    loaded: false,
  },
};

const readOrderStorage = (id: number): { colorPalette?: string[]; style: OrderStyle } => {
  let colorPalette: string[] | undefined;
  let style: OrderStyle = {};
  try {
    const raw = localStorage.getItem(`order_palette_${id}`);
    if (raw) colorPalette = JSON.parse(raw) as string[];
  } catch {
    // corrupt localStorage entry — ignore
  }
  try {
    const raw = localStorage.getItem(`order_style_${id}`);
    if (raw) style = JSON.parse(raw) as OrderStyle;
  } catch {
    // corrupt localStorage entry — ignore
  }
  return { colorPalette, style };
};

const mapToOptionType = (option: ILookupItem): OptionType => {
  const { colorPalette, style } = readOrderStorage(option.id);
  return {
    id: option.id,
    label: option.name,
    value: option.id,
    isOnHold: option.on_hold,
    colorPalette,
    ...style,
  };
};

export const getUserCompanies = createAsyncThunk<{
  options: OptionType[];
  selected: OptionType | null;
}>('companies/getUserCompanies', async () => {
  try {
    const res = await SupersetClient.get({
      endpoint: `/api/v1/me/companies/`,
    });
    const options = res.json.result.companies.map(mapToOptionType);
    const selected = getFromStorage<OptionType>(
      ORDERS_STORAGE_KEYS.companies,
      options[0] ?? null,
    );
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
    const params: Record<string, any> = { company_id: companyId };
    if (dashboardId) {
      params.dashboard_id = dashboardId;
    }
    const res = await SupersetClient.get({
      endpoint: `/api/v1/me/orders/?q=${rison.encode(params)}`,
    });
    const options: OptionType[] = res.json.result.orders.map(mapToOptionType);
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
    const res = await SupersetClient.get({
      endpoint: `/api/v1/me/companies/?s=${query}`,
    });
    const options = res.json.result.companies.map(mapToOptionType);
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
      const params: Record<string, any> = { company_id: companyId, s: query };
      if (dashboardId) {
        params.dashboard_id = dashboardId;
      }
      const res = await SupersetClient.get({
        endpoint: `/api/v1/me/orders/?q=${rison.encode(params)}`,
      });
      const options = res.json.result.orders.map(mapToOptionType);
      return { options };
    } catch {
      return { options: [], selected: null };
    }
  },
);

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
    setOrderColorPalette: (
      state: OrdersStateType,
      action: PayloadAction<{ orderId: number; palette: string[] }>,
    ) => {
      const { orderId, palette } = action.payload;
      const applyPalette = (opt: OptionType | null) =>
        opt?.id === orderId ? { ...opt, colorPalette: palette } : opt;
      state.orders.selectedValue = applyPalette(state.orders.selectedValue);
      state.orders.allOptions = state.orders.allOptions.map(o =>
        o.id === orderId ? { ...o, colorPalette: palette } : o,
      );
      state.orders.filteredOptions = state.orders.filteredOptions.map(o =>
        o.id === orderId ? { ...o, colorPalette: palette } : o,
      );
    },
    setOrderStyle: (
      state: OrdersStateType,
      action: PayloadAction<{ orderId: number } & OrderStyle>,
    ) => {
      const { orderId, ...style } = action.payload;
      const patch = (opt: OptionType | null) =>
        opt?.id === orderId ? { ...opt, ...style } : opt;
      state.orders.selectedValue = patch(state.orders.selectedValue);
      state.orders.allOptions = state.orders.allOptions.map(o =>
        o.id === orderId ? { ...o, ...style } : o,
      );
      state.orders.filteredOptions = state.orders.filteredOptions.map(o =>
        o.id === orderId ? { ...o, ...style } : o,
      );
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
    builder.addCase(getUserOrders.rejected, state => {
      state.orders.loaded = true;
    });
  },
});

export const { updateEntity, resetEntityFilter, setOrderColorPalette, setOrderStyle } = ordersSlice.actions;

export const selectEntityAndSetOrder = createAsyncThunk<
  void,
  { key: SliceKey; option: OptionType }
>('orders/selectEntityAndSetOrder', async ({ key, option }, { dispatch }) => {
  dispatch(updateEntity({ key, option }));
});

export default ordersSlice.reducer;
