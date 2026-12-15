export const NON_PRIORITY = 'non_priority' as const;

export type NotificationStatus = 'read' | 'unread';
export type NotificationPriority = 'priority' | 'non_priority';
export type NotificationPeriodType = 'week' | 'month';
export type NotificationGroup = 'priority' | typeof NON_PRIORITY;
export type SortDirection = 'asc' | 'desc';

// Счётчики непрочитанного. Новые типы уведомлений добавят соседние ключи
// рядом с orders, не меняя эту пару.
export type UnreadCounts = {
  priority: number;
  non_priority: number;
};

export type NotificationOrder = {
  order_id: number;
  order_name: string;
  company_id: number;
  order_type: NotificationPeriodType;
  updated_at: string;
  company_name: string;
  last_period: string;
  status: NotificationStatus;
  priority: NotificationPriority;
};

export type NotificationFilter = {
  column: string;
  value: string;
};

export type NotificationsListQuery = {
  filter: NotificationFilter[];
  order_by: string;
  order_direction: SortDirection;
  page_size: number;
  page_number: number;
};

export type NotificationsStatusResponse = {
  orders: {
    unread: UnreadCounts;
  };
};

export type NotificationsListResponse = {
  total: number;
  items: NotificationOrder[];
};

export type NotificationListApiItem = {
  order_id: number;
  order_name: string;
  company_id: number;
  period_type: NotificationPeriodType;
  updated_at: string;
  company_name: string;
  last_period?: string;
  status: NotificationStatus;
  priority: NotificationPriority;
};

export type NotificationsListApiResponse = {
  total: number;
  items: NotificationListApiItem[];
};

export type SetPriorityByIdsBody = {
  order_ids: number[];
  priority: NotificationPriority;
};

export type SetStatusByIdsBody = {
  order_ids: number[];
  status: NotificationStatus;
};

export type SetPriorityByFilterBody = {
  filter: NotificationFilter[];
  priority: NotificationPriority;
};

export type SetStatusByFilterBody = {
  filter: NotificationFilter[];
  status: NotificationStatus;
};

export type OrderUpdateToast = {
  id: string;
  group: NotificationGroup;
  count: number;
};

export type NotificationsState = {
  orders: {
    list: NotificationOrder[];
    total: number;
    current_status: {
      unread: UnreadCounts;
    };
  };
  listLoading: boolean;
  listLoadingMore: boolean;
  listError: string | null;
  hasMore: boolean;
  loadedPage: number;
  activeListSerial: number;
  listRequestSerial: number;
  announcedUnread: UnreadCounts | null;
  dismissedUnread: Record<NotificationGroup, number | null>;
  toasts: OrderUpdateToast[];
};
