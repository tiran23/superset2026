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
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChartDataResponseResult,
  Behavior,
  DataMask,
  isFeatureEnabled,
  FeatureFlag,
  getChartMetadataRegistry,
  JsonObject,
  QueryFormData,
  styled,
  SuperChart,
  t,
} from '@superset-ui/core';
import { useDispatch, useSelector } from 'react-redux';
import { isEqual, isEqualWith } from 'lodash';
import { getChartDataRequest } from 'src/components/Chart/chartAction';
import Loading from 'src/components/Loading';
import BasicErrorAlert from 'src/components/ErrorMessage/BasicErrorAlert';
import ErrorMessageWithStackTrace from 'src/components/ErrorMessage/ErrorMessageWithStackTrace';
import { waitForAsyncData } from 'src/middleware/asyncEvent';
import {
  ClientErrorObject,
  getClientErrorObject,
} from 'src/utils/getClientErrorObject';
import { FilterBarOrientation, RootState } from 'src/dashboard/types';
import {
  onFiltersRefreshSuccess,
  setDirectPathToChild,
} from 'src/dashboard/actions/dashboardState';
import { RESPONSIVE_WIDTH } from 'src/filters/components/common';
import { FAST_DEBOUNCE } from 'src/constants';
import { dispatchHoverAction, dispatchFocusAction } from './utils';
import { FilterControlProps } from './types';
import { getFormData } from '../../utils';
import { useFilterDependencies } from './state';
import { useFilterOutlined } from '../useFilterOutlined';

const HEIGHT = 32;

// Overrides superset-ui height with min-height
const StyledDiv = styled.div`
  & > div {
    height: auto !important;
    min-height: ${HEIGHT}px;
  }
`;

const queriesDataPlaceholder = [{ data: [{}] }];
const behaviors = [Behavior.NativeFilter];

type FilterResponse = {
  results: ChartDataResponseResult[];
  cascade?: {
    dependencies: QueryFormData['extra_form_data'];
    column: string;
    value: unknown[] | null;
  };
};

const useShouldFilterRefresh = () => {
  const isDashboardRefreshing = useSelector<RootState, boolean>(
    state => state.dashboardState.isRefreshing,
  );
  const isFilterRefreshing = useSelector<RootState, boolean>(
    state => state.dashboardState.isFiltersRefreshing,
  );

  // trigger filter requests only after charts requests were triggered
  return !isDashboardRefreshing && isFilterRefreshing;
};

