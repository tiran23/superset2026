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
import { t } from '@superset-ui/core';
import {
  dynamicTotalHideControl,
  legendAdvancedSection,
  paddingSection,
  minorTicks,
  richTooltipSection,
  // showValueSectionWithLabelAutoFit,
  truncateXAxis,
  xAxisBounds,
  xAxisLabelRotation,
  hideHeader,
  headerRowLimit,
  subheaderRowLimit,
  showHeaderMetrics,
  showHeaderMarket,
  showHeader100Market,
  showHeaderProduct,
  showHeader100Product,
  showXAxisControl,
  showYAxisControl,
  yAxisTruncateSection,
  xAxisTruncateSection,
  othersSection,
  showHeaderPeriod,
  showHeaderComparisonPeriod,
  headerPeriodSource,
  headerPeriodMappingMode,
  additionalSettingsSection,
  showValueSection,
} from '../../../controls';

import {
  DEFAULT_FORM_DATA,
  TIME_SERIES_DESCRIPTION_TEXT,
} from '../../constants';
import { OrientationType } from '../../types';

const PERIOD_OPTIONS_ENDPOINT = '/api/v1/chart/period_options/';

const weeklyPeriodsMutator = (response: any) =>
  response.result.weekly_periods.map((p: any) => ({
    label: p.label,
    value: p.value,
  }));

const monthlyPeriodsMutator = (response: any) =>
  response.result.monthly_periods.map((p: any) => ({
    label: p.label,
    value: p.value,
  }));

const comparisonPeriodsMutator = (response: any) =>
  response.result.comparison_periods.map((p: any) => ({
    label: p.label,
    value: p.value,
  }));

