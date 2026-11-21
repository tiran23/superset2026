import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useInView } from 'react-intersection-observer';
import { styled, t } from '@superset-ui/core';
import Button from 'src/components/Button';
import Loading from 'src/components/Loading';
import { EmptyStateMedium } from 'src/components/EmptyState';
import { useToasts } from 'src/components/MessageToasts/withToasts';
import { SetActionModal } from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/SelectorsSetBody/ui/SetModal/SetActionModal';
import {
  SetActionModalType,
  ShareType,
} from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/constants';
import {
  CopyTypeValue,
  ShareTypeValue,
} from 'src/dashboard/components/nativeFilters/SelectorsBar/SelectorsSet/types';
import { useSavesList } from '../hooks/useSavesList';
import {
  QuickFilterGroup,
  SaveItem,
  SavesMutationResult,
  SavesTabConfig,
} from '../types';
import {
  countConditions,
  createGroup,
  getQuickFilterValues,
  setQuickFilterValues,
} from '../utils/filterTree';
import { FilterModal } from './FilterModal';
import { SaveRow } from './SaveRow';
import { SavesToolbar } from './SavesToolbar';

// Растягивается до низа экрана вместе со страницей (см. pages/MySaves)
const Card = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  background: ${({ theme }) => theme.colors.grayscale.light5};
`;

const List = styled.div<{ isRefreshing: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: ${({ theme }) => theme.gridUnit * 50}px;
  padding: 0 0 ${({ theme }) => theme.gridUnit * 2}px 0;
  opacity: ${({ isRefreshing }) => (isRefreshing ? 0.5 : 1)};
  pointer-events: ${({ isRefreshing }) => (isRefreshing ? 'none' : 'auto')};
  transition: opacity 0.2s;
`;

