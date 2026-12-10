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
import type { ECharts } from 'echarts';
import { DEFAULT_FORM_DATA } from '../Timeseries/constants';

/**
 * Автоподбор размера шрифта подписей бар-чарта.
 *
 * Размер сегмента в пикселях известен только после раскладки ECharts (nice-границы
 * оси, сетка, dataZoom, выключенные в легенде серии), поэтому подбор идёт после
 * setOption: для каждой видимой подписи считается наибольший размер, при котором
 * она влезает в свой сегмент, берётся минимум по всем подписям и зажимается в
 * [min, max]. Итоговый размер получают все подписи сегментов и итогов.
 */

// Служебное поле echartOptions: transformProps → Echart.tsx, в ECharts не уходит
export const LABEL_AUTO_FIT_KEY = '__labelAutoFit';

export type LabelAutoFitSpec = {
  min: number;
  max: number;
  // режим «только итог»: подписи серий показывают итог стека, а не сегмент
  onlyTotal?: boolean;
};

export type LabelFitItem = {
  // ширина самой длинной строки текста при шрифте 1px
  textWidth: number;
  lines: number;
  // доступное место в пикселях; undefined — по этой оси не ограничено
  availWidth?: number;
  availHeight?: number;
};

// высота строки относительно размера шрифта и отступ подписи от края сегмента
export const LABEL_LINE_HEIGHT_RATIO = 1.2;
export const LABEL_PADDING = 2;
// сегменты тоньше этого — нулевые значения, вписать в них нечего
const DEGENERATE_SEGMENT_PX = 1;
const MEASURE_FONT_SIZE = 100;
const DEFAULT_FONT_FAMILY = 'sans-serif';

const toPositiveInt = (value: unknown): number | undefined => {
  const num = Math.floor(Number(value));
  return value !== '' && value != null && Number.isFinite(num) && num > 0
    ? num
    : undefined;
};

export const resolveLabelAutoFitBounds = (
  min: unknown,
  max: unknown,
): Pick<LabelAutoFitSpec, 'min' | 'max'> => {
  const lo = toPositiveInt(min) ?? DEFAULT_FORM_DATA.labelFontSizeMin ?? 8;
  const hi = toPositiveInt(max) ?? DEFAULT_FORM_DATA.labelFontSizeMax ?? 16;
  return lo <= hi ? { min: lo, max: hi } : { min: hi, max: lo };
};

export const computeAutoFitFontSize = (
  items: LabelFitItem[],
  { min, max }: LabelAutoFitSpec,
): number | null => {
  if (!items.length) {
    return null;
  }
  let fit = Infinity;
  items.forEach(({ textWidth, lines, availWidth, availHeight }) => {
    if (availWidth !== undefined && textWidth > 0) {
      fit = Math.min(fit, Math.max(0, availWidth) / textWidth);
    }
    if (availHeight !== undefined && lines > 0) {
      fit = Math.min(
        fit,
        Math.max(0, availHeight) / (lines * LABEL_LINE_HEIGHT_RATIO),
      );
    }
  });
  if (!Number.isFinite(fit)) {
    return max;
  }
  return Math.min(max, Math.max(min, Math.floor(fit)));
};

let measureContext: CanvasRenderingContext2D | null | undefined;

const getMeasureContext = () => {
  if (measureContext === undefined) {
    measureContext =
      typeof document === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d');
  }
  return measureContext;
};

const measureLines = (
  text: string,
  fontFamily: string,
  fontWeight: string,
): Pick<LabelFitItem, 'textWidth' | 'lines'> | null => {
  const ctx = getMeasureContext();
  if (!ctx) {
    return null;
  }
  ctx.font = `${fontWeight} ${MEASURE_FONT_SIZE}px ${fontFamily}`;
  const lines = text.split('\n');
  const widest = Math.max(...lines.map(line => ctx.measureText(line).width));
  return { textWidth: widest / MEASURE_FONT_SIZE, lines: lines.length };
};

// массив — ручное размещение в % от прямоугольника бара (seriesLabelPlacement custom)
const isInsidePosition = (position: unknown) =>
  typeof position !== 'string' || position.startsWith('inside');

/**
 * Собирает видимые подписи бар-серий по раскладке после setOption.
 * Скрытые подписи (порог, нули, dynamicTotalHide) отдают пустой текст и не
 * учитываются; серии, выключенные в легенде, ECharts в eachSeries не отдаёт.
 *
 * Подпись сегмента вписывается в сам сегмент (ширина и высота), если она внутри
 * него или если сегмент в стеке из нескольких видимых серий: размещение по
 * умолчанию 'outside' ставит её над сегментом, т.е. поверх соседнего. Подпись
 * над одиночным столбцом и итог ограничены только толщиной столбца.
 */
