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
import { getMetricLabel, getValueFormatter, t } from '@superset-ui/core';
import { parseMetricValue } from '../utils';
import {
  BigNumberMultiMetricChartProps,
  BigNumberMultiMetricVizProps,
  MAX_METRICS,
  MetricCell,
} from './types';

export default function transformProps(
  chartProps: BigNumberMultiMetricChartProps,
): BigNumberMultiMetricVizProps {
  const {
    width,
    height,
    queriesData,
    formData,
    hooks,
    datasource: { currencyFormats = {}, columnFormats = {}, verboseMap = {} },
  } = chartProps;
  const { metrics = [], headerFontSize, subheaderFontSize } = formData;
  const formats = [
    formData.numberFormat1,
    formData.numberFormat2,
    formData.numberFormat3,
  ];
  const asChange = [
    formData.showAsChange1,
    formData.showAsChange2,
    formData.showAsChange3,
  ];
  const row = queriesData[0]?.data?.[0];

  // a fact swap may append metrics beyond the limit; the card only has room for three
  const cells: MetricCell[] = metrics
    .slice(0, MAX_METRICS)
    .map((metric, index) => {
      const id = getMetricLabel(metric);
      const label = verboseMap[id] ?? id;
      const value = row ? parseMetricValue(row[id]) : null;
      if (value === null || value === undefined) {
        return { id, label, text: t('No data') };
      }
      const formatter = getValueFormatter(
        metric,
        currencyFormats,
        columnFormats,
        formats[index],
        undefined,
      );
      const text = formatter(value);
      if (!asChange[index]) return { id, label, text };
      // the indicator follows the shown number: 0.3 formatted as "0" is no change
      if (Number.isFinite(value) && !/[1-9]/.test(text)) {
        return { id, label, text: text.replace(/^\+/, ''), change: 'none' };
      }
      return {
        id,
        label,
        text: value > 0 && !text.startsWith('+') ? `+${text}` : text,
        change: value > 0 ? 'up' : 'down',
      };
    });

  return {
    width,
    height,
    cells,
    headerFontSize,
    secondaryFontSize: subheaderFontSize,
    onContextMenu: hooks?.onContextMenu,
    refs: {},
  };
}
