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
  ControlPanelsContainerProps,
  ControlPanelState,
  ControlSetItem,
  ControlSetRow,
  ControlSubSectionHeader,
  CustomControlItem,
  DEFAULT_SORT_SERIES_DATA,
  sharedControls,
  SORT_SERIES_CHOICES,
} from '@superset-ui/chart-controls';
import { t } from '@superset-ui/core';
import {
  DEFAULT_HEADER_PERIOD_MAPPING_MODE,
  DEFAULT_HEADER_PERIOD_SOURCE,
  DEFAULT_LEGEND_FORM_DATA,
  DEFAULT_PADDING_FORM_DATA,
  DEFAULT_SHOW_HEADER,
  HEADER_PERIOD_MAPPING_MODE_CHOICES,
  HEADER_PERIOD_SOURCE_CHOICES,
  HeaderPeriodSource,
  EXTENDED_SHOW_HEADER_CHOICES,
  SHOW_HEADER_CHOICES,
  ShowHeaderMode,
  StackControlOptions,
} from './constants';
import { defaultXAxis } from './defaults';
import { DEFAULT_FORM_DATA } from './Timeseries/constants';
import { LegendMode } from './types';

const {
  legendFontSize,
  legendMargin,
  legendOrientation,
  legendType,
  showLegend,
} = DEFAULT_LEGEND_FORM_DATA;

const { paddingRight } = DEFAULT_PADDING_FORM_DATA;

const normalizeShowLegendValue = (raw: unknown): LegendMode | undefined => {
  if (raw === true) {
    return LegendMode.Shown;
  }
  if (raw === false) {
    return LegendMode.Hidden;
  }
  if (
    raw === LegendMode.Shown ||
    raw === LegendMode.Reserved ||
    raw === LegendMode.Hidden
  ) {
    return raw;
  }
  return undefined;
};

const showLegendControl: ControlSetItem = {
  name: 'show_legend',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('Show legend'),
    renderTrigger: true,
    choices: [
      [LegendMode.Shown, t('Show')],
      [LegendMode.Reserved, t('Reserve space')],
      [LegendMode.Hidden, t('Hide')],
    ],
    default: showLegend,
    description: t(
      'Whether to display a legend for the chart, or only reserve space for it',
    ),
    shouldMapStateToProps: () => true,
    mapStateToProps: (state: ControlPanelState) => {
      const raw = state?.form_data?.show_legend as unknown;
      const normalized = normalizeShowLegendValue(raw);
      if (normalized === undefined) {
        return {};
      }
      // Legacy charts store show_legend as boolean. applyMapStateToPropsToControl
      // keeps the original boolean via `value = value || state.value`, which
      // then fails SelectControl validation. initialValue is applied after that
      // merge and produces a valid LegendMode choice.
      if (raw === true || raw === false) {
        return { initialValue: normalized };
      }
      return { value: normalized };
    },
  },
};

const showLegendButtonsControl: ControlSetItem = {
  name: 'show_legend_buttons',
  config: {
    type: 'CheckboxControl',
    label: t('Show legend buttons'),
    renderTrigger: true,
    default: false,
  },
};

const dropSelectorControl: ControlSetItem = {
  name: 'drop_legend_selectors',
  config: {
    type: 'CheckboxControl',
    label: t('Drop legend selector'),
    renderTrigger: true,
    default: false,
  },
};

const showYSplitLineControl: ControlSetItem = {
  name: 'show_split_line_y',
  config: {
    type: 'CheckboxControl',
    label: t('Show split line Y'),
    renderTrigger: true,
    default: true,
  },
};

const showXSplitLineControl: ControlSetItem = {
  name: 'show_split_line_x',
  config: {
    type: 'CheckboxControl',
    label: t('Show split line X'),
    renderTrigger: true,
    default: false,
  },
};

const legendFontSizeControl: ControlSetItem = {
  name: 'legendFontSize',
  config: {
    type: 'TextControl',
    label: t('Font size'),
    renderTrigger: true,
    isInt: true,
    default: legendFontSize,
    description: t("Legend's font size"),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false,
  },
};

