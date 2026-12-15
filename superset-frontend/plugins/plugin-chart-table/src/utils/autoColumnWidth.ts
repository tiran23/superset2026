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
export const CONDITIONAL_FORMAT_ICON_WIDTH = 14;

/**
 * Canvas text measurement is slightly narrower than the browser's line box:
 * subpixel rounding, border-collapse, and glyphs (especially Cyrillic) that
 * paint wider than measureText reports. Without this slack the last character
 * of a word wraps.
 */
export const COLUMN_WIDTH_SLACK = 4;

const WORD_SPLIT = /\s+/;

export type ColumnWidthKind = 'text' | 'numeric';

export type ColumnWidthSpec = {
  kind: ColumnWidthKind;
  /**
   * Ширина, которую задаёт сама настройка (старая ширина столбца).
   * Автоподбор её только резервирует и не применяет.
   */
  manualWidth?: number;
  /**
   * false — колонка остаётся шириной своего содержимого и не забирает
   * остаток ширины графика. Так считаются колонки с ручным диапазоном
   * мин/макс и колонки вне column index config, например доп. атрибуты
   * продукта.
   */
  grow?: boolean;
  baseWidth: number;
};

export type MeasuredCell = {
  text: string;
  extra?: number;
  bold?: boolean;
};

let sharedCanvas: HTMLCanvasElement | null = null;
let sharedContext: CanvasRenderingContext2D | null = null;

export function createTextMeasurer(font: string): (text: string) => number {
  return (text: string) => {
    const value = text || '';
    if (typeof document === 'undefined') {
      return value.length * 7;
    }
    if (!sharedCanvas) {
      sharedCanvas = document.createElement('canvas');
      sharedContext = sharedCanvas.getContext('2d');
    }
    if (!sharedContext) {
      return value.length * 7;
    }
    sharedContext.font = font;
    return sharedContext.measureText(value).width;
  };
}

export function cssFont(
  weight: number | string,
  sizePx: number,
  family: string,
): string {
  return `${weight} ${sizePx}px ${family}`;
}

/** Pixel width of the widest whitespace-separated word. A string with no spaces is one word. */
export function widestWordWidth(
  value: unknown,
  measure: (text: string) => number,
): number {
  const text = value == null ? '' : String(value);
  const words = text.split(WORD_SPLIT).filter(word => word.length > 0);
  if (words.length === 0) {
    return 0;
  }
  let max = 0;
  words.forEach(word => {
    const width = measure(word);
    if (width > max) {
      max = width;
    }
  });
  return max;
}

type ManualWidthConfig = {
  customWidth?: boolean;
  minWidth?: number | null;
  maxWidth?: number | null;
} | null;

/**
 * Границы ручной ширины колонки. 0 и пустое поле значат «не задано»:
 * UI хранит пустой максимум как 0.
 */
export function manualWidthRange(config?: ManualWidthConfig): {
  min?: number;
  max?: number;
} {
  if (!config?.customWidth) {
    return {};
  }
  const min = Number(config.minWidth);
  const max = Number(config.maxWidth);
  return {
    min: Number.isFinite(min) && min > 0 ? min : undefined,
    max: Number.isFinite(max) && max > 0 ? max : undefined,
  };
}

/** Ширина, зажатая в ручные границы колонки. */
export function clampToManualRange(
  width: number,
  config?: ManualWidthConfig,
): number {
  const { min = 0, max = Infinity } = manualWidthRange(config);
  return Math.max(min, Math.min(width, max));
}

export function manualColumnWidth(
  config?: ManualWidthConfig,
): number | undefined {
  const { min, max } = manualWidthRange(config);
  return min ?? max;
}