export const collectLabelFitItems = (
  chart: ECharts,
  options: Record<string, any>,
  { onlyTotal = false }: Pick<LabelAutoFitSpec, 'onlyTotal'> = {},
): LabelFitItem[] => {
  const ecModel = (chart as any).getModel?.();
  if (!ecModel) {
    return [];
  }
  const optionSeries: any[] = Array.isArray(options.series)
    ? options.series
    : [options.series];
  const items: LabelFitItem[] = [];

  const visibleByStack: Record<string, number> = {};
  ecModel.eachSeriesByType('bar', (seriesModel: any) => {
    const stack = seriesModel.get('stack');
    if (stack) {
      visibleByStack[stack] = (visibleByStack[stack] || 0) + 1;
    }
  });

  ecModel.eachSeriesByType('bar', (seriesModel: any) => {
    const data = seriesModel.getData();
    // горизонтальный бар-чарт: категории по оси Y
    const horizontalBars = seriesModel.getBaseAxis?.()?.dim === 'y';
    const stacked = (visibleByStack[seriesModel.get('stack')] || 0) > 1;
    let thickness = Infinity;

    for (let index = 0; index < data.count(); index += 1) {
      const layout = data.getItemLayout(index);
      const width = Math.abs(layout?.width);
      const height = Math.abs(layout?.height);
      if (!Number.isFinite(width) || !Number.isFinite(height)) {
        // eslint-disable-next-line no-continue
        continue;
      }
      const barThickness = horizontalBars ? height : width;
      if (barThickness > 0) {
        thickness = Math.min(thickness, barThickness);
      }
      // applyCustomSettings (formatDataLabel) кладёт label в каждый элемент
      // данных: show/position/шрифт читаем из модели элемента, не серии
      const itemModel = data.getItemModel(index);
      const inside =
        !onlyTotal &&
        (stacked || isInsidePosition(itemModel.get(['label', 'position'])));
      const fontFamily =
        itemModel.get(['label', 'fontFamily']) || DEFAULT_FONT_FAMILY;
      const fontWeight = itemModel.get(['label', 'fontWeight']) || 'normal';
      const text = itemModel.get(['label', 'show'])
        ? seriesModel.getFormattedLabel(index, 'normal')
        : undefined;
      const measured =
        text == null || String(text).trim() === ''
          ? null
          : measureLines(String(text), fontFamily, fontWeight);
      if (
        measured &&
        !(
          inside &&
          (width < DEGENERATE_SEGMENT_PX || height < DEGENERATE_SEGMENT_PX)
        )
      ) {
        if (inside) {
          items.push({
            ...measured,
            availWidth: width - 2 * LABEL_PADDING,
            availHeight: height - 2 * LABEL_PADDING,
          });
        } else {
          // подпись над/справа от столбца ограничена только его толщиной
          items.push(
            horizontalBars
              ? { ...measured, availHeight: height - 2 * LABEL_PADDING }
              : { ...measured, availWidth: width - 2 * LABEL_PADDING },
          );
        }
      }
    }

    // итоги стека рисуются markPoint'ом над столбцом той же толщины
    const markPoint = optionSeries[seriesModel.seriesIndex]?.markPoint;
    const totalFormatter = markPoint?.label?.formatter;
    if (
      Number.isFinite(thickness) &&
      markPoint?.label?.show !== false &&
      Array.isArray(markPoint?.data) &&
      typeof totalFormatter === 'function'
    ) {
      const totalFontFamily = markPoint.label.fontFamily || DEFAULT_FONT_FAMILY;
      const totalFontWeight = markPoint.label.fontWeight || 'normal';
      markPoint.data.forEach((point: any) => {
        const text = totalFormatter({ value: point?.value });
        if (text == null || String(text).trim() === '') {
          return;
        }
        const measured = measureLines(
          String(text),
          totalFontFamily,
          totalFontWeight,
        );
        if (measured) {
          items.push(
            horizontalBars
              ? { ...measured, availHeight: thickness - 2 * LABEL_PADDING }
              : { ...measured, availWidth: thickness - 2 * LABEL_PADDING },
          );
        }
      });
    }
  });

  return items;
};

const withFontSize = (datum: any, fontSize: number) =>
  datum && typeof datum === 'object' && !Array.isArray(datum) && datum.label
    ? { ...datum, label: { ...datum.label, fontSize } }
    : datum;

/**
 * Подбирает размер и проставляет его подписям и итогам бар-серий merge-setOption'ом.
 * Возвращает применённый размер; при том же размере, что `appliedFontSize`,
 * повторно setOption не вызывает. При сбое оставляет подписи как есть.
 */
export const applyLabelAutoFit = (
  chart: ECharts,
  options: Record<string, any>,
  spec: LabelAutoFitSpec,
  appliedFontSize: number | null = null,
): number | null => {
  try {
    const fontSize = computeAutoFitFontSize(
      collectLabelFitItems(chart, options, spec),
      spec,
    );
    if (fontSize === null || fontSize === appliedFontSize) {
      return fontSize ?? appliedFontSize;
    }
    const optionSeries: any[] = Array.isArray(options.series)
      ? options.series
      : [options.series];
    chart.setOption({
      series: optionSeries.map(series =>
        series?.type === 'bar'
          ? {
              label: { fontSize },
              // label элемента данных перекрывает label серии
              ...(Array.isArray(series.data)
                ? {
                    data: series.data.map((datum: any) =>
                      withFontSize(datum, fontSize),
                    ),
                  }
                : {}),
              ...(series.markPoint
                ? { markPoint: { label: { fontSize } } }
                : {}),
            }
          : {},
      ),
    });
    return fontSize;
  } catch (e) {
    return appliedFontSize;
  }
};
