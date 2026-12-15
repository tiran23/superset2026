import {
  applyFactLimitsToPivotRows,
  createTotalsMatcher,
  ensureIsArray,
  filterHitParadeRows,
  findMarket100,
  getFactLimit,
} from '@superset-ui/core';
import {
  buildMappedPeriodName,
  findColLabel,
  resolvePeriodMapping,
} from 'src/components/Chart/factsUtils/simpleHelpers';
import { getProductDataTag } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorModals/ProductModal/ProductConstructorModal/utils/basicProductKey';
import extractSelectorValues from '../excelExport/extractSelectorValues';
import { applyNullDataToResponses } from '../excelExport/applyNullData';
import { CSV_FULLDESC_KEY, CSV_MKT_NAME_KEY } from './constants';

const JOIN_SYMBOL = '|<--|';

type CsvFact = {
  id: string;
  code: string | null;
  name: string;
  keys: string[];
};

const asString = (value: any): string | null =>
  value === null || value === undefined ? null : String(value);

// хвост "|<--|period" у per_name
const cleanPeriod = (value: any) =>
  asString(value)?.split(JOIN_SYMBOL)[0] ?? null;

const PERIOD_ROLES = ['period', 'comparison_period', 'comparison_period_prev'];
const PERIOD_ROLE_KEY = 'korus_period_type';

// роли из periodRoleByLabel графика (addPeriodNameMapping)
const LABEL_ROLES: Record<string, string> = {
  period: 'period',
  comparison: 'comparison_period',
  comparison_prev: 'comparison_period_prev',
};

// роль строки: тип периода от бэка, хвост "|<--|роль", иначе по подписи периода
const periodRole = (
  row: any,
  period: any,
  rolesByLabel: Record<string, string> = {},
): string | null => {
  const label = cleanPeriod(period)?.trim().toLowerCase() ?? '';
  const roles = [
    asString(row?.[PERIOD_ROLE_KEY]),
    asString(period)?.split(JOIN_SYMBOL)[1],
    LABEL_ROLES[rolesByLabel[label]],
  ];
  return roles.find(role => role && PERIOD_ROLES.includes(role)) ?? null;
};

const asNumber = (value: any) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const columnLabel = (column: any) =>
  typeof column === 'object' ? column?.label : column;

const isCsvColumn = (label: string) =>
  label === CSV_FULLDESC_KEY || label === CSV_MKT_NAME_KEY;

// custom bar с двухуровневой осью: L1 - x_axis, L2 - stackDimension, серии - остальное
const customBarLimitKeys = (formData: any, columns: string[]): string[] => {
  const limitBy =
    formData.factLimitBy || formData.fact_limit_by || 'dimensions';
  const xAxis = columnLabel(formData.x_axis);
  const groupby = ensureIsArray(formData.groupby).map(columnLabel);
  const { stackDimension } = formData;
  const useGroup =
    Boolean(formData.stackByDimension) &&
    Boolean(stackDimension) &&
    [2, 3, 4].includes(groupby.length);
  if (!useGroup) {
    // без группировки график режет уровни как обычную ось
    if (limitBy === 'dimensions') {
      return columns.filter((label: string) => label !== xAxis);
    }
    return xAxis ? [xAxis] : columns;
  }
  if (limitBy === 'axis_level_2') return [stackDimension];
  if (limitBy === 'dimensions') {
    const stackColumns = [stackDimension, formData.stackDimensionSubstitute];
    return columns.filter(
      (label: string) => label !== xAxis && !stackColumns.includes(label),
    );
  }
  return xAxis ? [xAxis] : columns;
};

// измерение, по которому график режет Top-N
export const factLimitKeys = (formData: any, query: any): string[] => {
  const vizType = formData?.viz_type;
  if (vizType === 'custom_pivot_table') {
    return ensureIsArray(formData.groupbyRows).map(columnLabel);
  }
  if (vizType === 'pie') {
    return ensureIsArray(formData.groupby).map(columnLabel);
  }
  const columns = ensureIsArray(query?.columns)
    .map(columnLabel)
    .filter((label: string) => label && !isCsvColumn(label));
  if (vizType === 'table') {
    return columns;
  }
  if (vizType === 'bar-custom-stack') {
    return customBarLimitKeys(formData, columns);
  }
  const limitBy =
    formData.factLimitBy ||
    formData.fact_limit_by ||
    (vizType === 'bar-custom-stack' ? 'dimensions' : 'axis');
  const xAxis = columnLabel(formData.x_axis);
  const series = columns.filter((label: string) => label !== xAxis);
  if (limitBy === 'dimensions') {
    return series;
  }
  return xAxis ? [xAxis] : series;
};

