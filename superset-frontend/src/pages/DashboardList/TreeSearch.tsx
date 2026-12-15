import React, { useState, useMemo, useRef, useEffect } from 'react';
import { styled, SupersetTheme, t } from '@superset-ui/core';
import Fuse from 'fuse.js';
import Icons from 'src/components/Icons';
import { AntdInput } from 'src/components';
import { FormLabel } from 'src/components/Form';
import { SELECT_WIDTH } from 'src/components/ListView/utils';
import { Book, Chapter, DashboardInTree } from './DashboardTreeView';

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

const GroupContent = styled.div<{ isExpanded: boolean }>`
  ${({ isExpanded }) => `
    max-height: ${isExpanded ? '1000px' : '0'};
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
      ${
        !hasThumbnail
          ? `
        display: flex;
        flex-direction: column;
      `
          : ''
      }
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

const MAX_RESULTS_PER_GROUP = 30;

interface SearchResult {
  type: 'dashboard' | 'book' | 'chapter';
  item: DashboardInTree | Book | Chapter;
  path: string;
  bookId?: number;
  chapterId?: number;
}

interface TreeSearchProps {
  books: Book[];
  onSelect: (result: SearchResult) => void;
  filters?: any[];
  treeFilters?: any[];
  showAllDashboards?: boolean;
  favoriteStatus?: Record<number, boolean>;
  outsideDashboards?: any[];
}

