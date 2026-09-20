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

import { ControlComponentProps } from '@superset-ui/chart-controls';
import { ChartDataResponseResult } from '@superset-ui/core';
import { ConditionalFormattingConfig } from '../ConditionalFormattingControl/types';

export type ColumnIndexConfig = {
  columnIndex: number;
  defaultSort?: 'asc' | 'desc';
  horizontalAlign?: 'left' | 'right' | 'center';
  fontWeight?: 'normal' | 'bold';
  cellValueD3Format?: string;
  cellTitleD3Format?: string;
  d3NumberFormat?: string;
  d3TimeFormat?: string;
  d3SmallNumberFormat?: string;
  fractionDigits?: number;
  currencyFormat?: string;
  conditionalFormatting?: CustomConditionalFormarringConfig[];
  borderLeft?: boolean;
  borderRight?: boolean;
  hideColumn?: boolean;
  showHistogram?: boolean;
  customWidth?: boolean;
  minWidth?: number;
  maxWidth?: number;
};

export type ColumnIndexConfigControlProps = ControlComponentProps<
  ColumnIndexConfig[]
> & {
  queryResponse?: ChartDataResponseResult;
  label: string;
  description: string;
  isText?: boolean;
};

export type CustomConditionalFormarringConfig = ConditionalFormattingConfig & {
  figure: 'triangle-down' | 'triangle-up' | 'dash' | undefined;
  figureColor: { r: number; g: number; b: number; a?: number } | undefined;
  useColorOnText: boolean;
};
