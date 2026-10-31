import React, { useState, useMemo, useRef, useEffect } from 'react';
import { styled, SupersetTheme, t } from '@superset-ui/core';
import Fuse from 'fuse.js';
import Icons from 'src/components/Icons';
import { AntdInput } from 'src/components';
import { FormLabel } from 'src/components/Form';
import { SELECT_WIDTH } from 'src/components/ListView/utils';
import { Book, Chapter, DashboardInTree } from './DashboardTreeView';
import { DashboardFactsIndex } from './useBooksTree';
import { OrdersInfo } from '../../types/Orders';

const Container = styled.div`
  ${({ theme }) => `
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    width: ${SELECT_WIDTH}px;
    position: relative;
  `}
`;

const SearchInput = styled(AntdInput)`
  ${({ theme }) => `
    width: 100%;
    border-radius: ${theme.gridUnit}px;
  `}
`;

const ResultsDropdown = styled.div`
  ${({ theme }) => `
    position: absolute;
    top: calc(100% + ${theme.gridUnit}px);
    left: 0;
    width: min(800px, 50vw);
    min-width: 500px;
    max-width: 90vw;
    background: ${theme.colors.grayscale.light5};
    border: 1px solid ${theme.colors.grayscale.light2};
    border-radius: ${theme.borderRadius}px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    max-height: min(600px, 50vh);
    overflow-y: auto;
    z-index: 1000;
  `}
`;

const ResultGroup = styled.div`
  ${({ theme }) => `
    &:not(:last-child) {
      border-bottom: 1px solid ${theme.colors.grayscale.light3};
    }
  `}
`;

const GroupTitle = styled.div<{ isExpanded: boolean }>`
  ${({ theme, isExpanded }) => `
    padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
    font-weight: ${theme.typography.weights.bold};
    font-size: ${theme.typography.sizes.s}px;
    color: ${theme.colors.grayscale.base};
    background: ${theme.colors.grayscale.light4};
    text-transform: uppercase;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
    user-select: none;
    transition: background 0.2s;
    
    &:hover {
      background: ${theme.colors.grayscale.light3};
    }
    
    .group-icon {
      margin-right: ${theme.gridUnit}px;
      font-size: ${theme.typography.sizes.m}px;
    }
    
    .group-title-text {
      flex: 1;
      display: flex;
      align-items: center;
      gap: ${theme.gridUnit}px;
    }
    
    .group-count {
      color: ${theme.colors.grayscale.light1};
      font-weight: ${theme.typography.weights.normal};
    }
    
    .expand-icon {
      transition: transform 0.2s;
      transform: rotate(${isExpanded ? '90deg' : '0deg'});
      color: ${theme.colors.grayscale.light1};
    }
  `}
`;

const groupMaxHeight = (isExpanded: boolean, isUnbounded?: boolean) => {
  if (!isExpanded) {
    return '0';
  }
  return isUnbounded ? 'none' : '1000px';
};

const GroupContent = styled.div<{ isExpanded: boolean; isUnbounded?: boolean }>`
  ${({ isExpanded, isUnbounded }) => `
    max-height: ${groupMaxHeight(isExpanded, isUnbounded)};
    overflow: hidden;
    transition: max-height 0.3s ease-out;
  `}
`;