export default function TreeSearch({
  books,
  onSelect,
  filters,
  treeFilters,
  showAllDashboards,
  favoriteStatus,
  outsideDashboards,
}: TreeSearchProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  // Извлекаем значения фильтров
  const favoriteFilter = filters?.find(
    (f: any) => f.id === 'id' && f.urlDisplay === 'favorite',
  );
  const isFavoriteActive = favoriteFilter?.value !== undefined;

  const bookFilter = treeFilters?.find((f: any) => f.id === 'book_filter');
  const bookFilterValue =
    bookFilter?.value?.value !== undefined
      ? bookFilter.value.value
      : bookFilter?.value;
  const hasBookFilter =
    bookFilterValue &&
    bookFilterValue !== 'all_books' &&
    bookFilterValue !== 'all_dashboards' &&
    !showAllDashboards;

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

    // В режиме "Все дашборды" каждый дашборд попадает в поиск один раз
    // и без пути книга → глава: принадлежность к книгам/главам не показываем
    const seenDashboardIds = new Set<number>();

    booksToSearch.forEach(book => {
      const hasMatchingDashboards = book.chapters.some(
        chapter => chapter.dashboards?.some(isDashboardAllowed),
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
        const allowedDashboards =
          chapter.dashboards?.filter(isDashboardAllowed) || [];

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
          if (showAllDashboards) {
            if (seenDashboardIds.has(dashboard.id)) return;
            seenDashboardIds.add(dashboard.id);
            data.push({
              type: 'dashboard',
              item: dashboard,
              path: '',
            });
            return;
          }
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
            path: '',
          });
        }
      });
    }

    return data;
  }, [
    books,
    isFavoriteActive,
    favoriteStatus,
    hasBookFilter,
    bookFilterValue,
    showAllDashboards,
    outsideDashboards,
  ]);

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
    return fuse
      .search(searchQuery)
      .filter(fuseResult => {
        const result = fuseResult.item;
        const matches = fuseResult.matches || [];

        // Проверяем, в каком поле было найдено совпадение
        // matches - массив объектов с полем key, которое указывает на поле совпадения
        for (const match of matches) {
          // Для вложенных полей key может быть строкой 'item.name' или массивом ['item', 'name']
          const key = Array.isArray(match.key)
            ? match.key.join('.')
            : String(match.key);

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

  const groupedResults = useMemo(() => {
    const dashboards = searchResults.filter(r => r.type === 'dashboard');
    const books = searchResults.filter(r => r.type === 'book');
    const chapters = searchResults.filter(r => r.type === 'chapter');

    return {
      dashboards: dashboards.slice(0, MAX_RESULTS_PER_GROUP),
      books: books.slice(0, MAX_RESULTS_PER_GROUP),
      chapters: chapters.slice(0, MAX_RESULTS_PER_GROUP),
      totalDashboards: dashboards.length,
      totalBooks: books.length,
      totalChapters: chapters.length,
    };
  }, [searchResults]);

  useEffect(() => {
    const groupsCount = [
      groupedResults.totalDashboards > 0,
      groupedResults.totalBooks > 0,
      groupedResults.totalChapters > 0,
    ].filter(Boolean).length;

    if (showAllDashboards && groupedResults.totalDashboards > 0) {
      // В режиме "Все дашборды" сразу раскрываем группу дашбордов
      const newExpanded = new Set<string>();
      newExpanded.add('dashboards');
      setExpandedGroups(newExpanded);
    } else if (groupsCount === 1) {
      const newExpanded = new Set<string>();
      if (groupedResults.totalDashboards > 0) {
        newExpanded.add('dashboards');
      } else if (groupedResults.totalBooks > 0) {
        newExpanded.add('books');
      } else if (groupedResults.totalChapters > 0) {
        newExpanded.add('chapters');
      }
      setExpandedGroups(newExpanded);
    } else if (groupsCount === 0) {
      setExpandedGroups(new Set());
    }
  }, [groupedResults]);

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

  const getGroupIcon = (type: string) => {
    switch (type) {
      case 'dashboard':
        return '📊';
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
      case 'book':
        return t('Книги');
      case 'chapter':
        return t('Главы');
      default:
        return '';
    }
  };

  return (
    <Container ref={containerRef}>
      <FormLabel>{t('Поиск')}</FormLabel>
      <SearchInput
        allowClear
        placeholder={t('Введите значение')}
        value={searchQuery}
        prefix={<Icons.Search iconSize="l" />}
        onChange={e => {
          const { value } = e.target;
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
          {searchResults.length === 0 ? (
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
                      <span className="group-icon">
                        {getGroupIcon('dashboard')}
                      </span>
                      <span>{getGroupTitle('dashboard')}</span>
                      <span className="group-count">
                        ({groupedResults.totalDashboards})
                      </span>
                    </div>
                    <Icons.RightOutlined className="expand-icon" iconSize="s" />
                  </GroupTitle>
                  <GroupContent isExpanded={expandedGroups.has('dashboards')}>
                    {groupedResults.dashboards.map((result, idx) => {
                      const dashboard = result.item as DashboardInTree;
                      const hasThumbnail = !!(
                        dashboard.dashboard_image_url || dashboard.thumbnail_url
                      );
                      const content = (
                        <>
                          {hasThumbnail && (
                            <div className="result-thumbnail">
                              <img
                                src={
                                  dashboard.dashboard_image_url ||
                                  dashboard.thumbnail_url
                                }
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
                              <div className="result-title">
                                {dashboard.dashboard_title}
                              </div>
                              {result.path ? (
                                <div className="result-path">{result.path}</div>
                              ) : null}
                            </div>
                            {dashboard.slug ? (
                              <div className="result-slug">
                                {dashboard.slug}
                              </div>
                            ) : null}
                          </div>
                        </>
                      );

                      // Без url ссылку построить не из чего — оставляем прежнее поведение
                      if (!dashboard.url) {
                        return (
                          <ResultItem
                            key={`dashboard-${idx}`}
                            hasThumbnail={hasThumbnail}
                            onClick={() => handleSelect(result)}
                          >
                            {content}
                          </ResultItem>
                        );
                      }

                      return (
                        <ResultItemLink
                          key={`dashboard-${idx}`}
                          hasThumbnail={hasThumbnail}
                          href={dashboard.url}
                          onClick={e => handleDashboardClick(e, result)}
                        >
                          {content}
                        </ResultItemLink>
                      );
                    })}
                    {groupedResults.totalDashboards > MAX_RESULTS_PER_GROUP && (
                      <ResultsLimitMessage>
                        {t(
                          'Показано %s из %s. Уточните поиск для просмотра всех результатов.',
                          MAX_RESULTS_PER_GROUP,
                          groupedResults.totalDashboards,
                        )}
                      </ResultsLimitMessage>
                    )}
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
                      <span className="group-count">
                        ({groupedResults.totalBooks})
                      </span>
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
                        {t(
                          'Показано %s из %s. Уточните поиск для просмотра всех результатов.',
                          MAX_RESULTS_PER_GROUP,
                          groupedResults.totalBooks,
                        )}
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
                      <span className="group-icon">
                        {getGroupIcon('chapter')}
                      </span>
                      <span>{getGroupTitle('chapter')}</span>
                      <span className="group-count">
                        ({groupedResults.totalChapters})
                      </span>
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
                        {t(
                          'Показано %s из %s. Уточните поиск для просмотра всех результатов.',
                          MAX_RESULTS_PER_GROUP,
                          groupedResults.totalChapters,
                        )}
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
