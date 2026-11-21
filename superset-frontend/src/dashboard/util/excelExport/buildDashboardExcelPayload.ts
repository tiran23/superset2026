import {
  isFeatureEnabled,
  FeatureFlag,
  getStarredFactLabels,
} from '@superset-ui/core';
import {
  DASHBOARD_GRID_ID,
  DASHBOARD_ROOT_ID,
} from 'src/dashboard/util/constants';
import { CHART_TYPE } from 'src/dashboard/util/componentTypes';
import { getAllActiveFilters } from 'src/dashboard/util/activeAllDashboardFilters';
import { getExtraFormData } from 'src/dashboard/components/nativeFilters/utils';
import { getChartDataRequest } from 'src/components/Chart/chartAction';
import { factsDataApplier } from 'src/components/Chart/factsUtils';
import { buildV1ChartDataPayload } from 'src/explore/exploreUtils';
import { applyNullDataToResponses } from './applyNullData';
import { waitForAsyncData } from 'src/middleware/asyncEvent';
import {
  factsApplier,
  externalCodesApplier,
} from 'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector';
import { applyByodLayoutToFormData, isByodLayoutActive } from 'src/dashboard/features/byod';
import { resolveAddOthersInResult } from 'src/dashboard/reducers/customizeSlice';
import {
  buildHeaderText,
  buildSubheaderRows,
  getMetricNames,
} from 'src/dashboard/util/chartHeader';
import { buildFactFilterText } from 'src/dashboard/util/factFilterText';
import extractSelectorValues from './extractSelectorValues';

interface ChartClientDataPayload {
  result_format: string;
  result_type: string;
  korus_export_info: Record<string, any>;
  json: any;
  selectors: any[];
  rls_restrictions: Record<string, any>;
  form_data: Record<string, any>;
}

export interface DashboardExcelPayload {
  result_format: 'xlsx';
  result_type: 'full';
  korus_export_info: {
    dashboard: { title: string };
    company: { title: string };
    order: { title: string };
    selected_selectors: Record<string, any>;
  };
  payload: ChartClientDataPayload[];
}

// собирает chartId + meta (включая табы)
function findAllCharts(
  layout: Record<string, any>,
  rootId: string,
): { chartIds: number[]; chartMeta: Record<number, any> } {
  const chartIds: number[] = [];
  const chartMeta: Record<number, any> = {};

  function recurse(node: any) {
    if (!node) return;
    if (node.type === CHART_TYPE && node.meta?.chartId) {
      chartIds.push(node.meta.chartId);
      chartMeta[node.meta.chartId] = node.meta;
      return;
    }
    node.children?.forEach((childId: string) => {
      const child = layout[childId];
      if (child) recurse(child);
    });
  }

  recurse(layout[rootId]);
  return { chartIds, chartMeta };
}

// нативные фильтры дашборда для чарта: как в getFormDataWithExtraFilters, но без её кэша
function getNativeFiltersExtraData(
  chartId: number,
  state: any,
): { extra_form_data?: Record<string, any> } {
  const { dashboardInfo, dashboardState, nativeFilters, dataMask } = state;
  const activeFilters = getAllActiveFilters({
    chartConfiguration: dashboardInfo?.metadata?.chart_configuration,
    nativeFilters: nativeFilters?.filters,
    dataMask,
    allSliceIds: dashboardState?.sliceIds,
  });
  const filterIds = Object.entries(activeFilters)
    .filter(([, { scope }]) => scope.includes(chartId))
    .map(([filterId]) => filterId);
  return filterIds.length
    ? { extra_form_data: getExtraFormData(dataMask, filterIds) }
    : {};
}

function getChartTitle(
  chartId: number,
  chartMeta: Record<number, any>,
  formData: Record<string, any>,
): string {
  return (
    chartMeta[chartId]?.sliceNameOverride ||
    chartMeta[chartId]?.sliceName ||
    formData.slice_name ||
    `Chart ${chartId}`
  );
}

