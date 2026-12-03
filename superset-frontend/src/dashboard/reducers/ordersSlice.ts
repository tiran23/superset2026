import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  setCompanyColorPaletteOverride,
  SupersetClient,
} from '@superset-ui/core';
import {
  deleteMyCompanyPalette as deleteMyCompanyPaletteApi,
  fetchCompanyPalettes as fetchCompanyPalettesApi,
  fetchUserCompanyOptions,
  fetchUserOrderOptions,
  saveMyCompanyPalette as saveMyCompanyPaletteApi,
  selectActiveCompanyPalette as selectActiveCompanyPaletteApi,
} from 'src/features/user/api';
import {
  CompanyPalette,
  CompanyPalettesResponse,
  DeleteMyCompanyPaletteResponse,
  OptionType,
  SaveMyCompanyPalettePayload,
  SaveMyCompanyPaletteResponse,
  SelectActiveCompanyPaletteResponse,
} from 'src/features/user/types';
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

type CompanyPalettesState = {
  companyId: number | null;
  myPalette: CompanyPalette | null;
  sharedPalettes: CompanyPalette[];
  activePaletteId: number | null;
  appliedSignature: string | null;
  loaded: boolean;
  error: boolean;
  loading: boolean;
  saving: boolean;
  latestGetRequestId: string | null;
  version: number;
};

