import { useTheme } from '@emotion/react';
import { css, styled, SupersetClient, t } from '@superset-ui/core';
import { DataNode } from 'antd/lib/tree';
import React, {
  memo,
  useCallback,
  useEffect,
  useState,
  useRef,
  useMemo,
} from 'react';
import { RootState } from 'src/dashboard/types';
import { LevelOption } from 'src/dashboard/reducers/customizeSlice';
import { findPermission } from 'src/utils/findPermission';
import ErrorBoundary from 'src/components/ErrorBoundary';
import Icons from 'src/components/Icons';
import { StyledModal } from 'src/components/Modal';
import Footer from 'src/dashboard/components/nativeFilters/components/Footer/Footer';
import {
  selectorModalType,
  selectorName,
} from 'src/dashboard/components/nativeFilters/constants';
import { useDispatch, useSelector } from 'react-redux';
import {
  updateSelectorByKey,
  updateInitialSelectedOptions,
} from 'src/dashboard/features/selectors/selectorsSlice';
import { triggerQuery } from 'src/components/Chart/chartAction';
import {
  ProductDictOption,
  ProductOption,
  ProductType,
} from 'src/dashboard/features/selectors/types';
import { isEqual } from 'lodash';
import {
  flattenDictOptions,
  formatFulldesc,
  withBasicProductKey,
} from 'src/dashboard/components/nativeFilters/FilterBar/utils';
import { useDebounceValue } from 'src/hooks/useDebounceValue';
import { checkIsExternalUser } from 'src/features/user/api';
import { message } from 'antd';
import {
  RatingPopover,
  RatingPopoverHandle,
} from '../../../../RatingPopover/RatingPopover';
import { Constructor } from './Constructor';
import DynamicSelectionLink from './DynamicSelectionModal/DynamicSelectionLink';
import { StartProduct } from '../../../../../FilterBar/types';
import { SLOW_DEBOUNCE } from '../../../../../../../../constants';
import {
  transformProductSetResponse,
  buildBasicProductKey,
  getConstructorMaxQuantity,
} from '../utils';
import {
  fromListItem,
  fromResponse,
  toCreatePayload,
  toUpdatePayload,
} from '../utils/customProductMapping';
import {
  copyCustomProduct,
  createCustomProduct,
  deleteCustomProducts,
  getAllCustomProducts,
  getCustomProduct,
  shareCustomProductsAll,
  shareCustomProductsInternal,
  unshareCustomProductsAll,
  unshareCustomProductsInternal,
  updateCustomProduct,
} from '../api/customProductsApi';
import {
  getRatingFromStorage,
  saveRating,
} from '../../../../RatingPopover/ratingStorage';
import { ShareType } from '../../../../SelectorsSet/constants';
import { ShareTypeValue } from '../../../../SelectorsSet/types';
import { RatingData } from '../../../../RatingPopover/types';
import { COPY_TYPE, CopyType } from '../types';
import { buildFactItems, sortSelection } from './SortPopover/sortSelection';
import { fetchProductFactValues } from '../api/productFactValuesApi';
import { SortPopoverHandle, SortData } from './SortPopover';

interface ModalProps {
  className?: string;
  isOpen: boolean;
  onSave: (checkedOptions: DataNode) => Promise<void>;
  onCancel: () => void;
  modalType: 'product' | 'productAll';
  onPreview: (
    chosenItems: string[],
    chosenFilters: { [key: string]: string[] },
    treeId: number,
  ) => void;
}

const MODAL_MARGIN = 16;
const MIN_WIDTH = 1320;
const StyledModalWrapper = styled(StyledModal)<{ expanded: boolean }>`
  min-width: ${MIN_WIDTH}px;
  width: ${({ expanded }) => (expanded ? '100%' : MIN_WIDTH)} !important;

  @media (max-width: ${MIN_WIDTH + MODAL_MARGIN * 2}px) {
    width: 100% !important;
    min-width: auto;
  }

  .ant-modal-body {
    display: flex;
    flex-direction: column;
    height: 550px;
    min-height: 0;
    overflow: hidden;
    padding: 0;
  }

  .ant-modal-header,
  .ant-modal-footer {
    flex: 0 0 auto;
  }

  ${({ expanded }) =>
    expanded &&
    css`
      height: 100%;

      .ant-modal-body {
        flex: 1 1 auto;
      }
      .ant-modal-content {
        height: 100%;
      }
    `}
`;

export const StyledModalBody = styled.div`
  display: flex;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  flex-direction: row;
  flex: 1;
  .filters-list {
    width: ${({ theme }) => theme.gridUnit * 50}px;
    overflow: auto;
  }
`;

export const StyledExpandButtonWrapper = styled.div`
  margin-left: ${({ theme }) => theme.gridUnit * 4}px;
`;

export const StyledSepFunctionWrapper = styled.div`
  gap: ${({ theme }) => theme.gridUnit}px;
  display: flex;
  justify-content: end;
  margin: ${({ theme }) => theme.gridUnit}px
    ${({ theme }) => theme.gridUnit * 4}px;
`;

// A custom product's selection identity is just its `key` (`custom-<id>`)
const stripVolatile = (list: ProductOption[]) =>
  list.map(item => {
    if (item.productMode !== 'custom') return item;
    return { productMode: item.productMode, key: item.key ?? item.value };
  });