const PRODUCT_FIELDS = ['prod_tag', CSV_FULLDESC_KEY];
const MARKET_FIELDS = ['mkt_tag', CSV_MKT_NAME_KEY, 'per_name'];

// add_null_data сводной: нулевые строки как на графике, теги берём у соседей
export const addNullRows = (rows: any[], formData: any, stateForExcel: any) => {
  const [response] = applyNullDataToResponses(
    [{ data: rows }],
    formData,
    stateForExcel,
  );
  const added = response.data.slice(rows.length);
  if (!added.length) return rows;

  const productKey = columnLabel(formData.groupbyRows?.[0]) || 'prod_tag';
  const marketKey = columnLabel(formData.groupbyColumns?.[0]) || 'mkt_tag';
  const productDonor = new Map(rows.map(row => [row[productKey], row]));
  const marketDonor = new Map(rows.map(row => [row[marketKey], row]));
  const pick = (donor: any, fields: string[]) =>
    Object.fromEntries(fields.map(field => [field, donor?.[field]]));

  return [
    ...rows,
    ...added.map((row: any) => ({
      ...row,
      ...pick(productDonor.get(row[productKey]), PRODUCT_FIELDS),
      ...pick(marketDonor.get(row[marketKey]), MARKET_FIELDS),
      factType: undefined,
    })),
  ];
};

// настройки чарта на дашборде: showItems, sortColumns
const chartSetting = (formData: any) =>
  ensureIsArray(formData.customizeOptions?.customChartSettings).find(
    (item: any) =>
      item.sliceId === formData.slice_id && item.vizType === formData.viz_type,
  );

// хит-парад 5.4: тот же фильтр, что у графика (PivotTableChart)
export const applyHitParade = (
  rows: any[],
  noPeriodRows: any[],
  formData: any,
  labels100: { markets: any[]; products: any[] },
) => {
  if (formData?.viz_type !== 'custom_pivot_table') return rows;
  const showItems = chartSetting(formData)?.showItems || {};
  if (!showItems.showNewItems && !showItems.showHiddenItems) return rows;

  const metricNames = ensureIsArray(formData.metrics).map(columnLabel);
  const firstColumn = columnLabel(formData.groupbyColumns?.[0]);
  const toFind = formData.useForProducts
    ? labels100.products[0]
    : labels100.markets[0];
  // showNulls: график до фильтра подменяет пустые меры нулём
  const withNulls = (list: any[]) =>
    formData.showNulls
      ? list.map(row => ({
          ...row,
          ...Object.fromEntries(
            metricNames.map(name => [name, row[name] ? row[name] : 0]),
          ),
        }))
      : list;
  const data = withNulls(rows);
  return filterHitParadeRows(data, withNulls(noPeriodRows), {
    ...showItems,
    firstColumn,
    firstRow: columnLabel(formData.groupbyRows?.[0]),
    firstMetric: metricNames[0],
    secondMetric: metricNames[1] || metricNames[0],
    useTwoMetrics: formData.useTwoMetrics,
    market100: findMarket100(data, firstColumn, toFind),
  });
};

// Top-N как на графике
export const applyFactLimit = (rows: any[], formData: any, query: any) => {
  const limit = getFactLimit(formData);
  if (!limit || !rows.length) return rows;
  const keys = factLimitKeys(formData, query);
  const totalsRank = createTotalsMatcher({ formData })?.rank ?? null;
  return applyFactLimitsToPivotRows(
    rows,
    limit,
    keys,
    totalsRank ? (row: any) => totalsRank(keys.map(key => row[key])) : null,
  );
};

type SelectorItems = { items: Array<{ key: string; label: string }> };

const orderMap = (...lists: SelectorItems[]) => {
  const map = new Map<string, number>();
  lists.forEach(
    list =>
      list?.items?.forEach(({ key }) => {
        if (key && !map.has(key)) map.set(key, map.size);
      }),
  );
  return map;
};

