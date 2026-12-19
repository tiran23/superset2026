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
import { bindActionCreators } from 'redux';
import { connect } from 'react-redux';
import {
  setFocusedFilterField,
  toggleExpandSlice,
  unsetFocusedFilterField,
} from 'src/dashboard/actions/dashboardState';
import { updateComponents } from 'src/dashboard/actions/dashboardLayout';
import { changeFilter } from 'src/dashboard/actions/dashboardFilters';
import {
  addDangerToast,
  addSuccessToast,
} from 'src/components/MessageToasts/actions';
import { refreshChart } from 'src/components/Chart/chartAction';
import { logEvent } from 'src/logger/actions';
import {
  getActiveFilters,
  getAppliedFilterValues,
} from 'src/dashboard/util/activeDashboardFilters';
import getFormDataWithExtraFilters from 'src/dashboard/util/charts/getFormDataWithExtraFilters';
import Chart from 'src/dashboard/components/gridComponents/Chart';
import { PLACEHOLDER_DATASOURCE } from 'src/dashboard/constants';
import {
  factsApplier,
  externalCodesApplier,
} from '../components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector';
import {
  applyByodLayoutToFormData,
  isByodLayoutActive,
} from '../features/byod';
import { resolveAddOthersInResult } from '../reducers/customizeSlice';

const EMPTY_OBJECT = {};

