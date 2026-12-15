import { t } from '@superset-ui/core';
import { groupsApplier } from './groupsUtils';
import { CoordinateKeys } from './types';
import { calculateColumnsValues, calculateFacts } from './dataHelper';
import {
  addInfoColumnHelper,
  addPeriodNameMapping,
  findColLabel,
  formPeriods,
  JOIN_SYMBOL as joinSymbol,
} from './simpleHelpers';
import { pivotByMulti } from './groupHelpers';
import { sortData } from './sortHelpers';
import { calculateColumnsValuesAsync } from './dataHelperAsync';

export type FactsDataApplierOptions = {
  // строки до cleanedData — для CSV-выгрузки
  collectRawRows?: boolean;
};

export const factsDataApplier = async (
  formData: any,
  json: any,
  state: any,
  query: any,
  options: FactsDataApplierOptions = {},
) => {
  const start = Date.now();
  const showLogs = localStorage.getItem('facts_show_logs') || false;

  const showGroupsValues = formData?.show_groups_values || false;
  const groupsValuesName = formData?.groups_values_name || 'Значения групп';
  const addInfoColumn = formData?.add_info_column || false;
  const INFO_COLUMN_NAME = 'Границы сегмента (ценовой индекс %)';
  const INFO_COLUMN_NAME_TOTAL = 'Границы сегмента, руб.';

  const coordinateKeys: CoordinateKeys = {
    product: 'prod_tag',
    market: 'mkt_tag',
    period: 'per_name',
    fulldesc: 'fulldesc',
    totalMarket: '_TM',
    totalProduct: '_TP',
    totalProductTotalMarket: '_TP_TM',
    periodIdentifier: 'korus_period_type',
    addedDataIndefier: 'korus_added_data_indefier',
    periodTypes: {
      current: '_CUR',
      previous: '_COMP',
    },
  };

  // для графиков с разбиением на сегменты но без группировки по периоду добавляем второй запрос для рассчета общих данных по периоду
  const dropSecondQuery = formData.useGroups && !formData.group_by_period;

  // функция задача которой правильно передать выбранные периоды и в данных заменить числовое значение периода на текстовое если выбран единичный период (т к бэк присылает значение периода если выбрано одиночное значение - последний месяц или последняя неделя)
  const getSegmentGroupedData = () => {
    const result = json.result[json.result.length - 1];
    const oneElementPeriod = result.selected_period?.period?.length === 1;
    if (!result) return undefined;
    const data = result.virtual_table_data || result.data;

    if (oneElementPeriod) {
      const periodValue = result.selected_period?.period[0];
      const comparisonPeriodValue =
        result.selected_period?.comparison_period?.[0];

      data.forEach(el => {
        if (el[coordinateKeys.period] === periodValue) {
          el[coordinateKeys.period] = 'period';
        } else if (el[coordinateKeys.period] === comparisonPeriodValue) {
          el[coordinateKeys.period] = 'comparison_period';
        } else {
          el[coordinateKeys.period] = 'comparison_period_prev';
        }
      });
    }
    return {
      data,
      query: {
        colnames: result.colnames,
        selected_period: {
          period: ['period'],
          comparison_period: ['comparison_period'],
          comparison_period_prev: ['comparison_period_prev'],
        },
      },
    };
  };

  const segmentGroupedData = dropSecondQuery
    ? getSegmentGroupedData()
    : undefined;

  const newJson = {
    ...json,
    result: await Promise.all(
      json.result
        .filter((_, index: number) => (dropSecondQuery ? index !== 1 : true))
        .map(async (item: any, index: number) => {
          // Оптимизация: предварительно вычисляем метрики и колонки один раз
          const currentQuery = query.queries[index];
          const factsMapping = item.facts_mapping || json.facts_mapping || [];
          // estimated_facts - рассчитанные оценочно - их подписи помечаем звёздочкой
          const estimatedFacts: string[] =
            item.estimated_facts || json.estimated_facts || [];
          // Фильтруем и мапим метрики один раз
          const metricLabels: any[] = [];
          const metricAdoptedKeys: any[] = [];
          currentQuery.metrics.forEach((metric: any) => {
            if (typeof metric === 'object' && metric?.drop) return;

            const label = metric.label || metric;
            const name = metric.column?.column_name || metric;

            metricLabels.push(label);

            if (label !== name) {
              metricAdoptedKeys.push({ label, name });
            }
          });

          const columnLabels: any[] = [];
          const columnAdoptedKeys: any[] = [];
          currentQuery.columns.forEach((column: any) => {
            const label = column.label || column;
            const name = column.sqlExpression || column;

            columnLabels.push(label);

            if (label !== name) {
              columnAdoptedKeys.push({ label, name });
            }
          });

          const additionalProductLevels: string[] =
            formData.show_product_attribute_columns &&
            Array.isArray(formData.additional_product_levels)
              ? formData.additional_product_levels
              : [];

          const additionalSoftChars: string[] =
            formData.show_product_attribute_columns &&
            Array.isArray(formData.additional_soft_chars)
              ? formData.additional_soft_chars
              : [];

          const queryKeys = [
            ...(showGroupsValues ? [groupsValuesName] : []),
            ...metricLabels,
            ...columnLabels,
            ...additionalProductLevels,
            ...additionalSoftChars,
          ];

          // Преобразуем queryKeys в Set для быстрого поиска O(1) вместо O(n)
          const queryKeysSet = new Set(queryKeys);

          // формируем массив лейблов для замены на последних этапах для того чтобы график их прочитал если были заданы кастомные названия
          // Оптимизация: предварительно вычисляем мапы
          const resultAdoptedKeys = [
            ...metricAdoptedKeys,
            ...columnAdoptedKeys,
          ];

          const groupByCols =
            query.queries[index].post_processing?.find(
              (item: any) => item.operation === 'pivot',
            )?.options?.columns || [];

          // Преобразуем groupByCols в Set для быстрого поиска
          const groupByColsSet = new Set(groupByCols);

          const new_coltypes: any[] = [];
          const new_colnames = item.colnames.filter(
            (coltype: any, index: number) => {
              const found = queryKeysSet.has(coltype);
              if (found) {
                new_coltypes.push(item.coltypes[index]);
              }
              return found;
            },
          );

          const new_label_map = Object.entries(item.label_map)
            .filter(([key]) => queryKeysSet.has(key))
            .reduce((acc, [key, value]) => {
              acc[key] = value;
              return acc;
            }, {});

          // Используем асинхронную версию для больших массивов (> 20k элементов)
          const dataToProcess = item.virtual_table_data || item.data;
          console.log(
            'dataToProcess',
            dataToProcess.length,
            'keysLength',
            Object.keys(dataToProcess[0] || {})?.length,
          );
          // рассчитываем значения столбцов

          const { data: formedData, othersValue } = calculateColumnsValues(
            dataToProcess,
            formData,
            {
              ...item,
              // columns нужны fillMissingSelectorRows для sqlExpression groupby
              columns: currentQuery.columns || item.columns,
            },
            coordinateKeys,
            factsMapping,
            state,
          );

          const transformData = (formedData: any[] = []) => {
            if (showLogs) {
              console.log('formed data', formedData);
            }

            // заменяем название периодов на нормaльные
            // Оптимизация: используем map вместо forEach с мутацией для лучшей производительности
            // Кэшируем переводы периодов для избежания повторных вычислений
            const periodKey = coordinateKeys.period;
            const periodTranslationCache = new Map<string, string>();

            const addPeriodKeys = columnAdoptedKeys
              .filter(key => key.name === coordinateKeys.period)
              .map(key => key.label);

            const normalizedFormedData = formedData.map(element => {
              const periodValue = element[periodKey];
              if (!periodValue || typeof periodValue !== 'string') {
                return element;
              }

              let translatedPeriod = periodTranslationCache.get(periodValue);

              if (!translatedPeriod) {
                const [period, periodIdentifier] =
                  periodValue.split(joinSymbol);

                if (period === 'period') {
                  translatedPeriod = periodIdentifier
                    ? `${t('Period')}${joinSymbol}${periodIdentifier}`
                    : `${t('Period')}`;
                } else if (period === 'comparison_period') {
                  translatedPeriod = periodIdentifier
                    ? `${t(
                        'Comparison Period',
                      )}${joinSymbol}${periodIdentifier}`
                    : `${t('Comparison Period')}`;
                } else if (period === 'comparison_period_prev') {
                  translatedPeriod = periodIdentifier
                    ? `${t(
                        'Comparison Period - 1',
                      )}${joinSymbol}${periodIdentifier}`
                    : `${t('Comparison Period - 1')}`;
                } else {
                  translatedPeriod = periodValue;
                }

                periodTranslationCache.set(periodValue, translatedPeriod);
              }
              addPeriodKeys.forEach(key => {
                element[key] = translatedPeriod;
              });

              return {
                ...element,
                [periodKey]: translatedPeriod,
              };
            });

            // Используем нормализованные данные для дальнейшей обработки
            const processedFormedData = normalizedFormedData;

            // группируем данные по заданным условиям группировки

            let groupedData = processedFormedData;
            let valueForInfoColumn = null;
            if (formData.useGroups && state.selectors?.groupsEnabled) {
              const { data, totalValue } = groupsApplier(
                processedFormedData,
                formData,
                state,
                coordinateKeys,
                factsMapping,
                groupByCols,
                currentQuery,
                item,
                segmentGroupedData,
              );
              groupedData = data;
              valueForInfoColumn = totalValue;
            }

            if (showLogs) {
              console.log('grouped data', groupedData);
            }

            // рассчитываем факты для данных
            const factAppliedData = calculateFacts(
              groupedData,
              factsMapping,
              state,
              formData.show_null_facts,
            );

            if (showLogs) {
              console.log('fact applied data', factAppliedData);
            }

            const sortedData = sortData(
              factAppliedData,
              formData,
              coordinateKeys,
              item,
              findColLabel(query.queries[index]),
            );
            if (showLogs) {
              console.log('sortedData', sortedData);
            }
            const {
              data: mappedData,
              periodValues,
              periodRoleByLabel,
            } = addPeriodNameMapping(
              formData,
              sortedData,
              state.customizeOptions?.periodNameMapping,
              findColLabel(query.queries[index]).period,
              formPeriods(
                item,
                formData.group_by_period,
                false,
                Object.keys(sortedData[0] || {}).includes(
                  coordinateKeys.periodIdentifier,
                ),
              ),
              query.form_data?.selectors?.selectors ||
                state.selectors.selectors,
              item?.selected_period || {},
            );

            // для CSV: до cleanedData, пока целы prod_tag/mkt_tag
            const rawRows = options.collectRawRows
              ? mappedData.map((row: any) => ({ ...row }))
              : undefined;

            // Оптимизация: объединяем adoptDataKeys и cleanData в один проход для больших массивов
            // Предварительно вычисляем, какие ключи нужно заменить
            const firstItem = mappedData[0];
            const keysToAdopt = resultAdoptedKeys.filter(
              (item: any) =>
                firstItem && !Object.keys(firstItem).includes(item.label),
            );

            // Оптимизация для больших массивов: предварительно создаем Set для быстрого поиска
            const keysToAdoptMap = new Map<string, string>();
            keysToAdopt.forEach(({ name, label }: any) => {
              keysToAdoptMap.set(name, label);
            });

            // Оптимизированная версия: один проход вместо двух
            // Для больших массивов это дает значительный прирост производительности
            const dataLength = mappedData.length;
            const cleanedData = new Array(dataLength);

            for (let i = 0; i < dataLength; i++) {
              const item = mappedData[i];
              const newItem: any = {};

              // Сначала копируем все ключи, которые есть в queryKeysSet
              for (const key in item) {
                if (queryKeysSet.has(key)) {
                  newItem[key] = item[key];
                }
              }

              // Затем добавляем замененные ключи, если они нужны
              if (keysToAdoptMap.size > 0) {
                keysToAdoptMap.forEach((label, name) => {
                  if (queryKeysSet.has(label) && item[name] !== undefined) {
                    newItem[label] = item[name];
                  }
                });
              }

              cleanedData[i] = newItem;
            }

            if (showLogs) {
              console.log('cleaned data', cleanedData);
            }

            // добавляем информацию о группировке
            const infoAddedData = addInfoColumn
              ? addInfoColumnHelper(
                  cleanedData,
                  state,
                  coordinateKeys,
                  INFO_COLUMN_NAME,
                  INFO_COLUMN_NAME_TOTAL,
                  valueForInfoColumn,
                )
              : cleanedData;

            // группируем данные по заданным условиям
            const pivotRowKeys = [
              ...query.queries[index].columns
                .filter((column: any) => {
                  const label = column.label || column;
                  return !groupByColsSet.has(label);
                })
                .map((column: any) => column.label || column),
              ...additionalProductLevels,
              ...additionalSoftChars,
            ];
            const pivotedData = groupByCols.length
              ? sortData(
                  pivotByMulti(
                    infoAddedData,
                    pivotRowKeys,
                    groupByCols,
                    query.queries[index].metrics
                      .filter((metric: any) => {
                        if (typeof metric === 'object') {
                          const dropMetric = metric?.drop;
                          return !dropMetric;
                        }
                        return true;
                      })
                      .map((metric: any) => metric.label || metric),
                    {
                      aggregations: query.queries[index].metrics.reduce(
                        (acc: any, metric: any) => {
                          acc[metric.label || metric] =
                            metric.aggregate || 'SUM';
                          return acc;
                        },
                        {},
                      ),
                      preserveOrder: Boolean(
                        formData.use_sort_by_fact && formData.sort_by_fact,
                      ),
                    },
                  ),
                  formData,
                  coordinateKeys,
                  item,
                  findColLabel(query.queries[index]),
                  periodValues,
                )
              : infoAddedData;

            if (showLogs) {
              console.log('pivoted data', pivotedData);
            }

            return { pivotedData, periodValues, periodRoleByLabel, rawRows };
          };

          const {
            pivotedData: transformedData,
            periodValues,
            periodRoleByLabel,
            rawRows,
          } = transformData(formedData);
          const {
            pivotedData: othersData,
            periodValues: othersPeriodValues,
            rawRows: othersRawRows,
          } = othersValue
            ? transformData(othersValue)
            : {
                pivotedData: undefined,
                periodValues: undefined,
                rawRows: undefined,
              };

          // console.log(
          //   'dataSize: ',
          //   new TextEncoder().encode(JSON.stringify(transformedData)).length,
          // );
          // console.log(
          //   'dataSize: ',
          //   new TextEncoder().encode(JSON.stringify(transformedData[0])).length,
          //   transformedData[0],
          // );
          // console.log(
          //   'dataSize: ',
          //   new TextEncoder().encode(
          //     JSON.stringify(transformedData[0]?.['per_name']),
          //   ).length,
          //   transformedData[0]?.['per_name'],
          //   new TextEncoder().encode(
          //     JSON.stringify(transformedData[0]?.['Эконом']),
          //   ).length,
          //   transformedData[0]?.['Эконом'],
          // );
          // const bytesElemntsLength = item.data.map(
          //   (item: any) =>
          //     new TextEncoder().encode(JSON.stringify(item)).length,
          // );
          // const keysLength = Object.keys(item.data[0]).length;
          // const rowBytesLength =
          //   bytesElemntsLength.reduce((acc, cv) => acc + cv, 0) /
          //   bytesElemntsLength.length;
          // console.log(
          //   item,
          //   rowBytesLength,
          //   keysLength,
          //   rowBytesLength / keysLength,
          // );
          return {
            ...item,
            coltypes: addInfoColumn ? [...new_coltypes, 1] : new_coltypes,
            colnames: addInfoColumn
              ? [...new_colnames, INFO_COLUMN_NAME, INFO_COLUMN_NAME_TOTAL]
              : new_colnames,
            label_map: addInfoColumn
              ? {
                  ...new_label_map,
                  info: INFO_COLUMN_NAME,
                  info_total: INFO_COLUMN_NAME_TOTAL,
                }
              : new_label_map,
            mappingPeriodValues: periodValues,
            periodRoleByLabel,
            old_label_map: item.label_map,
            data: transformedData,
            othersData,
            estimatedFacts,
            ...(options.collectRawRows ? { rawRows, othersRawRows } : {}),
          };
        }),
    ),
  };

  //   console.log('formData', formData, json, newJson, state, query);
  const end = Date.now();
  console.log(
    `[factsDataApplier][${formData.slice_id}] Time: ${end - start}ms`,
  );
  return newJson;
};

// TODO  подумать вызвать formPeriods один раз
