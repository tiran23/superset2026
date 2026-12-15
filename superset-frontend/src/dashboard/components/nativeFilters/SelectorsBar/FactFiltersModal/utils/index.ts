import { getChartDataRequest } from 'src/components/Chart/chartAction';
import { factsDataApplier } from 'src/components/Chart/factsUtils';
import { buildV1ChartDataPayload } from 'src/explore/exploreUtils';
import { applyHundredPercentSelectorFallback } from '@superset-ui/core';
import {
  ExternalCode,
  FactFilter,
  FactFilters,
} from 'src/dashboard/reducers/customizeSlice';
import { periodValueType } from '../../../constants';

const compareValue = (
  value: number | undefined = 0,
  operator: string | undefined,
  targetValue: number | undefined = 0,
  targetValueLeft: number | undefined = 0,
  targetValueRight: number | undefined = 0,
) => {
  if (!operator) {
    return true;
  }
  switch (operator) {
    case '=':
      return value === targetValue;
    case '≠':
      return value !== targetValue;
    case '>':
      return value > targetValue;
    case '<':
      return value < targetValue;
    case '≥':
      return value >= targetValue;
    case '≤':
      return value <= targetValue;
    case '< x <':
      return value > targetValueLeft && value < targetValueRight;
    case '≤ x ≤':
      return value >= targetValueLeft && value <= targetValueRight;
    case '≤ x <':
      return value >= targetValueLeft && value < targetValueRight;
    case '< x ≤':
      return value > targetValueLeft && value <= targetValueRight;
    default:
      return false;
  }
};

const generateMetric = (externalCode: ExternalCode) => ({
  aggregate: 'SUM',
  column: {
    advanced_data_type: null,
    certification_details: null,
    certified_by: null,
    column_name: externalCode.ext_code,
    description: null,
    expression: null,
    filterable: true,
    groupby: true,
    id: externalCode.id,
    is_certified: false,
    is_dttm: false,
    python_date_format: null,
    type: 'FLOAT64',
    type_generic: 0,
    verbose_name: null,
    warning_markdown: null,
  },
  datasourceWarning: false,
  expressionType: 'SIMPLE',
  hasCustomLabel: false,
  label: externalCode.sdesc_ru || externalCode.ext_code,
  optionName: `metric_${externalCode.ext_code}`,
  sqlExpression: null,
});

const CUSTOM_PRODUCT_PREFIX = 'custom-';
const getCustomProductId = (option: any) =>
  Number(String(option.value).slice(CUSTOM_PRODUCT_PREFIX.length));

const toProductOptionsArray = (options: any) =>
  Array.isArray(options) ? options : options ? [options] : [];

const buildBasicSelectedProducts = (productOptions: any) => {
  const productSelectedArray = toProductOptionsArray(productOptions);
  const productMode = productSelectedArray[0]?.productMode;

  if (productMode !== 'basic') {
    return ['No selector'];
  }

  return productSelectedArray.map(
    option =>
      option?.containedProducts?.map((prod: any) => ({
        PROD_NAME: prod.name,
        PROD_LEVEL: prod.level,
        PROD_LEVEL_NAME: prod.type,
        PROD_HIER_LEVEL: option.hierarchyId,
      })),
  );
};

