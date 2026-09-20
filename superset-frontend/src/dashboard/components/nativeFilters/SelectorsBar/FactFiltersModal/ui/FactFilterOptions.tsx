import { css, styled, t } from '@superset-ui/core';
import {
  Comparator,
  MultipleValueComparators,
} from 'packages/superset-ui-chart-controls/src/types';
import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import Button from 'src/components/Button';
import {
  ExternalCode,
  FactFilter,
  setFactTempFilter,
} from 'src/dashboard/reducers/customizeSlice';
import { RootState } from 'src/dashboard/types';
import { theme } from 'src/preamble';
import Icons from 'src/components/Icons';
import { Select } from 'src/components';
import { Input } from 'src/components/Input';

const { DeleteOutlined, PlusOutlined } = Icons;

const OPERATOR_OPTIONS = [
  { value: Comparator.None, label: t('None') },
  { value: Comparator.GreaterThan, label: '>' },
  { value: Comparator.LessThan, label: '<' },
  { value: Comparator.GreaterOrEqual, label: '≥' },
  { value: Comparator.LessOrEqual, label: '≤' },
  { value: Comparator.Equal, label: '=' },
  { value: Comparator.NotEqual, label: '≠' },
  { value: Comparator.Between, label: '< x <' },
  { value: Comparator.BetweenOrEqual, label: '≤ x ≤' },
  { value: Comparator.BetweenOrLeftEqual, label: '≤ x <' },
  { value: Comparator.BetweenOrRightEqual, label: '< x ≤' },
];

const PERIOD_OPTIONS = [
  {
    label: t('period'),
    value: 'period',
  },
  {
    label: t('comparison period'),
    value: 'comparison',
  },
  {
    label: t('comparison period - 1'),
    value: 'comparison_prev',
  },
];

const CONDITION_OPTIONS = [
  {
    label: t('And'),
    value: 'and',
  },
  {
    label: t('Or'),
    value: 'or',
  },
];

const FlexDiv = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: ${({ theme }) => theme.gridUnit}px;
  margin-bottom: ${({ theme }) => theme.gridUnit}px;
`;

const StyledLabel = styled.div`
  font-weight: bold;
  margin-right: ${({ theme }) => theme.gridUnit}px;
  width: 60px;
`;

const SelectContainer = styled.div`
  width: 175px;
`;
const ConditionContainer = styled.div`
  width: 80px;
`;
const ValueContainer = styled.div`
  width: 120px;
