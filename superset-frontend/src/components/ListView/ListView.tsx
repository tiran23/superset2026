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
import { t, styled } from '@superset-ui/core';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Alert from 'src/components/Alert';
import cx from 'classnames';
import Button from 'src/components/Button';
import { AntdSwitch } from 'src/components';
import { FormLabel } from 'src/components/Form';
import Icons from 'src/components/Icons';
import IndeterminateCheckbox from 'src/components/IndeterminateCheckbox';
import Pagination from 'src/components/Pagination';
import TableCollection from 'src/components/TableCollection';
import BulkTagModal from 'src/features/tags/BulkTagModal';
import CardCollection from './CardCollection';
import FilterControls from './Filters';
import { CardSortSelect } from './CardSortSelect';
import {
  FetchDataConfig,
  Filters,
  SortColumn,
  CardSortSelectOption,
  ViewModeType,
  InternalFilter,
  FilterValue,
  FilterOperator,
} from './types';
import { ListViewError, useListViewState, SELECT_WIDTH } from './utils';
import { EmptyStateBig, EmptyStateProps } from '../EmptyState';
import { OrdersInfo } from '../../types/Orders';
import TreeSearch from '../../pages/DashboardList/TreeSearch';
import { DashboardFactsIndex } from '../../pages/DashboardList/useBooksTree';

const ListViewStyles = styled.div<{ stickyHeaderTop?: number }>`
  text-align: center;

  .superset-list-view {
    text-align: left;
    border-radius: 4px 0;
    margin: 0 ${({ theme }) => theme.gridUnit * 4}px;

    .header {
      display: flex;
      padding-bottom: ${({ theme }) => theme.gridUnit * 4}px;
      ${({ theme, stickyHeaderTop }) =>
        stickyHeaderTop !== undefined
          ? `
        position: sticky;
        top: ${stickyHeaderTop}px;
        z-index: 99;
        background-color: ${theme.colors.grayscale.light4};
      `
          : ''}

      & .controls {
        display: flex;
        flex-wrap: wrap;
        flex: 1;
        column-gap: ${({ theme }) => theme.gridUnit * 6}px;
        row-gap: ${({ theme }) => theme.gridUnit * 4}px;

        .favorite-filter {
          order: 99;
        }

        &.tree-mode {
          .tree-search-control {
            order: 1;
          }

          .tree-book-filter-wide {
            order: 2;
          }

          .favorite-filter {
            order: 3;
            margin-left: 0;
          }

          .all-dashboards-control {
            order: 4;
          }

          .tree-controls {
            order: 5;
          }
        }
      }
    }

    .body.empty table {
      margin-bottom: 0;
    }

    .body {
      overflow-x: auto;
    }

    .ant-empty {
      .ant-empty-image {
        height: auto;
      }
    }
  }

  .pagination-container {
    display: flex;
    flex-direction: column;
    justify-content: center;
    margin-bottom: ${({ theme }) => theme.gridUnit * 4}px;
  }

  .row-count-container {
    margin-top: ${({ theme }) => theme.gridUnit * 2}px;
    color: ${({ theme }) => theme.colors.grayscale.base};
  }

  .tree-book-filter-wide div {
    width: 100%;
  }
`;

const BulkSelectWrapper = styled(Alert)`
  ${({ theme }) => `
    border-radius: 0;
    margin-bottom: 0;
    color: ${theme.colors.grayscale.dark1};
    background-color: ${theme.colors.primary.light4};

    .selectedCopy {
      display: inline-block;
      padding: ${theme.gridUnit * 2}px 0;
    }

    .deselect-all, .tag-btn {
      color: ${theme.colors.primary.base};
      margin-left: ${theme.gridUnit * 4}px;
    }

    .divider {
      margin: ${`${-theme.gridUnit * 2}px 0 ${-theme.gridUnit * 2}px ${
        theme.gridUnit * 4
      }px`};
      width: 1px;
      height: ${theme.gridUnit * 8}px;
      box-shadow: inset -1px 0px 0px ${theme.colors.grayscale.light2};
      display: inline-flex;
      vertical-align: middle;
      position: relative;
    }

    .ant-alert-close-icon {
      margin-top: ${theme.gridUnit * 1.5}px;
    }
  `}
`;

