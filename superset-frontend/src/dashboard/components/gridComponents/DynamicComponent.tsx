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
import React, { FC, Suspense, useCallback } from 'react';
import {
  css,
  DashboardComponentMetadata,
  JsonObject,
  styled,
  t,
} from '@superset-ui/core';
import backgroundStyleOptions from 'src/dashboard/util/backgroundStyleOptions';
import cx from 'classnames';
import { useSelector } from 'react-redux';
import { Draggable } from '../dnd/DragDroppable';
import { COLUMN_TYPE, ROW_TYPE } from '../../util/componentTypes';
import WithPopoverMenu from '../menu/WithPopoverMenu';
import ResizableContainer from '../resizable/ResizableContainer';
import ChartHeightModeControls, {
  ChartHeightMetaUpdate,
} from '../menu/ChartHeightModeControls';
import {
  BACKGROUND_TRANSPARENT,
  CHART_HEIGHT_MODE_PERCENT,
  GRID_BASE_UNIT,
  GRID_MIN_COLUMN_COUNT,
  NATIVE_FILTER_VIEW_COMPONENT_KEY,
  NATIVE_FILTER_VIEW_MIN_HEIGHT_PX,
  NATIVE_FILTER_VIEW_HEIGHT_PERCENT_DEFAULT,
} from '../../util/constants';
import {
  countVerticalPercentUnits,
  findStackingParentId,
  getHeightPercent,
  getPercentStackItemHeightPx,
  isPercentHeightMode,
} from '../../util/getChartPercentHeight';
import useDashboardViewportHeight from '../../util/useDashboardViewportHeight';
import DeleteComponentButton from '../DeleteComponentButton';
import BackgroundStyleDropdown from '../menu/BackgroundStyleDropdown';
import dashboardComponents from '../../../visualizations/presets/dashboardComponents';
import { DashboardLayout, RootState } from '../../types';

type FilterSummaryType = {
  component: JsonObject;
  parentComponent: JsonObject;
  index: number;
  depth: number;
  handleComponentDrop: (...args: any[]) => any;
  editMode: boolean;
  columnWidth: number;
  availableColumnCount: number;
  onResizeStart: Function;
  onResizeStop: Function;
  onResize: Function;
  deleteComponent: Function;
  updateComponents: Function;
  parentId: number;
  id: number;
};

/** Delete control pinned to the widget's top-right, always visible in edit mode. */
const InsetDeleteMenu = styled.div`
  ${({ theme }) => css`
    position: absolute;
    top: ${theme.gridUnit}px;
    right: ${theme.gridUnit}px;
    z-index: 110;
    opacity: 1;
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: ${theme.gridUnit}px;
    border-radius: ${theme.borderRadius}px;
    background: ${theme.colors.grayscale.light5};
    box-shadow: 0 1px 4px ${theme.colors.grayscale.light2};
  `}
`;

function resolveGridHeight(metaHeight: unknown): number {
  if (
    typeof metaHeight === 'number' &&
    Number.isFinite(metaHeight) &&
    metaHeight > 0
  ) {
    return metaHeight;
  }
  return Math.max(
    1,
    Math.round(NATIVE_FILTER_VIEW_MIN_HEIGHT_PX / GRID_BASE_UNIT),
  );
}

