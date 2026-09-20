import React, {useEffect, useState, useRef, useCallback} from 'react';
import {styled, t} from '@superset-ui/core';
import {Dashboard} from 'src/views/CRUD/types';
import DashboardCard from 'src/features/dashboards/DashboardCard';
import Icons from 'src/components/Icons';
import cx from 'classnames';
import { OrdersInfo } from '../../types/Orders';
import { EmptyStateBig } from 'src/components/EmptyState';

const TreeContainer = styled.div`
  ${({ theme }) => `
    padding: ${theme.gridUnit * 4}px 0;
    width: 100%;
    
    .empty-state-wrapper {
      padding-top: ${theme.gridUnit * 40}px;
    }
    
    .book-item {
      margin-bottom: ${theme.gridUnit * 6}px;
    }
    
    .book-header {
      display: flex;
      align-items: center;
      cursor: pointer;
      padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
      background: ${theme.colors.grayscale.light4};
      border-radius: ${theme.borderRadius}px;
      margin-bottom: ${theme.gridUnit * 3}px;
      transition: background 0.2s;
      
      &:hover {
        background: ${theme.colors.grayscale.light3};
      }
      
      .book-icon {
        margin-right: ${theme.gridUnit * 2}px;
        transition: transform 0.2s;
        
        &.expanded {
          transform: rotate(90deg);
        }
      }
      
      .book-name {
        font-size: ${theme.typography.sizes.l}px;
        font-weight: ${theme.typography.weights.bold};
        color: ${theme.colors.grayscale.dark1};
      }
    }
    
    .chapter-item {
      margin-left: ${theme.gridUnit * 6}px;
      margin-bottom: ${theme.gridUnit * 4}px;
    }
    
    .chapter-header {
      display: flex;
      align-items: center;
      cursor: pointer;
      padding: ${theme.gridUnit * 1.5}px ${theme.gridUnit * 2}px;
      background: ${theme.colors.primary.light4};
      border-radius: ${theme.borderRadius}px;
      margin-bottom: ${theme.gridUnit * 2}px;
      transition: background 0.2s;
      
      &:hover {
        background: ${theme.colors.primary.light3};
      }
      
      .chapter-icon {
        margin-right: ${theme.gridUnit * 2}px;
        transition: transform 0.2s;
        font-size: ${theme.typography.sizes.s}px;
        
        &.expanded {
          transform: rotate(90deg);
        }
      }
      
      .chapter-name {
        font-size: ${theme.typography.sizes.m}px;
        font-weight: ${theme.typography.weights.medium};
        color: ${theme.colors.primary.dark1};
      }
    }
    
    .dashboards-container {
      margin-left: 0;
      width: 100%;
      overflow: visible;
    }
  `}
`;

const DashboardCardsContainer = styled.div<{ showThumbnails?: boolean }>`
  ${({ theme, showThumbnails }) => `
    display: grid;
    grid-gap: ${theme.gridUnit * 4}px;
    grid-template-columns: repeat(auto-fill, minmax(250px, 300px));
    margin-top: ${theme.gridUnit * -6}px;
    padding: ${
      showThumbnails
        ? `${theme.gridUnit * 8 + 3}px ${theme.gridUnit * 4}px ${theme.gridUnit * 4}px`
        : `${theme.gridUnit * 8 + 1}px ${theme.gridUnit * 4}px ${theme.gridUnit * 4}px`
    };
  `}
`;

const CardWrapper = styled.div`
  border: 2px solid transparent;
  transition: border-color 0.3s ease;
  
  &.card-selected {
    border: 2px solid ${({ theme }) => theme.colors.primary.base};
  }
  
  &.bulk-select {
    cursor: pointer;
  }
  
  &:focus {
    outline: none;
    border: 3px solid ${({ theme }) => theme.colors.primary.base} !important;
    box-shadow: 0 0 0 2px ${({ theme }) => theme.colors.primary.light2};
  }
`;

