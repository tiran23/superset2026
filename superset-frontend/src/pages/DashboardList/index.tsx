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
import {
  isFeatureEnabled,
  FeatureFlag,
  styled,
  SupersetClient,
  t,
} from '@superset-ui/core';
import { useSelector } from 'react-redux';
import React, {
  useState,
  useMemo,
  useCallback,
  useRef,
  useLayoutEffect,
} from 'react';
import { Link } from 'react-router-dom';
import rison from 'rison';
import {
  // createFetchRelated,
  createErrorHandler,
  handleDashboardDelete,
} from 'src/views/CRUD/utils';
import { useListViewResource, useFavoriteStatus } from 'src/views/CRUD/hooks';
import ConfirmStatusChange from 'src/components/ConfirmStatusChange';
// import { TagsList } from 'src/components/Tags';
import handleResourceExport from 'src/utils/export';
import Loading from 'src/components/Loading';
import SubMenu, { SubMenuProps } from 'src/features/home/SubMenu';
import ListView, {
  ListViewProps,
  Filter,
  Filters,
  FilterOperator,
} from 'src/components/ListView';
import { dangerouslyGetItemDoNotUse } from 'src/utils/localStorageHelpers';
import Owner from 'src/types/Owner';
import Tag from 'src/types/TagType';
import withToasts from 'src/components/MessageToasts/withToasts';
// import FacePile from 'src/components/FacePile';
import Icons from 'src/components/Icons';
import DeleteModal from 'src/components/DeleteModal';
import FaveStar from 'src/components/FaveStar';
import PropertiesModal from 'src/dashboard/components/PropertiesModal';
import { Tooltip } from 'src/components/Tooltip';
import ImportModelsModal from 'src/components/ImportModal/index';

import Dashboard from 'src/dashboard/containers/Dashboard';
import {
  Dashboard as CRUDDashboard,
  // QueryObjectColumns,
} from 'src/views/CRUD/types';
import CertifiedBadge from 'src/components/CertifiedBadge';
import { loadTags } from 'src/components/Tags/utils';
import DashboardCard from 'src/features/dashboards/DashboardCard';
// import { DashboardStatus } from 'src/features/dashboards/types';
import { UserWithPermissionsAndRoles } from 'src/types/bootstrapTypes';
import { findPermission } from 'src/utils/findPermission';
// import { ModifiedInfo } from 'src/components/AuditInfo';
import { useGetOrdersInfo } from '../../hooks/orders/useGetOrdersInfo';
import DashboardTreeView from './DashboardTreeView';
import {
  useBooksTree,
  useDashboardFacts,
  useDashboardsOutsideBooks,
} from './useBooksTree';
import ReleaseModal from '../../features/releaseNotes/ReleaseModal';

const PAGE_SIZE = 25;
const EMPTY_OUTSIDE_DASHBOARDS: any[] = [];
const PASSWORDS_NEEDED_MESSAGE = t(
  'The passwords for the databases below are needed in order to ' +
    'import them together with the dashboards. Please note that the ' +
    '"Secure Extra" and "Certificate" sections of ' +
    'the database configuration are not present in export files, and ' +
    'should be added manually after the import if they are needed.',
);
const CONFIRM_OVERWRITE_MESSAGE = t(
  'You are importing one or more dashboards that already exist. ' +
    'Overwriting might cause you to lose some of your work. Are you ' +
    'sure you want to overwrite?',
);

interface DashboardListProps {
  addDangerToast: (msg: string) => void;
  addSuccessToast: (msg: string) => void;
  user: {
    userId: string | number;
    firstName: string;
    lastName: string;
  };
}

export interface Dashboard {
  changed_by_name: string;
  changed_on_delta_humanized: string;
  changed_by: string;
  dashboard_title: string;
  id: number;
  published: boolean;
  url: string;
  thumbnail_url: string;
  owners: Owner[];
  tags: Tag[];
  created_by: object;
}

const Actions = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

// Заменяет margin-bottom скрытого SubMenu, чтобы контент не прилипал к шапке
const SubMenuSpacer = styled.div`
  height: ${({ theme }) => theme.gridUnit * 4}px;
`;

