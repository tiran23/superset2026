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
import domToImage from 'dom-to-image-more';
// eslint-disable-next-line import/no-extraneous-dependencies
import { getInstanceByDom } from 'echarts';
import downloadAsImage from './downloadAsImage';

jest.mock('@superset-ui/core', () => ({
  t: (text: string) => text,
  logging: { error: jest.fn() },
  supersetTheme: { colors: { grayscale: { light5: '#FFFFFF' } } },
}));

jest.mock('src/components/MessageToasts/actions', () => ({
  addWarningToast: jest.fn(),
}));

jest.mock('echarts', () => ({
  getInstanceByDom: jest.fn(),
}));

jest.mock('dom-to-image-more', () => ({
  toPng: jest.fn(),
}));

const getInstanceByDomMock = getInstanceByDom as jest.Mock;
const toPngMock = domToImage.toPng as jest.Mock;

function mockRect(
  element: HTMLElement,
  rect: { left: number; top: number; width: number; height: number },
) {
  const bounds = {
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    width: rect.width,
    height: rect.height,
    toJSON: () => ({}),
  } as DOMRect;
  Object.defineProperty(element, 'getBoundingClientRect', {
    value: () => bounds,
  });
}

test('saves a scaled snapshot and redraws echarts at the same pixel ratio', async () => {
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    value: 1,
  });

  const getDataURL = jest.fn(() => 'data:image/png;base64,chart');
  getInstanceByDomMock.mockImplementation((node: HTMLElement) =>
    node.hasAttribute('_echarts_instance_')
      ? { isDisposed: () => false, getDataURL }
      : undefined,
  );

  const root = document.createElement('div');
  root.id = 'shot';
  root.style.width = '100px';
  root.style.height = '50px';
  mockRect(root, { left: 0, top: 0, width: 100, height: 50 });

  const chart = document.createElement('div');
  chart.setAttribute('_echarts_instance_', 'ec_1');
  const bitmap = document.createElement('img');
  chart.appendChild(bitmap);
  mockRect(chart, { left: 10, top: 5, width: 80, height: 40 });
  root.appendChild(chart);
  document.body.appendChild(root);

  let clonedVisibility = '';
  let markedDuringCapture: string | null = null;
  toPngMock.mockImplementation(
    async (node: HTMLElement, options: { onclone: (clone: Node) => void }) => {
      markedDuringCapture = chart.getAttribute('data-chart-export');
      const clone = node.cloneNode(true) as HTMLElement;
      options.onclone(clone);
      clonedVisibility = (
        clone.querySelector('[_echarts_instance_] img') as HTMLElement
      ).style.visibility;
      return 'data:image/png;base64,base';
    },
  );

  const click = jest.fn();
  const createElement = document.createElement.bind(document);
  jest.spyOn(document, 'createElement').mockImplementation(((
    tagName: string,
  ) => {
    const element = createElement(tagName);
    if (tagName === 'a') {
      element.click = click;
    }
    if (tagName === 'canvas') {
      element.getContext = () => null;
    }
    return element;
  }) as typeof document.createElement);

  const OriginalImage = window.Image;
  window.Image = class {
    onload: (() => void) | null = null;

    onerror: (() => void) | null = null;

    set src(_src: string) {
      this.onload?.();
    }
  } as unknown as typeof Image;

  try {
    await downloadAsImage(
      '#shot',
      'My chart',
      true,
    )({
      currentTarget: root,
    } as never);

    expect(getDataURL).toHaveBeenCalledWith({
      type: 'png',
      pixelRatio: 2,
    });
    expect(toPngMock).toHaveBeenCalledWith(
      root,
      expect.objectContaining({
        bgcolor: '#FFFFFF',
        width: 200,
        height: 100,
        scale: 1,
        style: expect.objectContaining({
          transform: 'scale(2)',
          transformOrigin: 'top left',
          width: '100px',
          height: '50px',
        }),
      }),
    );
    const exportMarkLeft = chart.hasAttribute('data-chart-export');
    expect(markedDuringCapture).toBe('1');
    expect(clonedVisibility).toBe('hidden');
    expect(exportMarkLeft).toBe(false);
    expect(click).toHaveBeenCalled();
  } finally {
    window.Image = OriginalImage;
    (document.createElement as jest.Mock).mockRestore();
    root.remove();
  }
});
