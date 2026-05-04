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
import ErrorBoundary from 'src/components/ErrorBoundary';
import Icons from 'src/components/Icons';
import { StyledModal } from 'src/components/Modal';
import Footer from 'src/dashboard/components/nativeFilters/components/Footer/Footer';
import {
  selectorModalType,
  selectorName,
} from 'src/dashboard/components/nativeFilters/constants';
import { useSelector } from 'react-redux';
import {
  ProductDictOption,
  ProductOption,
  ProductType,
} from 'src/dashboard/features/selectors/types';
import { isEqual } from 'lodash';
import {
  flattenDictOptions,
  formatFulldesc,
  transformHierarchy,
} from 'src/dashboard/components/nativeFilters/FilterBar/utils';
import { useDebounceValue } from 'src/hooks/useDebounceValue';
import { message } from 'antd';
import {
  RatingPopover,
  RatingPopoverHandle,
} from '../../../../RatingPopover/RatingPopover';
import { Constructor } from './Constructor';
import DynamicSelectionLink from './DynamicSelectionModal/DynamicSelectionLink';
import { StartProduct } from '../../../../../FilterBar/types';
import { SLOW_DEBOUNCE } from '../../../../../../../../constants';
import { transformTree } from '../utils';
import { RatingData } from '../../../../RatingPopover/types';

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
    padding: 0;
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

