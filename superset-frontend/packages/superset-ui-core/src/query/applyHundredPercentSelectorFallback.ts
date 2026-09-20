export const NO_SELECTOR_VALUE = 'No selector';

export function isEmptySelectorList(
  values: string[] | string | null | undefined,
): boolean {
  if (values == null) {
    return true;
  }
  if (typeof values === 'string') {
    return values === NO_SELECTOR_VALUE || values === '';
  }
  if (!Array.isArray(values) || values.length === 0) {
    return true;
  }
  return values.every(
    value => value === NO_SELECTOR_VALUE || value === '' || value == null,
  );
}

export function isEmptyBasicProducts(basicProducts: unknown): boolean {
  if (basicProducts == null) {
    return true;
  }
  if (!Array.isArray(basicProducts) || basicProducts.length === 0) {
    return true;
  }
  if (
    basicProducts.length === 1 &&
    basicProducts[0] === NO_SELECTOR_VALUE
  ) {
    return true;
  }
  return false;
}

export function isEmptyCustomProductIds(
  ids: Array<number | string> | null | undefined,
): boolean {
  if (ids == null) {
    return true;
  }
  if (!Array.isArray(ids) || ids.length === 0) {
    return true;
  }
  if (ids.length === 1 && ids[0] === NO_SELECTOR_VALUE) {
    return true;
  }
  return false;
}

export function areRegularProductsEmpty(
  selectedProducts: string[] | null | undefined,
  customSelectedProducts?: Array<number | string> | null,
  basicSelectedProducts?: unknown,
): boolean {
  const hasBasic = !isEmptyBasicProducts(basicSelectedProducts);
  const hasTags = !isEmptySelectorList(selectedProducts);
  const hasCustom = !isEmptyCustomProductIds(customSelectedProducts);
  return !hasBasic && !hasTags && !hasCustom;
}

export interface SelectorFallbackFields {
  selectedMarket?: string[];
  selectedProducts?: string[];
  selected100Markets?: string[];
  selected100Products?: string[];
  basicSelectedProducts?: unknown;
  basicSelected100Products?: unknown;
  customSelectedProducts?: Array<number | string>;
  customSelected100Products?: Array<number | string>;
}

/**
 * If regular market/product selectors are empty, copy values from 100% selectors.
 */
export function applyHundredPercentSelectorFallback<
  T extends SelectorFallbackFields,
>(fields: T): T {
  const result = { ...fields };

  if (
    isEmptySelectorList(result.selectedMarket) &&
    !isEmptySelectorList(result.selected100Markets)
  ) {
    result.selectedMarket = [...(result.selected100Markets as string[])];
  }

  if (
    areRegularProductsEmpty(
      result.selectedProducts,
      result.customSelectedProducts,
      result.basicSelectedProducts,
    )
  ) {
    if (!isEmptySelectorList(result.selected100Products)) {
      result.selectedProducts = [...(result.selected100Products as string[])];
    }
    if (!isEmptyCustomProductIds(result.customSelected100Products)) {
      result.customSelectedProducts = [
        ...(result.customSelected100Products as Array<number | string>),
      ];
    }
    if (!isEmptyBasicProducts(result.basicSelected100Products)) {
      result.basicSelectedProducts = result.basicSelected100Products;
    }
  }

  return result;
}
