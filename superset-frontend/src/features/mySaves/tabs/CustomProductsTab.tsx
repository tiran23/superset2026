import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { t } from '@superset-ui/core';
import { RootState } from 'src/dashboard/types';
import { findPermission } from 'src/utils/findPermission';
import { ProductBaseType } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/types';
import { getCustomProduct } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/api/customProductsApi';
import { fromResponse } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils/customProductMapping';
import SetPreview from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectorsSetBody/ui/SetPreview';
import { customProductsApi } from '../api';
import { filterFieldsWith, quickFiltersWith, sortKeysWith } from '../constants';
import { MetaField } from '../components/MetaField';
import { SavesTab } from '../components/SavesTab';
import { CustomProductSaveItem, SavesTabConfig } from '../types';

const PRODUCT_TYPE_LABELS: Record<ProductBaseType, string> = {
  basic: 'Basic Mode',
  advanced: 'Advanced Mode',
};

const FILTER_FIELDS = filterFieldsWith({
  key: 'product_base_type',
  label: 'Type',
  type: 'enum',
  options: Object.entries(PRODUCT_TYPE_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
});

const QUICK_FILTERS = quickFiltersWith();

const SORT_KEYS = sortKeysWith();

// Для отображения превью
const PREVIEW_SELECTORS = ['product'];

// Состав продукта показываем как выбранные значения селектора продукта
const loadProductPreview = async (id: number) => {
  const product = await getCustomProduct(id, true);
  const items = product ? fromResponse(product).customData?.items ?? [] : [];
  // values пустой намеренно: SetPreview считает values всеми опциями селектора
  // и по ним строит счётчик «(из M)». Для состава продукта это не имеет смысла,
  // а пустой values оставляет прежний «... (+N)» и берёт позиции из selectedValue
  return { product: { values: [], selectedValue: items } };
};

export const CustomProductsTab = ({
  isExternalUser,
}: {
  isExternalUser: boolean;
}) => {
  const roles = useSelector((state: RootState) => state.user?.roles);
  const canEdit = findPermission(
    'can_edit_custom_products',
    'CustomProductsList',
    roles,
  );

  const config = useMemo<SavesTabConfig<CustomProductSaveItem>>(
    () => ({
      api: customProductsApi,
      canEdit,
      filterFields: FILTER_FIELDS,
      sortKeys: SORT_KEYS,
      quickFilters: QUICK_FILTERS,
      renderDetails: item => (
        <MetaField
          label={t('Type')}
          value={t(PRODUCT_TYPE_LABELS[item.productBaseType])}
        />
      ),
      renderPreview: item => (
        <SetPreview
          onLoad={() => loadProductPreview(item.id)}
          activeSelectors={PREVIEW_SELECTORS}
          isSelectionMode
          errorMessage={t('Failed to load custom product')}
        />
      ),
    }),
    [canEdit],
  );

  return <SavesTab config={config} isExternalUser={isExternalUser} />;
};
