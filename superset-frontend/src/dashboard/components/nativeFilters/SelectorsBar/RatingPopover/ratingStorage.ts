/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { RatingData } from './types';

const RATING_STORAGE_KEY = 'rating';

type RatingDashboard = {
  dashboard_id: number;
  rating: RatingData;
};

type RatingOrder = {
  order_id: number;
  dashboards: RatingDashboard[];
};

type RatingCompany = {
  company_id: number;
  orders: RatingOrder[];
};

type RatingUser = {
  user_id: number;
  companies: RatingCompany[];
};

export type StorageRatingData = RatingUser[];

function readStorage(): StorageRatingData {
  try {
    const raw = localStorage.getItem(RATING_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getRatingFromStorage(
  userId: number,
  dashboardId: number,
  orderId: number,
  companyId: number,
): RatingData | undefined {
  if (!userId || !dashboardId || !orderId || !companyId) {
    return undefined;
  }

  const stored = readStorage();
  const user = stored.find(u => u.user_id === userId);
  const company = user?.companies.find(c => c.company_id === companyId);
  const order = company?.orders.find(o => o.order_id === orderId);
  const dashboard = order?.dashboards.find(d => d.dashboard_id === dashboardId);

  return dashboard?.rating;
}

export function saveRating(
  rating: RatingData,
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
    order.dashboards.push({ dashboard_id: dashboardId, rating });
  } else {
    order.dashboards[dashboardIndex] = { dashboard_id: dashboardId, rating };
  }

  try {
    localStorage.setItem(RATING_STORAGE_KEY, JSON.stringify(storedData));
  } catch (e) {
    console.warn('Failed to write rating to localStorage:', e);
  }
}
