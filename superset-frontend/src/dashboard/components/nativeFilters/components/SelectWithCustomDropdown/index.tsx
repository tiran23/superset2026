import { Divider, Select as AntdSelect } from 'antd';
import React, { ReactElement } from 'react';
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
};

const StyledSelect = styled(AntdSelect)`
  .ant-select-selector {
    border-radius: ${({ theme }) => theme.gridUnit}px !important;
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

const dropdownRender = (
  originNode: ReactElement,
  allowSelectAll: boolean,
  mode: 'multiple' | undefined,
  value: string[],
  options: { value: string; label: string }[],
  onChange: (value: string[], options: any[]) => void,
  selectLimit?: number,
) => {
  let isSelected = false;
  let optionText = '';
  const limit = Math.min(selectLimit || 0, options.length);
  if (allowSelectAll && mode === 'multiple') {
    if (selectLimit) {
      const firstNOptions = options.slice(0, limit).map(opt => opt.value);
      const firstNSelected = firstNOptions.every(val => value.includes(val));
      isSelected = firstNSelected && value.length === limit;
      optionText = `${t('Select first')} ${limit}`;
    } else {
      const allOptionValues = options.map(opt => opt.value);
      isSelected =
        allOptionValues.length > 0 &&
        allOptionValues.every(val => value.includes(val));
      optionText = `${t('Select all')} (${options.length})`;
    }
  }

  const handleSelectAllClick = () => {
    if (selectLimit) {
      if (isSelected) {
        onChange([], []);
      } else {
        const firstNOptions = options.slice(0, limit);
        onChange(
          firstNOptions.map(opt => opt.value),
          firstNOptions,
        );
      }
    } else if (isSelected) {
      onChange([], []);
    } else {
      onChange(
        options.map(opt => opt.value),
        options,
      );
    }
  };

  if (mode === 'multiple' && allowSelectAll && options.length > 1) {
    return (
      <>
        <SelectAllButton
          onClick={handleSelectAllClick}
          isSelected={isSelected}
          optionText={optionText}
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
}: SelectWithCustomDropdownType) => {
  const handleChange = (newValue: string[], newOptions: any[]) => {
    if (mode === 'multiple') {
      const optionOrder = options.map(option => option.value);
      const sorted = [...newValue].sort(
        (a, b) => optionOrder.indexOf(a) - optionOrder.indexOf(b),
      );
      const sortedOptions = sorted.map(
        value =>
          newOptions.find((option: any) => option.value === value) ??
          options.find(option => option.value === value),
      );
      onChange(sorted, sortedOptions);
    } else {
      onChange(newValue, newOptions);
    }
  };

  return (
  <StyledContainer headerPosition="top">
    {header && <StyledHeader headerPosition="top">{header}</StyledHeader>}
    <StyledSelect
      value={value}
      options={options}
      placeholder={placeholder}
      showSearch
      autoClearSearchValue={false}
      showArrow
      allowClear
      maxTagCount={3}
      mode={mode}
      onChange={handleChange}
      getPopupContainer={
        getPopupContainer || (triggerNode => triggerNode.parentNode)
      }
      listHeight={listHeight}
      tagRender={tagRender || createCustomTagRender('top')}
      dropdownRender={menu =>
        dropdownRender(
          menu,
          allowSelectAll,
          mode,
          value,
          options,
          handleChange,
          selectLimit,
        )
      }
    />
  </StyledContainer>
  );
};