// payload для одного чарта (запрос данных + factsDataApplier)
async function buildSingleChartPayload(
  formData: Record<string, any>,
  ownState: Record<string, any>,
  stateForExcel: Record<string, any>,
): Promise<ChartClientDataPayload> {
  const colsToDrop = Array.isArray(formData.column_index_config)
    ? formData.column_index_config
        .filter((c: any) => c.hideColumn)
        .map((c: any) => c.columnIndex)
    : formData.colsToDrop;
  const enrichedFormData: Record<string, any> = { ...formData, colsToDrop };

  const query = buildV1ChartDataPayload({
    formData: enrichedFormData,
    resultFormat: 'json',
    resultType: 'full',
    force: false,
    setDataMask: () => {},
    ownState,
  });

  // Нормализуем данные для валидации схемы бэкенда
  const normalizeChartData = (data: any) => {
    if (!data) return data;

    const normalizeAnnotationData = (annotationData: any) => {
      // Если null/undefined или пустой объект - возвращаем пустой массив
      if (
        !annotationData ||
        (typeof annotationData === 'object' &&
          !Array.isArray(annotationData) &&
          Object.keys(annotationData).length === 0)
      ) {
        return [];
      }
      // Если уже массив - оставляем как есть
      return Array.isArray(annotationData) ? annotationData : [];
    };

    // Если это массив результатов, нормализуем каждый элемент
    if (Array.isArray(data)) {
      return data.map(item => ({
        ...item,
        is_cached: item.is_cached ?? false,
        annotation_data: normalizeAnnotationData(item.annotation_data),
      }));
    }

    // Если это один результат
    return {
      ...data,
      is_cached: data.is_cached ?? false,
      annotation_data: normalizeAnnotationData(data.annotation_data),
    };
  };

  // делаем свежий запрос - кэш из Redux может быть пустым или неактуальным
  let jsonResult: any = null;
  {
    const response = await getChartDataRequest({
      setDataMask: () => {},
      formData: enrichedFormData,
      resultFormat: 'json',
      resultType: 'full',
      force: false,
      method: 'POST',
      requestParams: {},
      ownState,
    });

    const httpResponse = response?.response;
    const json = response?.json as any;

    if (
      isFeatureEnabled(FeatureFlag.GlobalAsyncQueries) &&
      httpResponse?.status === 202
    ) {
      const asyncResult = json?.result ?? json;
      const data = await waitForAsyncData(asyncResult);
      jsonResult = { result: data };
    } else {
      jsonResult = json;
    }
  }

  if (enrichedFormData.useFacts && jsonResult?.result) {
    const transformed = await factsDataApplier(
      enrichedFormData,
      jsonResult,
      stateForExcel,
      query,
    );
    jsonResult = transformed?.result || jsonResult;
  } else if (jsonResult?.result) {
    // Для чартов без фактов извлекаем массив result из обёртки ответа API,
    jsonResult = jsonResult.result;
  }

  // Финальная нормализация перед отправкой
  // нулевые строки график дописывает при отрисовке, выгрузке их надо добавить самой
  const finalJson = applyNullDataToResponses(
    normalizeChartData(jsonResult),
    enrichedFormData,
    stateForExcel,
  );

  const headerInput = {
    formData: enrichedFormData,
    sliceName: enrichedFormData.korusExportInfo?.chart?.title,
    queriesResponse: Array.isArray(finalJson) ? finalJson : [finalJson],
    placeholder: false,
  };
  const metricNames = getMetricNames(
    enrichedFormData,
    headerInput.queriesResponse,
  );
  // подписи оценочных фактов: в файле помечаем их звёздочкой, как на дашборде
  const starredFactLabels = [
    ...getStarredFactLabels(
      headerInput.queriesResponse.flatMap(
        (item: any) => item?.estimatedFacts || item?.estimated_facts || [],
      ),
      enrichedFormData.customizeOptions?.externalCodes,
    ),
  ];

  return {
    result_format: 'xlsx',
    result_type: 'full',
    korus_export_info: enrichedFormData.korusExportInfo || {},
    json: finalJson || [],
    selectors: query?.queries?.[0]?.selectors || [],
    rls_restrictions: enrichedFormData.rlsRestrictions || {},
    form_data: {
      ...enrichedFormData,
      excelAdditionalHeader: buildHeaderText(metricNames, headerInput),
      excelAdditionalSubheader: buildSubheaderRows(
        metricNames,
        headerInput,
      ).join('; '),
      excelStarredFactLabels: starredFactLabels,
      excelFactFilterText: buildFactFilterText({
        ...stateForExcel.customizeOptions,
        selectors: stateForExcel.selectors?.selectors,
      }),
    },
  };
}

