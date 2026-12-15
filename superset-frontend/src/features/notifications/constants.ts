import getBootstrapData from 'src/utils/getBootstrapData';

export const MY_ORDERS_PATH = '/my-orders/';

// Интервал приходит с бэка (ORDER_NOTIFICATIONS_POLL_INTERVAL_SEC), 5 минут — дефолт
const pollIntervalSec =
  getBootstrapData().common.conf.ORDER_NOTIFICATIONS_POLL_INTERVAL_SEC || 300;
export const NOTIFICATIONS_POLL_INTERVAL_MS = pollIntervalSec * 1000;

// Всплывашка живёт 10 секунд и скрывается сама.
export const NOTIFICATION_TOAST_DURATION_MS = 10 * 1000;

export const NOTIFICATIONS_PAGE_SIZE = 100;

export const DEFAULT_ORDER_BY = 'updated_at';
export const DEFAULT_ORDER_DIRECTION = 'desc' as const;

export const FILTER_COLUMNS = {
  orderName: 'order_name',
  priority: 'priority',
  status: 'status',
  periodType: 'period_type',
  companyName: 'company_name',
} as const;
