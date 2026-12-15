import { Divider, Select as AntdSelect, Spin } from 'antd';
import React, { ReactElement, useCallback, useMemo, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import Icons from 'src/components/Icons';
import {
  StyledContainer,
  StyledHeader,
} from '../../../../../components/Select/styles';
import { createCustomTagRender } from '../../../../../components/Select/CustomTag';

type SelectWithCustomDropdownType = {
  header?: React.ReactNode;
  mode?: 'multiple';
  value: string[];
  options: { value: string; label: string }[];
  placeholder: string;
  onChange: (value: string[], options: any[]) => void;
  getPopupContainer?: () => HTMLElement;
  listHeight?: number;
  tagRender?: (props: any) => React.ReactElement;
  allowSelectAll?: boolean;
  selectLimit?: number;
  // Passing `onSearch` switches the select to server-side search: `options` are
  // expected to already match `searchValue`, so no local filtering is applied.
  searchValue?: string;
  onSearch?: (value: string) => void;
  loading?: boolean;
  showSelectionCounter?: boolean;
  onMouseEnter?: React.MouseEventHandler<HTMLDivElement>;
  onMouseLeave?: React.MouseEventHandler<HTMLDivElement>;
};

const MAX_TAG_COUNT = 3;

export const buildSelectionCounterLabel = (
  selectedCount: number,
  totalCount: number,
): string => {
  const omittedCount = Math.max(selectedCount - MAX_TAG_COUNT, 0);
  if (selectedCount >= totalCount) {
    return omittedCount > 0 ? `+${omittedCount}` : '';
  }
  return omittedCount > 0
    ? `+${omittedCount} (${t('of')} ${totalCount})`
    : `(${t('of')} ${totalCount})`;
};

const StyledSelect = styled(AntdSelect)`
  .ant-select-selector {
    border-radius: ${({ theme }) => theme.gridUnit}px !important;
  }

  .ant-select-selection-overflow-item:not(
      .ant-select-selection-overflow-item-rest
    ):not(.ant-select-selection-overflow-item-suffix) {
    min-width: 0;
    max-width: 100%;
  }

  /* Keep the empty search caret out of document flow so it doesn't wrap into an
     empty row under the counter when the tag is truncated. The suffix item also
     holds the search input, so it must stay visible once the user types. */
  &:not(.is-searching) .ant-select-selection-overflow-item-suffix {
    position: absolute !important;
    width: 0 !important;
    min-width: 0 !important;
    height: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
  }
`;

const SelectionCounter = styled.span`
  && {
    display: inline-flex;
    white-space: nowrap;
  }
`;

const CounterText = styled.span`
  color: ${({ theme }) => theme.colors.primary.base};
`;

const TagWithCounter = styled.span`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: flex-start;
  max-width: 100%;
  min-width: 0;

  .ant-select-selection-item {
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
  }
`;

const StyledSelectAllOption = styled.div<{ isSelected: boolean }>`
  ${({ theme, isSelected }) => `
    position: relative;
    display: flex;
    align-items: center;
    padding: ${theme.gridUnit * 1.5}px ${theme.gridUnit * 3}px;
    cursor: pointer;
    transition: background 0.2s;
    color: ${theme.colors.grayscale.dark2};
    font-size: ${theme.typography.sizes.m}px;
    line-height: ${theme.gridUnit * 6}px;
    background: transparent;

    ${
      isSelected
        ? `
      background: #f0feff !important;
      font-weight: ${theme.typography.weights.bold};
    `
        : `
      &:hover {
        background: ${theme.colors.grayscale.light4};
      }
    `
    }
  `}
`;

const StyledCheckIcon = styled(Icons.CheckOutlined)`
  ${({ theme }) => `
    position: absolute;
    right: ${theme.gridUnit * 3}px;
    color: ${theme.colors.primary.base};
    font-size: ${theme.typography.sizes.m}px;
  `}
`;

const SelectAllButton = ({
  onClick,
  isSelected,
  optionText,
}: {
  onClick: () => void;
  isSelected: boolean;
  optionText: string;
}) => (
  <StyledSelectAllOption isSelected={isSelected} onClick={onClick}>
    {optionText}
    {isSelected && <StyledCheckIcon />}
  </StyledSelectAllOption>
);

type SelectOption = { value: string; label: string };

const optionMatchesSearch = (
  option: SelectOption,
  searchValue: string,
): boolean => option.label.toLowerCase().includes(searchValue.toLowerCase());

const dropdownRender = (
  originNode: ReactElement,
  allowSelectAll: boolean,
  mode: 'multiple' | undefined,
  options: SelectOption[],
  selectAllOptions: SelectOption[],
  searchValue: string,
  isSelectAllSelected: boolean,
  selectAllText: string,
  onSelectAllClick: () => void,
) => {
  const showSelectAll =
    allowSelectAll &&
    mode === 'multiple' &&
    (searchValue ? selectAllOptions.length > 0 : options.length > 1);

  if (showSelectAll) {
    return (
      <>
        <SelectAllButton
          onClick={onSelectAllClick}
          isSelected={isSelectAllSelected}
          optionText={selectAllText}
        />
        <Divider style={{ margin: 0 }} />
        {originNode}
      </>
    );
  }
  return originNode;
};

export const SelectWithCustomDropdown = ({
  header,
  mode,
  value,
  options,
  placeholder,
  onChange,
  getPopupContainer,
  listHeight,
  tagRender,
  allowSelectAll = false,
  selectLimit,
  searchValue: controlledSearchValue,
  onSearch,
  loading = false,
  showSelectionCounter = false,
  onMouseEnter,
  onMouseLeave,
}: SelectWithCustomDropdownType) => {
  const isServerSideSearch = Boolean(onSearch);
  const [localSearchValue, setLocalSearchValue] = useState('');
  const searchValue = isServerSideSearch
    ? controlledSearchValue ?? ''
    : localSearchValue;

  const handleSearch = useCallback(
    (search: string) => {
      if (isServerSideSearch) {
        onSearch?.(search);
      } else {
        setLocalSearchValue(search);
      }
    },
    [isServerSideSearch, onSearch],
  );

  // O(1) lookup structures, rebuilt only when `options`/`value` actually change.
  const optionIndex = useMemo(
    () => new Map(options.map((option, index) => [option.value, index])),
    [options],
  );
  const optionByValue = useMemo(
    () => new Map(options.map(option => [option.value, option])),
    [options],
  );
  const valueSet = useMemo(() => new Set(value), [value]);

  const selectAllOptions = useMemo(() => {
    // Server-side search hands back an already narrowed list
    if (isServerSideSearch || !searchValue) {
      return options;
    }
    return options.filter(option => optionMatchesSearch(option, searchValue));
  }, [options, searchValue, isServerSideSearch]);

  const buildChangePayload = useCallback(
    (newValue: string[]) => {
      const sorted = [...newValue].sort(
        (a, b) => (optionIndex.get(a) ?? 0) - (optionIndex.get(b) ?? 0),
      );
      const sortedOptions = sorted
        .map(val => optionByValue.get(val))
        .filter(Boolean);
      return { sorted, sortedOptions };
    },
    [optionIndex, optionByValue],
  );

  const handleChange = useCallback(
    (newValue: string[], newOptions: any[]) => {
      if (mode === 'multiple') {
        const sorted = [...newValue].sort(
          (a, b) => (optionIndex.get(a) ?? 0) - (optionIndex.get(b) ?? 0),
        );
        const newOptionByValue = new Map(
          newOptions.map((option: any) => [option.value, option]),
        );
        const sortedOptions = sorted.map(
          val => newOptionByValue.get(val) ?? optionByValue.get(val),
        );
        onChange(sorted, sortedOptions);
      } else {
        onChange(newValue, newOptions);
      }
    },
    [mode, optionIndex, optionByValue, onChange],
  );

  const selectedCount = Array.isArray(value) ? value.length : 0;

  const counterLabel = useMemo(() => {
    if (!showSelectionCounter || mode !== 'multiple' || selectedCount === 0) {
      return '';
    }
    return buildSelectionCounterLabel(selectedCount, options.length);
  }, [showSelectionCounter, mode, selectedCount, options.length]);

  // Only the partial-selection labels ("+N (of M)" / "(of M)") are colored;
  const isPartialSelection = selectedCount < options.length;
  const renderMaxTagPlaceholder = useCallback(
    () =>
      isPartialSelection ? (
        <CounterText>{counterLabel}</CounterText>
      ) : (
        counterLabel
      ),
    [isPartialSelection, counterLabel],
  );

  const counterTagValue =
    counterLabel !== '' && selectedCount <= MAX_TAG_COUNT
      ? (value as string[])[selectedCount - 1]
      : undefined;

  const renderTag = useCallback(
    (props: any) => {
      const renderedTag = (tagRender ?? createCustomTagRender('top'))(props);
      if (props.value !== counterTagValue) {
        return renderedTag;
      }
      return (
        <TagWithCounter>
          {renderedTag}
          <SelectionCounter className="ant-select-selection-item">
            <CounterText>{counterLabel}</CounterText>
          </SelectionCounter>
        </TagWithCounter>
      );
    },
    [tagRender, counterTagValue, counterLabel],
  );

  const { isSelectAllSelected, selectAllText } = useMemo(() => {
    if (!allowSelectAll || mode !== 'multiple') {
      return { isSelectAllSelected: false, selectAllText: '' };
    }

    if (selectLimit) {
      const limit = Math.min(selectLimit, selectAllOptions.length);
      const firstNOptions = selectAllOptions.slice(0, limit);
      const firstNSelected =
        firstNOptions.length > 0 &&
        firstNOptions.every(opt => valueSet.has(opt.value)) &&
        value.length === limit;
      return {
        isSelectAllSelected: firstNSelected,
        selectAllText:
          selectLimit < selectAllOptions.length
            ? `${t('Select first')} ${limit}`
            : `${t('Select all')} (${selectAllOptions.length})`,
      };
    }

    const isSelected =
      selectAllOptions.length > 0 &&
      selectAllOptions.every(opt => valueSet.has(opt.value));

    return {
      isSelectAllSelected: isSelected,
      selectAllText: `${t('Select all')} (${selectAllOptions.length})`,
    };
  }, [
    allowSelectAll,
    mode,
    selectAllOptions,
    selectLimit,
    value?.length ?? 0,
    valueSet,
  ]);

  const handleSelectAllClick = useCallback(() => {
    if (selectLimit) {
      const limit = Math.min(selectLimit, selectAllOptions.length);
      const firstNOptions = selectAllOptions.slice(0, limit);
      const firstNValues = firstNOptions.map(opt => opt.value);
      const firstNSelected =
        firstNOptions.length > 0 &&
        firstNValues.every(val => valueSet.has(val)) &&
        value.length === limit;

      if (firstNSelected) {
        handleChange([], []);
        return;
      }

      handleChange(firstNValues, firstNOptions);
      return;
    }

    const targetValues = new Set(selectAllOptions.map(opt => opt.value));
    const allTargetSelected =
      selectAllOptions.length > 0 &&
      selectAllOptions.every(opt => valueSet.has(opt.value));

    if (allTargetSelected) {
      const newValue = value.filter(item => !targetValues.has(item));
      const { sorted, sortedOptions } = buildChangePayload(newValue);
      handleChange(sorted, sortedOptions);
      return;
    }

    const newValueSet = new Set(value);
    selectAllOptions.forEach(opt => newValueSet.add(opt.value));
    const { sorted, sortedOptions } = buildChangePayload([...newValueSet]);
    handleChange(sorted, sortedOptions);
  }, [
    buildChangePayload,
    handleChange,
    selectAllOptions,
    selectLimit,
    value,
    valueSet,
  ]);

  return (
    <StyledContainer headerPosition="top">
      {header && <StyledHeader headerPosition="top">{header}</StyledHeader>}
      <StyledSelect
        className={searchValue ? 'is-searching' : undefined}
        value={value}
        options={options}
        placeholder={placeholder}
        showSearch
        optionFilterProp="label"
        filterOption={isServerSideSearch ? false : undefined}
        searchValue={searchValue}
        onSearch={handleSearch}
        autoClearSearchValue={false}
        loading={loading}
        notFoundContent={loading ? <Spin size="small" /> : undefined}
        showArrow
        allowClear
        maxTagCount={MAX_TAG_COUNT}
        maxTagPlaceholder={counterLabel ? renderMaxTagPlaceholder : undefined}
        mode={mode}
        onChange={handleChange}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        getPopupContainer={
          getPopupContainer || (triggerNode => triggerNode.parentNode)
        }
        listHeight={listHeight}
        tagRender={renderTag}
        dropdownRender={menu =>
          dropdownRender(
            menu,
            allowSelectAll,
            mode,
            options,
            selectAllOptions,
            searchValue,
            isSelectAllSelected,
            selectAllText,
            handleSelectAllClick,
          )
        }
      />
    </StyledContainer>
  );
};