const AllDashboardsContainer = styled.div`
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;

  .ant-switch {
    transform: scale(1.1);
    transform-origin: left center;
    margin-top: ${({ theme }) => theme.gridUnit}px;
  }
`;

const StyledExpandIcon = styled(Icons.ExpandAll)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const StyledCollapseIcon = styled(Icons.CollapseAll)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
  &:hover {
    color: ${({ theme }) => theme.colors.primary.base};
  }
`;

const TreeControlsContainer = styled.div`
  display: flex;
  align-items: center;
  align-self: flex-end;
  margin-left: auto;
  padding-right: ${({ theme }) => theme.gridUnit * 6}px;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 1.1}px;
`;

const bulkSelectColumnConfig = {
  Cell: ({ row }: any) => (
    <IndeterminateCheckbox {...row.getToggleRowSelectedProps()} id={row.id} />
  ),
  Header: ({ getToggleAllRowsSelectedProps }: any) => (
    <IndeterminateCheckbox
      {...getToggleAllRowsSelectedProps()}
      id="header-toggle-all"
    />
  ),
  id: 'selection',
  size: 'sm',
};

const ViewModeContainer = styled.div`
  padding-right: ${({ theme }) => theme.gridUnit * 4}px;
  margin-top: ${({ theme }) => theme.gridUnit * 5 + 1}px;
  white-space: nowrap;
  display: inline-block;

  .toggle-button {
    display: inline-block;
    border-radius: ${({ theme }) => theme.gridUnit / 2}px;
    padding: ${({ theme }) => theme.gridUnit}px;
    padding-bottom: ${({ theme }) => theme.gridUnit * 0.5}px;

    &:not(:last-child) {
      margin-right: ${({ theme }) => theme.gridUnit * 2}px;
    }
  }

  .active {
    background-color: ${({ theme }) => theme.colors.grayscale.base};
    svg {
      color: ${({ theme }) => theme.colors.grayscale.light5};
    }
  }
`;

const EmptyWrapper = styled.div`
  padding: ${({ theme }) => theme.gridUnit * 40}px 0;

  &.table {
    background: ${({ theme }) => theme.colors.grayscale.light5};
  }
