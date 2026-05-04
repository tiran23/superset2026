import React, { memo, useEffect, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import Select from '../../../../../../../components/Select/Select';
import { Input } from '../../../../../../../components/Input';
import { FactsGroups } from './FactsGroups';
import { FactGroup, SwapData } from '../../../../../../features/facts/types';
import { StyledHeader } from '../components';
import { AntdCheckbox } from '../../../../../../../components';

interface Props {
  key: number;
  sliceId: number;
  swap: SwapData;
  dsData: any;
  onSwapChange: (updatedSwap: SwapData) => void;
}

const StyledContainer = styled.div`
  margin-top: ${({ theme }) => theme.gridUnit}px;
  margin-left: ${({ theme }) => theme.gridUnit * 5}px;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const GapContainer = styled.div`
  display: flex;
  justify-content: flex-end;
`;

const LineContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
`;

const CheckboxContainer = styled.div`
  display: flex;
  align-items: center;
  width: calc(50% - ${({ theme }) => theme.gridUnit * 2}px);
  gap: ${({ theme }) => theme.gridUnit}px;
`;

const getHeaderText = (header: string) => <StyledHeader>{header}</StyledHeader>;

export const PlaceholderItem = memo(
  ({ key, swap, onSwapChange, dsData, sliceId }: Props) => {
    const [name, setName] = useState(swap.name);
    const [group, setGroup] = useState(swap.group);
    const [defaultValue, setDefaultValue] = useState(swap.defaultValue);
    const [swapValues, setSwapValues] = useState(swap.swapValues);

    const updateSwap = () => {
      onSwapChange({
        ...swap,
        name,
        defaultValue,
        swapValues,
        group,
      });
    };

    useEffect(() => {
      const timeoutId = setTimeout(updateSwap, 300);
      return () => clearTimeout(timeoutId);
    }, [name, defaultValue, swapValues, group]);

    const datasourceColumns =
      dsData?.result?.columns.map(c => ({
        label: c.column_name,
        value: c.column_name,
      })) || [];

    return (
      <StyledContainer>
        {swap.canGroup && (
          <GapContainer>
            <CheckboxContainer>
              <AntdCheckbox
                checked={group}
                onChange={e => {
                  setGroup(e.target.checked);
                  setDefaultValue(
                    e.target.checked
                      ? {
                          id: `${Date.now()}-${sliceId}`,
                          groupName: 'Default group',
                          swapCols: [swap.parentCol],
                        }
                      : swap.parentCol,
                  );
                  setSwapValues([]);
                }}
              />
              <span>{t('Group of facts')}</span>
            </CheckboxContainer>
          </GapContainer>
        )}
        <LineContainer>
          <div style={{ flex: 1 }}>
            <label htmlFor={`selectorName-${key}`} style={{ margin: 0 }}>
              {getHeaderText(t("Fact's selector name"))}
            </label>
            <Input
              id={`selectorName-${key}`}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </div>
          <div style={{ flex: 1 }}>
            {swap.group ? (
              <FactsGroups
                isSingle
                isDefault
                data={[defaultValue] as FactGroup[]}
                onDataChange={([d]) => setDefaultValue(d)}
                sliceId={sliceId}
                datasourceColumns={datasourceColumns}
              />
            ) : (
              <Select
                disabled
                options={datasourceColumns.filter(
                  c => c !== defaultValue.columnName,
                )}
                value={defaultValue.columnName}
                onChange={(v: string) => {
                  setDefaultValue({
                    id: `${v}-${sliceId}`,
                    columnName: v,
                    columnType: 'column',
                  });
                }}
                header={getHeaderText(
                  swap.group
                    ? t('Group of facts (by default)')
                    : t('Fact (by default)'),
                )}
              />
            )}
          </div>
        </LineContainer>
        {swap.group ? (
          <FactsGroups
            data={swapValues as FactGroup[]}
            onDataChange={data => setSwapValues(data)}
            sliceId={sliceId}
            datasourceColumns={datasourceColumns}
          />
        ) : (
          <Select
            mode="multiple"
            allowClear
            options={datasourceColumns.filter(
              c => c.value !== defaultValue.columnName,
            )}
            value={swapValues.map(s => s.columnName)}
            onChange={(vals: string[]) => {
              setSwapValues(
                vals.map(v => ({
                  id: `${v}-${sliceId}`,
                  columnName: v,
                  columnType: 'column',
                })),
              );
            }}
            header={getHeaderText(t("Fact's list in selector"))}
          />
        )}
      </StyledContainer>
    );
  },
);
