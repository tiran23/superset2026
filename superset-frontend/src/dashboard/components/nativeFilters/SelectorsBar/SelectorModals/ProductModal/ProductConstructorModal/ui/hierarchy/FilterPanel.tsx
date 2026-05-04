import React, { useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { isEqual } from 'lodash';
import Icons from '../../../../../../../../../components/Icons';
import Button from "../../../../../../../../../components/Button";
import {createCustomTagRender} from "../../../../../../../../../components/Select/CustomTag";
import {SelectWithCustomDropdown} from "../../../../../../components/SelectWithCustomDropdown";

const FilterContainer = styled.div`
  width: 200px;
  position: absolute;
  top: ${({ theme }) => theme.gridUnit * 2}px;
  right: ${({ theme }) => theme.gridUnit * 5}px;
  display: flex;
  flex-direction: column;
  background-color: ${({ theme }) => theme.colors.grayscale.light5};
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  box-shadow: 4px 4px 20px ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: 10px 0 10px 10px;
  z-index: 1000;
`;

const StyledCloseIcon = styled(Icons.Close)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  margin-top: ${({ theme }) => theme.gridUnit}px;
  cursor: pointer;
`;

const ApplyButton = styled(Button)`
  height: ${({ theme }) => theme.gridUnit * 7}px;
  margin-top: ${({ theme }) => theme.gridUnit * 1.5}px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
`;

interface FilterPanelProps {
  formatTitle: (value: any, options?: any) => any;
  item: string;
  options: string[];
  selected: string[];
  onChange: (value: string[]) => void;
  onClose: () => void;
  isFilterLoading: boolean;
  setIsFilterLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setIsTreeLoading: React.Dispatch<React.SetStateAction<boolean>>;
}

export const FilterPanel = ({
  formatTitle,
  item,
  options = [],
  selected = [],
  onChange,
  onClose,
  isFilterLoading,
  setIsFilterLoading,
  setIsTreeLoading,
}: FilterPanelProps) => {

  const formatTitleShort = (value: any) =>
    formatTitle(value, { type: 'short' });

  const [selectedOptions, setSelectedOptions] = useState(selected);


  const isApplyDisabled = () => isEqual(selected, selectedOptions);

  const applySelected = () => {
    onChange(selectedOptions);
    setIsFilterLoading(true);
    setIsTreeLoading(true);
  };

  return (
    <FilterContainer>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        {`${item} ${t('FILTER')}`}
        <StyledCloseIcon
          iconSize="m"
          onClick={() => {
            if (!isFilterLoading) onClose();
          }}
        />
      </div>
      <ApplyButton
        loading={isFilterLoading}
        disabled={isApplyDisabled()}
        key="submit"
        buttonStyle="primary"
        onClick={applySelected}
      >
        {isFilterLoading ? t('Loading') : t('Apply')}
      </ApplyButton>
      <SelectWithCustomDropdown
        allowSelectAll
        value={selectedOptions}
        placeholder={t('Select a filter')}
        onChange={(value: string[]) => setSelectedOptions(value)}
        mode="multiple"
        getPopupContainer={() => document.body}
        listHeight={150}
        options={options?.map(el => ({
          value: el,
          label: formatTitleShort(el),
        }))}
        tagRender={createCustomTagRender('right')}
      />
    </FilterContainer>
  );
};
