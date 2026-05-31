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

import moment from 'moment';
import {
  getTimeFormatter,
  getTimeFormatterForGranularity,
  smartDateFormatter,
  TimeGranularity,
} from '@superset-ui/core';
import { createSelector } from '@reduxjs/toolkit';

export const parseMetricValue = (metricValue: number | string | null) => {
  if (typeof metricValue === 'string') {
    const dateObject = moment.utc(metricValue, moment.ISO_8601, true);
    if (dateObject.isValid()) {
      return dateObject.valueOf();
    }
    return null;
  }
  return metricValue;
};

export const getDateFormatter = (
  timeFormat: string,
  granularity?: TimeGranularity,
  fallbackFormat?: string | null,
) =>
  timeFormat === smartDateFormatter.id
    ? getTimeFormatterForGranularity(granularity)
    : getTimeFormatter(timeFormat ?? fallbackFormat);

const getRawData = (data: any[]) => data;
const getFormData = (data: any[], formData: any) => formData;

export const extractBigNumber = createSelector(
  [getRawData, getFormData],
  (data: any[], formData: any): number | null => {
    if (!data || data.length === 0) return null;

    const metric = formData.metric || 'value';
    const metricName = typeof metric === 'object' ? metric.label : metric;
    const xAxisLabel =
      formData.x_axis || Object.keys(data[0]).find(k => k !== metricName) || '';

    const sortedData = [...data]
      .map((d: any) => [d[xAxisLabel], parseMetricValue(d[metricName])])
      .sort((a: any, b: any) =>
        a[0] !== null && b[0] !== null ? b[0] - a[0] : 0,
      );

    let bigNumber = sortedData[0][1];

    if (bigNumber === null) {
      const bigNumberFallback = sortedData.find((d: any) => d[1] !== null);
      bigNumber = bigNumberFallback ? bigNumberFallback[1] : null;
    }

    return bigNumber;
  },
);