// Низ списка: метка для подгрузки, спиннер или ошибка с повтором
const ListFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  min-height: ${({ theme }) => theme.gridUnit * 10}px;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
`;

// Следующую страницу начинаем грузить чуть раньше, чем долистали до конца
const LOAD_MORE_ROOT_MARGIN = '0px 0px 300px 0px';

type PendingAction<T> =
  | { type: typeof SetActionModalType.DELETE; ids: number[] }
  | { type: typeof SetActionModalType.SHARE; ids: number[] }
  | { type: typeof SetActionModalType.UNSHARE; item: T };

interface Props<T extends SaveItem> {
  config: SavesTabConfig<T>;
  isExternalUser: boolean;
}

export function SavesTab<T extends SaveItem>({
  config,
  isExternalUser,
}: Props<T>) {
  const { api, canEdit, isLarge = false, quickFilters } = config;
  const list = useSavesList(api, canEdit);
  const { filter, setFilter } = list;
  const { addSuccessToast, addDangerToast } = useToasts();
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  // Действие держим и после закрытия, чтобы модалка не менялась на анимации
  const [pending, setPending] = useState<PendingAction<T> | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<number | null>(null);

  // Нажатые чипы по полю группы
  const activeQuickFilters = useMemo(
    () =>
      Object.fromEntries(
        quickFilters.map(group => [
          group.field,
          getQuickFilterValues(filter, group),
        ]),
      ),
    [filter, quickFilters],
  );

  const toggleQuickFilter = useCallback(
    (group: QuickFilterGroup, key: string) => {
      setFilter(prev => {
        const active = getQuickFilterValues(prev, group);
        const next = active.includes(key)
          ? active.filter(value => value !== key)
          : [...active, key];
        return setQuickFilterValues(prev, group, next);
      });
    },
    [setFilter],
  );

  const reportErrors = (errors: string[]) => {
    // По каждому id бэк присылает свою ошибку — одинаковые схлопываем
    if (errors.length > 0) {
      addDangerToast(Array.from(new Set(errors)).join('; '));
    }
  };

  // Любое действие завершаем «тихим» перезапросом — как на дашборде
  const runMutation = async (
    mutate: () => Promise<SavesMutationResult | void>,
    successMessage?: (count: number) => string,
  ) => {
    try {
      const result = await mutate();
      if (result) {
        if (successMessage && result.ids.length > 0) {
          addSuccessToast(successMessage(result.ids.length));
        }
        reportErrors(result.errors);
      }
    } catch (err) {
      addDangerToast(err instanceof Error ? err.message : String(err));
    } finally {
      await list.reload({ keepPages: true });
    }
  };

  const handleRename = (item: T, name: string) => {
    setRenamingId(null);
    runMutation(() => api.rename(item.id, name));
  };

  const handleUnshare = async (item: T) => {
    const results: SavesMutationResult[] = [];
    if (item.isShared) {
      results.push(await api.unshare([item.id], ShareType.ALL));
    }
    if (item.isSharedInternal) {
      results.push(await api.unshare([item.id], ShareType.INTERNAL));
    }
    return {
      ids: results.flatMap(result => result.ids),
      errors: results.flatMap(result => result.errors),
    };
  };

  const askConfirm = (action: PendingAction<T>) => {
    setPending(action);
    setIsConfirmOpen(true);
  };

  const confirmPending = (type?: ShareTypeValue | CopyTypeValue) => {
    const action = pending;
    setIsConfirmOpen(false);
    if (!action) return;

    if (action.type === SetActionModalType.DELETE) {
      list.deselect(action.ids);
      runMutation(
        () => api.remove(action.ids),
        count => t('Deleted: %s', count),
      );
    } else if (action.type === SetActionModalType.SHARE) {
      list.deselect(action.ids);
      runMutation(
        () => api.share(action.ids, (type as ShareTypeValue) ?? ShareType.ALL),
        count => t('Shared: %s', count),
      );
    } else {
      runMutation(
        () => handleUnshare(action.item),
        () => t('Access removed'),
      );
    }
  };

  const [observeListEnd, isListEndInView, listEndEntry] = useInView({
    rootMargin: LOAD_MORE_ROOT_MARGIN,
  });
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const setListEndRef = useCallback(
    (node: HTMLDivElement | null) => {
      listEndRef.current = node;
      observeListEnd(node);
    },
    [observeListEnd],
  );
  const { canLoadMore, loadMore } = list;

  // Метка пересоздаётся после каждой страницы (key), поэтому видимость
  // считаем, только когда она пришла от текущей метки: старое inView ещё
  // не знает, что новые строки сдвинули метку вниз. Свежее событие приходит
  // и тогда, когда метка осталась на экране (экран высокий, страница
  // короткая) — подгрузка продолжится сама
  const isListEndVisible =
    isListEndInView &&
    !!listEndEntry &&
    listEndEntry.target === listEndRef.current;

  useEffect(() => {
    if (isListEndVisible && canLoadMore) {
      loadMore();
    }
  }, [isListEndVisible, canLoadMore, loadMore]);

  const renderListFooter = () => {
    if (list.loadMoreError) {
      return (
        <ListFooter data-test="saves-load-more-error">
          {t('Failed to load saves')}
          <Button buttonStyle="secondary" buttonSize="small" onClick={loadMore}>
            {t('Retry')}
          </Button>
        </ListFooter>
      );
    }
    return (
      <ListFooter
        key={list.items.length}
        ref={setListEndRef}
        data-test="saves-list-end"
      >
        {list.isLoadingMore && <Loading position="inline" />}
      </ListFooter>
    );
  };
  
  const renderList = () => {
    if (list.isLoading) {
      return <Loading />;
    }
    if (list.loadError) {
      return (
        <EmptyStateMedium
          image="empty.svg"
          title={t('Failed to load saves')}
          description={list.loadError}
          buttonText={t('Retry')}
          buttonAction={() => list.reload()}
        />
      );
    }
    if (list.items.length === 0) {
      return list.isFiltered ? (
        <EmptyStateMedium
          image="filter-results.svg"
          title={t('No results match your filter criteria')}
        />
      ) : (
        <EmptyStateMedium image="empty.svg" title={t('No saves yet')} />
      );
    }
    const rows = list.items.map(item => (
      <SaveRow
        key={item.id}
        item={item}
        isLarge={isLarge}
        thumbnail={config.renderThumbnail?.(item)}
        details={config.renderDetails(item)}
        preview={config.renderPreview(item)}
        canEdit={canEdit}
        isSelected={list.isSelected(item.id)}
        onSelect={checked => list.toggleSelected(item.id, checked)}
        isRenaming={renamingId === item.id}
        onStartRename={() => setRenamingId(item.id)}
        onCancelRename={() => setRenamingId(null)}
        onRename={name => handleRename(item, name)}
        onShare={() =>
          askConfirm(
            item.isShared || item.isSharedInternal
              ? { type: SetActionModalType.UNSHARE, item }
              : { type: SetActionModalType.SHARE, ids: [item.id] },
          )
        }
        onDelete={() =>
          askConfirm({ type: SetActionModalType.DELETE, ids: [item.id] })
        }
        openUrl={config.getOpenUrl?.(item)}
      />
    ));
    return (
      <>
        {rows}
        {list.hasMore && renderListFooter()}
      </>
    );
  };

  return (
    <Card>
      <SavesToolbar
        canEdit={canEdit}
        selectableCount={list.selectableIds.length}
        selectedCount={list.selectedIds.length}
        onToggleAll={list.toggleAll}
        search={list.search}
        onSearch={list.setSearch}
        activeFiltersCount={countConditions(filter)}
        onOpenFilter={() => setIsFilterOpen(true)}
        onResetFilter={() => setFilter(createGroup())}
        sort={list.sort}
        sortKeys={config.sortKeys}
        onSort={list.setSort}
        quickFilters={quickFilters}
        activeQuickFilters={activeQuickFilters}
        onToggleQuickFilter={toggleQuickFilter}
        createdCount={list.createdCount}
        limit={list.limit}
        onBulkShare={() =>
          askConfirm({ type: SetActionModalType.SHARE, ids: list.selectedIds })
        }
        onBulkDelete={() =>
          askConfirm({ type: SetActionModalType.DELETE, ids: list.selectedIds })
        }
      />
      <List isRefreshing={list.isRefreshing} data-test="saves-list">
        {renderList()}
      </List>
      <FilterModal
        show={isFilterOpen}
        fields={config.filterFields}
        filter={filter}
        onApply={setFilter}
        onHide={() => setIsFilterOpen(false)}
      />
      <SetActionModal
        isOpen={isConfirmOpen}
        modalType={pending?.type ?? SetActionModalType.DELETE}
        onSave={confirmPending}
        onCancel={() => setIsConfirmOpen(false)}
        isExternalUser={isExternalUser}
      />
    </Card>
  );
}