const DynamicComponent: FC<FilterSummaryType> = ({
  component,
  parentComponent,
  index,
  depth,
  handleComponentDrop,
  editMode,
  columnWidth,
  availableColumnCount,
  onResizeStart,
  onResizeStop,
  onResize,
  deleteComponent,
  parentId,
  updateComponents,
  id,
}) => {
  const isNativeFilterView =
    component.meta.componentKey === NATIVE_FILTER_VIEW_COMPONENT_KEY;
  const viewportHeight = useDashboardViewportHeight();
  const layout = useSelector<RootState, DashboardLayout>(
    state => state.dashboardLayout.present,
  );
  const isPercentMode =
    isNativeFilterView && isPercentHeightMode(component.meta);

  const gridHeight = resolveGridHeight(component.meta.height);

  // inherit the size of parent columns
  const widthMultiple =
    parentComponent.type === COLUMN_TYPE
      ? parentComponent.meta.width || GRID_MIN_COLUMN_COUNT
      : component.meta.width || GRID_MIN_COLUMN_COUNT;

  // %-mode: same viewport-slot math as charts (and the percent stack).
  // px-mode: content-sized (no staticHeight).
  const stackingParentId = isPercentMode
    ? findStackingParentId(String(component.id), layout)
    : null;
  const unitCount = stackingParentId
    ? countVerticalPercentUnits(stackingParentId, layout)
    : 1;
  const containerHeight = isPercentMode
    ? getPercentStackItemHeightPx(
        getHeightPercent(component.meta),
        viewportHeight,
        unitCount,
      )
    : undefined;

  const handleDeleteComponent = () => {
    deleteComponent(id, parentId);
  };

  const rowStyle = backgroundStyleOptions.find(
    opt => opt.value === (component.meta.background || BACKGROUND_TRANSPARENT),
  );

  const updateMeta = (metaKey: string, nextValue: string | number) => {
    updateComponents({
      [component.id]: {
        ...component,
        meta: {
          ...component.meta,
          [metaKey]: nextValue,
        },
      },
    });
  };

  const handleHeightModeChange = useCallback(
    (update: ChartHeightMetaUpdate) => {
      updateComponents({
        [component.id]: {
          ...component,
          meta: {
            ...component.meta,
            // Ensure grid height exists so badge never shows NaNpx
            height: resolveGridHeight(component.meta.height),
            heightMode: update.heightMode,
            ...(update.heightMode === CHART_HEIGHT_MODE_PERCENT
              ? {
                  heightPercent:
                    update.heightPercent ??
                    component.meta.heightPercent ??
                    NATIVE_FILTER_VIEW_HEIGHT_PERCENT_DEFAULT,
                }
              : {}),
          },
        },
      });
    },
    [component, updateComponents],
  );

  const { Component } = dashboardComponents.get(component.meta.componentKey);
  const dashboardData = useSelector<RootState, DashboardComponentMetadata>(
    ({ nativeFilters, dataMask }) => ({
      nativeFilters,
      dataMask,
    }),
  );

  const isContentSized = isNativeFilterView && !isPercentMode;

  return (
    <Draggable
      // @ts-ignore
      component={component}
      // @ts-ignore
      parentComponent={parentComponent}
      orientation={parentComponent.type === ROW_TYPE ? 'column' : 'row'}
      index={index}
      depth={depth}
      onDrop={handleComponentDrop}
      editMode={editMode}
      className={
        isContentSized
          ? 'dragdroppable-native-filter-view--content-sized'
          : undefined
      }
    >
      {({ dragSourceRef }) => (
        <WithPopoverMenu
          menuItems={[
            <BackgroundStyleDropdown
              id={`${component.id}-background`}
              value={component.meta.background}
              onChange={value => updateMeta('background', value)}
            />,
          ]}
          editMode={editMode}
        >
          <div
            data-test={`dashboard-${component.componentKey}`}
            className={cx(
              'dashboard-component',
              `dashboard-${component.componentKey}`,
              rowStyle?.className,
            )}
            id={component.id}
            css={
              isContentSized
                ? css`
                    height: auto !important;
                    & > .resizable-container {
                      height: auto !important;
                      max-height: none !important;
                    }
                  `
                : undefined
            }
          >
            <ResizableContainer
              // Remount on mode switch so re-resizable drops a prior fixed height
              key={isPercentMode ? 'nfv-percent' : 'nfv-content'}
              id={component.id}
              adjustableWidth={parentComponent.type === ROW_TYPE}
              widthStep={columnWidth}
              widthMultiple={widthMultiple}
              heightStep={GRID_BASE_UNIT}
              adjustableHeight={false}
              heightMultiple={gridHeight}
              staticHeight={
                isPercentMode && containerHeight && containerHeight > 0
                  ? containerHeight
                  : undefined
              }
              minWidthMultiple={GRID_MIN_COLUMN_COUNT}
              minHeightMultiple={GRID_MIN_COLUMN_COUNT}
              maxWidthMultiple={availableColumnCount + widthMultiple}
              onResizeStart={onResizeStart}
              onResize={onResize}
              onResizeStop={onResizeStop}
            >
              <div
                ref={dragSourceRef}
                className="dashboard-component"
                data-test="dashboard-component-chart-holder"
                style={{
                  position: 'relative',
                  // %-mode fills fixed box; px-mode grows with text (min 48px).
                  height: isPercentMode
                    ? '100%'
                    : isContentSized
                      ? 'auto'
                      : undefined,
                  minHeight: isContentSized
                    ? NATIVE_FILTER_VIEW_MIN_HEIGHT_PX
                    : undefined,
                  overflow: 'visible',
                }}
              >
                {editMode && isNativeFilterView && (
                  <ChartHeightModeControls
                    id={component.id}
                    heightMode={component.meta.heightMode}
                    heightPercent={
                      component.meta.heightPercent ??
                      NATIVE_FILTER_VIEW_HEIGHT_PERCENT_DEFAULT
                    }
                    gridHeight={gridHeight}
                    viewportHeight={viewportHeight}
                    previewHeightPx={
                      isPercentMode
                        ? containerHeight
                        : NATIVE_FILTER_VIEW_MIN_HEIGHT_PX
                    }
                    onChange={handleHeightModeChange}
                  />
                )}
                <div
                  style={
                    isNativeFilterView
                      ? isPercentMode
                        ? {
                            height: '100%',
                            overflow: 'hidden',
                          }
                        : {
                            height: 'auto',
                            minHeight: NATIVE_FILTER_VIEW_MIN_HEIGHT_PX,
                            overflow: 'visible',
                          }
                      : undefined
                  }
                >
                  <Suspense fallback={<div>{t('Loading...')}</div>}>
                    <Component
                      dashboardData={dashboardData}
                      heightPx={isPercentMode ? containerHeight : undefined}
                      isPercentHeight={isPercentMode}
                    />
                  </Suspense>
                </div>
                {editMode && (
                  <InsetDeleteMenu
                    data-test="dashboard-delete-component-button"
                    onMouseDown={event => event.stopPropagation()}
                    onPointerDown={event => event.stopPropagation()}
                    onClick={event => event.stopPropagation()}
                  >
                    <DeleteComponentButton onDelete={handleDeleteComponent} />
                  </InsetDeleteMenu>
                )}
              </div>
            </ResizableContainer>
          </div>
        </WithPopoverMenu>
      )}
    </Draggable>
  );
};
export default DynamicComponent;
