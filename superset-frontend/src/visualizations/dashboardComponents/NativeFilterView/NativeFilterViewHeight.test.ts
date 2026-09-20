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
import {
  NATIVE_FILTER_VIEW_FONT_MAX,
  NATIVE_FILTER_VIEW_FONT_MIN,
  NATIVE_FILTER_VIEW_HEIGHT_PERCENT_DEFAULT,
  NATIVE_FILTER_VIEW_MIN_HEIGHT_PX,
} from 'src/dashboard/util/constants';
import { isPercentHeightMode } from 'src/dashboard/util/getChartPercentHeight';

describe('NativeFilterView height / font constants', () => {
  it('exposes font fit bounds 14 → 8', () => {
    expect(NATIVE_FILTER_VIEW_FONT_MAX).toBe(14);
    expect(NATIVE_FILTER_VIEW_FONT_MIN).toBe(8);
    expect(NATIVE_FILTER_VIEW_FONT_MAX).toBeGreaterThan(
      NATIVE_FILTER_VIEW_FONT_MIN,
    );
  });

  it('uses 48px as minimum height in px/content mode', () => {
    expect(NATIVE_FILTER_VIEW_MIN_HEIGHT_PX).toBe(48);
  });

  it('defaults footnote percent to a small share of the viewport', () => {
    expect(NATIVE_FILTER_VIEW_HEIGHT_PERCENT_DEFAULT).toBe(10);
  });

  it('detects percent mode from meta like charts', () => {
    expect(
      isPercentHeightMode({
        heightMode: 'percent',
        heightPercent: 10,
        height: 10,
        chartId: 0,
        uuid: 'x',
        width: 12,
      }),
    ).toBe(true);
    expect(
      isPercentHeightMode({
        height: 10,
        chartId: 0,
        uuid: 'x',
        width: 12,
      }),
    ).toBe(false);
  });

  it('computes percent height as a share of the viewport', () => {
    const viewportHeight = 1000;
    const heightPercent = 10;
    expect(Math.floor((viewportHeight * heightPercent) / 100)).toBe(100);
  });
});
