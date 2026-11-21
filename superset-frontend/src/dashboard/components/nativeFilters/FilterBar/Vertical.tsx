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

/* eslint-disable no-param-reassign */
import { FeatureFlag, isFeatureEnabled, styled, t } from '@superset-ui/core';
import cx from 'classnames';
import { throttle } from 'lodash';
import React, {
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EmptyStateSmall } from 'src/components/EmptyState';
import Icons from 'src/components/Icons';
import Loading from 'src/components/Loading';
import SelectorsControls from '../SelectorsBar/SelectorsControls';
import CrossFiltersVertical from './CrossFilters/Vertical';
import FilterControls from './FilterControls/FilterControls';
import Header from './Header';
import SelectorsHeader from '../SelectorsBar/SelectorsHeader';
import { VerticalBarProps } from './types';
import { getFilterBarTestId } from './utils';
import CustomizerHeader from '../CustomizeBar/CustomizerHeader';
import { CustomizeControlsBody } from '../CustomizeBar/CustomizeControls';
import SelectorsSetHeader from '../SelectorsBar/SelectorsSet/SelectorsSetHeader';
import SelectorsSetBody from '../SelectorsBar/SelectorsSet/SelectorsSetBody';
import { theme } from '../../../../preamble';
import { SelectionModeType } from '../SelectorsBar/SelectorsSet/types';
import {
  FactFilterBarHeader,
  FactFilterOptions,
} from '../SelectorsBar/FactFiltersModal';

const BarWrapper = styled.div<{ width: number }>`
  width: ${({ theme }) => theme.gridUnit * 8}px;

  & .ant-tabs-top > .ant-tabs-nav {
    margin: 0;
  }
  &.open {
    width: ${({ width }) => width}px; // arbitrary...
  }
`;

const Bar = styled.div<{ width: number }>`
  ${({ theme, width }) => `
    & .ant-typography-edit-content {
      left: 0;
      margin-top: 0;
      width: 100%;
    }
    position: absolute;
    top: 0;
    left: 0;
    flex-direction: column;
    flex-grow: 1;
    width: ${width}px;
    background: ${theme.colors.grayscale.light5};
    border-right: 1px solid ${theme.colors.grayscale.light2};
    border-bottom: 1px solid ${theme.colors.grayscale.light2};
    min-height: 100%;
    display: none;
    &.open {
      display: flex;
    }
  `}
`;

const CollapsedBar = styled.div<{ offset: number }>`
  ${({ theme, offset }) => `
    position: absolute;
    top: ${offset}px;
    left: 0;
    height: 100%;
    width: ${theme.gridUnit * 8}px;
    padding-top: ${theme.gridUnit * 2}px;
    display: none;
    text-align: center;
    &.open {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: ${theme.gridUnit * 2}px;
    }
    svg {
      cursor: pointer;
    }
  `}
`;

const StyledFilterIcon = styled(Icons.Filter)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
`;

const StyledSelectorIcon = styled(Icons.Selector)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
  svg {
    fill: none;
  }
`;
const StyledCustomizerIcon = styled(Icons.Edit)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
  svg {
    fill: none;
  }
`;

const FilterBarEmptyStateContainer = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit * 8}px;
`;

const FilterControlsWrapper = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  // 108px padding to make room for buttons with position: absolute
  padding-bottom: ${({ theme }) => theme.gridUnit * 27}px;
`;

const SelectorsControlsWrapper = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  padding-bottom: ${({ theme }) => theme.gridUnit * 27}px;
`;