// Запасная высота глобальной шапки (#main-menu) до её измерения в рантайме
const MAIN_MENU_HEIGHT = 52;

// Закрепляет SubMenu под глобальной шапкой при скролле;
// top берётся из реальной высоты #main-menu, чтобы не было щели
const StickySubMenu = styled.div<{ $top: number }>`
  position: sticky;
  top: ${({ $top }) => $top}px;
  z-index: 100;
  display: flow-root;
  background-color: ${({ theme }) => theme.colors.grayscale.light4};
`;

function DashboardList(props: DashboardListProps) {
  const { addDangerToast, addSuccessToast, user } = props;

  const { roles } = useSelector<any, UserWithPermissionsAndRoles>(
    state => state.user,
  );
  const canReadTag = findPermission('can_read', 'Tag', roles);

  const ordersInfo = useGetOrdersInfo();

  const {
    state: {
      loading,
      resourceCount: dashboardCount,
      resourceCollection: dashboards,
      bulkSelectEnabled,
    },
    setResourceCollection: setDashboards,
    hasPerm,
    fetchData,
    toggleBulkSelect,
    refreshData,
  } = useListViewResource<Dashboard>(
    'dashboard',
    t('dashboard'),
    addDangerToast,
  );
  const dashboardIds = useMemo(() => dashboards.map(d => d.id), [dashboards]);
  const [saveFavoriteStatus, favoriteStatus] = useFavoriteStatus(
    'dashboard',
    dashboardIds,
    addDangerToast,
  );

  const [dashboardToEdit, setDashboardToEdit] = useState<Dashboard | null>(
    null,
  );
  const [dashboardToDelete, setDashboardToDelete] =
    useState<CRUDDashboard | null>(null);

  const { data: treeData, loading: treeLoading } = useBooksTree(ordersInfo);
  const [factsSearchActivated, setFactsSearchActivated] = useState(false);
  const handleFactsSearchActivate = useCallback(() => {
    setFactsSearchActivated(true);
  }, []);
  const {
    data: dashboardFacts,
    loading: dashboardFactsLoading,
    error: dashboardFactsError,
  } = useDashboardFacts(ordersInfo, factsSearchActivated);
  const [showAllDashboards, setShowAllDashboards] = useState(false);
  const { data: outsideDashboards } = useDashboardsOutsideBooks(
    showAllDashboards,
    ordersInfo,
  );
  const [treeSelectedDashboardIds, setTreeSelectedDashboardIds] = useState<
    number[]
  >([]);
  const clearBookFilterRef = useRef<(() => void) | null>(null);
  const treeSearchSelectRef = useRef<((result: any) => void) | null>(null);
  const expandBookRef = useRef<((bookId: number) => void) | null>(null);
  const expandChapterRef = useRef<
    ((bookId: number, chapterId: number) => void) | null
  >(null);
  const expandDashboardRef = useRef<
    ((dashboardId: number, bookId?: number, chapterId?: number) => void) | null
  >(null);

  const handleTreeSearchSelect = useCallback(
    (
      result: any,
      collapseAllRef?: React.MutableRefObject<(() => void) | null>,
    ) => {
      if (collapseAllRef?.current) {
        collapseAllRef.current();
      }

      // Используем двойной requestAnimationFrame для задержки после сворачивания
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (
            result.type === 'book' &&
            result.bookId &&
            expandBookRef?.current
          ) {
            expandBookRef.current(result.bookId);
          } else if (
            result.type === 'chapter' &&
            result.bookId &&
            result.chapterId &&
            expandChapterRef?.current
          ) {
            expandChapterRef.current(result.bookId, result.chapterId);
          } else if (
            result.type === 'dashboard' &&
            result.item.id &&
            expandDashboardRef?.current
          ) {
            if (result.bookId && result.chapterId) {
              expandDashboardRef.current(
                result.item.id,
                result.bookId,
                result.chapterId,
              );
            } else {
              expandDashboardRef.current(result.item.id);
            }
          }
        });
      });
    },
    [],
  );

  const clearTreeSelection = useCallback(() => {
    setTreeSelectedDashboardIds([]);
  }, []);

  // Для работы bulk операций (Delete/Export) в древовидном режиме: ID → объекты Dashboard
  const treeDashboardsMap = useMemo(() => {
    const map = new Map<number, Dashboard>();
    if (treeData?.books) {
      treeData.books.forEach(book => {
        book.chapters.forEach(chapter => {
          if (chapter.dashboards) {
            chapter.dashboards.forEach(dashboard => {
              map.set(dashboard.id, dashboard as any);
            });
          }
        });
      });
    }
    return map;
  }, [treeData]);

  const treeSelectedDashboards = useMemo(
    () =>
      treeSelectedDashboardIds
        .map(id => treeDashboardsMap.get(id))
        .filter((d): d is Dashboard => d !== undefined),
    [treeSelectedDashboardIds, treeDashboardsMap],
  );

  // Очищаем выделение древовидного режима при переходе на другие режимы
  const handleViewModeChange = useCallback(
    (viewMode: string) => {
      if (viewMode !== 'tree') {
        clearTreeSelection();
      }
    },
    [clearTreeSelection],
  );

  // Функции для управления раскрытием дерева передаются напрямую через renderTree

  const treeDashboardIds = useMemo(() => {
    if (!treeData?.books) return [];
    const ids: number[] = [];
    treeData.books.forEach(book => {
      book.chapters.forEach(chapter => {
        chapter.dashboards.forEach(dashboard => {
          ids.push(dashboard.id);
        });
      });
    });
    return ids;
  }, [treeData]);

  const [saveTreeFavoriteStatus, treeFavoriteStatus] = useFavoriteStatus(
    'dashboard',
    treeDashboardIds,
    addDangerToast,
  );

  const [importingDashboard, showImportModal] = useState<boolean>(false);
  const [passwordFields, setPasswordFields] = useState<string[]>([]);
  const [preparingExport, setPreparingExport] = useState<boolean>(false);
  const [sshTunnelPasswordFields, setSSHTunnelPasswordFields] = useState<
    string[]
  >([]);
  const [sshTunnelPrivateKeyFields, setSSHTunnelPrivateKeyFields] = useState<
    string[]
  >([]);
  const [
    sshTunnelPrivateKeyPasswordFields,
    setSSHTunnelPrivateKeyPasswordFields,
  ] = useState<string[]>([]);

  const openDashboardImportModal = () => {
    showImportModal(true);
  };

  const closeDashboardImportModal = () => {
    showImportModal(false);
  };

  const handleDashboardImport = () => {
    showImportModal(false);
    refreshData();
    addSuccessToast(t('Dashboard imported'));
  };

  // TODO: Fix usage of localStorage keying on the user id
  const userKey = dangerouslyGetItemDoNotUse(user?.userId?.toString(), null);

  const canCreate = hasPerm('can_write');
  const canEdit = hasPerm('can_write');
  const canDelete = hasPerm('can_write');
  const canExport = hasPerm('can_export');

  const initialSort = [{ id: 'changed_on_delta_humanized', desc: true }];

  function openDashboardEditModal(dashboard: Dashboard) {
    setDashboardToEdit(dashboard);
  }

  function handleDashboardEdit(edits: Dashboard) {
    return SupersetClient.get({
      endpoint: `/api/v1/dashboard/${edits.id}`,
    }).then(
      ({ json = {} }) => {
        setDashboards(
          dashboards.map(dashboard => {
            if (dashboard.id === json?.result?.id) {
              const {
                changed_by_name,
                changed_by,
                dashboard_title = '',
                slug = '',
                json_metadata = '',
                changed_on_delta_humanized,
                url = '',
                certified_by = '',
                certification_details = '',
                thumbnail_url = '',
                owners,
                tags,
              } = json.result;
              return {
                ...dashboard,
                changed_by_name,
                changed_by,
                dashboard_title,
                slug,
                json_metadata,
                changed_on_delta_humanized,
                url,
                certified_by,
                certification_details,
                owners,
                tags,
                thumbnail_url,
              };
            }
            return dashboard;
          }),
        );
      },
      createErrorHandler(errMsg =>
        addDangerToast(
          t('An error occurred while fetching dashboards: %s', errMsg),
        ),
      ),
    );
  }

  const handleBulkDashboardExport = (dashboardsToExport: Dashboard[]) => {
    const ids = dashboardsToExport.map(({ id }) => id);
    handleResourceExport('dashboard', ids, () => {
      setPreparingExport(false);
    });
    setPreparingExport(true);
  };

  function handleBulkDashboardDelete(dashboardsToDelete: Dashboard[]) {
    return SupersetClient.delete({
      endpoint: `/api/v1/dashboard/?q=${rison.encode(
        dashboardsToDelete.map(({ id }) => id),
      )}`,
    }).then(
      ({ json = {} }) => {
        refreshData();
        addSuccessToast(json.message);
      },
      createErrorHandler(errMsg =>
        addDangerToast(
          t('There was an issue deleting the selected dashboards: ', errMsg),
        ),
      ),
    );
  }

  const columns = useMemo(
    () => [
      {
        Cell: ({
          row: {
            original: { id },
          },
        }: any) =>
          user?.userId && (
            <FaveStar
              itemId={id}
              saveFaveStar={saveFavoriteStatus}
              isStarred={favoriteStatus[id]}
            />
          ),
        Header: '',
        id: 'id',
        disableSortBy: true,
        size: 'xs',
        hidden: !user?.userId,
      },
      {
        Cell: ({
          row: {
            original: {
              url,
              dashboard_title: dashboardTitle,
              certified_by: certifiedBy,
              certification_details: certificationDetails,
            },
          },
        }: any) => (
          <Link to={url}>
            {certifiedBy && (
              <>
                <CertifiedBadge
                  certifiedBy={certifiedBy}
                  details={certificationDetails}
                />{' '}
              </>
            )}
            {dashboardTitle}
          </Link>
        ),
        Header: t('Name'),
        accessor: 'dashboard_title',
      },
      // {
      //   Cell: ({
      //     row: {
      //       original: { status },
      //     },
      //   }: any) =>
      //     status === DashboardStatus.PUBLISHED ? t('Published') : t('Draft'),
      //   Header: t('Status'),
      //   accessor: 'published',
      //   size: 'xl',
      // },
      // {
      //   Cell: ({
      //     row: {
      //       original: { tags = [] },
      //     },
      //   }: {
      //     row: {
      //       original: {
      //         tags: Tag[];
      //       };
      //     };
      //   }) => (
      //     // Only show custom type tags
      //     <TagsList
      //       tags={tags.filter(
      //         (tag: Tag) => tag.type === 'TagTypes.custom' || tag.type === 1,
      //       )}
      //       maxTags={3}
      //     />
      //   ),
      //   Header: t('Tags'),
      //   accessor: 'tags',
      //   disableSortBy: true,
      //   hidden: !isFeatureEnabled(FeatureFlag.TaggingSystem),
      // },
      // {
      //   Cell: ({
      //     row: {
      //       original: { owners = [] },
      //     },
      //   }: any) => <FacePile users={owners} />,
      //   Header: t('Owners'),
      //   accessor: 'owners',
      //   disableSortBy: true,
      //   size: 'xl',
      // },
      // {
      //   Cell: ({
      //     row: {
      //       original: {
      //         changed_on_delta_humanized: changedOn,
      //         changed_by: changedBy,
      //       },
      //     },
      //   }: any) => <ModifiedInfo date={changedOn} user={changedBy} />,
      //   Header: t('Last modified'),
      //   accessor: 'changed_on_delta_humanized',
      //   size: 'xl',
      // },
      {
        Cell: ({ row: { original } }: any) => {
          const handleDelete = () =>
            handleDashboardDelete(
              original,
              refreshData,
              addSuccessToast,
              addDangerToast,
            );
          const handleEdit = () => openDashboardEditModal(original);
          const handleExport = () => handleBulkDashboardExport([original]);

          return (
            <Actions className="actions">
              {canDelete && (
                <ConfirmStatusChange
                  title={t('Please confirm')}
                  description={
                    <>
                      {t('Are you sure you want to delete')}{' '}
                      <b>{original.dashboard_title}</b>?
                    </>
                  }
                  onConfirm={handleDelete}
                >
                  {confirmDelete => (
                    <Tooltip
                      id="delete-action-tooltip"
                      title={t('Delete')}
                      placement="bottom"
                    >
                      <span
                        role="button"
                        tabIndex={0}
                        className="action-button"
                        onClick={confirmDelete}
                      >
                        <Icons.Trash data-test="dashboard-list-trash-icon" />
                      </span>
                    </Tooltip>
                  )}
                </ConfirmStatusChange>
              )}
              {canExport && (
                <Tooltip
                  id="export-action-tooltip"
                  title={t('Export')}
                  placement="bottom"
                >
                  <span
                    role="button"
                    tabIndex={0}
                    className="action-button"
                    onClick={handleExport}
                  >
                    <Icons.Share />
                  </span>
                </Tooltip>
              )}
              {canEdit && (
                <Tooltip
                  id="edit-action-tooltip"
                  title={t('Edit')}
                  placement="bottom"
                >
                  <span
                    role="button"
                    tabIndex={0}
                    className="action-button"
                    onClick={handleEdit}
                  >
                    <Icons.EditAlt data-test="edit-alt" />
                  </span>
                </Tooltip>
              )}
            </Actions>
          );
        },
        Header: t('Actions'),
        id: 'actions',
        hidden: !canEdit && !canDelete && !canExport,
        disableSortBy: true,
      },
      // {
      //   accessor: QueryObjectColumns.ChangedBy,
      //   hidden: true,
      // },
    ],
    [
      user?.userId,
      canEdit,
      canDelete,
      canExport,
      saveFavoriteStatus,
      favoriteStatus,
      refreshData,
      addSuccessToast,
      addDangerToast,
    ],
  );

  const favoritesFilter: Filter = useMemo(
    () => ({
      Header: t('Favorite'),
      key: 'favorite',
      id: 'id',
      urlDisplay: 'favorite',
      input: 'select',
      operator: FilterOperator.DashboardIsFav,
      unfilteredLabel: t('Any'),
      selects: [
        { label: t('Yes'), value: true },
        { label: t('No'), value: false },
      ],
    }),
    [],
  );

  const filters: Filters = useMemo(() => {
    const filters_list = [
      ...(user?.userId
        ? [{ ...favoritesFilter, input: 'checkbox' as const }]
        : []),
      {
        Header: t('Поиск'),
        key: 'search',
        id: 'dashboard_title',
        input: 'search',
        operator: FilterOperator.TitleOrSlug,
      },
      // {
      //   Header: t('Status'),
      //   key: 'published',
      //   id: 'published',
      //   input: 'select',
      //   operator: FilterOperator.Equals,
      //   unfilteredLabel: t('Any'),
      //   selects: [
      //     { label: t('Published'), value: true },
      //     { label: t('Draft'), value: false },
      //   ],
      // },
      ...(isFeatureEnabled(FeatureFlag.TaggingSystem) && canReadTag
        ? [
            {
              Header: t('Tag'),
              key: 'tags',
              id: 'tags',
              input: 'select',
              operator: FilterOperator.DashboardTags,
              unfilteredLabel: t('All'),
              fetchSelects: loadTags,
            },
          ]
        : []),
      // {
      //   Header: t('Owner'),
      //   key: 'owner',
      //   id: 'owners',
      //   input: 'select',
      //   operator: FilterOperator.RelationManyMany,
      //   unfilteredLabel: t('All'),
      //   fetchSelects: createFetchRelated(
      //     'dashboard',
      //     'owners',
      //     createErrorHandler(errMsg =>
      //       addDangerToast(
      //         t(
      //           'An error occurred while fetching dashboard owner values: %s',
      //           errMsg,
      //         ),
      //       ),
      //     ),
      //     props.user,
      //   ),
      //   paginate: true,
      // },
      // {
      //   Header: t('Certified'),
      //   key: 'certified',
      //   id: 'id',
      //   urlDisplay: 'certified',
      //   input: 'select',
      //   operator: FilterOperator.DashboardIsCertified,
      //   unfilteredLabel: t('Any'),
      //   selects: [
      //     { label: t('Yes'), value: true },
      //     { label: t('No'), value: false },
      //   ],
      // },
      // {
      //   Header: t('Modified by'),
      //   key: 'changed_by',
      //   id: 'changed_by',
      //   input: 'select',
      //   operator: FilterOperator.RelationOneMany,
      //   unfilteredLabel: t('All'),
      //   fetchSelects: createFetchRelated(
      //     'dashboard',
      //     'changed_by',
      //     createErrorHandler(errMsg =>
      //       t(
      //         'An error occurred while fetching dataset datasource values: %s',
      //         errMsg,
      //       ),
      //     ),
      //     user,
      //   ),
      //   paginate: true,
      // },
    ] as Filters;
    return filters_list;
  }, [addDangerToast, favoritesFilter, props.user]);

  const treeFiltersConfig = useMemo(() => {
    const bookOptions = [
      ...(treeData?.books?.map((book: any) => ({
        label: book.name,
        value: book.id,
      })) || []),
    ];

    return [
      {
        Header: t('Книга'),
        key: 'book',
        id: 'book_filter',
        input: 'select',
        operator: FilterOperator.Equals,
        unfilteredLabel: t('Все книги'),
        selects: bookOptions,
        toolTipDescription: t('Работает только в режиме Tree view'),
      },
    ] as Filters;
  }, [treeData]);

  const sortTypes = [
    {
      desc: false,
      id: 'dashboard_title',
      label: t('По дате изменения'),
      value: 'alphabetical',
    },
    // {
    //   desc: true,
    //   id: 'changed_on_delta_humanized',
    //   label: t('Recently modified'),
    //   value: 'recently_modified',
    // },
    // {
    //   desc: false,
    //   id: 'changed_on_delta_humanized',
    //   label: t('Least recently modified'),
    //   value: 'least_recently_modified',
    // },
  ];

  const renderCard = useCallback(
    (dashboard: Dashboard) => (
      <DashboardCard
        dashboard={dashboard as any}
        hasPerm={hasPerm}
        bulkSelectEnabled={bulkSelectEnabled}
        showThumbnails={
          userKey
            ? userKey.thumbnails
            : isFeatureEnabled(FeatureFlag.Thumbnails)
        }
        userId={user?.userId}
        loading={loading}
        openDashboardEditModal={openDashboardEditModal as any}
        saveFavoriteStatus={saveFavoriteStatus}
        favoriteStatus={favoriteStatus[dashboard.id]}
        handleBulkDashboardExport={handleBulkDashboardExport as any}
        onDelete={dashboard => setDashboardToDelete(dashboard as any)}
      />
    ),
    [
      bulkSelectEnabled,
      favoriteStatus,
      hasPerm,
      loading,
      user?.userId,
      saveFavoriteStatus,
      userKey,
    ],
  );

  const renderTree = useCallback(
    (
      filters?: any[],
      treeFiltersFromListView?: any[],
      showAllDashboards?: boolean,
      expandAllRef?: React.MutableRefObject<(() => void) | null>,
      collapseAllRef?: React.MutableRefObject<(() => void) | null>,
      clearSelectionRef?: React.MutableRefObject<(() => void) | null>,
      clearBookFilterFn?: () => void,
    ) => {
      if (clearBookFilterFn) {
        clearBookFilterRef.current = clearBookFilterFn;
      }

      if (treeLoading) {
        return <Loading />;
      }
      if (!treeData) {
        return null;
      }

      const bookFilter = treeFiltersFromListView?.find(
        f => f.id === 'book_filter',
      );
      let bookFilterValue =
        bookFilter?.value?.value !== undefined
          ? bookFilter.value.value
          : bookFilter?.value || 'all_books';

      if (showAllDashboards) {
        bookFilterValue = 'all_dashboards';
      }

      if (treeSearchSelectRef) {
        treeSearchSelectRef.current = (result: any) =>
          handleTreeSearchSelect(result, collapseAllRef);
      }

      return (
        <DashboardTreeView
          treeData={treeData}
          showThumbnails={
            userKey
              ? userKey.thumbnails
              : isFeatureEnabled(FeatureFlag.Thumbnails)
          }
          hasPerm={hasPerm}
          userId={user?.userId as number | undefined}
          saveFavoriteStatus={saveTreeFavoriteStatus}
          favoriteStatus={treeFavoriteStatus}
          handleBulkDashboardExport={handleBulkDashboardExport as any}
          onDelete={dashboard => setDashboardToDelete(dashboard as any)}
          openDashboardEditModal={openDashboardEditModal as any}
          bookFilterValue={bookFilterValue}
          filters={filters}
          bulkSelectEnabled={bulkSelectEnabled}
          onSelectionChange={setTreeSelectedDashboardIds}
          onClearSelection={fn => {
            if (clearSelectionRef) clearSelectionRef.current = fn;
          }}
          onExpandAll={fn => {
            if (expandAllRef) expandAllRef.current = fn;
          }}
          onCollapseAll={fn => {
            if (collapseAllRef) collapseAllRef.current = fn;
          }}
          onExpandBook={fn => {
            expandBookRef.current = fn;
          }}
          onExpandChapter={fn => {
            expandChapterRef.current = fn;
          }}
          onExpandDashboard={fn => {
            expandDashboardRef.current = fn;
          }}
          onBookFilterNotFound={() => {
            if (clearBookFilterRef.current) clearBookFilterRef.current();
          }}
          ordersInfo={ordersInfo}
          outsideDashboards={outsideDashboards || []}
        />
      );
    },
    [
      treeLoading,
      treeData,
      userKey,
      hasPerm,
      user?.userId,
      saveTreeFavoriteStatus,
      treeFavoriteStatus,
      openDashboardEditModal,
      bulkSelectEnabled,
      ordersInfo,
      outsideDashboards,
      handleTreeSearchSelect,
    ],
  );

  const subMenuRef = useRef<HTMLDivElement>(null);
  // Реальная высота глобальной шапки #main-menu
  const [mainMenuHeight, setMainMenuHeight] = useState(MAIN_MENU_HEIGHT);
  const [listHeaderStickyTop, setListHeaderStickyTop] =
    useState(MAIN_MENU_HEIGHT);

  // Следим за высотой #main-menu, чтобы панель прилипала вплотную к шапке
  useLayoutEffect(() => {
    const menuEl = document.getElementById('main-menu');
    if (!menuEl) {
      return undefined;
    }
    const updateMenuHeight = () =>
      setMainMenuHeight(menuEl.getBoundingClientRect().height);
    updateMenuHeight();
    const observer = new ResizeObserver(updateMenuHeight);
    observer.observe(menuEl);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = subMenuRef.current;
    if (!el) {
      return undefined;
    }
    const updateOffset = () =>
      setListHeaderStickyTop(mainMenuHeight + el.offsetHeight);
    updateOffset();
    const observer = new ResizeObserver(updateOffset);
    observer.observe(el);
    return () => observer.disconnect();
  }, [mainMenuHeight]);

  const subMenuButtons: SubMenuProps['buttons'] = [];
  if (canDelete || canExport) {
    subMenuButtons.push({
      name: t('Bulk select'),
      buttonStyle: 'secondary',
      'data-test': 'bulk-select',
      onClick: toggleBulkSelect,
    });
  }
  if (canCreate) {
    subMenuButtons.push({
      name: (
        <>
          <i className="fa fa-plus" /> {t('Dashboard')}
        </>
      ),
      buttonStyle: 'primary',
      onClick: () => {
        window.location.assign('/dashboard/new/');
      },
    });

    subMenuButtons.push({
      name: (
        <Tooltip
          id="import-tooltip"
          title={t('Import dashboards')}
          placement="bottomRight"
        >
          <Icons.Import data-test="import-button" />
        </Tooltip>
      ),
      buttonStyle: 'link',
      onClick: openDashboardImportModal,
    });
  }
  return (
    <>
      <StickySubMenu ref={subMenuRef} $top={mainMenuHeight}>
        {canCreate ? (
          <SubMenu name={t('Dashboards')} buttons={subMenuButtons} />
        ) : (
          <SubMenuSpacer />
        )}
      </StickySubMenu>
      <ConfirmStatusChange
        title={t('Please confirm')}
        description={t(
          'Are you sure you want to delete the selected dashboards?',
        )}
        onConfirm={handleBulkDashboardDelete}
      >
        {confirmDelete => {
          const bulkActions: ListViewProps['bulkActions'] = [];
          if (canDelete) {
            bulkActions.push({
              key: 'delete',
              name: t('Delete'),
              type: 'danger',
              onSelect: confirmDelete,
            });
          }
          if (canExport) {
            bulkActions.push({
              key: 'export',
              name: t('Export'),
              type: 'primary',
              onSelect: handleBulkDashboardExport,
            });
          }
          return (
            <>
              {dashboardToEdit && (
                <PropertiesModal
                  dashboardId={dashboardToEdit.id}
                  show
                  onHide={() => setDashboardToEdit(null)}
                  onSubmit={handleDashboardEdit}
                />
              )}
              {dashboardToDelete && (
                <DeleteModal
                  description={
                    <>
                      {t('Are you sure you want to delete')}{' '}
                      <b>{dashboardToDelete.dashboard_title}</b>?
                    </>
                  }
                  onConfirm={() => {
                    handleDashboardDelete(
                      dashboardToDelete,
                      refreshData,
                      addSuccessToast,
                      addDangerToast,
                      undefined,
                      user?.userId,
                    );
                    setDashboardToDelete(null);
                  }}
                  onHide={() => setDashboardToDelete(null)}
                  open={!!dashboardToDelete}
                  title={t('Please confirm')}
                />
              )}
              <ListView<Dashboard>
                bulkActions={bulkActions}
                bulkSelectEnabled={bulkSelectEnabled}
                cardSortSelectOptions={sortTypes}
                className="dashboard-list-view"
                columns={columns}
                count={dashboardCount}
                data={dashboards}
                disableBulkSelect={toggleBulkSelect}
                fetchData={fetchData}
                refreshData={refreshData}
                filters={filters}
                treeFilters={treeFiltersConfig}
                initialSort={initialSort}
                loading={loading}
                pageSize={PAGE_SIZE}
                addSuccessToast={addSuccessToast}
                addDangerToast={addDangerToast}
                showThumbnails={
                  userKey
                    ? userKey.thumbnails
                    : isFeatureEnabled(FeatureFlag.Thumbnails)
                }
                renderCard={renderCard}
                renderTree={renderTree}
                defaultViewMode="tree"
                showViewModeToggle={canCreate}
                enableBulkTag
                bulkTagResourceName="dashboard"
                ordersInfo={ordersInfo}
                treeSelectedDashboards={treeSelectedDashboards}
                onViewModeChange={handleViewModeChange}
                treeData={treeData}
                treeSearchSelectRef={treeSearchSelectRef}
                treeFavoriteStatus={treeFavoriteStatus}
                outsideDashboards={
                  outsideDashboards ?? EMPTY_OUTSIDE_DASHBOARDS
                }
                showAllDashboards={showAllDashboards}
                onShowAllDashboardsChange={setShowAllDashboards}
                stickyHeaderTop={listHeaderStickyTop}
                dashboardFacts={dashboardFacts}
                dashboardFactsLoading={dashboardFactsLoading}
                dashboardFactsError={dashboardFactsError}
                onDashboardFactsActivate={handleFactsSearchActivate}
              />
            </>
          );
        }}
      </ConfirmStatusChange>

      <ImportModelsModal
        resourceName="dashboard"
        resourceLabel={t('dashboard')}
        passwordsNeededMessage={PASSWORDS_NEEDED_MESSAGE}
        confirmOverwriteMessage={CONFIRM_OVERWRITE_MESSAGE}
        addDangerToast={addDangerToast}
        addSuccessToast={addSuccessToast}
        onModelImport={handleDashboardImport}
        show={importingDashboard}
        onHide={closeDashboardImportModal}
        passwordFields={passwordFields}
        setPasswordFields={setPasswordFields}
        sshTunnelPasswordFields={sshTunnelPasswordFields}
        setSSHTunnelPasswordFields={setSSHTunnelPasswordFields}
        sshTunnelPrivateKeyFields={sshTunnelPrivateKeyFields}
        setSSHTunnelPrivateKeyFields={setSSHTunnelPrivateKeyFields}
        sshTunnelPrivateKeyPasswordFields={sshTunnelPrivateKeyPasswordFields}
        setSSHTunnelPrivateKeyPasswordFields={
          setSSHTunnelPrivateKeyPasswordFields
        }
      />
      <ReleaseModal />

      {preparingExport && <Loading />}
    </>
  );
}

export default withToasts(DashboardList);