const {
  logAxis,
  minorSplitLine,
  truncateYAxis,
  yAxisBounds,
  zoomable,
  orientation,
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
        name: xAxisLabelRotation.name,
        config: {
          ...xAxisLabelRotation.config,
          visibility: ({ controls }: ControlPanelsContainerProps) =>
            isXAxis ? isVertical(controls) : isHorizontal(controls),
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
      ...sections.echartsTimeSeriesQueryWithXAxisSortAndMultiSort,
      controlSetRows: [
        ['x_axis_substitute'],
        ...sections.echartsTimeSeriesQueryWithXAxisSortAndMultiSort
          .controlSetRows,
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
        ['color_scheme'],
        ...showValueSectionWithLabelAutoFit,
        [dynamicTotalHideControl],
        [
          {
            name: 'label_hide_threshold',
            config: {
              type: 'TextControl',
              label: t('Hide labels when X points exceed'),
              renderTrigger: true,
              isInt: true,
              default: null,
              description: t(
                'Hide value labels when the number of X axis points exceeds this value. Leave empty to always show labels.',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.show_value?.value),
            },
          },
        ],
        [
          <ControlSubSectionHeader>
            {t('Label alternation')}
          </ControlSubSectionHeader>,
        ],
        [
          {
            name: 'label_count_hide_mode',
            config: {
              type: 'SelectControl',
              label: t('Hide labels with alternation'),
              renderTrigger: true,
              clearable: false,
              default: 'auto',
              choices: [
                ['auto', t('Auto')],
                ['all', t('Show all')],
                ['skip_1', t('Every second label (skip 1)')],
                ['skip_2', t('Every third label (skip 2)')],
                ['skip_3', t('Every fourth label (skip 3)')],
                ['edges', t('First and last only')],
              ],
              visibility: ({ controls }) =>
                Boolean(controls?.show_value?.value),
            },
          },
        ],
        [
          {
            name: 'label_count_hide_threshold',
            config: {
              type: 'TextControl',
              label: t('Number of bars'),
              renderTrigger: true,
              isInt: true,
              default: null,
              description: t(
                'Number of bars after that number labels will work as auto mode decide',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.show_value?.value) &&
                Boolean(controls?.label_count_hide_mode?.value === 'auto'),
            },
          },
        ],
        [
          {
            name: 'label_count_hide_char_rules',
            config: {
              type: 'CharRulesControl',
              label: t('Char rules'),
              renderTrigger: true,
              default: [{ maxChars: 4, step: 'skip2' }],
              visibility: ({ controls }) =>
                Boolean(
                  controls?.label_count_hide_mode?.value === 'auto' &&
                    (controls?.label_count_hide_threshold?.value !== null ||
                      controls?.label_count_hide_threshold?.value === 0),
                ),
            },
          },
        ],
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
        ...paddingSection,
        [
          {
            name: 'x_axis_time_format',
            config: {
              ...sharedControls.x_axis_time_format,
              default: 'smart_date',
              description: `${D3_TIME_FORMAT_DOCS}. ${TIME_SERIES_DESCRIPTION_TEXT}`,
            },
          },
        ],
        [
          {
            name: 'y_axis_format',
            config: {
              ...sharedControls.y_axis_format,
              label: t('Axis Format'),
            },
          },
        ],
        [<ControlSubSectionHeader>{t('X Axis')}</ControlSubSectionHeader>],
        [showXAxisControl],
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
    {
      label: t('Настройки фиксированных периодов'),
      tabOverride: 'customize',
      expanded: false,
      controlSetRows: [
        [
          <ControlSubSectionHeader>
            {t('Переопределение селекторов периодов дашборда')}
          </ControlSubSectionHeader>,
        ],
        [
          {
            name: 'use_fixed_periods',
            config: {
              type: 'CheckboxControl',
              label: t('Использовать фиксированные периоды'),
              renderTrigger: true,
              default: false,
              description: t(
                'При включении этот график будет игнорировать селекторы периодов дашборда и использовать периоды, указанные ниже',
              ),
            },
          },
        ],
        [
          {
            name: 'fixed_weekly_period',
            config: {
              type: 'SelectAsyncControl',
              label: t('Период для недельной гранулярности'),
              renderTrigger: true,
              default: 'last_week',
              dataEndpoint: PERIOD_OPTIONS_ENDPOINT,
              mutator: weeklyPeriodsMutator,
              multi: false,
              allowClear: false,
              description: t(
                'Этот период будет использоваться когда ордер имеет недельную гранулярность',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.use_fixed_periods?.value),
            },
          },
        ],
        [
          {
            name: 'fixed_monthly_period',
            config: {
              type: 'SelectAsyncControl',
              label: t('Период для месячной гранулярности'),
              renderTrigger: true,
              default: 'last_month',
              dataEndpoint: PERIOD_OPTIONS_ENDPOINT,
              mutator: monthlyPeriodsMutator,
              multi: false,
              allowClear: false,
              description: t(
                'Этот период будет использоваться когда ордер имеет месячную гранулярность',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.use_fixed_periods?.value),
            },
          },
        ],
        [
          {
            name: 'fixed_comparison_period',
            config: {
              type: 'SelectAsyncControl',
              label: t('Период сравнения'),
              renderTrigger: true,
              default: 'none',
              dataEndpoint: PERIOD_OPTIONS_ENDPOINT,
              mutator: comparisonPeriodsMutator,
              multi: false,
              allowClear: false,
              description: t(
                'Выберите период сравнения или "Не использовать" чтобы отключить сравнение',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.use_fixed_periods?.value),
            },
          },
        ],
      ],
    },
    {
      label: t('Others'),
      expanded: true,
      controlSetRows: othersSection,
    },
    sections.factLimitsAxisSection,
    {
      label: t('Additional settings'),
      expanded: false,
      controlSetRows: additionalSettingsSection,
    },
  ],
  formDataOverrides: formData => ({
    ...formData,
    metrics: getStandardizedControls().popAllMetrics(),
    groupby: getStandardizedControls().popAllColumns(),
  }),
};

export default config;
