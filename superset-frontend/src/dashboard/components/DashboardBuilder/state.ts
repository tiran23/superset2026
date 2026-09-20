/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { URL_PARAMS } from 'src/constants';
import { RootState } from 'src/dashboard/types';
import { getUrlParam } from 'src/utils/urlUtils';
import {
  useFilters,
  useNativeFiltersDataMask,
} from '../nativeFilters/FilterBar/state';

// eslint-disable-next-line import/prefer-default-export
export const useNativeFilters = () => {
  const [isInitialized, setIsInitialized] = useState(false);
  const canEdit = useSelector<RootState, boolean>(
    ({ dashboardInfo }) => dashboardInfo.dash_edit_perm,
  );
  const defaultDashboardTab = useSelector<RootState>(
    ({ selectors }) => selectors.defaultDashboardTab,
  );
  const hasActiveSelectors = useSelector((state: RootState) =>
    Object.values(state.selectors.selectors).some(
      selector => selector.isActive,
    ),
  );
  // Users without CRUD Dashboard permission cannot open the standard
  // filters panel when the dashboard has at least one selector.
  const hideStandardFiltersBar = !canEdit && hasActiveSelectors;

  const filters = useFilters();
  const filterValues = Object.values(filters);
  const expandFilters = getUrlParam(URL_PARAMS.expandFilters);

  const [dashboardSelectorsOpen, setDashboardSelectorsOpen] = useState(
    defaultDashboardTab === 'selectors' || hideStandardFiltersBar,
  );
  const [dashboardCustomizerOpen, setDashboardCustomizerOpen] = useState(false);
  const [dashboardSelectorsSetOpen, setDashboardSelectorsSetOpen] =
    useState(false);
  const [dashboardFiltersOpen, setDashboardFiltersOpen] = useState(
    !hideStandardFiltersBar &&
      (defaultDashboardTab === 'filters' ||
        ((expandFilters && !dashboardSelectorsOpen) ?? !!filterValues.length)),
  );
  const [factFiltersOpen, setFactFiltersOpen] = useState(false);

  useEffect(() => {
    if (hideStandardFiltersBar) {
      setDashboardFiltersOpen(false);
      if (defaultDashboardTab === 'filters') {
        setDashboardSelectorsOpen(true);
      }
      return;
    }
    if (defaultDashboardTab === 'filters') {
      setDashboardSelectorsOpen(false);
      setDashboardCustomizerOpen(false);
      setDashboardSelectorsSetOpen(false);
      setFactFiltersOpen(false);
      setDashboardFiltersOpen(true);
    }
    if (defaultDashboardTab === 'selectors') {
      setDashboardSelectorsOpen(true);
      setDashboardCustomizerOpen(false);
      setDashboardSelectorsSetOpen(false);
      setDashboardFiltersOpen(false);
      setFactFiltersOpen(false);
    }
  }, [defaultDashboardTab, hideStandardFiltersBar]);

  const nativeFiltersEnabled =
    canEdit || (!canEdit && filterValues.length !== 0);

  const requiredFirstFilter = filterValues.filter(
    filter => filter.requiredFirst,
  );
  const dataMask = useNativeFiltersDataMask();

  const missingInitialFilters = requiredFirstFilter
    .filter(({ id }) => dataMask[id]?.filterState?.value === undefined)
    .map(({ name }) => name);
  const showDashboard =
    isInitialized ||
    !nativeFiltersEnabled ||
    missingInitialFilters.length === 0;

  const toggleDashboardFiltersOpen = useCallback(
    (visible?: boolean) => {
      if (hideStandardFiltersBar) {
        setDashboardFiltersOpen(false);
        return;
      }
      setDashboardFiltersOpen(visible ?? !dashboardFiltersOpen);
    },
    [dashboardFiltersOpen, hideStandardFiltersBar],
  );

  const toggleDashboardSelectorsOpen = useCallback(
    (visible?: boolean) => {
      setDashboardSelectorsOpen(visible ?? !dashboardSelectorsOpen);
    },
    [dashboardSelectorsOpen],
  );
  const toggleDashboardCustomizerOpen = useCallback(
    (visible?: boolean) => {
      setDashboardCustomizerOpen(visible ?? !dashboardCustomizerOpen);
    },
    [dashboardCustomizerOpen],
  );
  const toggleDashboardSelectorsSetOpen = useCallback(
    (visible?: boolean) => {
      setDashboardSelectorsSetOpen(visible ?? !dashboardSelectorsSetOpen);
    },
    [dashboardSelectorsSetOpen],
  );

  const toggleFactFiltersOpen = useCallback(
    (visible?: boolean) => {
      setFactFiltersOpen(visible ?? !factFiltersOpen);
    },
    [factFiltersOpen],
  );

  useEffect(() => {
    // если проставлена опция открытия вкладки с фильтрами по умолчанию
    if (defaultDashboardTab === 'filters' || hideStandardFiltersBar) {
      return;
    }

    if (
      expandFilters === false ||
      dashboardSelectorsOpen === true ||
      (filterValues.length === 0 && nativeFiltersEnabled)
    ) {
      toggleDashboardFiltersOpen(false);
      // toggleDashboardSelectorsOpen(false);
    } else {
      toggleDashboardFiltersOpen(true);
    }
  }, [filterValues.length, hideStandardFiltersBar]);

  useEffect(() => {
    if (showDashboard) {
      setIsInitialized(true);
    }
  }, [showDashboard]);

  return {
    showDashboard,
    missingInitialFilters,
    dashboardFiltersOpen,
    dashboardSelectorsOpen,
    dashboardCustomizerOpen,
    dashboardSelectorsSetOpen,
    factFiltersOpen,
    toggleDashboardFiltersOpen,
    toggleFactFiltersOpen,
    toggleDashboardSelectorsOpen,
    toggleDashboardCustomizerOpen,
    toggleDashboardSelectorsSetOpen,
    nativeFiltersEnabled,
  };
};
