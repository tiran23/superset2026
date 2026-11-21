import React, { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { styled, t } from '@superset-ui/core';
import { URL_PARAMS } from 'src/constants';
import { RootState } from 'src/dashboard/types';
import { findPermission } from 'src/utils/findPermission';
import { Tooltip } from 'src/components/Tooltip';
import SetPreview from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectorsSetBody/ui/SetPreview';
import { getSetValue } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/api/selectorsSetApi';
import { setsApi } from '../api';
import { filterFieldsWith, quickFiltersWith, sortKeysWith } from '../constants';
import { MetaField } from '../components/MetaField';
import { SavesTab } from '../components/SavesTab';
import { SavesTabConfig, SetSaveItem } from '../types';

const FILTER_FIELDS = filterFieldsWith(
  { key: 'dashboard', label: 'Dashboard', type: 'text' },
  { key: 'slug', label: 'Dashboard code', type: 'text' },
);

const QUICK_FILTERS = quickFiltersWith();

const SORT_KEYS = sortKeysWith('dashboard', 'slug');

// Набор хранит все селекторы дашборда — показываем все, что в нём есть
const SET_PREVIEW_SELECTORS = [
  'market',
  'marketAll',
  'product',
  'productAll',
  'period',
  'comparisonPeriod',
];

const Thumbnail = styled.div`
  width: ${({ theme }) => theme.gridUnit * 22}px;
  height: ${({ theme }) => theme.gridUnit * 12.5}px;
  border-radius: ${({ theme }) => theme.gridUnit / 2}px;
  background: ${({ theme }) => theme.colors.grayscale.light2};
  overflow: hidden;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
`;

const DashboardThumbnail = ({
  imageUrl,
  description,
}: {
  imageUrl: string | null;
  description: string | null;
}) => {
  const [hasFailed, setHasFailed] = useState(false);
  return (
    <Tooltip title={description} placement="right">
      <Thumbnail>
        {imageUrl && !hasFailed && (
          <img src={imageUrl} alt="" onError={() => setHasFailed(true)} />
        )}
      </Thumbnail>
    </Tooltip>
  );
};

export const SetsTab = ({ isExternalUser }: { isExternalUser: boolean }) => {
  const user = useSelector((state: RootState) => state.user);

  const canEdit = findPermission(
    'can_edit_selectors_set',
    'UserSelectorList',
    user?.roles,
  );

  const config = useMemo<SavesTabConfig<SetSaveItem>>(
    () => ({
      api: setsApi,
      canEdit,
      filterFields: FILTER_FIELDS,
      sortKeys: SORT_KEYS,
      quickFilters: QUICK_FILTERS,
      isLarge: true,
      renderThumbnail: item => (
        <DashboardThumbnail
          imageUrl={item.dashboard.imageUrl}
          description={item.dashboard.description}
        />
      ),
      // «Код: название»;
      renderDetails: item => (
        <MetaField
          label={item.dashboard.slug || t('Dashboard')}
          value={item.dashboard.name}
          variant="bold"
          isAvailable={item.dashboard.isAvailable}
          unavailableHint={t('You have no access to this dashboard')}
        />
      ),
      renderPreview: item => (
        <SetPreview
          onLoad={async () => (await getSetValue(item.id)).selectorsValue}
          activeSelectors={SET_PREVIEW_SELECTORS}
        />
      ),
      // Набор, ордер и компанию применит сам дашборд (useApplySetFromUrl)
      getOpenUrl: item =>
        `/superset/dashboard/${item.dashboard.slug || item.dashboard.id}/?${
          URL_PARAMS.applySet.name
        }=${item.id}`,
    }),
    [canEdit],
  );

  return <SavesTab config={config} isExternalUser={isExternalUser} />;
};
