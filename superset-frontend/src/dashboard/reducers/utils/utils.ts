import { SELECTORS_STORAGE_KEYS } from '../../../constants';

export function safeJSONParse<T>(value: string | null): T | null {
  try {
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function getFromStorage<T>(key: string, fallback: T): T {
  const value = localStorage.getItem(key);
  return safeJSONParse<T>(value) ?? fallback;
}

type SelectionsStorageData = {
  user_id: number;
  companies: {
    company_id: number;
    orders: {
      order_id: number;
      selections: Record<string, number | null>;
    }[];
  }[];
}[];

export type SelectionsKeyArgs = {
  userId: number;
  companyId: number;
  orderId: number;
};

/** Ключ набора выборок: они хранятся отдельно для пользователя, компании и ордера */
export const getSelectionsRestoreKey = ({
  userId,
  companyId,
  orderId,
}: SelectionsKeyArgs) => `${userId}:${companyId}:${orderId}`;

export function getSelectionsFromStorage(
  userId: number,
  companyId: number,
  orderId: number,
): Record<string, number | null> {
  const stored = getFromStorage<SelectionsStorageData>(
    SELECTORS_STORAGE_KEYS.selections,
    [],
  );
  const user = stored.find(u => u.user_id === userId);
  const company = user?.companies.find(c => c.company_id === companyId);
  const order = company?.orders.find(o => o.order_id === orderId);
  return order?.selections ?? {};
}

export function saveSelectionToStorage(
  userId: number,
  companyId: number,
  orderId: number,
  selectionType: string,
  selectionId: number | null,
): void {
  try {
    const stored = getFromStorage<SelectionsStorageData>(
      SELECTORS_STORAGE_KEYS.selections,
      [],
    );

    let userIndex = stored.findIndex(u => u.user_id === userId);
    if (userIndex < 0) {
      stored.push({ user_id: userId, companies: [] });
      userIndex = stored.length - 1;
    }

    const { companies } = stored[userIndex];
    let companyIndex = companies.findIndex(c => c.company_id === companyId);
    if (companyIndex < 0) {
      companies.push({ company_id: companyId, orders: [] });
      companyIndex = companies.length - 1;
    }

    const { orders } = companies[companyIndex];
    let orderIndex = orders.findIndex(o => o.order_id === orderId);
    if (orderIndex < 0) {
      orders.push({ order_id: orderId, selections: {} });
      orderIndex = orders.length - 1;
    }

    orders[orderIndex].selections = {
      ...orders[orderIndex].selections,
      [selectionType]: selectionId,
    };

    localStorage.setItem(
      SELECTORS_STORAGE_KEYS.selections,
      JSON.stringify(stored),
    );
  } catch (e) {
    console.warn('Failed to save selection to localStorage:', e);
  }
}