export type OrdersStateType = Record<SliceKey, CommonEntityState> & {
  companyPalettes: CompanyPalettesState;
};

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
  companyPalettes: {
    companyId: null,
    myPalette: null,
    sharedPalettes: [],
    activePaletteId: null,
    appliedSignature: null,
    loaded: false,
    error: false,
    loading: false,
    saving: false,
    latestGetRequestId: null,
    version: 0,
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

export const getCompanyPalettes = createAsyncThunk<
  CompanyPalettesResponse,
  number
>(
  'orders/getCompanyPalettes',
  async companyId => fetchCompanyPalettesApi(companyId),
  {
    condition: (companyId, { getState }) => {
      const state = getState() as { orders?: OrdersStateType };
      const cp = state.orders?.companyPalettes;
      if (!cp) return true;
      return !(cp.companyId === companyId && cp.loading);
    },
  },
);

export const saveMyCompanyPalette = createAsyncThunk<
  SaveMyCompanyPaletteResponse,
  { companyId: number } & SaveMyCompanyPalettePayload
>(
  'orders/saveMyCompanyPalette',
  async ({ companyId, colors, is_shared, name, activate }) =>
    saveMyCompanyPaletteApi(companyId, {
      colors,
      is_shared,
      name,
      activate,
    }),
);

export const deleteMyCompanyPalette = createAsyncThunk<
  DeleteMyCompanyPaletteResponse,
  number
>('orders/deleteMyCompanyPalette', async companyId =>
  deleteMyCompanyPaletteApi(companyId),
);

export const selectActiveCompanyPalette = createAsyncThunk<
  SelectActiveCompanyPaletteResponse,
  { companyId: number; paletteId: number | null }
>('orders/selectActiveCompanyPalette', async ({ companyId, paletteId }) =>
  selectActiveCompanyPaletteApi(companyId, paletteId),
);

function resolveActiveCompanyPalette(
  companyPalettes: CompanyPalettesState,
): CompanyPalette | null {
  const { activePaletteId, myPalette, sharedPalettes } = companyPalettes;
  if (activePaletteId == null) {
    return null;
  }
  if (myPalette?.id === activePaletteId) {
    return myPalette;
  }
  return sharedPalettes.find(p => p.id === activePaletteId) ?? null;
}

function applyActiveCompanyPaletteOverride(state: OrdersStateType) {
  const active = resolveActiveCompanyPalette(state.companyPalettes);
  const label = active?.name || active?.owner_name || '';
  const nextSignature = active?.colors?.length
    ? JSON.stringify({ colors: active.colors, label })
    : null;
  if (nextSignature === state.companyPalettes.appliedSignature) {
    return;
  }
  state.companyPalettes.appliedSignature = nextSignature;
  if (active?.colors?.length) {
    setCompanyColorPaletteOverride(active.colors, label || undefined);
  } else {
    setCompanyColorPaletteOverride(undefined);
  }
  state.companyPalettes.version += 1;
}

function resetCompanyPalettesState(state: OrdersStateType) {
  state.companyPalettes.companyId = null;
  state.companyPalettes.myPalette = null;
  state.companyPalettes.sharedPalettes = [];
  state.companyPalettes.activePaletteId = null;
  state.companyPalettes.loaded = false;
  state.companyPalettes.error = false;
  state.companyPalettes.loading = false;
  state.companyPalettes.saving = false;
  state.companyPalettes.latestGetRequestId = null;
  applyActiveCompanyPaletteOverride(state);
}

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
      const previousCompanyId = state.companies.selectedValue?.id;
      state[key].selectedValue = option;
      if (key === 'companies' && previousCompanyId !== option.id) {
        resetCompanyPalettesState(state);
      }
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
    clearCompanyPalettes: (state: OrdersStateType) => {
      resetCompanyPalettesState(state);
    },
  },
  extraReducers: builder => {
    builder.addCase(getUserCompanies.fulfilled, (state, action) => {
      state.companies.filteredOptions = action.payload.options;
      state.companies.allOptions = action.payload.options;
      state.companies.selectedValue = action.payload.selected;
      state.companies.loaded = true;
      if (
        state.companyPalettes.companyId !== null &&
        state.companyPalettes.companyId !== action.payload.selected?.id
      ) {
        resetCompanyPalettesState(state);
      }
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

    builder.addCase(getCompanyPalettes.pending, (state, action) => {
      const companyId = action.meta.arg;
      if (isStaleOrdersRequest(state, companyId)) return;
      if (state.companyPalettes.companyId !== companyId) {
        resetCompanyPalettesState(state);
        state.companyPalettes.companyId = companyId;
      }
      state.companyPalettes.error = false;
      state.companyPalettes.loading = true;
      state.companyPalettes.latestGetRequestId = action.meta.requestId;
    });
    builder.addCase(getCompanyPalettes.fulfilled, (state, action) => {
      const companyId = action.meta.arg;
      if (isStaleOrdersRequest(state, companyId)) return;
      if (
        state.companyPalettes.saving ||
        state.companyPalettes.latestGetRequestId !== action.meta.requestId
      ) {
        return;
      }
      state.companyPalettes.loading = false;
      state.companyPalettes.latestGetRequestId = null;
      state.companyPalettes.companyId = companyId;
      state.companyPalettes.myPalette = action.payload.my_palette;
      state.companyPalettes.sharedPalettes =
        action.payload.shared_palettes || [];
      state.companyPalettes.activePaletteId = action.payload.active_palette_id;
      state.companyPalettes.loaded = true;
      state.companyPalettes.error = false;
      applyActiveCompanyPaletteOverride(state);
    });
    builder.addCase(getCompanyPalettes.rejected, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg)) return;
      if (state.companyPalettes.latestGetRequestId !== action.meta.requestId) {
        return;
      }
      state.companyPalettes.latestGetRequestId = null;
      state.companyPalettes.error = true;
      state.companyPalettes.loading = false;
    });

    builder.addCase(saveMyCompanyPalette.pending, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      state.companyPalettes.latestGetRequestId = null;
      state.companyPalettes.loading = false;
      state.companyPalettes.saving = true;
    });
    builder.addCase(saveMyCompanyPalette.fulfilled, (state, action) => {
      const { companyId } = action.meta.arg;
      if (isStaleOrdersRequest(state, companyId)) return;
      state.companyPalettes.companyId = companyId;
      state.companyPalettes.myPalette = action.payload.my_palette;
      state.companyPalettes.activePaletteId = action.payload.active_palette_id;
      state.companyPalettes.loaded = true;
      state.companyPalettes.error = false;
      state.companyPalettes.saving = false;
      applyActiveCompanyPaletteOverride(state);
    });
    builder.addCase(saveMyCompanyPalette.rejected, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      state.companyPalettes.saving = false;
    });

    builder.addCase(deleteMyCompanyPalette.pending, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg)) return;
      state.companyPalettes.latestGetRequestId = null;
      state.companyPalettes.loading = false;
      state.companyPalettes.saving = true;
    });
    builder.addCase(deleteMyCompanyPalette.fulfilled, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg)) return;
      state.companyPalettes.myPalette = null;
      state.companyPalettes.activePaletteId = action.payload.active_palette_id;
      state.companyPalettes.saving = false;
      applyActiveCompanyPaletteOverride(state);
    });
    builder.addCase(deleteMyCompanyPalette.rejected, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg)) return;
      state.companyPalettes.saving = false;
    });

    builder.addCase(selectActiveCompanyPalette.pending, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      state.companyPalettes.latestGetRequestId = null;
      state.companyPalettes.loading = false;
      state.companyPalettes.saving = true;
    });
    builder.addCase(selectActiveCompanyPalette.fulfilled, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      state.companyPalettes.activePaletteId = action.payload.active_palette_id;
      state.companyPalettes.saving = false;
      applyActiveCompanyPaletteOverride(state);
    });
    builder.addCase(selectActiveCompanyPalette.rejected, (state, action) => {
      if (isStaleOrdersRequest(state, action.meta.arg.companyId)) return;
      state.companyPalettes.saving = false;
    });
  },
});

export const {
  updateEntity,
  resetEntityFilter,
  setFavoritesOnly,
  clearCompanyPalettes,
} = ordersSlice.actions;

export const selectEntityAndSetOrder = createAsyncThunk<
  void,
  { key: SliceKey; option: OptionType }
>('orders/selectEntityAndSetOrder', async ({ key, option }, { dispatch }) => {
  dispatch(updateEntity({ key, option }));
});

export default ordersSlice.reducer;
