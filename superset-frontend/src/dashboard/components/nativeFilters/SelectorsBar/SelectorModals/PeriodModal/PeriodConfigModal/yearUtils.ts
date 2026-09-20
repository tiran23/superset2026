/** Минимальный и максимальный доступный год; fallback — если множество пустое. */
export const getYearBounds = (
  availableYears: Set<number>,
  fallback: number,
): { minYear: number; maxYear: number } => {
  const years = Array.from(availableYears);
  return {
    minYear: years.length ? Math.min(...years) : fallback,
    maxYear: years.length ? Math.max(...years) : fallback,
  };
};

/**
 * Ближайший доступный год строго в заданном направлении (1 — вперёд, -1 — назад).
 * Возвращает null, если в этом направлении доступных годов нет.
 */
export const getNearestAvailableYear = (
  availableYears: Set<number>,
  fromYear: number,
  direction: 1 | -1,
): number | null => {
  const candidates = Array.from(availableYears).filter(year =>
    direction > 0 ? year > fromYear : year < fromYear,
  );
  if (!candidates.length) {
    return null;
  }
  return direction > 0 ? Math.min(...candidates) : Math.max(...candidates);
};
