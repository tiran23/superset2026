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
import {
  QueryFormColumn,
  QueryFormMetric,
  ensureIsArray,
  getColumnLabel,
  getMetricLabel,
  t,
} from '@superset-ui/core';
import {
  ControlPanelSectionConfig,
  ControlPanelState,
  ControlSetRow,
  ControlState,
  ControlStateMapping,
  isDataset,
} from '../types';
import {
  contributionModeControl,
  xAxisForceCategoricalControl,
  xAxisSortAscControl,
  xAxisSortControl,
  xAxisSortSeriesAscendingControl,
  xAxisSortSeriesControl,
} from '../shared-controls';
import { isTemporalColumn } from '../utils';
import { sortByFactControls } from './factsSettings';

const controlsWithoutXAxis: ControlSetRow[] = [
  ['metrics'],
  ['groupby'],
  [contributionModeControl],
  ['adhoc_filters'],
  ['limit'],
  ['timeseries_limit_metric'],
  ['order_desc'],
  ['row_limit'],
  ['truncate_metric'],
  ['show_empty_columns'],
];

export const echartsTimeSeriesQuery: ControlPanelSectionConfig = {
  label: t('Query'),
  expanded: true,
  controlSetRows: [['x_axis'], ['time_grain_sqla'], ...controlsWithoutXAxis],
};

export const echartsTimeSeriesQueryWithXAxisSort: ControlPanelSectionConfig = {
  label: t('Query'),
  expanded: true,
  controlSetRows: [
    ['x_axis'],
    ['time_grain_sqla'],
    [xAxisForceCategoricalControl],
    [xAxisSortControl],
    [xAxisSortAscControl],
    [xAxisSortSeriesControl],
    [xAxisSortSeriesAscendingControl],
    ...controlsWithoutXAxis,
  ],
};

export const echartsTimeSeriesQueryWithXAxisSortAndMultiSort: ControlPanelSectionConfig =
  {
    label: t('Query'),
    expanded: true,
    controlSetRows: [
      ['x_axis'],
      ['time_grain_sqla'],
      [xAxisForceCategoricalControl],
      [
        {
          name: 'x_axis_sort',
          config: {
            type: 'XAxisSortControl',
            label: (state: ControlPanelState) =>
              state.form_data?.orientation === 'horizontal'
                ? t('Y-Axis Sort By')
                : t('X-Axis Sort By'),
            description: t('Decides which column to sort the base axis by.'),
            shouldMapStateToProps: () => true,
            mapStateToProps: (
              state: ControlPanelState,
              controlState: ControlState,
            ) => {
              const { controls, datasource } = state;

              const isGrouped = !!ensureIsArray(controls?.groupby?.value)
                .length;
              const dataset = isDataset(datasource) ? datasource : undefined;
              const columns = [
                controls?.x_axis?.value as QueryFormColumn,
              ].filter(Boolean);
              const metrics = [
                ...ensureIsArray(controls?.metrics?.value as QueryFormMetric),
                controls?.timeseries_limit_metric?.value as QueryFormMetric,
              ].filter(Boolean);
              const metricLabels = [...new Set(metrics.map(getMetricLabel))];
              const options = [
                ...columns.map(column => {
                  const value = getColumnLabel(column);
                  return {
                    value,
                    label: dataset?.verbose_map?.[value] || value,
                  };
                }),
                ...(isGrouped
                  ? []
                  : metricLabels.map(value => ({
                      value,
                      label: dataset?.verbose_map?.[value] || value,
                    }))),
                {
                  value: 'selectors_sort',
                  label: t('Selectors sort'),
                },
              ];

              const shouldReset = !(
                typeof controlState.value === 'string' &&
                options
                  .map(option => option.value)
                  .includes(controlState.value) &&
                !isTemporalColumn(
                  getColumnLabel(controls?.x_axis?.value as QueryFormColumn),
                  controls?.datasource?.datasource,
                )
              );

              return {
                shouldReset,
                options,
              };
            },
            visibility: ({ controls }: { controls: ControlStateMapping }) =>
              !controls.use_sort_by_fact?.value,
          },
        },
      ],
      ...sortByFactControls,
      [
        {
          ...xAxisSortAscControl,
          config: {
            ...xAxisSortAscControl.config,
            visibility: ({ controls }: { controls: ControlStateMapping }) =>
              true,
          },
        },
      ],
      // [xAxisSortSeriesControl],
      // [xAxisSortSeriesAscendingControl],
      ...controlsWithoutXAxis,
    ],
  };
