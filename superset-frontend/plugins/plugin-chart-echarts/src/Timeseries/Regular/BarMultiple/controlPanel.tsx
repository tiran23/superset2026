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
import React from 'react';
import shortid from 'shortid';
import {
  ChartDataResponseResult,
  ensureIsArray,
  getColumnLabel,
  getMetricLabel,
  QueryFormColumn,
  QueryFormMetric,
  t,
  validateNonEmpty,
} from '@superset-ui/core';
import {
  ControlPanelConfig,
  ControlPanelState,
  ControlPanelsContainerProps,
  ControlSetRow,
  ControlState,
  ControlStateMapping,
  ControlSubSectionHeader,
  D3_TIME_FORMAT_DOCS,
  formatSelectOptions,
  getStandardizedControls,
  isDataset,
  sections,
  sharedControls,
  xAxisForceCategoricalControl,
  contributionModeControl,
  isTemporalColumn,
} from '@superset-ui/chart-controls';
import {
  hideHeader,
  headerRowLimit,
  subheaderRowLimit,
  legendSection,
  minorTicks,
  richTooltipSection,
  seriesOrderSection,
  showHeaderComparisonPeriod,
  headerPeriodSource,
  headerPeriodMappingMode,
  showHeaderMetrics,
  showHeaderMarket,
  showHeader100Market,
  showHeaderProduct,
  showHeader100Product,
  showHeaderPeriod,
  showValueSection,
  truncateXAxis,
  xAxisBounds,
  xAxisLabelRotation,
} from '../../../controls';

import { OrientationType } from '../../types';
import {
  DEFAULT_FORM_DATA,
  TIME_SERIES_DESCRIPTION_TEXT,
} from '../../constants';

const {
  logAxis,
  minorSplitLine,
  truncateYAxis,
  yAxisBounds,
  zoomable,
  orientation,
} = DEFAULT_FORM_DATA;

