import React, { memo, useEffect, useState } from 'react';
import { styled, t } from '@superset-ui/core';
import { message } from 'antd';
import { isEqual } from 'lodash';
import Select from '../../../../../../../components/Select/Select';
import { Input, InputNumber } from '../../../../../../../components/Input';
import { FactsGroups } from './FactsGroups';
import { SortableFactsSelect } from './SortableFactsSelect';
import { CopyPasteButtons } from './CopyPasteButtons';
import { useSwapClipboard } from './SwapClipboardContext';
import {
  FactColumn,
  FactGroup,
  SwapData,
} from '../../../../../../features/facts/types';
import { StyledHeader } from '../components';
import { AntdCheckbox } from '../../../../../../../components';
import {
  buildOptionPayload,
  getAllowedColumns,
  isFactGroup,
  notifyPasteResult,
  pasteGroupItem,
  pasteGroupOption,
  pasteSingleOption,
  resolveClipboardRead,
} from '../utils/swapClipboard';

interface Props {
  key: number;
  sliceId: number;
  swap: SwapData;
  dsData: any;
  // Кастомизация недоступна, если у графика несколько плейсхолдеров
  allowCustomize: boolean;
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
  justify-content: space-between;
  align-items: center;
  gap: ${({ theme }) => theme.gridUnit * 2}px;
`;

const LineContainer = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.gridUnit * 4}px;
`;

const CheckboxContainer = styled.div`
  display: flex;
  align-items: center;
  min-width: calc(50% - ${({ theme }) => theme.gridUnit * 2}px);
  gap: ${({ theme }) => theme.gridUnit * 2}px;
  flex-wrap: wrap;
`;

const getHeaderText = (header: string) => <StyledHeader>{header}</StyledHeader>;

const normalizeCount = (value: number | null) =>
  Math.max(1, Math.round(Number(value) || 1));

export const PlaceholderItem = memo(
  ({ key, swap, onSwapChange, dsData, sliceId, allowCustomize }: Props) => {
    const [name, setName] = useState(swap.name);
    const [group, setGroup] = useState(swap.group);
    const [defaultValue, setDefaultValue] = useState(swap.defaultValue);
    const [swapValues, setSwapValues] = useState(swap.swapValues);
    const { copy, read } = useSwapClipboard();
    const [canCustomize, setCanCustomize] = useState(
      swap.canCustomize ?? false,
    );
    const [constructorCount, setConstructorCount] = useState<number | null>(
      swap.constructorCount ?? 1,
    );
    // Плейсхолдер без множественного выбора всегда занимает один слот на дашборде
    const [dashboardCount, setDashboardCount] = useState<number | null>(
      swap.canGroup ? swap.dashboardCount ?? 1 : 1,
    );

    // Кастомизация и группа фактов взаимоисключающи: в модалке кастомизации
    // раскладываются по папкам справочника только отдельные факты, не группы
    const isCustomizable = allowCustomize && !group && canCustomize;

    const safeConstructorCount = normalizeCount(constructorCount);
    const safeDashboardCount = swap.canGroup
      ? Math.min(normalizeCount(dashboardCount), safeConstructorCount)
      : 1;

    const updateSwap = () => {
      onSwapChange({
        ...swap,
        name,
        defaultValue,
        swapValues,
        group,
        canCustomize: isCustomizable,
        constructorCount: safeConstructorCount,
        dashboardCount: safeDashboardCount,
      });
    };

    useEffect(() => {
      const timeoutId = setTimeout(updateSwap, 300);
      return () => clearTimeout(timeoutId);
    }, [
      name,
      defaultValue,
      swapValues,
      group,
      canCustomize,
      constructorCount,
      dashboardCount,
    ]);

    // Значения приводятся к допустимым по потере фокуса, чтобы не мешать вводу
    const onConstructorCountBlur = () => {
      setConstructorCount(safeConstructorCount);
      // На дашборде нельзя показать больше плейсхолдеров, чем создано в конструкторе
      setDashboardCount(safeDashboardCount);
    };

    const onDashboardCountBlur = () => setDashboardCount(safeDashboardCount);

    useEffect(() => {
      setName(current => (current === swap.name ? current : swap.name));
      setGroup(current => (current === swap.group ? current : swap.group));
      setDefaultValue(current =>
        isEqual(current, swap.defaultValue) ? current : swap.defaultValue,
      );
      setSwapValues(current =>
        isEqual(current, swap.swapValues) ? current : swap.swapValues,
      );
    }, [swap.name, swap.group, swap.defaultValue, swap.swapValues]);

    const datasourceColumns =
      dsData?.result?.columns.map(c => ({
        label: c.column_name,
        value: c.column_name,
      })) || [];

    const allowedColumns = getAllowedColumns(datasourceColumns);

    const toFactColumn = (columnName: string) => ({
      id: `${columnName}-${sliceId}`,
      columnName,
      columnType: 'column' as const,
    });

    // Факты, доступные для списка в селекторе: все колонки датасета, кроме
    // факта по умолчанию
    const selectorFactOptions = datasourceColumns
      .filter(c => c.value !== defaultValue.columnName)
      .map(c => toFactColumn(c.value));

    // Нужные факты пользователь отберёт в модалке кастомизации, поэтому у
    // кастомизируемого плейсхолдера в список селектора всегда идут все факты.
    // Колонки датасета приходят асинхронно — пока их нет, список не трогаем
    useEffect(() => {
      if (!isCustomizable || !selectorFactOptions.length) {
        return;
      }
      setSwapValues(selectorFactOptions);
    }, [isCustomizable, dsData, defaultValue]);

    const copyOption = () => {
      copy(
        buildOptionPayload({
          ...swap,
          name,
          group,
          defaultValue,
          swapValues,
        }),
      );
    };

    const pasteOption = async () => {
      const clipboardPayload = resolveClipboardRead(await read());
      if (!clipboardPayload) {
        return;
      }

      if (clipboardPayload.kind === 'group-item') {
        if (!group) {
          message.error(t('Cannot paste a group item into a single option'));
          return;
        }
        const result = pasteGroupItem(
          clipboardPayload,
          allowedColumns,
          sliceId,
        );
        if (!result.ok) {
          message.error(result.error);
          return;
        }
        setSwapValues([...(swapValues as FactGroup[]), result.value]);
        notifyPasteResult(result.skipped);
        return;
      }

      if (group) {
        const result = pasteGroupOption(
          clipboardPayload,
          allowedColumns,
          sliceId,
        );
        if (!result.ok) {
          message.error(result.error);
          return;
        }
        setName(result.value.name);
        if (result.value.defaultGroup && isFactGroup(defaultValue)) {
          setDefaultValue({
            ...result.value.defaultGroup,
            id: defaultValue.id,
          });
        }
        setSwapValues(result.value.swapValues);
        notifyPasteResult(result.skipped);
        return;
      }

      const defaultColumnName = isFactGroup(defaultValue)
        ? undefined
        : defaultValue.columnName;
      const result = pasteSingleOption(
        clipboardPayload,
        allowedColumns,
        sliceId,
        defaultColumnName,
      );
      if (!result.ok) {
        message.error(result.error);
        return;
      }
      setName(result.value.name);
      setSwapValues(result.value.swapValues);
      notifyPasteResult(result.skipped);
    };

    const optionCopyPaste = (
      <CopyPasteButtons
        mode="option"
        onCopy={copyOption}
        onPaste={pasteOption}
      />
    );

    return (
      <StyledContainer>
        <GapContainer>
          <CheckboxContainer>
            <AntdCheckbox
              checked={isCustomizable}
              disabled={group || !allowCustomize}
              onChange={e => {
                setCanCustomize(e.target.checked);
                // При включении список заполнит эффект выше
                if (!e.target.checked) {
                  setSwapValues([]);
                }
              }}
            />
            <span>{t('Can be customized')}</span>
          </CheckboxContainer>
          {swap.canGroup && (
            <CheckboxContainer>
              <AntdCheckbox
                checked={group}
                disabled={isCustomizable}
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
              {group && optionCopyPaste}
            </CheckboxContainer>
          )}
        </GapContainer>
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
            {group ? (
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
                header={getHeaderText(t('Fact (by default)'))}
              />
            )}
          </div>
        </LineContainer>
        {group ? (
          <FactsGroups
            data={swapValues as FactGroup[]}
            onDataChange={data => setSwapValues(data)}
            sliceId={sliceId}
            datasourceColumns={datasourceColumns}
          />
        ) : (
          !isCustomizable && (
            <SortableFactsSelect
              options={datasourceColumns.filter(
                c => c.value !== defaultValue.columnName,
              )}
              value={(swapValues as FactColumn[]).map(s => s.columnName)}
              onChange={(vals: string[]) => {
                setSwapValues(vals.map(toFactColumn));
              }}
              header={getHeaderText(t("Fact's list in selector"))}
              headerExtra={optionCopyPaste}
            />
          )
        )}
        {isCustomizable && (
          <LineContainer>
            <div style={{ flex: 1 }}>
              <label htmlFor={`dashboardCount-${key}`} style={{ margin: 0 }}>
                {getHeaderText(t('Dashboard count'))}
              </label>
              <InputNumber
                id={`dashboardCount-${key}`}
                style={{ width: '100%' }}
                min={1}
                max={safeConstructorCount}
                precision={0}
                disabled={!swap.canGroup}
                value={dashboardCount}
                onChange={value => setDashboardCount(value as number | null)}
                onBlur={onDashboardCountBlur}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor={`constructorCount-${key}`} style={{ margin: 0 }}>
                {getHeaderText(t('Constructor count'))}
              </label>
              <InputNumber
                id={`constructorCount-${key}`}
                style={{ width: '100%' }}
                min={1}
                precision={0}
                value={constructorCount}
                onChange={value => setConstructorCount(value as number | null)}
                onBlur={onConstructorCountBlur}
              />
            </div>
          </LineContainer>
        )}
      </StyledContainer>
    );
  },
);
