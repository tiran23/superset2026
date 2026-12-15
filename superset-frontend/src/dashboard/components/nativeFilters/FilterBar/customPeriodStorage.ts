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
import { PeriodOption } from 'src/dashboard/features/selectors/types';
import { SELECTORS_STORAGE_KEYS } from 'src/constants';
import { selectorModalType } from '../constants';
import { getFromIDB, updateInIDB } from './selectorsIdb';
import { StorageSelectorData, StorageSelectorsData } from './types';

export type CustomPeriodScope = 'base' | 'order';

type ComparisonEntry = { period: string; comparisons: PeriodOption[] };

type CustomPeriodBucket = {
  periods: PeriodOption[];
  comparisons: ComparisonEntry[];
};

export type VisibleCustomPeriods = {
  periods: PeriodOption[];
  comparisons: ComparisonEntry[];
};

type UserRecord = StorageSelectorsData[number];
type DashboardRecord =
  UserRecord['companies'][number]['orders'][number]['dashboards'][number];

const emptyBucket = (): CustomPeriodBucket => ({
  periods: [],
  comparisons: [],
});

const orderKey = (companyId: number, orderId: number) =>
  `${companyId}:${orderId}`;

const periodKey = (option: { value?: PeriodOption['value'] }) =>
  String(option?.value ?? '');

const isPeriodOption = (
  option: PeriodOption | PeriodOption[] | undefined,
): option is PeriodOption => !!option && !Array.isArray(option);

/**
 * Later entries win, except a base-scoped period is never replaced by an
 * order-scoped one. Base scope is what the user sees and what delete follows.
 */
function putPeriod(
  map: Map<string, PeriodOption>,
  option: PeriodOption,
  scope: CustomPeriodScope,
) {
  const key = periodKey(option);
  if (!key) return;
  const next = { ...option, isCustom: true, scope };
  const prev = map.get(key);
  if (!prev || scope === 'base' || prev.scope !== 'base') {
    map.set(key, next);
  }
}

function putComparison(
  map: Map<string, Map<string, PeriodOption>>,
  parent: string,
  option: PeriodOption,
  scope: CustomPeriodScope,
) {
  if (!parent) return;
  const byValue = map.get(parent) ?? new Map<string, PeriodOption>();
  const key = periodKey(option);
  if (!key) return;
  const next = { ...option, isCustom: true, scope };
  const prev = byValue.get(key);
  if (!prev || scope === 'base' || prev.scope !== 'base') {
    byValue.set(key, next);
  }
  map.set(parent, byValue);
}

function comparisonsFromMap(
  map: Map<string, Map<string, PeriodOption>>,
): ComparisonEntry[] {
  return [...map.entries()].map(([period, options]) => ({
    period,
    comparisons: [...options.values()],
  }));
}

async function readUsers() {
  const stored = await getFromIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
  );
  return Array.isArray(stored) ? stored : [];
}

function updateUsers(update: (users: StorageSelectorsData) => void) {
  return updateInIDB<StorageSelectorsData>(
    SELECTORS_STORAGE_KEYS.selectors,
    [],
    update,
  ).catch(error => console.warn('Failed to write to IndexedDB:', error));
}

function ensureUser(stored: StorageSelectorsData, userId: number) {
  let user = stored.find(item => item.user_id === userId);
  if (!user) {
    user = { user_id: userId, companies: [] };
    stored.push(user);
  }
  if (!user.customPeriodCatalog) {
    user.customPeriodCatalog = { byBaseType: {}, byOrder: {} };
  }
  return user;
}

function bucketFor(
  user: UserRecord,
  scope: CustomPeriodScope,
  periodType: string | null | undefined,
  companyId: number,
  orderId: number,
) {
  const catalog = user.customPeriodCatalog!;
  if (scope === 'base') {
    if (!periodType) return undefined;
    catalog.byBaseType[periodType] =
      catalog.byBaseType[periodType] || emptyBucket();
    return catalog.byBaseType[periodType];
  }
  const key = orderKey(companyId, orderId);
  catalog.byOrder[key] = catalog.byOrder[key] || emptyBucket();
  return catalog.byOrder[key];
}

function addToBucket(
  bucket: CustomPeriodBucket,
  key: 'period' | 'comparisonPeriod',
  option: PeriodOption,
  parentPeriod?: string,
) {
  if (key === selectorModalType.period) {
    if (!bucket.periods.some(item => periodKey(item) === periodKey(option))) {
      bucket.periods.push(option);
    }
    return;
  }
  if (!parentPeriod) return;
  let entity = bucket.comparisons.find(item => item.period === parentPeriod);
  if (!entity) {
    entity = { period: parentPeriod, comparisons: [] };
    bucket.comparisons.push(entity);
  }
  if (!entity.comparisons.some(item => periodKey(item) === periodKey(option))) {
    entity.comparisons.push(option);
  }
}

