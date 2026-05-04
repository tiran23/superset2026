import { GroupSwap, ChartSwap } from 'src/dashboard/features/facts/types';

export const getGroupSwapAvailableOptions = (
  groupSwaps: GroupSwap[],
  facts: ChartSwap[],
  currentGroupSwap: GroupSwap,
): ChartSwap[] => {
  const filteredSwaps = groupSwaps.filter(
    groupSwap => groupSwap.groupId !== currentGroupSwap.groupId,
  );

  const currentSwapsSelectedIds = currentGroupSwap.options.flatMap(option =>
    option.groupSwaps.map(groupSwap => groupSwap.swapValueId),
  );
  const allSwapsSelectedIds = groupSwaps
    .filter(groupSwap => groupSwap.groupId !== currentGroupSwap.groupId)
    .flatMap(groupSwap =>
      groupSwap.options.flatMap(option =>
        option.groupSwaps.map(groupSwap => groupSwap.swapValueId),
      ),
    );

  const availableOptions = facts
    .map(fact => ({
      ...fact,
      swaps: fact.swaps.filter(
        s =>
          ![s.defaultValue.id, ...s.swapValues.map(v => v.id)].some(val =>
            allSwapsSelectedIds.includes(val),
          ),
      ),
    }))
    .map(fact => ({
      ...fact,
      swaps: fact.swaps.map(swap => ({
        ...swap,
        swapValues: [swap.defaultValue, ...swap.swapValues],
        // .filter(
        //   value => !currentSwapsSelectedIds.includes(value.id),
        // ),
      })),
    }))
    .filter(fact => fact.swaps.some(swap => swap.swapValues.length > 0));

  return availableOptions;
};

export const getFactOptionValues = (facts: ChartSwap[]) =>
  facts
    .map(fact =>
      fact.swaps.map(swap => [
        { ...swap.defaultValue, sliceId: fact.sliceId, swapName: swap.name },
        ...swap.swapValues.map(value => ({
          ...value,
          sliceId: fact.sliceId,
          swapName: swap.name,
        })),
      ]),
    )
    .flat()
    .flat();
