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
import React, { CSSProperties, ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { css, styled } from '@superset-ui/core';
import { DashboardLayout, RootState } from 'src/dashboard/types';
import {
  getPercentStackItemStyle,
  getPercentStackStyle,
  getStackChildHeightPx,
  partitionPercentStackChildren,
  stackHasPercentChildren,
} from 'src/dashboard/util/getChartPercentHeight';
import useDashboardViewportHeight from 'src/dashboard/util/useDashboardViewportHeight';
import { CHART_VIEW_GAP_SIZE } from 'src/dashboard/util/constants';

export const PERCENT_STACK_ITEM_ATTR = 'data-percent-stack-item';

type Props = {
  parentId: string;
  childIds: string[];
  children: (childId: string, index: number) => ReactNode;
  className?: string;
  style?: CSSProperties;
  /**
   * Drop zones between items — rendered as siblings (not nested in the
   * chart slot) so react-dnd can hit them above chart content.
   */
  renderBetween?: (index: number) => ReactNode;
  /** Leading chrome (e.g. top droptarget) */
  renderStart?: ReactNode;
  renderEnd?: ReactNode;
  /** Consumed by styled(PercentHeightStack) wrappers; not used here */
  editMode?: boolean;
  'data-test'?: string;
};

const StackRoot = styled.div`
  ${({ theme }) => css`
    &.percent-height-flex {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: ${CHART_VIEW_GAP_SIZE}px;
      /* Grow with chart + trailing rows (NativeFilterView); don't clip them */
      height: auto !important;
      max-height: none !important;
      flex-shrink: 0;

      & > * {
        flex-shrink: 0;
      }

      .percent-height-flex-segment {
        min-height: 0;
        flex: 0 0 auto;
        position: relative;
      }

      .percent-height-flex-segment > [data-percent-stack-item] {
        min-height: 0;
        position: relative;
        /* Trap ChartHeightModeControls / delete (z-index 100+) so they
           cannot sit above sibling drop strips during drag. */
        z-index: 0;

        /* Fill the flex slot through common wrappers (COLUMN → CHART) */
        & > *,
        & .dragdroppable,
        & .with-popover-menu,
        & .grid-row,
        & .grid-column,
        & .resizable-container,
        & .dashboard-component-chart-holder {
          height: 100%;
          min-height: 0;
        }

        & .dashboard-component-chart-holder {
          position: relative;
          overflow: hidden;
          box-sizing: border-box;
        }

        /*
          ROW → CHART: the row slot is the tallest child. Each chart keeps
          its own resizable height (shorter siblings must not stretch).
          The card itself must stay inside that box — height:auto let
          header + padding exceed a small % slot and paint over the next chart.
        */
        & .grid-row {
          align-items: flex-start;
          height: auto;
          min-height: 100%;
          max-height: 100%;
          overflow: hidden;

          & > .dragdroppable,
          & .with-popover-menu,
          & .resizable-container {
            height: auto;
            min-height: 0;
            max-height: 100%;
          }

          & .resizable-container,
          & .dashboard-component-chart-holder {
            overflow: hidden;
            box-sizing: border-box;
          }

          & .dashboard-component-chart-holder {
            height: 100%;
            max-height: 100%;
            min-height: 0;
          }
        }
      }

      /*
        Between-item drop zones are siblings of stack items (height:0) so they
        don't steal layout space. Hit strip is painted above charts only while
        dragging (see DashboardWrapper .dragdroppable--drag-active).
      */
      .percent-height-flex-segment > .empty-droptarget {
        position: relative;
        height: 0 !important;
        margin: 0 !important;
        overflow: visible;
        z-index: 0;
        flex: 0 0 0px;
        width: 100%;

        &:before {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          top: ${theme.gridUnit * -2}px;
          height: ${theme.gridUnit * 4}px;
          width: 100%;
        }

        /* Match :before — parent height is 0, so height:100% overlay is invisible */
        .drop-indicator {
          top: ${theme.gridUnit * -2}px;
          height: ${theme.gridUnit * 4}px;
        }

        /* Larger target after the last %-row for dropping new rows below */
        &:last-child:before,
        &:last-child .drop-indicator {
          height: ${theme.gridUnit * 12}px;
        }
      }
    }
  `}
`;

/**
 * Vertical stack that fills the dashboard viewport. Percent-height children
 * get a fixed pixel height; gaps are item margins so droptarget siblings
 * don't inflate spacing.
 *
 * Non-% siblings (px NativeFilterView, markdown, …) stay outside the fixed
 * viewport segment so a 100% chart is not squeezed. %-mode NativeFilterView
 * participates like a chart so it does not add extra growing content.
 */
export default function PercentHeightStack({
  parentId,
  childIds,
  children,
  className,
  style,
  renderBetween,
  renderStart,
  renderEnd,
  editMode: _editMode,
  'data-test': dataTest,
}: Props) {
  const viewportHeight = useDashboardViewportHeight();
  const layout = useSelector<RootState, DashboardLayout>(
    state => state.dashboardLayout.present,
  );

  const usePercentStack = stackHasPercentChildren(parentId, layout);

  if (!usePercentStack) {
    return (
      <StackRoot className={className} style={style} data-test={dataTest}>
        {renderStart}
        {childIds.map((childId, index) => (
          <React.Fragment key={childId}>
            {children(childId, index)}
            {renderBetween?.(index)}
          </React.Fragment>
        ))}
        {renderEnd}
      </StackRoot>
    );
  }

  const segments = partitionPercentStackChildren(childIds, layout);

  return (
    <StackRoot
      className={cxClass(className, 'percent-height-flex')}
      style={style}
      data-test={dataTest}
    >
      {renderStart}
      {segments.map(segment => {
        if (segment.kind === 'other') {
          return (
            <React.Fragment key={segment.id}>
              {children(segment.id, segment.index)}
              {renderBetween?.(segment.index)}
            </React.Fragment>
          );
        }

        const itemHeights = segment.ids.map(childId =>
          getStackChildHeightPx(
            childId,
            layout,
            viewportHeight,
            segment.ids.length,
          ),
        );

        return (
          <div
            key={`percent-segment-${segment.startIndex}`}
            className="percent-height-flex-segment"
            style={getPercentStackStyle(viewportHeight, itemHeights)}
          >
            {segment.ids.map((childId, offset) => {
              const index = segment.startIndex + offset;
              const isLast = offset === segment.ids.length - 1;
              return (
                <React.Fragment key={childId}>
                  <div
                    data-percent-stack-item=""
                    style={getPercentStackItemStyle(itemHeights[offset], {
                      gapAfter: !isLast,
                    })}
                  >
                    {children(childId, index)}
                  </div>
                  {renderBetween?.(index)}
                </React.Fragment>
              );
            })}
          </div>
        );
      })}
      {renderEnd}
    </StackRoot>
  );
}

function cxClass(...parts: Array<string | undefined | false>) {
  return parts.filter(Boolean).join(' ');
}