const legendMarginControl: ControlSetItem = {
  name: 'legendMargin',
  config: {
    type: 'TextControl',
    label: t('Margin'),
    renderTrigger: true,
    isInt: true,
    default: legendMargin,
    description: t('Additional margin for legend'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false,
  },
};

const legendTypeControl: ControlSetItem = {
  name: 'legendType',
  config: {
    type: 'SelectControl',
    freeForm: false,
    label: t('Type'),
    choices: [
      ['scroll', t('Scroll')],
      ['plain', t('Plain')],
    ],
    default: legendType,
    renderTrigger: true,
    description: t('Legend type'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false,
  },
};

const legendOrientationControl: ControlSetItem = {
  name: 'legendOrientation',
  config: {
    type: 'SelectControl',
    freeForm: false,
    label: t('Orientation'),
    choices: [
      ['top', t('Top')],
      ['bottom', t('Bottom')],
      ['left', t('Left')],
      ['right', t('Right')],
    ],
    default: legendOrientation,
    renderTrigger: true,
    description: t('Legend Orientation'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false,
  },
};

export const legendSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Legend')}</ControlSubSectionHeader>],
  [showLegendControl],
  [showLegendButtonsControl],
  [dropSelectorControl],
  [showXSplitLineControl],
  [showYSplitLineControl],
  [legendTypeControl],
  [legendOrientationControl],
  [legendMarginControl],
];

const legendMaxHeightControl: ControlSetItem = {
  name: 'legendMaxHeight',
  config: {
    type: 'TextControl',
    label: t('Legend max height (%)'),
    renderTrigger: true,
    isInt: true,
    default: 20,
    description: t(
      'Maximum height of the legend as a percentage of the chart height. Font size shrinks to fit; paginated multi-row legend appears if minimum font size is reached.',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false &&
      ['top', 'bottom'].includes(controls?.legendOrientation?.value as string),
  },
};

const legendMaxWidthControl: ControlSetItem = {
  name: 'legendMaxWidth',
  config: {
    type: 'TextControl',
    label: t('Legend max width (%)'),
    renderTrigger: true,
    isInt: true,
    default: 50,
    description: t(
      'Maximum width of the legend as a percentage of the chart width. Long labels wrap; font shrinks if the longest word does not fit; truncation with tooltip is used as a last resort.',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false &&
      ['left', 'right'].includes(controls?.legendOrientation?.value as string),
  },
};

const legendMinFontSizeControl: ControlSetItem = {
  name: 'legendMinFontSize',
  config: {
    type: 'TextControl',
    label: t('Legend min font size'),
    renderTrigger: true,
    isInt: true,
    default: 10,
    description: t(
      'Minimum font size (px) for the legend before overflow mode is activated.',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false &&
      (Boolean(controls?.legendMaxHeight?.value) ||
        Boolean(controls?.legendMaxWidth?.value)),
  },
};

const reverseLegendControl: ControlSetItem = {
  name: 'reverseLegend',
  config: {
    type: 'CheckboxControl',
    label: t('Reverse legend order'),
    renderTrigger: true,
    default: false,
    description: t('Display legend items in reverse order'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_legend?.value !== LegendMode.Hidden &&
      controls?.show_legend?.value !== false,
  },
};

export const legendAdvancedSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Legend')}</ControlSubSectionHeader>],
  [showLegendControl],
  [reverseLegendControl],
  [legendOrientationControl],
  [legendMaxHeightControl],
  [legendMaxWidthControl],
  [legendMarginControl],
  [legendMinFontSizeControl],
  [legendFontSizeControl],
  [showLegendButtonsControl],
  [showXSplitLineControl],
  [showYSplitLineControl],
];

export const customBubbleLegendSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Legend')}</ControlSubSectionHeader>],
  [showLegendControl],
];

const paddingRightControl: ControlSetItem = {
  name: 'paddingRight',
  config: {
    type: 'TextControl',
    label: t('Padding right'),
    renderTrigger: true,
    isInt: true,
    default: paddingRight,
    description: t('Additional padding for chart.'),
  },
};

export const paddingSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Padding')}</ControlSubSectionHeader>],
  [paddingRightControl],
];

export const showValueControl: ControlSetItem = {
  name: 'show_value',
  config: {
    type: 'CheckboxControl',
    label: t('Show Value'),
    default: false,
    renderTrigger: true,
    description: t('Show series values on the chart'),
  },
};

const labelHideThresholdControl: ControlSetItem = {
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
};

const labelCountHideModeControl: ControlSetItem = {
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
    visibility: ({ controls }) => Boolean(controls?.show_value?.value),
  },
};

export const alternationLabelsControls: ControlSetRow[] = [
  [labelCountHideModeControl],
  [labelHideThresholdControl],
];

const valueFontSizeControl: ControlSetItem = {
  name: 'valueFontSize',
  config: {
    type: 'TextControl',
    label: t('Value font size'),
    renderTrigger: true,
    isInt: true,
    default: DEFAULT_FORM_DATA.valueFontSize,
    description: t('Font size for value labels'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value) && !controls?.labelAutoFit?.value,
  },
};

const labelAutoFitControl: ControlSetItem = {
  name: 'labelAutoFit',
  config: {
    type: 'CheckboxControl',
    label: t('Auto-fit value labels font size'),
    renderTrigger: true,
    default: DEFAULT_FORM_DATA.labelAutoFit,
    description: t(
      'Pick the largest font size at which every value label fits its bar segment, ' +
        'within the min/max bounds. The size is shared by all value labels and totals',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value),
  },
};

const labelAutoFitBoundControl = (
  name: 'labelFontSizeMin' | 'labelFontSizeMax',
  label: string,
): ControlSetItem => ({
  name,
  config: {
    type: 'TextControl',
    label,
    renderTrigger: true,
    isInt: true,
    default: DEFAULT_FORM_DATA[name],
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value) &&
      Boolean(controls?.labelAutoFit?.value),
  },
});

export const stackControl: ControlSetItem = {
  name: 'stack',
  config: {
    type: 'SelectControl',
    label: t('Stacked Style'),
    renderTrigger: true,
    choices: StackControlOptions,
    default: null,
    description: t('Stack series on top of each other'),
  },
};

export const onlyTotalControl: ControlSetItem = {
  name: 'only_total',
  config: {
    type: 'CheckboxControl',
    label: t('Only Total'),
    default: true,
    renderTrigger: true,
    description: t(
      'Only show the total value on the stacked chart, and not show on the selected category',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value) && Boolean(controls?.stack?.value),
  },
};

export const stackedValueLabelsModeControl: ControlSetItem = {
  name: 'stacked_value_labels_mode',
  config: {
    type: 'SelectControl',
    freeForm: false,
    label: t('Stacked labels mode'),
    default: 'segments',
    choices: [
      ['segments', t('Each segment')],
      ['total', t('Total only')],
      ['segments_and_total', t('Each segment + total')],
    ],
    renderTrigger: true,
    description: t('How value labels should be shown on stacked bars'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value) && Boolean(controls?.stack?.value),
  },
};

export const dynamicTotalHideControl: ControlSetItem = {
  name: 'dynamic_total_hide',
  config: {
    type: 'CheckboxControl',
    label: t('Dynamic total hiding'),
    default: false,
    renderTrigger: true,
    description: t(
      'Do not show the total label when the total falls between 99.5 and 100.5',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value) &&
      Boolean(controls?.stack?.value) &&
      Boolean(
        controls?.stacked_value_labels_mode?.value
          ? controls?.stacked_value_labels_mode?.value !== 'segments'
          : controls?.only_total?.value,
      ),
  },
};

export const percentageThresholdControl: CustomControlItem = {
  name: 'percentage_threshold',
  config: {
    type: 'TextControl',
    label: t('Percentage threshold'),
    renderTrigger: true,
    isFloat: true,
    default: DEFAULT_FORM_DATA.percentageThreshold,
    description: t(
      'Show a stacked value label when its absolute value reaches this percentage of the sum of the absolute data extremes on its numeric axis.',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value) &&
      Boolean(controls?.stack?.value) &&
      Boolean(
        controls?.stacked_value_labels_mode?.value
          ? controls?.stacked_value_labels_mode?.value !== 'total'
          : !controls?.only_total?.value,
      ),
  },
};

export const labelPlacementControl: ControlSetItem = {
  name: 'seriesLabelPlacement',
  config: {
    type: 'SelectControl',
    label: t('Series label placement'),
    choices: [
      ['outside', t('Outside')],
      ['inside', t('Inside')],
      ['top', t('Top')],
      ['left', t('Left')],
      ['right', t('Right')],
      ['bottom', t('Bottom')],
      ['insideLeft', t('Inside Left')],
      ['insideRight', t('Inside Right')],
      ['insideTop', t('Inside Top')],
      ['insideBottom', t('Inside Bottom')],
      ['insideTopLeft', t('Inside Top Left')],
      ['insideBottomLeft', t('Inside Bottom Left')],
      ['insideTopRight', t('Inside Top Right')],
      ['insideBottomRight', t('Inside Bottom Right')],
      ['custom', t('Custom')],
    ],
    default: 'outside',
    renderTrigger: true,
    description: t('Series label placement on the chart'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.show_value?.value),
  },
};

export const seriesLabelPlacementCustomLeftControl: ControlSetItem = {
  name: 'seriesLabelPlacementCustomLeft',
  config: {
    type: 'TextControl',
    isInt: true,
    label: t('Series label custom width position'),
    default: 0,
    renderTrigger: true,
    description: t('Series label placement custom'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(
        controls?.seriesLabelPlacement?.value === 'custom' &&
          !controls?.seriesLabelAutoIndent?.value,
      ),
  },
};
export const seriesLabelPlacementCustomTopControl: ControlSetItem = {
  name: 'seriesLabelPlacementCustomTop',
  config: {
    type: 'TextControl',
    isInt: true,
    label: t('Series label custom height position'),
    default: 0,
    renderTrigger: true,
    description: t('Series label placement custom'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.seriesLabelPlacement?.value === 'custom'),
  },
};

export const seriesLabelPlacementSection: ControlSetRow[] = [
  [labelPlacementControl],
  [seriesLabelPlacementCustomLeftControl],
  [seriesLabelPlacementCustomTopControl],
];

export const showValueSection: ControlSetRow[] = [
  [showValueControl],
  ...alternationLabelsControls,
  [valueFontSizeControl],
  [stackControl],
  [stackedValueLabelsModeControl],
  [percentageThresholdControl],
  ...seriesLabelPlacementSection,
];

// showValueSection с автоподбором размера подписей (только Bar Chart)
export const showValueSectionWithLabelAutoFit: ControlSetRow[] = [
  [showValueControl],
  ...alternationLabelsControls,
  [labelAutoFitControl],
  [
    labelAutoFitBoundControl('labelFontSizeMin', t('Min value font size')),
    labelAutoFitBoundControl('labelFontSizeMax', t('Max value font size')),
  ],
  [valueFontSizeControl],
  [stackControl],
  [stackedValueLabelsModeControl],
  [percentageThresholdControl],
  ...seriesLabelPlacementSection,
];

export const showValueSectionWithoutStack: ControlSetRow[] = [
  [showValueControl],
  [onlyTotalControl],
];

const richTooltipControl: ControlSetItem = {
  name: 'rich_tooltip',
  config: {
    type: 'CheckboxControl',
    label: t('Rich tooltip'),
    renderTrigger: true,
    default: true,
    description: t(
      'Shows a list of all series available at that point in time',
    ),
  },
};

const tooltipTimeFormatControl: ControlSetItem = {
  name: 'tooltipTimeFormat',
  config: {
    ...sharedControls.x_axis_time_format,
    label: t('Tooltip time format'),
    default: 'smart_date',
    clearable: false,
  },
};

const tooltipSortByMetricControl: ControlSetItem = {
  name: 'tooltipSortByMetric',
  config: {
    type: 'CheckboxControl',
    label: t('Tooltip sort by metric'),
    renderTrigger: true,
    default: false,
    description: t(
      'Whether to sort tooltip by the selected metric in descending order.',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.rich_tooltip?.value),
  },
};

export const richTooltipSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Tooltip')}</ControlSubSectionHeader>],
  [richTooltipControl],
  [tooltipSortByMetricControl],
  [tooltipTimeFormatControl],
];

const sortSeriesType: ControlSetItem = {
  name: 'sort_series_type',
  config: {
    type: 'SelectControl',
    freeForm: false,
    label: t('Sort Series By'),
    choices: SORT_SERIES_CHOICES,
    default: DEFAULT_SORT_SERIES_DATA.sort_series_type,
    renderTrigger: true,
    description: t(
      'Based on what should series be ordered on the chart and legend',
    ),
  },
};

const sortSeriesAscending: ControlSetItem = {
  name: 'sort_series_ascending',
  config: {
    type: 'CheckboxControl',
    label: t('Sort Series Ascending'),
    default: DEFAULT_SORT_SERIES_DATA.sort_series_ascending,
    renderTrigger: true,
    description: t('Sort series in ascending order'),
  },
};

export const xAxisLabelRotation = {
  name: 'xAxisLabelRotation',
  config: {
    type: 'SelectControl',
    freeForm: true,
    clearable: false,
    label: t('Rotate x axis label'),
    choices: [
      [0, '0°'],
      [45, '45°'],
      [90, '90°'],
    ],
    default: defaultXAxis.xAxisLabelRotation,
    renderTrigger: true,
    description: t('Input field supports custom rotation. e.g. 30 for 30°'),
  },
};

export const seriesOrderSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Series Order')}</ControlSubSectionHeader>],
  [sortSeriesType],
  [sortSeriesAscending],
];