export const StyledModalBody = styled.div<{ expanded: boolean }>`
  display: flex;
  height: ${({ expanded }) => (expanded ? '100%' : '550px')};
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

    const {
      orders: { selectedValue: selectedOrder },
    } = useSelector((state: RootState) => state.orders);

    const rlsRestriction = selectedOrder
      ? { column: 'order_id', value: selectedOrder.value }
      : {};

    const initialCheckedData = useMemo(
      () =>
        options.map(item => ({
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
    const [filteredTreeData, setFilteredTreeData] = useState([]);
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

    const [expanded, setExpanded] = useState(false);
    const [saveAlertVisible, setSaveAlertVisible] = useState<boolean>(false);
    const [mode, setMode] = useState<'basic' | 'advanced'>('advanced');
    const [isDefaultSelection, setIsDefaultSelection] = useState<boolean>(true);
    const [isTreeLoading, setIsTreeLoading] = useState<boolean>(false);
    const [isFilterLoading, setIsFilterLoading] = useState<boolean>(false);

    const loadingCountRef = useRef(0);
    const isInitialMount = useRef(true);

    const ToggleIcon = expanded
      ? Icons.FullscreenExitOutlined
      : Icons.FullscreenOutlined;

    const theme = useTheme();

    const ratingRef = useRef<RatingPopoverHandle>(null);
    const wasOpenRef = useRef(isOpen);
    const lastInitialCheckedDataRef = useRef(initialCheckedData);

    const modalTitle =
      modalType === selectorModalType.product
        ? t(selectorName.product)
        : t(selectorName.productAll);

    useEffect(() => {
      const wasOpen = wasOpenRef.current;
      const previousInitial = lastInitialCheckedDataRef.current;
      const initialChanged = !isEqual(previousInitial, initialCheckedData);
      const checkedMatchesPrevious = isEqual(checkedData, previousInitial);

      wasOpenRef.current = isOpen;
      lastInitialCheckedDataRef.current = initialCheckedData;

      if (!isOpen) {
        return;
      }

      const shouldReset =
        !wasOpen || (initialChanged && checkedMatchesPrevious);

      if (!shouldReset) {
        return;
      }

      setCheckedData(initialCheckedData);
      setCurrentProductId(initialCheckedData[0]?.key || '0');
      setIsDefaultSelection(true);
      const initialProductMode = initialCheckedData[0]?.productMode;
      const preferredMode =
        initialProductMode === 'dynamic'
          ? initialCheckedData[0]?.dynamicData?.itemsMode
          : initialProductMode;
      setMode((preferredMode as 'basic' | 'advanced') || 'advanced');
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
    }: {
      getFilters: boolean;
      getProducts: boolean;
      controller?: AbortController;
      hierarchy?: Record<string, any>;
    }): Promise<any> =>
      SupersetClient.post({
        endpoint: '/api/v1/chart/product_set',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prod_hier_level: Number(treeId),
          rls_restriction: rlsRestriction,
          s: searchQuery,
          hierarchy: hierarchy || selectionItems.hierarhy,
          soft_chars: dropEmptySoftChars(chosenSoftChars),
          include: {
            filters: getFilters,
            products: getProducts,
          },
        }),
        signal: controller?.signal,
      });

    const getItemAvailableFilters = async (item: string) => {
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
      });
      const { filters } = response.json;
      setInitialFilters(prev => ({ ...prev, ...filters }));
      return filters[item];
    };

    useEffect(() => {
      const controller = new AbortController();

      const fetchData = async () => {
        try {
          loadingCountRef.current += 1;
          if (!treeId) return;

          if (isInitialMount.current) {
            isInitialMount.current = false;
            // Пропустить первый запрос из-за debounced chosen items
            return;
          }

          setIsTreeLoading(true);
          setIsFilterLoading(true);

          const response = await getTreeAndFilters({
            getFilters: false,
            getProducts: true,
            controller,
          });
          const {
            products: productDictOptions,
            levels: productLevelMap,
            chars: softCharsData,
            start_tag: prodStartTag,
          } = response.json;

          const transformedOptions = transformHierarchy(
            productDictOptions,
            productLevelMap,
            Number(treeId),
          );

          setDictOptions(transformedOptions);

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

      return () => {
        controller.abort();
      };
    }, [
      treeId,
      searchQuery,
      chosenFilters,
      debouncedChosenItems,
      chosenSoftChars,
    ]);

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

    useEffect(() => {
      setLastNOptions(isChartsLevelOnly ? chartLevel : constructorLevel);
    }, [isChartsLevelOnly, chartLevel, constructorLevel]);

    // last N part

    const resetForm = () => {
      setCurrentProductId(initialCurrentProductId);
      setSaveAlertVisible(false);
      setCheckedData(initialCheckedData);
    };

    const handleConfirmCancel = () => {
      resetForm();
      onCancel();
    };

    const handleCancel = () => {
      ratingRef.current?.close();
      if (!isEqual(checkedData, initialCheckedData)) {
        setSaveAlertVisible(true);
      } else {
        handleConfirmCancel();
      }
    };

    const ratingProductsHandler = (ratedProducts: any[] = []) => {
      setCheckedData(prev => {
        if (mode === 'basic') {
          const selectedKeys = prev.map(p => p.title);

          const preparedProducts = ratedProducts.filter(
            p => !selectedKeys.includes(p.title),
          );

          return [...prev, ...preparedProducts];
        }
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
      filteredTreeData.forEach(o => addKeys(o));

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
      isInitialMount.current = true;
    }, []);

    const handleAddDynamicSelection = (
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

      let items = [];
      if (mode === 'basic') {
        items = transformTree(filteredTreeData, mode);
      } else {
        items = flattenDictOptions(filteredTreeData);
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
        destroyOnClose={false}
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
                handleAddDynamicRating={handleAddDynamicRating}
              />
              <DynamicSelectionLink
                type="selection"
                onSave={handleAddDynamicSelection}
                disabled={
                  isTreeLoading ||
                  selectedDataCount >= (constructorQuantity ?? 0) ||
                  chosenItems.length === 0
                }
              >
                {t('Create dynamic selection')}
              </DynamicSelectionLink>
            </div>
            <div
              css={css`
                display: flex;
                justify-content: flex-end;
                align-items: flex-end;
              `}
            >
              <Footer
                applyTitle="Apply"
                onDismiss={() => setSaveAlertVisible(false)}
                onCancel={handleCancel}
                handleSave={() => {
                  ratingRef.current?.close();
                  setIsDefaultSelection(false);
                  onPreview(chosenItems as any[], chosenFilters, treeId);
                  onSave(checkedData as any);
                }}
                canSave={
                  !isEqual(checkedData, initialCheckedData) &&
                  Boolean(checkedData.length)
                }
                saveAlertVisible={saveAlertVisible}
                onConfirmCancel={handleConfirmCancel}
              />
              <StyledExpandButtonWrapper>
                <ToggleIcon
                  iconSize="l"
                  iconColor={theme.colors.grayscale.dark2}
                  onClick={() => setExpanded(p => !p)}
                />
              </StyledExpandButtonWrapper>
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
          <StyledModalBody expanded={expanded}>
            <Constructor
              mode={mode}
              setMode={handleModeChange}
              formatTitle={formatTitle}
              quantity={constructorQuantity as number}
              modalType={modalType}
              treeData={dictOptions}
              filteredTreeData={filteredTreeData}
              setFilteredTreeData={setFilteredTreeData}
              treeId={treeId}
              setTreeId={setTreeId}
              currentProductId={currentProductId}
              setCurrentProductId={setCurrentProductId}
              checkedData={checkedData}
              setCheckedData={setCheckedData}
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
              lastNOptions={lastNOptions}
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
            />
          </StyledModalBody>
        </ErrorBoundary>
      </StyledModalWrapper>
    );
  },
);
