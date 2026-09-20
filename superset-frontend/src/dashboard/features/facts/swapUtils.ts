import { omit } from 'lodash';
import { ChartSwap, FactColumn, FactGroup, SwapData } from './types';

type SwapValue = FactColumn | FactGroup;

/**
 * Выбор в том виде, в котором он приходит из сохранённых конфигураций
 * (json_metadata дашборда, localStorage селекторов): раньше выбранный факт
 * хранился в одиночном `selectedSwapId`, сейчас — всегда в `selectedSwapIds`.
 * Внутри стейта используется только массив, поэтому legacy-форма живёт лишь
 * до `normalizeSwapSelection` на входе.
 */
export type PersistedSwapData = Omit<SwapData, 'selectedSwapIds'> & {
  selectedSwapId?: string;
  selectedSwapIds?: string | string[];
};

export type PersistedChartSwap = Omit<ChartSwap, 'swaps'> & {
  swaps: PersistedSwapData[];
};

const getSelectedSwapIds = (swap: PersistedSwapData): string[] => {
  const { selectedSwapIds, selectedSwapId } = swap;
  const ids = Array.isArray(selectedSwapIds)
    ? selectedSwapIds
    : [selectedSwapIds ?? selectedSwapId];

  return ids.filter(Boolean) as string[];
};

/** Приводит выбор к массиву и выкидывает legacy-поле `selectedSwapId`. */
export const normalizeSwapSelection = (swap: PersistedSwapData): SwapData => ({
  ...omit(swap, 'selectedSwapId'),
  selectedSwapIds: getSelectedSwapIds(swap),
});

/**
 * Значения, доступные для выбора в селекторе фактов.
 *
 * Для кастомизируемого плейсхолдера (`canCustomize`) список из конструктора
 * (`swapValues`) в селекторе не показывается: по умолчанию доступен только факт
 * по умолчанию, а остальные факты пользователь добавляет сам через модалку
 * кастомизации (`customizedSwapIds`).
 */
export const getSwapOptionValues = (swap: SwapData): SwapValue[] => {
  const availableValues = (
    [swap.defaultValue, ...swap.swapValues] as SwapValue[]
  ).filter(value => !value.disable);

  if (!swap.canCustomize) {
    return availableValues;
  }

  const customizedIds = swap.customizedSwapIds?.length
    ? swap.customizedSwapIds
    : [swap.defaultValue.id];

  // Порядок опций задаётся порядком выбора в модалке кастомизации
  return customizedIds
    .map(id => availableValues.find(value => value.id === id))
    .filter(Boolean) as SwapValue[];
};

/**
 * Плейсхолдер показан в селекторе фактов, только если у него есть хоть одно
 * доступное на ордере значение.
 */
export const isSwapSelectable = (swap: SwapData): boolean =>
  !(swap.defaultValue.disable && swap.swapValues.every(value => value.disable));

/**
 * Есть ли в панели плейсхолдер, у которого пользователь снял все значения:
 * применять такой набор нельзя — подставлять в график нечего.
 */
export const hasEmptySwapSelection = (chartSwaps: ChartSwap[]): boolean =>
  chartSwaps.some(chartSwap =>
    chartSwap.swaps.some(
      swap => isSwapSelectable(swap) && !swap.selectedSwapIds?.length,
    ),
  );

/**
 * Кастомизация доступна только графику с единственным плейсхолдером: при
 * нескольких плейсхолдерах в один и тот же `formData` подставлялись бы
 * наборы фактов сразу от нескольких селекторов, и результат замены
 * становится неоднозначным.
 */
export const isChartSwapCustomizable = (swaps: unknown[]): boolean =>
  swaps.length === 1;

/**
 * Приводит выбор в селекторе к доступным опциям: после смены кастомизации
 * ранее выбранные факты могут пропасть из списка. Заодно нормализует выбор,
 * поэтому годится как единая точка входа данных в стейт.
 */
export const clampSwapSelection = (swap: PersistedSwapData): SwapData => {
  const normalized = normalizeSwapSelection(swap);

  if (!normalized.canCustomize) {
    return normalized;
  }

  const optionIds = getSwapOptionValues(normalized).map(value => value.id);
  if (!optionIds.length) {
    return normalized;
  }

  const maxSelection = normalized.dashboardCount ?? 1;
  const nextIds = (normalized.selectedSwapIds ?? [])
    .filter(id => optionIds.includes(id))
    .slice(0, maxSelection);

  return {
    ...normalized,
    selectedSwapIds: nextIds.length ? nextIds : [optionIds[0]],
  };
};

/**
 * Нормализация свапов графика: снимает кастомизацию там, где она недопустима,
 * и приводит выбор каждого плейсхолдера к доступным опциям.
 */
export const clampChartSwapSelection = (
  chartSwap: PersistedChartSwap,
): ChartSwap => {
  const canCustomize = isChartSwapCustomizable(chartSwap.swaps);

  return {
    ...chartSwap,
    swaps: chartSwap.swaps.map(swap =>
      clampSwapSelection(
        canCustomize ? swap : { ...swap, canCustomize: false },
      ),
    ),
  };
};
