import { t } from '@superset-ui/core';
import {
  ByodDimension,
  ByodSlot,
  getSlotsForVizType,
  PersistedByodLayout,
} from 'src/dashboard/features/byod';
import { getByodDimensionLabel, getByodSlotLabel } from './labels';

export interface ByodLayoutLine {
  slotLabel: string;
  text: string;
}

// Подпись измерения «Период» с учётом группировки и показываемых периодов сравнения
const getPeriodLabel = (layout: Partial<PersistedByodLayout>): string => {
  const grouped = Boolean(layout.groupByPeriod);
  if (layout.showComparisonPeriod && layout.showComparisonPeriodPrev) {
    return grouped
      ? t('Grouped Period, Comparison Period and Comparison Period-1')
      : t('Period, Comparison Period and Comparison Period-1');
  }
  if (layout.showComparisonPeriod) {
    return grouped
      ? t('Grouped Period and Comparison Period')
      : t('Period and Comparison Period');
  }
  if (layout.showComparisonPeriodPrev) {
    return grouped
      ? t('Grouped Period and Comparison Period-1')
      : t('Period and Comparison Period-1');
  }
  return grouped ? t('Grouped Period') : t('Period');
};

/**
 * Строки сохранённого BYOD-макета для превью набора:
 * по строке на каждый непустой слот, в порядке слотов типа графика.
 */
export const describeByodLayout = (
  layout?: Partial<PersistedByodLayout> | null,
): ByodLayoutLine[] => {
  if (!layout?.vizType) {
    return [];
  }

  const storedSlots: Partial<Record<ByodSlot | 'stack', ByodDimension[]>> = {
    ...(layout.slots ?? {}),
  };
  // Старые макеты stacked bar хранили весь groupby в `stack`
  // (см. mergeStoredByodLayout).
  if (
    layout.vizType === 'bar-custom-stack' &&
    storedSlots.stack?.length &&
    !storedSlots.axis2?.length &&
    !storedSlots.dimension?.length
  ) {
    storedSlots.dimension = storedSlots.stack;
  }

  const periodLabel = getPeriodLabel(layout);

  return getSlotsForVizType(layout.vizType).flatMap(slot => {
    const dimensions = (storedSlots[slot] ?? []).filter(
      dimension => dimension !== 'fact',
    );
    if (!dimensions.length) {
      return [];
    }
    return [
      {
        slotLabel: getByodSlotLabel(slot, layout.vizType),
        text: dimensions
          .map(dimension =>
            dimension === 'period'
              ? periodLabel
              : getByodDimensionLabel(dimension),
          )
          .join(', '),
      },
    ];
  });
};
