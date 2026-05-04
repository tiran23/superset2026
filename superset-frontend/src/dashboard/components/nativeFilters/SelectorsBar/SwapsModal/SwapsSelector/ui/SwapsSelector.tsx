import { styled, t } from '@superset-ui/core';
import React, { memo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Select } from 'src/components';
import {
  selectTempChartSwap,
  selectTempGroupSwap,
  setChangesFlag,
} from 'src/dashboard/features/facts/factsSlice';
import { RootState } from 'src/dashboard/types';

interface SwapsSelectorProps {
  className?: string;
}

const SelectorTip = styled.div`
  color: ${({ theme }) => theme.colors.grayscale.light1};
  font-weight: 500;
  margin-bottom: 3px;
  margin-top: 3px;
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
                        selectedSwapId: groupSwap.swapValueId,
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
                .filter(
                  s =>
                    !(
                      s.defaultValue.disable &&
                      s.swapValues.every(v => v.disable)
                    ),
                )
                // .filter(s => s.swapValues.length)
                .map(swapElem => (
                  <div>
                    <SelectorTip>{swapElem.name}</SelectorTip>
                    <Select
                      value={swapElem.selectedSwapId}
                      onChange={(v: string) => {
                        dispatch(setChangesFlag(true));
                        dispatch(
                          selectTempChartSwap({
                            parentColId: swapElem.parentCol.id,
                            sliceId: swap.sliceId,
                            selectedSwapId: v,
                          }),
                        );
                      }}
                      options={[
                        swapElem.defaultValue.disable
                          ? null
                          : {
                              label: swapElem.group
                                ? swapElem.defaultValue.groupName
                                : getExternalCodeLabel(
                                    swapElem.defaultValue.columnName,
                                  ),
                              value: swapElem.defaultValue.id,
                            },
                        ...swapElem.swapValues
                          .filter(s => !s.disable)
                          .map(s => ({
                            label: swapElem.group
                              ? s.groupName
                              : getExternalCodeLabel(s.columnName),
                            value: s.id,
                          })),
                      ].filter(Boolean)}
                    />
                  </div>
                ))}
            </div>
          </StyledBlock>
        ))}
    </div>
  );
});