function stripFromBucket(
  bucket: CustomPeriodBucket | undefined,
  key: 'period' | 'comparisonPeriod',
  value: string,
  parentPeriod?: string,
) {
  if (!bucket) return;
  if (key === selectorModalType.period) {
    bucket.periods = bucket.periods.filter(item => periodKey(item) !== value);
    bucket.comparisons = bucket.comparisons.filter(
      item => item.period !== value,
    );
    return;
  }
  const entity = bucket.comparisons.find(item => item.period === parentPeriod);
  if (entity) {
    entity.comparisons = entity.comparisons.filter(
      item => periodKey(item) !== value,
    );
  }
}

function dashboardsOf(
  user: UserRecord,
  scope: CustomPeriodScope,
  companyId: number,
  orderId: number,
): DashboardRecord[] {
  const companies =
    (scope === 'base'
      ? user.companies
      : user.companies?.filter(company => company.company_id === companyId)) ??
    [];
  return companies.flatMap(company =>
    company.orders
      .filter(order => scope === 'base' || order.order_id === orderId)
      .flatMap(order => order.dashboards),
  );
}

function stripFromDashboard(
  record: DashboardRecord,
  key: 'period' | 'comparisonPeriod',
  value: string,
  parentPeriod: string | undefined,
  fallbackSelected: PeriodOption | undefined,
  isCurrent: boolean,
) {
  const isDeleted = (option: PeriodOption | PeriodOption[] | undefined) =>
    isPeriodOption(option) && periodKey(option) === value;

  if (key === selectorModalType.period) {
    if (record.period) {
      record.period.values = (record.period.values || []).filter(
        option => !isDeleted(option as PeriodOption),
      );
      if (
        isCurrent &&
        fallbackSelected &&
        isDeleted(record.period.selectedValue as PeriodOption)
      ) {
        record.period.selectedValue = fallbackSelected;
      }
    }
    if (record.comparisonPeriod?.dictionary) {
      record.comparisonPeriod.dictionary =
        record.comparisonPeriod.dictionary.filter(
          entity => entity.period !== value,
        );
    }
    return;
  }
  if (!record.comparisonPeriod) return;
  const entity = record.comparisonPeriod.dictionary?.find(
    item => item.period === parentPeriod,
  );
  if (entity) {
    entity.comparisons = entity.comparisons.filter(
      option => periodKey(option) !== value,
    );
  }
  if (
    isCurrent &&
    fallbackSelected &&
    isDeleted(record.comparisonPeriod.selectedValue as PeriodOption)
  ) {
    record.comparisonPeriod.selectedValue = fallbackSelected;
  }
}

export async function saveCustomPeriodToCatalog({
  userId,
  companyId,
  orderId,
  periodType,
  scope,
  key,
  option,
  parentPeriod,
}: {
  userId: number;
  companyId: number;
  orderId: number;
  periodType?: string | null;
  scope: CustomPeriodScope;
  key: 'period' | 'comparisonPeriod';
  option: PeriodOption;
  parentPeriod?: string;
}) {
  if (!userId || !companyId || !orderId) return;
  if (scope === 'base' && !periodType) return;

  await updateUsers(stored => {
    const user = ensureUser(stored, userId);
    const bucket = bucketFor(user, scope, periodType, companyId, orderId);
    if (!bucket) return;
    addToBucket(
      bucket,
      key,
      { ...option, isCustom: true, scope },
      parentPeriod,
    );
  });
}

/**
 * Periods saved before scopes existed live on each dashboard of the order.
 * They are treated as order-scoped and shown on every dashboard of that order.
 * Base-scoped periods come from the user-level catalog and apply to every
 * order of the same granularity, in any company.
 */
