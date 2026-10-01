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
import { getTooltipNumberFormatter } from '../../src/utils/formatters';

// @superset-ui/core re-exports app code from SwapsSelector; stubbing it breaks the import cycle in tests
jest.mock(
  'src/dashboard/components/nativeFilters/SelectorsBar/SwapsModal/SwapsSelector',
  () => ({
    externalCodesApplier: (formData: unknown) => formData,
    mockColsApplier: (formData: unknown) => formData,
    factsApplier: (formData: unknown) => formData,
  }),
);

test.each([undefined, null, ''])(
  'no format (%p) keeps the axis formatter',
  format => {
    expect(getTooltipNumberFormatter(format)).toBeUndefined();
  },
);

test('original value shows every digit without scientific notation', () => {
  const formatter = getTooltipNumberFormatter('~g')!;
  expect(formatter(1234567.891)).toBe('1,234,567.891');
  expect(formatter(0.4567)).toBe('0.4567');
  expect(formatter(12)).toBe('12');
});

test.each([
  ['SMART_NUMBER', 1234567.891, '1.23M'],
  ['treshold-billion', 1234567.891, '1.2 млн'],
  [',.2f', 1234567.891, '1,234,567.89'],
  [',d', 1234567.891, '1,234,568'],
])('%s formats %p as %p', (format, value, expected) => {
  expect(getTooltipNumberFormatter(format)!(value)).toBe(expected);
});

test('missing values keep the formatter placeholder', () => {
  const formatter = getTooltipNumberFormatter(',d')!;
  expect(formatter(null)).toBe('null');
  expect(formatter(undefined)).toBe('undefined');
});

test('an invalid free-form format cannot inject HTML into the tooltip', () => {
  const formatter = getTooltipNumberFormatter('<img src=x onerror=alert(1)>')!;
  const text = formatter(5);
  expect(text).not.toContain('<img');
  expect(text).toContain('&lt;img');
});
