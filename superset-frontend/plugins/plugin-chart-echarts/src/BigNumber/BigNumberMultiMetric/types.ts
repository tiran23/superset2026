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
import { QueryFormData, QueryFormMetric } from '@superset-ui/core';
import { BaseChartProps, Refs } from '../../types';
import { BigNumberTotalChartDataResponseResult } from '../types';

export const MAX_METRICS = 3;

export type BigNumberMultiMetricFormData = QueryFormData & {
  metrics?: QueryFormMetric[];
  headerFontSize: number;
  subheaderFontSize: number;
  numberFormat1?: string;
  numberFormat2?: string;
  numberFormat3?: string;
  showAsChange1?: boolean;
  showAsChange2?: boolean;
  showAsChange3?: boolean;
};

export type BigNumberMultiMetricChartProps =
  BaseChartProps<BigNumberMultiMetricFormData> & {
    formData: BigNumberMultiMetricFormData;
    queriesData: BigNumberTotalChartDataResponseResult[];
  };

export type ChangeDirection = 'up' | 'down' | 'none';

export interface MetricCell {
  // metric label from the query; unique within the card, unlike the verbose label
  id: string;
  label: string;
  text: string;
  // set only when the number is shown as a change
  change?: ChangeDirection;
}

export interface BigNumberMultiMetricVizProps {
  width: number;
  height: number;
  cells: MetricCell[];
  headerFontSize: number;
  secondaryFontSize: number;
  onContextMenu?: (clientX: number, clientY: number) => void;
  refs: Refs;
}