export const truncateXAxis: ControlSetItem = {
  name: 'truncateXAxis',
  config: {
    type: 'CheckboxControl',
    label: t('Truncate X Axis'),
    default: DEFAULT_FORM_DATA.truncateXAxis,
    renderTrigger: true,
    description: t(
      'Truncate X Axis. Can be overridden by specifying a min or max bound. Only applicable for numercal X axis.',
    ),
  },
};

export const xAxisBounds: ControlSetItem = {
  name: 'xAxisBounds',
  config: {
    type: 'BoundsControl',
    label: t('X Axis Bounds'),
    renderTrigger: true,
    default: DEFAULT_FORM_DATA.xAxisBounds,
    description: t(
      'Bounds for numerical X axis. Not applicable for temporal or categorical axes. ' +
        'When left empty, the bounds are dynamically defined based on the min/max of the data. ' +
        "Note that this feature will only expand the axis range. It won't " +
        "narrow the data's extent.",
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.truncateXAxis?.value),
  },
};

export const minorTicks: ControlSetItem = {
  name: 'minorTicks',
  config: {
    type: 'CheckboxControl',
    label: t('Minor ticks'),
    default: false,
    renderTrigger: true,
    description: t('Show minor ticks on axes.'),
  },
};

export const forceCategorical: ControlSetItem = {
  name: 'forceCategorical',
  config: {
    type: 'CheckboxControl',
    label: t('Force categorical'),
    default: false,
    renderTrigger: true,
    description: t('Make the x-axis categorical'),
  },
};