const stripTag = (value: any) => asString(value)?.split(JOIN_SYMBOL)[0];

// порядок строк сводной как в Excel (excel/processors/custom_pivot_table.py)
export const applyPivotSort = (
  rows: any[],
  formData: any,
  selectedSelectors: Record<string, SelectorItems>,
  facts: CsvFact[],
) => {
  if (formData?.viz_type !== 'custom_pivot_table' || !rows.length) return rows;
  const rowKeys = ensureIsArray(formData.groupbyRows).map(columnLabel);
  const products = orderMap(
    selectedSelectors.products_100,
    selectedSelectors.products,
  );
  const markets = orderMap(
    selectedSelectors.markets_100,
    selectedSelectors.markets,
  );
  const rank = (map: Map<string, number>, key: any) =>
    map.get(asString(key) ?? '') ?? map.size;

  // 1. строки сводной и рынки внутри них - в порядке селекторов, 100% первыми
  const groups = new Map<string, any[]>();
  rows.forEach(row => {
    const key = JSON.stringify(rowKeys.map(label => row[label]));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  });
  const rowRank = (row: any) => [
    rank(products, row.prod_tag),
    rank(markets, row.mkt_tag),
  ];
  const byRank = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1];
  let ordered = [...groups.values()].map(group => {
    const sorted = [...group].sort((a, b) => byRank(rowRank(a), rowRank(b)));
    return { rows: sorted, rank: rowRank(sorted[0]) };
  });
  ordered.sort((a, b) => byRank(a.rank, b.rank));

  // 2. клик по заголовку (или сортировка графика по умолчанию): мера в колонке
  const sortColumns = ensureIsArray(chartSetting(formData)?.sortColumns);
  // значение меры в колонке сортировки; пустая ячейка - 0, как fill_value=0 в Excel
  const cellsOf = (sort: any) => {
    const fact = facts.find(item => item.keys.includes(sort.column));
    const keys = fact?.keys || [sort.column];
    return ordered.map(group => {
      const matches = group.rows.filter(
        row => stripTag(row[sort.columnName]) === stripTag(sort.columnValue),
      );
      const value = matches.length
        ? keys.map(key => matches[0][key]).find(v => v !== undefined)
        : null;
      return { value: asNumber(value) ?? 0, ambiguous: matches.length > 1 };
    });
  };
  const sorts = sortColumns
    .filter(
      (sort: any) =>
        ['asc', 'desc'].includes(String(sort?.order).toLowerCase()) &&
        sort.columnName,
    )
    .map((sort: any) => ({
      asc: String(sort.order).toLowerCase() === 'asc',
      cells: cellsOf(sort),
    }))
    // как _is_single_column: колонка должна быть одна
    .filter(({ cells }) => !cells.some(cell => cell.ambiguous));
  if (sorts.length) {
    const indexed = ordered.map((group, position) => ({ group, position }));
    const showItems = chartSetting(formData)?.showItems || {};
    // 3. pinFirstRow: первая строка остаётся на месте
    const pinned =
      formData.pinFirstRow &&
      !(showItems.showNewItems || showItems.showHiddenItems)
        ? indexed.slice(0, 1)
        : [];
    const rest = indexed.slice(pinned.length);
    rest.sort((a, b) =>
      sorts.reduce((result, { asc, cells }) => {
        if (result) return result;
        const diff = cells[a.position].value - cells[b.position].value;
        return asc ? diff : -diff;
      }, 0),
    );
    ordered = [...pinned, ...rest].map(({ group }) => group);
  }
  return ordered.flatMap(group => group.rows);
};

// у базовых продуктов prod_tag - имя-комбинация, а не тег: в CSV не пишем
export const basicProductTags = (selectors: any = {}) =>
  new Set(
    ['product', 'productAll']
      .flatMap(name => ensureIsArray(selectors[name]?.selectedOptions))
      .filter((option: any) => option?.productMode === 'basic')
      .map(getProductDataTag)
      .filter(Boolean),
  );

