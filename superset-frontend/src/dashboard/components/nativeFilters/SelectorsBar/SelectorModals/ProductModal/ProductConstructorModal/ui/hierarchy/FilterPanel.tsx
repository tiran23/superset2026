import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { isEqual } from 'lodash';
import Icons from '../../../../../../../../../components/Icons';
import Button from '../../../../../../../../../components/Button';
import { createCustomTagRender } from '../../../../../../../../../components/Select/CustomTag';
import { SelectWithCustomDropdown } from '../../../../../../components/SelectWithCustomDropdown';

type Placement = 'top' | 'bottom';

const FilterContainer = styled.div<{ placement: Placement }>`
  width: 200px;
  position: absolute;
  ${({ theme, placement }) =>
    placement === 'top'
      ? `bottom: ${theme.gridUnit * 2}px;`
      : `top: ${theme.gridUnit * 2}px;`}
  right: ${({ theme }) => theme.gridUnit * 5}px;
  display: flex;
  flex-direction: column;
  background-color: ${({ theme }) => theme.colors.grayscale.light5};
  padding: ${({ theme }) => theme.gridUnit * 2}px;
  box-shadow: 4px 4px 20px ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: ${({ placement }) =>
    placement === 'top' ? '10px 10px 0 10px' : '10px 0 10px 10px'};
  z-index: 1000;
`;

const getScrollableAncestor = (node: HTMLElement | null): HTMLElement => {
  let el = node?.parentElement ?? null;
  while (el) {
    const { overflowY } = window.getComputedStyle(el);
    if (overflowY === 'auto' || overflowY === 'scroll') return el;
    el = el.parentElement;
  }
  return document.documentElement;
};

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
  // When true, `options` already reflect `searchValue` and the select must not
  // filter them again locally.
  apiSearch?: boolean;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
  optionsLoading?: boolean;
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
  apiSearch = false,
  searchValue,
  onSearchChange,
  optionsLoading = false,
}: FilterPanelProps) => {
  const formatTitleShort = (value: any) =>
    formatTitle(value, { type: 'short' });

  const containerRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement>('bottom');

  // Decide once the panel is laid out whether it fits below the anchor icon;
  // if not, flip it upward so it stays inside the scrollable list
  useLayoutEffect(() => {
    const panel = containerRef.current;
    const anchor = panel?.parentElement;
    if (!panel || !anchor) return;

    const anchorRect = anchor.getBoundingClientRect();
    const scrollRect = getScrollableAncestor(panel).getBoundingClientRect();
    const panelHeight = panel.offsetHeight;

    const spaceBelow = scrollRect.bottom - anchorRect.top;
    const spaceAbove = anchorRect.bottom - scrollRect.top;

    setPlacement(
      panelHeight > spaceBelow && spaceAbove > spaceBelow ? 'top' : 'bottom',
    );
  }, [options.length]);

  const [selectedOptions, setSelectedOptions] = useState(selected);

  const isApplyDisabled = () => isEqual(selected, selectedOptions);

  // Memoized so a search that doesn't change the results keeps the same array
  const selectOptions = useMemo(
    () =>
      (options || []).map(el => ({ value: el, label: formatTitleShort(el) })),
    [options],
  );

  const applySelected = () => {
    onChange(selectedOptions);
    setIsFilterLoading(true);
    setIsTreeLoading(true);
    onClose();
  };

  return (
    <FilterContainer ref={containerRef} placement={placement}>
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
        options={selectOptions}
        tagRender={createCustomTagRender('right')}
        searchValue={apiSearch ? searchValue : undefined}
        onSearch={apiSearch ? onSearchChange : undefined}
        loading={apiSearch && optionsLoading}
      />
    </FilterContainer>
  );
};
