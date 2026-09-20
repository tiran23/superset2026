import { useCallback } from 'react';
import { useStore } from 'react-redux';
import { logging, SupersetClient } from '@superset-ui/core';
import { selectorType } from 'src/dashboard/components/nativeFilters/constants';

// не /superset/log/: тот закрыт правом can_log, которого нет у пользователей
const DASHBOARD_STATE_ENDPOINT = '/api/v1/dashboard_state/';

/**
 * Бизнес-логирование действий на дашборде: одно действие = одна запись,
 * без разбивки по чартам.
 */
export type BusinessActionType = 'open' | 'apply' | 'export';

type BusinessEventExtra = {
  is_default_state?: boolean;
  export_format?: 'xlsx' | 'csv';
};

const NO_SELECTOR = 'No selector';

const toValues = (selected: any): string[] => {
  const options = Array.isArray(selected) ? selected : [selected];
  return options
    .map(option => option?.value)
    .filter(value => value !== undefined && value !== null);
};

/**
 * Формат тот же, что уходит в chart/data (см. buildQueryObject): считает
 * selectors_count бэк, поэтому цифры сходятся с ИБ-контуром.
 */
export const buildSelectorsSnapshot = (selectors: any) => {
  const pickValues = (key: string) => {
    const selector = selectors?.[key];
    if (!selector?.isActive) return [];
    return toValues(
      selector.selectedOptions ?? selector.initialSelectedOptions,
    );
  };

  const markets = pickValues('market');
  const products = pickValues('product');
  const periods = pickValues('period');

  return [
    {
      type_selector: selectorType.market,
      selected_markets: markets.length ? markets : [NO_SELECTOR],
    },
    {
      type_selector: selectorType.product,
      selected_products: products.length ? products : [NO_SELECTOR],
    },
    {
      type_selector: selectorType.period,
      selected_period: periods[0] ?? NO_SELECTOR,
    },
  ];
};

export const buildBusinessEventPayload = (
  state: any,
  actionType: BusinessActionType,
  extra: BusinessEventExtra = {},
) => ({
  action_type: actionType,
  // раньше проставлял loggerMiddleware, мимо которого мы теперь идём
  impression_id: state?.impressionId ?? null,
  dashboard_id: state?.dashboardInfo?.id ?? null,
  // без query: там длинный native_filters_key
  dashboard_url: `${window.location.origin}${window.location.pathname}`,
  order_id: state?.orders?.orders?.selectedValue?.value ?? null,
  selectors: buildSelectorsSnapshot(state?.selectors?.selectors),
  ...extra,
});

// Ключ на уровне модуля, а не в useRef: фильтр-бар перемонтируется и ref
// обнуляется. Сравниваем с последним, чтобы возврат на дашборд считался
// новым открытием.
let lastOpenKey: string | null = null;

export const shouldLogDashboardOpen = (key: string): boolean => {
  if (lastOpenKey === key) return false;
  lastOpenKey = key;
  return true;
};

/** Стейт снимаем в момент вызова, чтобы колбэк не пересоздавался. */
export function useBusinessEventLogger() {
  const store = useStore();

  return useCallback(
    (actionType: BusinessActionType, extra: BusinessEventExtra = {}) => {
      try {
        SupersetClient.post({
          endpoint: DASHBOARD_STATE_ENDPOINT,
          jsonPayload: buildBusinessEventPayload(
            store.getState(),
            actionType,
            extra,
          ),
        }).catch(error => {
          logging.warn('business event logging failed', error);
        });
      } catch (error) {
        logging.warn('business event logging failed', error);
      }
    },
    [store],
  );
}
