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
import { flatMapDeep } from 'lodash';
import { FormInstance } from 'src/components';
import React from 'react';
import { CustomControlItem, Dataset } from '@superset-ui/chart-controls';
import { Column, ensureIsArray, GenericDataType } from '@superset-ui/core';
import { DatasourcesState, ChartsState } from 'src/dashboard/types';
import { RootState } from 'src/dashboard/reducers/types';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { FILTER_SUPPORTED_TYPES } from './constants';

const FILTERS_FIELD_NAME = 'filters';

export const useForceUpdate = (isActive = true) => {
  const [, updateState] = React.useState({});
  return React.useCallback(() => {
    if (isActive) {
      updateState({});
    }
  }, [isActive]);
};

export const setNativeFilterFieldValues = (
  form: FormInstance,
  filterId: string,
  values: object,
) => {
  const formFilters = form.getFieldValue(FILTERS_FIELD_NAME) || {};
  form.setFields([
    {
      name: FILTERS_FIELD_NAME,
      value: {
        ...formFilters,
        [filterId]: {
          ...formFilters[filterId],
          ...values,
        },
      },
    },
  ]);
};

export const getControlItems = (
  controlConfig: { [key: string]: any } = {},
): CustomControlItem[] =>
  (flatMapDeep(controlConfig.controlPanelSections)?.reduce(
    (acc: any, { controlSetRows = [] }: any) => [
      ...acc,
      ...flatMapDeep(controlSetRows),
    ],
    [],
  ) as CustomControlItem[]) ?? [];

// TODO: add column_types field to Dataset
// We return true if column_types is undefined or empty as a precaution against backend failing to return column_types
export const hasTemporalColumns = (
  dataset: Dataset & { column_types: GenericDataType[] },
) => {
  const columnTypes = ensureIsArray(dataset?.column_types);
  return (
    columnTypes.length === 0 || columnTypes.includes(GenericDataType.Temporal)
  );
};

export const doesColumnMatchFilterType = (filterType: string, column: Column) =>
  !column.type_generic ||
  !(filterType in FILTER_SUPPORTED_TYPES) ||
  FILTER_SUPPORTED_TYPES[filterType]?.includes(column.type_generic);

export const mostUsedDataset = (
  datasets: DatasourcesState,
  charts: ChartsState,
) => {
  const map = new Map<string, number>();
  let mostUsedDataset = '';
  let maxCount = 0;

  Object.values(charts).forEach(chart => {
    const { form_data: formData } = chart;
    if (formData) {
      const { datasource } = formData;
      const count = (map.get(datasource) || 0) + 1;
      map.set(datasource, count);

      if (count > maxCount) {
        maxCount = count;
        mostUsedDataset = datasource;
      }
    }
  });

  return datasets[mostUsedDataset]?.id;
};

type SelectorsToGetValue =
  | 'market'
  | 'marketAll'
  | 'product'
  | 'productAll'
  | 'period'
  | 'comparisonPeriod';
type SelectorsToGetValues = SelectorsToGetValue[];

// рассчитываем множитель для ключей фактов (префиксы TP, TM, TP_TM, CUR, COMP) и коэффициент множителя данных (сколько раз будет повторятся набор продуктов)
const calcMktPer = (
  selectorsToGet: SelectorsToGetValues,
  isGrouped: boolean,
  dropNulls: boolean,
  marketsCountAdd = 1,
  periodsCountAdd = 52,
  hasComparisonPeriodPrev = false,
) => {
  let marketsCount = 0;
  let periodsCount = 0;
  if (hasComparisonPeriodPrev) {
    periodsCount += 1;
  }
  let keysCount = 1;

  if (selectorsToGet.includes('marketAll')) {
    keysCount += 1;
    marketsCount += 1;
  }
  if (selectorsToGet.includes('productAll')) {
    keysCount += 1;
  }
  if (
    selectorsToGet.includes('marketAll') &&
    selectorsToGet.includes('productAll')
  ) {
    keysCount += 1;
  }
  if (selectorsToGet.includes('market')) marketsCount += marketsCountAdd;

  if (selectorsToGet.includes('period')) {
    periodsCount += isGrouped ? 1 : periodsCountAdd;
  }
  if (selectorsToGet.includes('comparisonPeriod')) {
    periodsCount += isGrouped ? 1 : periodsCountAdd;
    keysCount *= 2;
  }

  return {
    baseRowsCount: marketsCount * periodsCount,
    // пока что не используем dropNulls, так как он не в полной мере работает корректно
    // keysCount: dropNulls ? 1 : keysCount,
    keysCount,
  };
};

