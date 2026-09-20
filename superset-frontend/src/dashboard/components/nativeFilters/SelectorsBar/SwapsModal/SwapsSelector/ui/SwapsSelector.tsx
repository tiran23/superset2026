import { styled, t } from '@superset-ui/core';
import React, { memo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Select } from 'src/components';
import Icons from 'src/components/Icons';
import {
  selectTempChartSwap,
  selectTempGroupSwap,
  setChangesFlag,
} from 'src/dashboard/features/facts/factsSlice';
import {
  getSwapOptionValues,
  isSwapSelectable,
} from 'src/dashboard/features/facts/swapUtils';
import { FactColumn, FactGroup } from 'src/dashboard/features/facts/types';
import { RootState } from 'src/dashboard/types';
import { SwapCustomizeLink } from '../../SwapCustomizeModal';
import { SelectWithCustomDropdown } from '../../../../components/SelectWithCustomDropdown';

interface SwapsSelectorProps {
  className?: string;
}

const SelectorTip = styled.div`
  display: flex;
  gap: 5px;
  align-items: center;
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
  margin-top: 3px;
`;

const SelectorQuantityTipText = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
`;

// Подсказка о лимите выбора, как у остальных селекторов
const SelectorQuantityTip = ({ quantity }: { quantity: number }) => {
  if (quantity > 1) {
    return (
      <SelectorQuantityTipText>{`${t('Choose up to')} ${quantity} ${t(
        'variants',
      )}`}</SelectorQuantityTipText>
    );
  }
  return null;
};

const StyledSelectorIcon = styled(Icons.Selector)`
  color: ${({ theme }) => theme.colors.grayscale.base};
  cursor: pointer;
  svg {
    fill: none;
  }
`;
const StyledTitleBoldSpan = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.m}px;
  font-weight: bold;
  // color: ${({ theme }) => theme.colors.primary.dark2};
`;
const StyledTitleBold = styled.div`
  font-size: ${({ theme }) => theme.typography.sizes.l}px;
  font-weight: bold;
  margin-bottom: 10px;
  margin-top: 5px;
`;

const StyledBlock = styled.div`
  margin-bottom: 12px;
`;

export const SwapsSelector = memo(({ className }: SwapsSelectorProps) => {
  const {
    tempChartSwaps = [],
    showSliceTitle,
    groupSwaps = [],
    useGroupSwaps,
  } = useSelector((state: RootState) => state.facts);
  const { externalCodes = [] } = useSelector(
    (state: RootState) => state.customizeOptions,
  );
  const { slices } = useSelector((state: RootState) => state.sliceEntities);

  const dispatch = useDispatch();

  const getExternalCodeLabel = (columnName: string) => {
    const externalCode = externalCodes.find(e => e.ext_code === columnName);
    return externalCode?.sdesc_ru || columnName;
  };

  const excludeSwaps = () => {
    const resultIds = groupSwaps
      .map(s => s.options.map(o => o.groupSwaps.map(s => s.swapValueId)))
      .flat(2);

    return tempChartSwaps
      .map(swap => ({
        ...swap,
        swaps: swap.swaps.filter(
          s =>
            ![s.defaultValue.id, ...s.swapValues.map(v => v.id)].some(val =>
              resultIds.includes(val),
            ),
        ),
      }))
      .filter(swap => swap.swaps.length);
  };

  const filteredSwaps = useGroupSwaps ? excludeSwaps() : tempChartSwaps;

  return (
    <div>
      {Boolean(
        tempChartSwaps.filter(
          swap => swap.swaps.filter(s => s.swapValues.length).length,
        ).length,
      ) && <StyledTitleBold>{t('Fact swaps')}</StyledTitleBold>}
      {useGroupSwaps &&
        groupSwaps.map(groupSwap => (
          <StyledBlock key={groupSwap.groupId}>
            <StyledTitleBoldSpan>{groupSwap.name}</StyledTitleBoldSpan>
            <Select
              options={groupSwap.options.map(option => ({
                label: option.name,
                value: option.optionId,
              }))}
              value={
                groupSwap.selectedOptionId ||
                groupSwap.defaultOptionId ||
                undefined
              }
              onChange={(v: string) => {
                dispatch(setChangesFlag(true));
                const selectedOption = groupSwap.options.find(
                  option => option.optionId === +v,
                );
                if (selectedOption) {
                  selectedOption.groupSwaps.forEach(groupSwap => {
                    dispatch(
                      selectTempChartSwap({
                        parentColId: groupSwap.parentColId,
                        sliceId: groupSwap.swapSliceId,
                        selectedSwapIds: [groupSwap.swapValueId],
                      }),
                    );
                  });
                }
                dispatch(
                  selectTempGroupSwap({
                    groupId: groupSwap.groupId,
                    selectedOptionId: +v,
                  }),
                );
              }}
            />
          </StyledBlock>
        ))}
      {filteredSwaps
        // .filter(swap => swap.swaps.filter(s => s.swapValues.length).length)
        .map(swap => (
          <StyledBlock>
            {showSliceTitle && (
              <StyledTitleBoldSpan>
                {slices[swap.sliceId]?.slice_name}
              </StyledTitleBoldSpan>
            )}
            <div>
              {swap.swaps
                .filter(isSwapSelectable)
                // .filter(s => s.swapValues.length)
                .map(swapElem => {
                  // Сколько фактов можно выбрать в плейсхолдере на дашборде
                  const maxSelection = swapElem.canCustomize
                    ? (swapElem.dashboardCount ?? 1)
                    : 1;
                  const isMultiple = maxSelection > 1;
                  const selectedIds = swapElem.selectedSwapIds ?? [];
                  const isOverLimit =
                    isMultiple && selectedIds.length >= maxSelection;

                  // У кастомизируемого плейсхолдера в селекторе доступен только
                  // факт по умолчанию и факты, добавленные в модалке кастомизации
                  const options = getSwapOptionValues(swapElem).map(value => ({
                    label: swapElem.group
                      ? (value as FactGroup).groupName
                      : getExternalCodeLabel((value as FactColumn).columnName),
                    value: value.id,
                    disabled: isOverLimit && !selectedIds.includes(value.id),
                  }));

                  return (
                    <div>
                      <SelectorTip>
                        {swapElem.canCustomize ? (
                          <SwapCustomizeLink
                            swap={swapElem}
                            sliceId={swap.sliceId}
                          >
                            <StyledSelectorIcon iconSize="l" />
                            <span style={{ margin: 0 }}>{swapElem.name}</span>
                          </SwapCustomizeLink>
                        ) : (
                          swapElem.name
                        )}
                      </SelectorTip>
                      <SelectorQuantityTip quantity={maxSelection} />
                      <SelectWithCustomDropdown
                        mode={isMultiple ? 'multiple' : undefined}
                        value={isMultiple ? selectedIds : selectedIds[0]}
                        onChange={(v: string | string[]) => {
                          const ids = (Array.isArray(v) ? v : [v])
                            .filter(Boolean)
                            .slice(0, maxSelection);
                          dispatch(setChangesFlag(true));
                          dispatch(
                            selectTempChartSwap({
                              parentColId: swapElem.parentCol.id,
                              sliceId: swap.sliceId,
                              selectedSwapIds: ids,
                            }),
                          );
                        }}
                        options={options}
                        allowSelectAll={isMultiple}
                        selectLimit={maxSelection}
                      />
                    </div>
                  );
                })}
            </div>
          </StyledBlock>
        ))}
    </div>
  );
});