// периоды по времени внутри рынка и продукта: "W 2026 39" сортируется строкой;
// имена агрегированных периодов (MAT-1) не из списка - в конец, в своём порядке
export const applyPeriodOrder = (
  rows: any[],
  selectedPeriod: any,
  periodOf: (row: any) => string | null,
) => {
  const { period, comparison_period, comparison_period_prev } =
    selectedPeriod || {};
  const known = new Set(
    [period, comparison_period, comparison_period_prev].flat().map(String),
  );
  // "~" больше любого кода периода
  const sortKey = (row: any) => {
    const name = periodOf(row) ?? '';
    return known.has(name) ? name : '~';
  };
  const groups = new Map<string, any[]>();
  rows.forEach(row => {
    const key = `${row.mkt_tag}|${row.prod_tag}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  });
  return [...groups.values()].flatMap(group =>
    group.sort((a, b) =>
      sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0,
    ),
  );
};

// второй запрос сводной (useTwoQueries) - для «новинок», не в CSV
export const pickQueryIndexes = (formData: any, resultsCount: number) =>
  formData?.viz_type === 'mixed_timeseries'
    ? Array.from({ length: resultsCount }, (_, index) => index)
    : [0];

export const collectFacts = (
  queries: any[],
  externalCodes: any[] = [],
): CsvFact[] => {
  const facts: CsvFact[] = [];
  const seen = new Set<string>();
  queries.forEach(query =>
    (query?.metrics || []).forEach((metric: any) => {
      if (typeof metric === 'object' && metric?.drop) return;
      const label = metric?.label || metric;
      const code = metric?.column?.column_name ?? null;
      // сначала по коду: sdesc_ru в справочнике не уникален
      const external =
        (code && externalCodes.find((item: any) => item.ext_code === code)) ||
        externalCodes.find((item: any) => item.sdesc_ru === label);
      const name = external?.sdesc_ru || label;
      const id = code || name;
      if (seen.has(id)) return;
      seen.add(id);
      facts.push({
        // ключ значения в values: подпись в справочнике не уникальна
        id: external?.ext_code ?? code ?? name,
        code: external?.ext_code ?? code,
        name,
        // calculateFacts пишет значение под sdesc_ru
        keys: [external?.sdesc_ru, label, code].filter(Boolean),
      });
    }),
  );
  return facts;
};

// имя сравнения (или сравнения-1) из маппинга по селекторам, а не из строк
const aggregatedComparisonName = (
  formData: any,
  result: any,
  stateForExcel: any,
  prev = false,
) => {
  if (!formData?.group_by_period || !stateForExcel?.selectors?.selectors) {
    return null;
  }
  const {
    comparisonPeriodMappingOption,
    comparisonPeriodPrevMappingOption,
    selectorComparisonPeriodOption,
  } = resolvePeriodMapping(
    formData,
    stateForExcel.customizeOptions?.periodNameMapping || [],
    stateForExcel.selectors.selectors,
  );
  return (
    asString(
      buildMappedPeriodName(
        prev
          ? comparisonPeriodPrevMappingOption
          : comparisonPeriodMappingOption,
        selectorComparisonPeriodOption?.label,
        prev
          ? result?.selected_period?.comparison_period_prev
          : result?.selected_period?.comparison_period,
      ),
    ) || null
  );
};

// списки для бэка: пара строке или диапазон
const comparisonContext = (
  result: any,
  selected: { value: string; type: string },
  formData: any,
) => {
  const {
    period = [],
    comparison_period: comparison = [],
    comparison_period_prev: comparisonPrev = [],
  } = result?.selected_period || {};
  return {
    aggregated: Boolean(formData?.group_by_period),
    kind: selected?.value ?? null,
    is_custom: selected?.type === 'Custom',
    period: period.map(String),
    comparison: comparison.map(String),
    // сравнение-1: строке сравнения график считает изменение к нему
    use_prev: Boolean(formData?.use_comparison_period_prev),
    comparison_prev: (comparisonPrev || []).map(String),
  };
};

export default function buildCsvRawPayload({
  formData,
  results,
  queries,
  stateForExcel,
  dashboardId,
  fileName,
}: {
  formData: any;
  results: any[];
  queries: any[];
  stateForExcel: any;
  dashboardId: number;
  fileName: string;
}) {
  const indexes = pickQueryIndexes(formData, results.length);
  const externalCodes = stateForExcel?.customizeOptions?.externalCodes;
  const facts = collectFacts(
    indexes.map(index => queries[index]),
    externalCodes,
  );
  // все выбранные доп. характеристики продукта: уровни иерархии и плавающие
  const softChars: string[] = formData?.show_product_attribute_columns
    ? [
        ...ensureIsArray(formData?.additional_product_levels),
        ...ensureIsArray(formData?.additional_soft_chars),
      ]
    : [];

  const {
    selectedSelectors,
    selectedComparisonPeriod,
    selected100MarketLabels,
    selected100ProductLabels,
  } = extractSelectorValues(
    stateForExcel?.selectors || {},
    formData,
    stateForExcel?.customizeOptions || {},
  );
  // итог чарта: селектор дашборда или фиксированный период
  const comparisonActive =
    Boolean(selectedComparisonPeriod?.value) &&
    selectedComparisonPeriod.value !== 'No selector';

  // «Остальные» - расчёт графика, не выгружаем
  const rows = indexes.flatMap(index => {
    // имя периода лежит в колонке чарта, не в per_name
    const periodKey = findColLabel(queries[index] || {}).period;
    // у mixed у строки только факты своего запроса
    const queryFacts = collectFacts([queries[index]], externalCodes);
    const sorted = applyPivotSort(
      applyFactLimit(
        applyHitParade(
          addNullRows(results[index]?.rawRows || [], formData, stateForExcel),
          results[1]?.rawRows || [],
          formData,
          {
            markets: selected100MarketLabels,
            products: selected100ProductLabels,
          },
        ),
        formData,
        queries[index],
      ),
      formData,
      selectedSelectors,
      queryFacts,
    );
    const periodOf = (row: any) => cleanPeriod(row[periodKey] ?? row.per_name);
    const limited = applyPeriodOrder(
      sorted,
      results[index]?.selected_period,
      periodOf,
    );
    // подписи знают роли только агрегированных периодов (MAT, MAT-1)
    const rolesByLabel = formData?.group_by_period
      ? results[index]?.periodRoleByLabel || {}
      : {};
    return limited.map((row: any) => ({
      row,
      queryFacts,
      rolesByLabel,
      period: row[periodKey] ?? row.per_name,
    }));
  });

  const market100 = selectedSelectors.markets_100.items[0];
  const product100 = selectedSelectors.products_100.items[0];
  const basicTags = basicProductTags(stateForExcel?.selectors?.selectors);
  const productTag = (tag: any) =>
    basicTags.has(asString(tag) ?? '') ? null : asString(tag);

  return {
    dashboard_id: dashboardId,
    slice_id: formData?.slice_id,
    file_name: fileName,
    facts: facts.map(({ code, name }) => ({ code, name })),
    soft_chars: softChars,
    market_100: market100
      ? { tag: asString(market100.key), name: asString(market100.label) }
      : null,
    product_100: product100
      ? {
          tag: productTag(product100.key),
          fulldesc: asString(product100.label),
        }
      : null,
    comparison_period: comparisonActive
      ? aggregatedComparisonName(formData, results[0], stateForExcel)
      : null,
    comparison_period_prev:
      comparisonActive && formData?.use_comparison_period_prev
        ? aggregatedComparisonName(formData, results[0], stateForExcel, true)
        : null,
    comparison: comparisonActive
      ? comparisonContext(
          results[indexes[0]],
          selectedComparisonPeriod,
          formData,
        )
      : null,
    rows: rows.map(({ row, queryFacts, period, rolesByLabel }) => ({
      mkt_tag: asString(row.mkt_tag),
      mkt_name: asString(row[CSV_MKT_NAME_KEY]),
      prod_tag: productTag(row.prod_tag),
      fulldesc: asString(row[CSV_FULLDESC_KEY]),
      per_name: cleanPeriod(period),
      period_role: periodRole(row, period, rolesByLabel),
      chars: Object.fromEntries(
        softChars.map(name => [name, asString(row[name])]),
      ),
      values: Object.fromEntries(
        queryFacts.map(fact => [
          fact.id,
          asNumber(fact.keys.map(key => row[key]).find(v => v !== undefined)),
        ]),
      ),
    })),
  };
}