export const showHeaderMetrics: CustomControlItem = {
  name: 'showHeaderMetrics',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('metrics'),
    choices: SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t('Allows you to show metrics in the chart header/subheader'),
  },
};

export const showHeaderPeriod: CustomControlItem = {
  name: 'showHeaderPeriod',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('period'),
    choices: SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t('Allows you to show period in the chart header/subheader'),
  },
};

export const showHeaderComparisonPeriod: CustomControlItem = {
  name: 'showHeaderComparisonPeriod',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('comparison period'),
    choices: SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t(
      'Allows you to show comparison period in the chart header/subheader',
    ),
  },
};

export const headerPeriodSource: CustomControlItem = {
  name: 'headerPeriodSource',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('period display source'),
    choices: HEADER_PERIOD_SOURCE_CHOICES,
    renderTrigger: false,
    default: DEFAULT_HEADER_PERIOD_SOURCE,
    description: t(
      'Source of the period value shown in the chart header/subheader. The comparison period is always taken from the selector',
    ),
    visibility: ({ controls }) =>
      controls?.showHeaderPeriod?.value !== ShowHeaderMode.DontShow,
  },
};

export const headerPeriodMappingMode: CustomControlItem = {
  name: 'headerPeriodMappingMode',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('mapping display mode'),
    choices: HEADER_PERIOD_MAPPING_MODE_CHOICES,
    renderTrigger: false,
    default: DEFAULT_HEADER_PERIOD_MAPPING_MODE,
    description: t('How to display the period taken from the period mapping'),
    visibility: ({ controls }) =>
      controls?.headerPeriodSource?.value === HeaderPeriodSource.Mapping &&
      controls?.showHeaderPeriod?.value !== ShowHeaderMode.DontShow,
  },
};

