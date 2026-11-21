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
import React, { useCallback, useMemo, useState, useEffect } from 'react';
import { ResizeCallback, ResizeStartCallback } from 're-resizable';
import cx from 'classnames';
import { useSelector } from 'react-redux';
import { applyHundredPercentSelectorFallback, css } from '@superset-ui/core';
import { DashboardLayout, LayoutItem, RootState } from 'src/dashboard/types';
import AnchorLink from 'src/dashboard/components/AnchorLink';
import Chart from 'src/dashboard/containers/Chart';
import { findAxisAlignGroup } from 'src/dashboard/features/axisAlign';
import DeleteComponentButton from 'src/dashboard/components/DeleteComponentButton';
import { Draggable } from 'src/dashboard/components/dnd/DragDroppable';
import ChartHeightModeControls, {
  ChartHeightMetaUpdate,
} from 'src/dashboard/components/menu/ChartHeightModeControls';
import HoverMenu from 'src/dashboard/components/menu/HoverMenu';
import ResizableContainer from 'src/dashboard/components/resizable/ResizableContainer';
import getChartAndLabelComponentIdFromPath from 'src/dashboard/util/getChartAndLabelComponentIdFromPath';
import {
  countVerticalPercentUnits,
  findStackingParentId,
  getHeightPercent,
  getPercentStackItemHeightPx,
  isPercentHeightMode,
} from 'src/dashboard/util/getChartPercentHeight';
import useDashboardViewportHeight from 'src/dashboard/util/useDashboardViewportHeight';
import useFilterFocusHighlightStyles from 'src/dashboard/util/useFilterFocusHighlightStyles';
import { COLUMN_TYPE, ROW_TYPE } from 'src/dashboard/util/componentTypes';
import {
  CHART_HEIGHT_MODE_PERCENT,
  GRID_BASE_UNIT,
  GRID_GUTTER_SIZE,
  GRID_MIN_COLUMN_COUNT,
  GRID_MIN_ROW_UNITS,
} from 'src/dashboard/util/constants';
import {
  getClampedSelectorOptionsForByod,
  isByodLayoutActive,
} from 'src/dashboard/features/byod';
import { periodValueType, periodGranularity } from '../nativeFilters/constants';
import { formatFulldesc } from '../nativeFilters/FilterBar/utils';
import { getProductDataTag } from '../nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils/basicProductKey';

export const CHART_MARGIN = 32;

interface ChartHolderProps {
  id: string;
  parentId: string;
  dashboardId: number;
  component: LayoutItem;
  parentComponent: LayoutItem;
  getComponentById?: (id?: string) => LayoutItem | undefined;
  index: number;
  depth: number;
  editMode: boolean;
  directPathLastUpdated?: number;
  fullSizeChartId: number | null;
  isComponentVisible: boolean;

  // grid related
  availableColumnCount: number;
  columnWidth: number;
  onResizeStart: ResizeStartCallback;
  onResize: ResizeCallback;
  onResizeStop: ResizeCallback;

  // dnd
  deleteComponent: (id: string, parentId: string) => void;
  updateComponents: Function;
  handleComponentDrop: (...args: unknown[]) => unknown;
  setFullSizeChartId: (chartId: number | null) => void;
  isInView: boolean;
}

const fullSizeStyle = css`
  && {
    position: fixed;
    z-index: 3000;
    left: 0;
    top: 0;
  }
`;