const FilterValue: React.FC<FilterControlProps> = ({
  dataMaskSelected,
  filter,
  onFilterSelectionChange,
  inView = true,
  showOverflow,
  parentRef,
  setFilterActive,
  orientation = FilterBarOrientation.Vertical,
  overflow = false,
  validateStatus,
}) => {
  const { id, targets, filterType, adhoc_filters, time_range } = filter;
  const metadata = getChartMetadataRegistry().get(filterType);
  const dependencies = useFilterDependencies(id, dataMaskSelected);
  const shouldRefresh = useShouldFilterRefresh();

  // Ожидаем инициализацию родительских фильтров,
  // у которых включен выбор первого значения.
  const waitingForParents = useSelector((state: RootState) =>
    (filter.cascadeParentIds ?? []).some(parentId => {
      const parent = state.nativeFilters.filters[parentId];

      if (
        !parent ||
        !('filterType' in parent) ||
        parent.filterType !== 'filter_select' ||
        !parent.controlValues?.defaultToFirstItem
      )
        return false;

      const mask = dataMaskSelected?.[parentId];
      const value = mask?.filterState?.value;

      return (
        value === undefined ||
        (Array.isArray(value) &&
          value.length > 0 &&
          !mask?.extraFormData?.filters?.length)
      );
    }),
  );

  // добавил rls restriction для фильтров, нужно будет доработать его в будущем (привязать к лоадеру)
  const {
    orders: { loaded: isOrderLoaded, selectedValue: selectedOrder },
    companies: { selectedValue: selectedCompany },
  } = useSelector((state: RootState) => state.orders);

  const [{ results, cascade }, setResponse] = useState<FilterResponse>({
    results: [],
  });
  const dashboardId = useSelector<RootState, number>(
    state => state.dashboardInfo.id,
  );
  const [error, setError] = useState<ClientErrorObject>();
  const [formData, setFormData] = useState<Partial<QueryFormData>>({
    inView: false,
  });
  const [ownState, setOwnState] = useState<JsonObject>({});
  const [inViewFirstTime, setInViewFirstTime] = useState(
    inView || !!filter.requiredFirst,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [target] = targets;
  const {
    datasetId,
    column = {},
  }: Partial<{ datasetId: number; column: { name?: string } }> = target;
  const { name: groupby } = column;
  const hasDataSource = !!datasetId;
  const [isLoading, setIsLoading] = useState<boolean>(hasDataSource);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const dispatch = useDispatch();

  const { outlinedFilterId, lastUpdated } = useFilterOutlined();

  const handleFilterLoadFinish = useCallback(() => {
    setIsRefreshing(false);
    setIsLoading(false);
    if (shouldRefresh) {
      dispatch(onFiltersRefreshSuccess());
    }
  }, [dispatch, shouldRefresh]);

  useEffect(() => {
    if (!inViewFirstTime && inView) {
      setInViewFirstTime(true);
    }
  }, [inView, inViewFirstTime, setInViewFirstTime]);

  useEffect(() => {
    if (!inViewFirstTime || waitingForParents) {
      return;
    }

    // в зависимости от флага в настройках фильтра, добавляем rls restriction
    const rlsRestriction = filter.controlValues?.useRlsRestriction
      ? selectedOrder
        ? { column: 'order_id', value: selectedOrder.value }
        : {}
      : undefined;

    // Флаг изменения ордера
    const orderChanged =
      isOrderLoaded &&
      filter.controlValues?.useRlsRestriction &&
      !isEqual(formData.rlsRestrictions, rlsRestriction);

    const newFormData = {
      ...getFormData({
        ...filter,
        datasetId,
        dependencies,
        groupby,
        adhoc_filters,
        time_range,
        dashboardId,
      }),
      rlsRestrictions: rlsRestriction,
    };
    const filterOwnState = filter.dataMask?.ownState || {};
    // TODO: We should try to improve our useEffect hooks to depend more on
    // granular information instead of big objects that require deep comparison.
    const customizer = (
      objValue: Partial<QueryFormData>,
      othValue: Partial<QueryFormData>,
      key: string,
    ) => (key === 'url_params' ? true : undefined);
    if (
      !isRefreshing &&
      (!isEqualWith(formData, newFormData, customizer) ||
        !isEqual(ownState, filterOwnState) ||
        shouldRefresh)
    ) {
      setFormData(newFormData);
      setOwnState(filterOwnState);
      if (!hasDataSource) {
        return;
      }
      setIsRefreshing(true);
      // Запоминаем выбранные значения на момент запроса.
      const value = filter.dataMask?.filterState?.value;

      // Перепроверяем выбранные значения при изменении родительских
      // фильтров или order_id.
      const dependenciesChanged =
        Boolean(filter.cascadeParentIds?.length) &&
        formData.extra_form_data !== undefined &&
        !isEqual(formData.extra_form_data, dependencies);

      // Разрешаем очистку только при изменении
      // зависимостей родительских фильтров.
      const pendingCascade =
        filterType === 'filter_select' &&
        (filter.cascadeParentIds?.length || orderChanged) &&
        groupby &&
        !filter.controlValues?.inverseSelection &&
        !filter.controlValues?.searchAllOptions &&
        !filterOwnState.search &&
        (orderChanged || dependenciesChanged) &&
        ((Array.isArray(value) && value.length > 0) ||
          (value === null && filter.controlValues?.defaultToFirstItem))
          ? {
              dependencies,
              column: groupby,
              value,
            }
          : undefined;

      // Общая обработка синхронных и асинхронных ответов.
      const acceptResponse = (rows: ChartDataResponseResult[]) => {
        setResponse({
          results: rows,
          cascade: pendingCascade,
        });

        setError(undefined);
        handleFilterLoadFinish();
      };
      getChartDataRequest({
        formData: newFormData,
        force: shouldRefresh,
        ownState: filterOwnState,
      })
        .then(({ response, json }) => {
          if (isFeatureEnabled(FeatureFlag.GlobalAsyncQueries)) {
            // deal with getChartDataRequest transforming the response data
            const result = 'result' in json ? json.result[0] : json;

            if (response.status === 200) {
              acceptResponse([result]);
            } else if (response.status === 202) {
              waitForAsyncData(result)
                .then(acceptResponse)
                .catch((error: Response) => {
                  getClientErrorObject(error).then(clientErrorObject => {
                    setError(clientErrorObject);
                    handleFilterLoadFinish();
                  });
                });
            } else {
              throw new Error(
                `Received unexpected response status (${response.status}) while fetching chart data`,
              );
            }
          } else {
            acceptResponse(json.result);
          }
        })
        .catch((error: Response) => {
          getClientErrorObject(error).then(clientErrorObject => {
            setError(clientErrorObject);
            handleFilterLoadFinish();
          });
        });
    }
  }, [
    inViewFirstTime,
    waitingForParents,
    dependencies,
    isOrderLoaded,
    selectedOrder?.id,
    selectedOrder?.value,
    datasetId,
    groupby,
    handleFilterLoadFinish,
    JSON.stringify(filter),
    hasDataSource,
    isRefreshing,
    shouldRefresh,
  ]);

  useEffect(() => {
    if (outlinedFilterId && outlinedFilterId === filter.id) {
      setTimeout(
        () => {
          inputRef?.current?.focus();
        },
        overflow ? FAST_DEBOUNCE : 0,
      );
    }
  }, [inputRef, outlinedFilterId, lastUpdated, filter.id, overflow]);

  const setDataMask = useCallback(
    (dataMask: DataMask) => onFilterSelectionChange(filter, dataMask),
    [filter, onFilterSelectionChange],
  );

  const setFocusedFilter = useCallback(() => {
    // don't highlight charts in scope if filter was focused programmatically
    if (outlinedFilterId !== id) {
      dispatchFocusAction(dispatch, id);
    }
  }, [dispatch, id, outlinedFilterId]);

  const unsetFocusedFilter = useCallback(() => {
    dispatchFocusAction(dispatch);
    if (outlinedFilterId === id) {
      dispatch(setDirectPathToChild([]));
    }
  }, [dispatch, id, outlinedFilterId]);

  const setHoveredFilter = useCallback(
    () => dispatchHoverAction(dispatch, id),
    [dispatch, id],
  );
  const unsetHoveredFilter = useCallback(
    () => dispatchHoverAction(dispatch),
    [dispatch],
  );

  const hooks = useMemo(
    () => ({
      setDataMask,
      setHoveredFilter,
      unsetHoveredFilter,
      setFocusedFilter,
      unsetFocusedFilter,
      setFilterActive,
    }),
    [
      setDataMask,
      setFilterActive,
      setHoveredFilter,
      unsetHoveredFilter,
      setFocusedFilter,
      unsetFocusedFilter,
    ],
  );

  const selection = filter.dataMask?.filterState;

  const defaultToFirstItem = !!filter.controlValues?.defaultToFirstItem;

  const filterState = useMemo(() => {
    const current = { ...selection, validateStatus };
    const result = results[0];
    const rows = result?.data;
    const limit = Number(formData.row_limit);

    // Проверяем актуальность полученных данных.
    if (
      !cascade ||
      isRefreshing ||
      cascade.column !== groupby ||
      !isEqual(cascade.dependencies, dependencies) ||
      cascade.value !== current.value ||
      (current.value !== null && !Array.isArray(current.value)) ||
      result?.error ||
      (result?.status && result.status !== 'success') ||
      !Array.isArray(rows) ||
      (!rows.length && !defaultToFirstItem) ||
      (limit > 0 && rows.length >= limit) ||
      rows.some(row => row[cascade.column] === undefined)
    )
      return current;

    const available = new Set<unknown>(rows.map(row => row[cascade.column]));

    const values = current.value ?? [];

    // Сохраняем значения, которые остались доступными.
    const cleaned = current.value.filter((item: unknown) =>
      available.has(item),
    );

    if (cleaned.length > 0) {
      return cleaned.length === values.length
        ? current
        : {
            ...current,
            value: cleaned,
          };
    }

    // Если старое значение недоступно,
    // выбираем первое из нового списка.
    const first = rows[0]?.[cascade.column];

    return {
      ...current,
      value: defaultToFirstItem && first !== undefined ? [first] : null,
    };
  }, [
    defaultToFirstItem,
    selection,
    validateStatus,
    results,
    formData.row_limit,
    cascade,
    isRefreshing,
    groupby,
    dependencies,
  ]);

  const displaySettings = useMemo(
    () => ({
      filterBarOrientation: orientation,
      isOverflowingFilterBar: overflow,
    }),
    [orientation, overflow],
  );

  if (error) {
    return (
      <ErrorMessageWithStackTrace
        error={error.errors?.[0]}
        fallback={
          <BasicErrorAlert
            title={t('Cannot load filter')}
            body={error.error}
            level="error"
          />
        }
      />
    );
  }

  const initializingDefault =
    filterType === 'filter_select' &&
    filter.controlValues?.defaultToFirstItem &&
    selection?.value === undefined;

  return (
    <StyledDiv data-test="form-item-value">
      {isLoading ||
      (initializingDefault &&
        (waitingForParents ||
          isRefreshing ||
          !isEqual(formData.extra_form_data, dependencies))) ? (
        <Loading position="inline-centered" />
      ) : (
        <SuperChart
          height={HEIGHT}
          width={RESPONSIVE_WIDTH}
          showOverflow={showOverflow}
          formData={formData}
          displaySettings={displaySettings}
          parentRef={parentRef}
          inputRef={inputRef}
          // For charts that don't have datasource we need workaround for empty placeholder
          queriesData={hasDataSource ? results : queriesDataPlaceholder}
          chartType={filterType}
          behaviors={behaviors}
          filterState={filterState}
          ownState={filter.dataMask?.ownState}
          enableNoResults={metadata?.enableNoResults}
          isRefreshing={isRefreshing}
          hooks={hooks}
        />
      )}
    </StyledDiv>
  );
};
export default React.memo(FilterValue);