export const showHeaderMarket: CustomControlItem = {
  name: 'showHeaderMarket',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('Market'),
    choices: EXTENDED_SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t('Allows you to show market in the chart header/subheader'),
  },
};

export const showHeader100Market: CustomControlItem = {
  name: 'showHeader100Market',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('100% Market'),
    choices: EXTENDED_SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t(
      'Allows you to show 100% market in the chart header/subheader',
    ),
  },
};

export const showHeaderProduct: CustomControlItem = {
  name: 'showHeaderProduct',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('Product'),
    choices: EXTENDED_SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t('Allows you to show product in the chart header/subheader'),
  },
};

export const showHeader100Product: CustomControlItem = {
  name: 'showHeader100Product',
  config: {
    type: 'SelectControl',
    freeForm: false,
    clearable: false,
    label: t('100% Product'),
    choices: EXTENDED_SHOW_HEADER_CHOICES,
    renderTrigger: false,
    default: DEFAULT_SHOW_HEADER,
    description: t(
      'Allows you to show 100% product in the chart header/subheader',
    ),
  },
};

export const hideHeader: CustomControlItem = {
  name: 'hideHeader',
  config: {
    type: 'CheckboxControl',
    label: t('Hide chart header'),
    renderTrigger: false,
    default: false,
    description: t('Allows you to hide the chart header on the dashboard page'),
  },
};