const ChartHolder: React.FC<ChartHolderProps> = ({
  id,
  parentId,
  component,
  parentComponent,
  index,
  depth,
  availableColumnCount,
  columnWidth,
  onResizeStart,
  onResize,
  onResizeStop,
  editMode,
  isComponentVisible,
  dashboardId,
  fullSizeChartId,
  getComponentById = () => undefined,
  deleteComponent,
  updateComponents,
  handleComponentDrop,
  setFullSizeChartId,
  isInView,
}) => {
  const { chartId } = component.meta;
  const isFullSize = fullSizeChartId === chartId;
  const heightModeIsPercent =
    component.meta.heightMode === CHART_HEIGHT_MODE_PERCENT;
  const isPercentMode = isPercentHeightMode(component.meta);
  const viewportHeight = useDashboardViewportHeight();
  const layout = useSelector<RootState, DashboardLayout>(
    state => state.dashboardLayout.present,
  );

  const { lastNOptions } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const focusHighlightStyles = useFilterFocusHighlightStyles(chartId);
  const dashboardState = useSelector(
    (state: RootState) => state.dashboardState,
  );
  const [extraControls, setExtraControls] = useState<Record<string, unknown>>(
    {},
  );
  const [outlinedComponentId, setOutlinedComponentId] = useState<string>();
  const [outlinedColumnName, setOutlinedColumnName] = useState<string>();
  const [currentDirectPathLastUpdated, setCurrentDirectPathLastUpdated] =
    useState(0);

  const directPathToChild = useMemo(
    () => dashboardState?.directPathToChild ?? [],
    [dashboardState],
  );

  const directPathLastUpdated = useMemo(
    () => dashboardState?.directPathLastUpdated ?? 0,
    [dashboardState],
  );

  const infoFromPath = useMemo(
    () => getChartAndLabelComponentIdFromPath(directPathToChild) as any,
    [directPathToChild],
  );

  // Calculate if the chart should be outlined
  useEffect(() => {
    const { label: columnName, chart: chartComponentId } = infoFromPath;

    if (
      directPathLastUpdated !== currentDirectPathLastUpdated &&
      component.id === chartComponentId
    ) {
      setCurrentDirectPathLastUpdated(directPathLastUpdated);
      setOutlinedComponentId(component.id);
      setOutlinedColumnName(columnName);
    }
  }, [
    component,
    currentDirectPathLastUpdated,
    directPathLastUpdated,
    infoFromPath,
  ]);

  // Remove the chart outline after a defined time
  useEffect(() => {
    let timerId: NodeJS.Timeout | undefined;
    if (outlinedComponentId) {
      timerId = setTimeout(() => {
        setOutlinedComponentId(undefined);
        setOutlinedColumnName(undefined);
      }, 2000);
    }

    return () => {
      if (timerId) {
        clearTimeout(timerId);
      }
    };
  }, [outlinedComponentId]);

  const widthMultiple = useMemo(() => {
    const columnParentWidth = getComponentById(
      parentComponent.parents?.find(parent => parent.startsWith(COLUMN_TYPE)),
    )?.meta?.width;

    let widthMultiple = component.meta.width || GRID_MIN_COLUMN_COUNT;
    if (parentComponent.type === COLUMN_TYPE) {
      widthMultiple = parentComponent.meta.width || GRID_MIN_COLUMN_COUNT;
    } else if (columnParentWidth && widthMultiple > columnParentWidth) {
      widthMultiple = columnParentWidth;
    }

    return widthMultiple;
  }, [
    component,
    getComponentById,
    parentComponent.meta.width,
    parentComponent.parents,
    parentComponent.type,
  ]);

  const { chartWidth, chartHeight, containerHeight } = useMemo(() => {
    let chartWidth = 0;
    let chartHeight = 0;
    let containerHeight = 0;

    if (isFullSize) {
      chartWidth = window.innerWidth - CHART_MARGIN;
      chartHeight = window.innerHeight - CHART_MARGIN;
      containerHeight = window.innerHeight;
    } else {
      chartWidth = Math.floor(
        widthMultiple * columnWidth +
          (widthMultiple - 1) * GRID_GUTTER_SIZE -
          CHART_MARGIN,
      );

      // Own %-height (not the row slot): siblings in a row can differ.
      if (isPercentMode) {
        const stackingParentId = findStackingParentId(component.id, layout);
        const unitCount = stackingParentId
          ? countVerticalPercentUnits(stackingParentId, layout)
          : 1;
        containerHeight = getPercentStackItemHeightPx(
          getHeightPercent(component.meta),
          viewportHeight,
          unitCount,
        );
      } else {
        containerHeight = component.meta.height * GRID_BASE_UNIT;
      }
      chartHeight = Math.floor(Math.max(containerHeight - CHART_MARGIN, 0));
    }

    return {
      chartWidth,
      chartHeight,
      containerHeight,
    };
  }, [
    columnWidth,
    component.id,
    component.meta,
    isFullSize,
    isPercentMode,
    layout,
    viewportHeight,
    widthMultiple,
  ]);

  const handleDeleteComponent = useCallback(() => {
    deleteComponent(id, parentId);
  }, [deleteComponent, id, parentId]);

  const handleUpdateSliceName = useCallback(
    (nextName: string) => {
      updateComponents({
        [component.id]: {
          ...component,
          meta: {
            ...component.meta,
            sliceNameOverride: nextName,
          },
        },
      });
    },
    [component, updateComponents],
  );

  const handleHeightModeChange = useCallback(
    (update: ChartHeightMetaUpdate) => {
      updateComponents({
        [component.id]: {
          ...component,
          meta: {
            ...component.meta,
            heightMode: update.heightMode,
            ...(update.heightMode === CHART_HEIGHT_MODE_PERCENT
              ? { heightPercent: update.heightPercent }
              : {}),
          },
        },
      });
    },
    [component, updateComponents],
  );

  const handleToggleFullSize = useCallback(() => {
    setFullSizeChartId(isFullSize ? null : chartId);
  }, [chartId, isFullSize, setFullSizeChartId]);

  const handleExtraControl = useCallback((name: string, value: unknown) => {
    setExtraControls(current => ({
      ...current,
      [name]: value,
    }));
  }, []);

  const { selectors, selectorsInfoLoaded, groupsEnabled } = useSelector(
    state => state.selectors,
  );
  const customizeOptions = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const canByod = useSelector((state: RootState) =>
    isByodLayoutActive(state.customizeOptions?.byodLayout, state.user?.roles),
  );
  const byodLayout = canByod ? customizeOptions.byodLayout : null;

  const axisAlignGroupEpoch = useSelector((state: RootState) => {
    const chartId = Number(component.meta.chartId);
    const group = findAxisAlignGroup(
      state.customizeOptions.axisAlignGroups || [],
      chartId,
    );
    if (!group) {
      return '';
    }
    const statuses = group.chartIds
      .map(id => state.charts[Number(id)]?.chartStatus ?? 'none')
      .join('|');
    const runtime = state.customizeOptions.axisAlignRuntime?.[group.id];
    return `${group.id}:${statuses}:${runtime?.status ?? 'idle'}:${
      runtime?.generation ?? 0
    }`;
  });

  // Получаем конфигурацию графика для проверки фиксированных периодов
  const chartConfig = useSelector(
    (state: RootState) => state.charts[component.meta.chartId],
  );
  const chartFormData: any = chartConfig?.form_data || {};

  const {
    orders: { selectedValue: selectedOrder },
    companies: { selectedValue: selectedCompany },
  } = useSelector((state: RootState) => state.orders);

  const { dashboard_title: dashboardTitle } = useSelector(
    (state: RootState) => state.dashboardInfo,
  );

  const isPeriodSelectorActive = selectors.period.isActive;
  const periodSelectorValue = isPeriodSelectorActive
    ? selectors.period.initialSelectedOptions?.value || 'last_month'
    : 'No selector';
  // тип берём из применённой опции, а не из isValueCustom: тот меняется
  // сразу при выборе в селекторе, до нажатия «Применить»
  const periodType = selectors.period.initialSelectedOptions?.isCustom
    ? periodValueType.custom
    : periodValueType.predefined;

  // Проверяем, включены ли фиксированные периоды для графика
  const useFixedPeriods = chartFormData.use_fixed_periods;
  const currentPeriodType = selectors.period.periodType; // 'W' или 'R'

  // Определяем период на основе фиксированных периодов или глобального селектора
  let selectedPeriod: { value: string; type: string; label: string };
  if (useFixedPeriods && currentPeriodType) {
    // Используем фиксированный период из конфигурации графика
    const isWeeklyGranularity = currentPeriodType === periodGranularity.week;
    const fixedPeriodValue = isWeeklyGranularity
      ? chartFormData.fixed_weekly_period || 'last_week'
      : chartFormData.fixed_monthly_period || 'last_month';

    selectedPeriod = {
      value: fixedPeriodValue,
      type: periodValueType.predefined, // Фиксированные периоды всегда предопределенные
      label: '',
    };
  } else {
    // Используем глобальный селектор (текущее поведение)
    selectedPeriod = {
      value: periodSelectorValue,
      type: periodType,
      label: selectors.period.initialSelectedOptions?.label || '',
    };
  }

  const isMarketSelectorActive = selectors.market.isActive;
  const marketSelectedOptions = getClampedSelectorOptionsForByod(
    byodLayout,
    'market',
    selectors.market.selectedOptions,
    selectors.market.dashboardQuantity ?? 1,
  );
  const marketAllSelectedOptions = getClampedSelectorOptionsForByod(
    byodLayout,
    'market',
    selectors.marketAll.selectedOptions,
    selectors.marketAll.dashboardQuantity ?? 1,
  );
  const productSelectedOptionsClamped = getClampedSelectorOptionsForByod(
    byodLayout,
    'product',
    selectors.product.selectedOptions,
    selectors.product.dashboardQuantity ?? 1,
  );
  const productAllSelectedOptionsClamped = getClampedSelectorOptionsForByod(
    byodLayout,
    'product',
    selectors.productAll.selectedOptions,
    selectors.productAll.dashboardQuantity ?? 1,
  );
  const marketSelectorValue = isMarketSelectorActive
    ? Array.isArray(marketSelectedOptions)
      ? marketSelectedOptions.map(opt => opt.value)
      : marketSelectedOptions?.value || 'No selector'
    : 'No selector';
  const selectedMarket = !Array.isArray(marketSelectorValue)
    ? [marketSelectorValue]
    : marketSelectorValue;

  const productOptionsForFilter = Array.isArray(productSelectedOptionsClamped)
    ? productSelectedOptionsClamped
    : productSelectedOptionsClamped
      ? [productSelectedOptionsClamped]
      : [];
  const filteredSelectedProducts =
    customizeOptions.factFilters.useFilters &&
    !customizeOptions.factFilters.filtersDisabled &&
    customizeOptions.factFilters.tempFilters.length > 0 &&
    customizeOptions.factFilters.filteredProdTags.length > 0
      ? productOptionsForFilter.filter(option =>
          customizeOptions.factFilters.filteredProdTags.includes(
            getProductDataTag(option),
          ),
        )
      : productSelectedOptionsClamped;

  // `customData` is not preserved once the selection is persisted/restored.
  const CUSTOM_PRODUCT_PREFIX = 'custom-';
  const getCustomProductId = (option: any) =>
    Number(String(option.value).slice(CUSTOM_PRODUCT_PREFIX.length));

  const isProductSelectorActive = selectors.product.isActive;
  const productSelectedOptions = isProductSelectorActive
    ? filteredSelectedProducts
    : null;
  const productSelectedArray = Array.isArray(productSelectedOptions)
    ? productSelectedOptions
    : productSelectedOptions
      ? [productSelectedOptions]
      : [];

  // Custom products are not expanded into selected_products — only their ids
  // are sent as custom_selected_products
  const selectedProducts = productSelectedOptions
    ? productSelectedArray
        .filter(option => option?.productMode !== 'custom')
        .map(option => option.value)
    : ['No selector'];

  const customSelectedProducts = productSelectedArray
    .filter(option => option?.productMode === 'custom')
    .map(getCustomProductId)
    .filter((id): id is number => !Number.isNaN(id));

  const productMode = Array.isArray(productSelectedOptions)
    ? productSelectedOptions[0]?.productMode
    : productSelectedOptions?.productMode;
  const basicSelectedProducts =
    productMode !== 'basic'
      ? ['No selector']
      : Array.isArray(productSelectedOptions)
        ? productSelectedOptions?.map(
            option =>
              option?.containedProducts?.map(prod => ({
                PROD_NAME: prod.name,
                PROD_LEVEL: prod.level,
                PROD_LEVEL_NAME: prod.type,
                PROD_HIER_LEVEL: option.hierarchyId,
              })),
          )
        : productSelectedOptions
          ? [
              productSelectedOptions.containedProducts?.map(prod => ({
                PROD_NAME: prod.name,
                PROD_LEVEL: prod.level,
                PROD_LEVEL_NAME: prod.type,
                PROD_HIER_LEVEL: productSelectedOptions.hierarchyId,
              })),
            ]
          : ['No selector'];

  const isComparisonPeriodSelectorActive = selectors.comparisonPeriod.isActive;
  const comparisonPeriodSelectorValue = isComparisonPeriodSelectorActive
    ? selectors.comparisonPeriod.initialSelectedOptions?.value || ''
    : 'No selector';
  const comparisonPeriodType = selectors.comparisonPeriod.initialSelectedOptions
    ?.isCustom
    ? periodValueType.custom
    : periodValueType.predefined;

  // Определяем период сравнения на основе фиксированных периодов или глобального селектора
  let selectedComparisonPeriod: { value: string; type: string; label: string };
  if (useFixedPeriods) {
    // Используем фиксированный период сравнения из конфигурации графика
    const fixedComparisonPeriodValue =
      chartFormData.fixed_comparison_period || 'none';

    if (fixedComparisonPeriodValue === 'none') {
      // Без периода сравнения
      selectedComparisonPeriod = {
        value: 'No selector',
        type: periodValueType.predefined,
        label: '',
      };
    } else {
      selectedComparisonPeriod = {
        value: fixedComparisonPeriodValue,
        type: periodValueType.predefined, // Фиксированные периоды сравнения всегда предопределенные
        label: '',
      };
    }
  } else {
    // Используем глобальный селектор (текущее поведение)
    selectedComparisonPeriod = {
      value: comparisonPeriodSelectorValue,
      type: comparisonPeriodType,
      label: selectors.comparisonPeriod.initialSelectedOptions?.label || '',
    };
  }

  const isMarket100SelectorActive = selectors.marketAll.isActive;
  const market100SelectorValue = isMarket100SelectorActive
    ? Array.isArray(marketAllSelectedOptions)
      ? marketAllSelectedOptions.map(opt => opt.value)
      : marketAllSelectedOptions?.value || 'No selector'
    : 'No selector';
  const selected100Markets = !Array.isArray(market100SelectorValue)
    ? [market100SelectorValue]
    : market100SelectorValue;

  const isProduct100SelectorActive = selectors.productAll.isActive;
  const product100SelectedOptions = isProduct100SelectorActive
    ? productAllSelectedOptionsClamped
    : null;
  const product100SelectedArray = Array.isArray(product100SelectedOptions)
    ? product100SelectedOptions
    : product100SelectedOptions
      ? [product100SelectedOptions]
      : [];

  // Custom products are not expanded into selected_products_100 — only their
  // ids are sent as custom_selected_products_100
  const selected100Products = product100SelectedOptions
    ? product100SelectedArray
        .filter(option => option?.productMode !== 'custom')
        .map(option => option.value)
    : ['No selector'];

  const customSelected100Products = product100SelectedArray
    .filter(option => option?.productMode === 'custom')
    .map(getCustomProductId)
    .filter((id): id is number => !Number.isNaN(id));

  const product100Mode = Array.isArray(product100SelectedOptions)
    ? product100SelectedOptions[0]?.productMode
    : product100SelectedOptions?.productMode;
  const basicSelected100Products =
    product100Mode !== 'basic'
      ? ['No selector']
      : Array.isArray(product100SelectedOptions)
        ? product100SelectedOptions?.map(
            option =>
              option?.containedProducts?.map(prod => ({
                PROD_NAME: prod.name,
                PROD_LEVEL: prod.level,
                PROD_LEVEL_NAME: prod.type,
                PROD_HIER_LEVEL: option.hierarchyId,
              })),
          )
        : product100SelectedOptions
          ? [
              product100SelectedOptions.containedProducts?.map(prod => ({
                PROD_NAME: prod.name,
                PROD_LEVEL: prod.level,
                PROD_LEVEL_NAME: prod.type,
                PROD_HIER_LEVEL: product100SelectedOptions.hierarchyId,
              })),
            ]
          : ['No selector'];

  const {
    selectedMarket: requestSelectedMarket,
    selectedProducts: requestSelectedProducts,
    customSelectedProducts: requestCustomSelectedProducts,
    basicSelectedProducts: requestBasicSelectedProducts,
  } = applyHundredPercentSelectorFallback({
    selectedMarket,
    selectedProducts,
    selected100Markets,
    selected100Products,
    basicSelectedProducts,
    basicSelected100Products,
    customSelectedProducts,
    customSelected100Products,
  });

  // const isFactSelectorActive = selectors.facts.isActive;

  // const { datasource_type, datasource_id, row_id, column } =
  //   selectors.facts.selectedDict;
  const selectedFact =
    // isFactSelectorActive
    //   ? {
    //       datasource_type: datasource_type || 'table',
    //       datasource_id: datasource_id || 18,
    //       row_id: row_id || 1,
    //       column: column || 'sdesc_ru',
    //     }
    //   :
    'No selector';

  const selectedMarketsLabels = Array.isArray(marketSelectedOptions)
    ? marketSelectedOptions.map((el: any) => el.label)
    : [marketSelectedOptions?.label];
  const selectedMarketsLabels100 = Array.isArray(marketAllSelectedOptions)
    ? marketAllSelectedOptions.map((el: any) => el.label)
    : [marketAllSelectedOptions?.label];

  const selectedProductsLabels = Array.isArray(filteredSelectedProducts)
    ? filteredSelectedProducts.map((el: any) =>
        el.productMode === 'basic'
          ? el.label || el.fullTitle
          : el.fullTitle || el.label,
      )
    : [
        filteredSelectedProducts?.productMode === 'basic'
          ? filteredSelectedProducts?.label ||
            filteredSelectedProducts?.fullTitle
          : filteredSelectedProducts?.fullTitle ||
            filteredSelectedProducts?.label,
      ];

  const selectedProductsLabels100 = Array.isArray(
    productAllSelectedOptionsClamped,
  )
    ? productAllSelectedOptionsClamped.map((el: any) =>
        el.productMode === 'basic'
          ? el.label || el.fullTitle
          : el.fullTitle || el.label,
      )
    : [
        productAllSelectedOptionsClamped?.productMode === 'basic'
          ? productAllSelectedOptionsClamped?.label ||
            productAllSelectedOptionsClamped?.fullTitle
          : productAllSelectedOptionsClamped?.fullTitle ||
            productAllSelectedOptionsClamped?.label,
      ];

  const useTotalProductTotalMarket =
    chartFormData.use_total_product_total_market || false;
  const useTotalMarket = chartFormData.use_total_market || false;
  const useTotalProduct = chartFormData.use_total_product || false;
  const add100Market = useTotalMarket || useTotalProductTotalMarket;
  const add100Product = useTotalProduct || useTotalProductTotalMarket;

  const selectedSelectorsForSorting = {
    selectedMarkets: [
      ...(add100Market ? selectedMarketsLabels100 : []),
      ...(add100Market
        ? selectedMarketsLabels.filter(
            (label: string) => !selectedMarketsLabels100.includes(label),
          )
        : selectedMarketsLabels),
    ],
    selectedProducts: groupsEnabled
      ? customizeOptions.productGroupOptions.groups.map(g => g.name)
      : [
          ...(add100Product ? selectedProductsLabels100 : []),
          ...(add100Product
            ? selectedProductsLabels.filter(
                (label: string) => !selectedProductsLabels100.includes(label),
              )
            : selectedProductsLabels),
        ],
    selectedMarkets100: selectedMarketsLabels100,
    selectedProducts100: selectedProductsLabels100,
  };

  const activeSelectors = Object.values(selectors).filter(
    selector => selector.isActive,
  );
  // отфильтровываем факты т.к. в новой концепции они используются по-другому
  // TODO: перерабоать
  const allActiveSelectorsHaveValues = activeSelectors
    .filter(selector => selector.name !== 'Fact')
    .every(selector =>
      Array.isArray(selector.selectedOptions)
        ? selector.selectedOptions
            .map(opt => opt.value)
            .filter(val => val !== undefined).length > 0
        : selector.selectedOptions?.value !== null &&
          selector.selectedOptions?.value !== '',
    );
  const selectorsDataLoaded =
    selectorsInfoLoaded &&
    (activeSelectors.length === 0 ||
      (activeSelectors.length > 0 && allActiveSelectorsHaveValues));

  const rlsRestrictions = { column: 'order_id', value: selectedOrder?.value };

  const fullSelectedMarkets = isMarketSelectorActive
    ? Array.isArray(marketSelectedOptions)
      ? marketSelectedOptions.map(opt => ({
          key: opt.value,
          label: formatFulldesc(opt.label, { type: 'full' }),
        }))
      : [
          {
            key: marketSelectedOptions?.value,
            label: formatFulldesc(marketSelectedOptions?.label, {
              type: 'full',
            }),
          },
        ]
    : [];

  // ключ как prod_tag в данных: по нему бэк сортирует строки выгрузки
  const fullSelectedProducts = Array.isArray(productSelectedOptions)
    ? productSelectedOptions?.map(opt => ({
        key: getProductDataTag(opt),
        label: formatFulldesc(opt.title, lastNOptions.chartLevel),
      }))
    : productSelectedOptions
      ? [
          {
            key: getProductDataTag(productSelectedOptions),
            label: formatFulldesc(
              productSelectedOptions.title,
              lastNOptions.chartLevel,
            ),
          },
        ]
      : [];

  const fullSelected100Markets = isMarket100SelectorActive
    ? Array.isArray(marketAllSelectedOptions)
      ? marketAllSelectedOptions.map(opt => ({
          key: opt.value,
          label: formatFulldesc(opt.label, { type: 'full' }),
        }))
      : [
          {
            key: marketAllSelectedOptions?.value,
            label: formatFulldesc(marketAllSelectedOptions?.label, {
              type: 'full',
            }),
          },
        ]
    : [];

  const fullSelected100Products = Array.isArray(product100SelectedOptions)
    ? product100SelectedOptions?.map(opt => ({
        key: getProductDataTag(opt),
        label: formatFulldesc(opt.title, { type: 'full' }),
      }))
    : product100SelectedOptions
      ? [
          {
            key: getProductDataTag(product100SelectedOptions),
            label: formatFulldesc(product100SelectedOptions.title, {
              type: 'full',
            }),
          },
        ]
      : [];

  const korusExportInfo = {
    dashboard: {
      title: dashboardTitle || '',
    },
    chart: {
      title: component.meta.sliceNameOverride || component.meta.sliceName || '',
    },
    company: {
      title: selectedCompany?.label || '',
    },
    order: {
      title: selectedOrder?.label || '',
    },
    selected_selectors: {
      products: {
        items: fullSelectedProducts,
      },
      products_100: {
        items: fullSelected100Products,
      },
      markets: {
        items: fullSelectedMarkets,
      },
      markets_100: {
        items: fullSelected100Markets,
      },
    },
  };

  return (
    <Draggable
      component={component}
      parentComponent={parentComponent}
      orientation={parentComponent.type === ROW_TYPE ? 'column' : 'row'}
      index={index}
      depth={depth}
      onDrop={handleComponentDrop}
      disableDragDrop={false}
      editMode={editMode}
    >
      {({ dragSourceRef }) => (
        <ResizableContainer
          id={component.id}
          adjustableWidth={parentComponent.type === ROW_TYPE}
          adjustableHeight={!heightModeIsPercent}
          widthStep={columnWidth}
          widthMultiple={widthMultiple}
          heightStep={GRID_BASE_UNIT}
          heightMultiple={component.meta.height}
          staticHeight={
            heightModeIsPercent && containerHeight > 0
              ? containerHeight
              : undefined
          }
          staticHeightMultiple={undefined}
          minWidthMultiple={GRID_MIN_COLUMN_COUNT}
          minHeightMultiple={GRID_MIN_ROW_UNITS}
          maxWidthMultiple={availableColumnCount + widthMultiple}
          onResizeStart={onResizeStart}
          onResize={onResize}
          onResizeStop={onResizeStop}
          editMode={editMode}
        >
          <div
            ref={node => {
              if (typeof dragSourceRef === 'function') {
                dragSourceRef(node);
              } else if (dragSourceRef) {
                // eslint-disable-next-line no-param-reassign
                (
                  dragSourceRef as React.MutableRefObject<HTMLDivElement | null>
                ).current = node;
              }
            }}
            data-test="dashboard-component-chart-holder"
            style={focusHighlightStyles}
            css={isFullSize ? fullSizeStyle : undefined}
            className={cx(
              'dashboard-component',
              'dashboard-component-chart-holder',
              // The following class is added to support custom dashboard styling via the CSS editor
              `dashboard-chart-id-${chartId}`,
              outlinedComponentId ? 'fade-in' : 'fade-out',
            )}
          >
            {editMode && (
              <ChartHeightModeControls
                id={component.id}
                heightMode={component.meta.heightMode}
                heightPercent={component.meta.heightPercent}
                gridHeight={component.meta.height}
                viewportHeight={viewportHeight}
                previewHeightPx={containerHeight}
                onChange={handleHeightModeChange}
              />
            )}
            {!editMode && (
              <AnchorLink
                id={component.id}
                scrollIntoView={outlinedComponentId === component.id}
              />
            )}
            {!!outlinedComponentId && (
              <style>
                {`label[for=${outlinedColumnName}] + .Select .Select__control {
                    border-color: #00736a;
                    transition: border-color 1s ease-in-out;
                  }`}
              </style>
            )}
            <Chart
              componentId={component.id}
              id={component.meta.chartId}
              axisAlignGroupEpoch={axisAlignGroupEpoch}
              dashboardId={dashboardId}
              width={chartWidth}
              height={chartHeight}
              sliceName={
                component.meta.sliceNameOverride ||
                component.meta.sliceName ||
                ''
              }
              updateSliceName={handleUpdateSliceName}
              isComponentVisible={isComponentVisible}
              handleToggleFullSize={handleToggleFullSize}
              isFullSize={isFullSize}
              setControlValue={handleExtraControl}
              extraControls={extraControls}
              isInView={isInView}
              selectedPeriod={selectedPeriod}
              periodType={currentPeriodType}
              selectedMarket={requestSelectedMarket}
              selected100Markets={selected100Markets}
              selectedComparisonPeriod={selectedComparisonPeriod}
              selectedProducts={requestSelectedProducts}
              customSelectedProducts={requestCustomSelectedProducts}
              selected100Products={selected100Products}
              selectedMarketLabels={selectedMarketsLabels}
              selected100MarketLabels={selectedMarketsLabels100}
              selectedProductLabels={selectedProductsLabels}
              selected100ProductLabels={selectedProductsLabels100}
              customSelected100Products={customSelected100Products}
              selectedFact={selectedFact}
              customizeOptions={customizeOptions}
              selectedSelectorsForSorting={selectedSelectorsForSorting}
              selectorsDataLoaded={selectorsDataLoaded}
              rlsRestrictions={rlsRestrictions}
              korusExportInfo={korusExportInfo}
              basicSelectedProducts={requestBasicSelectedProducts}
              basicSelected100Products={basicSelected100Products}
            />
            {editMode && (
              <HoverMenu position="top">
                <div data-test="dashboard-delete-component-button">
                  <DeleteComponentButton onDelete={handleDeleteComponent} />
                </div>
              </HoverMenu>
            )}
          </div>
        </ResizableContainer>
      )}
    </Draggable>
  );
};

export default ChartHolder;
