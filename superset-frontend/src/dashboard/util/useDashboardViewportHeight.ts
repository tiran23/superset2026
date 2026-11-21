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
import { useEffect, useState } from 'react';

/**
 * Prefer stable class selectors: some production builds strip `data-test`.
 * `.grid-container` / `.dashboard-content` are always present on a dashboard.
 */
function findChartAreaAnchor(): Element | null {
  return (
    document.querySelector('.grid-container') ||
    document.querySelector('.dashboard-content') ||
    document.querySelector('[data-test="dashboard-content-wrapper"]') ||
    document.querySelector('.dashboard')
  );
}

/** Scroll offset of `el` relative to the viewport (window + overflow ancestors). */
function accumulatedScrollY(el: Element): number {
  let y = window.scrollY;
  let parent = el.parentElement;
  while (
    parent &&
    parent !== document.body &&
    parent !== document.documentElement
  ) {
    y += parent.scrollTop;
    parent = parent.parentElement;
  }
  return y;
}

/** Layout offset from the document, independent of current scroll. */
export function offsetTopInDocument(el: Element): number {
  return el.getBoundingClientRect().top + accumulatedScrollY(el);
}

/**
 * Visible chart area height, independent of dashboard content size.
 *
 * Do NOT use grid/wrapper clientHeight as the source of truth when content can
 * grow — that creates a ResizeObserver feedback loop. Do NOT use the live
 * `getBoundingClientRect().top` of the grid either: scrolling (or content
 * growth that shifts the grid) shrinks `top` and inflates %-heights forever.
 *
 * Layout offset (rect.top + scrollY) is stable as content grows/scrolls;
 * tab-nav uses offsetHeight for the same reason.
 */
export function measureViewportHeight(): number {
  const anchor = findChartAreaAnchor();
  if (!anchor) {
    return window.innerHeight;
  }

  const top = offsetTopInDocument(anchor);

  const tabNav = document.querySelector(
    '.grid-container .dashboard-component-tabs > .ant-tabs-nav',
  );
  const tabNavHeight =
    tabNav instanceof HTMLElement ? tabNav.offsetHeight : 0;

  return Math.max(Math.floor(window.innerHeight - top - tabNavHeight), 0);
}

/**
 * Visible dashboard viewport height (one screen, no content-driven growth).
 */
export default function useDashboardViewportHeight(): number {
  const [height, setHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 0,
  );

  useEffect(() => {
    const resizeObserver = new ResizeObserver(() => {
      update();
    });
    const observed = new Set<Element>();

    const observe = (el: Element | null | undefined) => {
      if (!el || observed.has(el)) return;
      observed.add(el);
      resizeObserver.observe(el);
    };

    const update = () => {
      const next = measureViewportHeight();
      setHeight(prev => (prev === next ? prev : next));

      // Re-bind chrome only. Observing .grid-container / .dashboard-content
      // remeasures when %-widgets grow the grid and feeds the height loop.
      observe(document.querySelector('.dashboard-header'));
      observe(
        document.querySelector(
          '.grid-container .dashboard-component-tabs > .ant-tabs-nav',
        ),
      );
    };

    update();
    window.addEventListener('resize', update);

    // If the first paint had no grid yet, fall back was innerHeight — pick up
    // the real anchor as soon as the dashboard DOM appears.
    const mutationObserver = new MutationObserver(() => {
      update();
      if (document.querySelector('.grid-container')) {
        mutationObserver.disconnect();
      }
    });
    if (!document.querySelector('.grid-container')) {
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
      });
    }

    return () => {
      window.removeEventListener('resize', update);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, []);

  return height;
}
