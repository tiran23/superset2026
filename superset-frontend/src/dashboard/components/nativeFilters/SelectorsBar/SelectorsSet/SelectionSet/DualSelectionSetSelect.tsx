import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { styled, t } from '@superset-ui/core';

import { Divider as AntdDivider, Space } from 'antd';

import { useDispatch, useSelector } from 'react-redux';
import SelectionSetIcon, {
  SelectionSetIconVariant,
  selectionSetIconVariantMap,
} from './SelectionSetIcon';
import Icons from '../../../../../../components/Icons';
import { theme } from '../../../../../../preamble';
import SearchBar from '../SelectorsSetBody/ui/SearchBar';
import { RootState } from '../../../../../types';
import {
  fetchAndSetSelection,
  fetchSelectionSets,
  SelectionSetsState,
  setSelectedSelection,
} from '../../../../../reducers/selectionSetsSlice';
import { saveSelectionToStorage } from '../../../../../reducers/utils/utils';
import SelectionSetItem from './SelectionSetItem';
import { getSelectionSetValue } from '../api/selectorsSetApi';
import {
  selectorName,
  selectorNamePlural,
  selectorSingleToPluralMap,
  setSelectionMode,
} from '../../../constants';
import SelectionNotFound from './SelectionNotFound';
import SpinLoader from '../../../components/SpinLoader';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit}px;
  > :last-child {
    align-self: flex-end;
  }
  > :first-child {
    margin-right: ${({ theme }) => theme.gridUnit * 0.5}px;
    margin-bottom: ${({ theme }) => theme.gridUnit}px;
  }
`;

const Divider = styled(AntdDivider)`
  border-color: ${({ theme }) => theme.colors.grayscale.light2};
  margin: 0;
  &.ant-divider-plain {
    border-color: ${({ theme }) => theme.colors.grayscale.light2};
    margin: 0;
  }
  & span {
    font-size: ${({ theme }) => theme.typography.sizes.s}px;
    color: ${({ theme }) => theme.colors.grayscale.base};
  }
`;

const DualPopoverWindow = styled.div<{ isOpen: boolean }>`
  opacity: ${({ isOpen }) => (isOpen ? 1 : 0)};
  transform: ${({ isOpen }) =>
    isOpen ? 'translateY(0)' : 'translateY(-10px)'};
  position: absolute;
  top: ${({ theme }) => theme.gridUnit * 7.5}px;
  right: ${({ theme }) => -theme.gridUnit * 65}px;
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  transition: all 0.08s ease-in-out;
  pointer-events: ${({ isOpen }) => (isOpen ? 'auto' : 'none')};

  width: ${({ theme }) => theme.gridUnit * 150}px;
  height: ${({ theme }) => theme.gridUnit * 115.5}px;
  padding: ${({ theme }) => theme.gridUnit * 3}px;
  background: ${({ theme }) => theme.colors.grayscale.light5};
  border-radius: ${({ theme }) => theme.gridUnit * 0.5}px;
  box-shadow:
    0 3px 6px -4px rgba(0, 0, 0, 0.12),
    0 6px 16px 0 rgba(0, 0, 0, 0.08),
    0 9px 28px 8px rgba(0, 0, 0, 0.05);
  z-index: 10;
`;

const SelectionsContainer = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  width: 100%;
  height: ${({ theme }) => theme.gridUnit * 42}px;
  overflow-y: auto;
`;

