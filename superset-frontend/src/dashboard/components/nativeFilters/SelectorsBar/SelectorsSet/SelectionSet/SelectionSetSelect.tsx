import React, {
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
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

const PopoverWindow = styled.div<{ isOpen: boolean }>`
  opacity: ${({ isOpen }) => (isOpen ? 1 : 0)};
  transform: ${({ isOpen }) =>
    isOpen ? 'translateY(0)' : 'translateY(-10px)'};
  position: absolute;
  top: ${({ theme }) => theme.gridUnit * 7.5}px;
  right: ${({ theme }) => -theme.gridUnit * 30}px;
  width: ${({ theme }) => theme.gridUnit * 75}px;
  height: ${({ theme }) => theme.gridUnit * 115.5}px;
  pointer-events: ${({ isOpen }) => (isOpen ? 'auto' : 'none')};
  padding: ${({ theme }) => theme.gridUnit * 3}px;
  background: ${({ theme }) => theme.colors.grayscale.light5};
  border-radius: ${({ theme }) => theme.gridUnit * 0.5}px;
  transition: all 0.08s ease-in-out;
  box-shadow:
    0 3px 6px -4px rgba(0, 0, 0, 0.12),
    0 6px 16px 0 rgba(0, 0, 0, 0.08),
    0 9px 28px 8px rgba(0, 0, 0, 0.05);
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
  label: string;
};

export const SelectionSetsSelect = ({ selectionType, label }: Props) => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [showTooltip, setShowTooltip] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');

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

  const filteredMySets = mySets
    .filter(set => set.name.toLowerCase().includes(searchTerm.toLowerCase()))
    .sort((a, b) => {
      if (a.id === selectedValue?.id) return -1;
      if (b.id === selectedValue?.id) return 1;
      return 0;
    });

  const filteredSharedSets = sharedSets
    .filter(set => set.name.toLowerCase().includes(searchTerm.toLowerCase()))
    .sort((a, b) => {
      if (a.id === selectedValue?.id) return -1;
      if (b.id === selectedValue?.id) return 1;
      return 0;
    });

  const mySetNames = mySets.map(set => set.name);

  // Preview lazy-loads the selection value on click; it only covers the
  // selector for this selection type (plus comparisonPeriod for periods).
  const previewSelectors = useMemo(
    () => [
      selectionType,
      ...(selectionType === setSelectionMode.period
        ? ['comparisonPeriod']
        : []),
    ],
    [selectionType],
  );

  const loadPreviewValue = useCallback(async (setId: number) => {
    const { selectorsValue } = await getSelectionSetValue(setId);
    return selectorsValue;
  }, []);

  const iconType: SelectionSetIconVariant = useMemo(
    () =>
      selectedValue
        ? selectionSetIconVariantMap.primaryFull
        : selectionSetIconVariantMap.grayBorder,
    [selectedValue],
  );

  const tooltipTitle = `${selectedValue ? selectedValue?.name : ''}`;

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

  useEffect(() => {
    if (isOpen && selectedCompany?.id && selectedOrder?.id) {
      dispatch(
        fetchSelectionSets({
          companyId: selectedCompany.id,
          orderId: selectedOrder.id,
          selectionType,
        }),
      );
    }
  }, [isOpen, dispatch, selectedCompany?.id, selectedOrder?.id, selectionType]);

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
      {loading ? (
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
        <PopoverWindow isOpen={isOpen}>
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
              {!loading && filteredSharedSets.length === 0 && (
                <SelectionNotFound />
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
        </PopoverWindow>
      </div>
    </Wrapper>
  );
};
