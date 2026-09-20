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
import { DashboardLayout } from 'src/dashboard/types';
import {
  CHART_TYPE,
  COLUMN_TYPE,
  DASHBOARD_GRID_TYPE,
  DYNAMIC_TYPE,
  ROW_TYPE,
} from 'src/dashboard/util/componentTypes';
import { CHART_VIEW_GAP_SIZE } from 'src/dashboard/util/constants';
import {
  countVerticalPercentUnits,
  findStackingParentId,
  getPercentStackItemHeightPx,
  getPercentStackItemStyle,
  getPercentStackStyle,
  getStackChildFlexGrow,
  getStackChildHeightPx,
  partitionPercentStackChildren,
  stackHasPercentChildren,
} from 'src/dashboard/util/getChartPercentHeight';

const percentMeta = (heightPercent: number) => ({
  chartId: 1,
  height: 50,
  heightMode: 'percent' as const,
  heightPercent,
  uuid: 'u',
  width: 12,
});

const gridMeta = {
  chartId: 1,
  height: 50,
  uuid: 'u',
  width: 12,
};

describe('getChartPercentHeight (flex stack)', () => {
  describe('COLUMN → CHART', () => {
    const layout: DashboardLayout = {
      ROOT_ID: {
        id: 'ROOT_ID',
        type: 'ROOT' as any,
        children: ['GRID_ID'],
        parents: [],
        meta: gridMeta as any,
      },
      GRID_ID: {
        id: 'GRID_ID',
        type: DASHBOARD_GRID_TYPE,
        children: ['ROW-1'],
        parents: ['ROOT_ID'],
        meta: gridMeta as any,
      },
      'ROW-1': {
        id: 'ROW-1',
        type: ROW_TYPE,
        children: ['COL-1'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'COL-1': {
        id: 'COL-1',
        type: COLUMN_TYPE,
        children: ['CHART-A', 'CHART-B', 'CHART-C', 'CHART-D'],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1'],
        meta: { ...gridMeta, width: 12 },
      },
      'CHART-A': {
        id: 'CHART-A',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: percentMeta(25),
      },
      'CHART-B': {
        id: 'CHART-B',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: percentMeta(25),
      },
      'CHART-C': {
        id: 'CHART-C',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: percentMeta(25),
      },
      'CHART-D': {
        id: 'CHART-D',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: percentMeta(25),
      },
    };

    it('finds COLUMN as stacking parent', () => {
      expect(findStackingParentId('CHART-A', layout)).toBe('COL-1');
    });

    it('counts 4 vertical percent units', () => {
      expect(countVerticalPercentUnits('COL-1', layout)).toBe(4);
    });

    it('exposes heightPercent as flex-grow', () => {
      expect(getStackChildFlexGrow('CHART-A', layout)).toBe(25);
      expect(stackHasPercentChildren('COL-1', layout)).toBe(true);
    });
  });

  describe('COLUMN → ROW → CHART', () => {
    const layout: DashboardLayout = {
      'COL-1': {
        id: 'COL-1',
        type: COLUMN_TYPE,
        children: ['ROW-A', 'ROW-B', 'ROW-C', 'ROW-D'],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1'],
        meta: { ...gridMeta, width: 12 },
      },
      'ROW-A': {
        id: 'ROW-A',
        type: ROW_TYPE,
        children: ['CHART-A'],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: gridMeta as any,
      },
      'ROW-B': {
        id: 'ROW-B',
        type: ROW_TYPE,
        children: ['CHART-B'],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: gridMeta as any,
      },
      'ROW-C': {
        id: 'ROW-C',
        type: ROW_TYPE,
        children: ['CHART-C'],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: gridMeta as any,
      },
      'ROW-D': {
        id: 'ROW-D',
        type: ROW_TYPE,
        children: ['CHART-D'],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1'],
        meta: gridMeta as any,
      },
      'CHART-A': {
        id: 'CHART-A',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1', 'ROW-A'],
        meta: percentMeta(25),
      },
      'CHART-B': {
        id: 'CHART-B',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1', 'ROW-B'],
        meta: percentMeta(25),
      },
      'CHART-C': {
        id: 'CHART-C',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1', 'ROW-C'],
        meta: percentMeta(25),
      },
      'CHART-D': {
        id: 'CHART-D',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-1', 'COL-1', 'ROW-D'],
        meta: percentMeta(25),
      },
    };

    it('finds COLUMN as stacking parent through ROW', () => {
      expect(findStackingParentId('CHART-A', layout)).toBe('COL-1');
    });

    it('uses ROW flex-grow from nested chart percent', () => {
      expect(getStackChildFlexGrow('ROW-A', layout)).toBe(25);
      expect(countVerticalPercentUnits('COL-1', layout)).toBe(4);
    });
  });

  describe('GRID → ROW → CHART (no column)', () => {
    const layout: DashboardLayout = {
      GRID_ID: {
        id: 'GRID_ID',
        type: DASHBOARD_GRID_TYPE,
        children: ['ROW-A', 'ROW-B'],
        parents: ['ROOT_ID'],
        meta: gridMeta as any,
      },
      'ROW-A': {
        id: 'ROW-A',
        type: ROW_TYPE,
        children: ['CHART-A'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'ROW-B': {
        id: 'ROW-B',
        type: ROW_TYPE,
        children: ['CHART-B'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'CHART-A': {
        id: 'CHART-A',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-A'],
        meta: percentMeta(50),
      },
      'CHART-B': {
        id: 'CHART-B',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-B'],
        meta: percentMeta(50),
      },
    };

    it('falls back to GRID as stacking parent', () => {
      expect(findStackingParentId('CHART-A', layout)).toBe('GRID_ID');
    });

    it('rows participate in the grid flex stack', () => {
      expect(getStackChildFlexGrow('ROW-A', layout)).toBe(50);
      expect(stackHasPercentChildren('GRID_ID', layout)).toBe(true);
    });
  });

  it('stack style matches content height (no viewport floor)', () => {
    // Lone 50% chart must not reserve a full viewport — that pushed px siblings down
    const style = getPercentStackStyle(1000, [496]);
    expect(style.height).toBe(496);
    expect(style.minHeight).toBeUndefined();
    expect(style.maxHeight).toBeUndefined();

    const twoCharts = getPercentStackStyle(1000, [400, 400]);
    expect(twoCharts.height).toBe(400 + 400 + CHART_VIEW_GAP_SIZE);

    const overflowStyle = getPercentStackStyle(1000, [1100]);
    expect(overflowStyle.height).toBe(1100);
  });

  it('item height is heightPercent of available viewport (allows >100%)', () => {
    expect(getPercentStackItemHeightPx(50, 1000, 1)).toBe(500);
    expect(getPercentStackItemHeightPx(110, 1000, 1)).toBe(1100);
    // 4 units: available = 1000 - 3*8 = 976
    expect(getPercentStackItemHeightPx(25, 1000, 4)).toBe(
      Math.floor(976 * 0.25),
    );
  });

  it('item style uses fixed pixel basis and optional gap margin', () => {
    expect(getPercentStackItemStyle(496)).toEqual(
      expect.objectContaining({
        flex: '0 0 496px',
        height: 496,
      }),
    );
    expect(getPercentStackItemStyle(496, { gapAfter: true })).toEqual(
      expect.objectContaining({
        marginBottom: CHART_VIEW_GAP_SIZE,
      }),
    );
    expect(getPercentStackItemStyle(0)).toEqual({});
  });

  it('grid-mode chart has zero flex-grow', () => {
    const layout: DashboardLayout = {
      'CHART-A': {
        id: 'CHART-A',
        type: CHART_TYPE,
        children: [],
        parents: [],
        meta: gridMeta as any,
      },
    };
    expect(getStackChildFlexGrow('CHART-A', layout)).toBe(0);
  });

  it('keeps non-percent siblings outside the viewport flex segment', () => {
    const layout: DashboardLayout = {
      GRID_ID: {
        id: 'GRID_ID',
        type: DASHBOARD_GRID_TYPE,
        children: ['ROW-A', 'ROW-FILTER'],
        parents: ['ROOT_ID'],
        meta: gridMeta as any,
      },
      'ROW-A': {
        id: 'ROW-A',
        type: ROW_TYPE,
        children: ['CHART-A'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'ROW-FILTER': {
        id: 'ROW-FILTER',
        type: ROW_TYPE,
        children: ['DYNAMIC-1'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'CHART-A': {
        id: 'CHART-A',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-A'],
        meta: percentMeta(100),
      },
      'DYNAMIC-1': {
        id: 'DYNAMIC-1',
        type: DYNAMIC_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-FILTER'],
        meta: gridMeta as any,
      },
    };

    expect(
      partitionPercentStackChildren(['ROW-A', 'ROW-FILTER'], layout),
    ).toEqual([
      { kind: 'percent', ids: ['ROW-A'], startIndex: 0 },
      { kind: 'other', id: 'ROW-FILTER', index: 1 },
    ]);
  });

  it('puts percent-mode NativeFilterView (DYNAMIC) in the viewport flex segment', () => {
    const layout: DashboardLayout = {
      GRID_ID: {
        id: 'GRID_ID',
        type: DASHBOARD_GRID_TYPE,
        children: ['ROW-A', 'ROW-FILTER'],
        parents: ['ROOT_ID'],
        meta: gridMeta as any,
      },
      'ROW-A': {
        id: 'ROW-A',
        type: ROW_TYPE,
        children: ['CHART-A'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'ROW-FILTER': {
        id: 'ROW-FILTER',
        type: ROW_TYPE,
        children: ['DYNAMIC-1'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'CHART-A': {
        id: 'CHART-A',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-A'],
        meta: percentMeta(100),
      },
      'DYNAMIC-1': {
        id: 'DYNAMIC-1',
        type: DYNAMIC_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-FILTER'],
        meta: percentMeta(10),
      },
    };

    expect(getStackChildFlexGrow('ROW-FILTER', layout)).toBe(10);
    expect(
      partitionPercentStackChildren(['ROW-A', 'ROW-FILTER'], layout),
    ).toEqual([
      {
        kind: 'percent',
        ids: ['ROW-A', 'ROW-FILTER'],
        startIndex: 0,
      },
    ]);
    expect(countVerticalPercentUnits('GRID_ID', layout)).toBe(2);
  });

  describe('ROW with side-by-side charts of different heights', () => {
    const layout: DashboardLayout = {
      GRID_ID: {
        id: 'GRID_ID',
        type: DASHBOARD_GRID_TYPE,
        children: ['ROW-A', 'ROW-B'],
        parents: ['ROOT_ID'],
        meta: gridMeta as any,
      },
      'ROW-A': {
        id: 'ROW-A',
        type: ROW_TYPE,
        children: ['CHART-LEFT', 'CHART-RIGHT'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'ROW-B': {
        id: 'ROW-B',
        type: ROW_TYPE,
        children: ['CHART-BELOW'],
        parents: ['ROOT_ID', 'GRID_ID'],
        meta: gridMeta as any,
      },
      'CHART-LEFT': {
        id: 'CHART-LEFT',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-A'],
        meta: percentMeta(25),
      },
      'CHART-RIGHT': {
        id: 'CHART-RIGHT',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-A'],
        meta: percentMeta(50),
      },
      'CHART-BELOW': {
        id: 'CHART-BELOW',
        type: CHART_TYPE,
        children: [],
        parents: ['ROOT_ID', 'GRID_ID', 'ROW-B'],
        meta: percentMeta(25),
      },
    };

    it('row flex-grow uses max percent (for stack membership)', () => {
      expect(getStackChildFlexGrow('ROW-A', layout)).toBe(50);
    });

    it('row slot height uses max of siblings, not shared stretch', () => {
      // 2 units: available = 1000 - 8 = 992
      const left = getPercentStackItemHeightPx(25, 1000, 2);
      const right = getPercentStackItemHeightPx(50, 1000, 2);
      expect(getStackChildHeightPx('ROW-A', layout, 1000, 2)).toBe(
        Math.max(left, right),
      );
      expect(left).toBeLessThan(right);
    });

    it('grows row slot when a px sibling is taller than %-siblings', () => {
      const mixed: DashboardLayout = {
        ...layout,
        'CHART-RIGHT': {
          ...layout['CHART-RIGHT'],
          meta: {
            chartId: 1,
            height: 120, // 120 * 8 = 960px
            uuid: 'u',
            width: 6,
          },
        },
      };
      const percentLeft = getPercentStackItemHeightPx(25, 1000, 2);
      expect(getStackChildHeightPx('ROW-A', mixed, 1000, 2)).toBe(
        Math.max(percentLeft, 960),
      );
      expect(getStackChildHeightPx('ROW-A', mixed, 1000, 2)).toBe(960);
    });
  });
});
