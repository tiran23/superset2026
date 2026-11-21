import React, {
  forwardRef,
  memo,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { styled, t } from '@superset-ui/core';
import { useSelector } from 'react-redux';
import { AntdCard, AntdDropdown, AntdSelect, Divider } from 'src/components';
import Button from 'src/components/Button';
import Icons from 'src/components/Icons';
import { Switch } from 'src/components/Switch';
import { Tooltip } from 'src/components/Tooltip';
import { RootState } from 'src/dashboard/types';
import { useMarketPeriodOptions } from 'src/dashboard/components/nativeFilters/SelectorsBar/hooks/useMarketPeriodOptions';
import {
  prepareOptionsForSelector,
  prepareTreeItems,
  prepareRatingFacts,
} from '../../../../../RatingPopover/utils';
import { ObjectRawOption, RawOption } from '../../../../../RatingPopover/types';
import {
  DIRECTION_OPTS,
  DIRECTION_SELECT_WIDTH,
  getDefaultSortData,
  LABEL_WIDTH,
  SELECT_WIDTH,
} from './const';
import { getSortFromStorage, saveSort } from './sortStorage';
import { SortData } from './types';

export interface SortPopoverHandle {
  isOpen: () => boolean;
  close: () => void;
}

interface SortPopoverProps {
  disabled?: boolean;
  onApply?: (data: SortData) => void;
}

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: ${({ theme }) => theme.typography.weights.medium};
  background: ${({ theme }) => theme.colors.grayscale.light4};
  border-bottom: 1px solid ${({ theme }) => theme.colors.grayscale.light3};
  padding: ${({ theme }) => theme.gridUnit * 4}px;
`;

const StyledCloseIcon = styled(Icons.Close)`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  cursor: pointer;
  transition: color 0.3s;
  padding-top: ${({ theme }) => theme.gridUnit}px;
  &:hover {
    color: ${({ theme }) => theme.colors.grayscale.base};
  }
`;

const Body = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  padding: ${({ theme }) => theme.gridUnit * 4}px;
  padding-bottom: 0;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
`;

const Label = styled.span<{ disabled?: boolean }>`
  min-width: ${LABEL_WIDTH}px;
  color: ${({ theme, disabled }) =>
    disabled ? theme.colors.grayscale.light1 : theme.colors.grayscale.dark1};
`;

const ToggleGroup = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const StyledSelect = styled(AntdSelect)`
  && .ant-select-selector {
    border-radius: ${({ theme }) => theme.gridUnit}px;
  }
`;

const StyledDivider = styled(Divider)`
  margin: ${({ theme }) => theme.gridUnit * 4}px 0;
`;

const Footer = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  padding: 0 ${({ theme }) => theme.gridUnit * 4}px;
  padding-bottom: ${({ theme }) => theme.gridUnit * 4}px;
`;

const StyledSortButton = styled.button<{ disabled?: boolean }>`
  border: none;
  background: none;
  padding: 0;
  display: flex;
  align-items: center;
  position: relative;
  top: ${({ theme }) => theme.gridUnit / 2}px;
  cursor: ${({ disabled }) => (disabled ? 'not-allowed' : 'pointer')};
  opacity: ${({ disabled }) => (disabled ? 0.3 : 1)};
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  line-height: 1;
  transition: color 0.2s;
  &:focus {
    outline: none;
  }
  &:hover {
    color: ${({ theme, disabled }) =>
      disabled ? theme.colors.grayscale.dark1 : theme.colors.primary.base};
  }
`;

const SortPopoverInner = forwardRef<SortPopoverHandle, SortPopoverProps>(
  ({ disabled = false, onApply }, ref) => {
    const [opened, setOpened] = useState(false);
    const [data, setData] = useState<SortData>(getDefaultSortData);

    const { marketDictOptions, periodDictOptions } = useMarketPeriodOptions();

    const {
      orders: { selectedValue: selectedOrder },
      companies: { selectedValue: selectedCompany },
    } = useSelector((state: RootState) => state.orders);
    const user = useSelector((state: RootState) => state.user);
    const dashboardId = useSelector<any, number>(
      ({ dashboardInfo }) => dashboardInfo?.id,
    );

    const storageKeys = {
      userId: user?.userId as number,
      dashboardId,
      orderId: selectedOrder?.id as number,
      companyId: selectedCompany?.id as number,
    };
    const contextId = `${storageKeys.userId}|${storageKeys.dashboardId}|${storageKeys.orderId}|${storageKeys.companyId}`;
    const restoredContextRef = useRef<string | null>(null);
    const snapshotRef = useRef<SortData | null>(null);

    // читаем все факты из redux
    const factsByOrder = useSelector(
      state => state.customizeOptions.factsByOrder,
    );

    // базовые факты с name_rating, отсортированные по display_order_rating
    const measures: ObjectRawOption[] = useMemo(
      () => prepareRatingFacts(Array.isArray(factsByOrder) ? factsByOrder : []),
      [factsByOrder], // следим за изменением factsByOrder
    );

    const markets = useMemo(
      () =>
        prepareTreeItems(
          Array.isArray(marketDictOptions) ? marketDictOptions : [],
        ),
      [marketDictOptions],
    );

    const periods: RawOption[] = useMemo(
      () =>
        Array.isArray(periodDictOptions)
          ? periodDictOptions
              .filter((o: any) => o.available !== false)
              .map(opt => ({ label: opt.label, value: opt.value }))
          : [],
      [periodDictOptions],
    );

    useEffect(() => {
      const { userId, dashboardId: dId, orderId, companyId } = storageKeys;
      if (!userId || !dId || !orderId || !companyId) {
        return;
      }
      setData(
        getSortFromStorage(userId, dId, orderId, companyId) ??
          getDefaultSortData(),
      );
      restoredContextRef.current = contextId;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [contextId]);

    // подставляем первый доступный факт, если выбранного нет в списке
    useEffect(() => {
      if (!measures.length) {
        return;
      }
      setData(
        (
          prev, // считаем новое значение на основе предыдущего
        ) =>
          measures.some(m => m.value === prev.measure) // если среди выбранный факт m.value есть среди measures
            ? prev
            : { ...prev, measure: String(measures[0].value) }, // если нет, подставляем первый доступный
      );
    }, [measures]); // следим за измненением measures, чтобы перерисоваться

    useEffect(() => {
      const periodKey = (periods[0] as any)?.value;
      const marketKey = (markets[0] as any)?.value;
      if (!periodKey && !marketKey) {
        return;
      }
      setData(prev =>
        prev.periodKey || prev.marketKey
          ? prev
          : { ...prev, periodKey, marketKey },
      );
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [periods, markets]);

    useEffect(() => {
      if (restoredContextRef.current !== contextId) {
        return;
      }
      const { userId, dashboardId: dId, orderId, companyId } = storageKeys;
      saveSort(data, userId, dId, orderId, companyId);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data, contextId]);

    useEffect(() => {
      if (disabled) setOpened(false);
    }, [disabled]);

    const handleAlphabetToggle = (checked: boolean) =>
      setData(prev => ({
        ...prev,
        byAlphabet: checked,
        direction: checked ? 'asc' : 'desc',
      }));

    const handleOpen = () => {
      if (disabled) {
        return;
      }
      snapshotRef.current = data;
      setOpened(true);
    };

    const handleCancel = () => {
      if (snapshotRef.current) {
        setData(snapshotRef.current);
      }
      setOpened(false);
    };

    const handleApply = () => {
      setOpened(false);
      onApply?.(data);
    };

    // Lets the constructor modal route Esc here (closing the popover instead of
    // the whole modal); closing this way discards the edits, same as Cancel.
    useImperativeHandle(ref, () => ({
      isOpen: () => opened,
      close: handleCancel,
    }));

    const renderSelector = ({
      addOpts,
      isDisabled,
      key,
      opts,
      searchable = false,
      width = SELECT_WIDTH,
    }: {
      key: keyof SortData;
      opts: RawOption[];
      addOpts?: any;
      isDisabled?: boolean;
      searchable?: boolean;
      width?: number;
    }) => (
      <StyledSelect
        showSearch={searchable}
        filterOption={searchable}
        optionFilterProp={searchable ? 'children' : undefined}
        size="small"
        disabled={isDisabled}
        dropdownStyle={{ maxWidth: 400 }}
        dropdownMatchSelectWidth={false}
        style={{ width }}
        value={data[key]}
        onChange={v => setData(prev => ({ ...prev, [key]: v }))}
        {...(addOpts || {})}
      >
        {prepareOptionsForSelector(opts)}
      </StyledSelect>
    );

    const canApply =
      data.byAlphabet || Boolean(data.marketKey && data.periodKey);

    return (
      <AntdDropdown
        placement="bottomRight"
        visible={opened}
        arrow
        disabled={disabled}
        overlay={
          opened ? (
            <AntdCard
              title={
                <Header>
                  {t('Sort products')}
                  <StyledCloseIcon iconSize="l" onClick={handleCancel} />
                </Header>
              }
            >
              <Body>
                <Row>
                  <Label disabled={data.byAlphabet}>{t('by measure')}</Label>
                  {renderSelector({
                    key: 'measure',
                    opts: measures,
                    isDisabled: data.byAlphabet,
                  })}
                </Row>
                <Row>
                  <Label disabled={data.byAlphabet}>{t('on market')}</Label>
                  {renderSelector({
                    key: 'marketKey',
                    opts: markets,
                    searchable: true,
                    isDisabled: data.byAlphabet,
                  })}
                </Row>
                <Row>
                  <Label disabled={data.byAlphabet}>{t('of period')}</Label>
                  {renderSelector({
                    key: 'periodKey',
                    opts: periods,
                    isDisabled: data.byAlphabet,
                  })}
                </Row>
                <Row>
                  <ToggleGroup>
                    <Label>{t('by alphabet')}</Label>
                    <Switch
                      size="small"
                      checked={data.byAlphabet}
                      onChange={handleAlphabetToggle}
                    />
                  </ToggleGroup>
                  {renderSelector({
                    key: 'direction',
                    opts: DIRECTION_OPTS,
                    width: DIRECTION_SELECT_WIDTH,
                  })}
                </Row>
              </Body>
              <StyledDivider />
              <Footer>
                <Button buttonStyle="secondary" onClick={handleCancel}>
                  {t('Cancel')}
                </Button>
                <Button
                  buttonStyle="primary"
                  disabled={!canApply}
                  onClick={handleApply}
                >
                  {t('Apply')}
                </Button>
              </Footer>
            </AntdCard>
          ) : (
            <></>
          )
        }
      >
        <Tooltip title={t('Sort')}>
          <StyledSortButton
            onClick={opened ? handleCancel : handleOpen}
            disabled={disabled}
            aria-label="SortSelection"
          >
            <Icons.SortAscendingOutlined iconSize="xl" />
          </StyledSortButton>
        </Tooltip>
      </AntdDropdown>
    );
  },
);

export const SortPopover = memo(SortPopoverInner);