export const headerRowLimit: CustomControlItem = {
  name: 'headerRowLimit',
  config: {
    type: 'TextControl',
    label: t('Header row limit'),
    renderTrigger: true,
    isInt: true,
    default: 1,
    description: t(
      'Number of rows reserved for the chart header. Space is always allocated even if the text is shorter.',
    ),
  },
};

export const subheaderRowLimit: CustomControlItem = {
  name: 'subheaderRowLimit',
  config: {
    type: 'TextControl',
    label: t('Subheader row limit'),
    renderTrigger: true,
    isInt: true,
    default: 0,
    description: t(
      'Number of rows reserved for the chart subheader. Space is always allocated even if the text is shorter.',
    ),
  },
};

export const showXAxisControl: ControlSetItem = {
  name: 'show_x_axis',
  config: {
    type: 'CheckboxControl',
    label: t('Show X axis'),
    default: true,
    renderTrigger: true,
    description: t('Show X axis'),
  },
};

export const hideXAxisLabelsControl: ControlSetItem = {
  name: 'hide_x_axis_labels',
  config: {
    type: 'CheckboxControl',
    label: t('Hide X axis labels'),
    default: false,
    renderTrigger: true,
    description: t('Hide X axis labels'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_x_axis?.value !== false &&
      (controls?.stackByDimension?.value === false ||
        controls?.stackByDimension?.value === undefined),
    resetOnHide: false,
  },
};

export const hideXAxisLineControl: ControlSetItem = {
  name: 'hide_x_axis_line',
  config: {
    type: 'CheckboxControl',
    label: t('Hide X axis line'),
    default: false,
    renderTrigger: true,
    description: t(
      'Hide the X axis line and ticks, keeping the element labels visible',
    ),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      controls?.show_x_axis?.value !== false,
    resetOnHide: false,
  },
};

export const showYAxisControl: ControlSetItem = {
  name: 'show_y_axis',
  config: {
    type: 'CheckboxControl',
    label: t('Show Y axis'),
    default: true,
    renderTrigger: true,
    description: t('Show Y axis'),
  },
};

const useXaxisNameTruncateControl: ControlSetItem = {
  name: 'use_xaxis_name_truncate',
  config: {
    type: 'CheckboxControl',
    label: t('Use X axis name truncate'),
    default: false,
    renderTrigger: true,
    description: t('Use X axis name truncate'),
  },
};

const maxXaxisNameLengthControl: ControlSetItem = {
  name: 'max_xaxis_name_length',
  config: {
    type: 'TextControl',
    label: t('Max X axis name length'),
    default: 50,
    renderTrigger: true,
    isInt: true,
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.use_xaxis_name_truncate?.value),
  },
};

