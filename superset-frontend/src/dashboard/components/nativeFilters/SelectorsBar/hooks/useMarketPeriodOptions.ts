import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { SupersetClient } from '@superset-ui/core';
import { RootState } from 'src/dashboard/types';
import { selectorType } from '../../constants';
import { transformMarkets } from '../../FilterBar/utils';

const MARKET_TYPE = 'market';

interface UseMarketPeriodOptionsReturn {
  marketDictOptions: any[];
  periodDictOptions: any[];
}

export function useMarketPeriodOptions(): UseMarketPeriodOptionsReturn {
  const {
    orders: { selectedValue: selectedOrder },
  } = useSelector((state: RootState) => state.orders);

  const { options: tempPeriodDictOptions } = useSelector(
    (state: RootState) => state.selectors?.selectors?.period,
  );

  const { dictOptions: tempMarketDictOptions } = useSelector(
    (state: RootState) => state.selectors?.selectors?.[MARKET_TYPE],
  );

  const [periodDictOptions, setPeriodDictOptions] = useState<any[]>([]);

  const [marketDictOptions, setMarketDictOptions] = useState<any[]>([]);

  const rlsRestriction = selectedOrder
    ? { column: 'order_id', value: selectedOrder.value }
    : {};

  useEffect(() => {
    if (tempMarketDictOptions?.length && tempPeriodDictOptions?.length) {
      setMarketDictOptions(tempMarketDictOptions);
      setPeriodDictOptions(tempPeriodDictOptions);
      return undefined;
    }

    // Ответ опоздавшего запроса не должен перезаписать справочники другого
    // заказа или обновить стейт уже размонтированного окна.
    let cancelled = false;

    SupersetClient.post({
      endpoint: '/api/v1/chart/check_selectors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        selectors: ['Market', 'Period'],
        rls_restriction: rlsRestriction,
      }),
    })
      .then(res => {
        if (cancelled) {
          return;
        }
        res.json?.selectors?.forEach((el: any) => {
          if (el.type_selector === selectorType.period) {
            const readyPeriods = el.avaliable_periods?.map((option: any) => ({
              ...option,
              isNotActive: !option.available,
            }));
            if (Array.isArray(readyPeriods)) {
              setPeriodDictOptions(readyPeriods);
            }
          }
          if (el.type_selector === selectorType.market) {
            const readyMarkets = transformMarkets(el.available_markets);
            if (Array.isArray(readyMarkets)) {
              setMarketDictOptions(readyMarkets);
            }
          }
        });
      })
      .catch(e => {
        console.warn('Failed to load market/period dictionaries:', e);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrder?.value, tempMarketDictOptions, tempPeriodDictOptions]);

  return {
    marketDictOptions,
    periodDictOptions,
  };
}
