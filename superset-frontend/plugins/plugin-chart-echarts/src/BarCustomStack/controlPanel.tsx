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

import {
  ControlPanelConfig,
  ControlPanelsContainerProps,
  ControlSetRow,
  ControlStateMapping,
  ControlSubSectionHeader,
  D3_TIME_FORMAT_DOCS,
  formatSelectOptions,
  getStandardizedControls,
  sections,
  sharedControls,
  SORT_SERIES_CHOICES,
} from '@superset-ui/chart-controls';
import { JsonArray, t } from '@superset-ui/core';
import {
  hideHeader,
  headerRowLimit,
  subheaderRowLimit,
  dynamicTotalHideControl,
  legendAdvancedSection,
  minorTicks,
  richTooltipSection,
  showHeaderComparisonPeriod,
  headerPeriodSource,
  headerPeriodMappingMode,
  showHeaderMarket,
  showHeader100Market,
  showHeaderMetrics,
  showHeaderPeriod,
  showValueSection,
  showHeaderProduct,
  showHeader100Product,
  showXAxisControl,
  showYAxisControl,
  truncateXAxis,
  xAxisBounds,
  xAxisLabelRotation,
  xAxisTruncateSection,
  yAxisTruncateSection,
  othersSection,
  hideXAxisLabelsControl,
} from '../controls';

import { OrientationType } from '../types';
import { DEFAULT_FORM_DATA, TIME_SERIES_DESCRIPTION_TEXT } from './constants';

const {
  logAxis,
  minorSplitLine,
  truncateYAxis,
  yAxisBounds,
  zoomable,
  orientation,
  stackByDimension,
  compactMarketGroups,
  showXaxis,
  showYaxis,
  sort_series_type,
  sort_series_ascending,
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
        name: 'x_axis_title',
        config: {
          type: 'TextControl',
          label: t('Axis Title'),
          renderTrigger: true,
          default: '',
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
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
          default: sections.TITLE_MARGIN_OPTIONS[0],
          choices: formatSelectOptions(sections.TITLE_MARGIN_OPTIONS),
          description: t('Changing this control takes effect instantly'),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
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
        },
      },
    ],
    [truncateXAxis],
    [xAxisBounds],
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
        },
      },
    ],
    [
      {
        name: 'dynamicYAxisMax',
        config: {
          type: 'CheckboxControl',
          label: t('Dynamic Axis Maximum'),
          default: false,
          renderTrigger: true,
          description: t(
            'Set the value axis maximum to the largest data value ' +
              '(stacked total for stacked charts) rounded up to the axis tick precision, ' +
              'instead of the next nice value. ' +
              'Has no effect when Axis Bounds maximum is set manually.',
          ),
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isHorizontal(controls) : isVertical(controls),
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
        },
      },
    ],
  ];
}

