import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { styled } from '@superset-ui/core';
import { useDispatch, useSelector } from 'react-redux';
import {
  clearCompanyPalettes,
  getCompanyPalettes,
  getFilteredCompanies,
  getFilteredOrders,
  getUserCompanies,
  getUserOrders,
  setFavoritesOnly,
  toggleFavorite,
  SliceKey,
} from '../../dashboard/reducers/ordersSlice';
import { OptionType } from '../user/types';
import { RootState } from '../../views/store';
import { FavoriteOption, PaletteEditor } from './components';
import { SmartSelect } from './components/SmartSelect';
import {
  useDropdownVisibleChange,
  useEntitySelectHandler,
  useSearchChange,
} from './utils/hooks';
import { useDebounceValue } from '../../hooks/useDebounceValue';
import { useIsRouteActive } from '../../hooks/useIsRouteActive';

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 3}px;

  .ant-select-selector {
    border: 0 transparent !important;
  }

  .ant-select-item {
    align-items: center;
  }

  .ant-select-item-option-content {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ant-select-focused .ant-select-selector {
    box-shadow: none !important;
  }
`;

export const OrdersSelection = () => {
  const isWelcomePage = useIsRouteActive('/welcome');
  const dashboardId = useSelector<RootState, number | undefined>(
    state => (state as any).dashboardInfo?.id || undefined,
  );
  const isDashboardPage = Boolean(dashboardId);
  const ORDER_SELECT_MAX_WIDTH = 500;
  const ORDER_SELECT_MIN_WIDTH = 230;

  const dispatch = useDispatch();
  const {
    companies: {
      filteredOptions: filteredCompaniesOptions,
      selectedValue: selectedCompany,
      allOptions: allCompaniesOptions,
      favoritesOnly: companiesFavoritesOnly,
    },
    orders: {
      filteredOptions: filteredOrdersOptions,
      selectedValue: selectedOrder,
      allOptions: allOrdersOptions,
      favoritesOnly: ordersFavoritesOnly,
    },
  } = useSelector((state: RootState) => state.orders);

  const [companyQuery, setCompanyQuery] = useState('');
  const [orderQuery, setOrderQuery] = useState('');

  const debouncedCompanyQuery = useDebounceValue(companyQuery, 500);
  const debouncedOrderQuery = useDebounceValue(orderQuery, 500);

  const onSelectCompany = useEntitySelectHandler('companies');
  const onSelectOrder = useEntitySelectHandler('orders');

  const onCloseOrdersDropdown = useDropdownVisibleChange(
    'orders',
    setOrderQuery,
  );
  const onCloseCompaniesDropdown = useDropdownVisibleChange(
    'companies',
    setCompanyQuery,
  );

  const onSearchCompany = useSearchChange(setCompanyQuery);
  const onSearchOrder = useSearchChange(setOrderQuery);

  useEffect(() => {
    dispatch(getUserCompanies());
  }, [dispatch]);

  useEffect(() => {
    if (debouncedCompanyQuery) {
      dispatch(getFilteredCompanies(debouncedCompanyQuery));
    }
  }, [debouncedCompanyQuery, dispatch]);

  useEffect(() => {
    if (selectedCompany) {
      dispatch(
        getUserOrders({
          companyId: selectedCompany.id,
          ...(dashboardId && { dashboardId }),
        }),
      );
    }
  }, [dispatch, selectedCompany, dashboardId]);

  useEffect(() => {
    if (!isWelcomePage && !isDashboardPage) {
      return;
    }
    if (selectedCompany?.id) {
      dispatch(getCompanyPalettes(selectedCompany.id));
    } else {
      dispatch(clearCompanyPalettes());
    }
  }, [dispatch, selectedCompany?.id, isWelcomePage, isDashboardPage]);

  useEffect(() => {
    if (selectedCompany && debouncedOrderQuery) {
      dispatch(
        getFilteredOrders({
          companyId: selectedCompany.id,
          query: debouncedOrderQuery,
          ...(dashboardId && { dashboardId }),
        }),
      );
    }
  }, [debouncedOrderQuery, selectedCompany, dispatch]);

  // search first, then the favorites-only mode
  const applyFavoritesOnly = (options: OptionType[], favoritesOnly: boolean) =>
    favoritesOnly ? options.filter(option => option.isFavorite) : options;

  const ordersOptionsToDisplay = applyFavoritesOnly(
    debouncedOrderQuery ? filteredOrdersOptions : allOrdersOptions,
    ordersFavoritesOnly,
  );
  const companiesOptionsToDisplay = applyFavoritesOnly(
    debouncedCompanyQuery ? filteredCompaniesOptions : allCompaniesOptions,
    companiesFavoritesOnly,
  );

  const onToggleFavorite = useCallback(
    (key: SliceKey) => (option: OptionType) => {
      dispatch(
        toggleFavorite({
          key,
          id: option.id,
          isFavorite: !option.isFavorite,
        }),
      );
    },
    [dispatch],
  );

  // label — нода со звёздочкой для выпадающего списка,
  // children — чистый текст для отображения выбранного значения на панели
  const buildOptions = useCallback(
    (options: OptionType[], key: SliceKey) =>
      options.map((option: OptionType) => ({
        id: option.id,
        value: option.value,
        children: `${option.label}${option.isOnHold ? ' (on hold)' : ''}`,
        label: (
          <FavoriteOption option={option} onToggle={onToggleFavorite(key)} />
        ),
      })),
    [onToggleFavorite],
  );

  const optionsForOrders = useMemo(
    () => buildOptions(ordersOptionsToDisplay, 'orders'),
    [ordersOptionsToDisplay, buildOptions],
  );
  const optionsForCompanies = useMemo(
    () => buildOptions(companiesOptionsToDisplay, 'companies'),
    [companiesOptionsToDisplay, buildOptions],
  );

  return (
    <Wrapper>
      <SmartSelect
        options={optionsForOrders}
        allOptions={allOrdersOptions}
        onChange={onSelectOrder}
        selectedOption={selectedOrder}
        optionLabelProp="children"
        maxWidth={ORDER_SELECT_MAX_WIDTH}
        minWidth={ORDER_SELECT_MIN_WIDTH}
        dropdownMatchSelectWidth={400}
        onSearchChange={onSearchOrder}
        searchValue={orderQuery}
        onDropdownVisibleChange={onCloseOrdersDropdown}
        canShowSelect={isWelcomePage || isDashboardPage}
        alignDropdownRight
        favoritesOnly={ordersFavoritesOnly}
        onFavoritesOnlyChange={value =>
          dispatch(setFavoritesOnly({ key: 'orders', value }))
        }
      />
      <SmartSelect
        options={optionsForCompanies}
        allOptions={allCompaniesOptions}
        onChange={onSelectCompany}
        selectedOption={selectedCompany}
        optionLabelProp="children"
        onSearchChange={onSearchCompany}
        searchValue={companyQuery}
        onDropdownVisibleChange={onCloseCompaniesDropdown}
        canShowSelect={isWelcomePage}
        isBold
        favoritesOnly={companiesFavoritesOnly}
        onFavoritesOnlyChange={value =>
          dispatch(setFavoritesOnly({ key: 'companies', value }))
        }
      />
      {selectedCompany && (isWelcomePage || isDashboardPage) && (
        <PaletteEditor company={selectedCompany} />
      )}
    </Wrapper>
  );
};