const prepareMockFormData = (state: any) => {
  const selectedOrder = state.orders.orders.selectedValue;
  const selectedCompany = state.orders.companies.selectedValue;
  const dashboard = state.dashboardInfo;
  const { selectors } = state.selectors;
  const { tempFilters }: FactFilters = state.customizeOptions.factFilters;

  const isMarketSelectorActive = selectors.market.isActive;
  const marketSelectorValue = isMarketSelectorActive
    ? Array.isArray(selectors.market.selectedOptions)
      ? selectors.market.selectedOptions.map(opt => opt.value)
      : selectors.market.selectedOptions?.value || 'No selector'
    : 'No selector';
  const selectedMarket = !Array.isArray(marketSelectorValue)
    ? [marketSelectorValue]
    : marketSelectorValue;
  const isProductSelectorActive = selectors.product.isActive;
  const productSelectedOptions = isProductSelectorActive
    ? selectors.product.selectedOptions
    : null;
  const selectedProducts = Array.isArray(productSelectedOptions)
    ? productSelectedOptions?.map(option => option.value)
    : productSelectedOptions
      ? [productSelectedOptions.value]
      : ['No selector'];
  const isComparisonPeriodSelectorActive = selectors.comparisonPeriod.isActive;
  const comparisonPeriodSelectorValue = isComparisonPeriodSelectorActive
    ? selectors.comparisonPeriod.initialSelectedOptions?.value || ''
    : 'No selector';
  const comparisonPeriodType = selectors.comparisonPeriod.isValueCustom
    ? periodValueType.custom
    : periodValueType.predefined;
  const isMarket100SelectorActive = selectors.marketAll.isActive;
  const market100SelectorValue = isMarket100SelectorActive
    ? Array.isArray(selectors.marketAll.selectedOptions)
      ? selectors.marketAll.selectedOptions.map(opt => opt.value)
      : selectors.marketAll.selectedOptions?.value || 'No selector'
    : 'No selector';
  const selected100Markets = !Array.isArray(market100SelectorValue)
    ? [market100SelectorValue]
    : market100SelectorValue;
  const isProduct100SelectorActive = selectors.productAll.isActive;
  const product100SelectedOptions = isProduct100SelectorActive
    ? selectors.productAll.selectedOptions
    : null;
  const selected100Products = Array.isArray(product100SelectedOptions)
    ? product100SelectedOptions?.map(option => option.value)
    : product100SelectedOptions
      ? [product100SelectedOptions.value]
      : ['No selector'];
  const isPeriodSelectorActive = selectors.period.isActive;
  const periodSelectorValue = isPeriodSelectorActive
    ? selectors.period.initialSelectedOptions?.value || 'last_month'
    : 'No selector';
  const periodType = selectors.period.isValueCustom
    ? periodValueType.custom
    : periodValueType.predefined;
  const selectedPeriod = {
    value: periodSelectorValue,
    type: periodType,
    label: selectors.period.initialSelectedOptions?.label || '',
  };
  const selectedComparisonPeriod = {
    value: comparisonPeriodSelectorValue,
    type: comparisonPeriodType,
    label: selectors.comparisonPeriod.initialSelectedOptions?.label || '',
  };

  const productSelectedArray = toProductOptionsArray(productSelectedOptions);
  const product100SelectedArray = toProductOptionsArray(
    product100SelectedOptions,
  );
  const customSelectedProducts = productSelectedArray
    .filter(option => option?.productMode === 'custom')
    .map(getCustomProductId)
    .filter((id): id is number => !Number.isNaN(id));
  const customSelected100Products = product100SelectedArray
    .filter(option => option?.productMode === 'custom')
    .map(getCustomProductId)
    .filter((id): id is number => !Number.isNaN(id));
  const basicSelectedProducts = buildBasicSelectedProducts(
    productSelectedOptions,
  );
  const basicSelected100Products = buildBasicSelectedProducts(
    product100SelectedOptions,
  );

  const {
    selectedMarket: requestSelectedMarket,
    selectedProducts: requestSelectedProducts,
    basicSelectedProducts: requestBasicSelectedProducts,
    customSelectedProducts: requestCustomSelectedProducts,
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

  const selectedFacts = [
    ...new Set(tempFilters.map(filter => filter.filtedFact)),
  ].map(generateMetric);

  const mockFormData = {
    selectors: state.selectors,
    customizeOptions: state.customizeOptions,
    datasource: `${state.customizeOptions.factFilters.filterDatasource?.id}__table`,
    viz_type: 'table',
    slice_id: 999999,
    url_params: {},
    metrics: selectedFacts,
    groupby: ['fulldesc', 'mkt_tag', 'prod_tag', 'mkt_name', 'per_name'],
    adhoc_filters: [],
    row_limit: '10000000',
    truncate_metric: true,
    show_empty_columns: true,
    annotation_layers: [],
    y_axis_bounds: [null, null],
    rich_tooltip: true,
    tooltipTimeFormat: 'smart_date',
    use_comparison_period_prev: true,
    use_fact_table_group_by: true,
    fact_table_group_by: ['mkt_tag', 'per_name', 'fulldesc'],
    useFacts: true,
    group_by_period: true,
    need_fullfill: true,
    need_transfer_prev_to_cur: true,
    use_total_market: true,
    dashboards: [dashboard.id],
    extra_form_data: {},
    extra_filters: [],
    dashboardId: dashboard.id,
    selectedPeriod,
    selectedMarket: requestSelectedMarket,
    selectedProducts: requestSelectedProducts,
    selectedComparisonPeriod,
    selected100Markets,
    selected100Products,
    selectedFact: 'No selector',

    rlsRestrictions: {
      column: 'order_id',
      value: selectedOrder.id,
    },

    company_id: selectedCompany.id,
    basicSelectedProducts: requestBasicSelectedProducts,
    basicSelected100Products,
    customSelectedProducts: requestCustomSelectedProducts,
    customSelected100Products,
    force: true,
    result_format: 'json',
    result_type: 'full',
  };

  return { mockFormData };
};

const filterProducts = (factData: any, state: any) => {
  const { data, mappingPeriodValues } = factData.result?.[0] || {
    data: [],
    mappingPeriodValues: [],
  };

  const { tempFilters }: FactFilters = state.customizeOptions.factFilters;

  const [comparisonPeriodPrevValue, comparisonPeriodValue, periodValue] =
    mappingPeriodValues;

  const filterConditionMap = new Map<
    string,
    {
      condition: FactFilter['filterValue'] & {
        filter_id: number;
        filtedFact: ExternalCode;
      };
      matchedTags: string[];
    }[]
  >();
  tempFilters.forEach(filter => {
    const {
      selectedMarketTags,
      selectedPeriodTags,
      id,
      filterValue,
      filtedFact,
    } = filter;
    selectedMarketTags.forEach(marketTag => {
      selectedPeriodTags.forEach(periodTag => {
        const period =
          periodTag === 'period'
            ? periodValue
            : periodTag === 'comparison_prev'
              ? comparisonPeriodPrevValue
              : comparisonPeriodValue;

        const filterKey = `${marketTag}|||${period}`;
        const filterCondition = filterConditionMap.get(filterKey);
        if (filterCondition) {
          filterCondition.push({
            condition: {
              ...filterValue,
              filtedFact,
              filter_id: id,
            },
            matchedTags: [],
          });
        } else {
          filterConditionMap.set(filterKey, [
            {
              condition: {
                ...filterValue,
                filtedFact,
                filter_id: id,
              },
              matchedTags: [],
            },
          ]);
        }
      });
    });
  });

  data.forEach(row => {
    const key = `${row.mkt_tag}|||${row.per_name}`;
    const filterCondition = filterConditionMap.get(key);
    if (filterCondition) {
      filterCondition.forEach(condition => {
        const {
          filtedFact,
          operator,
          targetValue,
          targetValueLeft,
          targetValueRight,
        } = condition.condition;
        const value = row[filtedFact.sdesc_ru];
        if (
          compareValue(
            value,
            operator,
            targetValue,
            targetValueLeft,
            targetValueRight,
          )
        ) {
          condition.matchedTags.push(row.prod_tag);
        }
      });
    }
  });

  const resultFilterMap = new Map<number, Map<string, string[]>>();

  filterConditionMap.forEach((filterConditions, filterKey) => {
    filterConditions.forEach(filterCondition => {
      const { filter_id } = filterCondition.condition;
      if (!resultFilterMap.has(filter_id)) {
        resultFilterMap.set(filter_id, new Map<string, string[]>());
      }
      resultFilterMap
        .get(filter_id)
        ?.set(filterKey, filterCondition.matchedTags);
    });
  });

  const resultTags = tempFilters.map(filter => {
    const {
      id,
      selectedMarketTags,
      selectedPeriodTags,
      marketCondition,
      periodCondition,
    } = filter;
    const filterTagsMap = resultFilterMap.get(id);
    let result: string[] = [];
    if (filterTagsMap) {
      selectedMarketTags.forEach((marketTag, marketIndex) => {
        let marketResult: string[] = [];
        selectedPeriodTags.forEach((periodTag, periodIndex) => {
          const period =
            periodTag === 'period'
              ? periodValue
              : periodTag === 'comparison_prev'
                ? comparisonPeriodPrevValue
                : comparisonPeriodValue;

          const filteredPeriodTags = filterTagsMap.get(
            `${marketTag}|||${period}`,
          );
          if (!filteredPeriodTags) return;
          if (periodIndex === 0) {
            marketResult = filteredPeriodTags;
          } else if (periodCondition === 'and') {
            marketResult = marketResult.filter(tag =>
              filteredPeriodTags.includes(tag),
            );
          } else {
            marketResult = [
              ...new Set(marketResult.concat(filteredPeriodTags)),
            ];
          }
          if (marketIndex === 0) {
            result = marketResult;
          } else if (marketCondition === 'and') {
            result = result.filter(tag => marketResult.includes(tag));
          } else {
            result = [...new Set(result.concat(marketResult))];
          }
        });
      });
    }
    return {
      id,
      result,
    };
  });

  const groups: any[] = [];
  tempFilters
    .map(filter => filter.factCondition)
    .forEach((cond, index) => {
      if (cond === 'and' || index === 0) {
        groups.push(index);
      }
    });

  let finalResultTags: string[] = [];

  groups
    .map((group, index) => {
      const nextGroup = groups[index + 1];
      return [
        ...new Set(
          tempFilters
            .filter(
              (filter, index) =>
                index >= group && (nextGroup ? index < nextGroup : true),
            )
            .map(filter => {
              const { id } = filter;
              const filterTags = resultTags.find(tag => tag.id === id);
              if (filterTags) {
                return filterTags.result;
              }
              return [];
            })
            .flat(),
        ),
      ];
    })
    .forEach((tags, index) => {
      if (index === 0) {
        finalResultTags = tags;
      } else {
        finalResultTags = finalResultTags.filter(tag => tags.includes(tag));
      }
    });

  // console.log(data, finalResultTags, resultFilterMap, resultTags);
  return finalResultTags;
};

export const getFilterData = async (state: any) => {
  const { mockFormData } = prepareMockFormData(state);

  const query = buildV1ChartDataPayload({
    formData: mockFormData,
    resultFormat: 'json',
    resultType: 'full',
    force: false,
    setDataMask: () => {},
    ownState: null,
  });

  const response = await getChartDataRequest({
    setDataMask: () => {},
    formData: mockFormData,
    resultFormat: 'json',
    resultType: 'full',
    force: true,
    method: 'POST',
    requestParams: {},
    ownState: undefined,
  });

  const json = response?.json as any;

  const transformed = await factsDataApplier(mockFormData, json, state, query);

  return filterProducts(transformed, state);
};
