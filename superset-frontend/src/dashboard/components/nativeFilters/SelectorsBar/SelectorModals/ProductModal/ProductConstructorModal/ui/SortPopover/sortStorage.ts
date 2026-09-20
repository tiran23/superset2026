import { SortData } from './types';

const SORT_STORAGE_KEY = 'product_sort';

type SortDashboard = {
  dashboard_id: number;
  sort: SortData;
};

type SortOrder = {
  order_id: number;
  dashboards: SortDashboard[];
};

type SortCompany = {
  company_id: number;
  orders: SortOrder[];
};

type SortUser = {
  user_id: number;
  companies: SortCompany[];
};

export type StorageSortData = SortUser[];

function readStorage(): StorageSortData {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getSortFromStorage(
  userId: number,
  dashboardId: number,
  orderId: number,
  companyId: number,
): SortData | undefined {
  if (!userId || !dashboardId || !orderId || !companyId) {
    return undefined;
  }

  const stored = readStorage();
  const user = stored.find(u => u.user_id === userId);
  const company = user?.companies.find(c => c.company_id === companyId);
  const order = company?.orders.find(o => o.order_id === orderId);
  const dashboard = order?.dashboards.find(d => d.dashboard_id === dashboardId);

  return dashboard?.sort;
}

export function saveSort(
  sort: SortData,
  userId: number,
  dashboardId: number,
  orderId: number,
  companyId: number,
): void {
  if (!userId || !dashboardId || !orderId || !companyId) {
    return;
  }

  const storedData = readStorage();

  let user = storedData.find(u => u.user_id === userId);
  if (!user) {
    user = { user_id: userId, companies: [] };
    storedData.push(user);
  }

  let company = user.companies.find(c => c.company_id === companyId);
  if (!company) {
    company = { company_id: companyId, orders: [] };
    user.companies.push(company);
  }

  let order = company.orders.find(o => o.order_id === orderId);
  if (!order) {
    order = { order_id: orderId, dashboards: [] };
    company.orders.push(order);
  }

  const dashboardIndex = order.dashboards.findIndex(
    d => d.dashboard_id === dashboardId,
  );
  if (dashboardIndex < 0) {
    order.dashboards.push({ dashboard_id: dashboardId, sort });
  } else {
    order.dashboards[dashboardIndex] = { dashboard_id: dashboardId, sort };
  }

  try {
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(storedData));
  } catch (e) {
    console.warn('Failed to write product sort to localStorage:', e);
  }
}
