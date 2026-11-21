import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SORT, MAX_PAGE_SIZE, PAGE_SIZE } from '../constants';
import {
  FilterGroup,
  SaveItem,
  SavesApi,
  SavesPage,
  SavesSortKey,
} from '../types';
import { createGroup, toFilterParams } from '../utils/filterTree';

// api должен быть стабильным (константа модуля): от него зависит загрузка
export function useSavesList<T extends SaveItem>(
  api: SavesApi<T>,
  canEdit: boolean,
) {
  const [items, setItems] = useState<T[]>([]);
  const [count, setCount] = useState(0);
  const [serverSelectableIds, setServerSelectableIds] = useState<number[]>([]);
  const [createdCount, setCreatedCount] = useState(0);
  const [limit, setLimit] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  // Страница пришла неполной — дальше грузить нечего, даже если count больше
  // (записи удалили между запросами); иначе подгрузка зациклится
  const [hasReachedEnd, setHasReachedEnd] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // После ошибки автоподгрузка стоит до «Повторить» или нового запроса
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  // Применённый поиск: поле тулбара отдаёт его по Enter
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SavesSortKey>(DEFAULT_SORT);
  // Дерево окна «Фильтры»; быстрые фильтры правят его же
  const [filter, setFilter] = useState<FilterGroup>(() => createGroup());
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const isMountedRef = useRef(true);
  useEffect(
    () => () => {
      isMountedRef.current = false;
    },
    [],
  );

  // Ответ устаревшего запроса (поиск успел смениться) отбрасываем
  const requestIdRef = useRef(0);
  const loadedPagesRef = useRef(0);
  // Метка в конце списка может сработать дважды до обновления состояния
  const isLoadingMoreRef = useRef(false);
  // Пока на экране нет списка, грузимся со спиннером, иначе — «тихо»
  const hasDataRef = useRef(false);

  const query = useMemo(
    () => ({
      search: search.trim(),
      orderBy: sort,
      filterParams: toFilterParams(filter),
    }),
    [search, sort, filter],
  );

  const applyPage = useCallback((page: SavesPage<T>) => {
    setCount(page.count);
    setServerSelectableIds(page.selectableIds);
    setCreatedCount(page.createdCount);
    setLimit(page.limit);
  }, []);

  const isCurrent = useCallback(
    (requestId: number) =>
      isMountedRef.current && requestId === requestIdRef.current,
    [],
  );

  // keepPages: после действий перезапрашиваем все загруженные страницы одним
  // запросом, чтобы список остался на месте
  const load = useCallback(
    async ({ keepPages = false } = {}) => {
      requestIdRef.current += 1;
      const requestId = requestIdRef.current;
      setLoadMoreError(null);
      const pages = keepPages
        ? Math.min(
            Math.max(loadedPagesRef.current, 1),
            MAX_PAGE_SIZE / PAGE_SIZE,
          )
        : 1;
      if (hasDataRef.current) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      try {
        const pageSize = pages * PAGE_SIZE;
        const page = await api.fetchPage({
          ...query,
          pageNumber: 0,
          pageSize,
        });
        if (!isCurrent(requestId)) return;
        loadedPagesRef.current = pages;
        hasDataRef.current = true;
        setItems(page.items);
        setHasReachedEnd(page.items.length < pageSize);
        applyPage(page);
        setLoadError(null);
      } catch (err) {
        if (!isCurrent(requestId)) return;
        hasDataRef.current = false;
        setLoadError(err instanceof Error ? err.message : String(err));
      } finally {
        if (isCurrent(requestId)) {
          isLoadingMoreRef.current = false;
          setIsLoading(false);
          setIsRefreshing(false);
          setIsLoadingMore(false);
        }
      }
    },
    [api, query, applyPage, isCurrent],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Ошибка не трогает уже загруженный список
  const loadMore = useCallback(async () => {
    if (isLoadingMoreRef.current) return;
    isLoadingMoreRef.current = true;
    const requestId = requestIdRef.current;
    const pageNumber = loadedPagesRef.current;
    setIsLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await api.fetchPage({
        ...query,
        pageNumber,
        pageSize: PAGE_SIZE,
      });
      if (!isCurrent(requestId)) return;
      loadedPagesRef.current = pageNumber + 1;
      // Если между запросами список сдвинулся, записи могут повториться
      setItems(prev => {
        const loadedIds = new Set(prev.map(item => item.id));
        return [...prev, ...page.items.filter(item => !loadedIds.has(item.id))];
      });
      setHasReachedEnd(page.items.length < PAGE_SIZE);
      applyPage(page);
    } catch (err) {
      if (!isCurrent(requestId)) return;
      setLoadMoreError(err instanceof Error ? err.message : String(err));
    } finally {
      if (isCurrent(requestId)) {
        isLoadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [api, query, applyPage, isCurrent]);

  // Выбирать можно только свои записи, подходящие под поиск, фильтры и чипы,
  // в том числе с незагруженных страниц: скрытые не должны попасть под
  // массовое действие
  const selectableIds = useMemo(
    () => (canEdit ? serverSelectableIds : []),
    [canEdit, serverSelectableIds],
  );

  const visibleSelectedIds = useMemo(
    () => selectableIds.filter(id => selectedIds.has(id)),
    [selectableIds, selectedIds],
  );

  const toggleSelected = useCallback((id: number, checked: boolean) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const toggleAll = useCallback(
    (checked: boolean) => {
      setSelectedIds(checked ? new Set(selectableIds) : new Set());
    },
    [selectableIds],
  );

  // После действия снимаем выбор только с его записей: действие над одной
  // строкой не должно сбрасывать отмеченные для массового
  const deselect = useCallback((ids: number[]) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      ids.forEach(id => next.delete(id));
      return next;
    });
  }, []);

  const hasMore = !hasReachedEnd && items.length < count;

  return {
    items,
    count,
    hasMore,
    // Можно ли сейчас подгружать следующую страницу автоматически
    canLoadMore:
      hasMore &&
      !isLoading &&
      !isRefreshing &&
      !isLoadingMore &&
      !loadMoreError,
    loadMoreError,
    isFiltered: !!query.search || !!query.filterParams,
    createdCount,
    limit,
    isLoading,
    isRefreshing,
    isLoadingMore,
    loadError,
    reload: load,
    loadMore,
    search,
    setSearch,
    sort,
    setSort,
    filter,
    setFilter,
    selectableIds,
    selectedIds: visibleSelectedIds,
    isSelected: (id: number) => selectedIds.has(id),
    toggleSelected,
    toggleAll,
    deselect,
  };
}