// удаляем скобки из текста формулы
const inQuotesReplace = (text: string) => {
  if (!text || typeof text !== 'string') {
    return text;
  }

  const openIdx = text.indexOf('(');
  const closeIdx = text.indexOf(')');

  // Если есть обе скобки и они в правильном порядке
  if (openIdx !== -1 && closeIdx !== -1 && openIdx < closeIdx) {
    return text.substring(openIdx + 1, closeIdx);
  }
  return text;
};

// извлекаем ключи из текста формулы рассчета фактов
export const extractKeys = (expr: string, { dedupe = true } = {}): string[] => {
  const matches = expr.match(/[A-Z][A-Z0-9_]*/g) ?? [];
  if (!dedupe) return matches;
  const seen = new Set<string>();
  return matches.filter(k => (seen.has(k) ? false : (seen.add(k), true)));
};

// извлекаем уникальные ключи базовых фактов из текста формулы рассчетных фактов
export const getInfoBaseFacts = (externalCodes: ExternalCode[]) => {
  function func(cols: string[]) {
    const formulas = cols
      .map(
        c =>
          externalCodes?.find(ext => ext.sdesc_ru === c || ext.ext_code === c)
            ?.calc_rule_sql_parsed,
      )
      .filter(Boolean);

    const formulaBaseFacts = [
      ...new Set(
        formulas
          .map(f => extractKeys(f))
          .flat()
          .map(s => s.split('_CUR')[0])
          .map(s => s.split('_COMP')[0]),
      ),
    ];
    return { formulas, formulaBaseFacts };
  }
  return func;
};

type Matrix = string[][][];

// находим максимальное количество уникальных пересечений ключей базовых фактов в наборе подстановок фактов
function getMaxUniqueKeys(matrix: Matrix): number {
  let maxCount = 0;

  function dfs(rowIndex: number, acc: Set<string>) {
    if (rowIndex === matrix.length) {
      maxCount = Math.max(maxCount, acc.size);
      return;
    }

    for (const cell of matrix[rowIndex]) {
      const next = new Set(acc);
      for (const key of cell) next.add(key);
      dfs(rowIndex + 1, next);
    }
  }

  dfs(0, new Set());
  return maxCount;
}

