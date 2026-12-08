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
  ControlSubSectionHeader,
  D3_TIME_FORMAT_DOCS,
  getStandardizedControls,
  sections,
  sharedControls,
} from '@superset-ui/chart-controls';
import { t } from '@superset-ui/core';

import {
  hideHeader,
  headerRowLimit,
  subheaderRowLimit,
  legendAdvancedSection,
  minorTicks,
  richTooltipSection,
  seriesOrderSection,
  showHeaderComparisonPeriod,
  headerPeriodSource,
  headerPeriodMappingMode,
  showHeaderMetrics,
  showHeaderMarket,
  showHeader100Market,
  showHeaderPeriod,
  showHeaderProduct,
  showHeader100Product,
  showValueSection,
  showXAxisControl,
  showYAxisControl,
  truncateXAxis,
  xAxisBounds,
  xAxisLabelRotation,
  xAxisTruncateSection,
  yAxisTruncateSection,
} from '../../../controls';
import {
  DEFAULT_FORM_DATA,
  TIME_SERIES_DESCRIPTION_TEXT,
} from '../../constants';
import { EchartsTimeseriesSeriesType } from '../../types';

const {
  area,
  logAxis,
  markerEnabled,
  markerSize,
  minorSplitLine,
  opacity,
  rowLimit,
  seriesType,
  truncateYAxis,
  yAxisBounds,
  zoomable,
} = DEFAULT_FORM_DATA;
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
    sections.titleControls,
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
    sections.factsSettingsControls,
    sections.factLimitsAxisSection,
    {
      label: t('Chart Options'),
      expanded: true,
      controlSetRows: [
        ...seriesOrderSection,
        ['color_scheme'],
        [
          {
            name: 'seriesType',
            config: {
              type: 'SelectControl',
              label: t('Series Style'),
              renderTrigger: true,
              default: seriesType,
              choices: [
                [EchartsTimeseriesSeriesType.Line, t('Line')],
                [EchartsTimeseriesSeriesType.Scatter, t('Scatter')],
                [EchartsTimeseriesSeriesType.Smooth, t('Smooth Line')],
                [EchartsTimeseriesSeriesType.Bar, t('Bar')],
                [EchartsTimeseriesSeriesType.Start, t('Step - start')],
                [EchartsTimeseriesSeriesType.Middle, t('Step - middle')],
                [EchartsTimeseriesSeriesType.End, t('Step - end')],
              ],
              description: t('Series chart type (line, bar etc)'),
            },
          },
        ],
        ...showValueSection,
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
            name: 'area',
            config: {
              type: 'CheckboxControl',
              label: t('Area Chart'),
              renderTrigger: true,
              default: area,
              description: t(
                'Draw area under curves. Only applicable for line types.',
              ),
            },
          },
        ],
        [
          {
            name: 'opacity',
            config: {
              type: 'SliderControl',
              label: t('Area chart opacity'),
              renderTrigger: true,
              min: 0,
              max: 1,
              step: 0.1,
              default: opacity,
              description: t(
                'Opacity of Area Chart. Also applies to confidence band.',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.area?.value),
            },
          },
        ],
        [
          {
            name: 'markerEnabled',
            config: {
              type: 'CheckboxControl',
              label: t('Marker'),
              renderTrigger: true,
              default: markerEnabled,
              description: t(
                'Draw a marker on data points. Only applicable for line types.',
              ),
            },
          },
        ],
        [
          {
            name: 'markerSize',
            config: {
              type: 'SliderControl',
              label: t('Marker Size'),
              renderTrigger: true,
              min: 0,
              max: 20,
              default: markerSize,
              description: t(
                'Size of marker. Also applies to forecast observations.',
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.markerEnabled?.value),
            },
          },
        ],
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
        [minorTicks],
        ...legendAdvancedSection,
        [<ControlSubSectionHeader>{t('X Axis')}</ControlSubSectionHeader>],
        [showXAxisControl],
        ...xAxisTruncateSection,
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
        [xAxisLabelRotation],
        ...richTooltipSection,
        // eslint-disable-next-line react/jsx-key
        [<ControlSubSectionHeader>{t('Y Axis')}</ControlSubSectionHeader>],
        [showYAxisControl],
        ...yAxisTruncateSection,
        ['y_axis_format'],
        ['currency_format'],
        [
          {
            name: 'logAxis',
            config: {
              type: 'CheckboxControl',
              label: t('Logarithmic y-axis'),
              renderTrigger: true,
              default: logAxis,
              description: t('Logarithmic y-axis'),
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
              description: t('Draw split lines for minor y-axis ticks'),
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
              label: t('Truncate Y Axis'),
              default: truncateYAxis,
              renderTrigger: true,
              description: t(
                'Truncate Y Axis. Can be overridden by specifying a min or max bound.',
              ),
            },
          },
        ],
        [
          {
            name: 'dynamicYAxisMin',
            config: {
              type: 'CheckboxControl',
              label: t('Dynamic Y Axis Minimum'),
              default: false,
              renderTrigger: true,
              description: t(
                'Automatically set Y-axis minimum to the smallest data value minus 10%. ' +
                  'Prevents lines from clustering near the bottom when values are close together. ' +
                  'Has no effect when Y Axis Bounds minimum is set manually.',
              ),
            },
          },
        ],
        [
          {
            name: 'dynamicYAxisMax',
            config: {
              type: 'CheckboxControl',
              label: t('Dynamic Y Axis Maximum'),
              default: false,
              renderTrigger: true,
              description: t(
                'Set the Y-axis maximum to the largest data value ' +
                  '(stacked total for stacked charts) rounded up to the axis tick precision, ' +
                  'instead of the next nice value. ' +
                  'Has no effect when Y Axis Bounds maximum is set manually.',
              ),
            },
          },
        ],
        [
          {
            name: 'y_axis_bounds',
            config: {
              type: 'BoundsControl',
              label: t('Y Axis Bounds'),
              renderTrigger: true,
              default: yAxisBounds,
              description: t(
                'Bounds for the Y-axis. When left empty, the bounds are ' +
                  'dynamically defined based on the min/max of the data. Note that ' +
                  "this feature will only expand the axis range. It won't " +
                  "narrow the data's extent.",
              ),
              visibility: ({ controls }: ControlPanelsContainerProps) =>
                Boolean(controls?.truncateYAxis?.value),
            },
          },
        ],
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
            },
          },
        ],
      ],
    },
  ],
  controlOverrides: {
    row_limit: {
      default: rowLimit,
    },
  },
  formDataOverrides: formData => ({
    ...formData,
    metrics: getStandardizedControls().popAllMetrics(),
    groupby: getStandardizedControls().popAllColumns(),
  }),
};

export default config;
