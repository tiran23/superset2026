import { SupersetClient } from 'packages/superset-ui-core/src/connection';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { getInfoBaseFacts } from 'src/dashboard/components/nativeFilters/SelectorsConfigModal/SelectorsConfigForm/utils';
import { message } from 'antd';
import { t } from '@superset-ui/core';
import { theme } from 'src/preamble';
import { ChartSwap, FactColumn, FactGroup, GroupSwap } from './types';

export const getAvailableBaseFactsByOrderId = async (
  orderId: number,
  allExternalCodes: ExternalCode[],
) => {
  const json = await SupersetClient.get({
    endpoint: `/api/v1/bi_facts/by-order/${orderId}`,
  })
    .then(res => res.json)
    .catch(err => ({
      result:
        // [
        //   { ext_code: 'U', fact_type: 'Базовый' },
        //   { ext_code: 'V', fact_type: 'Базовый' },
        //   { ext_code: 'E', fact_type: 'Базовый' },
        //   { ext_code: 'SGV', fact_type: 'Базовый' },
        // ] ||
        // allExternalCodes,
        [],
    }));
  const response = json?.result
    ?.filter((fact: any) => fact.fact_type === 'Базовый')
    .map((fact: any) => fact.ext_code);

  return response;
};

export const extractBaseFactsFromSwap = (
  chartSwap: FactColumn | FactGroup,
  externalCodes: ExternalCode[],
) => {
  const keys = (chartSwap as FactGroup).swapCols
    ? (chartSwap as FactGroup).swapCols.map(col => col.columnName)
    : [(chartSwap as FactColumn).columnName];

  return getInfoBaseFacts(externalCodes)(keys).formulaBaseFacts;
};

export const getAvailableSwapsData = async (
  swapElements?: ChartSwap[],
  orderId?: number,
  groupSwaps?: GroupSwap[],
) => {
  if (typeof orderId !== 'number' || !Array.isArray(swapElements))
    return { chartSwaps: [], groupSwaps: [], hasMissingFacts: false };
  const externalCodes = await SupersetClient.get({
    endpoint: `/api/v1/bi_facts/`,
  }).then(res => res.json.result);

  const availableBaseFacts = await getAvailableBaseFactsByOrderId(
    orderId,
    externalCodes,
  );

  const missingFacts: string[] = [];
  const availableSwapIds: string[] = [];

  swapElements.map(swapElem =>
    swapElem.swaps.map(swap =>
      [swap.defaultValue, ...swap.swapValues].map(swapValue => {
        const baseFacts = extractBaseFactsFromSwap(swapValue, externalCodes);

        const currentMissingFacts = baseFacts.filter(
          baseFact => !availableBaseFacts.includes(baseFact),
        );
        if (!currentMissingFacts.length) {
          availableSwapIds.push(swapValue.id);
        }

        currentMissingFacts.forEach(
          fact => !missingFacts.includes(fact) && missingFacts.push(fact),
        );

        return baseFacts;
      }),
    ),
  );

  const selectorsError = (missingFacts: string[]) => {
    message.error({
      content: `${t(
        'This dashboard is not ready to work with this order. Base facts missing:',
      )} ${missingFacts
        .map(
          fact =>
            externalCodes.find(code => code.ext_code === fact)?.sdesc_ru ||
            fact,
        )
        .join(', ')}. ${t('Contact the support')}`,
      duration: 5,
      style: {
        color: theme.colors.error.dark1,
      },
    });
  };

  let showError = false;

  const resultSwaps = swapElements.map(swapElem => ({
    ...swapElem,
    swaps: swapElem.swaps
      .map(swap => {
        const isDefaultValeActive = availableSwapIds.includes(
          swap.defaultValue?.id,
        );
        const filteredValues = swap.swapValues.map(v =>
          availableSwapIds.includes(v.id)
            ? { ...v, disable: false }
            : { ...v, disable: true },
        );

        const newDefaultValue = isDefaultValeActive
          ? swap.defaultValue
          : { ...swap.defaultValue, disable: true };
        const newSelectedSwapId = availableSwapIds.includes(
          swap.selectedSwapId || '',
        )
          ? swap.selectedSwapId
          : filteredValues.find(v => !v.disable)?.id || newDefaultValue.id;
        return {
          ...swap,
          selectedSwapId: newSelectedSwapId,
          defaultValue: newDefaultValue,
          swapValues: filteredValues,
        };
      })
      .map(s => {
        const disableFullOption = !(
          s.defaultValue.disable && s.swapValues.every(v => v.disable)
        );
        if (!disableFullOption) {
          showError = true;
        }
        return s;
      }),
  }));

  const resultGroupSwaps = groupSwaps
    ?.map(groupSwap => ({
      ...groupSwap,
      options: groupSwap.options.filter(opt =>
        opt.groupSwaps.every(s => availableSwapIds.includes(s.swapValueId)),
      ),
    }))
    .map(groupSwap => ({
      ...groupSwap,
      selectedOptionId: groupSwap.options
        .map(o => o.optionId)
        .includes(groupSwap.selectedOptionId || 0)
        ? groupSwap.defaultOptionId
        : groupSwap.options[0]?.optionId || undefined,
    }))
    .filter(groupSwap => groupSwap.options.length);

  if (showError) {
    selectorsError(missingFacts);
  }

  const hasMissingFacts = missingFacts.length > 0;

  console.log(resultGroupSwaps, resultSwaps, availableSwapIds);

  resultGroupSwaps?.forEach(groupSwap => {
    if (groupSwap.options.length > 0 && groupSwap.selectedOptionId) {
      const selectedOption = groupSwap.options.find(
        option => option.optionId === groupSwap.selectedOptionId,
      );
      if (selectedOption) {
        resultSwaps.forEach(swap => {
          swap.swaps.forEach(s => {
            const foundGroupOption = selectedOption.groupSwaps.find(
              groupSwap =>
                groupSwap.parentColId === s.parentCol.id &&
                groupSwap.swapSliceId === swap.sliceId,
            );
            if (foundGroupOption) {
              s.selectedSwapId = foundGroupOption.swapValueId;
            }
          });
        });
      }
    }
  });

  return {
    chartSwaps: resultSwaps,
    groupSwaps: resultGroupSwaps,
    hasMissingFacts,
  };
};
