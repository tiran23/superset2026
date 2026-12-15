import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useInView } from 'react-intersection-observer';
import {
  CaretDownOutlined,
  CaretUpOutlined,
  CloseOutlined,
} from '@ant-design/icons';
import { styled, t } from '@superset-ui/core';
import { AntdCheckbox, Select } from 'src/components';
import { Input } from 'src/components/Input';
import Loading from 'src/components/Loading';
import Popover from 'src/components/Popover';
import { Tooltip } from 'src/components/Tooltip';
import Icons from 'src/components/Icons';
import { useToasts } from 'src/components/MessageToasts/withToasts';
import { IconButton as ToolbarIconButton } from 'src/features/mySaves/components/IconButton';
import { QuickFilterChip } from 'src/features/mySaves/components/QuickFilterChip';
import {
  DEFAULT_ORDER_BY,
  DEFAULT_ORDER_DIRECTION,
  FILTER_COLUMNS,
  NOTIFICATIONS_PAGE_SIZE,
} from 'src/features/notifications/constants';
import {
  fetchNotificationStatus,
  fetchNotificationsPage,
  updateAllNotificationsStatus,
  updateNotificationsPriority,
  updateNotificationsStatus,
} from 'src/features/notifications/notificationsSlice';
import type {
  NotificationOrder,
  NotificationPeriodType,
  NotificationPriority,
  NotificationStatus,
  NotificationsListQuery,
  NotificationsState,
  SortDirection,
} from 'src/features/notifications/types';
import { formatUpdateAt } from 'src/features/notifications/utils';

const Page = styled.div`
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 52px);
  background: ${({ theme }) => theme.colors.grayscale.light5};
`;

const Title = styled.h1`
  margin: 0;
  padding: 16px 24px 8px;
  font-size: 20px;
`;

const Toolbar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 24px 12px;
`;

const ToolbarGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
`;

const SearchInput = styled(Input)`
  width: 240px;
`;

const FilterPanel = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  width: 280px;
`;

const FilterHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  font-weight: ${({ theme }) => theme.typography.weights.bold};
`;

const FilterClose = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-right: -4px;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.grayscale.base};
  cursor: pointer;

  &:hover {
    color: ${({ theme }) => theme.colors.grayscale.dark1};
  }
`;

const FilterField = styled.label`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit}px;
  margin: 0;
  color: ${({ theme }) => theme.colors.grayscale.base};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  font-weight: ${({ theme }) => theme.typography.weights.normal};
`;

const FieldControl = styled.div`
  width: 100%;

  && .ant-select {
    flex: 1 1 auto;
    width: 100%;
  }
`;

const CompanyInput = styled(Input)`
  width: 100%;
`;

const FilterActions = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  margin-top: ${({ theme }) => theme.gridUnit}px;
  padding-top: ${({ theme }) => theme.gridUnit * 3}px;
  border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
`;

const QuickFilters = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Counter = styled.span`
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  white-space: nowrap;
`;

const ActionButton = styled.button<{ $tone?: 'soft' | 'muted' | 'solid' }>`
  height: 32px;
  padding: 0 14px;
  border: 1px solid
    ${({ theme, $tone }) =>
      $tone ? 'transparent' : theme.colors.grayscale.light2};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  background: ${({ theme, $tone }) => {
    if ($tone === 'soft') return theme.colors.primary.light3;
    if ($tone === 'muted') return theme.colors.grayscale.light2;
    if ($tone === 'solid') return theme.colors.primary.base;
    return theme.colors.grayscale.light5;
  }};
  color: ${({ theme, $tone }) =>
    $tone === 'solid'
      ? theme.colors.grayscale.light5
      : theme.colors.grayscale.dark1};
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    cursor: default;
    opacity: 0.5;
  }

  &:not(:disabled):hover {
    background: ${({ theme, $tone }) => {
      if ($tone === 'soft') return theme.colors.primary.light2;
      if ($tone === 'muted') return theme.colors.grayscale.light1;
      if ($tone === 'solid') return theme.colors.primary.dark1;
      return theme.colors.grayscale.light5;
    }};
    border-color: ${({ theme, $tone }) =>
      $tone ? 'transparent' : theme.colors.primary.base};
    color: ${({ theme, $tone }) => {
      if ($tone === 'solid') return theme.colors.grayscale.light5;
      if ($tone === 'muted') return theme.colors.grayscale.light5;
      if ($tone) return theme.colors.grayscale.dark1;
      return theme.colors.primary.base;
    }};
  }
`;

