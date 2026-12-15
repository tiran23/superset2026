// Разделитель тот же, что бэкенд использует внутри prod_name: имена сегментов
// уже разрезаны по нему, поэтому в самом сегменте он встретиться не может.
const BASIC_KEY_SEP = '|-|';

/**
 * Идентичность базового продукта — иерархия плюс пара (уровень, имя) на каждом
 * выбранном уровне: ровно то, из чего строится условие запроса (PROD_NAME +
 * PROD_LEVEL + PROD_HIER_LEVEL, см. ChartHolder). Имени комбинации для этого
 * мало: одно и то же название на разных уровнях — разные продукты.
 *
 * Живёт отдельным модулем без импортов: ключ нужен и в FilterBar/utils, и в
 * конструкторе, которые уже импортируют друг друга.
 */
export const buildBasicProductKey = (
  hierarchyId: number | string,
  containedProducts: { name: string; level: number }[] = [],
) =>
  [
    'basic',
    hierarchyId,
    ...containedProducts.map(p => `${p.level}:${p.name}`),
  ].join(BASIC_KEY_SEP);

type ProductIdentity = {
  productMode?: string;
  title?: string;
  value?: string;
  id?: number;
  customData?: { id?: number };
};

/** ID КП в ответе API, сохранённом состоянии или выборе из конструктора. */
export const getCustomProductId = (
  option: ProductIdentity,
): number | undefined => {
  const id =
    option?.customData?.id ??
    option?.id ??
    Number(option?.value?.match(/^custom-(\d+)$/)?.[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

/**
 * Значение, под которым продукт приходит в данных запроса (колонка prod_tag) и
 * в результатах фильтров по фактам. У базовых продуктов это метка-комбинация
 * имён, которую собирает бэкенд, а не ключ селекции: сопоставлять данные по
 * ключу нельзя.
 */
export const getProductDataTag = (
  option: ProductIdentity,
): string | undefined => {
  if (option?.productMode === 'basic') {
    return option?.title;
  }
  if (option?.productMode === 'custom') {
    // бэк подменяет prod_tag кастомного продукта на его id, без префикса custom-
    const id = getCustomProductId(option);
    return id != null ? String(id) : undefined;
  }
  return option?.value;
};