export default async function buildDashboardExcelPayload(
  state: any,
): Promise<DashboardExcelPayload | null> {
  const {
    dashboardLayout,
    dashboardInfo,
    charts,
    dataMask,
    selectors: selectorsState,
    customizeOptions,
    orders,
    facts,
    user,
  } = state;

  const layout = dashboardLayout?.present;
  if (!layout) return null;

  const byodActive = isByodLayoutActive(customizeOptions?.byodLayout, user?.roles);
  const effectiveCustomizeOptions = byodActive
    ? customizeOptions
    : { ...customizeOptions, byodLayout: undefined };

  const dashboardName =
    dashboardInfo?.dashboard_title || dashboardInfo?.slug || 'dashboard';

  let found = findAllCharts(layout, DASHBOARD_GRID_ID);
  if (found.chartIds.length === 0) {
    found = findAllCharts(layout, DASHBOARD_ROOT_ID);
  }
  const { chartIds, chartMeta } = found;

  const selectedOrder = orders?.orders?.selectedValue;
  const selectedCompany = orders?.companies?.selectedValue;
  const rlsRestrictions = { column: 'order_id', value: selectedOrder?.value };
  const stateForExcel = {
    customizeOptions: effectiveCustomizeOptions,
    selectors: selectorsState,
  };

  const chartPromises = chartIds
    .filter(chartId => charts[chartId]?.form_data)
    .map(chartId => {
      const chart = charts[chartId];
      const sv = extractSelectorValues(
        selectorsState,
        chart.form_data,
        effectiveCustomizeOptions,
      );

      const sliceId = chart.form_data.slice_id;
      const chartCustomizeOptions = {
        ...effectiveCustomizeOptions,
        customChartSettings: (
          effectiveCustomizeOptions?.customChartSettings || []
        ).filter((s: any) => s.sliceId === sliceId),
      };

      const showProductAttributeColumns = Boolean(
        chart.form_data?.show_product_attribute_columns,
      );

      let formData: Record<string, any> = {
        ...chart.form_data,
        ...getNativeFiltersExtraData(chartId, state),
        company_id: selectedCompany?.value ?? null,
        is_export: true,
        export_format: 'xlsx',
        dashboardId: dashboardInfo?.id,
        selectedPeriod: sv.selectedPeriod,
        selectedMarket: sv.selectedMarket,
        selectedProducts: sv.selectedProducts,
        customSelectedProducts: sv.customSelectedProducts,
        selectedComparisonPeriod: sv.selectedComparisonPeriod,
        selected100Markets: sv.selected100Markets,
        selected100Products: sv.selected100Products,
        customSelected100Products: sv.customSelected100Products,
        selectedFact: sv.selectedFact,
        selectedMarketLabels: sv.selectedMarketLabels,
        selected100MarketLabels: sv.selected100MarketLabels,
        selectedProductLabels: sv.selectedProductLabels,
        selected100ProductLabels: sv.selected100ProductLabels,
        customizeOptions: chartCustomizeOptions,
        selectors: sv.filteredSelectorsState,
        basicSelectedProducts: sv.basicSelectedProducts,
        basicSelected100Products: sv.basicSelected100Products,
        rlsRestrictions,
        additional_product_levels: showProductAttributeColumns
          ? customizeOptions?.additionalProductLevels ?? []
          : [],
        additional_product_attributes: showProductAttributeColumns
          ? customizeOptions?.productAttributes ?? []
          : [],
        additional_soft_chars: showProductAttributeColumns
          ? customizeOptions?.additionalSoftChars ?? []
          : [],
        korusExportInfo: {
          chart: { title: getChartTitle(chartId, chartMeta, chart.form_data) },
        },
      };

      if (selectorsState?.selectors?.facts?.isActive && facts) {
        formData = factsApplier(formData, facts);
      }
      if (byodActive) {
        formData = applyByodLayoutToFormData(
          formData,
          customizeOptions.byodLayout,
          chartId,
        );
      }
      formData = externalCodesApplier(
        formData,
        customizeOptions?.externalCodes || [],
      );
      formData.addOthersInResult = resolveAddOthersInResult(
        chart.form_data?.addOthersInResult,
        customizeOptions?.othersEnabled,
      );

      const ownState = dataMask?.[chartId]?.ownState || {};

      return buildSingleChartPayload(formData, ownState, stateForExcel).catch(
        err => {
          console.error(`[Save to Excel] chart ${chartId} failed:`, err);
          return null;
        },
      );
    });

  const results = await Promise.all(chartPromises);
  const payload = results.filter(
    (r): r is ChartClientDataPayload => r !== null,
  );

  const firstChartId = chartIds.find(id => charts[id]?.form_data);
  const selectedSelectors = firstChartId
    ? extractSelectorValues(
        selectorsState,
        charts[firstChartId].form_data,
        effectiveCustomizeOptions,
      ).selectedSelectors
    : {};

  return {
    result_format: 'xlsx',
    result_type: 'full',
    korus_export_info: {
      dashboard: { title: dashboardName },
      company: { title: selectedCompany?.label || '' },
      order: { title: selectedOrder?.label || '' },
      selected_selectors: selectedSelectors,
    },
    payload,
  };
}
