import React, { useEffect, useRef, useState } from 'react';
import { styled, useTheme } from '@superset-ui/core';
import { Checkbox as AntdCheckbox, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import { useDebounceValue } from 'src/hooks/useDebounceValue';
import { SLOW_DEBOUNCE } from 'src/constants';
import Icons from '../../../../../../../../../components/Icons';
import { FilterPanel } from './FilterPanel';

const BadgeWrapper = styled.div`
  position: relative;
  display: inline-block;
  margin-right: ${({ theme }) => theme.gridUnit * 2}px;
`;

const Badge = styled.span`
  position: absolute;
  top: ${({ theme }) => theme.gridUnit * 2}px;
  right: -${({ theme }) => theme.gridUnit * 2}px;
  background-color: #00000000;
  color: #000000;
  border: 2px solid #20a7c9;
  border-radius: 50%;
  padding: 0 5px;
  font-size: 10px;
  cursor: pointer;
  font-weight: bold;
`;

const StyledFilterIcon = styled(Icons.Filter)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
`;

const StyledTitleSpan = styled.span`
  text-transform: uppercase;
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  color: ${({ theme }) => theme.colors.grayscale.light1};
  margin-top: ${({ theme }) => theme.gridUnit * 0.5}px;
`;

interface FilterItemProps {
  mode: 'basic' | 'advanced';
  disabled?: boolean;
  formatTitle: (value: any, options?: any) => any;
  item: string;
  index: number;
  isActive: boolean;
  onToggle: () => void;
  filterVisible: boolean;
  toggleFilterVisible: (key: string) => void;
  filterCount: number;
  getFilteredOptions: (
    item: string,
    search?: string,
    controller?: AbortController,
  ) => string[] | Promise<string[]>;
  selectedFilters: string[];
  onFilterChange: (item: string, value: string[]) => void;
  isFilterLoading: boolean;
  setIsFilterLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIsTreeLoading: React.Dispatch<React.SetStateAction<boolean>>;
  disableCheckbox?: boolean;
  // When true, the search box queries `getFilteredOptions` instead of
  // filtering the loaded options locally.
  apiSearch?: boolean;
}

export const FilterItem = ({
  mode,
  disabled,
  formatTitle,
  item,
  index,
  isActive,
  onToggle,
  filterVisible,
  toggleFilterVisible,
  filterCount,
  getFilteredOptions,
  selectedFilters,
  onFilterChange,
  isFilterLoading,
  setIsFilterLoading,
  setIsTreeLoading,
  disableCheckbox = false,
  apiSearch = false,
}: FilterItemProps) => {
  const theme = useTheme();
  const isFilterAllowed = index > 0 && !(mode === 'basic' && item === 'ITEM');
  const [options, setOptions] = useState<string[]>([]);
  const [searchValue, setSearchValue] = useState('');
  const [optionsLoading, setOptionsLoading] = useState(false);
  const abortControllerRef = useRef<AbortController>();
  const hasLoadedRef = useRef(false);

  const debouncedSearch = useDebounceValue(
    apiSearch ? searchValue : '',
    SLOW_DEBOUNCE,
  );

  // Reset the query when the panel closes so reopening starts from the full set
  useEffect(() => {
    if (!filterVisible) {
      setSearchValue('');
      hasLoadedRef.current = false;
    }
  }, [filterVisible]);

  useEffect(() => {
    let isActive = true;
    const loadOptions = async () => {
      abortControllerRef.current?.abort();
      if (!filterVisible) return;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      // The panel-wide flag blocks Apply and the close icon — reserve it for
      // the initial load and let searches use the dropdown's own spinner.
      const isInitialLoad = !hasLoadedRef.current;
      try {
        if (isInitialLoad) setIsFilterLoading(true);
        setOptionsLoading(true);
        const result = await getFilteredOptions(
          item,
          debouncedSearch,
          controller,
        );
        if (isActive) {
          setOptions(result || []);
          hasLoadedRef.current = true;
        }
      } catch (e) {
        if (e.name === 'AbortError') return;
        if (isActive) setOptions([]);
      } finally {
        if (isActive) {
          setOptionsLoading(false);
          if (isInitialLoad) setIsFilterLoading(false);
        }
      }
    };
    loadOptions();
    return () => {
      isActive = false;
    };
  }, [filterVisible, item, debouncedSearch]);

  // Drop an in-flight request when the panel closes or the item unmounts
  useEffect(
    () => () => {
      abortControllerRef.current?.abort();
    },
    [],
  );

  return (
    <div
      style={{
        marginTop: theme.gridUnit * 2,
        marginLeft: theme.gridUnit,
        display: 'flex',
        gap: theme.gridUnit * 3,
      }}
    >
      {disableCheckbox ? (
        <span
          style={{ width: theme.gridUnit * 4, height: theme.gridUnit * 2 }}
        />
      ) : (
        <AntdCheckbox
          checked={isActive}
          disabled={disabled}
          onChange={onToggle}
        />
      )}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: theme.gridUnit,
          }}
        >
          <span
            style={{
              color: disabled ? theme.colors.grayscale.light1 : undefined,
            }}
          >
            {formatTitle(item)}
          </span>
          {item === 'ITEM' && mode === 'basic' && (
            <Tooltip
              placement="rightTop"
              title="Selecting an ITEM excludes the use of other levels. Filters will be preserved."
            >
              <StyledTitleSpan>
                <InfoCircleOutlined />
              </StyledTitleSpan>
            </Tooltip>
          )}
        </div>
        {isFilterAllowed && (
          <BadgeWrapper>
            <StyledFilterIcon
              iconSize="l"
              onClick={() => toggleFilterVisible(item)}
            />
            {filterCount > 0 && (
              <Badge onClick={() => toggleFilterVisible(item)}>
                {filterCount}
              </Badge>
            )}
            {filterVisible && (
              <FilterPanel
                formatTitle={formatTitle}
                item={item}
                options={options}
                selected={selectedFilters}
                onChange={value => onFilterChange(item, value)}
                onClose={() => toggleFilterVisible(item)}
                isFilterLoading={isFilterLoading}
                setIsFilterLoading={setIsFilterLoading}
                setIsTreeLoading={setIsTreeLoading}
                apiSearch={apiSearch}
                searchValue={searchValue}
                onSearchChange={setSearchValue}
                // Show the spinner during the debounce window too, so typing
                // doesn't leave stale options looking final
                optionsLoading={
                  optionsLoading || searchValue !== debouncedSearch
                }
              />
            )}
          </BadgeWrapper>
        )}
      </div>
    </div>
  );
};