const TableWrap = styled.div`
  overflow: auto;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  font-size: ${({ theme }) => theme.typography.sizes.m}px;

  table-layout: fixed;

  th {
    padding: 8px 12px;
    color: ${({ theme }) => theme.colors.grayscale.dark2};
    font-weight: ${({ theme }) => theme.typography.weights.bold};
    text-align: left;
    vertical-align: bottom;
    overflow: hidden;
  }

  th.check,
  td.check,
  th.dot,
  td.dot {
    width: 48px;
  }

  th.base,
  td.base {
    width: 50%;
  }

  td {
    padding: 10px 12px;
    border-top: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
    vertical-align: middle;
  }

  td.wrap {
    white-space: normal;
    overflow-wrap: anywhere;
  }
`;

const SortHeader = styled.button`
  display: flex;
  align-items: flex-end;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: ${({ theme }) => theme.colors.grayscale.dark2};
  font-weight: ${({ theme }) => theme.typography.weights.bold};
  text-align: left;
  cursor: pointer;
`;

const SortLabel = styled.span`
  min-width: 0;
`;

const Carets = styled.span`
  display: inline-flex;
  flex-direction: column;
  flex-shrink: 0;
  font-size: 9px;
  line-height: 0.75;
`;

const CaretIcon = styled.span<{ active: boolean }>`
  color: ${({ theme, active }) =>
    active ? theme.colors.primary.base : theme.colors.grayscale.light1};
`;

const Row = styled.tr<{
  highlighted: boolean;
  selected: boolean;
  clickable: boolean;
}>`
  background: ${({ theme, highlighted, selected }) => {
    if (selected) return theme.colors.primary.light3;
    if (highlighted) return theme.colors.primary.light4;
    return 'transparent';
  }};
  font-weight: ${({ theme, highlighted }) =>
    highlighted
      ? theme.typography.weights.bold
      : theme.typography.weights.normal};
  cursor: ${({ clickable }) => (clickable ? 'pointer' : 'default')};
`;

const DotButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
  border: none;
  background: transparent;
  cursor: pointer;
`;

const Dot = styled.span<{ priority: boolean }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ theme, priority }) =>
    priority ? theme.colors.alert.base : theme.colors.grayscale.light1};
`;

const Footer = styled.div`
  display: flex;
  justify-content: center;
  min-height: 48px;
  padding: 12px;
`;

const SORT_COLUMNS = [
  { key: 'order_name', label: 'Base', wrap: true, sortable: true },
  { key: 'period_type', label: 'Granularity', wrap: false, sortable: true },
  { key: 'updated_at', label: 'Update date', wrap: false, sortable: true },
  {
    key: 'last_period',
    label: 'Last available period',
    wrap: false,
    sortable: false,
  },
  { key: 'company_name', label: 'Company', wrap: true, sortable: true },
] as const;

type SortColumn = Extract<
  (typeof SORT_COLUMNS)[number],
  { sortable: true }
>['key'];

type ColumnFilters = {
  priority: '' | NotificationPriority;
  periodType: '' | NotificationPeriodType;
  companyName: string;
};

const EMPTY_FILTERS: ColumnFilters = {
  priority: '',
  periodType: '',
  companyName: '',
};

const sameFilters = (left: ColumnFilters, right: ColumnFilters) =>
  left.priority === right.priority &&
  left.periodType === right.periodType &&
  left.companyName.trim() === right.companyName.trim();

