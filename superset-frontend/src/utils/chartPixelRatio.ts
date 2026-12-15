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

/**
 * Backing-store ratio for an on-screen ECharts canvas.
 * Rounded up so fractional OS scaling (125%, 150%) still maps to whole pixels.
 */
export function screenDevicePixelRatio(): number {
  const dpr =
    typeof window === 'undefined' || !window.devicePixelRatio
      ? 1
      : window.devicePixelRatio;
  return Math.max(1, Math.ceil(dpr));
}

/**
 * Raster scale for a saved image. At least 2x, and never below the screen ratio,
 * so the file stays sharp when opened on the same display.
 */
export function exportPixelRatio(): number {
  return Math.max(2, screenDevicePixelRatio());
}

/** Whole CSS pixels, so a canvas bitmap is not stretched to a fractional box. */
export function snapCssPx(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}
