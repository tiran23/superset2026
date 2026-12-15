import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { styled, t } from '@superset-ui/core';
import { RootState } from 'src/dashboard/types';
import { findPermission } from 'src/utils/findPermission';
import SetPreview from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectorsSetBody/ui/SetPreview';
import { getSelectionSetValue } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/api/selectorsSetApi';
import {
  selectionTypeMap,
  selectorName,
  setSelectionMode,
} from 'src/dashboard/components/nativeFilters/constants';
import { SelectionApiType } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/types';
import { selectionsApi } from '../api';
import {
  filterFieldsWith,
  PRODUCT_TYPE_LABELS,
  quickFiltersWith,
  sortKeysWith,
} from '../constants';
import { MetaField } from '../components/MetaField';
import { SavesTab } from '../components/SavesTab';
import { TypeTag } from '../components/TypeTag';
import { SavesTabConfig, SelectionSaveItem, TagColor } from '../types';

type SelectionMode = keyof typeof selectionTypeMap;

const Details = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

// Тип, которого фронт ещё не знает (бэк добавил новый), даёт undefined
const SELECTION_MODE_BY_TYPE = Object.fromEntries(
  Object.entries(selectionTypeMap).map(([mode, type]) => [type, mode]),
) as Partial<Record<SelectionApiType, SelectionMode>>;

const QUICK_FILTER_ORDER: SelectionMode[] = [
  'product',
  'productAll',
  'market',
  'marketAll',
  'period',
];

// Один цвет у типа в чипе фильтра и в метке строки
/* eslint-disable theme-colors/no-literal-colors */
const SELECTION_MODE_COLORS: Record<SelectionMode, TagColor> = {
  product: '#E3F4EA',
  productAll: '#AEE0C5',
  market: '#E5F3FD',
  marketAll: '#B4DDFD',
  period: '#EDE0FD',
};
/* eslint-enable theme-colors/no-literal-colors */

const FILTER_FIELDS = filterFieldsWith({
  key: 'value_type',
  label: 'Selector type',
  type: 'enum',
  options: QUICK_FILTER_ORDER.map(mode => ({
    value: selectionTypeMap[mode],
    label: selectorName[mode],
  })),
});

const SORT_KEYS = sortKeysWith('value_type');

const QUICK_FILTERS = quickFiltersWith({
  field: 'value_type',
  chips: QUICK_FILTER_ORDER.map(mode => ({
    key: selectionTypeMap[mode],
    label: selectorName[mode],
    operator: '=',
    color: SELECTION_MODE_COLORS[mode],
  })),
});

// Как на дашборде: выборка периода хранит и период сравнения
const getPreviewSelectors = (mode: SelectionMode) =>
  mode === setSelectionMode.period ? [mode, 'comparisonPeriod'] : [mode];

export const SelectionsTab = ({
  isExternalUser,
}: {
  isExternalUser: boolean;
}) => {
  const roles = useSelector((state: RootState) => state.user?.roles);
  const canEdit = findPermission(
    'can_edit_custom_selectors',
    'UserCustomSelectorList',
    roles,
  );

  const config = useMemo<SavesTabConfig<SelectionSaveItem>>(
    () => ({
      api: selectionsApi,
      canEdit,
      filterFields: FILTER_FIELDS,
      sortKeys: SORT_KEYS,
      quickFilters: QUICK_FILTERS,
      renderDetails: item => {
        const mode = SELECTION_MODE_BY_TYPE[item.valueType];
        const constructorLabel =
          (mode === 'product' || mode === 'productAll') && item.productBaseType
            ? PRODUCT_TYPE_LABELS[item.productBaseType]
            : undefined;
        // Незнакомый тип показываем как есть, серой меткой
        return (
          <Details>
            {mode ? (
              <TypeTag tagColor={SELECTION_MODE_COLORS[mode]}>
                {t(selectorName[mode])}
              </TypeTag>
            ) : (
              <TypeTag>{item.valueType}</TypeTag>
            )}
            {constructorLabel && (
              <MetaField
                label={t('Constructor type')}
                value={t(constructorLabel)}
              />
            )}
          </Details>
        );
      },
      renderPreview: item => {
        const mode = SELECTION_MODE_BY_TYPE[item.valueType];
        return (
          <SetPreview
            onLoad={async () =>
              (await getSelectionSetValue(item.id)).selectorsValue
            }
            activeSelectors={mode ? getPreviewSelectors(mode) : []}
            isSelectionMode
          />
        );
      },
    }),
    [canEdit],
  );

  return <SavesTab config={config} isExternalUser={isExternalUser} />;
};