const resultItemStyles = (theme: SupersetTheme, hasThumbnail?: boolean) => `
    padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
    cursor: pointer;
    transition: background 0.2s;
    display: flex;
    align-items: flex-start;
    gap: ${theme.gridUnit * 3}px;
    
    &:hover {
      background: ${theme.colors.primary.light5};
    }
    
    .result-thumbnail {
      flex-shrink: 0;
      width: 120px;
      height: 68px;
      border-radius: ${theme.borderRadius}px;
      overflow: hidden;
      background: ${theme.colors.grayscale.light3};
      border: 1px solid ${theme.colors.grayscale.light2};
      
      img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
    }
    
    .result-content {
      flex: 1;
      min-width: 0;
      ${!hasThumbnail ? `
        display: flex;
        flex-direction: column;
      ` : ''}
    }
    
    .result-title {
      font-size: ${theme.typography.sizes.m}px;
      font-weight: ${theme.typography.weights.medium};
      color: ${theme.colors.grayscale.dark2};
      margin-bottom: ${theme.gridUnit * 1.5}px;
    }
    
    .result-path {
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.grayscale.base};
      font-weight: ${theme.typography.weights.normal};
      line-height: 1.5;
    }

    .result-body {
      display: flex;
      flex: 1;
      min-width: 0;
      gap: ${theme.gridUnit * 2}px;
    }

    .result-info {
      flex: 4;
      min-width: 0;
    }

    .result-slug {
      flex: 1;
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.grayscale.base};
      font-style: italic;
      text-align: right;
      overflow-wrap: break-word;
      align-self: center;
    }
`;

const ResultItem = styled.div<{ hasThumbnail?: boolean }>`
  ${({ theme, hasThumbnail }) => resultItemStyles(theme, hasThumbnail)}
`;

const ResultItemLink = styled.a<{ hasThumbnail?: boolean }>`
  ${({ theme, hasThumbnail }) => `
    ${resultItemStyles(theme, hasThumbnail)}

    &,
    &:hover,
    &:focus {
      color: inherit;
      text-decoration: none;
    }
  `}
`;

const EmptyResults = styled.div`
  ${({ theme }) => `
    padding: ${theme.gridUnit * 4}px;
    text-align: center;
    color: ${theme.colors.grayscale.light1};
  `}
`;

const ResultsLimitMessage = styled.div`
  ${({ theme }) => `
    padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
    background: ${theme.colors.grayscale.light4};
    border-top: 1px solid ${theme.colors.grayscale.light3};
    color: ${theme.colors.grayscale.dark1};
    font-size: ${theme.typography.sizes.s}px;
    text-align: center;
  `}
`;

const FactItem = styled.div`
  ${({ theme }) => `
    &:not(:last-child) {
      border-bottom: 1px solid ${theme.colors.grayscale.light3};
    }
  `}
`;

const FactHeader = styled.div<{ isExpanded: boolean }>`
  ${({ theme, isExpanded }) => `
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: ${theme.gridUnit * 2}px;
    padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px ${theme.gridUnit}px;
    background: ${theme.colors.grayscale.light5};
    cursor: pointer;
    user-select: none;

    &:hover {
      background: ${theme.colors.grayscale.light4};
    }

    .fact-name {
      flex: 1;
      font-size: ${theme.typography.sizes.m}px;
      font-weight: ${theme.typography.weights.medium};
      color: ${theme.colors.grayscale.dark2};
    }

    .fact-code {
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.grayscale.base};
      font-family: ${theme.typography.families.monospace};
    }

    .fact-count {
      font-size: ${theme.typography.sizes.s}px;
      color: ${theme.colors.grayscale.light1};
    }

    .expand-icon {
      transition: transform 0.2s;
      transform: rotate(${isExpanded ? '90deg' : '0deg'});
      color: ${theme.colors.grayscale.light1};
    }
  `}
`;

const FactMoreDashboards = styled.div`
  ${({ theme }) => `
    padding: ${theme.gridUnit}px ${theme.gridUnit * 3}px;
    padding-bottom: ${theme.gridUnit * 2}px;
    color: ${theme.colors.grayscale.base};
    font-size: ${theme.typography.sizes.s}px;
  `}
`;

const MAX_RESULTS_PER_GROUP = 30;
const MAX_DASHBOARDS_PER_FACT = 10;

interface SearchResult {
  type: 'dashboard' | 'book' | 'chapter';
  item: DashboardInTree | Book | Chapter;
  path: string;
  bookId?: number;
  chapterId?: number;
}

interface FactSearchResult {
  ext_code: string;
  name: string;
  dashboards: SearchResult[];
}

