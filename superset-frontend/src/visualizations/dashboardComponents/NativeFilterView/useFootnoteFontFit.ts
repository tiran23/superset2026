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
import { RefObject, useLayoutEffect, useState } from 'react';
import {
  NATIVE_FILTER_VIEW_FONT_MAX,
  NATIVE_FILTER_VIEW_FONT_MIN,
} from 'src/dashboard/util/constants';

export type FootnoteFitStyle = {
  fontSize: number;
  lineClamp?: number;
  /** Exact px cap so a partial next line can't peek under the ellipsis */
  maxHeightPx?: number;
};

function clearClampStyles(el: HTMLElement) {
  el.style.removeProperty('display');
  el.style.removeProperty('-webkit-line-clamp');
  el.style.removeProperty('-webkit-box-orient');
  el.style.removeProperty('text-overflow');
  el.style.removeProperty('max-height');
}

/**
 * Fit footnote text into a fixed-height box:
 * 1) shrink font from max → min while content overflows
 * 2) at min font, apply multiline line-clamp + ellipsis
 *
 * `availableHeightPx` is the slot height from the layout (not clientHeight):
 * after clamping we set max-height to whole lines, which would shrink
 * clientHeight and feedback into a smaller clamp if we remeasured it.
 */
export default function useFootnoteFontFit(
  containerRef: RefObject<HTMLElement | null>,
  contentKey: string,
  enabled: boolean,
  availableHeightPx?: number,
): FootnoteFitStyle {
  const [fit, setFit] = useState<FootnoteFitStyle>({
    fontSize: NATIVE_FILTER_VIEW_FONT_MAX,
  });

  useLayoutEffect(() => {
    if (!enabled) {
      setFit({ fontSize: NATIVE_FILTER_VIEW_FONT_MAX });
      return undefined;
    }

    const el = containerRef.current;
    if (!el) return undefined;

    const measure = () => {
      const available =
        typeof availableHeightPx === 'number' && availableHeightPx > 0
          ? availableHeightPx
          : el.clientHeight;
      if (available <= 0) return;

      // Probe at the full slot height (inline overrides CSS max-height from a
      // previous clamp so scrollHeight reflects real content).
      clearClampStyles(el);
      el.style.overflow = 'hidden';
      el.style.height = `${available}px`;
      el.style.maxHeight = `${available}px`;

      let fontSize = NATIVE_FILTER_VIEW_FONT_MAX;
      el.style.fontSize = `${fontSize}px`;

      while (
        fontSize > NATIVE_FILTER_VIEW_FONT_MIN &&
        el.scrollHeight > available + 1
      ) {
        fontSize -= 1;
        el.style.fontSize = `${fontSize}px`;
      }

      if (el.scrollHeight <= available + 1) {
        clearClampStyles(el);
        el.style.removeProperty('height');
        el.style.removeProperty('max-height');
        setFit(prev =>
          prev.fontSize === fontSize &&
          prev.lineClamp == null &&
          prev.maxHeightPx == null
            ? prev
            : { fontSize },
        );
        return;
      }

      const styles = window.getComputedStyle(el);
      const parsedLineHeight = Number.parseFloat(styles.lineHeight);
      const lineHeightPx =
        Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
          ? parsedLineHeight
          : fontSize * 1.35;
      const lineClamp = Math.max(1, Math.floor(available / lineHeightPx));
      // Exact N×lineHeight (ceil) so the last clamped line fully fits — floor
      // clipped into it and made the ellipsis land on the penultimate line.
      // Still ≤ available, so line N+1 cannot peek underneath.
      const maxHeightPx = Math.min(
        available,
        Math.max(Math.ceil(lineHeightPx), Math.ceil(lineClamp * lineHeightPx)),
      );

      // Leave probe overrides; React applies the final maxHeight via props
      el.style.removeProperty('height');
      el.style.removeProperty('max-height');

      setFit(prev =>
        prev.fontSize === fontSize &&
        prev.lineClamp === lineClamp &&
        prev.maxHeightPx === maxHeightPx
          ? prev
          : { fontSize, lineClamp, maxHeightPx },
      );
    };

    measure();
    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(el);
    // Also watch the parent slot — our own box may shrink via max-height
    const parent = el.parentElement;
    if (parent) observer.observe(parent);
    // Text can change without contentKey or box size (async labels, star note);
    // measure() only writes el's style attribute, which is not observed here.
    const contentObserver = new MutationObserver(() => {
      measure();
    });
    contentObserver.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      contentObserver.disconnect();
      // el, not containerRef.current: a parent may detach the ref before cleanup
      clearClampStyles(el);
      el.style.removeProperty('font-size');
      el.style.removeProperty('overflow');
      el.style.removeProperty('height');
      el.style.removeProperty('max-height');
    };
  }, [availableHeightPx, containerRef, contentKey, enabled]);

  return fit;
}
