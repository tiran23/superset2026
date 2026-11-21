export const SORT_BY_FACT_PLACEHOLDER_PREFIX = 'sort-placeholder:';

export type SortByFactPosition = 'first' | 'last';

/** Ссылка на плейсхолдер меры, сохранённая в `sort_by_fact` вместо имени колонки. */
export interface SortByFactPlaceholderRef {
  formDataName: string;
  columnName: string;
  position?: SortByFactPosition;
}

export type ParsedSortByFact =
  | { kind: 'column'; column: string }
  | { kind: 'placeholder'; placeholder: SortByFactPlaceholderRef };

export function encodeSortByFactPlaceholder(
  ref: SortByFactPlaceholderRef,
): string {
  return (
    SORT_BY_FACT_PLACEHOLDER_PREFIX +
    JSON.stringify({
      formDataName: ref.formDataName || '',
      columnName: ref.columnName,
      ...(ref.position ? { position: ref.position } : {}),
    })
  );
}

export function parseSortByFactValue(
  value: unknown,
): ParsedSortByFact | undefined {
  if (typeof value !== 'string' || !value) {
    return undefined;
  }

  if (!value.startsWith(SORT_BY_FACT_PLACEHOLDER_PREFIX)) {
    return { kind: 'column', column: value };
  }

  try {
    const parsed = JSON.parse(
      value.slice(SORT_BY_FACT_PLACEHOLDER_PREFIX.length),
    );
    if (
      !parsed ||
      typeof parsed.columnName !== 'string' ||
      !parsed.columnName
    ) {
      return undefined;
    }

    const position =
      parsed.position === 'first' || parsed.position === 'last'
        ? parsed.position
        : undefined;

    return {
      kind: 'placeholder',
      placeholder: {
        formDataName:
          typeof parsed.formDataName === 'string' ? parsed.formDataName : '',
        columnName: parsed.columnName,
        position,
      },
    };
  } catch {
    return undefined;
  }
}

/**
 * Имя колонки без учёта замены плейсхолдера.
 * Для плейсхолдера это факт по умолчанию — тот, что назначен плейсхолдером в мерах.
 */
export function unwrapSortByFactColumn(value: unknown): string | undefined {
  const parsed = parseSortByFactValue(value);
  if (!parsed) {
    return undefined;
  }
  if (parsed.kind === 'column') {
    return parsed.column;
  }
  return parsed.placeholder.columnName;
}