const SectionItem = styled.div`
  ${({ theme }) => `
    margin-bottom: ${theme.gridUnit * 6}px;
    
    .section-header {
      display: flex;
      align-items: center;
      cursor: pointer;
      padding: ${theme.gridUnit * 2}px ${theme.gridUnit * 3}px;
      background: ${theme.colors.primary.light4};
      border-radius: ${theme.borderRadius}px;
      margin-bottom: ${theme.gridUnit * 3}px;
      transition: background 0.2s;
      
      &:hover {
        background: ${theme.colors.primary.light3};
      }
      
      .section-icon {
        margin-right: ${theme.gridUnit * 2}px;
        transition: transform 0.2s;
        
        &.expanded {
          transform: rotate(90deg);
        }
      }
      
      .section-name {
        font-size: ${theme.typography.sizes.l}px;
        font-weight: ${theme.typography.weights.medium};
        color: ${theme.colors.primary.dark1};
      }
    }
  `}
`;

export interface DashboardInTree extends Dashboard {
  display_order: number;
}

export interface Chapter {
  id: number;
  name: string;
  display_order: number;
  dashboards: DashboardInTree[];
}

export interface Book {
  id: number;
  name: string;
  display_order: number;
  chapters: Chapter[];
}

export interface BooksTreeData {
  books: Book[];
}

interface DashboardTreeViewProps {
  treeData: BooksTreeData;
  showThumbnails: boolean;
  hasPerm: (perm: string) => boolean;
  userId?: number;
  saveFavoriteStatus: (id: number, isStarred: boolean) => void;
  favoriteStatus: Record<number, boolean>;
  handleBulkDashboardExport: (dashboards: any[]) => void;
  onDelete: (dashboard: any) => void;
  openDashboardEditModal: (dashboard: any) => void;
  bookFilterValue?: string | number;
  filters?: any[];
  bulkSelectEnabled: boolean;
  onSelectionChange?: (selectedIds: number[]) => void;
  onClearSelection?: (fn: () => void) => void;
  onExpandAll?: (fn: () => void) => void;
  onCollapseAll?: (fn: () => void) => void;
  onBookFilterNotFound?: () => void;
  onExpandBook?: (fn: (bookId: number) => void) => void;
  onExpandChapter?: (fn: (bookId: number, chapterId: number) => void) => void;
  onExpandDashboard?: (fn: (dashboardId: number, bookId?: number, chapterId?: number) => void) => void;
  ordersInfo?: OrdersInfo;
  outsideDashboards?: any[];
}

