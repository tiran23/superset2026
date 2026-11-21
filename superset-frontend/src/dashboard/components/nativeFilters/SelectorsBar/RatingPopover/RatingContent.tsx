import { css, formatFulldesc, styled, t, useTheme } from '@superset-ui/core';
import React, { useEffect, useMemo, useState, memo } from 'react';
import { AntdCheckbox, AntdSelect, Divider, List } from 'src/components';
import Button from 'src/components/Button';
import useEffectEvent from 'src/hooks/useEffectEvent';
import Icons from 'src/components/Icons';
import Loading from 'src/components/Loading';
import { useSelector } from 'react-redux';
import { COUNT_OPTS, QALITY_OPTS } from './const';
import {
  prepareTreeItems,
  prepareOptionsForSelector,
  prepareRatingFacts,
} from './utils';
import { RatingData, RawOption } from './types';
import DynamicSelectionLink from '../SelectorModals/ProductModal/ProductConstructorModal/ui/DynamicSelectionModal/DynamicSelectionLink';

interface RatingContentProps {
  className?: string;
  onSubmitHandler?: (selected: any[]) => void;
  chosenItems: any[];
  selectionItems: any;
  mode: 'basic' | 'advanced';
  isEditMode?: boolean;
  onSaveRatingEdit?: (
    data: RatingData,
    dataLabels: {
      marketLabel: string;
      periodLabel: string;
      measureLabel: string;
    },
  ) => void;
  handleAddDynamicRating: (
    name: string,
    data: RatingData,
    dataLabels: {
      marketLabel: string;
      periodLabel: string;
      measureLabel: string;
    },
    selectionItems: any,
    mode: 'basic' | 'advanced',
    ratedProducts: any[],
  ) => boolean;
  // lifted to RatingPopover so state survives popover close/reopen
  data: RatingData;
  setData: React.Dispatch<React.SetStateAction<RatingData>>;
  customCount: number | undefined;
  setCustomCount: React.Dispatch<React.SetStateAction<number | undefined>>;
  lastLoadedParams: {
    data: RatingData;
    chosenItems: any[];
    selectionItems: any;
    mode: 'basic' | 'advanced';
  } | null;
  setLastLoadedParams: React.Dispatch<
    React.SetStateAction<{
      data: RatingData;
      chosenItems: any[];
      selectionItems: any;
      mode: 'basic' | 'advanced';
    } | null>
  >;
  ratedProducts: any[];
  checkProduct: (key?: string) => void;
  isAdded: (product: any) => boolean;
  loadAndSetProducts: (
    o: RatingData,
    chosenItems: any[],
    selectionItems: any,
    mode: 'basic' | 'advanced',
  ) => void;
  loading: boolean;
  avaliableCount: number;
  marketDictOptions: any[];
  periodDictOptions: any[];
  hideAddDynamic?: boolean;
  unlimited?: boolean;
}

const FlexDiv = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  align-items: center;
  justify-content: space-between;
  margin-top: ${({ theme }) => theme.gridUnit * 2}px;
  padding: ${({ theme }) => theme.gridUnit * 2}px
    ${({ theme }) => theme.gridUnit * 4}px;
`;

const FlexEndDiv = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;

  padding: ${({ theme }) => theme.gridUnit * 2}px
    ${({ theme }) => theme.gridUnit * 4}px;
`;
const Footer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  align-items: center;
  justify-content: flex-end;
  padding: 0 ${({ theme }) => theme.gridUnit * 4}px;
  padding-bottom: ${({ theme }) => theme.gridUnit * 4}px;
`;

const InfoDiv = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  text-transform: uppercase;
  color: ${({ theme }) => theme.colors.grayscale.light2};
`;
const InfoCountDiv = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;

  //   color: ${({ theme }) => theme.colors.grayscale.base};
`;

const StyledDivider = styled(Divider)`
  margin: ${({ theme }) => theme.gridUnit * 4}px 0;
`;

const StyledSelect = styled(AntdSelect)`
  && .ant-select-selector {
    border-radius: ${({ theme }) => theme.gridUnit}px;
  }
`;

const ButtonContainer = styled.div`
  display: flex;
  align-items: center;