`;

export const FactFilterOptions = () => {
  const { market, marketAll } = useSelector(
    (state: RootState) => state.selectors.selectors,
  );
  const { factFilters } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const { tempFilters, filtersSettings } = factFilters;
  const dispatch = useDispatch();

  const [selectedFact, setSelectedFact] = useState(
    filtersSettings[0]?.filtedFact?.[0]?.ext_code,
  );

  const [hasAllSelected, setHasAllSelected] = useState<number[]>([]);

  const selectedFactOption = filtersSettings.find(setting =>
    setting.filtedFact.some(code => code.ext_code === selectedFact),
  );

  const firstOptionId = tempFilters[0]?.id;

  const isOperatorMultiValue = (operator?: Comparator) =>
    operator && MultipleValueComparators.includes(operator);

  const handleValueChange = (
    valueName: keyof FactFilter['filterValue'],
    value: any,
    id: number,
  ) =>
    dispatch(
      setFactTempFilter(
        tempFilters.map(filter =>
          filter.id === id
            ? {
                ...filter,
                filterValue: { ...filter.filterValue, [valueName]: value },
              }
            : filter,
        ),
      ),
    );
  const handleChange = (valueName: keyof FactFilter, value: any, id: number) =>
    dispatch(
      setFactTempFilter(
        tempFilters.map(filter =>
          filter.id === id ? { ...filter, [valueName]: value } : filter,
        ),
      ),
    );

  const prepareOptionGroups = () => {
    const groups: any[] = [];
    const optionConditions = tempFilters
      .map(filter => filter.factCondition)
      .map((cond, index) => {
        if (cond === 'and' || index === 0) {
          groups.push(index);
        }
      });
    const groupedFilters = groups.map((group, index) => {
      const nextGroup = groups[index + 1];
      const groupElements = tempFilters.filter(
        (filter, index) =>
          index >= group && (nextGroup ? index < nextGroup : true),
      );

      const result = {
        name: `Group ${index + 1}`,
        groupElements,
      };
      return result;
    });
    return groupedFilters;
  };

  const optionGroups = prepareOptionGroups();

  const getElementOptions = (ext_code: string) => {
    const filterSetting = filtersSettings.find(setting =>
      setting.filtedFact.some(code => code.ext_code === ext_code),
    );
    if (!filterSetting) {
      return null;
    }
    const periodOptions =
      filterSetting.periodSelection === 'all'
        ? PERIOD_OPTIONS
        : PERIOD_OPTIONS.filter(
            option => option.value === filterSetting.periodSelection,
          );
    const factConditionOptions =
      filterSetting.factCondition === 'all'
        ? CONDITION_OPTIONS
        : CONDITION_OPTIONS.filter(
            option => option.value === filterSetting.factCondition,
          );
    const marketConditionOptions =
      filterSetting.marketCondition === 'all'
        ? CONDITION_OPTIONS
        : CONDITION_OPTIONS.filter(
            option => option.value === filterSetting.marketCondition,
          );
    const periodConditionOptions =
      filterSetting.periodCondition === 'all'
        ? CONDITION_OPTIONS
        : CONDITION_OPTIONS.filter(
            option => option.value === filterSetting.periodCondition,
          );

    const marketOptions =
      filterSetting.marketSelection === 'all'
        ? [
            ...new Set(
              [
                ...(market.isActive && Array.isArray(market.selectedOptions)
                  ? market.selectedOptions
                  : []),
                ...(marketAll.isActive && marketAll.selectedOptions
                  ? [marketAll.selectedOptions]
                  : []),
              ].filter(Boolean),
            ),
          ]
        : filterSetting.marketSelection === '100'
          ? [marketAll.isActive ? marketAll.selectedOptions : []].filter(
              Boolean,
            )
          : market.isActive
            ? market.selectedOptions
            : [];

    return {
      factConditionOptions,
      marketOptions,
      periodOptions,
      marketConditionOptions,
      periodConditionOptions,
    };
  };

  const renderGroup = (group: FactFilter[]) =>
    group.map((filter, index) => {
      const foundOptions = getElementOptions(filter.filtedFact.ext_code);

      if (!foundOptions) {
        return null;
      }

      const {
        factConditionOptions,
        marketOptions,
        periodOptions,
        marketConditionOptions,
        periodConditionOptions,
      } = foundOptions;

      const isMarketError = filter.selectedMarketTags.length === 0;
      const isPeriodError = filter.selectedPeriodTags.length === 0;

      return (
        <div
          key={filter.id}
          style={{
            marginTop: theme.gridUnit * 2,
            marginBottom: theme.gridUnit * 2,
            padding: theme.gridUnit * 2,
            border: `1px solid ${theme.colors.grayscale.light4}`,
            borderRadius: 5,
            backgroundColor: theme.colors.grayscale.light4,
          }}
        >
          <FlexDiv>
            <StyledLabel
              title={filter.filtedFact.sdesc_ru}
              style={{
                width: 150,
                textOverflow: 'ellipsis',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
              }}
            >
              {filter.filtedFact.sdesc_ru}
            </StyledLabel>

            {firstOptionId !== filter.id && (
              <ConditionContainer>
                <Select
                  options={factConditionOptions}
                  disabled={factConditionOptions.length <= 1}
                  value={filter.factCondition}
                  onChange={value => {
                    handleChange('factCondition', value, filter.id);
                  }}
                />
              </ConditionContainer>
            )}

            <Button
              icon={<DeleteOutlined style={{ fontSize: 14 }} />}
              style={{ marginLeft: 'auto', marginRight: 5 }}
              type="link"
              onClick={() => {
                dispatch(
                  setFactTempFilter(
                    tempFilters.filter(tf => tf.id !== filter.id),
                  ),
                );
              }}
            />
          </FlexDiv>
          <FlexDiv>
            <StyledLabel
              style={{
                color: isMarketError ? theme.colors.error.base : undefined,
              }}
            >
              {t('Market')}
            </StyledLabel>
            <SelectContainer>
              {marketOptions?.length === 1 ? (
                <span style={{ fontWeight: 'bold' }}>
                  {marketOptions?.[0]?.label}
                </span>
              ) : (
                <Select
                  dropdownMatchSelectWidth={false}
                  oneLine
                  options={marketOptions}
                  mode="multiple"
                  value={filter.selectedMarketTags}
                  onChange={value => {
                    if (value?.length === (marketOptions?.length ?? 0)) {
                      setHasAllSelected(prev => [...prev, filter.id]);
                    } else {
                      setHasAllSelected(prev =>
                        prev.filter(id => id !== filter.id),
                      );
                    }

                    handleChange('selectedMarketTags', value, filter.id);
                  }}
                />
              )}
            </SelectContainer>
            {filter.selectedMarketTags.length > 1 && (
              <ConditionContainer>
                <Select
                  options={marketConditionOptions}
                  disabled={marketConditionOptions.length <= 1}
                  value={filter.marketCondition}
                  onChange={value => {
                    handleChange('marketCondition', value, filter.id);
                  }}
                />
              </ConditionContainer>
            )}
          </FlexDiv>
          <FlexDiv>
            <StyledLabel
              style={{
                color: isPeriodError ? theme.colors.error.base : undefined,
              }}
            >
              {t('Period')}
            </StyledLabel>
            <SelectContainer>
              {periodOptions?.length === 1 ? (
                <span style={{ fontWeight: 'bold' }}>
                  {periodOptions?.[0]?.label}
                </span>
              ) : (
                <Select
                  oneLine
                  dropdownMatchSelectWidth={false}
                  options={periodOptions}
                  mode="multiple"
                  value={filter.selectedPeriodTags}
                  onChange={value => {
                    handleChange('selectedPeriodTags', value, filter.id);
                  }}
                />
              )}
            </SelectContainer>
            {filter.selectedPeriodTags.length > 1 && (
              <ConditionContainer>
                <Select
                  options={periodConditionOptions}
                  disabled={periodConditionOptions.length <= 1}
                  value={filter.periodCondition}
                  onChange={value => {
                    handleChange('periodCondition', value, filter.id);
                  }}
                />
              </ConditionContainer>
            )}
          </FlexDiv>
          <FlexDiv>
            {filter.filterValue.operator &&
            isOperatorMultiValue(filter.filterValue.operator) ? (
              <ValueContainer>
                <Input
                  type="number"
                  placeholder="0"
                  value={filter.filterValue.targetValueLeft}
                  onChange={e => {
                    handleValueChange(
                      'targetValueLeft',
                      +e.target.value ?? 0,
                      filter.id,
                    );
                  }}
                />
              </ValueContainer>
            ) : null}
            <ConditionContainer>
              <Select
                options={OPERATOR_OPTIONS}
                value={filter.filterValue.operator}
                onChange={(value: Comparator) => {
                  handleValueChange('operator', value, filter.id);
                }}
              />
            </ConditionContainer>
            {filter.filterValue.operator && (
              <div>
                {isOperatorMultiValue(filter.filterValue.operator) ? (
                  <ValueContainer>
                    <Input
                      type="number"
                      placeholder="0"
                      value={filter.filterValue.targetValueRight}
                      onChange={e => {
                        handleValueChange(
                          'targetValueRight',
                          +e.target.value ?? 0,
                          filter.id,
                        );
                      }}
                    />
                  </ValueContainer>
                ) : (
                  <SelectContainer>
                    <Input
                      type="number"
                      placeholder="0"
                      value={filter.filterValue.targetValue}
                      onChange={e => {
                        handleValueChange(
                          'targetValue',
                          +e.target.value ?? 0,
                          filter.id,
                        );
                      }}
                    />
                  </SelectContainer>
                )}
              </div>
            )}
          </FlexDiv>
        </div>
      );
    });

  useEffect(() => {
    dispatch(
      setFactTempFilter(
        tempFilters.map(filter => {
          const foundOptions = getElementOptions(filter.filtedFact.ext_code);
          if (!foundOptions) {
            return filter;
          }
          const { marketOptions } = foundOptions;
          if (marketOptions?.length > 0) {
            const filteredMarketOptions = filter.selectedMarketTags.filter(
              option => marketOptions?.some(opt => opt.value === option),
            );
            if (hasAllSelected.includes(filter.id)) {
              return {
                ...filter,
                selectedMarketTags: marketOptions?.map(option => option.value),
              };
            }
            if (filteredMarketOptions.length === 0) {
              return {
                ...filter,
                selectedMarketTags: [marketOptions?.[0]?.value],
              };
            }
            return { ...filter, selectedMarketTags: filteredMarketOptions };
          }
          return filter;
        }),
      ),
    );
  }, [marketAll.selectedOptions, market.selectedOptions]);

  return (
    <div>
      {/* <Button
        onClick={() => {
          getFilterData(state).then(result => {
            dispatch(setFilteredProdTags(result));
          });
        }}
      >
        {t('Get Filter Data')}
      </Button> */}
      <FlexDiv
        style={{
          padding: theme.gridUnit * 2,
          position: 'sticky',
          zIndex: 100,
          top: 0,
          backgroundColor: 'white',
        }}
      >
        <Select
          options={filtersSettings
            .map(setting =>
              setting.filtedFact.map(code => ({
                label: code.sdesc_ru,
                value: code.ext_code,
              })),
            )
            .flat()}
          value={selectedFact}
          onChange={(value: string) => setSelectedFact(value)}
        />
        {selectedFactOption && (
          <Button
            icon={<PlusOutlined style={{ fontSize: 14 }} />}
            onClick={() => {
              const newId = Date.now();
              setHasAllSelected(prev => [...prev, newId]);
              dispatch(
                setFactTempFilter([
                  ...tempFilters,
                  {
                    id: newId,
                    filtedFact: selectedFactOption.filtedFact.find(
                      code => code.ext_code === selectedFact,
                    ) as ExternalCode,
                    selectedMarketTags:
                      getElementOptions(selectedFact)?.marketOptions?.map(
                        option => option.value,
                      ) || [],
                    selectedPeriodTags:
                      getElementOptions(selectedFact)?.periodOptions?.map(
                        option => option.value,
                      ) || [],
                    factCondition:
                      selectedFactOption.factCondition === 'all'
                        ? 'and'
                        : selectedFactOption.factCondition,
                    marketCondition:
                      selectedFactOption.marketCondition === 'all'
                        ? 'and'
                        : selectedFactOption.marketCondition,
                    periodCondition:
                      selectedFactOption.periodCondition === 'all'
                        ? 'and'
                        : selectedFactOption.periodCondition,
                    filterValue: {
                      operator: Comparator.GreaterThan,
                      targetValue: 100,
                    },
                  },
                ]),
              );
            }}
          />
        )}
      </FlexDiv>
      <div style={{ margin: theme.gridUnit * 2 }}>
        {optionGroups.map(group =>
          group.groupElements.length > 1 ? (
            <div
              key={group.name}
              style={{
                marginTop: theme.gridUnit,
                marginBottom: theme.gridUnit,
                backgroundColor: theme.colors.grayscale.light3,
                padding: theme.gridUnit,
                borderRadius: theme.borderRadius,
              }}
            >
              {renderGroup(group.groupElements)}
            </div>
          ) : (
            renderGroup(group.groupElements)
          ),
        )}
      </div>
    </div>
  );
};
