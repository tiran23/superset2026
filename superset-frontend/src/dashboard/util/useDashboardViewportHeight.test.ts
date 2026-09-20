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
  measureViewportHeight,
  offsetTopInDocument,
} from 'src/dashboard/util/useDashboardViewportHeight';

function mockRect(el: Element, top: number, height = 40) {
  jest.spyOn(el, 'getBoundingClientRect').mockReturnValue({
    top,
    bottom: top + height,
    left: 0,
    right: 100,
    width: 100,
    height,
    x: 0,
    y: top,
    toJSON: () => ({}),
  });
}

describe('measureViewportHeight', () => {
  const originalInnerHeight = window.innerHeight;
  const originalScrollY = window.scrollY;

  afterEach(() => {
    document.body.innerHTML = '';
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: originalInnerHeight,
    });
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: originalScrollY,
    });
    jest.restoreAllMocks();
  });

  it('does not inflate when the grid scrolls up with the page', () => {
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 0,
    });

    const grid = document.createElement('div');
    grid.className = 'grid-container';
    document.body.appendChild(grid);
    mockRect(grid, 120);

    expect(offsetTopInDocument(grid)).toBe(120);
    expect(measureViewportHeight()).toBe(880);

    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      value: 80,
    });
    mockRect(grid, 40);

    expect(offsetTopInDocument(grid)).toBe(120);
    expect(measureViewportHeight()).toBe(880);
  });
});
