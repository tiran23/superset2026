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
import { t } from '@superset-ui/core';

import { ControlSubSectionHeader } from '../components/ControlSubSectionHeader';
import { ControlPanelSectionConfig } from '../types';

export const factsSettingsControls: ControlPanelSectionConfig = {
  label: t('Facts settings controls'),
  tabOverride: 'customize',
  expanded: false,
  controlSetRows: [
    [
      <ControlSubSectionHeader>
        {t('Groups show settings')}
      </ControlSubSectionHeader>,
    ],
    [
      {
        name: 'useGroups',
        config: {
          type: 'CheckboxControl',
          label: t('Use Groups on chart'),
          renderTrigger: true,
          default: false,
          description: t('Use Facts Groups'),
        },
      },
    ],
    // [
    //   {
    //     name: 'use_group_on_periods',
    //     config: {
    //       type: 'CheckboxControl',
    //       label: t('Show groups on periods'),
    //       renderTrigger: true,
    //       default: false,
    //       description: t('Show groups on periods'),
    //       visibility: ({ controls }) => Boolean(controls.useGroups?.value),
    //     },
    //   },
    // ],
    [
      {
        name: 'add_info_column',
        config: {
          type: 'CheckboxControl',
          label: t('Add info column (only for tables)'),
          renderTrigger: true,
          default: false,
          description: t('Add info column (only for tables)'),
          visibility: ({ controls }) => Boolean(controls.useGroups?.value),
        },
      },
    ],
    // [
    //   {
    //     name: 'drop_metric_selector',
    //     config: {
    //       type: 'SelectControl',
    //       label: t('Drop metric from result (used for groups)'),
    //       renderTrigger: true,
    //       default: [],
    //       multi: true,
    //       description: t('Choose a metric from the selected chart metrics'),
    //       visibility: ({ controls }) => Boolean(controls.useGroups?.value),
    //       mapStateToProps: ({ form_data }) => {
    //         const selectedMetrics =
    //           form_data.metrics || (form_data.metric ? [form_data.metric] : []);
    //         const options = selectedMetrics.map(metric => {
    //           if (typeof metric === 'string') {
    //             return [metric, metric];
    //           }
    //           if (metric && typeof metric === 'object') {
    //             const label =
    //               metric.label ||
    //               metric.verbose_name ||
    //               metric.metric_name ||
    //               metric.expression ||
    //               'Unknown';
    //             const value = metric.column?.column_name || 'Unknown';
    //             return [value, label];
    //           }
    //           return [metric, metric];
    //         });
    //         return { choices: options };
    //       },
    //     },
    //   },
    // ],
    [
      {
        name: 'use_fact_table_group_by',
        config: {
          type: 'CheckboxControl',
          label: t('Use group by'),
          renderTrigger: true,
          default: true,
          description: t('Use group by'),
          visibility: ({ controls }) => Boolean(controls.useGroups?.value),
        },
      },
    ],
    [
      {
        name: 'fact_table_group_by',
        config: {
          type: 'SelectControl',
          label: t('Table group by'),
          renderTrigger: true,
          default: ['mkt_tag', 'per_name', 'fulldesc'],
          multi: true,
          choices: [
            ['mkt_tag', 'Market'],
            ['per_name', 'Period'],
            ['fulldesc', 'Product'],
          ],
          description: t('Choose a metric from the selected chart metrics'),
          visibility: ({ controls }) => Boolean(controls.useGroups?.value),
        },
      },
    ],
    [
      {
        name: 'applyPeviousData',
        config: {
          type: 'CheckboxControl',
          label: t('Apply previous data'),
          renderTrigger: true,
          default: false,
          description: t('Apply previous data'),
          visibility: ({ controls }) => Boolean(controls.useGroups?.value),
        },
      },
    ],
    // [
    //   {
    //     name: 'group_groups_values',
    //     config: {
    //       type: 'CheckboxControl',
    //       label: t('Group groups values'),
    //       renderTrigger: true,
    //       default: false,
    //       description: t('Group groups values'),
    //       visibility: ({ controls }) => Boolean(controls.useGroups?.value),
    //     },
    //   },
    // ],
    // [
    //   {
    //     name: 'show_groups_values',
    //     config: {
    //       type: 'CheckboxControl',
    //       label: t('Show groups values'),
    //       renderTrigger: true,
    //       default: false,
    //       description: t('Show groups values'),
    //       visibility: ({ controls }) => Boolean(controls.useGroups?.value),
    //     },
    //   },
    // ],
    // [
    //   {
    //     name: 'groups_values_name',
    //     config: {
    //       type: 'TextControl',
    //       label: t('Groups values name'),
    //       renderTrigger: true,
    //       default: 'Значения групп',
    //       description: t('Groups values name'),
    //       visibility: ({ controls }) => Boolean(controls.useGroups?.value),
    //     },
    //   },
    // ],
    [
      <ControlSubSectionHeader>
        {t('Facts show settings')}
      </ControlSubSectionHeader>,
    ],
    [
      {
        name: 'useFacts',
        config: {
          type: 'CheckboxControl',
          label: t('Use Facts on chart'),
          renderTrigger: true,
          default: true,
          description: t('Use Facts'),
        },
      },
    ],
    [
      {
        name: 'use_total_product_total_market',
        config: {
          type: 'CheckboxControl',
          label: t('Show total product total market'),
          renderTrigger: true,
          default: false,
          description: t('Show total product total market'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'use_total_market',
        config: {
          type: 'CheckboxControl',
          label: t('Show total market'),
          renderTrigger: true,
          default: false,
          description: t('Show total market'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'use_total_product',
        config: {
          type: 'CheckboxControl',
          label: t('Show total product'),
          renderTrigger: true,
          default: false,
          description: t('Show total product'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'drop_regular_products',
        config: {
          type: 'CheckboxControl',
          label: t('Drop regular products and markets'),
          renderTrigger: true,
          default: false,
          description: t('Drop regular products and markets from result'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'group_by_period',
        config: {
          type: 'CheckboxControl',
          label: t('Group by period'),
          renderTrigger: true,
          default: true,
          description: t('Group by period or comparison period'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'need_fullfill',
        config: {
          type: 'CheckboxControl',
          label: t('Need fullfill'),
          renderTrigger: true,
          default: true,
          description: t('Need to fullfill the data'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'need_transfer_prev_to_cur',
        config: {
          type: 'CheckboxControl',
          label: t('Need transfer prev to cur'),
          renderTrigger: true,
          default: true,
          description: t('Need to transfer prev to cur'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    // [
    //   {
    //     name: 'drop_prev_in_transfer',
    //     config: {
    //       type: 'CheckboxControl',
    //       label: t('Drop prev in transfer'),
    //       renderTrigger: true,
    //       default: false,
    //       description: t('Need to drop prev in transfer'),
    //       visibility: ({ controls }) =>
    //         Boolean(controls.useFacts?.value) &&
    //         Boolean(controls.need_transfer_prev_to_cur?.value),
    //     },
    //   },
    // ],
    [
      {
        name: 'hide_prev_in_result',
        config: {
          type: 'CheckboxControl',
          label: t('Hide prev in result'),
          renderTrigger: true,
          default: false,
          description: t('Need to hide prev in result'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
        },
      },
    ],
    [
      {
        name: 'drop_period_identifier',
        config: {
          type: 'CheckboxControl',
          label: t('Use period identifier'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
          renderTrigger: true,
          default: false,
          description: t('Use period identifier'),
        },
      },
    ],
    [
      {
        name: 'drop_nulls',
        config: {
          type: 'CheckboxControl',
          label: t('Drop nulls in result'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
          renderTrigger: true,
          default: false,
          description: t('Drop nulls in result'),
        },
      },
    ],
    [
      {
        name: 'show_null_facts',
        config: {
          type: 'CheckboxControl',
          label: t('Show null facts'),
          visibility: ({ controls }) => Boolean(controls.useFacts?.value),
          renderTrigger: true,
          default: false,
          description: t('Show null facts'),
        },
      },
    ],
  ],
};
