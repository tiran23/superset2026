import { useSelector } from 'react-redux';
import React, { useEffect, useState } from 'react';
import Button from 'src/components/Button';
import { AutoComplete, Select } from 'src/components';
import { SupersetClient, styled, t } from '@superset-ui/core';
import rison from 'rison';
import { useDebounceValue } from 'src/hooks/useDebounceValue';
import {
  FACT_FILTER_PERIODS,
  FactFilters,
  FactFiltersSettings,
  MarketSelectionType,
  PeriodSelectionType,
  ConditionType,
  ExternalCode,
} from '../../../../../reducers/customizeSlice';

const MARKET_SELECTION_OPTIONS: {
  label: string;
  value: MarketSelectionType;
}[] = [
  {
    label: t('All markets'),
    value: 'all',
  },
  {
    label: t('100 markets'),
    value: '100',
  },
  {
    label: t('Regular markets'),
    value: 'custom',
  },
];

const PERIOD_SELECTION_OPTIONS: {
  label: string;
  value: PeriodSelectionType;
}[] = [
  {
    label: t('Comparison period - 1'),
    value: 'comparison_prev',
  },
  {
    label: t('Comparison period'),
    value: 'comparison',
  },
  {
    label: t('Period'),
    value: 'period',
  },
];

const CONDITION_OPTIONS: {
  label: string;
  value: ConditionType;
}[] = [
  {
    label: t('And'),
    value: 'and',
  },
  {
    label: t('Or'),
    value: 'or',
  },
  {
    label: t('All'),
    value: 'all',
  },
];

const FlexDiv = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 3}px;
  margin-bottom: ${({ theme }) => theme.gridUnit * 2}px;
`;

const StyledLabel = styled.span`
  font-weight: bold;
  display: block;
  margin-right: ${({ theme }) => theme.gridUnit * 2}px;
  width: 140px;
