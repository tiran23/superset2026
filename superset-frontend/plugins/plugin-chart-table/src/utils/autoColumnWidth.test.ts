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
  autoWidthsToApply,
  COLUMN_WIDTH_SLACK,
  columnBaseWidth,
  fitColumnWidths,
  manualColumnWidth,
  resolveColumnKind,
  widestWordWidth,
} from './autoColumnWidth';

const px = (text: string) => text.length;

describe('widestWordWidth', () => {
  it('uses the widest whitespace-separated word', () => {
    expect(widestWordWidth('aa bbbb cc', px)).toBe(4);
  });

  it('treats a string without spaces as one word', () => {
    expect(widestWordWidth('LongToken', px)).toBe(9);
  });
});

describe('resolveColumnKind', () => {
  it('treats numbers, percents and mixed values as numeric', () => {
    expect(resolveColumnKind({ isNumericType: true }, [])).toBe('numeric');
    expect(
      resolveColumnKind({ isNumericType: false, isPercentMetric: true }, [
        '10%',
      ]),
    ).toBe('numeric');
    expect(
      resolveColumnKind({ isNumericType: false }, ['north', 12, 'south']),
    ).toBe('numeric');
  });

  it('treats dates, booleans and plain strings as text', () => {
    expect(
      resolveColumnKind({ isNumericType: false, isTemporal: true }, [
        1700000000,
      ]),
    ).toBe('text');
    expect(
      resolveColumnKind({ isNumericType: false, isBoolean: true }, [true]),
    ).toBe('text');
    expect(resolveColumnKind({ isNumericType: false }, ['only text'])).toBe(
      'text',
    );
  });
});

describe('manualColumnWidth', () => {
  it('reads a positive min or max only when custom width is enabled', () => {
    expect(manualColumnWidth({ customWidth: true, minWidth: 80 })).toBe(80);
    expect(
      manualColumnWidth({ customWidth: true, minWidth: 40, maxWidth: 120 }),
    ).toBe(40);
    expect(manualColumnWidth({ customWidth: true, maxWidth: 90 })).toBe(90);
    expect(manualColumnWidth({ customWidth: false, minWidth: 80 })).toBe(
      undefined,
    );
    expect(manualColumnWidth({ customWidth: true, minWidth: 0 })).toBe(
      undefined,
    );
  });
});

describe('columnBaseWidth', () => {
  const measure = px;
  const measureBold = (text: string) => text.length + 1;

  it('sizes text by the widest word and numbers by the full formatted value', () => {
    expect(
      columnBaseWidth({
        kind: 'text',
        headerText: 'Region name',
        cells: [{ text: 'North America' }],
        measure,
        measureBold,
        headerChrome: 0,
        bodyChrome: 0,
      }),
    ).toBe('Region'.length + 1 + COLUMN_WIDTH_SLACK);

    expect(
      columnBaseWidth({
        kind: 'numeric',
        headerText: 'Sum',
        cells: [{ text: '-1,234', extra: 14 }, { text: '10' }],
        measure,
        measureBold,
        headerChrome: 0,
        bodyChrome: 2,
      }),
    ).toBe('-1,234'.length + 14 + 2 + COLUMN_WIDTH_SLACK);
  });
});

describe('fitColumnWidths', () => {
  const text = (baseWidth: number, manualWidth?: number) => ({
    kind: 'text' as const,
    baseWidth,
    manualWidth,
  });
  const numeric = (baseWidth: number, manualWidth?: number) => ({
    kind: 'numeric' as const,
    baseWidth,
    manualWidth,
  });

  it('keeps base widths when numeric columns already fill the chart', () => {
    expect(fitColumnWidths([numeric(80), numeric(40), text(20)], 100)).toEqual([
      80, 40, 20,
    ]);
  });

  it('keeps base widths when text and numeric columns together overflow', () => {
    expect(fitColumnWidths([numeric(40), text(50), text(30)], 100)).toEqual([
      40, 50, 30,
    ]);
  });

  it('splits leftover space evenly across every automatic column', () => {
    expect(fitColumnWidths([numeric(30), text(20), text(20)], 100)).toEqual([
      40, 30, 30,
    ]);
  });

  it('does not grow a column with a manual width', () => {
    expect(
      fitColumnWidths([numeric(20), numeric(20), text(40, 40)], 100),
    ).toEqual([30, 30, 40]);
  });

  it('keeps a manual width and shares leftover space across automatic columns', () => {
    expect(
      autoWidthsToApply([text(20, 80), numeric(10), text(10)], 120),
    ).toEqual([undefined, 20, 20]);
  });

  it('does not give leftover space to a column that must stay at content width', () => {
    expect(
      fitColumnWidths(
        [numeric(30), { ...text(20), grow: false }, text(20)],
        100,
      ),
    ).toEqual([45, 20, 35]);
    expect(
      autoWidthsToApply(
        [text(40, 40), { ...text(20), grow: false }, numeric(30, 30)],
        200,
      ),
    ).toEqual([undefined, 20, undefined]);
  });
});
