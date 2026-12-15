import { styled, t } from '@superset-ui/core';
import React, { memo, useMemo } from 'react';
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Select } from 'src/components';
import Checkbox from 'src/components/Checkbox';
import { InputNumber } from 'src/components/Input';
import {
  CustomChartSetting,
  setChartSetting,
  setFactFilterDisabled,
  setTempOthersEnabled,
  setShowLastNLevel,
  setTempAdditionalProductLevels,
  toggleOnltChartFlag,
  setTempAdditionalSoftChars,
} from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import Button from 'src/components/Button';
import { setChangesFlag } from 'src/dashboard/features/facts/factsSlice';
import { PanelWithTooltip } from '../../components/PanelWithTooltip';
import { SupersetClient } from '@superset-ui/core';
import { useScrollbarWidth } from '../../SelectorsBar/hooks/useScrollBarWidth';

interface CustomizeControlsBodyProps {
  className?: string;
  toggleFactFilterBar: () => void;
}

const SelectorHeader = styled.div`
  display: flex;
  gap: 5px;
  align-items: center;
  font-weight: 600;
`;
const CheckboxDiv = styled.div`
  display: flex;
  gap: 5px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
`;

const SelectorTip = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
`;
const StyledDiv = styled.div`
  margin-bottom: ${({ theme }) => theme.gridUnit * 3}px;
`;

const StyledDivBlock = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit * 6}px;
`;
const StyledDivBlockSmall = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit}px;
`;

const StyledTitleBoldSpan = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: bold;
  color: ${({ theme }) => theme.colors.primary.dark2};
`;