function mapStateToProps(
  {
    charts: chartQueries,
    dashboardInfo,
    dashboardState,
    dataMask,
    datasources,
    sliceEntities,
    nativeFilters,
    common,
    facts,
    selectors,
    orders,
    user,
  },
  ownProps,
) {
  const {
    id,
    extraControls,
    setControlValue,

    selectedPeriod,
    periodType,
    selectedMarket,
    selectedProducts,
    customSelectedProducts,
    selectedFact,
    selected100Markets,
    selected100Products,
    customSelected100Products,
    selectedMarketLabels,
    selected100MarketLabels,
    selectedProductLabels,
    selected100ProductLabels,
    selectedComparisonPeriod,

    selectedSelectorsForSorting = {},
    selectorsDataLoaded,
    customizeOptions,
    rlsRestrictions,
    korusExportInfo,
    basicSelectedProducts,
    basicSelected100Products,
  } = ownProps;
  const chart = chartQueries[id] || EMPTY_OBJECT;
  const datasource =
    (chart && chart.form_data && datasources[chart.form_data.datasource]) ||
    PLACEHOLDER_DATASOURCE;
  const { colorScheme, colorNamespace, datasetsStatus } = dashboardState;
  const labelColors = dashboardInfo?.metadata?.label_colors || {};
  const sharedLabelColors = dashboardInfo?.metadata?.shared_label_colors || {};
  // note: this method caches filters if possible to prevent render cascades
  const formData = getFormDataWithExtraFilters({
    chart,
    chartConfiguration: dashboardInfo.metadata?.chart_configuration,
    charts: chartQueries,
    filters: getAppliedFilterValues(id),
    colorScheme,
    colorNamespace,
    sliceId: id,
    nativeFilters: nativeFilters?.filters,
    allSliceIds: dashboardState.sliceIds,
    dataMask,
    extraControls,
    labelColors,
    sharedLabelColors,
    colorBinding: customizeOptions?.colorBinding,
  });

  formData.dashboardId = dashboardInfo.id;
  formData.selectedPeriod = selectedPeriod;
  formData.periodType = periodType;
  formData.selectedMarket = selectedMarket;
  formData.selectedProducts = selectedProducts;
  formData.customSelectedProducts = customSelectedProducts;

  formData.selectedComparisonPeriod = selectedComparisonPeriod;
  formData.selected100Markets = selected100Markets;
  formData.selected100Products = selected100Products;
  formData.customSelected100Products = customSelected100Products;
  formData.selectedFact = selectedFact;
  formData.selectedMarketLabels = selectedMarketLabels;
  formData.selected100MarketLabels = selected100MarketLabels;
  formData.selectedProductLabels = selectedProductLabels;
  formData.selected100ProductLabels = selected100ProductLabels;

  // чарт получает только свои настройки
  formData.customizeOptions = {
    ...customizeOptions,
    customChartSettings: (customizeOptions?.customChartSettings || []).filter(
      s => s.sliceId === id,
    ),
  };

  const filteredSelectors = {};
  Object.entries(selectors.selectors || {}).forEach(([key, value]) => {
    filteredSelectors[key] = {
      ...value,
      options: [],
      dictOptions: [],
      initialSelectedOptions: [],
    };
  });

  formData.selectors = { ...selectors, selectors: filteredSelectors };
  formData.rlsRestrictions = rlsRestrictions;
  formData.korusExportInfo = korusExportInfo;
  formData.company_id = orders?.companies?.selectedValue?.value ?? null;

  formData.basicSelectedProducts = basicSelectedProducts;
  formData.basicSelected100Products = basicSelected100Products;

  formData.additional_product_levels = formData.show_product_attribute_columns
    ? customizeOptions?.additionalProductLevels ?? []
    : [];
  formData.additional_product_attributes =
    formData.show_product_attribute_columns
      ? customizeOptions?.productAttributes ?? []
      : [];
  formData.additional_soft_chars = formData.show_product_attribute_columns
    ? customizeOptions?.additionalSoftChars ?? []
    : [];

  let newFormData = formData;
  if (selectors.selectors?.facts?.isActive) {
    newFormData = factsApplier(formData, facts);
  }
  if (isByodLayoutActive(customizeOptions?.byodLayout, user?.roles)) {
    newFormData = applyByodLayoutToFormData(
      newFormData,
      customizeOptions.byodLayout,
      id,
    );
  }
  newFormData = externalCodesApplier(
    newFormData,
    customizeOptions.externalCodes || [],
  );
  // Исходный флаг чарта не трогаем: выключение Others — настройка дашборда.
  newFormData.addOthersInResult = resolveAddOthersInResult(
    chart.form_data?.addOthersInResult,
    customizeOptions?.othersEnabled,
  );

  // Ждем инициализации автоматических фильтров,
  // которые распространяются на текующий график.
  const waitingForDefaults =
    !dashboardState.editMode &&
    Object.values(nativeFilters?.filters ?? {}).some(
      filter =>
        filter.filterType === 'filter_select' &&
        filter.controlValues?.defaultToFirstItem &&
        filter.targets?.[0]?.datasetId &&
        (filter.chartsInScope ?? dashboardState.sliceIds)?.includes(id) &&
        dataMask[filter.id]?.filterState?.value === undefined,
    );

  return {
    chart,
    datasource,
    labelColors,
    sharedLabelColors,
    slice: sliceEntities.slices[id],
    timeout: dashboardInfo.common.conf.SUPERSET_WEBSERVER_TIMEOUT,
    filters: getActiveFilters() || EMPTY_OBJECT,
    formData: newFormData,
    editMode: dashboardState.editMode,
    isExpanded: !!dashboardState.expandedSlices[id],
    supersetCanExplore: !!dashboardInfo.superset_can_explore,
    supersetCanShare: !!dashboardInfo.superset_can_share,
    supersetCanCSV: !!dashboardInfo.superset_can_csv,
    ownState: dataMask[id]?.ownState,
    filterState: dataMask[id]?.filterState,
    maxRows: common.conf.SQL_MAX_ROW,
    setControlValue,
    datasetsStatus,
    emitCrossFilters: !!dashboardInfo.crossFiltersEnabled,
    selectedSelectors: selectedSelectorsForSorting,
    // график будет ждать готовности существующих селекторов и применимых нативных фильтров:
    selectorsDataLoaded: selectorsDataLoaded && !waitingForDefaults,
    stateForExcel: {
      customizeOptions: {
        ...customizeOptions,
        customChartSettings: (
          customizeOptions?.customChartSettings || []
        ).filter(s => s.sliceId === id),
      },
      selectors,
    },
  };
}

function mapDispatchToProps(dispatch) {
  return bindActionCreators(
    {
      updateComponents,
      addSuccessToast,
      addDangerToast,
      toggleExpandSlice,
      changeFilter,
      setFocusedFilterField,
      unsetFocusedFilterField,
      refreshChart,
      logEvent,
    },
    dispatch,
  );
}

export default connect(mapStateToProps, mapDispatchToProps)(Chart);