const useYaxisNameTruncateControl: ControlSetItem = {
  name: 'use_yaxis_name_truncate',
  config: {
    type: 'CheckboxControl',
    label: t('Use Y axis name truncate'),
    default: false,
    renderTrigger: true,
    description: t('Use Y axis name truncate'),
  },
};

const maxYaxisNameLengthControl: ControlSetItem = {
  name: 'max_yaxis_name_length',
  config: {
    type: 'TextControl',
    label: t('Max Y axis name length'),
    default: 50,
    renderTrigger: true,
    isInt: true,
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.use_yaxis_name_truncate?.value),
  },
};

const yAxisMarginControl: ControlSetItem = {
  name: 'y_axis_margin',
  config: {
    type: 'TextControl',
    label: t('Y axis margin'),
    default: 10,
    renderTrigger: true,
    isInt: true,
  },
};

const xAxisMarginControl: ControlSetItem = {
  name: 'x_axis_margin',
  config: {
    type: 'TextControl',
    label: t('X axis margin'),
    default: 10,
    renderTrigger: true,
    isInt: true,
  },
};

const xAxisLabelFontSizeControl: ControlSetItem = {
  name: 'xAxisLabelFontSize',
  config: {
    type: 'TextControl',
    label: t('X axis label font size'),
    default: 12,
    renderTrigger: true,
    isInt: true,
  },
};

const yAxisLabelFontSizeControl: ControlSetItem = {
  name: 'yAxisLabelFontSize',
  config: {
    type: 'TextControl',
    label: t('Y axis label font size'),
    default: 12,
    renderTrigger: true,
    isInt: true,
  },
};

const useXaxisAutoScaleControl: ControlSetItem = {
  name: 'xAxisAutoScale',
  config: {
    type: 'CheckboxControl',
    label: t('Use X axis auto scale'),
    default: false,
    renderTrigger: true,
    description: t('Use X axis auto scale'),
  },
};

const showAllXAxisValuesControl: ControlSetItem = {
  name: 'showAllXAxisValues',
  config: {
    type: 'CheckboxControl',
    label: t('Show all X axis values'),
    default: false,
    renderTrigger: true,
    description: t('Show all X axis values'),
  },
};

const showAllYAxisValuesControl: ControlSetItem = {
  name: 'showAllYAxisValues',
  config: {
    type: 'CheckboxControl',
    label: t('Show all Y axis values'),
    default: false,
    renderTrigger: true,
    description: t('Show all Y axis values'),
  },
};

const useXaxisAutoFormatterControl: ControlSetItem = {
  name: 'useXaxisAutoFormatter',
  config: {
    type: 'CheckboxControl',
    label: t('Use X axis auto formatter'),
    default: false,
    renderTrigger: true,
    description: t('Use X axis auto formatter'),
  },
};

