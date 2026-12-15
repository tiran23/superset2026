import { SupersetClient } from 'packages/superset-ui-core/src/connection';
import { ExternalCode } from 'src/dashboard/reducers/customizeSlice';
import { getInfoBaseFacts } from 'src/dashboard/components/nativeFilters/SelectorsConfigModal/SelectorsConfigForm/utils';
import { message } from 'antd';
import { t } from '@superset-ui/core';
import { theme } from 'src/preamble';
import { FactColumn, FactGroup, GroupSwap } from './types';
import { normalizeSwapSelection, PersistedChartSwap } from './swapUtils';
import Chart from '../../../types/Chart';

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
  const response = json.result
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
  swapElements?: PersistedChartSwap[],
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
      .map(normalizeSwapSelection)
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
          ? { ...swap.defaultValue, disable: false }
          : { ...swap.defaultValue, disable: true };
        // Из выбора выкидываем недоступные факты
        const availableSelectedIds = (swap.selectedSwapIds || []).filter(id =>
          availableSwapIds.includes(id),
        );
        const fallbackSwapId =
          filteredValues.find(v => !v.disable)?.id || newDefaultValue.id;
        const newSelectedSwapIds = availableSelectedIds.length
          ? availableSelectedIds
          : ([fallbackSwapId].filter(Boolean) as string[]);

        return {
          ...swap,
          selectedSwapIds: newSelectedSwapIds,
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
              s.selectedSwapIds = [foundGroupOption.swapValueId];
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

/** Свапы в том виде, в котором они лежат в `json_metadata` дашборда */
export type FactsSelectorConfig = {
  chartSwaps?: (PersistedChartSwap & { uuid?: string })[];
  groupSwaps?: GroupSwap[];
};

/** Обновляет кандидатов для кастомизации по актуальным колонкам датасетов. */
const refreshCustomizableSwapValues = async (
  chartSwaps: PersistedChartSwap[],
): Promise<PersistedChartSwap[]> => {
  const datasetIds = [
    ...new Set(
      chartSwaps
        .filter(chartSwap =>
          chartSwap.swaps.some(swap => swap.canCustomize && !swap.group),
        )
        .map(chartSwap => chartSwap.datasouceId),
    ),
  ];

  // Запросы объединяются только в рамках пересчёта: на смену ордера нужны свежие данные.
  const columnsByDataset = new Map(
    await Promise.all(
      datasetIds.map(async datasetId => {
        try {
          const { json } = await SupersetClient.get({
            endpoint: `/api/v1/dataset/${datasetId}`,
          });
          const columns = json.result?.columns as
            | { column_name: string }[]
            | undefined;
          return [
            datasetId,
            columns?.map(column => column.column_name),
          ] as const;
        } catch (error) {
          // При ошибке загрузки сохраняем настроенный список подстановок.
          console.warn(
            '[Селектор фактов] Не удалось обновить колонки датасета',
            datasetId,
            error,
          );
          return [datasetId, undefined] as const;
        }
      }),
    ),
  );

  return chartSwaps.map(chartSwap => {
    const columns = columnsByDataset.get(chartSwap.datasouceId);
    if (!columns) return chartSwap;

    return {
      ...chartSwap,
      swaps: chartSwap.swaps.map(swap => {
        if (
          !swap.canCustomize ||
          swap.group ||
          !('columnName' in swap.defaultValue)
        ) {
          return swap;
        }

        const defaultColumnName = swap.defaultValue.columnName;
        const existingValues = new Map(
          (swap.swapValues as FactColumn[]).map(value => [
            value.columnName,
            value,
          ]),
        );

        return {
          ...swap,
          swapValues: columns
            .filter(columnName => columnName !== defaultColumnName)
            .map(
              columnName =>
                existingValues.get(columnName) ?? {
                  id: `${columnName}-${chartSwap.sliceId}`,
                  columnName,
                  columnType: 'column' as const,
                },
            ),
        };
      }),
    };
  });
};

/**
 * Готовит свапы из конфигурации дашборда (ссылки на графики разрешаются по
 * uuid), обновляет кандидатов для кастомизации из датасетов и считает
 * доступность их значений для ордера.
 *
 * Вызывается при открытии дашборда и при каждой смене ордера, и всегда — до
 * восстановления сохранённого выбора: `updateAllChartSwaps` перезаписывает и
 * `chartSwaps`, и `tempChartSwaps`, поэтому пересчёт после восстановления
 * затёр бы восстановленное.
 */
export const resolveFactSwapsForOrder = async (
  factsSelector: FactsSelectorConfig,
  charts: Chart[] | null,
  orderId?: number,
) => {
  // Один и тот же график на разных стендах имеет разный sliceId
  const findSliceId = (uuid?: string) =>
    charts?.find(chart => chart.uuid === uuid)?.id?.toString();

  const preparedChartSwaps = (factsSelector.chartSwaps ?? []).map(
    chartSwap => ({
      ...chartSwap,
      sliceId: findSliceId(chartSwap.uuid) || chartSwap.sliceId,
    }),
  );

  const preparedGroupSwaps = factsSelector.groupSwaps?.map(groupSwap => ({
    ...groupSwap,
    options: groupSwap.options.map(option => ({
      ...option,
      groupSwaps: option.groupSwaps.map(swap => {
        const resolvedSliceId = findSliceId(swap.swapUuid);
        if (swap.swapUuid && !resolvedSliceId) {
          console.warn(
            '[Селектор фактов] uuid группового свапа не найден среди чартов текущего стенда',
            {
              swapUuid: swap.swapUuid,
              originalSwapSliceId: swap.swapSliceId,
            },
          );
        }
        return { ...swap, swapSliceId: resolvedSliceId || swap.swapSliceId };
      }),
    })),
  }));

  const refreshedChartSwaps =
    await refreshCustomizableSwapValues(preparedChartSwaps);

  return getAvailableSwapsData(
    refreshedChartSwaps,
    orderId,
    preparedGroupSwaps,
  );
};