function createAxisTitleControl(axis: 'x' | 'y'): ControlSetRow[] {
  const isXAxis = axis === 'x';
  const isVertical = (controls: ControlStateMapping) =>
    Boolean(controls?.orientation.value === OrientationType.Vertical);
  const isHorizontal = (controls: ControlStateMapping) =>
    Boolean(controls?.orientation.value === OrientationType.Horizontal);
  return [
    [
      {
        name: 'x_axis_show',
        config: {
          type: 'CheckboxControl',
          label: t('Show Axis'),
          default: true,
          renderTrigger: true,
          description: t('Show X Axis'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'xAxisLabelMaxLength',
        config: {
          type: 'TextControl',
          label: t('Axis Label Max Length'),
          renderTrigger: true,
          default: 0,
          isInt: true,
          description: t(
            'Maximum length for X axis labels. Set to 0 for no limit. Labels longer than this will be truncated with "..."',
          ),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'x_axis_title',
        config: {
          type: 'TextControl',
          label: t('Axis Title'),
          renderTrigger: true,
          default: '',
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'x_axis_title_margin',
        config: {
          type: 'SelectControl',
          freeForm: true,
          clearable: true,
          label: t('AXIS TITLE MARGIN'),
          renderTrigger: true,
          default: sections.TITLE_MARGIN_OPTIONS[0],
          choices: formatSelectOptions(sections.TITLE_MARGIN_OPTIONS),
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'y_axis_show',
        config: {
          type: 'CheckboxControl',
          label: t('Show Axis'),
          default: true,
          renderTrigger: true,
          description: t('Show Y Axis'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'y_axis_title',
        config: {
          type: 'TextControl',
          label: t('Axis Title'),
          renderTrigger: true,
          default: '',
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'yAxisLabelMaxLength',
        config: {
          type: 'TextControl',
          label: t('Axis Label Max Length'),
          renderTrigger: true,
          default: 0,
          isInt: true,
          description: t(
            'Maximum length for Y axis labels. Set to 0 for no limit. Labels longer than this will be truncated with "..."',
          ),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'y_axis_title_margin',
        config: {
          type: 'SelectControl',
          freeForm: true,
          clearable: true,
          label: t('AXIS TITLE MARGIN'),
          renderTrigger: true,
          default: sections.TITLE_MARGIN_OPTIONS[1],
          choices: formatSelectOptions(sections.TITLE_MARGIN_OPTIONS),
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'y_axis_title_position',
        config: {
          type: 'SelectControl',
          freeForm: true,
          clearable: false,
          label: t('AXIS TITLE POSITION'),
          renderTrigger: true,
          default: sections.TITLE_POSITION_OPTIONS[0][0],
          choices: sections.TITLE_POSITION_OPTIONS,
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
  ];
}

function createAxisControl(axis: 'x' | 'y'): ControlSetRow[] {
  const isXAxis = axis === 'x';
  const isVertical = (controls: ControlStateMapping) =>
    Boolean(controls?.orientation.value === OrientationType.Vertical);
  const isHorizontal = (controls: ControlStateMapping) =>
    Boolean(controls?.orientation.value === OrientationType.Horizontal);
  return [
    [
      {
        name: 'x_axis_time_format',
        config: {
          ...sharedControls.x_axis_time_format,
          default: 'smart_date',
          description: `${D3_TIME_FORMAT_DOCS}. ${TIME_SERIES_DESCRIPTION_TEXT}`,
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: xAxisLabelRotation.name,
        config: {
          ...xAxisLabelRotation.config,
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'y_axis_format',
        config: {
          ...sharedControls.y_axis_format,
          label: t('Axis Format'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    ['currency_format'],
    [
      {
        name: 'logAxis',
        config: {
          type: 'CheckboxControl',
          label: t('Logarithmic axis'),
          renderTrigger: true,
          default: logAxis,
          description: t('Logarithmic axis'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'minorSplitLine',
        config: {
          type: 'CheckboxControl',
          label: t('Minor Split Line'),
          renderTrigger: true,
          default: minorSplitLine,
          description: t('Draw split lines for minor axis ticks'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'truncateYAxis',
        config: {
          type: 'CheckboxControl',
          label: t('Truncate Axis'),
          default: truncateYAxis,
          renderTrigger: true,
          description: t('It’s not recommended to truncate axis in Bar chart.'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
          resetOnHide: false,
        },
      },
    ],
    [
      {
        name: 'y_axis_bounds',
        config: {
          type: 'BoundsControl',
          label: t('Axis Bounds'),
          renderTrigger: true,
          default: yAxisBounds,
          description: t(
            'Bounds for the axis. When left empty, the bounds are ' +
              'dynamically defined based on the min/max of the data. Note that ' +
              "this feature will only expand the axis range. It won't " +
              "narrow the data's extent.",
          ),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            Boolean(controls?.truncateYAxis?.value) &&
            (isXAxis ? isHorizontal(controls) : isVertical(controls)),
          resetOnHide: false,
        },
      },
    ],
  ];
}

const config: ControlPanelConfig = {
  controlPanelSections: [
    {
      label: t('Query'),
      expanded: true,
      controlSetRows: [
        ['x_axis'],
        ['time_grain_sqla'],
        ['x_axis_substitute'],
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

                // Extract all metrics from all collections
                const metricsCollections = ensureIsArray(
                  controls?.metrics?.value,
                );
                const allMetrics: QueryFormMetric[] = [];
                metricsCollections.forEach((collection: any) => {
                  const collectionMetrics = ensureIsArray(
                    collection?.metrics || [],
                  );
                  allMetrics.push(...collectionMetrics);
                });

                const metrics = [
                  ...allMetrics,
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
                ensureIsArray(controls?.groupby?.value).length === 0,
            },
          },
        ],
        [
          {
            name: 'x_axis_sort_asc',
            config: {
              type: 'CheckboxControl',
              label: t('Sort Ascending'),
              default: true,
              description: t('Whether to sort ascending or descending'),
              visibility: ({ controls }: { controls: ControlStateMapping }) =>
                true,
            },
          },
        ],
        [
          {
            name: 'metrics',
            config: {
              type: 'CollectionControl',
              label: t('Metrics'),
              controlName: 'MetricCollectionItem',
              validators: [
                validateNonEmpty,
                (value: any) => {
                  if (value?.length && value?.length > 5) {
                    return t('Max 5 metric colletions allowed');
                  }
                  return false;
                },
              ],
              mapStateToProps: state => {
                const { datasource } = state;
                return {
                  columns: datasource?.columns || [],
                  savedMetrics: datasource?.metrics || [],
                  datasource,
                };
              },
              itemGenerator: () => ({
                key: shortid.generate(),
                metrics: [],
              }),
              keyAccessor: (item: any) => item.key,
              description: t(
                'Each item represents a separate bar chart grid. Add multiple metrics to each item.',
              ),
            },
          },
        ],
        ['groupby'],
        [contributionModeControl],
        ['adhoc_filters'],
        ['limit'],
        ['timeseries_limit_metric'],
        ['order_desc'],
        ['row_limit'],
        ['truncate_metric'],
        ['show_empty_columns'],
      ],
    },
    sections.advancedAnalyticsControls,
    sections.annotationsAndLayersControls,
    sections.forecastIntervalControls,
    {
      label: t('Chart Orientation'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'orientation',
            config: {
              type: 'RadioButtonControl',
              renderTrigger: true,
              label: t('Bar orientation'),
              default: orientation,
              options: [
                [OrientationType.Vertical, t('Vertical')],
                [OrientationType.Horizontal, t('Horizontal')],
              ],
              description: t('Orientation of bar chart'),
            },
          },
        ],
      ],
    },
    {
      label: t('Chart Title'),
      tabOverride: 'customize',
      expanded: true,
      controlSetRows: [
        [<ControlSubSectionHeader>{t('X Axis')}</ControlSubSectionHeader>],
        ...createAxisTitleControl('x'),
        [<ControlSubSectionHeader>{t('Y Axis')}</ControlSubSectionHeader>],
        ...createAxisTitleControl('y'),
      ],
    },
    {
      label: t('Header display settings'),
      expanded: true,
      controlSetRows: [
        [hideHeader],
        [headerRowLimit],
        [subheaderRowLimit],
        [showHeaderMetrics],
        [showHeaderMarket],
        [showHeader100Market],
        [showHeaderProduct],
        [showHeader100Product],
        [showHeaderPeriod],
        [showHeaderComparisonPeriod],
        [headerPeriodSource],
        [headerPeriodMappingMode],
      ],
    },
    {
      label: t('Chart Options'),
      expanded: true,
      controlSetRows: [
        ...seriesOrderSection,
        ['color_scheme'],
        // ['time_shift_color'],
        ...showValueSection,
        [minorTicks],
        [
          {
            name: 'zoomable',
            config: {
              type: 'CheckboxControl',
              label: t('Data Zoom'),
              default: zoomable,
              renderTrigger: true,
              description: t('Enable data zooming controls'),
            },
          },
        ],
        ...legendSection,
        [<ControlSubSectionHeader>{t('X Axis')}</ControlSubSectionHeader>],
        ...createAxisControl('x'),
        [<ControlSubSectionHeader>{t('Canvas Size')}</ControlSubSectionHeader>],
        [
          {
            name: 'canvasWidth',
            config: {
              type: 'TextControl',
              label: t('Canvas width (px)'),
              renderTrigger: true,
              default: 0,
              isInt: true,
              min: 100,
              description: t(
                'Fix chart canvas width; horizontal scroll appears if wider than container',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(
                  controls?.orientation?.value === OrientationType.Vertical,
                ),
              resetOnHide: false,
            },
          },
        ],
        [
          {
            name: 'canvasHeight',
            config: {
              type: 'TextControl',
              label: t('Canvas height (px)'),
              renderTrigger: true,
              default: 0,
              isInt: true,
              min: 100,
              description: t(
                'Fix chart canvas height; vertical scroll appears if taller than container',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(
                  controls?.orientation?.value === OrientationType.Horizontal,
                ),
              resetOnHide: false,
            },
          },
        ],
        [<ControlSubSectionHeader>{t('Pagination')}</ControlSubSectionHeader>],
        [
          {
            name: 'pageSize',
            config: {
              type: 'TextControl',
              label: t('Rows per page'),
              renderTrigger: true,
              default: 0,
              isInt: true,
              min: 0,
              description: t(
                "Show this many rows first and load the same amount with the 'Show more' button. 0 disables pagination. When enabled, canvas height is calculated from the number of rows.",
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(
                  controls?.orientation?.value === OrientationType.Horizontal,
                ),
              resetOnHide: false,
            },
          },
        ],
        [
          {
            name: 'rowHeight',
            config: {
              type: 'TextControl',
              label: t('Row height (px)'),
              renderTrigger: true,
              default: 32,
              isInt: true,
              min: 10,
              description: t(
                'Fixed height of one row (bar thickness) when pagination is enabled',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(
                  controls?.orientation?.value === OrientationType.Horizontal &&
                    Number(controls?.pageSize?.value) > 0,
                ),
              resetOnHide: false,
            },
          },
        ],
        [truncateXAxis],
        [xAxisBounds],
        ...richTooltipSection,
        [<ControlSubSectionHeader>{t('Y Axis')}</ControlSubSectionHeader>],
        ...createAxisControl('y'),
      ],
    },
    {
      label: t('Column Formatting'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'column_formatting',
            config: {
              type: 'NumberFormatConfigControl',
              label: t('Column Formatting'),
              description: t('Format columns as numbers, dates, or currency'),
              default: [],
              renderTrigger: true,
              shouldMapStateToProps() {
                return true;
              },
              mapStateToProps(explore, _, chart) {
                return {
                  metrics: explore?.controls?.metrics?.value,
                  queryResponse: chart?.queriesResponse as
                    | ChartDataResponseResult
                    | undefined,
                  x_axis: explore?.controls?.x_axis?.value,
                  groupby: explore?.controls?.groupby?.value,
                };
              },
            },
          },
        ],
      ],
    },
  ],
  formDataOverrides: formData => ({
    ...formData,
    metrics: getStandardizedControls().popAllMetrics(),
    groupby: getStandardizedControls().popAllColumns(),
  }),
};

export default config;
