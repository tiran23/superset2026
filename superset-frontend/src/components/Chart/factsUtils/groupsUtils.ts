import { t } from '@superset-ui/core';
import { CoordinateKeys } from './types';
import { calculateColumnsValues, calculateFacts } from './dataHelper';

export const groupsApplier = (
  data: any,
  formData: any,
  state: any,
  coordinateKeys: CoordinateKeys,
  facts: any = [],
  groupByCols: string[] = [],
  currentQuery: any,
  query: any,
  segmentGroupedData: { data: any; query: any } = { data: [], query: {} },
) => {
  const groupOptions = state?.customizeOptions?.productGroupOptions;
  const { product, market, period, fulldesc } = coordinateKeys;
  const GROUP_NAME = 'fact_group_name_id';
  const fact = groupOptions.externalCodeToGroup?.sdesc_ru;
  const { groups = [] } = groupOptions;
  const factTableGroupBy = formData?.fact_table_group_by || [];
  const useFactTableGroupBy = formData?.use_fact_table_group_by;
  const useGroupOnPeriods = formData?.group_by_period;
  const { selected_period = {} } = query;
  const {
    period: currentPeriod = [],
    comparison_period: currentComparisonPeriod = [],
    comparison_period_prev: currentComparisonPeriodPrev = [],
  } = selected_period;

  if (!fact || !data.length) return { data };
  // формируем массив условий мин макс значений групп
  const groupMinMaxValues = groups
    .filter((group: any) => group.active)
    .map((group: any, index: number, array: any[]) => ({
      min: array[index - 1]?.lessThen || 0,
      max: index + 1 === array.length ? undefined : group.lessThen,
      name: group.name,
    }));

  // Оптимизация: создаем функцию для быстрого определения группы по значению факта
  const getGroupNameByFactValue = (factValue: number | null | undefined) => {
    if (factValue === null || factValue === undefined) return undefined;
    // Ищем первую группу, в диапазон которой попадает значение
    const foundGroup = groupMinMaxValues.find(
      (group: any) =>
        factValue >= group.min &&
        (group.max === undefined || factValue < group.max),
    );
    return foundGroup?.name;
  };

  // рассчитываем факты для копии данных и добавляем в них имя группировки в соответствии с заданным фактом

  const preparedData = !useGroupOnPeriods
    ? calculateColumnsValues(
        segmentGroupedData.data,
        formData,
        segmentGroupedData.query,
        coordinateKeys,
        facts,
        state,
      ).data
    : data.map((item: any) => ({ ...item }));

  const mappedDataForGroups = calculateFacts(
    preparedData,
    facts,
    state,
    formData.show_null_facts,
  ).map((item: any) => ({
    ...item,
    [GROUP_NAME]: getGroupNameByFactValue(item[fact]),
  }));

  const totalValue = formData.add_info_column
    ? mappedDataForGroups?.find(el => !el.needToDrop)?.[
        currentQuery?.metrics?.find(m => m.group_total)?.label
      ]
    : null;

  // Оптимизация: создаем Map для быстрого поиска по координатам O(1) вместо O(n)
  const mappedDataMap = new Map<string, any>();
  mappedDataForGroups.forEach((item: any) => {
    const key = `${item[product]}|||${item[market]}|||${item[period]}`;
    mappedDataMap.set(key, item);
  });
  // создаем мапу для быстрого поиска по ключу донора
  const donorMap = new Map<string, string>();
  // в исходном массиве данных заменяем фулдеск на название группировки
  const appliedGroupsData = data
    .map((item: any) => {
      const finalPeriod = useGroupOnPeriods
        ? item[period]
        : currentPeriod.includes(item[period])
          ? 'period'
          : currentComparisonPeriod.includes(item[period])
            ? 'comparison_period'
            : currentComparisonPeriodPrev.includes(item[period])
              ? 'comparison_period_prev'
              : item[period];
      const lookupKey = `${item[product]}|||${item[market]}|||${finalPeriod}`;
      const mappedItem = mappedDataMap.get(lookupKey);

      if (mappedItem?.donor) {
        donorMap.set(mappedItem.donor, mappedItem?.[GROUP_NAME]);
      }
      return {
        ...item,
        [fulldesc]:
          mappedItem?.[GROUP_NAME] || groups[0]?.name || item[fulldesc],
      };
    })
    .filter((item: any) => !item.needToDrop);

  // зануляем строки имеющие признак добавленных данных
  appliedGroupsData.forEach((item: any) => {
    if (item[coordinateKeys.addedDataIndefier]) {
      const keysToNull = Array.isArray(item[coordinateKeys.addedDataIndefier])
        ? item[coordinateKeys.addedDataIndefier]
        : [];
      keysToNull.forEach((key: string) => {
        item[key] = 0;
      });
      // если мы понимем что это новый элемент, то заменяем значение группировки на значение группировки донора
      const period =
        item[coordinateKeys.period] === t('Comparison Period')
          ? 'comparison_period'
          : item[coordinateKeys.period] === t('Period')
            ? 'period'
            : item[coordinateKeys.period] === t('Comparison Period - 1')
              ? 'comparison_period_prev'
              : item[coordinateKeys.period];
      const product = item[coordinateKeys.product];
      const market = item[coordinateKeys.market];
      const donorKey = `${product}|||${market}|||${period}`;
      if (donorMap.has(donorKey)) {
        item[fulldesc] = donorMap.get(donorKey) || item[fulldesc];
      }
      // Object.keys(item).forEach((key: string) => {
      //   if (
      //     key.includes(coordinateKeys.periodTypes.current) ||
      //     key.includes(coordinateKeys.periodTypes.previous)
      //   ) {
      //     item[key] = 0;
      //   }
      // });
    }
  });

  if (!useFactTableGroupBy) return { data: appliedGroupsData, totalValue };

  // группируем данные по заданным столбцам
  return {
    data: groupData(appliedGroupsData, factTableGroupBy, [
      // coordinateKeys.totalMarket,
      coordinateKeys.totalProduct,
      coordinateKeys.totalProductTotalMarket,
    ]),
    totalValue,
  };

  // return applyGroups(data, groupOptions, state, formData, coordinateKeys);
  // return newJson;
};