const ALL_OPTION = 'all';

function FilterSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | '';
  options: { value: T; label: string }[];
  onChange: (value: T | '') => void;
}) {
  return (
    <FilterField>
      {label}
      <FieldControl>
        <Select
          ariaLabel={label}
          showSearch={false}
          allowClear={false}
          value={value || ALL_OPTION}
          options={[{ value: ALL_OPTION, label: t('All') }, ...options]}
          onChange={next => {
            const picked = typeof next === 'string' ? next : ALL_OPTION;
            onChange(picked === ALL_OPTION ? '' : (picked as T));
          }}
        />
      </FieldControl>
    </FilterField>
  );
}

const cellText = (order: NotificationOrder, key: SortColumn) => {
  switch (key) {
    case 'order_name':
      return order.order_name;
    case 'period_type':
      return order.order_type === 'week' ? t('Weeks') : t('Months');
    case 'updated_at':
      return formatUpdateAt(order.updated_at);
    case 'last_period':
      return order.last_period;
    case 'company_name':
      return order.company_name;
    default:
      return '';
  }
};

const MyOrders = () => {
  const dispatch = useDispatch();
  const { addDangerToast } = useToasts();
  const {
    list,
    total,
    listLoading,
    listLoadingMore,
    listError,
    hasMore,
    loadedPage,
  } = useSelector((state: { notifications: NotificationsState }) => ({
    list: state.notifications.orders.list,
    total: state.notifications.orders.total,
    listLoading: state.notifications.listLoading,
    listLoadingMore: state.notifications.listLoadingMore,
    listError: state.notifications.listError,
    hasMore: state.notifications.hasMore,
    loadedPage: state.notifications.loadedPage,
  }));

  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [appliedFilters, setAppliedFilters] =
    useState<ColumnFilters>(EMPTY_FILTERS);
  const [draftFilters, setDraftFilters] =
    useState<ColumnFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [readStatus, setReadStatus] = useState<'' | NotificationStatus>('');
  const [orderBy, setOrderBy] = useState<SortColumn>(DEFAULT_ORDER_BY);
  const [orderDirection, setOrderDirection] = useState<SortDirection>(
    DEFAULT_ORDER_DIRECTION,
  );
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchDraft.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  const query = useMemo(() => {
    const filter: NotificationsListQuery['filter'] = [];
    if (search) {
      filter.push({ column: FILTER_COLUMNS.orderName, value: search });
    }
    if (appliedFilters.priority) {
      filter.push({
        column: FILTER_COLUMNS.priority,
        value: appliedFilters.priority,
      });
    }
    if (readStatus) {
      filter.push({
        column: FILTER_COLUMNS.status,
        value: readStatus,
      });
    }
    if (appliedFilters.periodType) {
      filter.push({
        column: FILTER_COLUMNS.periodType,
        value: appliedFilters.periodType,
      });
    }
    if (appliedFilters.companyName) {
      filter.push({
        column: FILTER_COLUMNS.companyName,
        value: appliedFilters.companyName,
      });
    }
    return {
      filter,
      order_by: orderBy,
      order_direction: orderDirection,
      page_size: NOTIFICATIONS_PAGE_SIZE,
    };
  }, [search, appliedFilters, readStatus, orderBy, orderDirection]);

  useEffect(() => {
    setSelectedIds([]);
    dispatch(
      fetchNotificationsPage({
        ...query,
        page_number: 1,
        append: false,
      }),
    );
  }, [dispatch, query]);

  useEffect(() => {
    if (listError) addDangerToast(listError);
  }, [addDangerToast, listError]);

  useEffect(() => {
    if (!listLoadingMore) loadingMoreRef.current = false;
  }, [listLoadingMore]);

  const loadMore = useCallback(() => {
    if (loadingMoreRef.current || !hasMore || listLoading || listLoadingMore) {
      return;
    }
    loadingMoreRef.current = true;
    dispatch(
      fetchNotificationsPage({
        ...query,
        page_number: loadedPage + 1,
        append: true,
      }),
    );
  }, [dispatch, hasMore, listLoading, listLoadingMore, loadedPage, query]);

  const [observeListEnd, isListEndInView] = useInView({
    rootMargin: '0px 0px 300px 0px',
  });

  useEffect(() => {
    if (isListEndInView) loadMore();
  }, [isListEndInView, loadMore]);

  const reloadFirstPage = useCallback(() => {
    dispatch(
      fetchNotificationsPage({
        ...query,
        page_number: 1,
        append: false,
      }),
    );
  }, [dispatch, query]);

  const refreshStatus = useCallback(() => {
    dispatch(fetchNotificationStatus({ notify: false }));
  }, [dispatch]);

  const run = useCallback(
    async (action: unknown) => {
      setIsSaving(true);
      try {
        const result = (await dispatch(action as never)) as {
          meta?: { requestStatus?: string };
          error?: { message?: string };
        };
        if (result?.meta?.requestStatus === 'rejected') {
          addDangerToast(
            result.error?.message || t('Failed to update notifications'),
          );
          return false;
        }
        refreshStatus();
        return true;
      } catch (error) {
        addDangerToast(
          error instanceof Error
            ? error.message
            : t('Failed to update notifications'),
        );
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [addDangerToast, dispatch, refreshStatus],
  );

  const selected = selectedIds;
  const allLoadedSelected =
    list.length > 0 && list.every(item => selected.includes(item.order_id));
  const someSelected = selected.length > 0;

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? list.map(item => item.order_id) : []);
  };

  const toggleOne = (id: number, checked: boolean) => {
    setSelectedIds(prev =>
      checked ? [...prev, id] : prev.filter(itemId => itemId !== id),
    );
  };

  const changeSort = (column: SortColumn) => {
    if (column === orderBy) {
      setOrderDirection(current => (current === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setOrderBy(column);
    setOrderDirection(column === 'updated_at' ? 'desc' : 'asc');
  };

  const toggleOrderPriority = async (order: NotificationOrder) => {
    const priority: NotificationPriority =
      order.priority === 'priority' ? 'non_priority' : 'priority';
    const ok = await run(
      updateNotificationsPriority({
        order_ids: [order.order_id],
        priority,
      }),
    );
    if (!ok) return;
    if (appliedFilters.priority) reloadFirstPage();
  };

  const markOrderRead = async (order: NotificationOrder) => {
    if (order.status !== 'unread') return;
    await run(
      updateNotificationsStatus({
        order_ids: [order.order_id],
        status: 'read',
      }),
    );
  };

  const setPriority = async (priority: NotificationPriority) => {
    if (!selected.length) return;
    const ok = await run(
      updateNotificationsPriority({ order_ids: selected, priority }),
    );
    if (!ok) return;
    setSelectedIds([]);
    if (appliedFilters.priority) reloadFirstPage();
  };

  const markSelectedRead = async () => {
    if (!selected.length) return;
    const ok = await run(
      updateNotificationsStatus({ order_ids: selected, status: 'read' }),
    );
    if (ok) setSelectedIds([]);
  };

  const markAllRead = async () => {
    const ok = await run(
      updateAllNotificationsStatus({ filter: query.filter, status: 'read' }),
    );
    if (ok) {
      setSelectedIds([]);
      reloadFirstPage();
    }
  };

  const selectedOrders = list.filter(item => selected.includes(item.order_id));
  const selectionIsPriority =
    selectedOrders.length > 0 &&
    selectedOrders.every(item => item.priority === 'priority');

  const applySelectionPriority = () => {
    setPriority(selectionIsPriority ? 'non_priority' : 'priority');
  };

  const commitFilters = (next: ColumnFilters) => {
    const normalized = { ...next, companyName: next.companyName.trim() };
    setDraftFilters(normalized);
    setFiltersOpen(false);
    // Новый объект фильтров сам перезапускает загрузку через query.
    // Повторно дергать список здесь нельзя: уйдёт второй запрос.
    if (sameFilters(normalized, appliedFilters)) {
      reloadFirstPage();
      return;
    }
    setAppliedFilters(normalized);
  };

  const updateDraft = (patch: Partial<ColumnFilters>) => {
    setDraftFilters(current => ({ ...current, ...patch }));
  };

  const hasAppliedFilters = !sameFilters(appliedFilters, EMPTY_FILTERS);

  const toggleReadStatus = (next: NotificationStatus) => {
    setReadStatus(current => (current === next ? '' : next));
  };

  return (
    <Page data-test="my-orders-page">
      <Title>{t('My orders')}</Title>
      <Toolbar>
        <ToolbarGroup>
          <SearchInput
            allowClear
            placeholder={t('Search by base name')}
            value={searchDraft}
            onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
              setSearchDraft(event.target.value);
              if (event.type === 'click' && !event.target.value) setSearch('');
            }}
            onPressEnter={() => setSearch(searchDraft.trim())}
            data-test="notifications-search"
          />
          <Popover
            trigger="click"
            placement="bottomLeft"
            visible={filtersOpen}
            onVisibleChange={open => {
              if (open) setDraftFilters(appliedFilters);
              setFiltersOpen(open);
            }}
            content={
              <FilterPanel>
                <FilterHeader>
                  {t('Filter')}
                  <FilterClose
                    type="button"
                    aria-label={t('Close')}
                    onClick={() => setFiltersOpen(false)}
                  >
                    <CloseOutlined />
                  </FilterClose>
                </FilterHeader>
                <FilterSelect<NotificationPriority>
                  label={t('Priority')}
                  value={draftFilters.priority}
                  options={[
                    { value: 'priority', label: t('Priorities') },
                    { value: 'non_priority', label: t('Non-priority') },
                  ]}
                  onChange={priority => updateDraft({ priority })}
                />
                <FilterSelect<NotificationPeriodType>
                  label={t('Granularity')}
                  value={draftFilters.periodType}
                  options={[
                    { value: 'month', label: t('Months') },
                    { value: 'week', label: t('Weeks') },
                  ]}
                  onChange={periodType => updateDraft({ periodType })}
                />
                <FilterField>
                  {t('Company')}
                  <CompanyInput
                    allowClear
                    value={draftFilters.companyName}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                      updateDraft({ companyName: event.target.value })
                    }
                  />
                </FilterField>
                <FilterActions>
                  <ActionButton
                    type="button"
                    onClick={() => commitFilters(EMPTY_FILTERS)}
                  >
                    {t('Reset')}
                  </ActionButton>
                  <ActionButton
                    type="button"
                    $tone="solid"
                    onClick={() => commitFilters(draftFilters)}
                  >
                    {t('Apply')}
                  </ActionButton>
                </FilterActions>
              </FilterPanel>
            }
          >
            <ToolbarIconButton
              variant="outlined"
              className={hasAppliedFilters ? 'active' : undefined}
              aria-label={t('Filter')}
            >
              <Icons.FilterIcon iconSize="xl" viewBox="0 0 14 14" />
            </ToolbarIconButton>
          </Popover>
          <ToolbarIconButton
            variant="outlined"
            tooltip={t('Reset filter')}
            disabled={!hasAppliedFilters}
            onClick={() => commitFilters(EMPTY_FILTERS)}
          >
            <Icons.FilterResetIcon iconSize="xl" viewBox="0 0 14 14" />
          </ToolbarIconButton>
          <QuickFilters>
            <QuickFilterChip
              type="button"
              aria-pressed={readStatus === 'unread'}
              onClick={() => toggleReadStatus('unread')}
            >
              {t('Unread')}
            </QuickFilterChip>
            <QuickFilterChip
              type="button"
              aria-pressed={readStatus === 'read'}
              onClick={() => toggleReadStatus('read')}
            >
              {t('Read bases')}
            </QuickFilterChip>
          </QuickFilters>
        </ToolbarGroup>
        <ToolbarGroup>
          <Counter>{t('Selected %s of %s', selected.length, total)}</Counter>
          <ActionButton
            type="button"
            $tone="soft"
            disabled={!someSelected || isSaving}
            onClick={applySelectionPriority}
          >
            {t('Apply priority')}
          </ActionButton>
          <ActionButton
            type="button"
            $tone="muted"
            disabled={!someSelected || isSaving}
            onClick={markSelectedRead}
          >
            {t('Viewed')}
          </ActionButton>
          <ActionButton
            type="button"
            $tone="solid"
            disabled={total === 0 || isSaving}
            onClick={markAllRead}
          >
            {t('View all')}
          </ActionButton>
        </ToolbarGroup>
      </Toolbar>
      <TableWrap>
        <Table>
          <thead>
            <tr>
              <th className="check">
                <AntdCheckbox
                  checked={allLoadedSelected}
                  indeterminate={someSelected && !allLoadedSelected}
                  disabled={list.length === 0}
                  onChange={event => toggleAll(event.target.checked)}
                />
              </th>
              <th className="dot" aria-label={t('Priority')} />
              {SORT_COLUMNS.map(column => (
                <th
                  key={column.key}
                  className={column.key === 'order_name' ? 'base' : undefined}
                >
                  {column.sortable ? (
                    <SortHeader
                      type="button"
                      onClick={() => changeSort(column.key)}
                    >
                      <SortLabel>{t(column.label)}</SortLabel>
                      <Carets>
                        <CaretIcon
                          active={
                            orderBy === column.key && orderDirection === 'asc'
                          }
                        >
                          <CaretUpOutlined />
                        </CaretIcon>
                        <CaretIcon
                          active={
                            orderBy === column.key && orderDirection === 'desc'
                          }
                        >
                          <CaretDownOutlined />
                        </CaretIcon>
                      </Carets>
                    </SortHeader>
                  ) : (
                    <SortLabel>{t(column.label)}</SortLabel>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map(order => {
              const checked = selected.includes(order.order_id);
              return (
                <Row
                  key={order.order_id}
                  highlighted={order.status === 'unread'}
                  selected={checked}
                  clickable={order.status === 'unread'}
                  onClick={() => markOrderRead(order)}
                  data-test={`notification-order-${order.order_id}`}
                >
                  <td className="check">
                    <AntdCheckbox
                      checked={checked}
                      onChange={event =>
                        toggleOne(order.order_id, event.target.checked)
                      }
                    />
                  </td>
                  <td className="dot">
                    <Tooltip
                      title={
                        order.priority === 'priority'
                          ? t('Priority base')
                          : t('Non-priority base')
                      }
                    >
                      <DotButton
                        type="button"
                        aria-label={
                          order.priority === 'priority'
                            ? t('Priority base')
                            : t('Non-priority base')
                        }
                        onClick={event => {
                          event.stopPropagation();
                          toggleOrderPriority(order);
                        }}
                      >
                        <Dot priority={order.priority === 'priority'} />
                      </DotButton>
                    </Tooltip>
                  </td>
                  {SORT_COLUMNS.map(column => (
                    <td
                      key={column.key}
                      className={
                        [
                          column.key === 'order_name' ? 'base' : '',
                          column.wrap ? 'wrap' : '',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined
                      }
                    >
                      {cellText(order, column.key)}
                    </td>
                  ))}
                </Row>
              );
            })}
          </tbody>
        </Table>
        {listLoading && list.length === 0 && <Loading />}
        {!listLoading && list.length === 0 && <Footer>{t('No orders')}</Footer>}
        <Footer ref={observeListEnd}>{listLoadingMore && <Loading />}</Footer>
      </TableWrap>
    </Page>
  );
};

export default MyOrders;
