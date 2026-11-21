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
import { CSSProperties } from 'react';
import { DashboardLayout, LayoutItem } from 'src/dashboard/types';
import {
  CHART_TYPE,
  COLUMN_TYPE,
  DASHBOARD_GRID_TYPE,
  DYNAMIC_TYPE,
  ROW_TYPE,
  TAB_TYPE,
} from 'src/dashboard/util/componentTypes';
import {
  CHART_HEIGHT_MODE_PERCENT,
  CHART_HEIGHT_PERCENT_DEFAULT,
  CHART_VIEW_GAP_SIZE,
  GRID_BASE_UNIT,
} from 'src/dashboard/util/constants';

export function isPercentHeightMode(
  meta?: LayoutItem['meta'] | null,
): boolean {
  return (
    meta?.heightMode === CHART_HEIGHT_MODE_PERCENT &&
    typeof meta?.heightPercent === 'number' &&
    Number.isFinite(meta.heightPercent)
  );
}

export function getHeightPercent(meta?: LayoutItem['meta'] | null): number {
  if (!isPercentHeightMode(meta)) {
    return 0;
  }
  return meta!.heightPercent ?? CHART_HEIGHT_PERCENT_DEFAULT;
}

/** CHART or DYNAMIC (NativeFilterView) with heightMode=percent. */
export function isPercentHeightLeaf(
  item?: LayoutItem | null,
): boolean {
  if (!item) return false;
  return (
    (item.type === CHART_TYPE || item.type === DYNAMIC_TYPE) &&
    isPercentHeightMode(item.meta)
  );
}

/**
 * Flex-grow factor for a direct child of a vertical stack (COLUMN or GRID).
 * - CHART / DYNAMIC in %-mode → its heightPercent
 * - ROW with %-leaves → max heightPercent among direct percent children
 * - otherwise → 0 (not participating; sized by content / grid units)
 *
 * NOTE: for ROWs this is only used to decide stack membership / gap unit
 * count. Actual row slot px must use getStackChildHeightPx — siblings in a
 * row keep their own heights (max only reserves space).
 */
export function getStackChildFlexGrow(
  childId: string,
  layout: DashboardLayout,
): number {
  const child = layout[childId];
  if (!child) return 0;

  if (isPercentHeightLeaf(child)) {
    return getHeightPercent(child.meta);
  }

  if (child.type === ROW_TYPE) {
    let max = 0;
    (child.children || []).forEach(id => {
      const nested = layout[id];
      if (isPercentHeightLeaf(nested)) {
        max = Math.max(max, getHeightPercent(nested.meta));
      }
    });
    return max;
  }

  return 0;
}

/** Pixel height of a grid-mode chart (`meta.height` × grid unit). */
export function getGridHeightPx(meta?: LayoutItem['meta'] | null): number {
  const units = meta?.height;
  if (typeof units !== 'number' || !Number.isFinite(units) || units <= 0) {
    return 0;
  }
  return units * GRID_BASE_UNIT;
}

/**
 * Reserved slot height for a direct stack child.
 * - CHART / DYNAMIC %-mode → its own % of viewport
 * - ROW → max of each direct child's own height (%, or grid px)
 *   so a tall px sibling grows the row instead of overflowing the next one,
 *   while shorter %-siblings keep their individual heights.
 */
export function getStackChildHeightPx(
  childId: string,
  layout: DashboardLayout,
  viewportHeight: number,
  unitCount: number,
): number {
  const child = layout[childId];
  if (!child) return 0;

  if (child.type === CHART_TYPE || child.type === DYNAMIC_TYPE) {
    if (isPercentHeightMode(child.meta)) {
      return getPercentStackItemHeightPx(
        getHeightPercent(child.meta),
        viewportHeight,
        unitCount,
      );
    }
    return child.type === CHART_TYPE ? getGridHeightPx(child.meta) : 0;
  }

  if (child.type === ROW_TYPE) {
    let max = 0;
    (child.children || []).forEach(id => {
      const nested = layout[id];
      if (!nested) return;
      if (isPercentHeightLeaf(nested)) {
        max = Math.max(
          max,
          getPercentStackItemHeightPx(
            getHeightPercent(nested.meta),
            viewportHeight,
            unitCount,
          ),
        );
      } else if (nested.type === CHART_TYPE) {
        max = Math.max(max, getGridHeightPx(nested.meta));
      }
    });
    return max;
  }

  return 0;
}

export function stackHasPercentChildren(
  parentId: string,
  layout: DashboardLayout,
): boolean {
  const parent = layout[parentId];
  if (!parent?.children?.length) return false;
  return parent.children.some(
    childId => getStackChildFlexGrow(childId, layout) > 0,
  );
}

/**
 * Nearest vertical stacking parent:
 * prefer COLUMN (COLUMN→CHART or COLUMN→ROW→CHART),
 * else GRID / TAB (GRID→ROW→CHART).
 */
