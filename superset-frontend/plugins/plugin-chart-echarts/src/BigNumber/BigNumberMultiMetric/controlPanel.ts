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
import { t, validateNonEmpty } from '@superset-ui/core';
import {
  ControlPanelConfig,
  ControlPanelsContainerProps,
  CustomControlItem,
  getStandardizedControls,
  sections,
  sharedControls,
} from '@superset-ui/chart-controls';
import { headerFontSize, subheaderFontSize } from '../sharedControls';
import {
  hideHeader,
  headerRowLimit,
  subheaderRowLimit,
  showHeaderComparisonPeriod,
  headerPeriodSource,
  headerPeriodMappingMode,
  showHeaderMetrics,
  showHeaderMarket,
  showHeader100Market,
  showHeaderPeriod,
  showHeaderProduct,
  showHeader100Product,
} from '../../controls';
import { MAX_METRICS } from './types';

const metricsCount = ({ controls }: ControlPanelsContainerProps) =>
  (controls?.metrics?.value as unknown[] | undefined)?.length ?? 0;

const numberFormat = (position: number): CustomControlItem => ({
  name: `number_format_${position}`,
  config: {
    ...sharedControls.y_axis_format,
    label: t('Number format %s', position),
    visibility: props => metricsCount(props) >= position,
  },
});

const showAsChange = (position: number): CustomControlItem => ({
  name: `show_as_change_${position}`,
  config: {
    type: 'CheckboxControl',
    label: t('Number %s: show as change', position),
    renderTrigger: true,
    default: false,
    description: t(
      'Adds a + sign, an up or down arrow and green or red color by the sign of the value',
    ),
    visibility: props => metricsCount(props) >= position,
  },
});

const secondaryFontSize: CustomControlItem = {
  ...subheaderFontSize,
  config: {
    ...subheaderFontSize.config,
    label: t('Secondary numbers font size'),
    // the mockup draws the secondary numbers at half the size of the main one
    default: 0.2,
    visibility: props => metricsCount(props) >= 2,
  },
};

const validateMaxMetrics = (value: unknown) =>
  Array.isArray(value) && value.length > MAX_METRICS
    ? t('Max %s metrics allowed', MAX_METRICS)
    : false;

export default {
  controlPanelSections: [
    {
      label: t('Query'),
      expanded: true,
      controlSetRows: [['metrics'], ['adhoc_filters']],
    },
    {
      label: t('Header display settings'),
      expanded: true,
      tabOverride: 'data',
      controlSetRows: [
        [hideHeader],
        [headerRowLimit],
        [subheaderRowLimit],
        [showHeaderMetrics],
        [showHeaderPeriod],
        [showHeaderMarket],
        [showHeader100Market],
        [showHeaderProduct],
        [showHeader100Product],
        [showHeaderComparisonPeriod],
        [headerPeriodSource],
        [headerPeriodMappingMode],
      ],
    },
    {
      label: t('Chart Options'),
      expanded: true,
      controlSetRows: [
        [headerFontSize],
        [secondaryFontSize],
        [numberFormat(1)],
        [showAsChange(1)],
        [numberFormat(2)],
        [showAsChange(2)],
        [numberFormat(3)],
        [showAsChange(3)],
      ],
    },
    sections.factsSettingsControls,
  ],
  controlOverrides: {
    metrics: {
      validators: [validateNonEmpty, validateMaxMetrics],
    },
  },
  formDataOverrides: formData => ({
    ...formData,
    metrics: getStandardizedControls().popAllMetrics(),
  }),
} as ControlPanelConfig;