`;

const ViewModeToggle = ({
  mode,
  setMode,
  showTreeView = false,
}: {
  mode: 'table' | 'card' | 'tree';
  setMode: (mode: 'table' | 'card' | 'tree') => void;
  showTreeView?: boolean;
}) => (
  <ViewModeContainer>
    {showTreeView && (
      <div
        role="button"
        tabIndex={0}
        onClick={e => {
          e.currentTarget.blur();
          setMode('tree');
        }}
        className={cx('toggle-button', { active: mode === 'tree' })}
      >
        <Icons.Layers />
      </div>
    )}

    <div
      role="button"
      tabIndex={0}
      onClick={e => {
        e.currentTarget.blur();
        setMode('card');
      }}
      className={cx('toggle-button', { active: mode === 'card' })}
    >
      <Icons.CardView />
    </div>

    <div
      role="button"
      tabIndex={0}
      onClick={e => {
        e.currentTarget.blur();
        setMode('table');
      }}
      className={cx('toggle-button', { active: mode === 'table' })}
    >
      <Icons.ListView />
    </div>
  </ViewModeContainer>
);

export interface ListViewProps<T extends object = any> {
  columns: any[];
  data: T[];
  count: number;
  pageSize: number;
  fetchData: (conf: FetchDataConfig) => any;
  refreshData: () => void;
  addSuccessToast: (msg: string) => void;
  addDangerToast: (msg: string) => void;
  loading: boolean;
  className?: string;
  initialSort?: SortColumn[];
  filters?: Filters;
  treeFilters?: Filters;
  bulkActions?: Array<{
    key: string;
    name: React.ReactNode;
    onSelect: (rows: any[]) => any;
    type?: 'primary' | 'secondary' | 'danger';
  }>;
  bulkSelectEnabled?: boolean;
  disableBulkSelect?: () => void;
  renderBulkSelectCopy?: (selects: any[]) => React.ReactNode;
  renderCard?: (row: T & { loading: boolean }) => React.ReactNode;
  renderTree?: (
    filters?: any[],
    treeFilters?: any[],
    showAllDashboards?: boolean,
    expandAllRef?: React.MutableRefObject<(() => void) | null>,
    collapseAllRef?: React.MutableRefObject<(() => void) | null>,
    clearSelectionRef?: React.MutableRefObject<(() => void) | null>,
    clearBookFilterFn?: () => void,
  ) => React.ReactNode;
  cardSortSelectOptions?: Array<CardSortSelectOption>;
  defaultViewMode?: ViewModeType;
  highlightRowId?: number;
  showThumbnails?: boolean;
  emptyState?: EmptyStateProps;
  columnsForWrapText?: string[];
  enableBulkTag?: boolean;
  bulkTagResourceName?: string;
  showViewModeToggle?: boolean;
  ordersInfo?: OrdersInfo;
  treeSelectedDashboards?: T[];
  onViewModeChange?: (viewMode: string) => void;
  treeData?: any;
  treeSearchSelectRef?: React.MutableRefObject<((result: any) => void) | null>;
  treeFavoriteStatus?: Record<number, boolean>;
  outsideDashboards?: any[];
  showAllDashboards?: boolean;
  onShowAllDashboardsChange?: (value: boolean) => void;
  stickyHeaderTop?: number;
  dashboardFacts?: DashboardFactsIndex | null;
  dashboardFactsLoading?: boolean;
  dashboardFactsError?: boolean;
  onDashboardFactsActivate?: () => void;
}

function ListView<T extends object = any>({
  columns,
  data,
  count,
  pageSize: initialPageSize,
  fetchData,
  refreshData,
  loading,
  initialSort = [],
  className = '',
  filters = [],
  treeFilters = [],
  bulkActions = [],
  bulkSelectEnabled = false,
  disableBulkSelect = () => {},
  renderBulkSelectCopy = selected => t('%s Selected', selected.length),
  renderCard,
  renderTree,
  showThumbnails,
  cardSortSelectOptions,
  defaultViewMode = 'card',
  highlightRowId,
  emptyState,
  columnsForWrapText,
  enableBulkTag = false,
  bulkTagResourceName,
  addSuccessToast,
  addDangerToast,
  ordersInfo,
  treeSelectedDashboards = [],
  onViewModeChange,
  treeData,
  treeSearchSelectRef,
  treeFavoriteStatus,
  outsideDashboards,
  showAllDashboards = false,
  onShowAllDashboardsChange,
  showViewModeToggle = false,
  stickyHeaderTop,
  dashboardFacts,
  dashboardFactsLoading,
  dashboardFactsError,
  onDashboardFactsActivate,
}: ListViewProps<T>) {
  const {
    getTableProps,
    getTableBodyProps,
    headerGroups,
    rows,
    prepareRow,
    pageCount = 1,
    gotoPage,
    applyFilterValue,
    setSortBy,
    selectedFlatRows,
    toggleAllRowsSelected,
    setViewMode,
    state: { pageIndex, pageSize, internalFilters, sortBy, viewMode },
    query,
  } = useListViewState({
    bulkSelectColumnConfig,
    bulkSelectMode: bulkSelectEnabled && Boolean(bulkActions.length),
    columns,
    count,
    data,
    fetchData,
    initialPageSize,
    initialSort,
    initialFilters: filters,
    renderCard: Boolean(renderCard),
    defaultViewMode,
    ordersInfo,
  });
  const allowBulkTagActions = bulkTagResourceName && enableBulkTag;
  const filterable = Boolean(filters.length);

  // Очистка выделения и фильтров при смене режима отображения
  useEffect(() => {
    if (onViewModeChange) {
      onViewModeChange(viewMode);
    }
    if (viewMode === 'tree') {
      toggleAllRowsSelected(false);
    }

    const searchFilterIndex = filters.findIndex(f => f.input === 'search');
    if (searchFilterIndex >= 0) {
      applyFilterValue(searchFilterIndex, '');
    }
  }, [viewMode, onViewModeChange, toggleAllRowsSelected]);

  // Для древовидного режима используем treeSelectedDashboards вместо selectedFlatRows
  const effectiveSelectedRows =
    viewMode === 'tree' && treeSelectedDashboards.length > 0
      ? treeSelectedDashboards.map(dashboard => ({ original: dashboard }))
      : selectedFlatRows;
  if (filterable) {
    const columnAccessors = columns.reduce(
      (acc, col) => ({ ...acc, [col.id || col.accessor]: true }),
      {},
    );
    filters.forEach(f => {
      if (!columnAccessors[f.id]) {
        throw new ListViewError(
          `Invalid filter config, ${f.id} is not present in columns`,
        );
      }
    });
  }

  const filterControlsRef = useRef<{ clearFilters: () => void }>(null);
  const treeFilterControlsRef = useRef<{ clearFilters: () => void }>(null);
  const treeExpandAllRef = useRef<(() => void) | null>(null);
  const treeCollapseAllRef = useRef<(() => void) | null>(null);
  const treeClearSelectionRef = useRef<(() => void) | null>(null);

  const handleClearFilterControls = useCallback(() => {
    if (query.filters) {
      filterControlsRef.current?.clearFilters();
      treeFilterControlsRef.current?.clearFilters();
    }
  }, [query.filters]);

  const handleTreeExpandAll = useCallback(() => {
    treeExpandAllRef.current?.();
  }, []);

  const handleTreeCollapseAll = useCallback(() => {
    treeCollapseAllRef.current?.();
  }, []);

  const clearBookFilter = useCallback(() => {
    const bookFilterIndex = treeFilters.findIndex(f => f.id === 'book_filter');
    if (bookFilterIndex >= 0) {
      setTreeInternalFilters(prevFilters => {
        const newFilters = [...prevFilters];
        newFilters[bookFilterIndex] = {
          ...newFilters[bookFilterIndex],
          value: undefined,
        };
        return newFilters;
      });
      treeFilterControlsRef.current?.clearFilters();
    }
  }, [treeFilters]);

  const cardViewEnabled = Boolean(renderCard);

  const [treeInternalFilters, setTreeInternalFilters] = useState<
    InternalFilter[]
  >(
    treeFilters.map(filter => ({
      id: filter.id,
      operator: filter.operator || FilterOperator.Equals,
      value: undefined,
    })),
  );

  const updateTreeFilterValue = useCallback(
    (index: number, value: FilterValue['value']) => {
      setTreeInternalFilters(prevFilters => {
        const newFilters = [...prevFilters];
        newFilters[index] = { ...newFilters[index], value };
        return newFilters;
      });
    },
    [],
  );
  const [showBulkTagModal, setShowBulkTagModal] = useState<boolean>(false);

  useEffect(() => {
    // discard selections if bulk select is disabled
    if (!bulkSelectEnabled) toggleAllRowsSelected(false);
  }, [bulkSelectEnabled, toggleAllRowsSelected]);

  useEffect(() => {
    if (!loading && pageIndex > pageCount - 1 && pageCount > 0) {
      gotoPage(0);
    }
  }, [gotoPage, loading, pageCount, pageIndex]);

  return (
    <ListViewStyles stickyHeaderTop={stickyHeaderTop}>
      {allowBulkTagActions && (
        <BulkTagModal
          show={showBulkTagModal}
          selected={effectiveSelectedRows}
          refreshData={refreshData}
          resourceName={bulkTagResourceName}
          addSuccessToast={addSuccessToast}
          addDangerToast={addDangerToast}
          onHide={() => setShowBulkTagModal(false)}
        />
      )}
      <div data-test={className} className={`superset-list-view ${className}`}>
        <div className="header">
          {cardViewEnabled && showViewModeToggle && (
            <ViewModeToggle
              mode={viewMode}
              setMode={setViewMode}
              showTreeView={!!renderTree}
            />
          )}
          <div className={`controls ${viewMode === 'tree' ? 'tree-mode' : ''}`}>
            {filterable && (
              <FilterControls
                ref={filterControlsRef}
                filters={
                  viewMode === 'tree'
                    ? filters.map(f =>
                        f.input === 'search' ? { ...f, input: undefined } : f,
                      )
                    : filters
                }
                internalFilters={internalFilters}
                updateFilterValue={applyFilterValue}
              />
            )}
            {viewMode === 'tree' &&
              treeData?.books &&
              treeSearchSelectRef?.current && (
                <div className="tree-search-control">
                  <TreeSearch
                    books={treeData.books}
                    onSelect={treeSearchSelectRef.current}
                    filters={internalFilters}
                    treeFilters={treeInternalFilters}
                    showAllDashboards={showAllDashboards}
                    favoriteStatus={treeFavoriteStatus}
                    outsideDashboards={outsideDashboards}
                    dashboardFacts={dashboardFacts}
                    dashboardFactsLoading={dashboardFactsLoading}
                    dashboardFactsError={dashboardFactsError}
                    onDashboardFactsActivate={onDashboardFactsActivate}
                    ordersInfo={ordersInfo}
                  />
                </div>
              )}
            {viewMode === 'tree' && treeFilters.length > 0 && (
              <>
                <div
                  style={{
                    display: 'inline-flex',
                    flexDirection: 'column' as const,
                    alignItems: 'flex-start',
                    opacity: showAllDashboards ? 0.5 : 1,
                    pointerEvents: showAllDashboards ? 'none' : 'auto',
                    width: SELECT_WIDTH * 1.5,
                  }}
                  className="tree-book-filter-wide"
                >
                  <FilterControls
                    ref={treeFilterControlsRef}
                    filters={treeFilters}
                    internalFilters={treeInternalFilters}
                    updateFilterValue={updateTreeFilterValue}
                  />
                </div>
                <AllDashboardsContainer className="all-dashboards-control">
                  <FormLabel>{t('Все дашборды')}</FormLabel>
                  <AntdSwitch
                    checked={showAllDashboards}
                    onChange={checked => onShowAllDashboardsChange?.(checked)}
                    data-test="all-dashboards-toggle"
                  />
                </AllDashboardsContainer>
                <TreeControlsContainer className="tree-controls">
                  <StyledExpandIcon
                    role="button"
                    tabIndex={0}
                    onClick={handleTreeExpandAll}
                    data-test="expand-all-button"
                    title={t('Развернуть все')}
                    onKeyDown={(e: React.KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleTreeExpandAll();
                      }
                    }}
                  />
                  <StyledCollapseIcon
                    role="button"
                    tabIndex={0}
                    onClick={handleTreeCollapseAll}
                    data-test="collapse-all-button"
                    title={t('Свернуть все')}
                    onKeyDown={(e: React.KeyboardEvent) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleTreeCollapseAll();
                      }
                    }}
                  />
                </TreeControlsContainer>
              </>
            )}
            {viewMode === 'card' && cardSortSelectOptions && (
              <CardSortSelect
                initialSort={sortBy}
                onChange={(value: SortColumn[]) => setSortBy(value)}
                options={cardSortSelectOptions}
              />
            )}
          </div>
        </div>
        <div className={`body ${rows.length === 0 ? 'empty' : ''}`}>
          {bulkSelectEnabled && (
            <BulkSelectWrapper
              data-test="bulk-select-controls"
              type="info"
              closable
              showIcon={false}
              onClose={disableBulkSelect}
              message={
                <>
                  <div className="selectedCopy" data-test="bulk-select-copy">
                    {renderBulkSelectCopy(effectiveSelectedRows)}
                  </div>
                  {Boolean(effectiveSelectedRows.length) && (
                    <>
                      <span
                        data-test="bulk-select-deselect-all"
                        role="button"
                        tabIndex={0}
                        className="deselect-all"
                        onClick={() => {
                          if (viewMode === 'tree') {
                            treeClearSelectionRef.current?.();
                          } else {
                            toggleAllRowsSelected(false);
                          }
                        }}
                      >
                        {t('Deselect all')}
                      </span>
                      <div className="divider" />
                      {bulkActions.map(action => (
                        <Button
                          data-test="bulk-select-action"
                          key={action.key}
                          buttonStyle={action.type}
                          cta
                          onClick={() =>
                            action.onSelect(
                              effectiveSelectedRows.map(r => r.original),
                            )
                          }
                        >
                          {action.name}
                        </Button>
                      ))}
                      {enableBulkTag && (
                        <span
                          data-test="bulk-select-tag-btn"
                          role="button"
                          tabIndex={0}
                          className="tag-btn"
                          onClick={() => setShowBulkTagModal(true)}
                        >
                          {t('Add Tag')}
                        </span>
                      )}
                    </>
                  )}
                </>
              }
            />
          )}
          {viewMode === 'card' && (
            <CardCollection
              bulkSelectEnabled={bulkSelectEnabled}
              prepareRow={prepareRow}
              renderCard={renderCard}
              rows={rows}
              loading={loading}
              showThumbnails={showThumbnails}
            />
          )}
          {viewMode === 'table' && (
            <TableCollection
              getTableProps={getTableProps}
              getTableBodyProps={getTableBodyProps}
              prepareRow={prepareRow}
              headerGroups={headerGroups}
              rows={rows}
              columns={columns}
              loading={loading}
              highlightRowId={highlightRowId}
              columnsForWrapText={columnsForWrapText}
            />
          )}
          {viewMode === 'tree' &&
            renderTree &&
            renderTree(
              internalFilters,
              treeInternalFilters,
              showAllDashboards,
              treeExpandAllRef,
              treeCollapseAllRef,
              treeClearSelectionRef,
              clearBookFilter,
            )}
          {!loading && rows.length === 0 && (
            <EmptyWrapper className={viewMode}>
              {query.filters ? (
                <EmptyStateBig
                  title={t('No results match your filter criteria')}
                  description={t('Try different criteria to display results.')}
                  image="filter-results.svg"
                  buttonAction={() => handleClearFilterControls()}
                  buttonText={t('clear all filters')}
                />
              ) : (
                <EmptyStateBig
                  {...emptyState}
                  title={emptyState?.title || t('No Data')}
                  image={emptyState?.image || 'filter-results.svg'}
                />
              )}
            </EmptyWrapper>
          )}
        </div>
      </div>
      {rows.length > 0 && viewMode !== 'tree' && (
        <div className="pagination-container">
          <Pagination
            totalPages={pageCount || 0}
            currentPage={pageCount && pageIndex < pageCount ? pageIndex + 1 : 0}
            onChange={(p: number) => gotoPage(p - 1)}
            hideFirstAndLastPageLinks
          />
          <div className="row-count-container">
            {!loading &&
              t(
                '%s-%s of %s',
                pageSize * pageIndex + (rows.length && 1),
                pageSize * pageIndex + rows.length,
                count,
              )}
          </div>
        </div>
      )}
    </ListViewStyles>
  );
}

export default ListView;
