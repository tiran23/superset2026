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
import { ControlPanelConfig } from '@superset-ui/chart-controls';
import areaPanel from '../src/Timeseries/Area/controlPanel';
import barPanel from '../src/Timeseries/Regular/Bar/controlPanel';
import barMultiplePanel from '../src/Timeseries/Regular/BarMultiple/controlPanel';
import linePanel from '../src/Timeseries/Regular/Line/controlPanel';
import scatterPanel from '../src/Timeseries/Regular/Scatter/controlPanel';
import smoothLinePanel from '../src/Timeseries/Regular/SmoothLine/controlPanel';
import stepPanel from '../src/Timeseries/Step/controlPanel';
import mixedPanel from '../src/MixedTimeseries/controlPanel';
import barCustomStackPanel from '../src/BarCustomStack/controlPanel';
import { tooltipNumberFormatControl } from '../src/controls';

// @superset-ui/core re-exports app code from SwapsSelector; stubbing it breaks the import cycle in tests
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({
    externalCodesApplier: (formData: unknown) => formData,
    mockColsApplier: (formData: unknown) => formData,
    factsApplier: (formData: unknown) => formData,
  }),
);

const controlNames = (panel: ControlPanelConfig) =>
  panel.controlPanelSections
    .flatMap(section => section?.controlSetRows ?? [])
    .flat()
    .map(item =>
      item && typeof item === 'object'
        ? (item as { name?: string }).name
        : item,
    )
    .filter(Boolean);

test.each([
  ['Area', areaPanel],
  ['Bar', barPanel],
  ['Bar Multiple', barMultiplePanel],
  ['Line (also the Generic chart)', linePanel],
  ['Scatter', scatterPanel],
  ['Smooth Line', smoothLinePanel],
  ['Step', stepPanel],
  ['Mixed', mixedPanel],
  ['Custom Bar Stack', barCustomStackPanel],
])('%s offers the tooltip value format', (_, panel) => {
  expect(controlNames(panel as ControlPanelConfig)).toContain(
    'tooltipNumberFormat',
  );
});

test('Mixed has a separate tooltip value format for the secondary y-axis', () => {
  expect(controlNames(mixedPanel as ControlPanelConfig)).toContain(
    'tooltipNumberFormatSecondary',
  );
});

test('the tooltip value format has no default so saved charts keep their tooltips', () => {
  expect(tooltipNumberFormatControl.config).not.toHaveProperty('default');
});
