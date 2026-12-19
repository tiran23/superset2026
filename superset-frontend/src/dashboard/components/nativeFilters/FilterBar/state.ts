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
/* eslint-disable no-param-reassign */
import { useSelector } from 'react-redux';
import {
  DataMaskState,
  DataMaskStateWithId,
  DataMaskWithId,
  Filter,
  Filters,
} from '@superset-ui/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChartsState, RootState } from 'src/dashboard/types';
import { NATIVE_FILTER_PREFIX } from '../FiltersConfigModal/utils';

export const useFilters = () => {
  const preselectedNativeFilters = useSelector<any, Filters>(
    state => state.dashboardState?.preselectNativeFilters,
  );
  const nativeFilters = useSelector<RootState, Filters>(
    state => state.nativeFilters.filters,
  );
  return useMemo(
    () =>
      Object.entries(nativeFilters).reduce(
        (acc, [filterId, filter]: [string, Filter]) => ({
          ...acc,
          [filterId]: {
            ...filter,
            requiredFirst:
              filter.requiredFirst ||
              (filter.filterType === 'filter_select' &&
                !!filter.controlValues?.defaultToFirstItem),
            preselect: preselectedNativeFilters?.[filterId],
          },
        }),
        {} as Filters,
      ),
    [nativeFilters, preselectedNativeFilters],
  );
};

export const useNativeFiltersDataMask = () => {
  const dataMask = useSelector<RootState, DataMaskStateWithId>(
    state => state.dataMask,
  );

  return useMemo(
    () =>
      Object.values(dataMask)
        .filter((item: DataMaskWithId) =>
          String(item.id).startsWith(NATIVE_FILTER_PREFIX),
        )
        .reduce(
          (prev, next: DataMaskWithId) => ({ ...prev, [next.id]: next }),
          {},
        ) as DataMaskStateWithId,
    [dataMask],
  );
};

export const useFilterUpdates = (
  dataMaskSelected: DataMaskState,
  setDataMaskSelected: (arg0: (arg0: DataMaskState) => void) => void,
) => {
  const filters = useFilters();
  const dataMaskApplied = useNativeFiltersDataMask();
  useEffect(() => {
    // Remove deleted filters from local state
    Object.keys(dataMaskSelected).forEach(selectedId => {
      if (!filters[selectedId]) {
        setDataMaskSelected(draft => {
          delete draft[selectedId];
        });
      }
    });
  }, [dataMaskApplied, dataMaskSelected, filters, setDataMaskSelected]);
};

// Если за это время после применения не стартовал ни один запрос чарта,
// индикатор выключается
const APPLY_LOADING_START_TIMEOUT = 10000;

// Индикатор загрузки горит с вызова startApplyLoading()
// до завершения всех запросов чартов, стартовавших после него
export const useApplyLoading = () => {
  const charts = useSelector<RootState, ChartsState>(state => state.charts);
  const [isApplyLoading, setIsApplyLoading] = useState(false);
  const applyStartedAtRef = useRef(0);

  const startApplyLoading = useCallback(() => {
    applyStartedAtRef.current = Date.now();
    setIsApplyLoading(true);
  }, []);
  const stopApplyLoading = useCallback(() => setIsApplyLoading(false), []);

  useEffect(() => {
    if (!isApplyLoading) {
      return undefined;
    }

    // Учитываем только запросы, запущенные этим применением (chartUpdateStartTime
    // ставится на CHART_UPDATE_STARTED): чарты в скрытых и ни разу не открытых
    // вкладках не перезапрашиваются и не должны влиять на индикатор
    const startedCharts = Object.values(charts).filter(
      ({ chartUpdateStartTime }) =>
        chartUpdateStartTime >= applyStartedAtRef.current,
    );

    if (startedCharts.length > 0) {
      if (startedCharts.every(({ chartStatus }) => chartStatus !== 'loading')) {
        setIsApplyLoading(false);
      }
      return undefined;
    }
    if (Object.keys(charts).length === 0) {
      setIsApplyLoading(false);
      return undefined;
    }
    // Пока ничего не стартовало — не держим индикатор вечно, если ни один
    // чарт так и не будет запрошен
    const timeout = setTimeout(
      () => setIsApplyLoading(false),
      APPLY_LOADING_START_TIMEOUT,
    );
    return () => clearTimeout(timeout);
  }, [charts, isApplyLoading]);

  return { isApplyLoading, startApplyLoading, stopApplyLoading };
};

// Load filters after charts loaded
export const useInitialization = () => {
  const [isInitialized, setIsInitialized] = useState<boolean>(false);
  const filters = useFilters();
  const charts = useSelector<RootState, ChartsState>(state => state.charts);

  // We need to know how much charts now shown on dashboard to know how many of all charts should be loaded
  let numberOfLoadingCharts = 0;
  if (!isInitialized) {
    numberOfLoadingCharts = document.querySelectorAll(
      '[data-ui-anchor="chart"]',
    ).length;
  }
  useEffect(() => {
    if (isInitialized) {
      return;
    }

    if (Object.values(filters).find(({ requiredFirst }) => requiredFirst)) {
      setIsInitialized(true);
      return;
    }

    // For some dashboards may be there are no charts on first page,
    // so we check up to 1 sec if there is at least on chart to load
    let filterTimeout: NodeJS.Timeout;
    if (numberOfLoadingCharts === 0) {
      filterTimeout = setTimeout(() => {
        setIsInitialized(true);
      }, 1000);
    }

    // @ts-ignore
    if (numberOfLoadingCharts > 0 && filterTimeout !== undefined) {
      clearTimeout(filterTimeout);
    }

    const numberOfLoadedCharts = Object.values(charts).filter(
      ({ chartStatus }) => chartStatus !== 'loading',
    ).length;
    if (
      numberOfLoadingCharts > 0 &&
      numberOfLoadedCharts >= numberOfLoadingCharts
    ) {
      setIsInitialized(true);
    }
  }, [charts, isInitialized, numberOfLoadingCharts]);

  return isInitialized;
};
