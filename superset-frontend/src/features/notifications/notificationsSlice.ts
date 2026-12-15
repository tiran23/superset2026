import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import * as notificationsApi from './api';
import { NON_PRIORITY } from './types';
import type {
  NotificationGroup,
  NotificationOrder,
  NotificationsListQuery,
  NotificationsState,
  SetPriorityByFilterBody,
  SetPriorityByIdsBody,
  SetStatusByFilterBody,
  SetStatusByIdsBody,
  UnreadCounts,
} from './types';
import { emptyUnread, toUnread } from './utils';

export type FetchNotificationsListArg = NotificationsListQuery & {
  append: boolean;
};

type NotificationsRoot = {
  notifications: NotificationsState;
};

type ListReject = {
  serial: number;
  message: string;
};

const initialState: NotificationsState = {
  orders: {
    list: [],
    total: 0,
    current_status: {
      unread: emptyUnread(),
    },
  },
  listLoading: false,
  listLoadingMore: false,
  listError: null,
  hasMore: false,
  loadedPage: 0,
  activeListSerial: 0,
  listRequestSerial: 0,
  // Последние счётчики, про которые уже решили — показывать всплывашку или нет.
  announcedUnread: null,
  dismissedUnread: {
    priority: null,
    [NON_PRIORITY]: null,
  },
  toasts: [],
};

const patchOrders = (
  list: NotificationOrder[],
  orderIds: number[],
  patch: Partial<Pick<NotificationOrder, 'status' | 'priority'>>,
) => {
  const ids = new Set(orderIds);
  list.forEach(item => {
    if (ids.has(item.order_id)) {
      Object.assign(item, patch);
    }
  });
};

const pushToast = (
  state: NotificationsState,
  group: NotificationGroup,
  count: number,
) => {
  state.toasts = state.toasts.filter(toast => toast.group !== group);
  state.toasts.push({
    id: `${group}-${count}-${Date.now()}`,
    group,
    count,
  });
};

// Всплывашка только когда непрочитанных стало больше. Тихое обновление
// после операций просто запоминает новые числа, чтобы не повторять тост.
const announceUnread = (
  state: NotificationsState,
  next: UnreadCounts,
  notify: boolean,
) => {
  const prev = state.announcedUnread;
  if (notify) {
    (['priority', NON_PRIORITY] as NotificationGroup[]).forEach(group => {
      const count = next[group];
      const grew = prev == null || count > prev[group];
      if (grew && count > 0) {
        pushToast(state, group, count);
      }
    });
  }
  state.announcedUnread = { ...next };
};

export const fetchNotificationStatus = createAsyncThunk(
  'notifications/fetchStatus',
  async ({ notify }: { notify: boolean }) => ({
    status: await notificationsApi.fetchNotificationsStatus(),
    notify,
  }),
);

export const fetchNotificationsPage = createAsyncThunk(
  'notifications/fetchList',
  async (arg: FetchNotificationsListArg, { getState, rejectWithValue }) => {
    const serial = (getState() as NotificationsRoot).notifications
      .activeListSerial;
    try {
      const page = await notificationsApi.fetchNotificationsList(arg);
      return { page, serial };
    } catch (error) {
      return rejectWithValue({
        serial,
        message: error instanceof Error ? error.message : String(error),
      } as ListReject);
    }
  },
);

export const updateNotificationsPriority = createAsyncThunk(
  'notifications/setPriorityByIds',
  async (body: SetPriorityByIdsBody) => {
    await notificationsApi.setNotificationsPriorityByIds(body);
    return body;
  },
);

export const updateNotificationsStatus = createAsyncThunk(
  'notifications/setStatusByIds',
  async (body: SetStatusByIdsBody) => {
    await notificationsApi.setNotificationsStatusByIds(body);
    return body;
  },
);

export const updateAllNotificationsPriority = createAsyncThunk(
  'notifications/setPriorityByFilter',
  async (body: SetPriorityByFilterBody) => {
    await notificationsApi.setNotificationsPriorityByFilter(body);
    return body;
  },
);

export const updateAllNotificationsStatus = createAsyncThunk(
  'notifications/setStatusByFilter',
  async (body: SetStatusByFilterBody) => {
    await notificationsApi.setNotificationsStatusByFilter(body);
    return body;
  },
);

export const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    dismissNotificationToast(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter(toast => toast.id !== action.payload);
    },
    dismissNotificationGroup(state, action: PayloadAction<NotificationGroup>) {
      const group = action.payload;
      state.dismissedUnread[group] = state.orders.current_status.unread[group];
    },
  },
  extraReducers: builder => {
    builder.addCase(fetchNotificationStatus.fulfilled, (state, action) => {
      const unread = toUnread(action.payload.status?.orders?.unread);
      state.orders.current_status.unread = unread;
      announceUnread(state, unread, action.payload.notify);
    });

    builder.addCase(fetchNotificationsPage.pending, (state, action) => {
      state.listError = null;
      if (action.meta.arg.append) {
        state.listLoadingMore = true;
        return;
      }
      state.listRequestSerial += 1;
      state.activeListSerial = state.listRequestSerial;
      state.listLoading = true;
    });
    builder.addCase(fetchNotificationsPage.fulfilled, (state, action) => {
      if (action.payload.serial !== state.activeListSerial) return;
      const { items, total } = action.payload.page;
      if (action.meta.arg.append) {
        const seen = new Set(state.orders.list.map(item => item.order_id));
        items.forEach(item => {
          if (!seen.has(item.order_id)) state.orders.list.push(item);
        });
      } else {
        state.orders.list = items;
      }
      state.orders.total = total;
      state.loadedPage = action.meta.arg.page_number;
      state.hasMore =
        state.orders.list.length < total &&
        items.length >= action.meta.arg.page_size;
      state.listLoading = false;
      state.listLoadingMore = false;
    });
    builder.addCase(fetchNotificationsPage.rejected, (state, action) => {
      const payload = action.payload as ListReject | undefined;
      if (payload && payload.serial !== state.activeListSerial) return;
      state.listLoading = false;
      state.listLoadingMore = false;
      state.listError =
        payload?.message || action.error.message || 'Request failed';
    });

    builder.addCase(updateNotificationsPriority.fulfilled, (state, action) => {
      patchOrders(state.orders.list, action.payload.order_ids, {
        priority: action.payload.priority,
      });
    });
    builder.addCase(updateNotificationsStatus.fulfilled, (state, action) => {
      patchOrders(state.orders.list, action.payload.order_ids, {
        status: action.payload.status,
      });
    });
  },
});

export const { dismissNotificationToast, dismissNotificationGroup } =
  notificationsSlice.actions;

export default notificationsSlice.reducer;