export function resolveColumnKind(
  column: {
    isNumericType: boolean;
    isPercentMetric?: boolean;
    isTemporal?: boolean;
    isBoolean?: boolean;
  },
  values: unknown[],
): ColumnWidthKind {
  if (column.isPercentMetric || column.isNumericType) {
    return 'numeric';
  }
  if (column.isTemporal || column.isBoolean) {
    return 'text';
  }
  let sawNumber = false;
  let sawOther = false;
  values.forEach(value => {
    if (value == null || value === '') {
      return;
    }
    if (typeof value === 'number' && !Number.isNaN(value)) {
      sawNumber = true;
    } else {
      sawOther = true;
    }
  });
  if (sawNumber && sawOther) {
    return 'numeric';
  }
  return 'text';
}

export function columnBaseWidth({
  kind,
  headerText,
  cells,
  measure,
  measureBold,
  headerExtra = 0,
  headerChrome,
  bodyChrome,
  minWidth = 0,
}: {
  kind: ColumnWidthKind;
  headerText: string;
  cells: MeasuredCell[];
  measure: (text: string) => number;
  measureBold: (text: string) => number;
  headerExtra?: number;
  headerChrome: number;
  bodyChrome: number;
  minWidth?: number;
}): number {
  const header =
    widestWordWidth(headerText, measureBold) + headerExtra + headerChrome;
  let content = 0;
  cells.forEach(cell => {
    const measurer = cell.bold ? measureBold : measure;
    const textWidth =
      kind === 'text'
        ? widestWordWidth(cell.text, measurer)
        : measurer(cell.text || '');
    content = Math.max(content, textWidth + (cell.extra ?? 0) + bodyChrome);
  });
  return (
    Math.max(minWidth, Math.ceil(header), Math.ceil(content)) +
    COLUMN_WIDTH_SLACK
  );
}

/**
 * Fit column widths to the chart.
 * When numeric columns, alone or together with text columns, exceed the free
 * space, every automatic column keeps its base width. Leftover space is split
 * evenly across automatic columns that are allowed to grow. Manual widths and
 * columns with grow disabled stay fixed and are subtracted from the free space.
 */
export function fitColumnWidths(
  columns: ColumnWidthSpec[],
  availableWidth: number,
): number[] {
  const result = columns.map(column =>
    column.manualWidth != null ? column.manualWidth : column.baseWidth,
  );
  if (!(availableWidth > 0)) {
    return result;
  }

  const reserved = columns.reduce((sum, column) => {
    if (column.manualWidth != null) {
      return sum + column.manualWidth;
    }
    if (column.grow === false) {
      return sum + column.baseWidth;
    }
    return sum;
  }, 0);
  const available = availableWidth - reserved;
  if (!(available > 0)) {
    return result;
  }

  const autoIndexes = columns
    .map((column, index) =>
      column.manualWidth == null && column.grow !== false ? index : -1,
    )
    .filter(index => index >= 0);
  if (autoIndexes.length === 0) {
    return result;
  }

  const numericIndexes = autoIndexes.filter(
    index => columns[index].kind === 'numeric',
  );
  const textIndexes = autoIndexes.filter(
    index => columns[index].kind === 'text',
  );
  const sumNumeric = numericIndexes.reduce(
    (sum, index) => sum + columns[index].baseWidth,
    0,
  );
  const sumText = textIndexes.reduce(
    (sum, index) => sum + columns[index].baseWidth,
    0,
  );

  if (sumNumeric > available || sumNumeric + sumText > available) {
    return result;
  }

  const remainder = available - sumNumeric - sumText;
  if (remainder <= 0) {
    return result;
  }

  const share = Math.floor(remainder / autoIndexes.length);
  const leftover = remainder - share * autoIndexes.length;
  autoIndexes.forEach((index, position) => {
    const add = share + (position < leftover ? 1 : 0);
    result[index] = columns[index].baseWidth + add;
  });
  return result;
}

/** Auto widths to apply. Manual columns are undefined so existing config wins. */
export function autoWidthsToApply(
  columns: ColumnWidthSpec[],
  availableWidth: number,
): Array<number | undefined> {
  const fitted = fitColumnWidths(columns, availableWidth);
  return columns.map((column, index) =>
    column.manualWidth != null ? undefined : fitted[index],
  );
}
