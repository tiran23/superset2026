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
import { DEFAULT_LEGEND_FORM_DATA } from '../constants';
import { defaultXAxis } from '../defaults';
import { EchartsBubbleFormData } from './types';

export const DEFAULT_FORM_DATA: Partial<EchartsBubbleFormData> = {
  ...DEFAULT_LEGEND_FORM_DATA,
  emitFilter: false,
  logXAis: false,
  logYAxis: false,
  xAxisTitleMargin: 30,
  yAxisTitleMargin: 30,
  truncateXAxis: false,
  truncateYAxis: false,
  xAxisBounds: [null, null],
  yAxisBounds: [null, null],
  xAxisLabelRotation: defaultXAxis.xAxisLabelRotation,
  opacity: 0.6,
};

export const MINIMUM_BUBBLE_SIZE = 5;

export const XY_AXIS_SERIES_NAME = 'xy_axis';

/** Зазор от края графика до вертикального пунктира, если он дальше всех пузырьков. */
export const DOTTED_X_AXIS_GAP_PX = 50;
/** Зазор от края графика до горизонтального пунктира, если он дальше всех пузырьков. */
export const DOTTED_Y_AXIS_GAP_PX = 25;
/**
 * Примерное место под подписи осей: echarts вычитает его из области графика сам.
 * Точность не важна — ошибка в 20–30 px меняет зазор меньше чем на пиксель.
 */
export const AXIS_LABELS_RESERVE_PX = 30;