function DashboardTreeView({
  treeData,
  showThumbnails,
  hasPerm,
  userId,
  saveFavoriteStatus,
  favoriteStatus,
  handleBulkDashboardExport,
  onDelete,
  openDashboardEditModal,
  bookFilterValue,
  filters,
  bulkSelectEnabled,
  onSelectionChange,
  onClearSelection,
  onExpandAll,
  onCollapseAll,
  onBookFilterNotFound,
  onExpandBook,
  onExpandChapter,
  onExpandDashboard,
  ordersInfo,
  outsideDashboards: outsideDashboardsProp,
}: DashboardTreeViewProps) {
  const [expandedBooks, setExpandedBooks] = useState<Set<number>>(new Set());
  const [expandedChapters, setExpandedChapters] = useState<Set<number>>(
    new Set(),
  );
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['dashboards_in_books', 'other_dashboards']),
  );
  const [selectedDashboards, setSelectedDashboards] = useState<Set<number>>(new Set());
  const bookRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const dashboardRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const outsideDashboards = outsideDashboardsProp;

  const filterDashboard = useCallback((dashboard: any) => {
    if (!filters) return true;
    
    const titleFilter = filters.find((f: any) => f.id === 'dashboard_title');
    if (titleFilter?.value) {
      const searchLower = titleFilter.value.toLowerCase();
      const titleMatch = dashboard.dashboard_title?.toLowerCase().includes(searchLower);
      const slugMatch = dashboard.slug?.toLowerCase().includes(searchLower);
      if (!titleMatch && !slugMatch) return false;
    }
    
    const favFilter = filters.find((f: any) => f.id === 'id' && f.urlDisplay === 'favorite');
    if (favFilter?.value !== undefined) {
      const isFav = favoriteStatus[dashboard.id];
      if (favFilter.value.value !== isFav) return false;
    }
    
    return true;
  }, [filters, favoriteStatus]);

  useEffect(() => {
    if (!treeData?.books) return;
    
    if (bookFilterValue && typeof bookFilterValue === 'number') {
      const book = treeData.books.find(b => b.id === bookFilterValue);
      if (book) {
        setExpandedBooks(new Set([bookFilterValue]));
        const chapterIds = book.chapters.map(c => c.id);
        setExpandedChapters(new Set(chapterIds));
        return;
      } else {
        if (onBookFilterNotFound) {
          onBookFilterNotFound();
        }
        return;
      }
    }
    
    const titleFilter = filters?.find((f: any) => f.id === 'dashboard_title');
    
    if (titleFilter?.value) {
      const bookIds: number[] = [];
      const chapterIds: number[] = [];
      
      treeData.books.forEach(book => {
        let hasMatch = false;
        book.chapters.forEach(chapter => {
          if (chapter.dashboards?.some(filterDashboard)) {
            chapterIds.push(chapter.id);
            hasMatch = true;
          }
        });
        if (hasMatch) {
          bookIds.push(book.id);
        }
      });
      
      setExpandedBooks(new Set(bookIds));
      setExpandedChapters(new Set(chapterIds));
    } else {
      const booksWithContent = getBooksWithContent(treeData.books);
      if (booksWithContent.length > 0) {
        const firstBook = booksWithContent[0];
        setExpandedBooks(new Set([firstBook.id]));
        
        const chaptersWithDashboards = getChaptersWithDashboards(firstBook.chapters);
        const firstBookChapterIds = chaptersWithDashboards.map(chapter => chapter.id);
        setExpandedChapters(new Set(firstBookChapterIds));
      }
    }
  }, [filters, treeData, filterDashboard, bookFilterValue, onBookFilterNotFound]);

  const handleClearSelection = useCallback(() => {
    setSelectedDashboards(new Set());
  }, []);
  
  // Передаем в DashboardList
  useEffect(() => {
    if (onClearSelection) {
      onClearSelection(handleClearSelection);
    }
  }, [onClearSelection, handleClearSelection]);

  // Уведомляем DashboardList об изменениях выбора
  useEffect(() => {
    if (onSelectionChange) {
      onSelectionChange(Array.from(selectedDashboards));
    }
  }, [selectedDashboards, onSelectionChange]);

  const handleExpandAll = () => {
    if (treeData?.books) {
      const allBookIds = treeData.books.map(b => b.id);
      const allChapterIds = treeData.books.flatMap(b => b.chapters.map(c => c.id));
      setExpandedBooks(new Set(allBookIds));
      setExpandedChapters(new Set(allChapterIds));
      setExpandedSections(new Set(['dashboards_in_books', 'other_dashboards']));
    }
  };

  const handleCollapseAll = () => {
    setExpandedBooks(new Set());
    setExpandedChapters(new Set());
    setExpandedSections(new Set());
  };

  const getChaptersWithDashboards = useCallback((chapters: Chapter[]) => {
    return chapters
      .map(chapter => ({
        ...chapter,
        dashboards: chapter.dashboards?.filter(filterDashboard) || [],
      }))
      .filter(chapter => chapter.dashboards.length > 0);
  }, [filterDashboard]);

  const expandBookChapters = useCallback((book: Book) => {
    const chaptersWithDashboards = getChaptersWithDashboards(book.chapters);
    const chapterIds = chaptersWithDashboards.map(chapter => chapter.id);
    setExpandedChapters(prev => {
      const newSet = new Set(prev);
      chapterIds.forEach(id => newSet.add(id));
      return newSet;
    });
  }, [getChaptersWithDashboards]);

  const handleExpandBook = useCallback((bookId: number) => {
    const book = treeData?.books?.find(b => b.id === bookId);
    if (!book) return;
    
    setExpandedBooks(prev => {
      const newSet = new Set(prev);
      newSet.add(bookId);
      return newSet;
    });
    
    expandBookChapters(book);
    
    requestAnimationFrame(() => {
      const bookElement = bookRefs.current.get(bookId);
      if (bookElement) {
        bookElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, [treeData, expandBookChapters]);

  // для раскрытия главы (раскрывает книгу и конкретную главу)
  const handleExpandChapter = useCallback((bookId: number, chapterId: number) => {
    setExpandedBooks(prev => {

      const newSet = new Set(prev);
      newSet.add(bookId);
      return newSet;
    });
    
    setExpandedChapters(prev => {
      const newSet = new Set(prev);
      newSet.add(chapterId);
      return newSet;
    });
    
    requestAnimationFrame(() => {
      const chapterElement = document.querySelector(`[data-chapter-id="${chapterId}"]`);
      if (chapterElement) {
        chapterElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, []);

  // для раскрытия дашборда (раскрывает книгу и главу, где находится дашборд, и выделяет его)
  const handleExpandDashboard = useCallback((dashboardId: number, bookId?: number, chapterId?: number) => {
    const scrollToDashboard = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const dashboardElement = dashboardRefs.current.get(dashboardId) ||
            document.querySelector(`[data-dashboard-id="${dashboardId}"]`);
          if (dashboardElement instanceof HTMLElement) {
            dashboardElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            dashboardElement.focus();
          }
        });
      });
    };

    if (bookFilterValue === 'all_dashboards') {
      const isInBooks = treeData?.books?.some((book: Book) =>
        book.chapters.some(chapter =>
          chapter.dashboards?.some(d => d.id === dashboardId),
        ),
      );
      const sectionId = isInBooks ? 'dashboards_in_books' : 'other_dashboards';
      setExpandedSections(prev => {
        const newSet = new Set(prev);
        newSet.add(sectionId);
        return newSet;
      });
      scrollToDashboard();
      return;
    }

    const expandAndHighlight = (targetBookId: number, targetChapterId: number) => {
      setExpandedBooks(prev => {
        const newSet = new Set(prev);
        newSet.add(targetBookId);
        return newSet;
      });

      setExpandedChapters(prev => {
        const newSet = new Set(prev);
        newSet.add(targetChapterId);
        return newSet;
      });

      scrollToDashboard();
    };

    if (bookId && chapterId) {
      expandAndHighlight(bookId, chapterId);
      return;
    }

    let foundBookId: number | null = null;
    let foundChapterId: number | null = null;

    if (treeData?.books) {
      for (const book of treeData.books) {
        for (const chapter of book.chapters) {
          if (chapter.dashboards?.some(d => d.id === dashboardId)) {
            foundBookId = book.id;
            foundChapterId = chapter.id;
            break;
          }
        }
        if (foundBookId && foundChapterId) break;
      }
    }

    if (foundBookId && foundChapterId) {
      expandAndHighlight(foundBookId, foundChapterId);
    }
  }, [treeData, bookFilterValue]);

  useEffect(() => {
    if (onExpandAll) {
      onExpandAll(handleExpandAll);
    }
    if (onCollapseAll) {
      onCollapseAll(handleCollapseAll);
    }
    if (onExpandBook) {
      onExpandBook(handleExpandBook);
    }
    if (onExpandChapter) {
      onExpandChapter(handleExpandChapter);
    }
    if (onExpandDashboard) {
      onExpandDashboard(handleExpandDashboard);
    }
  }, [onExpandAll, onCollapseAll, onExpandBook, onExpandChapter, onExpandDashboard, handleExpandAll, handleCollapseAll, handleExpandBook, handleExpandChapter, handleExpandDashboard]);


  // Книги без глав с дашбордами
  const getBooksWithContent = (books: Book[]) => {
    return books.filter(book => {
      const chaptersWithDashboards = getChaptersWithDashboards(book.chapters);
      return chaptersWithDashboards.length > 0;
    });
  };

  const toggleBook = (bookId: number) => {
    const newExpanded = new Set(expandedBooks);
    const isExpanding = !newExpanded.has(bookId);
    
    if (newExpanded.has(bookId)) {
      newExpanded.delete(bookId);
    } else {
      newExpanded.add(bookId);
    }
    setExpandedBooks(newExpanded);
    
    if (isExpanding) {
      const book = treeData.books.find(b => b.id === bookId);
      if (book) {
        expandBookChapters(book);
        
        requestAnimationFrame(() => {
          const bookElement = bookRefs.current.get(bookId);
          if (bookElement) {
            bookElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      }
    }
  };

  const toggleChapter = (chapterId: number) => {
    const newExpanded = new Set(expandedChapters);
    if (newExpanded.has(chapterId)) {
      newExpanded.delete(chapterId);
    } else {
      newExpanded.add(chapterId);
    }
    setExpandedChapters(newExpanded);
  };

  const toggleSection = (sectionId: string) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(sectionId)) {
      newExpanded.delete(sectionId);
    } else {
      newExpanded.add(sectionId);
    }
    setExpandedSections(newExpanded);
  };

  const toggleDashboardSelection = (dashboardId: number) => {
    const newSelected = new Set(selectedDashboards);
    if (newSelected.has(dashboardId)) {
      newSelected.delete(dashboardId);
    } else {
      newSelected.add(dashboardId);
    }
    setSelectedDashboards(newSelected);
  };

  const handleCardClick = (
    event: React.MouseEvent<HTMLDivElement, MouseEvent>,
    dashboardId: number,
  ) => {
    if (bulkSelectEnabled) {
      event.preventDefault();
      event.stopPropagation();
      toggleDashboardSelection(dashboardId);
    }
  };

  const handleCardKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
    dashboard: DashboardInTree | Dashboard,
  ) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (bulkSelectEnabled) {
        toggleDashboardSelection(dashboard.id);
      } else if (dashboard.url) {
        const cardElement = dashboardRefs.current.get(dashboard.id);
        if (cardElement) {
          const linkElement = cardElement.querySelector('a[href]') as HTMLAnchorElement;
          if (linkElement) {
            linkElement.click();
          }
        }
      }
    }
  };

  const compareBySlug = (
    a: { slug?: string | null; dashboard_title?: string },
    b: { slug?: string | null; dashboard_title?: string },
  ) => {
    const slugA = a.slug || '';
    const slugB = b.slug || '';
    if (slugA && slugB) return slugA.localeCompare(slugB);
    if (slugA) return -1;
    if (slugB) return 1;
    return (a.dashboard_title || '').localeCompare(b.dashboard_title || '');
  };

  const getAllDashboardsFromTree = () => {
    const dashboardsMap = new Map<number, DashboardInTree>();
    treeData.books.forEach(book => {
      book.chapters.forEach(chapter => {
        if (chapter.dashboards) {
          chapter.dashboards.forEach(dashboard => {
            if (!dashboardsMap.has(dashboard.id)) {
              dashboardsMap.set(dashboard.id, dashboard);
            }
          });
        }
      });
    });
    return Array.from(dashboardsMap.values()).sort(compareBySlug);
  };

  const hasData = treeData?.books && treeData.books.length > 0;
  const isAllDashboardsMode = bookFilterValue === 'all_dashboards';
  
  const dashboardsInBooks = isAllDashboardsMode 
    ? getAllDashboardsFromTree().filter(filterDashboard) 
    : [];
  const otherDashboards = isAllDashboardsMode 
    ? (outsideDashboards || [])
        .filter(filterDashboard)
        .slice()
        .sort(compareBySlug)
    : [];
  
  const booksToRender = hasData && !isAllDashboardsMode
    ? getBooksWithContent(treeData.books).filter(book => 
        !bookFilterValue || typeof bookFilterValue !== 'number' || book.id === bookFilterValue
      )
    : [];

  return (
    <TreeContainer>
      {!hasData && (
        <div className="empty-state-wrapper">
          <EmptyStateBig
            title={t('No Data')}
            image="filter-results.svg"
          />
        </div>
      )}
      
      {hasData && isAllDashboardsMode && (
        <>
          <SectionItem>
            <div
              className="section-header"
              onClick={() => toggleSection('dashboards_in_books')}
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleSection('dashboards_in_books');
                }
              }}
            >
              <Icons.RightOutlined
                iconSize="l"
                className={`section-icon ${expandedSections.has('dashboards_in_books') ? 'expanded' : ''}`}
              />
              <span className="section-name">{t('Дашборды, вошедшие в книги и главы')}</span>
            </div>
            {expandedSections.has('dashboards_in_books') && (
              <DashboardCardsContainer showThumbnails={showThumbnails}>
                {dashboardsInBooks.map(dashboard => (
                  <CardWrapper
                    key={dashboard.id}
                    ref={(el) => {
                      if (el) {
                        dashboardRefs.current.set(dashboard.id, el);
                      } else {
                        dashboardRefs.current.delete(dashboard.id);
                      }
                    }}
                    data-dashboard-id={dashboard.id}
                    className={cx({
                      'card-selected': bulkSelectEnabled && selectedDashboards.has(dashboard.id),
                      'bulk-select': bulkSelectEnabled,
                    })}
                    onClick={e => handleCardClick(e, dashboard.id)}
                    onKeyDown={e => handleCardKeyDown(e, dashboard)}
                    tabIndex={0}
                    role="button"
                  >
                    <DashboardCard
                      dashboard={dashboard as any}
                      hasPerm={hasPerm}
                      showThumbnails={showThumbnails}
                      userId={userId}
                      loading={false}
                      bulkSelectEnabled={bulkSelectEnabled}
                      saveFavoriteStatus={saveFavoriteStatus}
                      favoriteStatus={favoriteStatus[dashboard.id]}
                      handleBulkDashboardExport={handleBulkDashboardExport}
                      onDelete={onDelete}
                      openDashboardEditModal={openDashboardEditModal}
                    />
                  </CardWrapper>
                ))}
              </DashboardCardsContainer>
            )}
          </SectionItem>

          {otherDashboards.length > 0 && (
            <SectionItem>
              <div
                className="section-header"
                onClick={() => toggleSection('other_dashboards')}
                role="button"
                tabIndex={0}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    toggleSection('other_dashboards');
                  }
                }}
              >
                <Icons.RightOutlined
                  iconSize="l"
                  className={`section-icon ${expandedSections.has('other_dashboards') ? 'expanded' : ''}`}
                />
                <span className="section-name">{t('Прочие дашборды')}</span>
              </div>
              {expandedSections.has('other_dashboards') && (
                <DashboardCardsContainer showThumbnails={showThumbnails}>
                  {otherDashboards.map(dashboard => (
                    <CardWrapper
                      key={dashboard.id}
                      ref={(el) => {
                        if (el) {
                          dashboardRefs.current.set(dashboard.id, el);
                        } else {
                          dashboardRefs.current.delete(dashboard.id);
                        }
                      }}
                      data-dashboard-id={dashboard.id}
                      className={cx({
                        'card-selected': bulkSelectEnabled && selectedDashboards.has(dashboard.id),
                        'bulk-select': bulkSelectEnabled,
                      })}
                      onClick={e => handleCardClick(e, dashboard.id)}
                      onKeyDown={e => handleCardKeyDown(e, dashboard)}
                      tabIndex={0}
                      role="button"
                    >
                      <DashboardCard
                        dashboard={dashboard as any}
                        hasPerm={hasPerm}
                        showThumbnails={showThumbnails}
                        userId={userId}
                        loading={false}
                        bulkSelectEnabled={bulkSelectEnabled}
                        saveFavoriteStatus={saveFavoriteStatus}
                        favoriteStatus={favoriteStatus[dashboard.id]}
                        handleBulkDashboardExport={handleBulkDashboardExport}
                        onDelete={onDelete}
                        openDashboardEditModal={openDashboardEditModal}
                      />
                    </CardWrapper>
                  ))}
                </DashboardCardsContainer>
              )}
            </SectionItem>
          )}
        </>
      )}

      {/* Обычный древовидный режим */}
      {hasData && !isAllDashboardsMode && booksToRender.map(book => {
        const isBookExpanded = expandedBooks.has(book.id);
        return (
          <div 
            key={book.id} 
            className="book-item"
            data-book-id={book.id}
            ref={el => {
              if (el) {
                bookRefs.current.set(book.id, el);
              } else {
                bookRefs.current.delete(book.id);
              }
            }}
          >
            <div
              className="book-header"
              onClick={() => toggleBook(book.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleBook(book.id);
                }
              }}
            >
              <Icons.RightOutlined
                iconSize="l"
                className={`book-icon ${isBookExpanded ? 'expanded' : ''}`}
              />
              <span className="book-name">{book.name}</span>
            </div>

            {isBookExpanded &&
              getChaptersWithDashboards(book.chapters).map(chapter => {
                const isChapterExpanded = expandedChapters.has(chapter.id);
                return (
                  <div key={chapter.id} className="chapter-item" data-chapter-id={chapter.id}>
                    <div
                      className="chapter-header"
                      onClick={() => toggleChapter(chapter.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleChapter(chapter.id);
                        }
                      }}
                    >
                      <Icons.RightOutlined
                        iconSize="m"
                        className={`chapter-icon ${
                          isChapterExpanded ? 'expanded' : ''
                        }`}
                      />
                      <span className="chapter-name">{chapter.name}</span>
                    </div>

                    {isChapterExpanded && chapter.dashboards.length > 0 && (
                      <div className="dashboards-container">
                        <DashboardCardsContainer showThumbnails={showThumbnails}>
                          {chapter.dashboards.map(dashboard => (
                            <CardWrapper
                              key={dashboard.id}
                              ref={(el) => {
                                if (el) {
                                  dashboardRefs.current.set(dashboard.id, el);
                                } else {
                                  dashboardRefs.current.delete(dashboard.id);
                                }
                              }}
                              data-dashboard-id={dashboard.id}
                              className={cx({
                                'card-selected': bulkSelectEnabled && selectedDashboards.has(dashboard.id),
                                'bulk-select': bulkSelectEnabled,
                              })}
                              onClick={e => handleCardClick(e, dashboard.id)}
                              onKeyDown={e => handleCardKeyDown(e, dashboard)}
                              tabIndex={0}
                              role="button"
                            >
                              <DashboardCard
                                dashboard={dashboard}
                                hasPerm={hasPerm}
                                bulkSelectEnabled={bulkSelectEnabled}
                                showThumbnails={showThumbnails}
                                userId={userId}
                                loading={false}
                                openDashboardEditModal={openDashboardEditModal}
                                saveFavoriteStatus={saveFavoriteStatus}
                                favoriteStatus={favoriteStatus[dashboard.id]}
                                handleBulkDashboardExport={
                                  handleBulkDashboardExport
                                }
                                onDelete={onDelete}
                              />
                            </CardWrapper>
                          ))}
                        </DashboardCardsContainer>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        );
      })}
    </TreeContainer>
  );
}

export default DashboardTreeView;