`;

export type FactFilterSettingsDraft = Pick<
  FactFilters,
  'filterDatasource' | 'filtersSettings'
>;

interface FactFilterSettingsProps {
  draft: FactFilterSettingsDraft;
  setDraft: React.Dispatch<React.SetStateAction<FactFilterSettingsDraft>>;
}

export const FactFilterSettings = ({
  draft: { filtersSettings, filterDatasource },
  setDraft,
}: FactFilterSettingsProps) => {
  const externalCodes: ExternalCode[] = useSelector(
    state => state.customizeOptions.externalCodes,
  );
  const [datasets, setDatasets] = useState<any[]>([]);
  const [loadingDatasets, setLoadingDatasets] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [availableExternalCodes, setAvailableExternalCodes] = useState<any[]>(
    [],
  );

  const debouncedSearchValue = useDebounceValue(searchValue, 500);
  useEffect(() => {
    if (debouncedSearchValue) {
      getDatasets(debouncedSearchValue);
    }
  }, [debouncedSearchValue]);

  const handleChange = (
    valueName: keyof FactFiltersSettings,
    value: any,
    id: number,
  ) =>
    setDraft(current => ({
      ...current,
      filtersSettings: current.filtersSettings.map((setting, index) =>
        index === id ? { ...setting, [valueName]: value } : setting,
      ),
    }));

  const getDatasetInfo = async (datasetId: number) => {
    SupersetClient.get({
      endpoint: `api/v1/dataset/${datasetId}`,
    }).then(response => {
      const extCodes = response.json?.result?.columns
        .filter((column: any) => column.type_generic === 0)
        .map((column: any) => column.column_name);
      setAvailableExternalCodes(
        externalCodes.filter((code: any) => extCodes.includes(code.ext_code)),
      );
    });
  };

  const getDatasets = (searchValue: string) => {
    const queryParams = rison.encode({
      filters: [
        {
          col: 'table_name',
          opr: 'ct',
          value: searchValue,
        },
      ],
      order_column: 'changed_on_delta_humanized',
      order_direction: 'desc',
    });
    setLoadingDatasets(true);
    SupersetClient.get({
      endpoint: `/api/v1/dataset/?q=${queryParams}`,
    })
      .then(response => {
        setDatasets(response.json.result);
      })
      .finally(() => {
        setLoadingDatasets(false);
      });
  };
  useEffect(() => {
    getDatasets('');
  }, []);

  useEffect(() => {
    if (filterDatasource && filterDatasource.id) {
      getDatasetInfo(filterDatasource.id);
    }
  }, [filterDatasource]);

  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ margin: 10 }}>
        <StyledLabel>{t('Datasource')}</StyledLabel>
        <AutoComplete
          style={{ width: '100%' }}
          options={datasets.map(dataset => ({
            label: dataset.table_name,
            value: dataset.id,
          }))}
          value={filterDatasource?.table_name}
          onSearch={(value: string) => setSearchValue(value)}
          onChange={(value: string, option: any) => {
            if (option && option.value !== filterDatasource?.id) {
              setDraft({
                filterDatasource: {
                  id: option.value,
                  table_name: option.label,
                },
                filtersSettings: [],
              });
            }
            // setSearchValue(value);
          }}
        />
        {filterDatasource && (
          <Button
            style={{ width: '100%', marginTop: 10 }}
            onClick={() =>
              setDraft(current => ({
                ...current,
                filtersSettings: [
                  ...current.filtersSettings,
                  {
                    filtedFact: [],
                    marketSelection: 'all',
                    periodSelection: [...FACT_FILTER_PERIODS],
                    marketCondition: 'and',
                    factCondition: 'and',
                    periodCondition: 'and',
                  },
                ],
              }))
            }
          >
            {t('Add')}
          </Button>
        )}
      </div>
      {!filterDatasource && (
        <div style={{ margin: 10, textAlign: 'center' }}>
          <p>{t('Select dataset to start filters options edit')}</p>
        </div>
      )}
      {filterDatasource && filtersSettings.length === 0 && (
        <div style={{ margin: 10, textAlign: 'center' }}>
          <p>
            {t(
              'No fact filters settings. Please add at least one fact filter setting.',
            )}
          </p>
        </div>
      )}

      {filtersSettings.map((setting, id) => (
        <div
          key={id}
          style={{
            margin: 10,
            padding: 10,
            border: '1px solid #ccc',
            borderRadius: 5,
            backgroundColor: '#f5f5f5',
          }}
        >
          <div
            style={{
              fontWeight: 'bold',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            <span>
              {' '}
              {t('Filter')} {id + 1}
            </span>{' '}
            <Button
              type="link"
              onClick={() =>
                setDraft(current => ({
                  ...current,
                  filtersSettings: current.filtersSettings.filter(
                    (_, index) => index !== id,
                  ),
                }))
              }
            >
              {t('Delete')}
            </Button>
          </div>
          <FlexDiv>
            <StyledLabel>{t('Fact')}</StyledLabel>
            :
            <Select
              mode="multiple"
              allowClear
              options={availableExternalCodes.map(code => ({
                label: code.ext_code,
                value: code.ext_code,
              }))}
              value={setting.filtedFact.map(code => code.ext_code)}
              onChange={(value: string[]) => {
                const selectedCode = availableExternalCodes.filter(code =>
                  value.includes(code.ext_code),
                );
                if (selectedCode) {
                  handleChange('filtedFact', selectedCode, id);
                }
              }}
            />
            <StyledLabel>{t('Condition')}</StyledLabel>
            :
            <Select
              style={{ width: 100 }}
              options={CONDITION_OPTIONS}
              value={setting.factCondition}
              onChange={(value: ConditionType) =>
                handleChange('factCondition', value, id)
              }
            />
          </FlexDiv>
          <FlexDiv>
            <StyledLabel>{t('Market')}</StyledLabel>
            :
            <Select
              options={MARKET_SELECTION_OPTIONS}
              value={setting.marketSelection}
              onChange={(value: MarketSelectionType) => {
                handleChange('marketSelection', value, id);
              }}
            />
            <StyledLabel>{t('Condition')}</StyledLabel>
            :
            <Select
              style={{ width: 100 }}
              options={CONDITION_OPTIONS}
              value={setting.marketCondition}
              onChange={(value: ConditionType) => {
                handleChange('marketCondition', value, id);
              }}
            />
          </FlexDiv>
          <FlexDiv>
            <StyledLabel>{t('Period')}</StyledLabel>
            :
            <Select
              mode="multiple"
              allowClear
              options={PERIOD_SELECTION_OPTIONS}
              value={setting.periodSelection}
              onChange={(value: PeriodSelectionType[]) =>
                handleChange('periodSelection', value, id)
              }
            />
            <StyledLabel>{t('Condition')}</StyledLabel>
            :
            <Select
              style={{ width: 100 }}
              options={CONDITION_OPTIONS}
              value={setting.periodCondition}
              onChange={(value: ConditionType) =>
                handleChange('periodCondition', value, id)
              }
            />
          </FlexDiv>
        </div>
      ))}
    </div>
  );
};