export const calculateRecomendataion = (
  state: any,
  marketsCount: number,
  periodsCount: number,
  forceGroupedCalculations = false,
) => {
  if (!state) return { minProductsCount: 0 };

  const { charts, customizeOptions, selectors, facts } = state;
  const activeSelectors: SelectorsToGetValues = (
    Object.entries(selectors?.selectors || {}) as [string, any][]
  )
    .map(([selectorLabel, selector]) =>
      selector?.isActive ? (selectorLabel as SelectorsToGetValue) : undefined,
    )
    .filter((selectorLabel): selectorLabel is SelectorsToGetValue =>
      Boolean(selectorLabel),
    );

  const { externalCodes, productGroupOptions } = customizeOptions || {};
  const getBaseFactsByColumns = getInfoBaseFacts(externalCodes);
  const hasUngrouped = forceGroupedCalculations
    ? false
    : Object.entries(charts).some(
        ([, data]: [string, any]) => data?.form_data?.group_by_period === false,
      );

  // Поля form_data, в которых могут лежать метрики/колонки, влияющие на состав результата.
  const chartFieldsWithColumns = [
    'x',
    'y',
    'size',
    'metric',
    'metrics',
    'metrics_b',
    'percent_metrics',
    'dotted_x_axis',
    'dotted_y_axis',
    'groupby',
  ];

  // Базовые служебные колонки, присутствующие почти в каждом запросе фактов.
  const baseResultColumns = [
    'mkt_tag',
    'mkt_name',
    'per_name',
    'prod_tag',
    'fulldesc',
  ];

  const BASE_CELL_BYTES_SIZE = 35;
  const MAX_DATA_BYLES_SIZE = 524288000; // 400Mb

  const chartEstimations = Object.entries(charts).map(
    ([chartId, chartData]: [string, any]) => {
      // Колонки/метрики, добавленные конкретным чартом поверх базовых.
      const chartSpecificColumns: any[] = [];

      chartFieldsWithColumns.forEach(
        field =>
          chartData.form_data?.[field] &&
          chartSpecificColumns.push(chartData.form_data[field]),
      );

      const resultColumns = [
        ...new Set([
          ...baseResultColumns,
          ...chartSpecificColumns
            .flat()
            .map(c => (c.metrics ? c.metrics : c))
            .flat()
            .map(c => (c.label ? c.label : c))
            .filter(Boolean),
        ]),
      ].map(v => inQuotesReplace(v));

      const isGroupedByPeriod = chartData.form_data?.group_by_period;
      const shouldDropNulls = chartData.form_data?.drop_nulls;
      const hasComparisonPeriodPrev =
        chartData.form_data?.use_comparison_period_prev;

      // Оцениваем количество строк без учета product:
      // market/per selectors + режим группировки + drop_nulls.
      const { baseRowsCount, keysCount } = calcMktPer(
        activeSelectors,
        isGroupedByPeriod,
        shouldDropNulls,
        marketsCount,
        periodsCount,
        hasComparisonPeriodPrev,
      );

      // для 6.3 дашборда с группировками
      if (selectors.groupsEnabled) {
        const totalFactMapping = {
          PU_TP_TM: ['PU_IND_TM', 'PU_TM'],
          PE_TP_TM: ['PE_IND_TM', 'PE_TM'],
        };

        const groupMetric = productGroupOptions?.externalCodeToGroup;

        const currentTotalMetric = externalCodes.find(
          (code: any) =>
            code.ext_code ===
            (Object.entries(totalFactMapping).find(([, value]) =>
              value.includes(groupMetric?.ext_code),
            )?.[0] || 'PU_TP_TM'),
        );
        resultColumns.push(currentTotalMetric?.ext_code);
        resultColumns.push(groupMetric?.ext_code);
      }

      const chartFactsSwaps = facts?.chartSwaps?.find(
        (swap: any) => swap.sliceId === chartId.toString(),
      );

      // totalBaseFacts = сколько уникальных базовых fact-ключей реально попадет в выборку.
      // excludedColumnsFromParentFacts = родительские колонки из swaps, которые заменяются значениями swap.
      let totalBaseFacts = 0;
      const excludedColumnsFromParentFacts: string[] = [];

      if (chartFactsSwaps) {
        const swapVariantsBaseFacts = chartFactsSwaps.swaps.map((swap: any) => {
          if (swap.group) {
            return [swap.defaultValue, ...swap.swapValues].map(
              sv =>
                getBaseFactsByColumns(sv.swapCols.map((s: any) => s.columnName))
                  .formulaBaseFacts,
            );
          }
          return [
            getBaseFactsByColumns([swap.parentCol.columnName]).formulaBaseFacts,
            ...swap.swapValues.map(
              (s: any) =>
                getBaseFactsByColumns([s.columnName]).formulaBaseFacts,
            ),
          ];
        });

        // Берем максимально "тяжелую" комбинацию подстановок по уникальным базовым фактам.
        const maxSwapBaseFactsCount = getMaxUniqueKeys(swapVariantsBaseFacts);
        totalBaseFacts += maxSwapBaseFactsCount;
        chartFactsSwaps.swaps.map((swap: any) =>
          excludedColumnsFromParentFacts.push(swap.parentCol.columnName),
        );
      }

      const colsWithoutFacts = resultColumns.filter(
        c => !excludedColumnsFromParentFacts.includes(c),
      );

      const { formulas, formulaBaseFacts } =
        getBaseFactsByColumns(colsWithoutFacts);

      totalBaseFacts += formulaBaseFacts.length;

      // добавляем 50% замедления расчета при drop_nulls (нужно для корректоного функционирования бэка)
      const dropNullsSlowCoef = shouldDropNulls ? 2 : 1;

      const rowKeyCount =
        (keysCount / dropNullsSlowCoef) * totalBaseFacts +
        // если dropNulls, то добавляем только "mkt_tag" "mkt_name" "per_name" "prod_tag" "fulldesc" так как ключи фактов будут выброшены
        (shouldDropNulls ? colsWithoutFacts.length : resultColumns.length);

      // Оценка верхней границы количества строк по лимиту размера данных.
      const rowSize = rowKeyCount * BASE_CELL_BYTES_SIZE;
      const maxRows = Math.floor(MAX_DATA_BYLES_SIZE / rowSize);

      let queriesCount = 1;

      if (
        (chartData.form_data?.viz_type === 'custom_pivot_table' &&
          chartData.form_data?.useTwoQueries) ||
        chartData.form_data?.viz_type === 'echarts_timeseries_bar_multiple'
      ) {
        queriesCount += 1;
      }
      if (selectors.groupsEnabled && !isGroupedByPeriod) {
        queriesCount += 1 / 52;
      }

      const maxProducts = maxRows / baseRowsCount / queriesCount;

      return {
        id: chartId,
        maxProducts,
        baseRowsCount,
        keysCount,
        formulaBaseFacts,
        formulas,
        resCols: resultColumns,
        addCols: chartSpecificColumns,
        isGrouped: isGroupedByPeriod,
        selectorsToGet: activeSelectors,
        rowKeyCount,
        maxRows,
        queriesCount: queriesCount.toFixed(4),
      };
    },
  );

  const minProductsCount = Math.floor(
    Math.min(...chartEstimations.map(r => r?.maxProducts || 0)),
  );

  // TODO: более точно считать размер ячеек

  return {
    minProductsCount,
    resultTableSize: chartEstimations.filter(Boolean),
    charts,
    externalCodes,
    hasUngrouped,
  };
};