export async function loadVisibleCustomPeriods(
  userId: number,
  companyId: number,
  orderId: number,
  periodType?: string | null,
): Promise<VisibleCustomPeriods> {
  const empty = { periods: [], comparisons: [] };
  if (!userId || !companyId || !orderId) return empty;

  const stored = await readUsers();
  const user = stored.find(item => item.user_id === userId);
  if (!user) return empty;

  const periods = new Map<string, PeriodOption>();
  const comparisons = new Map<string, Map<string, PeriodOption>>();

  const order = user.companies
    .find(company => company.company_id === companyId)
    ?.orders.find(item => item.order_id === orderId);

  order?.dashboards.forEach(dashboard => {
    dashboard.period?.values?.forEach(option => {
      if (!isPeriodOption(option as PeriodOption)) return;
      const period = option as PeriodOption;
      putPeriod(periods, period, period.scope === 'base' ? 'base' : 'order');
    });
    dashboard.comparisonPeriod?.dictionary?.forEach(entity => {
      entity.comparisons?.forEach(option => {
        putComparison(
          comparisons,
          entity.period,
          option,
          option.scope === 'base' ? 'base' : 'order',
        );
      });
    });
  });

  const catalog = user.customPeriodCatalog;
  const orderBucket = catalog?.byOrder?.[orderKey(companyId, orderId)];
  orderBucket?.periods.forEach(option => putPeriod(periods, option, 'order'));
  orderBucket?.comparisons.forEach(entity => {
    entity.comparisons.forEach(option =>
      putComparison(comparisons, entity.period, option, 'order'),
    );
  });

  const baseBucket = periodType ? catalog?.byBaseType?.[periodType] : undefined;
  baseBucket?.periods.forEach(option => putPeriod(periods, option, 'base'));
  baseBucket?.comparisons.forEach(entity => {
    entity.comparisons.forEach(option =>
      putComparison(comparisons, entity.period, option, 'base'),
    );
  });

  return {
    periods: [...periods.values()],
    comparisons: comparisonsFromMap(comparisons),
  };
}

export function mergeSharedCustomPeriods(
  stored: StorageSelectorData | undefined,
  shared: VisibleCustomPeriods,
): StorageSelectorData | undefined {
  if (!shared.periods.length && !shared.comparisons.length) {
    return stored;
  }

  const periods = new Map<string, PeriodOption>();
  (stored?.period?.values ?? []).forEach(option => {
    if (!isPeriodOption(option as PeriodOption)) return;
    const period = option as PeriodOption;
    putPeriod(periods, period, period.scope === 'base' ? 'base' : 'order');
  });
  shared.periods.forEach(option =>
    putPeriod(periods, option, option.scope === 'base' ? 'base' : 'order'),
  );

  const comparisons = new Map<string, Map<string, PeriodOption>>();
  const absorb = (entries: ComparisonEntry[] | undefined) => {
    entries?.forEach(entity => {
      entity.comparisons?.forEach(option => {
        putComparison(
          comparisons,
          entity.period,
          option,
          option.scope === 'base' ? 'base' : 'order',
        );
      });
      if (!comparisons.has(entity.period)) {
        comparisons.set(entity.period, new Map());
      }
    });
  };
  absorb(stored?.comparisonPeriod?.dictionary);
  absorb(shared.comparisons);

  // A custom period with no saved comparison still needs an empty dictionary
  // entry so the loader can attach the default comparison options.
  periods.forEach(option => {
    const key = periodKey(option);
    if (key.includes(':') && !comparisons.has(key)) {
      comparisons.set(key, new Map());
    }
  });

  return {
    ...stored,
    period: {
      ...stored?.period,
      selectedValue: stored?.period?.selectedValue,
      values: [...periods.values()],
    },
    comparisonPeriod: {
      ...stored?.comparisonPeriod,
      selectedValue: stored?.comparisonPeriod?.selectedValue,
      dictionary: comparisonsFromMap(comparisons),
    },
  } as StorageSelectorData;
}

export async function deleteCustomPeriodFromStorage({
  userId,
  dashboardId,
  orderId,
  companyId,
  key,
  value,
  periodValue,
  fallbackSelected,
  scope,
  periodType,
}: {
  userId: number;
  dashboardId: number;
  orderId: number;
  companyId: number;
  key: 'period' | 'comparisonPeriod';
  value: string;
  periodValue?: string;
  fallbackSelected?: PeriodOption;
  scope?: CustomPeriodScope;
  periodType?: string | null;
}) {
  if (!userId || !dashboardId || !orderId || !companyId) return;

  const resolvedScope: CustomPeriodScope = scope === 'base' ? 'base' : 'order';
  await updateUsers(stored => {
    const user = stored.find(item => item.user_id === userId);
    if (!user) return;

    if (user.customPeriodCatalog) {
      if (resolvedScope === 'base') {
        if (periodType) {
          stripFromBucket(
            user.customPeriodCatalog.byBaseType[periodType],
            key,
            value,
            periodValue,
          );
        }
        // Один диапазон может быть сохранён и в ордерах. Удаляем все его копии.
        Object.values(user.customPeriodCatalog.byOrder).forEach(bucket => {
          stripFromBucket(bucket, key, value, periodValue);
        });
      } else {
        stripFromBucket(
          user.customPeriodCatalog.byOrder[orderKey(companyId, orderId)],
          key,
          value,
          periodValue,
        );
      }
    }

    dashboardsOf(user, resolvedScope, companyId, orderId).forEach(dashboard => {
      stripFromDashboard(
        dashboard,
        key,
        value,
        periodValue,
        fallbackSelected,
        dashboard.dashboard_id === dashboardId,
      );
    });
  });
}