export const Modal = memo(
  ({
    isOpen,
    modalType,
    onCancel,
    onPreview,
    onSave, // className,
  }: ModalProps) => {
    const {
      options,
      availableHierarchies,
      constructorQuantity = 30,
      chosenHierarchy,
      onlyAdvancedMode,
    } = useSelector(
      (state: any) => state.selectors.selectors[modalType] as ProductType,
    );

    const { selectedOptions } = useSelector(
      (state: any) => state.selectors.selectors[modalType] as ProductType,
    );

    const charts = useSelector((state: RootState) => state.charts);
    const chartIds = useMemo(() => Object.keys(charts ?? {}), [charts]);

    const {
      orders: { selectedValue: selectedOrder },
      companies: { selectedValue: selectedCompany },
    } = useSelector((state: RootState) => state.orders);

    const user = useSelector((state: RootState) => state.user);
    const dashboardId = useSelector<any, number>(
      ({ dashboardInfo }) => dashboardInfo?.id,
    );

    // Role permission to manage custom products
    const canEditCustom = findPermission(
      'can_edit_custom_products',
      'CustomProductsList',
      user?.roles,
    );

    const dispatch = useDispatch();

    const rlsRestriction = selectedOrder
      ? { column: 'order_id', value: selectedOrder.value }
      : {};

    const initialCheckedData = useMemo(
      () =>
        options.map(withBasicProductKey).map(item => ({
          title: item.title,
          key: item.value,
          fullTitle: item.fullTitle,
          type: item.type,
          label: item.label,
          value: item.value,
          productMode: item.productMode,
          hierarchyId: item.hierarchyId,
          containedProducts: item.containedProducts,
          level: item.level,
          ...(item.productMode === 'dynamic'
            ? { dynamicData: item.dynamicData }
            : {}),
          ...(item.productMode === 'custom'
            ? { customData: item.customData }
            : {}),
        })),
      [options],
    );

    const [dictOptions, setDictOptions] = useState<ProductDictOption[]>([]);

    const [checkedData, setCheckedData] = useState<ProductOption[]>(
      initialCheckedData || [],
    );
    const [itemsList, setItemsList] = useState([]);
    const [treeId, setTreeId] = useState<number | string>();
    const [startProduct, setStartProduct] = useState<StartProduct>();
    const [chosenFilters, setChosenFilters] = useState<
      Record<string, string[]>
    >({});
    const [initialFilters, setInitialFilters] = useState<
      Record<string, string[]>
    >({});
    const [chosenItems, setChosenItems] = useState<string[]>([]);
    const debouncedChosenItems = useDebounceValue(
      chosenItems,
      SLOW_DEBOUNCE * 2,
    );
    const [searchQuery, setSearchQuery] = useState('');

    const initialCurrentProductId = initialCheckedData[0]?.key || '0';
    const [currentProductId, setCurrentProductId] = useState(
      initialCurrentProductId,
    );

    // плавающие характеристики
    const [availableSoftChars, setAvailableSoftChars] = useState<
      Record<string, string[]>
    >({});
    const [chosenSoftChars, setChosenSoftChars] = useState<
      Record<string, string[]>
    >({});

    const [editingDynamicId, setEditingDynamicId] = useState<string | null>(
      null,
    );
    const [editingDynamicName, setEditingDynamicName] = useState('');
    const [isApplyingDynamicEdit, setIsApplyingDynamicEdit] = useState(false);
    const pendingDynamicEditRef = useRef<{ cancelled: boolean } | null>(null);

    type RatingState = {
      data: RatingData;
      dataLabels: {
        marketLabel: string;
        periodLabel: string;
        measureLabel: string;
      };
      // The order/company this rating belongs to, so persisting and
      // restoring stay bound to the right context when the order changes.
      context?: { orderId?: number; companyId?: number };
    };
    const [ratingState, setRatingState] = useState<RatingState | null>(null);
    const [isRatingOpen, setIsRatingOpen] = useState(false);

    // Always-current order/company so handlers can stamp the context without
    // being re-created on every order switch.
    const selectedOrderRef = useRef(selectedOrder);
    const selectedCompanyRef = useRef(selectedCompany);

    const [constructorSnapshot, setConstructorSnapshot] = useState<{
      treeId: number | string;
      chosenFilters: Record<string, string[]>;
      chosenItems: string[];
      chosenSoftChars: Record<string, string[]>;
      hierarchy: any[];
    } | null>(null);

    const [expanded, setExpanded] = useState(false);
    const [saveAlertVisible, setSaveAlertVisible] = useState<boolean>(false);
    const [mode, setMode] = useState<'basic' | 'advanced'>('advanced');

    // The tree pane contents. Derived, not stored: everything the last fetch
    // returned, except that basic mode shows nothing until a hierarchy level
    // is chosen — dictOptions empties only when the debounced fetch effect
    // catches up, while the pane must clear on the same render.
    const displayedTreeData = useMemo(
      () => (mode === 'basic' && chosenItems.length === 0 ? [] : dictOptions),
      [mode, chosenItems, dictOptions],
    );
    const [isDefaultSelection, setIsDefaultSelection] = useState<boolean>(true);
    const [isTreeLoading, setIsTreeLoading] = useState<boolean>(false);
    const [isRatingLoading, setIsRatingLoading] = useState(false);
    const [isSorting, setIsSorting] = useState<boolean>(false);
    const [isFilterLoading, setIsFilterLoading] = useState<boolean>(false);

    // Custom product state (persisted via the custom_products API)
    const [myCustomProducts, setMyCustomProducts] = useState<ProductOption[]>(
      [],
    );
    const [sharedCustomProducts, setSharedCustomProducts] = useState<
      ProductOption[]
    >([]);
    const [canCreateCustom, setCanCreateCustom] = useState(false);

    const [isExternalUser, setIsExternalUser] = useState(true);
    const [customLimit, setCustomLimit] = useState(0);
    const [customCreatedCount, setCustomCreatedCount] = useState(0);
    const [customLoading, setCustomLoading] = useState(false);
    const [isCustomMode, setIsCustomMode] = useState(false);
    // DB id of the custom product being edited (null when creating a new one).
    const [editingCustomDbId, setEditingCustomDbId] = useState<number | null>(
      null,
    );
    // Selection-list key of the product being edited, derived from its DB id
    // (custom products are keyed `custom-<id>`; see customProductMapping).
    const editingCustomKey =
      editingCustomDbId != null ? `custom-${editingCustomDbId}` : null;
    // Remember the custom save so the user can still 'apply' it.
    const [hasSavedCustomEdit, setHasSavedCustomEdit] = useState(false);
    const [customDraftProducts, setCustomDraftProducts] = useState<
      ProductOption[]
    >([]);
    const [customProductName, setCustomProductName] = useState('');
    const [showCustomProducts, setShowCustomProducts] = useState(false);
    const [customModeSnapshot, setCustomModeSnapshot] = useState<{
      checkedData: ProductOption[];
      treeId: number | string;
      chosenFilters: Record<string, string[]>;
      chosenItems: string[];
      chosenSoftChars: Record<string, string[]>;
      mode: 'basic' | 'advanced';
      currentProductId: string;
      showCustomProducts: boolean;
    } | null>(null);

    const loadingCountRef = useRef(0);
    const isInitialMount = useRef(true);
    const lastFetchParamsRef = useRef<string | null>(null);
    const fetchAbortControllerRef = useRef<AbortController | null>(null);

    const ToggleIcon = expanded
      ? Icons.FullscreenExitOutlined
      : Icons.FullscreenOutlined;

    const theme = useTheme();

    const ratingRef = useRef<RatingPopoverHandle>(null);
    const sortRef = useRef<SortPopoverHandle>(null);

    // Открытие рейтинга закрывает окно сортировки в выборке
    const handleRatingOpenChange = useCallback((open: boolean) => {
      setIsRatingOpen(open);
      if (open) {
        sortRef.current?.close();
      }
    }, []);

    const wasOpenRef = useRef(isOpen);
    const lastInitialCheckedDataRef = useRef(initialCheckedData);

    // True while the rating popover is bound to an existing dynamic rating
    const isEditingDynamicRating =
      !!editingDynamicId &&
      !!checkedData.find(d => d.key === editingDynamicId)?.dynamicData
        ?.ratingData;

    const isDynamicEditApplyDisabled =
      isApplyingDynamicEdit ||
      isTreeLoading ||
      !isEqual(chosenItems, debouncedChosenItems) ||
      (isEditingDynamicRating && isRatingLoading);

    const modalTitle = isCustomMode ? (
      <span
        css={css`
          color: ${theme.colors.primary.base};
        `}
      >
        {t('Product customization')}
      </span>
    ) : modalType === selectorModalType.product ? (
      t(selectorName.product)
    ) : (
      t(selectorName.productAll)
    );

    useEffect(() => {
      selectedOrderRef.current = selectedOrder;
      selectedCompanyRef.current = selectedCompany;
    }, [selectedOrder, selectedCompany]);
    const [ratingSnapshot, setRatingSnapshot] = useState<RatingState | null>(
      null,
    );

    // Restore the saved rating selects. Reloads from storage whenever the
    // active order/company differs from the one the current rating belongs to,
    // so switching orders shows that order's saved rating (or defaults).
    useEffect(() => {
      if (!isOpen || isEditingDynamicRating) {
        return;
      }
      const alreadyLoaded =
        ratingState?.context?.orderId === selectedOrder?.id &&
        ratingState?.context?.companyId === selectedCompany?.id;
      if (alreadyLoaded) {
        return;
      }
      const savedRating = getRatingFromStorage(
        user?.userId as number,
        dashboardId,
        selectedOrder?.id as number,
        selectedCompany?.id as number,
      );
      setRatingState(
        savedRating
          ? {
              data: savedRating,
              dataLabels: {
                marketLabel: '',
                periodLabel: '',
                measureLabel: '',
              },
              context: {
                orderId: selectedOrder?.id,
                companyId: selectedCompany?.id,
              },
            }
          : null,
      );
    }, [
      isOpen,
      isEditingDynamicRating,
      ratingState,
      user?.userId,
      dashboardId,
      selectedOrder?.id,
      selectedCompany?.id,
    ]);

    // Persist the rating selects on every change, except while editing a
    // dynamic rating. Skip when the rating belongs to a different order than
    // the one currently selected
    useEffect(() => {
      if (isEditingDynamicRating || !ratingState?.data) {
        return;
      }
      const belongsToCurrentContext =
        ratingState.context?.orderId === selectedOrder?.id &&
        ratingState.context?.companyId === selectedCompany?.id;
      if (!belongsToCurrentContext) {
        return;
      }
      saveRating(
        ratingState.data,
        user?.userId as number,
        dashboardId,
        selectedOrder?.id as number,
        selectedCompany?.id as number,
      );
    }, [
      ratingState,
      isEditingDynamicRating,
      user?.userId,
      dashboardId,
      selectedOrder?.id,
      selectedCompany?.id,
    ]);

    useEffect(() => {
      const wasOpen = wasOpenRef.current;
      const previousInitial = lastInitialCheckedDataRef.current;

      wasOpenRef.current = isOpen;
      lastInitialCheckedDataRef.current = initialCheckedData;

      if (!isOpen) {
        setShowCustomProducts(false);
        return;
      }

      const initialChanged = !isEqual(previousInitial, initialCheckedData);
      const checkedMatchesPrevious = isEqual(checkedData, previousInitial);

      const shouldReset =
        !wasOpen || (initialChanged && checkedMatchesPrevious);

      if (!shouldReset) {
        return;
      }

      lastFetchParamsRef.current = null;
      setCheckedData(initialCheckedData);
      setCurrentProductId(initialCheckedData[0]?.key || '0');
      setIsDefaultSelection(true);
      setHasSavedCustomEdit(false);
      const first = initialCheckedData[0];
      const rawMode =
        first?.productMode === 'dynamic'
          ? first?.dynamicData?.itemsMode
          : first?.productMode === 'custom'
            ? first?.customData?.baseType
            : first?.productMode;
      setMode(
        rawMode === 'basic' || rawMode === 'advanced' ? rawMode : 'advanced',
      );
    }, [isOpen, initialCheckedData, checkedData]);

    const dropEmptySoftChars = (chars: typeof chosenSoftChars) =>
      Object.keys(chars || {}).reduce((acc, key) => {
        if (chars[key].length > 0) {
          acc[key] = chars[key];
        }
        return acc;
      }, {});

    const getTreeAndFilters = async ({
      getFilters,
      getProducts,
      controller,
      hierarchy,
      s,
      mode: requestMode,
    }: {
      getFilters: boolean;
      getProducts: boolean;
      controller?: AbortController;
      hierarchy?: Record<string, any>;
      // Search string override. Defaults to the active `searchQuery`, but the
      // available-filter fetch passes `''`
      s?: string;
      // Mode override. Defaults to the active `mode`; filters-only fetches
      // pass 'advanced' since mode only shapes the products part.
      mode?: 'basic' | 'advanced';
    }): Promise<any> =>
      SupersetClient.post({
        endpoint: '/api/v1/chart/product_set',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prod_hier_level: Number(treeId),
          rls_restriction: rlsRestriction,
          s: s ?? searchQuery,
          hierarchy: hierarchy || selectionItems.hierarhy,
          soft_chars: dropEmptySoftChars(chosenSoftChars),
          mode: requestMode ?? mode,
          include: {
            filters: getFilters,
            products: getProducts,
          },
        }),
        signal: controller?.signal,
      });

    const getItemAvailableFilters = async (
      item: string,
      search = '',
      controller?: AbortController,
    ) => {
      const filteredHierarchy = selectionItems.hierarhy.map(filter => {
        if (filter.name === item) {
          return {
            ...filter,
            filteredTags: [],
            filteredNames: [],
            reversedFilter: true,
            selected: true,
          };
        }
        return {
          ...filter,
          selected: false,
        };
      });
      const response = await getTreeAndFilters({
        getFilters: true,
        getProducts: false,
        hierarchy: filteredHierarchy,
        s: search,
        mode: 'advanced',
        controller,
      });
      const { filters } = response.json;
      // Only an unsearched response is the FULL option set; caching a narrowed
      // one would corrupt the inverted `reversedFilter` payload built from it.
      if (!search) {
        setInitialFilters(prev => ({ ...prev, ...filters }));
      }
      return filters[item];
    };

    // Re-fetch without `s` to keep the stored snapshot consistent with those refreshes;
    // when nothing is searched the pane already holds the full set.
    const getUnfilteredDynamicItems = async (): Promise<any[]> => {
      let treeData = displayedTreeData;

      if (searchQuery) {
        const response = await getTreeAndFilters({
          getFilters: false,
          getProducts: true,
          s: '',
        });
        treeData = transformProductSetResponse(
          response.json,
          mode,
          Number(treeId),
        );
      }

      // Basic-mode tree data is already the flat backend product list
      return mode === 'basic' ? treeData : flattenDictOptions(treeData);
    };

    useEffect(() => {
      if (!treeId) return;

      if (isInitialMount.current) {
        isInitialMount.current = false;
        // Пропустить первый запрос из-за debounced chosen items
        return;
      }

      // Deduplicate: if params are identical to the last request, don't abort
      // the in-flight fetch and don't start a new one. This handles the case
      // where debouncedChosenItems settles after other deps already triggered
      // the correct fetch (e.g. on edit mode entry/exit).
      const fetchParamsKey = JSON.stringify({
        treeId,
        searchQuery,
        chosenItems,
        chosenFilters,
        chosenSoftChars,
        mode,
      });
      if (lastFetchParamsRef.current === fetchParamsKey) {
        if (loadingCountRef.current === 0) {
          setIsTreeLoading(false);
        }
        return;
      }
      lastFetchParamsRef.current = fetchParamsKey;

      // Shows nothing until a hierarchy level is chosen.
      // Backend would return empty products anyway — skip the request.
      if (chosenItems.length === 0) {
        fetchAbortControllerRef.current?.abort();
        setDictOptions([]);
        setIsTreeLoading(false);
        setIsFilterLoading(false);
        return;
      }

      // Params changed — abort the previous request and start a new one.
      fetchAbortControllerRef.current?.abort();
      const controller = new AbortController();
      fetchAbortControllerRef.current = controller;

      const fetchData = async () => {
        loadingCountRef.current += 1;
        setIsTreeLoading(true);
        setIsFilterLoading(true);
        try {
          const response = await getTreeAndFilters({
            getFilters: false,
            getProducts: true,
            controller,
          });
          const { chars: softCharsData, start_tag: prodStartTag } =
            response.json;

          setDictOptions(
            transformProductSetResponse(response.json, mode, Number(treeId)),
          );
          setAvailableSoftChars(softCharsData);
          setStartProduct(prodStartTag);
        } catch (e) {
          if (e.name === 'AbortError') {
            console.log('Request cancelled');
            return;
          }
          console.log('tree and filters data fetch error', e.message);
          setDictOptions([]);
        } finally {
          loadingCountRef.current -= 1;
          if (loadingCountRef.current === 0) {
            setIsTreeLoading(false);
            setIsFilterLoading(false);
          }
        }
      };

      fetchData();
    }, [
      treeId,
      searchQuery,
      chosenFilters,
      debouncedChosenItems,
      chosenSoftChars,
      mode,
    ]);

    // Abort any in-flight fetch on unmount
    useEffect(
      () => () => {
        fetchAbortControllerRef.current?.abort();
      },
      [],
    );

    // last N part

    const { isChartsLevelOnly, chartLevel, constructorLevel } = useSelector(
      (state: RootState) => state.customizeOptions.lastNOptions,
    );

    const [lastNOptions, setLastNOptions] = useState<LevelOption>(
      isChartsLevelOnly ? chartLevel : constructorLevel,
    );

    const formatTitle = useCallback(
      (value: any, options?: any) =>
        formatFulldesc(value, options || lastNOptions),
      [lastNOptions],
    );

    const selectedDataCount = useMemo(
      () =>
        checkedData.reduce(
          (acc, item) =>
            acc +
            (item.productMode === 'dynamic'
              ? item.dynamicData?.items?.length ?? 0
              : 1),
          0,
        ),
      [checkedData],
    );

    // True only when the user changed the selection itself — ignores the lazy
    // hydration of custom products' metadata/contents (see stripVolatile).
    const isSelectionDirty = useMemo(
      () =>
        isOpen &&
        !isEqual(stripVolatile(checkedData), stripVolatile(initialCheckedData)),
      [isOpen, checkedData, initialCheckedData],
    );

    const effectiveCheckedData = isCustomMode
      ? customDraftProducts
      : checkedData;
    const effectiveSetCheckedData = isCustomMode
      ? setCustomDraftProducts
      : setCheckedData;

    const addedProductKeys = useMemo(
      () => effectiveCheckedData.map(p => p.key),
      [effectiveCheckedData],
    );

    const maxQuantity = useMemo(
      () => getConstructorMaxQuantity(modalType, constructorQuantity as number),
      [modalType, constructorQuantity],
    );

    useEffect(() => {
      setLastNOptions(isChartsLevelOnly ? chartLevel : constructorLevel);
    }, [isChartsLevelOnly, chartLevel, constructorLevel]);

    // last N part

    const resetForm = () => {
      setCurrentProductId(initialCurrentProductId);
      setSaveAlertVisible(false);
      setCheckedData(initialCheckedData);
      setHasSavedCustomEdit(false);
    };

    const handleConfirmCancel = () => {
      resetForm();
      onCancel();
    };

    const ratingProductsHandler = (ratedProducts: any[] = []) => {
      // Route to the custom-product draft when building a custom product, otherwise to the main selection.
      effectiveSetCheckedData(prev => {
        const selectedKeys = prev.map(p => p.key);

        const preparedProducts = ratedProducts.filter(
          p => !selectedKeys.includes(p.key),
        );

        return [...prev, ...preparedProducts];
      });
    };

    const formChosenItems = () => {
      const addKeys = (obj: any) => {
        keys.push(obj.key);
        if (Array.isArray(obj.children)) {
          obj.children.forEach((o: any) => addKeys(o));
        }
      };

      const keys: string[] = [];
      displayedTreeData.forEach(o => addKeys(o));

      return keys;
    };
    const formRatingSelection = () => {
      const hierarhy = itemsList.map(el => {
        const filterKeys = Object.keys(chosenFilters);

        const findFiltered = (el: string, chosen: string[]) => {
          const filters = initialFilters || {};

          const matchedCount = chosen?.length || 0;

          if (matchedCount === 0) {
            return {
              filteredTags: [],
              filteredNames: [],
              reversedFilter: true,
            };
          }

          if (matchedCount > (filters?.[el]?.length || 0) / 2) {
            return {
              filteredNames: (filters?.[el] || []).filter(
                e => !chosen.includes(e),
              ),
              filteredTags: [],
              reversedFilter: true,
            };
          }

          return {
            filteredTags: [],
            filteredNames: chosen,
            reversedFilter: false,
          };
        };

        const filter = filterKeys.includes(el)
          ? findFiltered(el, chosenFilters[el])
          : { filteredTags: [], filteredNames: [], reversedFilter: true };

        const selected =
          mode === 'basic' && chosenItems.includes('ITEM')
            ? el === 'ITEM'
            : chosenItems.includes(el);

        return {
          name: el,
          selected,
          ...filter,
        };
      });

      return {
        start_product_tag: startProduct?.tag,
        hierarhy_id: treeId,
        soft_chars: dropEmptySoftChars(chosenSoftChars),
        hierarhy,
      };
    };

    const selectionItems = formRatingSelection();

    const handleModeChange = useCallback((nextMode: 'basic' | 'advanced') => {
      setMode(nextMode);
    }, []);

    const handleStartEditDynamic = async (id: string) => {
      const item = checkedData.find(d => d.key === id);
      if (!item || item.productMode !== 'dynamic' || !item.dynamicData) return;

      setConstructorSnapshot({
        treeId,
        chosenFilters,
        chosenItems,
        chosenSoftChars,
        hierarchy: selectionItems.hierarhy,
      });

      const { dynamicData } = item;

      // Reconstruct chosenFilters from stored hierarchy:
      // reversedFilter:false → filteredNames are the selected values (exact)
      // reversedFilter:true  + filteredNames:[] → no filter applied (skip)
      // reversedFilter:true  + filteredNames:[...] → filteredNames are EXCLUDED values;
      //   fetch available options and compute selected = allAvailable - excluded
      const directFilters = (dynamicData.hierarchy ?? []).reduce<
        Record<string, string[]>
      >((acc, level) => {
        if (!level.reversedFilter && level.filteredNames?.length > 0) {
          acc[level.name] = level.filteredNames;
        }
        return acc;
      }, {});

      const reversedLevels = (dynamicData.hierarchy ?? []).filter(
        h => h.reversedFilter && h.filteredNames?.length > 0,
      );

      let reconstructedFilters: Record<string, string[]> = directFilters;

      if (reversedLevels.length > 0) {
        const filtersToGet = dynamicData.hierarchy.map(level => {
          if (reversedLevels.includes(level)) {
            return {
              ...level,
              filteredTags: [],
              filteredNames: [],
              reversedFilter: true,
              selected: true,
            };
          }
          return {
            ...level,
            selected: false,
          };
        });
        try {
          const response = await SupersetClient.post({
            endpoint: '/api/v1/chart/product_set',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prod_hier_level: Number(dynamicData.hierarchyId),
              rls_restriction: dynamicData.rlsRestriction,
              s: '',
              hierarchy: filtersToGet,
              soft_chars: dynamicData.softChars ?? {},
              mode: 'advanced',
              include: { filters: true, products: false },
            }),
          });
          const { filters: availableFilters } = response.json;
          reconstructedFilters = reversedLevels.reduce(
            (acc, level) => {
              const excludedSet = new Set(level.filteredNames);
              acc[level.name] = (availableFilters[level.name] ?? []).filter(
                (o: string) => !excludedSet.has(o),
              );
              return acc;
            },
            { ...directFilters },
          );
        } catch (e) {
          console.error('Failed to fetch filters for edit mode', e);
        }
      }

      setItemsList(
        availableHierarchies.find(h => h.value === dynamicData.hierarchyId)
          ?.items ?? [],
      );
      setTreeId(dynamicData.hierarchyId);
      setMode(dynamicData.itemsMode as 'basic' | 'advanced');
      setChosenSoftChars(dynamicData.softChars ?? {});
      setChosenItems(
        dynamicData.hierarchy.filter(h => h.selected).map(h => h.name),
      );
      setChosenFilters(reconstructedFilters);
      setEditingDynamicName(item.title);
      setEditingDynamicId(id);

      if (dynamicData.ratingData) {
        const currentData = ratingRef.current?.getData();
        setRatingSnapshot(
          currentData
            ? {
                data: currentData,
                dataLabels: ratingState?.dataLabels ?? {
                  marketLabel: '',
                  periodLabel: '',
                  measureLabel: '',
                },
                context: ratingState?.context ?? {
                  orderId: selectedOrderRef.current?.id,
                  companyId: selectedCompanyRef.current?.id,
                },
              }
            : ratingState,
        );
        setRatingState({
          data: dynamicData.ratingData.data,
          dataLabels: dynamicData.ratingData.dataLabels,
        });
        ratingRef.current?.open();
      }
    };

    const handleCancelEditDynamic = () => {
      if (!constructorSnapshot) return;
      if (pendingDynamicEditRef.current) {
        pendingDynamicEditRef.current.cancelled = true;
      }
      setItemsList(
        availableHierarchies.find(h => h.value === constructorSnapshot.treeId)
          ?.items ?? [],
      );
      setTreeId(constructorSnapshot.treeId);
      setChosenFilters(constructorSnapshot.chosenFilters);
      setChosenItems(constructorSnapshot.chosenItems);
      setChosenSoftChars(constructorSnapshot.chosenSoftChars);
      // The rating selects are snapshotted only when editing a dynamic rating
      if (ratingSnapshot) {
        setRatingState(ratingSnapshot);
      }
      setRatingSnapshot(null);
      setConstructorSnapshot(null);
      setEditingDynamicId(null);
      setEditingDynamicName('');
      ratingRef.current?.close();
    };

    const fetchCustomProducts = useCallback(async () => {
      const orderId = selectedOrder?.value;
      const companyId = selectedCompany?.value;
      if (!orderId || !companyId) {
        setMyCustomProducts([]);
        setSharedCustomProducts([]);
        setCanCreateCustom(false);
        return;
      }
      setCustomLoading(true);
      try {
        const { myProducts, sharedProducts, canCreate, limit, createdCount } =
          await getAllCustomProducts(orderId, companyId);
        const myOptions = myProducts.map(fromListItem);
        const sharedOptions = sharedProducts.map(fromListItem);
        setMyCustomProducts(myOptions);
        setSharedCustomProducts(sharedOptions);

        // Hydrate checkedData custom elements by matching on the
        // `custom-<id>` key while preserving any already-loaded contained items.
        const metaByKey = new Map<string, ProductOption>();
        [...myOptions, ...sharedOptions].forEach(opt => {
          if (opt.key) metaByKey.set(opt.key, opt);
        });
        setCheckedData(prev =>
          prev.map(item => {
            if (item.productMode !== 'custom' || !item.key) return item;
            const match = metaByKey.get(item.key);
            if (!match?.customData) return item;
            return {
              ...item,
              customData: {
                ...match.customData,
                items: item.customData?.items?.length
                  ? item.customData.items
                  : match.customData.items,
              },
            };
          }),
        );
        setCanCreateCustom(canCreate);
        setCustomLimit(limit);
        setCustomCreatedCount(createdCount);
      } catch (err) {
        message.warning(t('Failed to load custom products'));
      } finally {
        setCustomLoading(false);
      }
    }, [selectedOrder?.value, selectedCompany?.value]);

    const fetchIsExternalUser = useCallback(async () => {
      try {
        const { is_external: isExternal } = await checkIsExternalUser();
        setIsExternalUser(isExternal);
      } catch (err) {
        setIsExternalUser(true);
      }
    }, []);

    useEffect(() => {
      if (!isOpen) return;
      fetchCustomProducts();
      fetchIsExternalUser();
    }, [isOpen, fetchCustomProducts, fetchIsExternalUser]);

    // Lazily fetch the contained products of a custom product on first use
    // (expand or select), since the list endpoint returns lightweight items.
    const loadCustomProductDetail = useCallback(
      async (product: ProductOption): Promise<ProductOption> => {
        // Custom products restored from a saved selection lose their
        // `customData.id`, but the `custom-<id>` key survives — fall back to it
        // so the detail can still be fetched on expand.
        const keyId = Number(String(product.key).replace(/^custom-/, ''));
        const id =
          product.customData?.id ??
          (Number.isFinite(keyId) && keyId > 0 ? keyId : undefined);
        if (!id || (product.customData?.items?.length ?? 0) > 0) {
          return product;
        }
        try {
          const res = await getCustomProduct(id, true);
          const loaded = fromResponse(res);
          // The detail endpoint omits `is_mine`, so carry the ownership flag over
          // from the list-sourced `product` (falling back to the existing list
          // entry's flag) instead of letting it drop to `undefined`.
          const loadedWithOwnership: ProductOption = loaded.customData
            ? {
                ...loaded,
                customData: {
                  ...loaded.customData,
                  isMine:
                    product.customData?.isMine ?? loaded.customData.isMine,
                },
              }
            : loaded;
          const replace = (list: ProductOption[]) =>
            list.map(p =>
              p.key === loadedWithOwnership.key
                ? {
                    ...loadedWithOwnership,
                    customData: loadedWithOwnership.customData && {
                      ...loadedWithOwnership.customData,
                      isMine:
                        p.customData?.isMine ??
                        loadedWithOwnership.customData.isMine,
                    },
                  }
                : p,
            );
          setMyCustomProducts(prev => replace(prev));
          setSharedCustomProducts(prev => replace(prev));
          // Keep the current selection in sync so the preview pane shows the freshly loaded items
          setCheckedData(prev => replace(prev));
          return loadedWithOwnership;
        } catch (err) {
          message.warning(t('Failed to load custom product'));
          return product;
        }
      },
      [],
    );

    const handleSortApply = useCallback(
      async (data: SortData) => {
        if (data.byAlphabet) {
          effectiveSetCheckedData(prev =>
            sortSelection(prev, data, formatTitle),
          );
          return;
        }

        setIsSorting(true);
        try {
          // Состав кастомного продукта подгружается лениво, при разворачивании
          // панели. Без него у позиции нет тегов, и она уехала бы в конец как
          // «без данных» — причём только у тех, кто панель не разворачивал.
          const pendingCustom = effectiveCheckedData.filter(
            item =>
              item.productMode === 'custom' && !item.customData?.items?.length,
          );
          let source = effectiveCheckedData;
          if (pendingCustom.length) {
            const loaded = await Promise.all(
              pendingCustom.map(loadCustomProductDetail),
            );
            const byKey = new Map(loaded.map(p => [String(p.key), p]));
            source = effectiveCheckedData.map(
              item => byKey.get(String(item.key)) ?? item,
            );
          }

          const factValues = await fetchProductFactValues({
            data,
            items: buildFactItems(source, mode),
            mode,
            rlsRestriction,
          });
          effectiveSetCheckedData(prev =>
            sortSelection(prev, data, formatTitle, factValues),
          );
        } catch (e) {
          message.warning({
            content: t('Failed to sort by fact'),
            duration: 3,
          });
        } finally {
          setIsSorting(false);
        }
      },
      [
        effectiveCheckedData,
        effectiveSetCheckedData,
        formatTitle,
        loadCustomProductDetail,
        mode,
        rlsRestriction,
      ],
    );

    // Open a custom product from the list in edit mode (loads its items, then
    // enters custom mode seeded with the product's name + contents).
    const handleEditCustomProduct = async (product: ProductOption) => {
      if (!canEditCustom || editingDynamicId || isCustomMode) return;
      ratingRef.current?.close();
      const loaded = await loadCustomProductDetail(product);
      setCustomModeSnapshot({
        checkedData: [...checkedData],
        treeId,
        chosenFilters: { ...chosenFilters },
        chosenItems: [...chosenItems],
        chosenSoftChars: { ...chosenSoftChars },
        mode,
        currentProductId,
        showCustomProducts,
      });
      setCustomDraftProducts([...(loaded.customData?.items ?? [])]);
      setCustomProductName(loaded.title);
      setEditingCustomDbId(loaded.customData?.id ?? null);
      setIsCustomMode(true);
      setShowCustomProducts(false);
    };

    const handleDeleteCustomProduct = useCallback(
      async (product: ProductOption) => {
        if (!canEditCustom) return;
        const id = product.customData?.id;
        if (!id) return;
        setCustomLoading(true);
        try {
          const { errors } = await deleteCustomProducts([id]);
          if (errors?.length) {
            message.warning(
              errors[0].error_message || t('Failed to delete custom product'),
            );
          }
          // Drop it from the current selection if it was checked,
          // and from the 'options' and `selectedOptions`.
          // Deletion is irreversible, so the product must leave both — otherwise
          // Cancel/reset would restore a phantom product that no longer exists in
          // the DB, and the dashboard would keep querying the deleted product.
          const nextSelectedOptions = Array.isArray(selectedOptions)
            ? selectedOptions.filter(
                (option: ProductOption) => option.value !== product.key,
              )
            : selectedOptions;
          setCheckedData(prev => prev.filter(item => item.key !== product.key));
          dispatch(
            updateSelectorByKey({
              key: modalType,
              updates: {
                options: options.filter(
                  (option: ProductOption) => option.value !== product.key,
                ),
                selectedOptions: nextSelectedOptions,
              },
            }),
          );
          // The product is gone from the DB, so the deletion must be applied
          // immediately, not left pending. Syncing initialSelectedOptions keeps a
          // dashboard Clear all/Cancel (which resets selectedOptions back to the
          // baseline) from restoring a phantom product, and re-querying the charts
          // reflects the removal right away.
          dispatch(
            updateInitialSelectedOptions({
              key: modalType,
              options: nextSelectedOptions,
            }),
          );
          chartIds.forEach(id => dispatch(triggerQuery(true, id)));
          await fetchCustomProducts();
        } catch (err) {
          message.warning(t('Failed to delete custom product'));
        } finally {
          setCustomLoading(false);
        }
      },
      [
        canEditCustom,
        fetchCustomProducts,
        dispatch,
        options,
        selectedOptions,
        modalType,
        chartIds,
      ],
    );

    const handleShareCustomProduct = useCallback(
      async (product: ProductOption, type: ShareTypeValue) => {
        if (!canEditCustom) return;
        const id = product.customData?.id;
        if (!id) return;
        setCustomLoading(true);
        try {
          if (type === ShareType.ALL) {
            await shareCustomProductsAll([id]);
          } else {
            await shareCustomProductsInternal([id]);
          }
          await fetchCustomProducts();
        } catch (err) {
          message.warning(t('Failed to share custom product'));
        } finally {
          setCustomLoading(false);
        }
      },
      [canEditCustom, fetchCustomProducts],
    );

    // Bulk share of the selected custom products by id
    const handleShareCustomProducts = useCallback(
      async (ids: number[], type: ShareTypeValue) => {
        if (!canEditCustom || ids.length === 0) return;
        setCustomLoading(true);
        try {
          if (type === ShareType.ALL) {
            await shareCustomProductsAll(ids);
          } else {
            await shareCustomProductsInternal(ids);
          }
          await fetchCustomProducts();
        } catch (err) {
          message.warning(t('Failed to share custom products'));
        } finally {
          setCustomLoading(false);
        }
      },
      [canEditCustom, fetchCustomProducts],
    );

    const handleUnshareCustomProduct = useCallback(
      async (product: ProductOption) => {
        if (!canEditCustom) return;
        const id = product.customData?.id;
        if (!id) return;
        setCustomLoading(true);
        try {
          if (product.customData?.isShared) {
            await unshareCustomProductsAll([id]);
          }
          if (product.customData?.isSharedInternal) {
            await unshareCustomProductsInternal([id]);
          }
          await fetchCustomProducts();
        } catch (err) {
          message.warning(t('Failed to unshare custom product'));
        } finally {
          setCustomLoading(false);
        }
      },
      [canEditCustom, fetchCustomProducts],
    );

    const handleEnterCustomMode = () => {
      if (!canEditCustom || editingDynamicId || isCustomMode) return;
      ratingRef.current?.close();
      setCustomModeSnapshot({
        checkedData: [...checkedData],
        treeId,
        chosenFilters: { ...chosenFilters },
        chosenItems: [...chosenItems],
        chosenSoftChars: { ...chosenSoftChars },
        mode,
        currentProductId,
        showCustomProducts,
      });
      setCustomDraftProducts([]);
      setCustomProductName('');
      setEditingCustomDbId(null);
      setIsCustomMode(true);
      setShowCustomProducts(false);
    };

    const handleCopyCustomProduct = async (
      product: ProductOption,
      copyType: CopyType,
    ) => {
      if (!canEditCustom) return;
      if (!canCreateCustom) {
        message.warning({
          content: `${t(
            'The maximum number of custom products for the company has been exceeded.',
          )} ${t('To continue, delete at least')} ${
            customCreatedCount - customLimit + 1
          }`,
          duration: 5,
        });
        return;
      }
      const id = product.customData?.id;
      if (!id) {
        message.warning(t('Failed to copy custom product'));
        return;
      }

      setCustomLoading(true);
      try {
        await copyCustomProduct(id, copyType);
        await fetchCustomProducts();
      } catch (err) {
        message.warning(t('Failed to save custom product'));
      } finally {
        setCustomLoading(false);
      }
    };

    const handleCancelCustomMode = () => {
      if (!customModeSnapshot) return;
      setCheckedData(customModeSnapshot.checkedData);
      setTreeId(customModeSnapshot.treeId);
      setChosenFilters(customModeSnapshot.chosenFilters);
      setChosenItems(customModeSnapshot.chosenItems);
      setChosenSoftChars(customModeSnapshot.chosenSoftChars);
      setMode(customModeSnapshot.mode);
      setCurrentProductId(customModeSnapshot.currentProductId);
      setItemsList(
        availableHierarchies.find(h => h.value === customModeSnapshot.treeId)
          ?.items ?? [],
      );
      setShowCustomProducts(customModeSnapshot.showCustomProducts);
      setCustomModeSnapshot(null);
      setCustomDraftProducts([]);
      setCustomProductName('');
      setEditingCustomDbId(null);
      setIsCustomMode(false);
    };

    const handleSaveCustomProduct = async () => {
      if (!canEditCustom) return;
      const name = customProductName.trim().toUpperCase();
      if (name === '') {
        message.warning({
          content: t('Name cannot be empty'),
          duration: 3,
          style: { color: theme.colors.warning.dark1 },
        });
        return;
      }

      const snapshotCheckedData = customModeSnapshot?.checkedData ?? [];

      // Name uniqueness is scoped to the user's own custom products only;
      const nameConflict = myCustomProducts.some(
        item =>
          item.title === name && item.customData?.id !== editingCustomDbId,
      );
      if (nameConflict) {
        message.warning({
          content: t('Name must be unique'),
          duration: 3,
          style: { color: theme.colors.warning.dark1 },
        });
        return;
      }

      if (customDraftProducts.length === 0) {
        message.warning({
          content: t('Select at least one product'),
          duration: 3,
          style: { color: theme.colors.warning.dark1 },
        });
        return;
      }

      const orderId = selectedOrder?.value;
      const companyId = selectedCompany?.value;
      if (!orderId || !companyId) {
        message.warning(t('Select an order and a company first'));
        return;
      }

      // New products are gated by the creation limit; editing an existing one
      // is an in-place PATCH (name + content), so it is not gated.
      if (!editingCustomDbId && !canCreateCustom) {
        message.warning({
          content: `${t(
            'The maximum number of custom products for the company has been exceeded.',
          )} ${t('To continue, delete at least')} ${
            customCreatedCount - customLimit + 1
          }`,
          duration: 5,
        });
        return;
      }

      setCustomLoading(true);
      try {
        const saved = editingCustomDbId
          ? await updateCustomProduct(
              editingCustomDbId,
              toUpdatePayload({ name, items: customDraftProducts, mode }),
            )
          : await createCustomProduct(
              toCreatePayload({
                name,
                items: customDraftProducts,
                mode,
                orderId,
                companyId,
              }),
            );

        // The create/update response includes the nested product tags, but we
        // deliberately drop them and leave `items` empty so they are lazily
        // re-fetched on the next rolldown (via loadCustomProductDetail) rather
        // than trusting the save response. All other metadata is kept.
        const loadedProduct = fromResponse(saved);
        const savedProduct: ProductOption = {
          ...loadedProduct,
          customData: loadedProduct.customData
            ? { ...loadedProduct.customData, items: [] }
            : loadedProduct.customData,
        };

        if (editingCustomKey) {
          setCheckedData(
            snapshotCheckedData.map(item =>
              item.key === editingCustomKey ? savedProduct : item,
            ),
          );
          // The edit leaves the product's key untouched, so `isSelectionDirty`
          // (which compares custom products by key alone, see stripVolatile)
          // stays false — flag it so this modal's own Apply stays available.
          setHasSavedCustomEdit(true);
          // Propagate the edit into the applied selection, mirroring the data
          // update in handleDeleteCustomProduct, so the dashboard shows the new
          // name right away.
          const replaceEdited = (list: ProductOption[]) =>
            list.map(item =>
              item.value === editingCustomKey ? savedProduct : item,
            );
          // The edited product keeps its key ('custom-<id>'), so the
          // selectedOptions/initialSelectedOptions comparison behind the
          // dashboard Apply button cannot see that its contents changed
          // (`customData` is not a reliable marker: it is reshaped by
          // fetchCustomProducts below and stripped by the constructor's own
          // Apply). Flag the change explicitly so Apply re-activates — but only
          // when the product is part of the applied selection, since editing an
          // unapplied one does not affect the charts.
          const wasSelected =
            Array.isArray(selectedOptions) &&
            selectedOptions.some(
              (option: ProductOption) => option.value === editingCustomKey,
            );
          dispatch(
            updateSelectorByKey({
              key: modalType,
              updates: {
                options: Array.isArray(options)
                  ? replaceEdited(options)
                  : options,
                selectedOptions: Array.isArray(selectedOptions)
                  ? replaceEdited(selectedOptions)
                  : selectedOptions,
                ...(wasSelected ? { customProductsDirty: true } : {}),
              },
            }),
          );
        } else {
          setCheckedData([...snapshotCheckedData, savedProduct]);
        }

        setCurrentProductId(
          customModeSnapshot?.currentProductId ?? savedProduct.key ?? '0',
        );
        setTreeId(customModeSnapshot?.treeId);
        setChosenFilters(customModeSnapshot?.chosenFilters ?? {});
        setChosenItems(customModeSnapshot?.chosenItems ?? []);
        setChosenSoftChars(customModeSnapshot?.chosenSoftChars ?? {});
        setMode(customModeSnapshot?.mode ?? 'advanced');
        setItemsList(
          availableHierarchies.find(h => h.value === customModeSnapshot?.treeId)
            ?.items ?? [],
        );
        setShowCustomProducts(customModeSnapshot?.showCustomProducts ?? false);
        setCustomModeSnapshot(null);
        setCustomDraftProducts([]);
        setCustomProductName('');
        setEditingCustomDbId(null);
        setIsCustomMode(false);
        await fetchCustomProducts();
      } catch (err) {
        message.warning(t('Failed to save custom product'));
      } finally {
        setCustomLoading(false);
      }
    };

    const handleSaveRatingEdit = (
      data: RatingData,
      dataLabels: {
        marketLabel: string;
        periodLabel: string;
        measureLabel: string;
      },
    ) => {
      setRatingState({ data, dataLabels });
      ratingRef.current?.close();
    };

    // Keep ratingState in sync with the popover selects. Stamp the current
    // order/company so the edit is persisted under (and bound to) the order it
    // was actually made in.
    const handleRatingDataChange = useCallback((data: RatingData) => {
      setRatingState(prev => ({
        data,
        dataLabels: prev?.dataLabels ?? {
          marketLabel: '',
          periodLabel: '',
          measureLabel: '',
        },
        context: {
          orderId: selectedOrderRef.current?.id,
          companyId: selectedCompanyRef.current?.id,
        },
      }));
    }, []);

    const applyDynamicEdit = async (request: { cancelled: boolean }) => {
      const newName = editingDynamicName.trim();
      if (newName === '') {
        message.warning({
          content: t('Name cannot be empty'),
          duration: 3,
          style: { color: theme.colors.warning.dark1 },
        });
        return;
      }

      const nameConflict = checkedData.some(
        item => item.title === newName && item.key !== editingDynamicId,
      );
      if (nameConflict) {
        message.warning({
          content: t('Name must be unique'),
          duration: 3,
          style: { color: theme.colors.warning.dark1 },
        });
        return;
      }

      const editedItem = checkedData.find(d => d.key === editingDynamicId);
      const editedItemCount = editedItem?.dynamicData?.items?.length ?? 0;
      const otherItemsCount = selectedDataCount - editedItemCount;
      const availableSlots = Math.max(0, constructorQuantity - otherItemsCount);

      const newKey = `dynamic-${newName}`;
      const hierarchyName = availableHierarchies.find(
        tree => tree.value === Number(treeId),
      )?.label;

      const isRatingElement = !!(
        editedItem?.dynamicData?.ratingData && ratingState
      );

      let resultItems: any[] = [];

      let newElementsNum = 0;

      if (isRatingElement) {
        const ratingData = ratingState.data;
        try {
          const response = await SupersetClient.post({
            endpoint: '/api/v1/chart/raiting',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              count_product: +ratingData.count,
              fact: ratingData.measure,
              indicator: ratingData.quality,
              selected_market: ratingData.marketKey,
              selected_period: ratingData.periodKey,
              rls_restriction: rlsRestriction,
              selected_options: selectionItems,
              mode,
            }),
          });
          const data = response.json.result;
          const type = selectionItems?.hierarhy?.find((s: any) => s.selected)
            ?.name;
          const typeIndex =
            selectionItems?.hierarhy?.map((s: any) => s.name)?.indexOf(type) ||
            0;
          if (Array.isArray(data)) {
            newElementsNum = data.length;
            const fetched = data.map((d: any, i: number) =>
              mode === 'basic'
                ? {
                    key: buildBasicProductKey(
                      selectionItems.hierarhy_id,
                      d.containedProducts,
                    ),
                    value: buildBasicProductKey(
                      selectionItems.hierarhy_id,
                      d.containedProducts,
                    ),
                    title: d.containedProducts
                      ?.map((el: any) => el.name)
                      .join(' '),
                    fullTitle: d.containedProducts
                      ?.map((el: any) => el.name)
                      .join(' '),
                    productMode: 'basic',
                    hierarchyId: selectionItems.hierarhy_id,
                    type,
                    level:
                      d.containedProducts[d.containedProducts?.length - 1]
                        ?.level,
                    containedProducts: d.containedProducts,
                    dynamicParentKey: newKey,
                    checked: i < availableSlots,
                  }
                : {
                    key: d.prod_tag,
                    value: d.prod_tag,
                    title: d.prod_name,
                    productMode: 'advanced',
                    hierarchyId: selectionItems.hierarhy_id,
                    type,
                    level: typeIndex + 1,
                    fullTitle: d.prod_name,
                    dynamicParentKey: newKey,
                    checked: i < availableSlots,
                  },
            );
            resultItems = fetched.slice(0, availableSlots);
          }
        } catch (e) {
          console.error('Failed to fetch rating products on accept', e);
        }
      } else {
        try {
          const items = await getUnfilteredDynamicItems();
          newElementsNum = items.length;
          const limitItems = items.slice(0, availableSlots);
          resultItems = limitItems.map(item => ({
            ...item,
            dynamicParentKey: newKey,
          }));
        } catch (e) {
          if (request.cancelled) return;
          console.error('Failed to fetch dynamic selection products', e);
          message.warning({
            content: t('Failed to load products'),
            duration: 3,
            style: { color: theme.colors.warning.dark1 },
          });
          return;
        }
      }

      if (request.cancelled) return;

      setCheckedData(prev =>
        prev.map(item =>
          item.key === editingDynamicId
            ? {
                ...item,
                title: newName,
                label: newName,
                fullTitle: newName,
                key: newKey,
                dynamicData: {
                  ...item.dynamicData,
                  hierarchyName,
                  hierarchyId: Number(treeId),
                  rlsRestriction,
                  softChars: dropEmptySoftChars(chosenSoftChars),
                  hierarchy: selectionItems.hierarhy,
                  items: resultItems,
                  elementsNum: newElementsNum,
                  itemsMode: mode,
                  ...(isRatingElement
                    ? {
                        ratingData: {
                          ...item.dynamicData.ratingData,
                          data: ratingState.data,
                          dataLabels: ratingState.dataLabels,
                        },
                      }
                    : {}),
                },
              }
            : item,
        ),
      );

      if (currentProductId === editingDynamicId) {
        setCurrentProductId(newKey);
      }

      handleCancelEditDynamic();
    };

    const handleAcceptEditDynamic = async () => {
      if (
        !editingDynamicId ||
        isDynamicEditApplyDisabled ||
        pendingDynamicEditRef.current
      ) {
        return;
      }

      const request = { cancelled: false };
      pendingDynamicEditRef.current = request;
      setIsApplyingDynamicEdit(true);
      try {
        await applyDynamicEdit(request);
      } finally {
        pendingDynamicEditRef.current = null;
        setIsApplyingDynamicEdit(false);
      }
    };

    const handleCancel = () => {
      ratingRef.current?.close();
      if (isCustomMode) {
        handleCancelCustomMode();
        return;
      }
      if (isSelectionDirty) {
        setSaveAlertVisible(true);
      } else {
        handleCancelEditDynamic();
        handleConfirmCancel();
      }
    };

    // Esc closes the innermost thing that is open, not the whole constructor.
    const handleEscapeCapture = (e: React.KeyboardEvent) => {
      if (e.key !== 'Escape') {
        return;
      }
      // Esc raised inside a nested modal (dynamic selection/rating, sharing)
      // belongs to that modal
      const originWrap = (e.target as HTMLElement)?.closest?.(
        '.ant-modal-wrap',
      );
      if (originWrap && originWrap !== e.currentTarget) {
        return;
      }
      if (sortRef.current?.isOpen()) {
        e.stopPropagation();
        sortRef.current.close();
        return;
      }
      if (ratingRef.current?.isOpen()) {
        e.stopPropagation();
        ratingRef.current.close();
      }
    };

    const handleAddDynamicSelection = async (
      name: string,
      startProductTag?: string,
    ) => {
      if (name === '') {
        message.warning({
          content: t('Name cannot be empty'),
          duration: 3,
          style: {
            color: theme.colors.warning.dark1,
          },
        });
        return false;
      }
      const nameMap = new Map(checkedData.map(item => [item.title, item]));
      if (nameMap.has(name)) {
        message.warning({
          content: t('Name must be unique'),
          duration: 3,
          style: {
            color: theme.colors.warning.dark1,
          },
        });
        return false;
      }

      let items: any[];
      try {
        items = await getUnfilteredDynamicItems();
      } catch (e) {
        console.error('Failed to fetch dynamic selection products', e);
        message.warning({
          content: t('Failed to load products'),
          duration: 3,
          style: {
            color: theme.colors.warning.dark1,
          },
        });
        return false;
      }

      const limitItems = items.slice(
        0,
        Math.max(0, constructorQuantity - selectedDataCount),
      );

      const resultItems = limitItems.map(item => ({
        ...item,
        dynamicParentKey: `dynamic-${name}`,
      }));

      const hierarchyName = availableHierarchies.find(
        tree => tree.value === Number(treeId),
      )?.label;

      const newItem = {
        title: name,
        key: `dynamic-${name}`,
        fullTitle: name,
        label: name,
        type: 'dynamic',
        productMode: 'dynamic',
        hierarchyId: Number(treeId),
        dynamicData: {
          hierarchyName,
          hierarchyId: Number(treeId),
          rlsRestriction,
          startProductTag,
          softChars: dropEmptySoftChars(chosenSoftChars),
          hierarchy: selectionItems.hierarhy,
          items: resultItems,
          elementsNum: items.length,
          itemsMode: mode,
        },
      };
      setCheckedData(prev => [...prev, newItem]);
      return true;
    };

    const handleAddDynamicRating = (
      name: string,
      data: RatingData,
      dataLabels: {
        marketLabel: string;
        periodLabel: string;
        measureLabel: string;
      },
      selectionItems: any,
      mode: 'basic' | 'advanced',
      ratedProducts: any[],
    ) => {
      if (name === '') {
        message.warning({
          content: t('Name cannot be empty'),
          duration: 3,
          style: {
            color: theme.colors.warning.dark1,
          },
        });
        return false;
      }
      const nameMap = new Map(checkedData.map(item => [item.title, item]));
      if (nameMap.has(name)) {
        message.warning({
          content: t('Name must be unique'),
          duration: 3,
          style: {
            color: theme.colors.warning.dark1,
          },
        });
        return false;
      }

      const limitItems = ratedProducts
        .slice(0, Math.max(0, constructorQuantity - selectedDataCount))
        .map(item => ({
          ...item,
          value: item.key,
          label: item.title,
          dynamicParentKey: `dynamic-${name}`,
        }));

      const hierarchyName = availableHierarchies.find(
        tree => tree.value === Number(treeId),
      )?.label;

      const newItem = {
        title: name,
        key: `dynamic-${name}`,
        fullTitle: name,
        label: name,
        type: 'dynamic',
        productMode: 'dynamic',
        hierarchyId: Number(treeId),
        dynamicData: {
          hierarchyName,
          hierarchyId: Number(treeId),
          rlsRestriction,
          softChars: dropEmptySoftChars(chosenSoftChars),
          hierarchy: selectionItems.hierarhy,
          items: limitItems,
          elementsNum: ratedProducts.length,
          itemsMode: mode,
          ratingData: {
            data,
            dataLabels,
            selectionItems,
            mode,
          },
        },
      };
      setCheckedData(prev => [...prev, newItem]);
      return true;
    };

    return (
      <StyledModalWrapper
        visible={isOpen}
        maskClosable={false}
        title={modalTitle}
        expanded={expanded}
        destroyOnClose
        wrapProps={{ onKeyDownCapture: handleEscapeCapture }}
        onCancel={handleCancel}
        onOk={() => {
          ratingRef.current?.close();
          setIsDefaultSelection(false);
          onSave(checkedData as any);
        }}
        centered
        footer={
          <div
            css={css`
              display: flex;
              justify-content: space-between;
              align-items: center;
            `}
          >
            <div
              css={css`
                display: flex;
                justify-content: flex-start;
                align-items: flex-end;
              `}
            >
              <RatingPopover
                ref={ratingRef}
                onSubmitHandler={ratingProductsHandler}
                chosenItems={formChosenItems()}
                selectionItems={selectionItems}
                mode={mode}
                chosenProductsCount={selectedDataCount}
                addedProductKeys={addedProductKeys}
                maxQuantity={maxQuantity}
                handleAddDynamicRating={handleAddDynamicRating}
                initialData={ratingState?.data}
                onDataChange={handleRatingDataChange}
                onOpenChange={handleRatingOpenChange}
                onLoadingChange={setIsRatingLoading}
                isEditMode={isEditingDynamicRating}
                onSaveRatingEdit={handleSaveRatingEdit}
                disabled={
                  chosenItems.length === 0 ||
                  (!!editingDynamicId &&
                    !checkedData.find(d => d.key === editingDynamicId)
                      ?.dynamicData?.ratingData)
                }
                hideAddDynamic={isCustomMode}
                unlimited={isCustomMode}
              />
              {!isCustomMode && (
                <DynamicSelectionLink
                  type="selection"
                  onSave={handleAddDynamicSelection}
                  disabled={
                    isRatingOpen ||
                    showCustomProducts ||
                    !!editingDynamicId ||
                    isTreeLoading ||
                    selectedDataCount >= (constructorQuantity ?? 0) ||
                    chosenItems.length === 0
                  }
                >
                  {t('Create dynamic selection')}
                </DynamicSelectionLink>
              )}
            </div>
            <div
              css={css`
                display: flex;
                justify-content: flex-end;
                align-items: flex-end;
              `}
            >
              <Footer
                applyTitle={isCustomMode ? t('Save') : 'Apply'}
                dimBackground
                onDismiss={() => setSaveAlertVisible(false)}
                onCancel={isCustomMode ? handleCancelCustomMode : handleCancel}
                handleSave={
                  isCustomMode
                    ? handleSaveCustomProduct
                    : () => {
                        ratingRef.current?.close();
                        setIsDefaultSelection(false);
                        onPreview(chosenItems as any[], chosenFilters, treeId);
                        onSave(checkedData as any);
                      }
                }
                canSave={
                  isCustomMode
                    ? customDraftProducts.length > 0 &&
                      customProductName.trim() !== ''
                    : !editingDynamicId &&
                      (isSelectionDirty || hasSavedCustomEdit) &&
                      Boolean(checkedData.length)
                }
                saveAlertVisible={isCustomMode ? false : saveAlertVisible}
                onConfirmCancel={handleConfirmCancel}
              />
              {!saveAlertVisible && (
                <StyledExpandButtonWrapper>
                  <ToggleIcon
                    iconSize="l"
                    iconColor={theme.colors.grayscale.dark2}
                    onClick={() => setExpanded(p => !p)}
                  />
                </StyledExpandButtonWrapper>
              )}
            </div>
          </div>
        }
      >
        <ErrorBoundary>
          {/* <StyledSepFunctionWrapper>
          <div style={{ width: 200 }}>
            <Select
              value={lastNOptions.type}
              onChange={v =>
                setLastNOptions(prev => ({
                  ...prev,
                  type: v,
                }))
              }
              options={[
                { value: 'custom', label: t('Custom level name') },
                { value: 'full', label: t('Full name') },
                { value: 'short', label: t('Short name') },
              ]}
              placeholder={t('Select a field')}
              allowClear
            />
          </div>
          {lastNOptions.type === 'custom' && (
            <InputNumber
              style={{ width: 150 }}
              min={1}
              max={10}
              value={lastNOptions.customLevel}
              onChange={v => {
                setLastNOptions(prev => ({
                  ...prev,
                  customLevel: v ? +v : undefined,
                }));
              }}
              placeholder={t('Select level')}
            />
          )}
        </StyledSepFunctionWrapper> */}
          <StyledModalBody>
            <Constructor
              mode={mode}
              setMode={handleModeChange}
              formatTitle={formatTitle}
              quantity={constructorQuantity as number}
              modalType={modalType}
              treeData={displayedTreeData}
              treeId={treeId}
              setTreeId={setTreeId}
              currentProductId={currentProductId}
              setCurrentProductId={setCurrentProductId}
              checkedData={effectiveCheckedData}
              setCheckedData={effectiveSetCheckedData}
              itemsList={itemsList}
              setItemsList={setItemsList}
              chosenItems={chosenItems}
              setChosenItems={setChosenItems}
              chosenFilters={chosenFilters}
              setChosenFilters={setChosenFilters}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              availableHierarchies={availableHierarchies}
              chosenHierarchy={chosenHierarchy}
              initialCheckedData={initialCheckedData}
              isDefaultSelection={isDefaultSelection}
              onlyAdvancedMode={onlyAdvancedMode}
              isTreeLoading={isTreeLoading}
              setIsTreeLoading={setIsTreeLoading}
              isFilterLoading={isFilterLoading}
              setIsFilterLoading={setIsFilterLoading}
              getItemFilters={getItemAvailableFilters}
              // плавающие характеристики
              availableSoftChars={availableSoftChars}
              setAvailableSoftChars={setAvailableSoftChars}
              chosenSoftChars={chosenSoftChars}
              setChosenSoftChars={setChosenSoftChars}
              handleAddDynamicSelection={handleAddDynamicSelection}
              selectedDataCount={selectedDataCount}
              onSortApply={handleSortApply}
              sortRef={sortRef}
              isSorting={isSorting}
              editingDynamicId={editingDynamicId}
              editingDynamicName={editingDynamicName}
              isDynamicEditApplyDisabled={isDynamicEditApplyDisabled}
              onStartEditDynamic={handleStartEditDynamic}
              onCancelEditDynamic={handleCancelEditDynamic}
              onAcceptEditDynamic={handleAcceptEditDynamic}
              onEditingNameChange={setEditingDynamicName}
              // Custom product props
              canEditCustom={canEditCustom}
              canCreateCustom={canCreateCustom}
              isExternalUser={isExternalUser}
              isCustomMode={isCustomMode}
              customProductName={customProductName}
              onCustomProductNameChange={setCustomProductName}
              onEnterCustomMode={handleEnterCustomMode}
              editingCustomId={editingCustomKey}
              showCustomProducts={showCustomProducts}
              onToggleShowCustomProducts={setShowCustomProducts}
              myCustomProducts={myCustomProducts}
              commonCustomProducts={sharedCustomProducts}
              customProductsLoading={customLoading}
              onEnsureCustomProductLoaded={loadCustomProductDetail}
              onEditCustomProduct={handleEditCustomProduct}
              onCopyCustomProduct={product =>
                handleCopyCustomProduct(product, COPY_TYPE.mine)
              }
              onDeleteCustomProduct={handleDeleteCustomProduct}
              onShareCustomProduct={handleShareCustomProduct}
              onShareCustomProducts={handleShareCustomProducts}
              onUnshareCustomProduct={handleUnshareCustomProduct}
              onSharedSaveCustomProduct={product =>
                handleCopyCustomProduct(product, COPY_TYPE.shared)
              }
            />
          </StyledModalBody>
        </ErrorBoundary>
      </StyledModalWrapper>
    );
  },
);