interface TreeSearchProps {
  books: Book[];
  onSelect: (result: SearchResult) => void;
  filters?: any[];
  treeFilters?: any[];
  showAllDashboards?: boolean;
  favoriteStatus?: Record<number, boolean>;
  outsideDashboards?: any[];
  dashboardFacts?: DashboardFactsIndex | null;
  ordersInfo?: OrdersInfo;
}

export default function TreeSearch({ books, onSelect, filters, treeFilters, showAllDashboards, favoriteStatus, outsideDashboards, dashboardFacts, ordersInfo }: TreeSearchProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    new Set()
  );
  const [expandedFacts, setExpandedFacts] = useState<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  // Извлекаем значения фильтров
  const favoriteFilter = filters?.find((f: any) => f.id === 'id' && f.urlDisplay === 'favorite');
  const isFavoriteActive = favoriteFilter?.value !== undefined;

  const bookFilter = treeFilters?.find((f: any) => f.id === 'book_filter');
  const bookFilterValue = bookFilter?.value?.value !== undefined
    ? bookFilter.value.value
    : bookFilter?.value;
  const hasBookFilter = bookFilterValue && bookFilterValue !== 'all_books' && bookFilterValue !== 'all_dashboards' && !showAllDashboards;

  const searchData = useMemo(() => {
    const data: SearchResult[] = [];

    const isDashboardAllowed = (dashboard: any) => {
      if (isFavoriteActive && favoriteStatus) {
        return !!favoriteStatus[dashboard.id];
      }
      return true;
    };

    const booksToSearch = hasBookFilter
      ? books.filter(b => b.id === bookFilterValue)
      : books;

    booksToSearch.forEach(book => {
      const hasMatchingDashboards = book.chapters.some(chapter =>
        chapter.dashboards?.some(isDashboardAllowed),
      );

      if (hasMatchingDashboards) {
        data.push({
          type: 'book',
          item: book,
          path: book.name,
          bookId: book.id,
        });
      }

      book.chapters.forEach(chapter => {
        const allowedDashboards = chapter.dashboards?.filter(isDashboardAllowed) || [];

        if (allowedDashboards.length > 0) {
          data.push({
            type: 'chapter',
            item: chapter,
            path: `${book.name} → ${chapter.name}`,
            bookId: book.id,
            chapterId: chapter.id,
          });
        }

        allowedDashboards.forEach(dashboard => {
          data.push({
            type: 'dashboard',
            item: dashboard,
            path: `${book.name} → ${chapter.name} → ${dashboard.dashboard_title}`,
            bookId: book.id,
            chapterId: chapter.id,
          });
        });
      });
    });

    // В режиме "Все дашборды" добавляем прочие дашборды
    if (showAllDashboards && outsideDashboards) {
      outsideDashboards.forEach(dashboard => {
        if (isDashboardAllowed(dashboard)) {
          data.push({
            type: 'dashboard',
            item: dashboard,
            path: dashboard.dashboard_title,
          });
        }
      });
    }

    return data;
  }, [books, isFavoriteActive, favoriteStatus, hasBookFilter, bookFilterValue, showAllDashboards, outsideDashboards]);

  const fuse = useMemo(
    () =>
      new Fuse(searchData, {
        keys: [
          { name: 'item.name', weight: 2 },
          { name: 'item.dashboard_title', weight: 2 },
          { name: 'item.slug', weight: 1 },
        ],
        threshold: 0.5, // Увеличено с 0.3 для более терпимого поиска (допускает больше опечаток)
        minMatchCharLength: 2,
        includeMatches: true, // Включаем информацию о совпадениях
      }),
    [searchData],
  );

  const searchResults = useMemo(() => {
    if (!searchQuery || searchQuery.length < 2) return [];
    
    // Используем Fuse.js для fuzzy search и ранжирования результатов
    // Проверяем matches, чтобы убедиться, что совпадение в названии самого элемента
    return fuse.search(searchQuery)
      .filter(fuseResult => {
        const result = fuseResult.item;
        const matches = fuseResult.matches || [];
        
        // Проверяем, в каком поле было найдено совпадение
        // matches - массив объектов с полем key, которое указывает на поле совпадения
        for (const match of matches) {
          // Для вложенных полей key может быть строкой 'item.name' или массивом ['item', 'name']
          const key = Array.isArray(match.key) ? match.key.join('.') : String(match.key);
          
          if (result.type === 'book' || result.type === 'chapter') {
            // Для книги/главы совпадение должно быть в item.name
            if (key === 'item.name') return true;
          }
          if (result.type === 'dashboard') {
            // Для дашборда совпадение должно быть в названии или в slug (читаемый URL)
            if (key === 'item.dashboard_title' || key === 'item.slug')
              return true;
          }
        }
        return false;
      })
      .map(fuseResult => fuseResult.item);
  }, [searchQuery, fuse]);

  const factsSearchData = useMemo(() => {
    if (!dashboardFacts?.facts?.length || !dashboardFacts?.dashboards?.length) {
      return [];
    }

    const dashboardResults = searchData.filter(r => r.type === 'dashboard');
    if (dashboardResults.length === 0) {
      return [];
    }

    const dashboardIdsByFact = new Map<string, Set<number>>();
    dashboardFacts.dashboards.forEach(entry => {
      entry.facts.forEach(factCode => {
        let ids = dashboardIdsByFact.get(factCode);
        if (!ids) {
          ids = new Set<number>();
          dashboardIdsByFact.set(factCode, ids);
        }
        ids.add(entry.id);
      });
    });

    const items: FactSearchResult[] = [];
    dashboardFacts.facts.forEach(fact => {
      const ids = dashboardIdsByFact.get(fact.ext_code);
      if (!ids || ids.size === 0) {
        return;
      }
      const matchingDashboards = dashboardResults.filter(r =>
        ids.has((r.item as DashboardInTree).id),
      );
      if (matchingDashboards.length > 0) {
        items.push({
          ext_code: fact.ext_code,
          name: fact.sdesc_ru,
          dashboards: matchingDashboards,
        });
      }
    });

    return items;
  }, [dashboardFacts, searchData]);

  const factsFuse = useMemo(
    () =>
      new Fuse(factsSearchData, {
        keys: [
          { name: 'name', weight: 2 },
          { name: 'ext_code', weight: 1 },
        ],
        threshold: 0.5,
        minMatchCharLength: 2,
        includeMatches: true,
      }),
    [factsSearchData],
  );

  const factSearchResults = useMemo(() => {
    if (!searchQuery || searchQuery.length < 2) return [];

    return factsFuse
      .search(searchQuery)
      .filter(fuseResult => {
        const matches = fuseResult.matches || [];
        return matches.some(match => {
          const key = Array.isArray(match.key)
            ? match.key.join('.')
            : String(match.key);
          return key === 'name' || key === 'ext_code';
        });
      })
      .map(fuseResult => fuseResult.item);
  }, [searchQuery, factsFuse]);

  const groupedResults = useMemo(() => {
    const dashboards = searchResults.filter(r => r.type === 'dashboard');
    const books = searchResults.filter(r => r.type === 'book');
    const chapters = searchResults.filter(r => r.type === 'chapter');
    
    return {
      dashboards: dashboards.slice(0, MAX_RESULTS_PER_GROUP),
      facts: factSearchResults,
      books: books.slice(0, MAX_RESULTS_PER_GROUP),
      chapters: chapters.slice(0, MAX_RESULTS_PER_GROUP),
      totalDashboards: dashboards.length,
      totalFacts: factSearchResults.length,
      totalBooks: books.length,
      totalChapters: chapters.length,
    };
  }, [searchResults, factSearchResults]);

  useEffect(() => {
    const groupsCount = [
      groupedResults.totalDashboards > 0,
      groupedResults.totalBooks > 0,
      groupedResults.totalChapters > 0,
    ].filter(Boolean).length;

    // Факты раскрываются вместе не более чем с одной другой группой
    const withFacts = (expanded: Set<string>) => {
      if (groupedResults.totalFacts > 0 && groupsCount <= 1) {
        expanded.add('facts');
      }
      return expanded;
    };

    if (showAllDashboards && groupedResults.totalDashboards > 0) {
      // В режиме "Все дашборды" сразу раскрываем группу дашбордов
      const newExpanded = new Set<string>();
      newExpanded.add('dashboards');
      setExpandedGroups(withFacts(newExpanded));
    } else if (groupsCount === 1) {
      const newExpanded = new Set<string>();
      if (groupedResults.totalDashboards > 0) {
        newExpanded.add('dashboards');
      } else if (groupedResults.totalBooks > 0) {
        newExpanded.add('books');
      } else if (groupedResults.totalChapters > 0) {
        newExpanded.add('chapters');
      }
      setExpandedGroups(withFacts(newExpanded));
    } else if (groupsCount === 0) {
      setExpandedGroups(withFacts(new Set<string>()));
    }
  }, [groupedResults]);

  // Раскрытые факты относятся к прошлому запросу
  useEffect(() => {
    setExpandedFacts(new Set());
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setShowResults(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (result: SearchResult) => {
    onSelect(result);
    setSearchQuery('');
    setShowResults(false);
  };

  const handleDashboardClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    result: SearchResult,
  ) => {
    // Клик с модификатором или не левой кнопкой отдаём браузеру:
    // он сам откроет дашборд в новой вкладке/окне, дропдаун при этом не закрываем
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    handleSelect(result);
  };

  const toggleGroup = (groupName: string) => {
    setExpandedGroups(prev => {
      const newSet = new Set(prev);
      if (newSet.has(groupName)) {
        newSet.delete(groupName);
      } else {
        newSet.add(groupName);
      }
      return newSet;
    });
  };

  const toggleFact = (factCode: string) => {
    setExpandedFacts(prev => {
      const newSet = new Set(prev);
      if (newSet.has(factCode)) {
        newSet.delete(factCode);
      } else {
        newSet.add(factCode);
      }
      return newSet;
    });
  };

  const getGroupIcon = (type: string) => {
    switch (type) {
      case 'dashboard':
        return '📊';
      case 'fact':
        return '📈';
      case 'book':
        return '📚';
      case 'chapter':
        return '📖';
      default:
        return '';
    }
  };

  const getGroupTitle = (type: string) => {
    switch (type) {
      case 'dashboard':
        return t('Dashboards');
      case 'fact':
        return t('Факты');
      case 'book':
        return t('Книги');
      case 'chapter':
        return t('Главы');
      default:
        return '';
    }
  };

  const renderDashboardItem = (result: SearchResult, key: string) => {
    const dashboard = result.item as DashboardInTree;
    const hasThumbnail = !!(
      dashboard.dashboard_image_url || dashboard.thumbnail_url
    );
    const content = (
      <>
        {hasThumbnail && (
          <div className="result-thumbnail">
            <img
              src={dashboard.dashboard_image_url || dashboard.thumbnail_url}
              alt={dashboard.dashboard_title}
              onError={e => {
                const target = e.target as HTMLImageElement;
                target.src =
                  '/static/assets/images/dashboard-card-fallback.svg';
              }}
            />
          </div>
        )}
        <div className="result-body">
          <div className="result-info">
            <div className="result-title">{dashboard.dashboard_title}</div>
            <div className="result-path">{result.path}</div>
          </div>
          {dashboard.slug ? (
            <div className="result-slug">{dashboard.slug}</div>
          ) : null}
        </div>
      </>
    );

    // Без url ссылку построить не из чего — оставляем прежнее поведение
    if (!dashboard.url) {
      return (
        <ResultItem
          key={key}
          hasThumbnail={hasThumbnail}
          onClick={() => handleSelect(result)}
        >
          {content}
        </ResultItem>
      );
    }

    return (
      <ResultItemLink
        key={key}
        hasThumbnail={hasThumbnail}
        href={dashboard.url}
        onClick={e => handleDashboardClick(e, result)}
      >
        {content}
      </ResultItemLink>
    );
  };

  // Без ордера факты не ищутся: вместо списка подсказка
  const showOrderHint =
    !!ordersInfo?.isOrdersLoaded && !ordersInfo.selectedOrderId;
  const isFactsGroupExpanded = showOrderHint || expandedGroups.has('facts');

  return (
    <Container ref={containerRef}>
      <FormLabel>{t('Поиск')}</FormLabel>
      <SearchInput
        allowClear
        placeholder={t('Введите значение')}
        value={searchQuery}
        prefix={<Icons.Search iconSize="l" />}
        onChange={e => {
          const value = e.target.value;
          setSearchQuery(value);
          if (value) {
            setShowResults(true);
          } else {
            setShowResults(false);
          }
        }}
        onFocus={() => {
          if (searchQuery) {
            setShowResults(true);
          }
        }}
      />

      {showResults && searchQuery.length >= 2 && (
        <ResultsDropdown>
          {searchResults.length === 0 &&
          factSearchResults.length === 0 &&
          !showOrderHint ? (
            <EmptyResults>{t('No results found')}</EmptyResults>
          ) : (
            <>
              {groupedResults.dashboards.length > 0 && (
                <ResultGroup>
                  <GroupTitle
                    isExpanded={expandedGroups.has('dashboards')}
                    onClick={() => toggleGroup('dashboards')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleGroup('dashboards');
                      }
                    }}
                  >
                    <div className="group-title-text">
                      <span className="group-icon">{getGroupIcon('dashboard')}</span>
                      <span>{getGroupTitle('dashboard')}</span>
                      <span className="group-count">({groupedResults.totalDashboards})</span>
                    </div>
                    <Icons.RightOutlined className="expand-icon" iconSize="s" />
                  </GroupTitle>
                  <GroupContent isExpanded={expandedGroups.has('dashboards')}>
                    {groupedResults.dashboards.map((result, idx) =>
                      renderDashboardItem(result, `dashboard-${idx}`),
                    )}
                    {groupedResults.totalDashboards > MAX_RESULTS_PER_GROUP && (
                      <ResultsLimitMessage>
                        {t('Показано %s из %s. Уточните поиск для просмотра всех результатов.', MAX_RESULTS_PER_GROUP, groupedResults.totalDashboards)}
                      </ResultsLimitMessage>
                    )}
                  </GroupContent>
                </ResultGroup>
              )}

              {(groupedResults.facts.length > 0 || showOrderHint) && (
                <ResultGroup>
                  <GroupTitle
                    isExpanded={isFactsGroupExpanded}
                    onClick={() => toggleGroup('facts')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleGroup('facts');
                      }
                    }}
                  >
                    <div className="group-title-text">
                      <span className="group-icon">{getGroupIcon('fact')}</span>
                      <span>{getGroupTitle('fact')}</span>
                      {!showOrderHint && (
                        <span className="group-count">
                          ({groupedResults.totalFacts})
                        </span>
                      )}
                    </div>
                    <Icons.RightOutlined className="expand-icon" iconSize="s" />
                  </GroupTitle>
                  {/* дашборды под фактом ограничены, поэтому группа раскрывается без потолка высоты */}
                  <GroupContent isExpanded={isFactsGroupExpanded} isUnbounded>
                    {showOrderHint && (
                      <EmptyResults>
                        {t('Выберите ордер, чтобы искать по фактам')}
                      </EmptyResults>
                    )}
                    {!showOrderHint &&
                      expandedGroups.has('facts') &&
                      groupedResults.facts.map(fact => (
                        <FactItem
                          key={`fact-${fact.ext_code}`}
                          data-test="tree-search-fact"
                        >
                          <FactHeader
                            isExpanded={expandedFacts.has(fact.ext_code)}
                            onClick={() => toggleFact(fact.ext_code)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={e => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleFact(fact.ext_code);
                              }
                            }}
                          >
                            <span className="fact-name">{fact.name}</span>
                            <span className="fact-code">{fact.ext_code}</span>
                            <span className="fact-count">
                              ({fact.dashboards.length})
                            </span>
                            <Icons.RightOutlined
                              className="expand-icon"
                              iconSize="s"
                            />
                          </FactHeader>
                          {/* свёрнутый факт не рендерит дашборды: у каждого картинка превью */}
                          {expandedFacts.has(fact.ext_code) &&
                            fact.dashboards
                              .slice(0, MAX_DASHBOARDS_PER_FACT)
                              .map((result, idx) =>
                                renderDashboardItem(
                                  result,
                                  `fact-${fact.ext_code}-dashboard-${idx}`,
                                ),
                              )}
                          {expandedFacts.has(fact.ext_code) &&
                            fact.dashboards.length >
                              MAX_DASHBOARDS_PER_FACT && (
                              <FactMoreDashboards>
                                {t(
                                  'Ещё дашбордов: %s',
                                  fact.dashboards.length -
                                    MAX_DASHBOARDS_PER_FACT,
                                )}
                              </FactMoreDashboards>
                            )}
                        </FactItem>
                      ))}
                  </GroupContent>
                </ResultGroup>
              )}

              {groupedResults.books.length > 0 && (
                <ResultGroup>
                  <GroupTitle
                    isExpanded={expandedGroups.has('books')}
                    onClick={() => toggleGroup('books')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleGroup('books');
                      }
                    }}
                  >
                    <div className="group-title-text">
                      <span className="group-icon">{getGroupIcon('book')}</span>
                      <span>{getGroupTitle('book')}</span>
                      <span className="group-count">({groupedResults.totalBooks})</span>
                    </div>
                    <Icons.RightOutlined className="expand-icon" iconSize="s" />
                  </GroupTitle>
                  <GroupContent isExpanded={expandedGroups.has('books')}>
                    {groupedResults.books.map((result, idx) => (
                      <ResultItem
                        key={`book-${idx}`}
                        hasThumbnail={false}
                        onClick={() => handleSelect(result)}
                      >
                        <div className="result-content">
                          <div className="result-title">
                            {(result.item as Book).name}
                          </div>
                        </div>
                      </ResultItem>
                    ))}
                    {groupedResults.totalBooks > MAX_RESULTS_PER_GROUP && (
                      <ResultsLimitMessage>
                        {t('Показано %s из %s. Уточните поиск для просмотра всех результатов.', MAX_RESULTS_PER_GROUP, groupedResults.totalBooks)}
                      </ResultsLimitMessage>
                    )}
                  </GroupContent>
                </ResultGroup>
              )}

              {groupedResults.chapters.length > 0 && (
                <ResultGroup>
                  <GroupTitle
                    isExpanded={expandedGroups.has('chapters')}
                    onClick={() => toggleGroup('chapters')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleGroup('chapters');
                      }
                    }}
                  >
                    <div className="group-title-text">
                      <span className="group-icon">{getGroupIcon('chapter')}</span>
                      <span>{getGroupTitle('chapter')}</span>
                      <span className="group-count">({groupedResults.totalChapters})</span>
                    </div>
                    <Icons.RightOutlined className="expand-icon" iconSize="s" />
                  </GroupTitle>
                  <GroupContent isExpanded={expandedGroups.has('chapters')}>
                    {groupedResults.chapters.map((result, idx) => (
                      <ResultItem
                        key={`chapter-${idx}`}
                        hasThumbnail={false}
                        onClick={() => handleSelect(result)}
                      >
                        <div className="result-content">
                          <div className="result-title">
                            {(result.item as Chapter).name}
                          </div>
                          <div className="result-path">{result.path}</div>
                        </div>
                      </ResultItem>
                    ))}
                    {groupedResults.totalChapters > MAX_RESULTS_PER_GROUP && (
                      <ResultsLimitMessage>
                        {t('Показано %s из %s. Уточните поиск для просмотра всех результатов.', MAX_RESULTS_PER_GROUP, groupedResults.totalChapters)}
                      </ResultsLimitMessage>
                    )}
                  </GroupContent>
                </ResultGroup>
              )}
            </>
          )}
        </ResultsDropdown>
      )}
    </Container>
  );
}

