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
  exportPixelRatio,
  screenDevicePixelRatio,
  snapCssPx,
} from './chartPixelRatio';

function setDevicePixelRatio(value: number) {
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value,
  });
}

test('screen ratio rounds fractional scaling up to whole pixels', () => {
  setDevicePixelRatio(1);
  expect(screenDevicePixelRatio()).toBe(1);
  setDevicePixelRatio(1.25);
  expect(screenDevicePixelRatio()).toBe(2);
  setDevicePixelRatio(2);
  expect(screenDevicePixelRatio()).toBe(2);
  setDevicePixelRatio(2.5);
  expect(screenDevicePixelRatio()).toBe(3);
});

test('export ratio is at least 2x and never below the screen ratio', () => {
  setDevicePixelRatio(1);
  expect(exportPixelRatio()).toBe(2);
  setDevicePixelRatio(1.5);
  expect(exportPixelRatio()).toBe(2);
  setDevicePixelRatio(3);
  expect(exportPixelRatio()).toBe(3);
});

test('snapCssPx rounds to a whole pixel and drops non-positive sizes', () => {
  expect(snapCssPx(800.4)).toBe(800);
  expect(snapCssPx(800.6)).toBe(801);
  expect(snapCssPx(0)).toBe(0);
  expect(snapCssPx(-4)).toBe(0);
  expect(snapCssPx(Number.NaN)).toBe(0);
});
