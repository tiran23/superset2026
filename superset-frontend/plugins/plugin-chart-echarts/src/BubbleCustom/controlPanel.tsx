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
import { t } from '@superset-ui/core';
import {
  ControlPanelConfig,
  formatSelectOptions,
  sections,
  ControlPanelsContainerProps,
  sharedControls,
} from '@superset-ui/chart-controls';
import { DEFAULT_FORM_DATA } from './constants';
import {
  customBubbleLegendSection,
  hideHeader,
  headerRowLimit,
  subheaderRowLimit,
  showHeaderComparisonPeriod,
  headerPeriodSource,
  headerPeriodMappingMode,
  showHeaderMetrics,
  showHeaderMarket,
  showHeader100Market,
  showHeaderProduct,
  showHeader100Product,
  showHeaderPeriod,
  showXAxisControl,
  showYAxisControl,
  truncateXAxis,
  xAxisBounds,
  xAxisLabelRotation,
  xAxisTruncateSection,
  yAxisTruncateSection,
} from '../controls';
import { defaultYAxis } from '../defaults';

const { logAxis, truncateYAxis, yAxisBounds, opacity } = DEFAULT_FORM_DATA;

const config: ControlPanelConfig = {
  controlPanelSections: [
    {
      label: t('Query'),
      expanded: true,
      controlSetRows: [
        ['series'],
        ['entity'],
        ['x'],
        ['y'],
        ['adhoc_filters'],
        ['size'],
        [
          {
            name: 'order_desc',
            config: {
              ...sharedControls.order_desc,
              visibility: ({ controls }) =>
                Boolean(controls.orderby.value) &&
                (!controls.bubbleSortOrder?.value ||
                  controls.bubbleSortOrder.value === 'standard'),
              resetOnHide: true,
            },
          },
        ],
        [
          {
            name: 'dotted_x_axis',
            config: {
              ...sharedControls.dottedX,
            },
          },
        ],
        [
          {
            name: 'dotted_y_axis',
            config: {
              ...sharedControls.dottedY,
            },
          },
        ],
        [
          {
            name: 'show_xy_axis',
            config: {
              type: 'CheckboxControl',
              label: t('Show x = y axis'),
              renderTrigger: true,
              default: false,
              description: t('Show a diagonal dashed axis x = y'),
            },
          },
        ],
        [
          {
            name: 'fit_axes_to_xy',
            config: {
              type: 'CheckboxControl',
              label: t('Fit dashboard axes to x = y'),
              description: t(
                'On the dashboard, when this option is off, x = y is visible only where the X and Y ranges overlap.',
              ),
              renderTrigger: true,
              default: false,
              visibility: ({ controls }) =>
                controls.show_xy_axis?.value === true,
              resetOnHide: false,
            },
          },
        ],
        ['row_limit'],
        [
          {
            name: 'bubbleSortOrder',
            config: {
              type: 'SelectControl',
              freeForm: false,
              clearable: false,
              label: t('Sort'),
              choices: [
                ['standard', t('Standard')],
                ['size_desc', t('Bubble size descending')],
                ['size_asc', t('Bubble size ascending')],
              ],
              default: 'standard',
              renderTrigger: true,
              description: t('Sort bubbles by size'),
            },
          },
        ],
        [
          {
            name: 'orderby',
            config: {
              ...sharedControls.orderby,
              visibility: ({ controls }) =>
                !controls.bubbleSortOrder?.value ||
                controls.bubbleSortOrder.value === 'standard',
              resetOnHide: true,
            },
          },
        ],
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
      tabOverride: 'customize',
      controlSetRows: [
        // [
        //   {
        //     name: 'x_axis_line_value',
        //     config: {
        //       type: 'TextControl',
        //       label: t('X Axis Line Value'),
        //       renderTrigger: true,
        //       default: '',
        //       description: t('Enter a value for drawing a dashed line on the X axis.'),
        //     },
        //   },
        // ],
        ['color_scheme'],
        ...customBubbleLegendSection,
        [
          {
            name: 'max_bubble_size',
            config: {
              type: 'SelectControl',
              renderTrigger: true,
              freeForm: true,
              label: t('Max Bubble Size'),
              default: '25',
              choices: formatSelectOptions([
                '5',
                '10',
                '15',
                '25',
                '50',
                '75',
                '100',
              ]),
            },
          },
        ],
        [
          {
            name: 'tooltipSizeFormat',
            config: {
              ...sharedControls.y_axis_format,
              label: t('Bubble size number format'),
            },
          },
        ],
        [
          {
            name: 'opacity',
            config: {
              type: 'SliderControl',
              label: t('Bubble Opacity'),
              renderTrigger: true,
              min: 0,
              max: 1,
              step: 0.1,
              default: opacity,
              description: t(
                'Opacity of bubbles, 0 means completely transparent, 1 means opaque',
              ),
            },
          },
        ],
        [
          {
            name: 'axis_padding',
            config: {
              type: 'TextControl',
              renderTrigger: true,
              label: t('Axis padding'),
              description: t(
                'Adds padding to the axis min and max values to avoid bubbles being cut off at the edges',
              ),
              default: '0',
              isInt: true,
            },
          },
        ],
      ],
    },
    {
      label: t('X Axis'),
      expanded: true,
      controlSetRows: [
        [showXAxisControl],
        ...xAxisTruncateSection,
        [
          {
            name: 'x_axis_label',
            config: {
              type: 'TextControl',
              label: t('X Axis Title'),
              renderTrigger: true,
              default: '',
            },
          },
        ],
        [
          {
            name: 'use_fact_dict_x_axis',
            config: {
              type: 'CheckboxControl',
              label: t('Use name from facts dictionary for X axis'),
              renderTrigger: true,
              default: false,
              description: t(
                'Substitutes sdesc_ru from the facts dictionary by the ext_code of the X axis metric. If no match is found, the manual input above is used.',
              ),
            },
          },
        ],
        [xAxisLabelRotation],
        [
          {
            name: 'x_axis_title_margin',
            config: {
              type: 'SelectControl',
              freeForm: true,
              clearable: true,
              label: t('X AXIS TITLE MARGIN'),
              renderTrigger: true,
              default: sections.TITLE_MARGIN_OPTIONS[1],
              choices: formatSelectOptions(sections.TITLE_MARGIN_OPTIONS),
            },
          },
        ],
        [
          {
            name: 'xAxisFormat',
            config: {
              ...sharedControls.y_axis_format,
              label: t('X Axis Format'),
            },
          },
        ],
        [
          {
            name: 'logXAxis',
            config: {
              type: 'CheckboxControl',
              label: t('Logarithmic x-axis'),
              renderTrigger: true,
              default: logAxis,
              description: t('Logarithmic x-axis'),
            },
          },
        ],
      ],
    },
    {
      label: t('Y Axis'),
      expanded: true,
      controlSetRows: [
        [showYAxisControl],
        ...yAxisTruncateSection,
        [
          {
            name: 'y_axis_label',
            config: {
              type: 'TextControl',
              label: t('Y Axis Title'),
              renderTrigger: true,
              default: '',
            },
          },
        ],
        [
          {
            name: 'use_fact_dict_y_axis',
            config: {
              type: 'CheckboxControl',
              label: t('Use name from facts dictionary for Y axis'),
              renderTrigger: true,
              default: false,
              description: t(
                'Substitutes sdesc_ru from the facts dictionary by the ext_code of the Y axis metric. If no match is found, the manual input above is used.',
              ),
            },
          },
        ],
        [
          {
            name: 'yAxisLabelRotation',
            config: {
              type: 'SelectControl',
              freeForm: true,
              clearable: false,
              label: t('Rotate y axis label'),
              choices: [
                [0, '0°'],
                [45, '45°'],
              ],
              default: defaultYAxis.yAxisLabelRotation,
              renderTrigger: true,
              description: t(
                'Input field supports custom rotation. e.g. 30 for 30°',
              ),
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
              label: t('Y AXIS TITLE MARGIN'),
              renderTrigger: true,
              default: sections.TITLE_MARGIN_OPTIONS[1],
              choices: formatSelectOptions(sections.TITLE_MARGIN_OPTIONS),
            },
          },
        ],
        ['y_axis_format'],
        [
          {
            name: 'logYAxis',
            config: {
              type: 'CheckboxControl',
              label: t('Logarithmic y-axis'),
              renderTrigger: true,
              default: logAxis,
              description: t('Logarithmic y-axis'),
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
      ],
    },
    {
      label: t('Quadrant title'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'show_swot_headers',
            config: {
              type: 'CheckboxControl',
              label: t('SHOW'),
              renderTrigger: true,
              default: false,
              description: t('Show SWOT headers in chart'),
            },
          },
        ],
        [
          {
            name: 'Header 1',
            config: {
              type: 'TextControl',
              default: 'Возможности',
              renderTrigger: true,
              label: t('Header 1'),
            },
          },
        ],
        [
          {
            name: 'Text tooltip for header 1',
            config: {
              ...sharedControls.textArea,
              label: t('Text tooltip for header 1'),
              description: controls =>
                `Header 1 is «${controls.controls['Header 1'].value}»`,
            },
          },
        ],
        [
          {
            name: 'Header 2',
            config: {
              type: 'TextControl',
              default: 'Сильные стороны',
              renderTrigger: true,
              label: t('Header 2'),
            },
          },
        ],
        [
          {
            name: 'Text tooltip for header 2',
            config: {
              ...sharedControls.textArea,
              label: t('Text tooltip for header 2'),
              description: controls =>
                `Header 2 is «${controls.controls['Header 2'].value}»`,
            },
          },
        ],
        [
          {
            name: 'Header 3',
            config: {
              type: 'TextControl',
              default: 'Угрозы',
              renderTrigger: true,
              label: t('Header 3'),
            },
          },
        ],
        [
          {
            name: 'Text tooltip for header 3',
            config: {
              ...sharedControls.textArea,
              name: 'Text tooltip for header 3',
              label: t('Text tooltip for header 3'),
              description: controls =>
                `Header 3 is «${controls.controls['Header 3'].value}»`,
            },
          },
        ],
        [
          {
            name: 'Header 4',
            config: {
              type: 'TextControl',
              default: 'Слабые стороны',
              renderTrigger: true,
              label: t('Header 4'),
            },
          },
        ],
        [
          {
            name: 'Text tooltip for header 4',
            config: {
              ...sharedControls.textArea,
              name: 'Text tooltip for header 4',
              label: t('Text tooltip for header 4'),
              description: controls =>
                `Header 4 is «${controls.controls['Header 4'].value}»`,
            },
          },
        ],
      ],
    },
    {
      label: t('Zoom'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'show_data_zoom_x',
            config: {
              type: 'CheckboxControl',
              label: t('Show X Zoom'),
              renderTrigger: true,
              default: true,
              description: t('Show X Zoom'),
            },
          },
          {
            name: 'show_data_zoom_y',
            config: {
              type: 'CheckboxControl',
              label: t('Show Y Zoom'),
              renderTrigger: true,
              default: false,
              description: t('Show Y Zoom'),
            },
          },
        ],
      ],
    },
    sections.factsSettingsControls,
  ],
};

export default config;
