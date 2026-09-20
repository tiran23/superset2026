import { SupersetClient } from '@superset-ui/core';
import { SortData } from '../ui/SortPopover/types';
import { FactItem, FactValues } from '../ui/SortPopover/sortSelection';

export const fetchProductFactValues = async ({
  data,
  items,
  mode,
  rlsRestriction,
}: {
  data: SortData;
  items: FactItem[];
  mode: 'basic' | 'advanced';
  rlsRestriction: { column?: string; value?: number };
}): Promise<FactValues> => {
  if (!items.length || !rlsRestriction?.value) {
    return {};
  }

  const response = await SupersetClient.post({
    endpoint: '/api/v1/chart/product_fact_values',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fact: data.measure,
      selected_market: data.marketKey,
      selected_period: data.periodKey,
      mode,
      items,
      rls_restriction: rlsRestriction,
    }),
  });

  return response.json?.result ?? {};
};