export const FilterBarScrollContext = createContext(false);
const VerticalFilterBar: React.FC<VerticalBarProps> = ({
  filterActions,
  selectorActions,
  customizeActions,
  selectorsSetActions,
  setSelectorsSetActionsWidth,
  setFactFiltersActionsWidth,
  factFiltersActions,
  canEdit,
  dataMaskSelected,
  filtersOpen,
  selectorsOpen,
  customizerOpen,
  selectorsSetOpen,
  factFiltersOpen,
  filterValues,
  height,
  isInitialized,
  offset,
  onSelectionChange,
  toggleFiltersBar,
  toggleSelectorsBar,
  toggleCustomizerBar,
  toggleSelectorsSetBar,
  toggleFactFilterBar,
  width,
  selectors,
  updateSelected,
}) => {
  const [isScrolling, setIsScrolling] = useState(false);
  const timeout = useRef<any>();

  const [selectorsSetMode, setSelectorsSetMode] =
    useState<SelectionModeType>('all');
  const [selectorsSetWidth, setSelectorsSetWidth] = useState(
    theme.gridUnit * 165,
  );
  const [factFiltersWidth, setFactFiltersWidth] = useState(
    theme.gridUnit * 130,
  );
  const selectorsSetHeaderRef = useRef<HTMLDivElement | null>(null);

  const hasActiveSelectors = useMemo(
    () =>
      Object.values(selectors).some(
        (selector: { isActive: boolean }) => selector.isActive,
      ),
    [selectors],
  );
  // Users without CRUD Dashboard permission cannot open the standard
  // filters panel when the dashboard has at least one selector.
  const hideStandardFiltersIcon = !canEdit && hasActiveSelectors;

  useEffect(() => {
    if (hideStandardFiltersIcon && filtersOpen) {
      toggleFiltersBar(false);
    }
  }, [hideStandardFiltersIcon, filtersOpen, toggleFiltersBar]);

  useLayoutEffect(() => {
    const headerEl = selectorsSetHeaderRef.current;
    if (!headerEl || typeof ResizeObserver === 'undefined') {
      return;
    }

    const measure = (entry?: ResizeObserverEntry) => {
      const widthSource = entry?.contentRect?.width ?? headerEl.scrollWidth;
      const measuredWidth = Math.ceil(widthSource);
      const measuredWidthWithPadding = measuredWidth + theme.gridUnit * 4;
      setSelectorsSetWidth(
        measuredWidthWithPadding > theme.gridUnit * 80
          ? measuredWidthWithPadding
          : theme.gridUnit * 80,
      );
      setSelectorsSetActionsWidth(
        measuredWidthWithPadding > theme.gridUnit * 80
          ? measuredWidthWithPadding
          : theme.gridUnit * 80,
      );
      setFactFiltersWidth(
        measuredWidthWithPadding > theme.gridUnit * 100
          ? measuredWidthWithPadding
          : theme.gridUnit * 100,
      );
      setFactFiltersActionsWidth(
        measuredWidthWithPadding > theme.gridUnit * 100
          ? measuredWidthWithPadding
          : theme.gridUnit * 100,
      );
    };

    const observer = new ResizeObserver(entries => {
      measure(entries[0]);
      observer.disconnect(); // measure once to avoid resize loops
    });

    observer.observe(headerEl);
    measure();

    return () => observer.disconnect();
  }, [selectorsSetOpen]);

  const openFiltersBar = useCallback(
    () => toggleFiltersBar(true),
    [toggleFiltersBar],
  );

  const openSelectorsBar = useCallback(() => {
    toggleFactFilterBar(false);
    toggleSelectorsBar(true);
  }, [toggleFactFilterBar, toggleSelectorsBar]);

  const openCustomizerBar = useCallback(() => {
    toggleCustomizerBar(true);
    toggleSelectorsSetBar(false);
  }, [toggleCustomizerBar, toggleSelectorsSetBar]);

  const onScroll = useMemo(
    () =>
      throttle(() => {
        clearTimeout(timeout.current);
        setIsScrolling(true);
        timeout.current = setTimeout(() => {
          setIsScrolling(false);
        }, 300);
      }, 200),
    [],
  );

  useEffect(() => {
    document.onscroll = onScroll;
    return () => {
      document.onscroll = null;
    };
  }, [onScroll]);

  const tabPaneStyle = useMemo(
    () => ({ overflow: 'auto', height, overscrollBehavior: 'contain' }),
    [height],
  );

  const selectorsControls = useMemo(
    () => (
      <SelectorsControlsWrapper>
        <SelectorsControls
          selectors={selectors}
          updateSelected={updateSelected}
        />
        {Object.keys(selectors).length === 0 && (
          <FilterBarEmptyStateContainer>
            <EmptyStateSmall
              title={t('No selectors are currently added')}
              image="filter.svg"
              description={
                canEdit &&
                t(
                  'Click on "+Add/Edit Selectors" button to create new dashboard selectors',
                )
              }
            />
          </FilterBarEmptyStateContainer>
        )}
      </SelectorsControlsWrapper>
    ),
    [canEdit, selectors, updateSelected],
  );

  const customizerControls = useMemo(
    () => (
      <SelectorsControlsWrapper>
        <CustomizeControlsBody toggleFactFilterBar={toggleFactFilterBar} />
      </SelectorsControlsWrapper>
    ),
    [toggleFactFilterBar],
  );

  const factFiltersControls = useMemo(
    () => (
      <SelectorsControlsWrapper>
        <FactFilterOptions />
      </SelectorsControlsWrapper>
    ),
    [],
  );

  const selectorsSetControls = useMemo(
    () => (
      <SelectorsControlsWrapper>
        <SelectorsSetBody mode={selectorsSetMode} />
      </SelectorsControlsWrapper>
    ),
    [selectorsSetMode],
  );

  const filterControls = useMemo(
    () =>
      filterValues.length === 0 ? (
        <FilterBarEmptyStateContainer>
          <EmptyStateSmall
            title={t('No global filters are currently added')}
            image="filter.svg"
            description={
              canEdit &&
              t(
                'Click on "+Add/Edit Filters" button to create new dashboard filters',
              )
            }
          />
        </FilterBarEmptyStateContainer>
      ) : (
        <FilterControlsWrapper>
          <FilterControls
            dataMaskSelected={dataMaskSelected}
            onFilterSelectionChange={onSelectionChange}
          />
        </FilterControlsWrapper>
      ),
    [canEdit, dataMaskSelected, filterValues.length, onSelectionChange],
  );

  const crossFilters = useMemo(
    () =>
      isFeatureEnabled(FeatureFlag.DashboardCrossFilters) ? (
        <CrossFiltersVertical />
      ) : null,
    [],
  );

  return (
    <FilterBarScrollContext.Provider value={isScrolling}>
      <BarWrapper
        {...getFilterBarTestId()}
        className={cx({ open: filtersOpen || selectorsOpen })}
        width={width}
      >
        <CollapsedBar
          {...getFilterBarTestId('collapsable')}
          className={cx({ open: !filtersOpen && !selectorsOpen })}
          offset={offset}
        >
          {/* <StyledCollapseIcon
            {...getFilterBarTestId('expand-button')}
            iconSize="l"
            onClick={openFiltersBar}
          /> */}
          <StyledSelectorIcon
            {...getFilterBarTestId('selector-icon')}
            iconSize="l"
            onClick={openSelectorsBar}
          />
          {!hideStandardFiltersIcon && (
            <StyledFilterIcon
              {...getFilterBarTestId('filter-icon')}
              iconSize="l"
              onClick={openFiltersBar}
            />
          )}
          <StyledCustomizerIcon
            {...getFilterBarTestId('edit-icon')}
            iconSize="l"
            onClick={openCustomizerBar}
          />
        </CollapsedBar>
        <Bar className={cx({ open: filtersOpen })} width={width}>
          <Header toggleFiltersBar={toggleFiltersBar} />
          {!isInitialized ? (
            <div css={{ height }}>
              <Loading />
            </div>
          ) : (
            <div css={tabPaneStyle} onScroll={onScroll}>
              <>
                {crossFilters}
                {filterControls}
              </>
            </div>
          )}
          {filterActions}
        </Bar>
        <Bar className={cx({ open: selectorsOpen })} width={width}>
          <SelectorsHeader
            toggleSelectorsBar={toggleSelectorsBar}
            openCustomizerBar={openCustomizerBar}
            toggleSelectorsSetBar={toggleSelectorsSetBar}
          />
          {!isInitialized ? (
            <div css={{ height }}>
              <Loading />
            </div>
          ) : (
            <div css={tabPaneStyle} onScroll={onScroll}>
              {selectorsControls}
            </div>
          )}
          {selectorActions}
        </Bar>
        <Bar
          className={cx({ open: selectorsSetOpen })}
          width={selectorsSetWidth}
          style={{ left: width }}
        >
          <SelectorsSetHeader
            ref={selectorsSetHeaderRef}
            toggleSelectorsSetBar={toggleSelectorsSetBar}
            mode={selectorsSetMode}
            onModeChange={setSelectorsSetMode}
          />
          {!isInitialized ? (
            <div css={{ height }}>
              <Loading />
            </div>
          ) : (
            <div css={tabPaneStyle} onScroll={onScroll}>
              {selectorsSetControls}
            </div>
          )}
          {selectorsSetActions}
        </Bar>
        <Bar
          className={cx({ open: factFiltersOpen })}
          width={factFiltersWidth}
          style={{ left: width }}
        >
          <FactFilterBarHeader toggleFiltersBar={toggleFactFilterBar} />
          <div css={tabPaneStyle} onScroll={onScroll}>
            {factFiltersControls}
          </div>
          {factFiltersActions}
        </Bar>
        <Bar className={cx({ open: customizerOpen })} width={width}>
          <CustomizerHeader
            toggleCustomizerBar={toggleCustomizerBar}
            openSelectorsBar={openSelectorsBar}
            toggleFactFilterBar={toggleFactFilterBar}
          />
          {!isInitialized ? (
            <div css={{ height }}>
              <Loading />
            </div>
          ) : (
            <div css={tabPaneStyle} onScroll={onScroll}>
              {customizerControls}
            </div>
          )}
          {customizeActions}
        </Bar>
      </BarWrapper>
    </FilterBarScrollContext.Provider>
  );
};
export default React.memo(VerticalFilterBar);