const config: ControlPanelConfig = {
  controlPanelSections: [
    {
      ...sections.echartsTimeSeriesQueryWithXAxisSort,
      controlSetRows: [
        ['x_axis_substitute'],
        ...sections.echartsTimeSeriesQueryWithXAxisSort.controlSetRows
          .map(sec => (sec.includes('metrics') ? ['metric'] : sec))
          .filter(el =>
            el[0]?.name ? el[0]?.name !== 'contributionMode' : true,
          ),
      ],
    },
    sections.advancedAnalyticsControls,
    sections.annotationsAndLayersControls,
    sections.forecastIntervalControls,

    {
      label: t('Chart Title'),
      tabOverride: 'customize',
      expanded: true,
      controlSetRows: [
        [<ControlSubSectionHeader>{t('X Axis')}</ControlSubSectionHeader>],
        ...createAxisTitleControl('x'),
        [
          {
            // not tooltipValueFormat: some saved charts already carry 'SMART_NUMBER' under that key
            name: 'tooltipNumberFormat',
            config: {
              ...sharedControls.y_axis_format,
              label: t('Tooltip value format'),
              // no default: control defaults are applied to saved charts on load and would change their tooltips
              default: undefined,
            },
          },
        ],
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
        [
          {
            name: 'stackByDimension',
            config: {
              type: 'CheckboxControl',
              label: t('Stack by dimension'),
              default: stackByDimension,
              renderTrigger: true,
              description: t(
                'Turn on to build a second X axis. Leave off to draw a regular bar with any number of dimensions.',
              ),
              visibility: ({ controls }) => {
                const arr = controls.groupby?.value;
                return Array.isArray(arr)
                  ? [1, 2, 3, 4].includes(arr.length)
                  : false;
              },
            },
          },
        ],
        [
          {
            name: 'stackDimension',
            config: {
              type: 'SelectControl',
              label: t('Dimension to stack by substitute'),
              visibility: ({ controls }) => {
                const arr = controls.groupby?.value;
                return Array.isArray(arr)
                  ? [1, 2, 3, 4].includes(arr.length) &&
                      Boolean(controls?.stackByDimension?.value)
                  : false;
              },
              renderTrigger: true,
              description: t(
                'Dimension used as the second X axis. It must be one of the selected dimensions. Leave empty for a regular bar.',
              ),
              shouldMapStateToProps: (
                prevState,
                state,
                controlState,
                chartState,
              ) => true,
              mapStateToProps: (state, controlState, chartState) => {
                const value: JsonArray = state.controls.groupby
                  .value as JsonArray;
                const valueAsStringArr: string[][] = value.map(v => {
                  if (v.label) return [v.label.toString(), v.label.toString()];
                  if (v) return [v.toString(), v.toString()];
                  return ['', ''];
                });
                return {
                  choices: valueAsStringArr,
                };
              },
            },
          },
        ],
        [
          {
            name: 'stackDimensionSubstitute',
            config: {
              type: 'SelectControl',
              label: t('Dimension to stack by'),
              visibility: ({ controls }) => {
                const arr = controls.groupby?.value;
                return Array.isArray(arr)
                  ? [3, 4].includes(arr.length) &&
                      Boolean(controls?.stackByDimension?.value)
                  : false;
              },
              renderTrigger: true,
              description: t(
                'Stack in groups, where each group corresponds to a dimension',
              ),
              shouldMapStateToProps: (
                prevState,
                state,
                controlState,
                chartState,
              ) => true,
              mapStateToProps: (state, controlState, chartState) => {
                const value: JsonArray = state.controls.groupby
                  .value as JsonArray;
                const valueAsStringArr: string[][] = value
                  .filter(
                    v =>
                      ![
                        state.controls.dimensionSubstitute?.value,
                        state.controls.stackDimension?.value,
                      ].includes(v),
                  )
                  .map(v => {
                    if (v) return [v.toString(), v.toString()];
                    return ['', ''];
                  });
                return {
                  choices: valueAsStringArr,
                };
              },
            },
          },
        ],
        [
          {
            name: 'dimensionSubstitute',
            config: {
              type: 'SelectControl',
              label: t('Dimension'),
              visibility: ({ controls }) => {
                const arr = controls.groupby?.value;
                return Array.isArray(arr)
                  ? [3, 4].includes(arr.length) &&
                      Boolean(controls?.stackByDimension?.value)
                  : false;
              },
              renderTrigger: true,
              description: t(
                'Stack in groups, where each group corresponds to a dimension',
              ),
              shouldMapStateToProps: (
                prevState,
                state,
                controlState,
                chartState,
              ) => true,
              mapStateToProps: (state, controlState, chartState) => {
                const value: JsonArray = state.controls.groupby
                  .value as JsonArray;
                const valueAsStringArr: string[][] = value
                  .filter(
                    v =>
                      ![
                        state.controls.stackDimensionSubstitute?.value,
                        state.controls.stackDimension?.value,
                      ].includes(v),
                  )
                  .map(v => {
                    if (v) return [v.toString(), v.toString()];
                    return ['', ''];
                  });
                return {
                  choices: valueAsStringArr,
                };
              },
            },
          },
        ],
        // компакт настройка в виде чекбокса
        [
          {
            name: 'compactMarketGroups',
            config: {
              type: 'CheckboxControl',
              label: t('Compact categories within groups'),
              default: compactMarketGroups,
              renderTrigger: true,
              description: t('Increase the distance between groups bars'),
              visibility: ({ controls }: ControlPanelsContainerProps) => {
                const arr = controls.groupby?.value;
                return (
                  Array.isArray(arr) &&
                  [1, 2, 3, 4].includes(arr.length) &&
                  Boolean(controls?.stackByDimension?.value)
                );
              },
            },
          },
        ],
        // числовые значения гэпа в процентах для compactMarketGroups
        [
          {
            name: 'compactMarketGroupsGapPct',
            config: {
              type: 'TextControl',
              label: t('Value of gap'),
              renderTrigger: true,
              isFloat: true,
              default: DEFAULT_FORM_DATA.compactMarketGroupsGapPct,
              description: t('Value of group gap for compacting within groups'),
              visibility: ({ controls }: ControlPanelsContainerProps) => {
                const arr = controls.groupby?.value;
                return (
                  Array.isArray(arr) &&
                  [1, 2, 3, 4].includes(arr.length) &&
                  Boolean(controls?.stackByDimension?.value) &&
                  Boolean(controls?.compactMarketGroups?.value)
                );
              },
            },
          },
        ],
        [
          {
            name: 'showPercent',
            config: {
              type: 'CheckboxControl',
              label: t('Values in %'),
              default: stackByDimension,
              renderTrigger: true,
              description: t('Stacked values calculated as 100%'),
              visibility: ({ controls }) => {
                const arr = controls.groupby?.value;
                return Array.isArray(arr)
                  ? (arr.length === 2 || arr.length === 3) &&
                      Boolean(controls?.stackByDimension?.value)
                  : false;
              },
            },
          },
        ],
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
              visibility: () => false,
            },
          },
        ],
        [
          <ControlSubSectionHeader>
            {t('Series Order')}
          </ControlSubSectionHeader>,
        ],
        [
          {
            name: 'sort_series_type',
            config: {
              type: 'SelectControl',
              freeForm: false,
              label: t('Sort Series By'),
              choices: SORT_SERIES_CHOICES,
              default: sort_series_type,
              renderTrigger: true,
              description: t(
                'Based on what should series be ordered on the chart and legend',
              ),
            },
          },
        ],
        [
          {
            name: 'sort_series_ascending',
            config: {
              type: 'CheckboxControl',
              label: t('Sort Series Ascending'),
              default: sort_series_ascending,
              renderTrigger: true,
              description: t('Sort series in ascending order'),
            },
          },
        ],
        [
          {
            name: 'sort_sub_series_ascending',
            config: {
              type: 'CheckboxControl',
              label: t('Sort Sub Series Ascending'),
              default: true,
              renderTrigger: true,
              description: t('Sort series in ascending order'),
            },
          },
        ],
        ['color_scheme'],
        ...showValueSection,
        [dynamicTotalHideControl],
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
        ...legendAdvancedSection,
        [<ControlSubSectionHeader>{t('X Axis')}</ControlSubSectionHeader>],

        [showXAxisControl],
        [hideXAxisLabelsControl],
        [
          {
            name: 'hide_x_axis_label_layers',
            config: {
              type: 'SelectControl',
              label: t('Hide X axis labels layers'),
              choices: [
                ['none', t('No hide')],
                ['all', t('Hide all')],
                ['first', t('Hide first layer')],
                ['second', t('Hide second layer')],
              ],
              default: 'none',
              renderTrigger: true,
              description: t('Hide X axis labels by choosing layers'),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                controls?.show_x_axis?.value !== false &&
                Boolean(controls?.stackByDimension?.value),
              resetOnHide: false,
            },
          },
        ],
        ...xAxisTruncateSection,
        ...createAxisControl('x'),
        ...richTooltipSection,
        [<ControlSubSectionHeader>{t('Y Axis')}</ControlSubSectionHeader>],
        [showYAxisControl],
        ...yAxisTruncateSection,
        ...createAxisControl('y'),
      ],
    },
    sections.factsSettingsControls,
    sections.factLimitsCustomBarSection,
    {
      label: t('Others'),
      expanded: true,
      controlSetRows: othersSection,
    },
  ],
  formDataOverrides: formData => ({
    ...formData,
    metrics: getStandardizedControls().popAllMetrics(),
    groupby: getStandardizedControls().popAllColumns(),
  }),
};

export default config;
