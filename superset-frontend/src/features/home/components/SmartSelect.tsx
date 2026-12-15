import React, { useMemo, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { Select } from '../../../components';
import { OptionType } from '../../user/types';
import { Input } from '../../../components/Input';
import Icons from '../../../components/Icons';
import { SingleValue } from './SingleValue';
import { OrderMetaPopover } from './OrderMeta';

const DropdownMenu = styled.div<{ maxWidth?: number; minWidth?: number }>`
  min-width: ${({ minWidth }) => minWidth}px;
  max-width: ${({ maxWidth }) => maxWidth}px;
  .ant-select-item-option-state {
    display: none;
  }
`;

const Wrapper = styled.div<{ maxWidth?: number; alignDropdownRight?: boolean }>`
  max-width: ${({ maxWidth }) => maxWidth}px;
  width: 100%;
  display: flex;
  align-items: center;
  position: relative;
`;

/* Правый верхний угол попапа к правому нижнему углу триггера —
   нативное выравнивание по правому краю вместо CSS-хака */
const ALIGN_DROPDOWN_RIGHT = {
  points: ['tr', 'br'],
  offset: [0, 4],
};

const StyledSearchIcon = styled(Icons.Search)`
  color: ${({ theme }) => theme.colors.grayscale.base};
`;

const StyledInputWrapper = styled.div`
  margin: 0 12px 5px;
  display: flex;
  align-items: center;
  gap: 5px;
`;

/* Star color is hardcoded inside the SVGs, hover restyles the path fill */
const STAR_COLOR = '#FBC700';

const FavFilterButton = styled.span`
  display: inline-flex;
  align-items: center;
  cursor: pointer;

  &:hover svg path {
    fill: ${STAR_COLOR};
  }
`;

const StyledSelect = styled(Select)<{ isBold?: boolean }>`
  .ant-select-selection-item {
    font-weight: ${({ isBold }) => (isBold ? 'bold' : 'normal')};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

type PropsType = {
  options: OptionType[];
  allOptions: OptionType[];
  onChange: (_: string, option: OptionType) => void;
  selectedOption: OptionType | null;
  maxWidth?: number;
  minWidth?: number;
  optionLabelProp?: string;
  onSearchChange: (value: string) => void;
  onDropdownVisibleChange?: (open: boolean) => void;
  dropdownMatchSelectWidth?: boolean | number;
  searchValue: string;
  canShowSelect?: boolean;
  isBold?: boolean;
  alignDropdownRight?: boolean;
  favoritesOnly?: boolean;
  onFavoritesOnlyChange?: (value: boolean) => void;
};

export const SmartSelect = ({
  options,
  allOptions,
  onChange,
  selectedOption,
  maxWidth = 250,
  minWidth = 230,
  optionLabelProp = 'label',
  onSearchChange,
  onDropdownVisibleChange,
  dropdownMatchSelectWidth = 230,
  searchValue = '',
  canShowSelect = false,
  isBold = false,
  alignDropdownRight = false,
  favoritesOnly = false,
  onFavoritesOnlyChange,
}: PropsType) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const mergedOptions = useMemo(() => {
    const exists = options.some(opt => opt.value === selectedOption?.value);
    if (exists || !selectedOption) return options;

    // Если selectedOption отсутствует в options (например, из-за поиска),
    // добавляем его вручную (с display: 'none'), чтобы он корректно отображался как выбранный.
    return [
      {
        ...selectedOption,
        children: `${selectedOption.label}${
          selectedOption.isOnHold ? ' (on hold)' : ''
        }`,
        style: { display: 'none' },
      },
      ...options,
    ];
  }, [options, selectedOption]);

  if (!selectedOption) return null;

  if (
    !canShowSelect ||
    (allOptions.length === 1 && selectedOption.id === allOptions[0].id)
  ) {
    return (
      <Wrapper maxWidth={maxWidth}>
        <OrderMetaPopover option={selectedOption} placement="bottom">
          <div>
            <SingleValue
              value={selectedOption.label || ''}
              isOnHold={selectedOption.isOnHold}
              showOnHold
              isBold={isBold}
            />
          </div>
        </OrderMetaPopover>
      </Wrapper>
    );
  }

  return (
    <Wrapper maxWidth={maxWidth} alignDropdownRight={alignDropdownRight}>
      <OrderMetaPopover
        option={selectedOption}
        placement="bottom"
        visible={!dropdownOpen && hintOpen}
        onVisibleChange={open => {
          if (!dropdownOpen) setHintOpen(open);
        }}
      >
        <StyledSelect
          isBold={isBold}
          mode="single"
          value={selectedOption?.value || ''}
          onChange={onChange}
          options={mergedOptions}
          placeholder={t('Select a field')}
          dropdownAlign={alignDropdownRight ? ALIGN_DROPDOWN_RIGHT : undefined}
          dropdownMatchSelectWidth={dropdownMatchSelectWidth}
          showSearch={false}
          optionLabelProp={optionLabelProp}
          onDropdownVisibleChange={open => {
            setDropdownOpen(open);
            if (open) setHintOpen(false);
            onDropdownVisibleChange?.(open);
          }}
          dropdownRender={menu => (
            <DropdownMenu maxWidth={maxWidth} minWidth={minWidth}>
              <StyledInputWrapper>
                <Input
                  value={searchValue}
                  placeholder={t('Search...')}
                  prefix={<StyledSearchIcon />}
                  onChange={e => onSearchChange(e.target.value)}
                  onPaste={e => e.stopPropagation()}
                />
                {onFavoritesOnlyChange && (
                  <FavFilterButton
                    role="button"
                    title={t('Only favorites')}
                    onClick={() => onFavoritesOnlyChange(!favoritesOnly)}
                  >
                    {favoritesOnly ? (
                      <Icons.FavoriteSelected iconSize="xl" />
                    ) : (
                      <Icons.FavoriteUnselected iconSize="xl" />
                    )}
                  </FavFilterButton>
                )}
              </StyledInputWrapper>
              {menu}
            </DropdownMenu>
          )}
        />
      </OrderMetaPopover>
    </Wrapper>
  );
};