const useYaxisAutoFormatterControl: ControlSetItem = {
  name: 'useYaxisAutoFormatter',
  config: {
    type: 'CheckboxControl',
    label: t('Use Y axis auto formatter'),
    default: false,
    renderTrigger: true,
    description: t('Use Y axis auto formatter'),
  },
};

const xAxisAutoFormatterLinesCountControl: ControlSetItem = {
  name: 'xAxisAutoFormatterLinesCount',
  config: {
    type: 'TextControl',
    label: t('X axis auto formatter lines count'),
    default: 3,
    renderTrigger: true,
    isInt: true,
    description: t('X axis auto formatter lines count'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.useXaxisAutoFormatter?.value),
  },
};

const yAxisAutoFormatterLinesCountControl: ControlSetItem = {
  name: 'yAxisAutoFormatterLinesCount',
  config: {
    type: 'TextControl',
    label: t('Y axis auto formatter lines count'),
    default: 3,
    renderTrigger: true,
    isInt: true,
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls?.useYaxisAutoFormatter?.value),
  },
};

export const xAxisTruncateSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('X Axis Truncate')}</ControlSubSectionHeader>],
  [useXaxisNameTruncateControl],
  [maxXaxisNameLengthControl],
  [xAxisMarginControl],
  [xAxisLabelFontSizeControl],
  [useXaxisAutoScaleControl],
  [showAllXAxisValuesControl],
  [useXaxisAutoFormatterControl],
  [xAxisAutoFormatterLinesCountControl],
];

export const yAxisTruncateSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Y Axis Truncate')}</ControlSubSectionHeader>],
  [useYaxisNameTruncateControl],
  [maxYaxisNameLengthControl],
  [yAxisMarginControl],
  [yAxisLabelFontSizeControl],
  [showAllYAxisValuesControl],
  [useYaxisAutoFormatterControl],
  [yAxisAutoFormatterLinesCountControl],
];

const addOthersInResultControl: ControlSetItem = {
  name: 'addOthersInResult',
  config: {
    type: 'CheckboxControl',
    label: t('Add others in result'),
    renderTrigger: true,
    default: false,
    description: t('Add others in result'),
    visibility: ({ controls }: ControlPanelsContainerProps) =>
      Boolean(controls.useFacts?.value),
  },
};
const othersTypeControl: ControlSetItem = {
  name: 'othersType',
  config: {
    type: 'SelectControl',
    label: t('Others type'),
    renderTrigger: true,
    default: '_TP_TM',
    description: t('Others type'),
    visibility: ({ controls }) => Boolean(controls.addOthersInResult?.value),
    choices: [
      ['_TP', 'Total product'],
      ['_TM', 'Total market'],
      ['_TP_TM', 'Total product total market'],
    ],
  },
};
const othersThresholdLimitControl: ControlSetItem = {
  name: 'othersThresholdLimit',
  config: {
    type: 'TextControl',
    label: t('Others threshold limit'),
    renderTrigger: true,
    default: 0,
    isFloat: true,
    // min: 0,
    // max: 100,
    // step: 1,
    // validators: [validateInteger],
    description: t(
      'Threshold (in %) for displaying the Others value. The comparison is done using the absolute value of Others.',
    ),
    visibility: ({ controls }) => Boolean(controls.addOthersInResult?.value),
  },
};

export const othersSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Others')}</ControlSubSectionHeader>],
  [addOthersInResultControl],
  [othersTypeControl],
  [othersThresholdLimitControl],
];

const transposeBarChart: ControlSetItem = {
  name: 'transposeBarChart',
  config: {
    type: 'CheckboxControl',
    label: t('Transpose exporting data'),
    renderTrigger: false,
    default: false,
    description: t('Transpose exporting data'),
  },
};

export const additionalSettingsSection: ControlSetRow[] = [
  [<ControlSubSectionHeader>{t('Excel export')}</ControlSubSectionHeader>],
  [transposeBarChart],
];