const TooltipWrapper = styled.div<{ isOpen: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  color: ${({ isOpen, theme }) =>
    isOpen ? theme.colors.grayscale.light1 : theme.colors.grayscale.dark1};
  transition: all 0.25s;
`;

const HoverTooltip = styled.div<{ visible: boolean }>`
  position: absolute;
  top: calc(100% + ${({ theme }) => theme.gridUnit * 2}px);
  left: 50%;
  transform: translateX(-50%)
    translateY(${({ visible }) => (visible ? '0' : '-4px')});
  opacity: ${({ visible }) => (visible ? 1 : 0)};
  pointer-events: none;

  min-width: ${({ theme }) => theme.gridUnit * 20}px;
  width: max-content;
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  border-radius: ${({ theme }) => theme.gridUnit}px;

  background-color: ${({ theme }) => theme.colors.grayscale.light5};
  color: ${({ theme }) => theme.colors.grayscale.base};
  white-space: pre-line;

  box-shadow:
    0 3px 6px -4px rgba(0, 0, 0, 0.12),
    0 6px 16px rgba(0, 0, 0, 0.08);

  transition:
    opacity 0.12s ease,
    transform 0.12s ease;
  z-index: 1000;
`;

type Props = {
  selectionType: keyof SelectionSetsState;
  selectionTypeAll: keyof SelectionSetsState;
  label: string;
};

export const DualSelectionSetSelect = ({
  selectionType,
  selectionTypeAll,
  label,
}: Props) => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [showTooltip, setShowTooltip] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchTermAll, setSearchTermAll] = useState('');

  const dispatch = useDispatch();

  const {
    companies: { selectedValue: selectedCompany },
    orders: { selectedValue: selectedOrder },
  } = useSelector((state: RootState) => state.orders);

  const userId = useSelector((state: RootState) => state.user?.userId);

  const {
    selectedValue,
    options: { sharedSets, mySets },
    error,
    loading,
  } = useSelector((state: RootState) => state.selectionSets[selectionType]);

  const {
    selectedValue: selectedValueAll,
    options: { sharedSets: sharedSetsAll, mySets: mySetsAll },
    error: errorAll,
    loading: loadingAll,
  } = useSelector((state: RootState) => state.selectionSets[selectionTypeAll]);

  const filteredMySets = useMemo(
    () =>
      mySets
        .filter(set =>
          set.name.toLowerCase().includes(searchTerm.toLowerCase()),
        )
        .sort((a, b) => {
          if (a.id === selectedValue?.id) return -1;
          if (b.id === selectedValue?.id) return 1;
          return 0;
        }),
    [mySets, searchTerm, selectedValue?.id],
  );

  const filteredSharedSets = useMemo(
    () =>
      sharedSets
        .filter(set =>
          set.name.toLowerCase().includes(searchTerm.toLowerCase()),
        )
        .sort((a, b) => {
          if (a.id === selectedValue?.id) return -1;
          if (b.id === selectedValue?.id) return 1;
          return 0;
        }),
    [sharedSets, searchTerm, selectedValue?.id],
  );

  const mySetNames = useMemo(() => mySets.map(set => set.name), [mySets]);

  const filteredMySetsAll = useMemo(
    () =>
      mySetsAll
        .filter(set =>
          set.name.toLowerCase().includes(searchTermAll.toLowerCase()),
        )
        .sort((a, b) => {
          if (a.id === selectedValueAll?.id) return -1;
          if (b.id === selectedValueAll?.id) return 1;
          return 0;
        }),
    [mySetsAll, searchTermAll, selectedValueAll?.id],
  );

  const filteredSharedSetsAll = useMemo(
    () =>
      sharedSetsAll
        .filter(set =>
          set.name.toLowerCase().includes(searchTermAll.toLowerCase()),
        )
        .sort((a, b) => {
          if (a.id === selectedValueAll?.id) return -1;
          if (b.id === selectedValueAll?.id) return 1;
          return 0;
        }),
    [sharedSetsAll, searchTermAll, selectedValueAll?.id],
  );

  const mySetNamesAll = useMemo(
    () => mySetsAll.map(set => set.name),
    [mySetsAll],
  );

  // Preview lazy-loads the selection value on click; each column only covers
  // its own selector type (plus comparisonPeriod for periods).
  const buildPreviewSelectors = (type: keyof SelectionSetsState) => [
    type,
    ...(type === setSelectionMode.period ? ['comparisonPeriod'] : []),
  ];
  const previewSelectors = useMemo(
    () => buildPreviewSelectors(selectionType),
    [selectionType],
  );
  const previewSelectorsAll = useMemo(
    () => buildPreviewSelectors(selectionTypeAll),
    [selectionTypeAll],
  );

  const loadPreviewValue = useCallback(async (setId: number) => {
    const { selectorsValue } = await getSelectionSetValue(setId);
    return selectorsValue;
  }, []);

  const iconType: SelectionSetIconVariant = useMemo(() => {
    if (!selectedValue && !selectedValueAll)
      return selectionSetIconVariantMap.grayBorder;
    if (!selectedValue) return selectionSetIconVariantMap.primaryBorder;
    if (!selectedValueAll)
      return selectionSetIconVariantMap.grayBorderPrimaryDot;
    return selectionSetIconVariantMap.primaryFull;
  }, [selectedValue, selectedValueAll]);

  const tooltipTitle = useMemo(() => {
    if (!selectedValue && !selectedValueAll) {
      return '';
    }
    if (!selectedValueAll) {
      return `${t(
        selectorNamePlural[selectorSingleToPluralMap[selectionType]],
      )}: ${selectedValue?.name}
      `;
    }
    if (!selectedValue) {
      return `${t(selectorName[selectionTypeAll])}: ${selectedValueAll?.name}
      `;
    }
    return `${t(
      selectorNamePlural[selectorSingleToPluralMap[selectionType]],
    )}: ${selectedValue?.name}
      ${t(selectorName[selectionTypeAll])}: ${selectedValueAll?.name}
      `;
  }, [selectedValue, selectedValueAll]);

  const handleSelect = useCallback(
    async (selectedId: number) => {
      if (selectedValue?.id === selectedId) {
        dispatch(
          setSelectedSelection({
            selectionType,
            selection: null,
          }),
        );
        if (userId && selectedCompany?.id && selectedOrder?.id) {
          saveSelectionToStorage(
            userId,
            selectedCompany.id,
            selectedOrder.id,
            selectionType,
            null,
          );
        }
      } else {
        dispatch(
          fetchAndSetSelection({
            selectionType,
            selectionId: selectedId,
          }),
        );
        if (userId && selectedCompany?.id && selectedOrder?.id) {
          saveSelectionToStorage(
            userId,
            selectedCompany.id,
            selectedOrder.id,
            selectionType,
            selectedId,
          );
        }
      }
    },
    [
      dispatch,
      selectionType,
      selectedValue,
      userId,
      selectedCompany?.id,
      selectedOrder?.id,
    ],
  );

  const handleSelectAll = useCallback(
    async (selectedId: number) => {
      if (selectedValueAll?.id === selectedId) {
        dispatch(
          setSelectedSelection({
            selectionType: selectionTypeAll,
            selection: null,
          }),
        );
        if (userId && selectedCompany?.id && selectedOrder?.id) {
          saveSelectionToStorage(
            userId,
            selectedCompany.id,
            selectedOrder.id,
            selectionTypeAll,
            null,
          );
        }
      } else {
        dispatch(
          fetchAndSetSelection({
            selectionType: selectionTypeAll,
            selectionId: selectedId,
          }),
        );
        if (userId && selectedCompany?.id && selectedOrder?.id) {
          saveSelectionToStorage(
            userId,
            selectedCompany.id,
            selectedOrder.id,
            selectionTypeAll,
            selectedId,
          );
        }
      }
    },
    [
      dispatch,
      selectionTypeAll,
      selectedValueAll,
      userId,
      selectedCompany?.id,
      selectedOrder?.id,
    ],
  );

  useEffect(() => {
    if (isOpen && selectedCompany?.id && selectedOrder?.id) {
      dispatch(
        fetchSelectionSets({
          companyId: selectedCompany.id,
          orderId: selectedOrder.id,
          selectionType,
        }),
      );
      dispatch(
        fetchSelectionSets({
          companyId: selectedCompany.id,
          orderId: selectedOrder.id,
          selectionType: selectionTypeAll,
        }),
      );
    }
  }, [
    isOpen,
    dispatch,
    selectedCompany?.id,
    selectedOrder?.id,
    selectionType,
    selectionTypeAll,
  ]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      // Preview popovers (incl. dynamic product preview) are portaled outside
      // the wrapper — clicking them must not close the dropdown.
      if (target.closest('.ant-popover')) {
        return;
      }
      if (wrapperRef.current && !wrapperRef.current.contains(target)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <Wrapper ref={wrapperRef}>
      {loading || loadingAll ? (
        <SpinLoader size="s" />
      ) : (
        <SelectionSetIcon size="s" variant={iconType} />
      )}
      <TooltipWrapper
        isOpen={isOpen}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        onClick={() => setIsOpen(prev => !prev)}
      >
        {label}
        <HoverTooltip visible={!!tooltipTitle && showTooltip}>
          {tooltipTitle}
        </HoverTooltip>
      </TooltipWrapper>
      <div style={{ position: 'relative' }}>
        <Icons.DownOutlined
          iconSize="s"
          iconColor={theme.colors.grayscale.light1}
          onClick={() => setIsOpen(prev => !prev)}
        />
        <DualPopoverWindow isOpen={isOpen}>
          <Space direction="vertical" style={{ width: '100%', height: '100%' }}>
            <SearchBar query={searchTerm} setQuery={setSearchTerm} />
            <Divider plain style={{ textTransform: 'uppercase' }}>
              {`${t('My')} ${t(
                selectorNamePlural[selectorSingleToPluralMap[selectionType]],
              )}`}
            </Divider>
            <SelectionsContainer>
              {!loading && !error && filteredMySets.length === 0 && (
                <SelectionNotFound />
              )}
              {!loading && error && (
                <span style={{ color: theme.colors.error.base }}>{error}</span>
              )}
              {loading ? (
                <SpinLoader />
              ) : (
                filteredMySets.map(set => (
                  <SelectionSetItem
                    key={set.id}
                    id={set.id}
                    title={set.name}
                    isMine={set.is_mine}
                    searchTerm={searchTerm}
                    onPreviewLoad={() => loadPreviewValue(set.id)}
                    activeSelectors={previewSelectors}
                    handleSelect={handleSelect}
                    selectedId={selectedValue?.id}
                  />
                ))
              )}
            </SelectionsContainer>

            <Divider plain style={{ textTransform: 'uppercase' }}>
              {`${t('Common')} ${t(
                selectorNamePlural[selectorSingleToPluralMap[selectionType]],
              )}`}
            </Divider>
            <SelectionsContainer>
              {!loading && !error && filteredSharedSets.length === 0 && (
                <SelectionNotFound />
              )}
              {!loading && error && (
                <span style={{ color: theme.colors.error.base }}>{error}</span>
              )}
              {loading ? (
                <SpinLoader />
              ) : (
                filteredSharedSets.map(set => (
                  <SelectionSetItem
                    key={set.id}
                    id={set.id}
                    author={set.owner_username}
                    showAuthor={mySetNames.includes(set.name)}
                    title={set.name}
                    isMine={set.is_mine}
                    searchTerm={searchTerm}
                    onPreviewLoad={() => loadPreviewValue(set.id)}
                    activeSelectors={previewSelectors}
                    handleSelect={handleSelect}
                    selectedId={selectedValue?.id}
                  />
                ))
              )}
            </SelectionsContainer>
          </Space>
          <Divider type="vertical" style={{ height: '100%' }} />
          <Space direction="vertical" style={{ width: '100%', height: '100%' }}>
            <SearchBar query={searchTermAll} setQuery={setSearchTermAll} />
            <Divider plain style={{ textTransform: 'uppercase' }}>
              {`${t('My')} ${t(
                selectorNamePlural[selectorSingleToPluralMap[selectionTypeAll]],
              )}`}
            </Divider>
            <SelectionsContainer>
              {!loadingAll && !errorAll && filteredMySetsAll.length === 0 && (
                <SelectionNotFound />
              )}
              {!loadingAll && errorAll && (
                <span style={{ color: theme.colors.error.base }}>
                  {errorAll}
                </span>
              )}
              {loadingAll ? (
                <SpinLoader />
              ) : (
                filteredMySetsAll.map(set => (
                  <SelectionSetItem
                    key={set.id}
                    id={set.id}
                    title={set.name}
                    isMine={set.is_mine}
                    searchTerm={searchTermAll}
                    onPreviewLoad={() => loadPreviewValue(set.id)}
                    activeSelectors={previewSelectorsAll}
                    handleSelect={handleSelectAll}
                    selectedId={selectedValueAll?.id}
                  />
                ))
              )}
            </SelectionsContainer>
            <Divider plain style={{ textTransform: 'uppercase' }}>
              {`${t('Common')} ${t(
                selectorNamePlural[selectorSingleToPluralMap[selectionTypeAll]],
              )}`}
            </Divider>
            <SelectionsContainer>
              {!loadingAll &&
                !errorAll &&
                filteredSharedSetsAll.length === 0 && <SelectionNotFound />}
              {!loadingAll && errorAll && (
                <span style={{ color: theme.colors.error.base }}>
                  {errorAll}
                </span>
              )}
              {loadingAll ? (
                <SpinLoader />
              ) : (
                filteredSharedSetsAll.map(set => (
                  <SelectionSetItem
                    key={set.id}
                    id={set.id}
                    author={set.owner_username}
                    showAuthor={mySetNamesAll.includes(set.name)}
                    title={set.name}
                    isMine={set.is_mine}
                    searchTerm={searchTermAll}
                    onPreviewLoad={() => loadPreviewValue(set.id)}
                    activeSelectors={previewSelectorsAll}
                    handleSelect={handleSelectAll}
                    selectedId={selectedValueAll?.id}
                  />
                ))
              )}
            </SelectionsContainer>
          </Space>
        </DualPopoverWindow>
      </div>
    </Wrapper>
  );
};
