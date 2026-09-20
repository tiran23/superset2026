/**
 * Пометка «звёздочкой» подписей фактов из поля estimatedFacts (NIQ).
 *
 * estimatedFacts приходит в каждом элементе result от factsDataApplier и содержит
 * ext_code фактов. Отображается же всегда sdesc_ru, поэтому код факта нужно
 * разрешить в подпись ровно тем же выражением, которым её пишет в данные
 * calculateFacts (`foundFact?.sdesc_ru || fact.fact_name`) - тогда подпись
 * гарантированно совпадает с ключом колонки в данных.
 */

export const FACT_STAR = '*';

type ExternalCodeLike = {
  ext_code?: string;
  sdesc_ru?: string;
};

/**
 * Собирает набор подписей фактов, которым нужна звёздочка.
 * В набор кладём и разрешённую подпись, и сам код: calculateFacts строит
 * externalCodesMap по обоим ключам, так что estimatedFacts может содержать любой из них.
 */
export function getStarredFactLabels(
  estimatedFacts?: string[],
  externalCodes: ExternalCodeLike[] = [],
): Set<string> {
  const starred = new Set<string>();
  if (!Array.isArray(estimatedFacts) || !estimatedFacts.length) {
    return starred;
  }

  const byExtCode = new Map<string, ExternalCodeLike>();
  externalCodes.forEach(code => {
    if (code?.ext_code) {
      byExtCode.set(code.ext_code, code);
    }
  });

  estimatedFacts.forEach(code => {
    if (!code) return;
    starred.add(code);
    const sdesc = byExtCode.get(code)?.sdesc_ru;
    if (sdesc) {
      starred.add(sdesc);
    }
  });

  return starred;
}

/**
 * Возвращает декоратор подписи серии/колонки:
 *   'Объём'          -> 'Объём*'
 *   'Объём, Эконом'  -> 'Объём*, Эконом'
 * Составные подписи собирает pivotByMulti как `${metric}, ${colLabel}`,
 * поэтому звёздочка ставится сразу после названия факта, а не в конец строки.
 * При пустом наборе возвращает identity - чарты без estimatedFacts ничего не платят.
 */
export function makeFactStarDecorator(
  starred: Set<string>,
): (label: any) => any {
  if (!starred.size) {
    return (label: any) => label;
  }

  return (label: any) => {
    if (typeof label !== 'string' || !label) {
      return label;
    }
    if (starred.has(label)) {
      return `${label}${FACT_STAR}`;
    }
    // eslint-disable-next-line no-restricted-syntax
    for (const factLabel of starred) {
      const prefix = `${factLabel}, `;
      if (label.startsWith(prefix)) {
        return `${factLabel}${FACT_STAR}${label.slice(factLabel.length)}`;
      }
    }
    return label;
  };
}

/**
 * Оборачивает уже существующий форматтер подписи (обычно
 * getXAxisCategoryFormatter) - звёздочка добавляется после форматирования.
 * Для подписей фактов formatFulldesc - no-op (в них нет разделителя '|-|'),
 * поэтому сопоставление по отформатированному значению эквивалентно исходному.
 */
export function withFactStar<T extends (...args: any[]) => any>(
  formatter: T,
  starred: Set<string>,
): (...args: Parameters<T>) => ReturnType<T> {
  if (!starred.size) {
    return formatter as (...args: Parameters<T>) => ReturnType<T>;
  }
  const decorate = makeFactStarDecorator(starred);
  return (...args: Parameters<T>) => decorate(formatter(...args));
}