// const applyGroups = (
//   data: DataRecord[],
//   options: ProductGroupOption,
//   state: any,
//   formData: any,
//   coordinateKeys: CoordinateKeys,
// ) => {
//   const metrics = formData?.metric ? [formData?.metric] : formData?.metrics;

//   const usePeriod =
//     formData?.use_group_on_periods ||
//     localStorage.getItem('group_use_period') ||
//     false;

//   if (!options) return data;
//   if (!options.groupEnabled) return data;

//   const fact =
//     // state.customizeOptions.externalCodes.find(
//     //   e => e.ext_code === formData?.group_metric_selector,
//     // )?.sdesc_ru ||
//     // formData?.group_metric_selector ||
//     options.externalCodeToGroup?.sdesc_ru ||
//     // localStorage.getItem('group_fact_name') ||
//     '';

//   if (!fact) return data;

//   const productName =
//     coordinateKeys.product || localStorage.getItem('group_productName');

//   if (usePeriod) {
//     const periodMap = [...new Set(data.map(r => r[coordinateKeys.period]))];
//     if (periodMap.length === 0)
//       return getMatchedGroups(
//         data,
//         options,
//         fact,
//         productName,
//         metrics,
//         formData,
//       );

//     const periodGroupedData = periodMap.map(period => {
//       const filteredData = data.filter(
//         r => r[coordinateKeys.period] === period,
//       );
//       return getMatchedGroups(
//         filteredData,
//         options,
//         fact,
//         productName,
//         metrics,
//         formData,
//       );
//     });

//     return periodGroupedData.flat();
//   }

//   return getMatchedGroups(data, options, fact, productName, metrics, formData);
// };

// const getMatchedGroups = (
//   data: DataRecord[],
//   options: ProductGroupOption,
//   fact: string,
//   productName: string,
//   metrics: any[] = [],
//   formData: any,
// ) => {
//   const groupGroupsValues = formData?.group_groups_values || false;
//   if (groupGroupsValues) {
//     return options.groups
//       .filter(g => g.active)
//       .map((group, ind, arr) => {
//         const minValue = arr[ind - 1]?.lessThen || 0;
//         const maxValue = ind + 1 === arr.length ? undefined : arr[ind].lessThen;

//         const filtered = data.filter(
//           r =>
//             (r[fact] || 0) >= minValue &&
//             (maxValue ? (r[fact] || 0) < maxValue : true),
//         );

