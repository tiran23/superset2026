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
import { SyntheticEvent } from 'react';
import domToImage from 'dom-to-image-more';
// eslint-disable-next-line import/no-extraneous-dependencies
import { getInstanceByDom } from 'echarts';
import { kebabCase } from 'lodash';
import { logging, t, supersetTheme } from '@superset-ui/core';
import { addWarningToast } from 'src/components/MessageToasts/actions';
import { exportPixelRatio } from 'src/utils/chartPixelRatio';

const CHART_EXPORT_ATTR = 'data-chart-export';

/**
 * generate a consistent file stem from a description and date
 *
 * @param description title or description of content of file
 * @param date date when file was generated
 */
const generateFileStem = (description: string, date = new Date()) =>
  `${kebabCase(description)}-${date.toISOString().replace(/[: ]/g, '-')}`;

type ChartPatch = {
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

function readUsedCssSize(element: HTMLElement): {
  width: number;
  height: number;
} {
  const style = getComputedStyle(element);
  const width = parseFloat(style.width);
  const height = parseFloat(style.height);
  return {
    width: Number.isFinite(width) && width > 0 ? width : element.clientWidth,
    height:
      Number.isFinite(height) && height > 0 ? height : element.clientHeight,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load export image'));
    image.src = src;
  });
}

function chartNodes(root: HTMLElement): HTMLElement[] {
  return [
    ...(root.matches('[_echarts_instance_]') ? [root] : []),
    ...Array.from(root.querySelectorAll<HTMLElement>('[_echarts_instance_]')),
  ];
}

/**
 * Redraw each ECharts canvas at `scale` so the saved file keeps the on-screen
 * resolution. dom-to-image otherwise snapshots the canvas at CSS pixel size.
 * Marked nodes are hidden in the clone; the sharp bitmap is painted back on top.
 */
function collectChartPatches(root: HTMLElement, scale: number): ChartPatch[] {
  const rootRect = root.getBoundingClientRect();
  const patches: ChartPatch[] = [];
  chartNodes(root).forEach(node => {
    const chart = getInstanceByDom(node);
    if (!chart || chart.isDisposed()) return;
    const rect = node.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    try {
      const url = chart.getDataURL({
        type: 'png',
        pixelRatio: scale,
      });
      if (!url?.startsWith('data:image/png')) return;
      node.setAttribute(CHART_EXPORT_ATTR, '1');
      patches.push({
        url,
        x: (rect.left - rootRect.left) * scale,
        y: (rect.top - rootRect.top) * scale,
        width: rect.width * scale,
        height: rect.height * scale,
      });
    } catch (error) {
      logging.error('Chart image export failed', error);
    }
  });
  return patches;
}

function hideExportedCharts(clone: Node) {
  if (!(clone instanceof HTMLElement)) return;
  clone.querySelectorAll(`[${CHART_EXPORT_ATTR}]`).forEach(chart => {
    chart.querySelectorAll('img, canvas').forEach(bitmap => {
      if (bitmap instanceof HTMLElement) {
        bitmap.style.setProperty('visibility', 'hidden');
      }
    });
  });
}

async function compositeCharts(
  baseUrl: string,
  patches: ChartPatch[],
  width: number,
  height: number,
): Promise<string> {
  if (patches.length === 0) return baseUrl;
  const [base, ...images] = await Promise.all([
    loadImage(baseUrl),
    ...patches.map(patch => loadImage(patch.url)),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return baseUrl;
  ctx.drawImage(base, 0, 0, width, height);
  images.forEach((image, index) => {
    const patch = patches[index];
    ctx.drawImage(image, patch.x, patch.y, patch.width, patch.height);
  });
  return canvas.toDataURL('image/png');
}

/**
 * Create an event handler for turning an element into an image
 *
 * @param selector css selector of the parent element which should be turned into image
 * @param description name or a short description of what is being printed.
 *   Value will be normalized, and a date as well as a file extension will be added.
 * @param isExactSelector if false, searches for the closest ancestor that matches selector.
 * @returns event handler
 */
export default function downloadAsImage(
  selector: string,
  description: string,
  isExactSelector = false,
) {
  return (event: SyntheticEvent) => {
    const elementToPrint = isExactSelector
      ? document.querySelector(selector)
      : event.currentTarget.closest(selector);

    if (!(elementToPrint instanceof HTMLElement)) {
      return addWarningToast(
        t('Image download failed, please refresh and try again.'),
      );
    }

    // Mapbox controls are loaded from different origin, causing CORS error
    // See https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toDataURL#exceptions
    const filter = (node: Element) => {
      if (typeof node.className === 'string') {
        return (
          node.className !== 'mapboxgl-control-container' &&
          !node.className.includes('header-controls')
        );
      }
      return true;
    };

    const scale = exportPixelRatio();
    const bounds = elementToPrint.getBoundingClientRect();
    const outputWidth = Math.max(1, Math.round(bounds.width * scale));
    const outputHeight = Math.max(1, Math.round(bounds.height * scale));
    const usedSize = readUsedCssSize(elementToPrint);
    const marked: HTMLElement[] = [];

    const patches = collectChartPatches(elementToPrint, scale);
    chartNodes(elementToPrint).forEach(node => {
      if (node.hasAttribute(CHART_EXPORT_ATTR)) marked.push(node);
    });

    return domToImage
      .toPng(elementToPrint, {
        bgcolor: supersetTheme.colors.grayscale.light5,
        filter,
        width: outputWidth,
        height: outputHeight,
        // scale only enlarges an already-rasterized SVG. Scale the clone itself
        // so text is painted at the output resolution, and keep dom-to-image's
        // own scale at 1 to avoid stretching that bitmap a second time.
        scale: 1,
        style: {
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          width: `${usedSize.width}px`,
          height: `${usedSize.height}px`,
          margin: '0',
        },
        onclone: hideExportedCharts,
      })
      .then((dataUrl: string) =>
        compositeCharts(dataUrl, patches, outputWidth, outputHeight),
      )
      .then((dataUrl: string) => {
        const link = document.createElement('a');
        link.download = `${generateFileStem(description)}.png`;
        link.href = dataUrl;
        link.click();
      })
      .catch((error: Error) => {
        logging.error('Creating image failed', error);
      })
      .finally(() => {
        marked.forEach(node => node.removeAttribute(CHART_EXPORT_ATTR));
      });
  };
}