`;

export const RatingContent = memo((props: RatingContentProps) => {
  const {
    onSubmitHandler = () => {},
    chosenItems,
    selectionItems,
    mode,
    isEditMode = false,
    onSaveRatingEdit,
    handleAddDynamicRating,
    data,
    setData,
    customCount,
    setCustomCount,
    lastLoadedParams,
    setLastLoadedParams,
    ratedProducts,
    checkProduct,
    isAdded,
    loadAndSetProducts,
    loading,
    avaliableCount,
    marketDictOptions,
    periodDictOptions,
    hideAddDynamic = false,
    unlimited = false,
  } = props;
  const theme = useTheme();

  const [expanded, setExpanded] = useState(false);

  const MAX_COUNT = Number(localStorage.getItem('rating_max_count')) || 10000;

  const ToggleIcon = expanded
    ? Icons.FullscreenExitOutlined
    : Icons.FullscreenOutlined;

  const markets = useMemo(
    () =>
      prepareTreeItems(
        Array.isArray(marketDictOptions) ? marketDictOptions : [],
      ),
    [marketDictOptions],
  );

  const { constructorLevel } = useSelector(
    state => state.customizeOptions.lastNOptions,
  );

  const factsByOrder = useSelector(
    state => state.customizeOptions.factsByOrder,
  );

  const measures = useMemo(
    () => prepareRatingFacts(Array.isArray(factsByOrder) ? factsByOrder : []),
    [factsByOrder],
  );

  const formatTitle = (value: any) => formatFulldesc(value, constructorLevel);

  const periods: RawOption[] = useMemo(
    () =>
      Array.isArray(periodDictOptions)
        ? periodDictOptions
            .filter((o: any) => o.available !== false)
            .map(opt => ({ label: opt.label, value: opt.value }))
        : [],
    [periodDictOptions],
  );

  // Уже добавленные в выборку продукты не участвуют в счётчике и отправке
  const availableProducts = ratedProducts.filter(p => !isAdded(p));
  const selectedCount = availableProducts.filter(p => p.checked).length;

  const submitHandler = () => {
    onSubmitHandler(availableProducts.filter(p => p.checked));
  };

  const renderSelector = ({
    addOpts,
    searchable = false,
    key,
    opts,
  }: {
    key: keyof RatingData;
    opts: RawOption[];
    searchable?: boolean;
    addOpts?: any;
  }) => (
    <StyledSelect
      showSearch={searchable}
      filterOption={searchable}
      optionFilterProp={searchable ? 'children' : undefined}
      size="small"
      dropdownStyle={{
        maxWidth: 400,
      }}
      dropdownMatchSelectWidth={false}
      style={{ width: 200 }}
      value={data[key]}
      onChange={v => setData(prev => ({ ...prev, [key]: v }))}
      {...(addOpts || {})}
    >
      {prepareOptionsForSelector(opts)}
    </StyledSelect>
  );

  const toggleExpand = useEffectEvent(() => {
    setExpanded(!expanded);
  });

  useEffect(() => {
    const periodKey = periods[0]?.value || undefined;
    const marketKey = markets[0]?.value || undefined;
    if (!periodKey && !marketKey) {
      return;
    }
    if (!data.periodKey && !data.marketKey) {
      setData(p => ({ ...p, periodKey, marketKey }));
    }
  }, [periods, markets]);

  useEffect(() => {
    if (!measures.length) {
      return;
    }
    setData(p =>
      p.measure ? p : { ...p, measure: String(measures[0].value) },
    );
  }, [measures]);

  return (
    <div
      style={{
        width: expanded ? '100vw' : '730px',
        height: expanded ? '100vh' : '100%',
      }}
    >
      <FlexDiv style={{ gap: 0, padding: 0, marginTop: 8 }}>
        <FlexDiv>
          <span style={{ width: 97 }}>{t('show')}</span>
          {renderSelector({
            key: 'quality',
            opts: QALITY_OPTS,
            addOpts: {
              style: { width: 130 },
            },
          })}

          {renderSelector({
            key: 'count',
            opts: customCount ? [...COUNT_OPTS, customCount] : COUNT_OPTS,
            searchable: true,
            addOpts: {
              style: { width: 80 },
              showArrow: true,
              onSelect: () => {
                setCustomCount(undefined);
              },
              onSearch: (v: any) => {
                if (!isNaN(parseInt(v))) {
                  const value = parseInt(v);
                  !COUNT_OPTS.includes(value) &&
                    value <= MAX_COUNT &&
                    setCustomCount(value);
                }
              },
            },
          })}

          <span style={{ width: 110 }}>{t('by measure')}</span>
          {renderSelector({
            key: 'measure',
            opts: measures,
            addOpts: {
              style: { width: 218 },
            },
          })}
        </FlexDiv>
        <FlexDiv>
          <span style={{ width: 97 }}>{t('on market')}</span>

          {renderSelector({
            key: 'marketKey',
            opts: markets,
            searchable: true,
            addOpts: {
              style: { width: 222 },
            },
          })}
          <span style={{ width: 110 }}>{t('of period')}</span>
          {renderSelector({
            key: 'periodKey',
            opts: periods,
            addOpts: {
              style: { width: 218 },
            },
          })}
        </FlexDiv>{' '}
      </FlexDiv>
      <FlexEndDiv>
        <Button
          buttonStyle="primary"
          loading={loading}
          disabled={!data.marketKey || !data.periodKey || loading}
          onClick={async () => {
            await loadAndSetProducts(data, chosenItems, selectionItems, mode);
            setLastLoadedParams({ data, chosenItems, selectionItems, mode });
          }}
        >
          {t('Search')}
        </Button>
      </FlexEndDiv>
      <FlexDiv style={{ justifyContent: 'normal' }}>
        {Boolean(ratedProducts.length) && !loading && (
          <AntdCheckbox
            onClick={() => checkProduct()}
            disabled={!availableProducts.length}
            checked={
              availableProducts.length > 0 &&
              availableProducts.length === selectedCount
            }
            indeterminate={
              availableProducts.length !== selectedCount && selectedCount > 0
            }
          />
        )}

        <InfoCountDiv>
          {t('selected')} {selectedCount}
          {!unlimited && (
            <>
              {' '}
              {t('of')} {avaliableCount} {t('available products')}
            </>
          )}
        </InfoCountDiv>
      </FlexDiv>
      <StyledDivider />

      <List
        style={{
          height: expanded ? 'calc(100vh - 310px)' : '190px',
          overflowY: 'scroll',
        }}
      >
        {loading ? (
          <div style={{ height: '200px' }}>
            <Loading />
          </div>
        ) : ratedProducts.length ? (
          <>
            {ratedProducts.map(p => (
              <FlexDiv
                style={{
                  justifyContent: 'normal',
                  flexWrap: 'nowrap',
                  marginTop: 0,
                }}
              >
                <AntdCheckbox
                  checked={isAdded(p) || p.checked}
                  disabled={isAdded(p)}
                  onClick={() => checkProduct(p.key)}
                />
                <div key={p.key}>{formatTitle(p.title)}</div>
              </FlexDiv>
            ))}
          </>
        ) : (
          <InfoDiv>{t('No items selected')}</InfoDiv>
        )}
      </List>
      <StyledDivider />
      <Footer>
        <ButtonContainer>
          {isEditMode ? (
            <Button
              disabled={!ratedProducts.length || loading}
              buttonStyle="primary"
              onClick={() => {
                const dataLabels = {
                  marketLabel:
                    markets.find(el => el.value === data.marketKey)?.label ||
                    '',
                  periodLabel:
                    periods.find(el => el.value === data.periodKey)?.label ||
                    '',
                  measureLabel:
                    measures.find(el => el.value === data.measure)?.label || '',
                };
                onSaveRatingEdit?.(data, dataLabels);
              }}
            >
              {t('Save')}
            </Button>
          ) : (
            <>
              {!hideAddDynamic && (
                <DynamicSelectionLink
                  type="rating"
                  onSave={name =>
                    handleAddDynamicRating(
                      name,
                      data,
                      {
                        marketLabel:
                          markets.find(el => el.value === data.marketKey)
                            ?.label || '',
                        periodLabel:
                          periods.find(el => el.value === data.periodKey)
                            ?.label || '',
                        measureLabel:
                          measures.find(el => el.value === data.measure)
                            ?.label || '',
                      },
                      selectionItems,
                      mode,
                      ratedProducts,
                    )
                  }
                  disabled={
                    avaliableCount < 1 ||
                    !data.marketKey ||
                    !data.periodKey ||
                    !ratedProducts.length ||
                    loading ||
                    (ratedProducts.length > 0 &&
                      lastLoadedParams !== null &&
                      JSON.stringify({
                        data,
                        chosenItems,
                        selectionItems,
                        mode,
                      }) !== JSON.stringify(lastLoadedParams))
                  }
                >
                  {t('Select dynamically')}
                </DynamicSelectionLink>
              )}
              <Button
                disabled={!ratedProducts.length || loading}
                buttonStyle="primary"
                onClick={submitHandler}
                style={{ marginLeft: theme.gridUnit }}
              >
                {t('Select')}
              </Button>
            </>
          )}
        </ButtonContainer>
        <ToggleIcon
          iconSize="l"
          iconColor={theme.colors.grayscale.dark2}
          onClick={toggleExpand}
        />
      </Footer>
    </div>
  );
});