//         return { ...group, data: filtered };
//       })
//       .map(el => {
//         const result = {};
//         const firstElement = el.data[0];
//         if (!firstElement) return undefined;
//         const showGroupsValues = formData?.show_groups_values || false;
//         const groupsValuesName =
//           formData?.groups_values_name || 'Значения групп';
//         if (showGroupsValues) {
//           result[groupsValuesName] = el.lessThen;
//         }
//         Object.entries(firstElement).forEach(([key, value]) => {
//           if (key === productName) {
//             result[key] = el.name;
//           } else {
//             const values = el.data.map(r => r[key]);
//             const isNubmers = values
//               .filter(Boolean)
//               .every(v => typeof v === 'number');
//             if (isNubmers) {
//               const foundMetric = metrics.find(m => m.label === key)?.aggregate;
//               if (foundMetric === 'SUM') {
//                 result[key] = values.reduce(
//                   (pv, cv) => Number(pv) + Number(Number.isNaN(cv) ? 0 : cv),
//                   0,
//                 );
//               } else if (foundMetric === 'AVG') {
//                 result[key] =
//                   values.reduce(
//                     (pv, cv) => Number(pv) + Number(Number.isNaN(cv) ? 0 : cv),
//                     0,
//                   ) / values.length;
//               } else if (foundMetric === 'MIN') {
//                 result[key] = Math.min(...values.filter(Boolean));
//               } else if (foundMetric === 'MAX') {
//                 result[key] = Math.max(...values.filter(Boolean));
//               } else if (foundMetric === 'COUNT') {
//                 result[key] = values.length;
//               } else if (foundMetric === 'COUNT_DISTINCT') {
//                 result[key] = new Set(values).size;
//               } else {
//                 result[key] = values.reduce(
//                   (pv, cv) => Number(pv) + Number(Number.isNaN(cv) ? 0 : cv),
//                   0,
//                 );
//               }
//             } else {
//               result[key] = Array.from(new Set(values)).join(', ');
//             }
//           }
//         });
//         return result;
//       })
//       .filter(el => el !== undefined);
//   }

//   return data.map(r => {
//     const value = r[fact] || 0;
//     const groupMinValue =
//       Math.min(
//         ...options.groups
//           .filter(g => g.active)
//           .filter(g => +value < +(g.lessThen || 0))
//           .map(g => +(g.lessThen || 0)),
//       ) || 0;
//     const foundGroup = options.groups.find(
//       g => g.lessThen?.toString() === groupMinValue.toString(),
//     );
//     const newFoundGroup = options.groups
//       .filter(g => g.active)
//       .find((g, ind, arr) => {
//         const minValue = arr[ind - 1]?.lessThen || 0;
//         const maxValue = g.lessThen || 0;
//         const isLast = ind + 1 === arr.length;

//         return +value >= minValue && (isLast ? true : +value < maxValue);
//       });

//     if (newFoundGroup) {
//       return { ...r, [productName]: newFoundGroup.name };
//     }

//     return { ...r, [productName]: r[productName] };
//   });
// };

const groupData = (
  data: any[],
  groupByColumns: string[],
  noIncludePrefixes: string[] = [],
) => {
  if (!Array.isArray(data) || data.length === 0) return [];

  // Помощник: определяет есть ли у ключа нужный префикс (ищет в любой части строки)
  const hasPrefix = (key: string) =>
    noIncludePrefixes.some(prefix => key.includes(prefix));

  // Группируем по нужным полям (без for...of)
  const groupMap = new Map<string, any[]>();
  data.forEach(row => {
    const key = groupByColumns.map(col => String(row[col])).join('|||');
    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(row);
  });

  // Обрабатываем каждую группу (без for...of)
  const result: any[] = [];
  Array.from(groupMap.values()).forEach(rows => {
    const aggregated: any = {};
    groupByColumns.forEach(col => {
      aggregated[col] = rows[0][col];
    });
    // собираем все ключи, присутствующие хотя бы в 1 объекте
    const allKeys = Array.from(new Set(rows.flatMap(r => Object.keys(r))));
    allKeys.forEach(key => {
      if (groupByColumns.includes(key)) return;
      if (hasPrefix(key)) {
        // Тоталы (_TP, _TP_TM) одинаковы внутри группы и не суммируются.
        // У добавленных строк ключ заранее зануляется, поэтому rows[0]
        // может быть 0 при том, что у остальных строк лежит общий тотал.
        const sharedRow = rows.find(row => row[key]);
        aggregated[key] = sharedRow ? sharedRow[key] : rows[0][key];
        return;
      }
      const values = rows
        .map(r => r[key])
        .filter(v => v !== undefined && v !== null);
      if (values.length === 0) return;
      const isAllNumbers = values.every(v => typeof v === 'number');
      if (isAllNumbers) {
        aggregated[key] = values.reduce((sum, v) => sum + v, 0);
      } else {
        aggregated[key] = [...new Set(values.map(String))].join('|');
      }
    });
    result.push(aggregated);
  });

  return result;
};