export function findStackingParentId(
  componentId: string,
  layout: DashboardLayout,
): string | null {
  const component = layout[componentId];
  if (!component) return null;

  const parents = component.parents || [];

  for (let i = parents.length - 1; i >= 0; i -= 1) {
    const parent = layout[parents[i]];
    if (parent?.type === COLUMN_TYPE) {
      return parent.id;
    }
  }

  for (let i = parents.length - 1; i >= 0; i -= 1) {
    const parent = layout[parents[i]];
    if (
      parent?.type === DASHBOARD_GRID_TYPE ||
      parent?.type === TAB_TYPE
    ) {
      return parent.id;
    }
  }

  return null;
}

/** Height of a %-height segment = sum of item px + gaps (no viewport floor). */
export function getPercentStackStyle(
  _viewportHeight: number,
  itemHeightsPx: number[] = [],
): CSSProperties {
  const gapTotal =
    Math.max(itemHeightsPx.length - 1, 0) * CHART_VIEW_GAP_SIZE;
  const contentHeight =
    itemHeightsPx.reduce((sum, h) => sum + h, 0) + gapTotal;

  return {
    // Only as tall as the %-charts themselves. A viewport-sized minHeight
    // pushed following grid/px siblings (and NativeFilterView) down as if
    // the first %-chart occupied 100%.
    height: contentHeight,
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    flexShrink: 0,
  };
}

/** Pixel height for one %-item: `heightPercent`% of (viewport − inter-item gaps). */
export function getPercentStackItemHeightPx(
  heightPercent: number,
  viewportHeight: number,
  unitCount = 1,
): number {
  if (heightPercent <= 0) {
    return 0;
  }
  const gapTotal = Math.max(unitCount - 1, 0) * CHART_VIEW_GAP_SIZE;
  const available = Math.max(viewportHeight - gapTotal, 0);
  return Math.floor(available * (heightPercent / 100));
}

/**
 * Absolute share of the viewport (may exceed 100%).
 * Pixel basis — avoids flex-grow filling and maxHeight:100% capping.
 */
export function getPercentStackItemStyle(
  heightPx: number,
  options?: { gapAfter?: boolean },
): CSSProperties {
  if (heightPx <= 0) {
    return {};
  }
  return {
    flex: `0 0 ${heightPx}px`,
    height: heightPx,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    // visible so between-row drop hit-areas / indicators aren't clipped
    overflow: 'visible',
    boxSizing: 'border-box',
    flexShrink: 0,
    ...(options?.gapAfter
      ? { marginBottom: CHART_VIEW_GAP_SIZE }
      : null),
  };
}

export type PercentStackSegment =
  | { kind: 'percent'; ids: string[]; startIndex: number }
  | { kind: 'other'; id: string; index: number };

/**
 * Keep layout order, but only consecutive %-height children share a
 * fixed viewport flex stack. Non-% siblings (px NativeFilterView, markdown)
 * stay outside so they don't steal space from 100% charts.
 */
export function partitionPercentStackChildren(
  childIds: string[],
  layout: DashboardLayout,
): PercentStackSegment[] {
  const segments: PercentStackSegment[] = [];
  let buffer: string[] = [];
  let bufferStart = 0;

  const flush = () => {
    if (buffer.length === 0) return;
    segments.push({
      kind: 'percent',
      ids: buffer,
      startIndex: bufferStart,
    });
    buffer = [];
  };

  childIds.forEach((childId, index) => {
    if (getStackChildFlexGrow(childId, layout) > 0) {
      if (buffer.length === 0) {
        bufferStart = index;
      }
      buffer.push(childId);
    } else {
      flush();
      segments.push({ kind: 'other', id: childId, index });
    }
  });
  flush();

  return segments;
}

/**
 * @deprecated Pixel math fought with CSS gutters. Prefer flex stack helpers above.
 * Kept for tests of counting logic during migration.
 */
export function countVerticalPercentUnits(
  stackingParentId: string,
  layout: DashboardLayout,
): number {
  const parent = layout[stackingParentId];
  if (!parent?.children?.length) return 1;

  let count = 0;
  parent.children.forEach(childId => {
    if (getStackChildFlexGrow(childId, layout) > 0) {
      count += 1;
    }
  });

  return Math.max(count, 1);
}

export type GetChartPercentHeightArgs = {
  componentId: string;
  layout: DashboardLayout;
  viewportHeight: number;
  gapSize?: number;
  editMode?: boolean;
};

/** @deprecated Use flex stack (`getPercentStackStyle`) instead of pixel math. */
export function getChartPercentHeightPx({
  componentId,
  layout,
  viewportHeight,
  gapSize = CHART_VIEW_GAP_SIZE,
}: GetChartPercentHeightArgs): number | null {
  const component = layout[componentId];
  if (!component || !isPercentHeightMode(component.meta)) {
    return null;
  }

  const stackingParentId = findStackingParentId(componentId, layout);
  const units = stackingParentId
    ? countVerticalPercentUnits(stackingParentId, layout)
    : 1;

  const available = Math.max(viewportHeight - (units - 1) * gapSize, 0);
  return Math.floor((component.meta.heightPercent! / 100) * available);
}
