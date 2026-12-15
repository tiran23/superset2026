import { SupersetClient } from '@superset-ui/core';
import { getClientErrorObject } from 'src/utils/getClientErrorObject';
import type {
  NotificationListApiItem,
  NotificationOrder,
  NotificationsListApiResponse,
  NotificationsListQuery,
  NotificationsListResponse,
  NotificationsStatusResponse,
  SetPriorityByFilterBody,
  SetPriorityByIdsBody,
  SetStatusByFilterBody,
  SetStatusByIdsBody,
} from '../types';

const STATUS_ENDPOINT = '/api/v1/notifications/status';
const LIST_ENDPOINT = '/api/v1/notifications/list';
const SET_ALL_PRIORITY_ENDPOINT = '/api/v1/notifications/all/set_priority';
const SET_ALL_STATUS_ENDPOINT = '/api/v1/notifications/all/set_status';
const SET_PRIORITY_ENDPOINT = '/api/v1/notifications/list/set_priority';
const SET_STATUS_ENDPOINT = '/api/v1/notifications/list/set_status';

// Бэк может отдать тело как есть или завернуть его в result, как остальные ручки.
function unwrap<T>(json: unknown): T {
  if (json && typeof json === 'object' && 'result' in json && json.result) {
    return json.result as T;
  }
  return json as T;
}

async function request<T>(run: () => Promise<{ json: unknown }>): Promise<T> {
  try {
    const response = await run();
    return unwrap<T>(response.json);
  } catch (err) {
    const clientError = await getClientErrorObject(err);
    throw new Error(
      clientError.message || clientError.error || 'Request failed',
    );
  }
}

function toOrder(item: NotificationListApiItem): NotificationOrder {
  return {
    order_id: item.order_id,
    order_name: item.order_name,
    company_id: item.company_id,
    order_type: item.period_type,
    updated_at: item.updated_at,
    company_name: item.company_name,
    last_period: item.last_period ?? '',
    status: item.status,
    priority: item.priority,
  };
}

export function fetchNotificationsStatus() {
  return request<NotificationsStatusResponse>(() =>
    SupersetClient.get({ endpoint: STATUS_ENDPOINT }),
  );
}

export async function fetchNotificationsList(
  query: NotificationsListQuery,
): Promise<NotificationsListResponse> {
  const response = await request<NotificationsListApiResponse>(() =>
    SupersetClient.post({
      endpoint: LIST_ENDPOINT,
      jsonPayload: {
        filter: query.filter,
        order_by: query.order_by,
        order_direction: query.order_direction,
        page_size: query.page_size,
        page_number: query.page_number,
      },
    }),
  );
  return {
    total: response.total ?? 0,
    items: (response.items ?? []).map(toOrder),
  };
}

export function setNotificationsPriorityByIds(body: SetPriorityByIdsBody) {
  return request<unknown>(() =>
    SupersetClient.post({
      endpoint: SET_PRIORITY_ENDPOINT,
      jsonPayload: body,
    }),
  );
}

export function setNotificationsStatusByIds(body: SetStatusByIdsBody) {
  return request<unknown>(() =>
    SupersetClient.post({
      endpoint: SET_STATUS_ENDPOINT,
      jsonPayload: body,
    }),
  );
}

export function setNotificationsPriorityByFilter(
  body: SetPriorityByFilterBody,
) {
  return request<unknown>(() =>
    SupersetClient.post({
      endpoint: SET_ALL_PRIORITY_ENDPOINT,
      jsonPayload: body,
    }),
  );
}

export function setNotificationsStatusByFilter(body: SetStatusByFilterBody) {
  return request<unknown>(() =>
    SupersetClient.post({
      endpoint: SET_ALL_STATUS_ENDPOINT,
      jsonPayload: body,
    }),
  );
}