export const CustomizeControlsBody = memo(
  ({ className, toggleFactFilterBar }: CustomizeControlsBodyProps) => {
    const dispatch = useDispatch();

    const scrollRef = useScrollbarWidth();

    const customizeOptions = useSelector(
      (state: RootState) => state.customizeOptions.tempLastNOptions,
    );
    const { tempFilters, useFilters, filtersDisabled } = useSelector(
      (state: any) => state.customizeOptions.factFilters,
    );
    const bubbleCharts = useSelector((state: RootState) =>
      state.customizeOptions.tempCustomChartSettings.filter(
        (s: CustomChartSetting) => s.vizType?.includes('bubble-custom'),
      ),
    );

    const { slices } = useSelector((state: RootState) => state.sliceEntities);

    const tempAdditionalProductLevels = useSelector(
      (state: RootState) =>
        state.customizeOptions.tempAdditionalProductLevels ?? [],
    );

    const availableHierarchies = useSelector((state: RootState) => {
      const hierarchies =
        state.selectors?.selectors?.product?.availableHierarchies ?? [];

      // собираем hier_num только из продуктов advanced/dynamic режима
      const activeIds = new Set<string | number>();
      [
        state.selectors?.selectors?.product?.selectedOptions,
        state.selectors?.selectors?.productAll?.selectedOptions,
      ].forEach(opts => {
        const arr = Array.isArray(opts) ? opts : opts ? [opts] : [];
        arr.forEach((opt: any) => {
          const items =
            opt?.productMode === 'dynamic'
              ? opt.dynamicData?.items ?? []
              : [opt];
          items.forEach((item: any) => {
            if (
              item?.hierarchyId != null &&
              (item?.productMode === 'advanced' ||
                item?.productMode === 'dynamic')
            ) {
              activeIds.add(item.hierarchyId);
            }
          });
        });
      });

      return hierarchies
        .filter((h: any) => activeIds.has(h.value))
        .map((h: any) => ({
          value: h.value,
          label: h.label,
          items: (h.items || [])
            .slice(1)
            .filter((level: string) => level && level !== 'ITEM'),
        }))
        .filter(h => h.items.length > 0);
    });
    // выбранные пользователем плавающие характеристики
    const tempAdditionalSoftChars = useSelector(
      (state: RootState) =>
        state.customizeOptions.tempAdditionalSoftChars ?? [],
    );

    // берем текущий order
    const {
      orders: { selectedValue: selectedOrder },
    } = useSelector((state: RootState) => state.orders);

    // значения селекторов, чтобы получить prod_tags из них
    const selectors = useSelector(
      (state: RootState) => state.selectors?.selectors ?? {},
    );

    // prod_tag выбранных продуктов — /chars/ фильтрует характеристики по ним
    const prodTags = useMemo(() => {
      const allSelected = [
        ...(Array.isArray(selectors.product?.selectedOptions)
          ? selectors.product.selectedOptions
          : selectors.product?.selectedOptions
            ? [selectors.product.selectedOptions]
            : []),
        ...(Array.isArray(selectors.productAll?.selectedOptions)
          ? selectors.productAll.selectedOptions
          : selectors.productAll?.selectedOptions
            ? [selectors.productAll.selectedOptions]
            : []),
      ];
      return allSelected
        .flatMap((opt: any) =>
          opt?.productMode === 'dynamic' &&
          Array.isArray(opt.dynamicData?.items)
            ? opt.dynamicData.items
            : [opt],
        )
        .filter(
          (opt: any) =>
            opt?.value &&
            opt?.hierarchyId != null &&
            (opt?.productMode === 'advanced' || opt?.productMode === 'dynamic'),
        )
        .map((opt: any) => String(opt.value));
    }, [selectors.product, selectors.productAll]);

    // список доступных характеристик с бэка
    const [availableSoftChars, setAvailableSoftChars] = useState<string[]>([]);

    // конвертируем массив прод тегов в строку
    const prodTagsKey = JSON.stringify(prodTags);

    // делаем запрос на /chars/ api
    useEffect(() => {
      if (!selectedOrder || prodTags.length === 0) {
        setAvailableSoftChars([]);
        return;
      }
      SupersetClient.post({
        endpoint: '/api/v1/chart/chars/',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rls_restriction: { column: 'order_id', value: selectedOrder.value },
          prod_tags: prodTags,
        }),
      })
        .then(({ json }) => setAvailableSoftChars(Object.keys(json ?? {})))
        .catch(() => setAvailableSoftChars([]));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedOrder, prodTagsKey]);

    const hasChartWithProductAttributeColumns = useSelector(
      (state: RootState) =>
        Object.values(state.charts || {}).some(
          (chart: any) =>
            chart?.form_data?.show_product_attribute_columns === true,
        ),
    );

    const charts = useSelector((state: RootState) => state.charts);
    const tempOthersEnabled = useSelector(
      (state: RootState) => state.customizeOptions.tempOthersEnabled !== false,
    );
    const hasChartWithOthers = useMemo(
      () =>
        Object.values(charts || {}).some(
          (chart: any) => chart?.form_data?.addOthersInResult,
        ),
      [charts],
    );

    const typeOptions: Array<{
      value: typeof customizeOptions.constructorLevel.type;
      label: string;
    }> = [
      { value: 'custom', label: t('Last N') },
      { value: 'full', label: t('Full name') },
      { value: 'short', label: t('Short name') },
    ];

    const formBlock = (
      key: Exclude<keyof typeof customizeOptions, 'isChartsLevelOnly'>,
      opt: typeof customizeOptions.constructorLevel,
      name: string,
    ) => (
      <StyledDiv>
        <Select
          value={opt.type}
          header={
            <>
              <SelectorHeader>{t(name)}</SelectorHeader>
              <SelectorTip>{t('Choose view type')}</SelectorTip>
            </>
          }
          onChange={v =>
            dispatch(
              setShowLastNLevel({
                key,
                type: v as any,
                customLevel: v === 'custom' ? 3 : undefined,
              }),
            )
          }
          options={typeOptions}
          placeholder={t('Select a field')}
          allowClear
        />
        {opt.type === 'custom' && (
          <>
            <SelectorTip>{t('N levels')}</SelectorTip>
            <InputNumber
              min={1}
              max={10}
              value={opt.customLevel}
              onChange={v => {
                dispatch(
                  setShowLastNLevel({
                    key,
                    type: opt.type,
                    customLevel: v ? +v : undefined,
                  }),
                );
                // setTimeout(() => {
                //   chartsIds.forEach(id =>
                //     dispatch(renderTriggered(new Date().getTime(), id)),
                //   );

                //   chartsIds.forEach(id => dispatch(triggerQuery(true, id)));
                //   chartsIds.forEach(id =>
                //     dispatch(refreshChart(id, false, dashboardId)),
                //   );
                // }, 1000);
              }}
              placeholder={t('Select level')}
            />
          </>
        )}
      </StyledDiv>
    );

    return (
      <div ref={scrollRef}>
        <StyledDiv>
          <PanelWithTooltip
            tooltip={{
              title: t(
                'Customize product title by selecting custom product level, full or short title on charts, constructor and selector',
              ),
            }}
          >
            <StyledTitleBoldSpan>
              {t('Product title settings')}
            </StyledTitleBoldSpan>
          </PanelWithTooltip>
        </StyledDiv>

        {formBlock('chartLevel', customizeOptions.chartLevel, 'Charts')}
        <CheckboxDiv>
          <Checkbox
            checked={customizeOptions.isChartsLevelOnly}
            onChange={() => dispatch(toggleOnltChartFlag())}
          />
          {t('Use for all zones')}
        </CheckboxDiv>
        {!customizeOptions.isChartsLevelOnly && (
          <>
            {formBlock(
              'selectorLevel',
              customizeOptions.selectorLevel,
              'Selectors',
            )}
            {formBlock(
              'constructorLevel',
              customizeOptions.constructorLevel,
              'Constructor',
            )}
          </>
        )}
        {hasChartWithOthers && (
          <StyledDivBlock>
            <StyledDiv>
              <PanelWithTooltip
                tooltip={{
                  title: t(
                    'Turn Others on or off at once for every chart on this dashboard where it is configured',
                  ),
                }}
              >
                <StyledTitleBoldSpan>{t('Others')}</StyledTitleBoldSpan>
              </PanelWithTooltip>
            </StyledDiv>
            <CheckboxDiv>
              <Checkbox
                checked={tempOthersEnabled}
                onChange={() =>
                  dispatch(setTempOthersEnabled(!tempOthersEnabled))
                }
              />
              {t('Show Others')}
            </CheckboxDiv>
          </StyledDivBlock>
        )}
        {useFilters && (
          <>
            <StyledDiv>
              <PanelWithTooltip
                tooltip={{
                  title: t(
                    'You can filter products by selecting fact filters options',
                  ),
                }}
              >
                <StyledTitleBoldSpan>
                  {t('Fact Filters settings')}
                </StyledTitleBoldSpan>
              </PanelWithTooltip>
            </StyledDiv>
            <StyledDivBlockSmall>
              <CheckboxDiv>
                <Checkbox
                  checked={filtersDisabled}
                  onChange={() => {
                    dispatch(setChangesFlag(true));
                    dispatch(setFactFilterDisabled(!filtersDisabled));
                  }}
                />
                {t('Disable filters')}
              </CheckboxDiv>
            </StyledDivBlockSmall>
            <StyledDivBlockSmall>
              {/* <Popover
              content={<FactFilterOptions />}
              trigger="click"
              placement="right"
            > */}
              <Button
                onClick={() => toggleFactFilterBar()}
                style={{ width: '100%' }}
              >
                {t('Selected Filters')}
                {tempFilters.length > 0 && ` (${tempFilters.length})`}
              </Button>
              {/* </Popover> */}
            </StyledDivBlockSmall>
          </>
        )}

        {hasChartWithProductAttributeColumns &&
          availableHierarchies.length > 0 && (
            <StyledDivBlock>
              <StyledDiv>
                <StyledTitleBoldSpan>
                  {t('Product attribute columns')}
                </StyledTitleBoldSpan>
              </StyledDiv>
              <StyledDiv>
                <Select
                  mode="multiple"
                  header={
                    <SelectorTip>{t('Select characteristics')}</SelectorTip>
                  }
                  value={[
                    ...tempAdditionalProductLevels,
                    ...tempAdditionalSoftChars,
                  ]}
                  onChange={(newValues: string[]) => {
                    dispatch(
                      setTempAdditionalProductLevels(
                        newValues.filter(v => !availableSoftChars.includes(v)),
                      ),
                    ); // оставляем prod levels
                    dispatch(
                      setTempAdditionalSoftChars(
                        newValues.filter(v => availableSoftChars.includes(v)),
                      ),
                    ); // оставляем soft_char
                  }}
                  options={[
                    ...Array.from(
                      new Set(availableHierarchies.flatMap(h => h.items)),
                    ),
                    ...availableSoftChars,
                  ].map(l => ({ value: l, label: l }))}
                  placeholder={t('Select characteristics')}
                />
              </StyledDiv>
            </StyledDivBlock>
          )}

        <StyledDivBlock>
          {bubbleCharts.map((chart: CustomChartSetting) => (
            <div key={chart.sliceId}>
              <StyledDivBlockSmall>
                <StyledTitleBoldSpan>
                  {slices?.[chart.sliceId]?.slice_name ||
                    t('Bubble chart settings')}
                </StyledTitleBoldSpan>
              </StyledDivBlockSmall>
              <StyledDivBlockSmall>
                <SelectorTip>{t('Max bubble size')}</SelectorTip>
                <Select
                  allowNewOptions
                  value={chart.maxBubbleSize ?? 25}
                  onChange={(v: number) =>
                    dispatch(
                      setChartSetting({
                        sliceId: chart.sliceId,
                        vizType: chart.vizType,
                        settings: { maxBubbleSize: Number(v) },
                      }),
                    )
                  }
                  options={[5, 10, 15, 25, 50, 75, 100].map(v => ({
                    value: v,
                    label: String(v),
                  }))}
                />
              </StyledDivBlockSmall>

              <StyledDivBlockSmall>
                <SelectorTip>{t('Total bubble limit')}</SelectorTip>
                <Select
                  allowNewOptions
                  value={chart.rowLimit ?? 50}
                  onChange={(v: number) =>
                    dispatch(
                      setChartSetting({
                        sliceId: chart.sliceId,
                        vizType: chart.vizType,
                        settings: { rowLimit: Number(v) },
                      }),
                    )
                  }
                  options={[5, 10, 25, 50, 100, 250, 500].map(v => ({
                    value: v,
                    label: String(v),
                  }))}
                />
              </StyledDivBlockSmall>
            </div>
          ))}
        </StyledDivBlock>
      </div>
    );
  },
);
