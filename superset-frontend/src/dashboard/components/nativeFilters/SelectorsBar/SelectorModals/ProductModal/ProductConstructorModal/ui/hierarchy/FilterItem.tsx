import React, { useEffect, useState } from 'react';
import {styled, useTheme} from '@superset-ui/core';
import { Checkbox as AntdCheckbox, Tooltip } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import Icons from '../../../../../../../../../components/Icons';
import {FilterPanel} from './FilterPanel';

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
  getFilteredOptions: (item: string) => string[] | Promise<string[]>;
  selectedFilters: string[];
  onFilterChange: (item: string, value: string[]) => void;
  isFilterLoading: boolean;
  setIsFilterLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIsTreeLoading: React.Dispatch<React.SetStateAction<boolean>>;
  disableCheckbox?: boolean;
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
}: FilterItemProps) => {
  const theme = useTheme();
  const isFilterAllowed = index > 0 && !(mode === 'basic' && item === 'ITEM');
  const [options, setOptions] = useState<string[]>([]);

  useEffect(() => {
    let isActive = true;
    const loadOptions = async () => {
      if (!filterVisible) return;
      try {
        setIsFilterLoading(true);
        const result = await getFilteredOptions(item);
        if (isActive) setOptions(result || []);
      } finally {
        if (isActive) setIsFilterLoading(false);
      }
    };
    loadOptions();
    return () => {
      isActive = false;
    };
  }, [filterVisible, item]);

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
              />
            )}
          </BadgeWrapper>
        )}
      </div>
    </div>
  );
};
