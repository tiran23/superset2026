/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */
import React, {
  CSSProperties,
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  MouseEvent,
} from 'react';
import {
  ColumnInstance,
  ColumnWithLooseAccessor,
  DefaultSortTypes,
  Row,
} from 'react-table';
import { extent as d3Extent, max as d3Max } from 'd3-array';
import { FaSort } from '@react-icons/all-files/fa/FaSort';
import { FaSortDown as FaSortDesc } from '@react-icons/all-files/fa/FaSortDown';
import { FaSortUp as FaSortAsc } from '@react-icons/all-files/fa/FaSortUp';
import cx from 'classnames';
import {
  DataRecord,
  DataRecordValue,
  DTTM_ALIAS,
  ensureIsArray,
  GenericDataType,
  getNumberFormatter,
  getSelectedText,
  getTimeFormatterForGranularity,
  BinaryQueryObjectFilterClause,
  styled,
  css,
  t,
  tn,
  useTheme,
} from '@superset-ui/core';
import { isNumber } from 'lodash';
import {
  InfoCircleOutlined,
  CaretUpOutlined,
  CaretDownOutlined,
  MinusOutlined,
} from '@ant-design/icons';
import { Comparator, Tooltip } from '@superset-ui/chart-controls';
import { theme } from 'src/preamble';
import { CustomConditionalFormarringConfig } from 'src/explore/components/controls/ColumnIndexConfigControl/types';
import { store } from 'src/views/store';
import { setChartSetting } from 'src/dashboard/reducers/customizeSlice';
import { DataColumnMeta, TableChartTransformedProps } from './types';
import DataTable, {
  DataTableProps,
  SearchInputProps,
  SelectPageSizeRendererProps,
  SizeOption,
} from './DataTable';

import Styles from './Styles';
import { formatColumnValue } from './utils/formatValue';
import {
  autoWidthsToApply,
  clampToManualRange,
  columnBaseWidth,
  CONDITIONAL_FORMAT_ICON_WIDTH,
  createTextMeasurer,
  cssFont,
  manualColumnWidth,
  manualWidthRange,
  resolveColumnKind,
} from './utils/autoColumnWidth';
import { PAGE_SIZE_OPTIONS } from './consts';
import { updateExternalFormData } from './DataTable/utils/externalAPIs';
import getScrollBarSize from './DataTable/utils/getScrollBarSize';

type ValueRange = [number, number];
type ColumnConditionalFormattingConfig = {
  operator: Comparator;
  targetValue?: number;
  targetValueLeft?: number;
  targetValueRight?: number;
  figure?: 'triangle-down' | 'triangle-up' | 'dash';
  figureColor?: { r: number; g: number; b: number; a?: number };
};

interface TableSize {
  width: number;
  height: number;
}

const ACTION_KEYS = {
  enter: 'Enter',
  spacebar: 'Spacebar',
  space: ' ',
};

/**
 * Return sortType based on data type
 */
function getSortTypeByDataType(dataType: GenericDataType): DefaultSortTypes {
  if (dataType === GenericDataType.Temporal) {
    return 'datetime';
  }
  if (dataType === GenericDataType.String) {
    return 'alphanumeric';
  }
  return 'basic';
}

/**
 * Cell background width calculation for horizontal bar chart
 */
function cellWidth({
  value,
  valueRange,
  alignPositiveNegative,
}: {
  value: number;
  valueRange: ValueRange;
  alignPositiveNegative: boolean;
}) {
  const [minValue, maxValue] = valueRange;
  if (alignPositiveNegative) {
    const perc = Math.abs(Math.round((value / maxValue) * 100));
    return perc;
  }
  const posExtent = Math.abs(Math.max(maxValue, 0));
  const negExtent = Math.abs(Math.min(minValue, 0));
  const tot = posExtent + negExtent;
  const perc2 = Math.round((Math.abs(value) / tot) * 100);
  return perc2;
}

/**
 * Cell left margin (offset) calculation for horizontal bar chart elements
 * when alignPositiveNegative is not set
 */
function cellOffset({
  value,
  valueRange,
  alignPositiveNegative,
}: {
  value: number;
  valueRange: ValueRange;
  alignPositiveNegative: boolean;
}) {
  if (alignPositiveNegative) {
    return 0;
  }
  const [minValue, maxValue] = valueRange;
  const posExtent = Math.abs(Math.max(maxValue, 0));
  const negExtent = Math.abs(Math.min(minValue, 0));
  const tot = posExtent + negExtent;
  return Math.round((Math.min(negExtent + value, negExtent) / tot) * 100);
}

/**
 * Cell background color calculation for horizontal bar chart
 */
function cellBackground({
  value,
  colorPositiveNegative = false,
}: {
  value: number;
  colorPositiveNegative: boolean;
}) {
  // пока красим одним цветом
  return `rgba(90,193,137,0.5)`;
  const r = colorPositiveNegative && value < 0 ? 150 : 0;
  return `rgba(${r},0,0,0.2)`;
}

const getSignElement = (element: {
  figure?: 'triangle-down' | 'triangle-up' | 'dash';
  figureColor?: { r: number; g: number; b: number; a?: number };
}) => {
  const color = element.figureColor
    ? `rgba(${element.figureColor.r}, ${element.figureColor.g}, ${
        element.figureColor.b
      }, ${element.figureColor.a ?? 1})`
    : theme.colors.grayscale.base;
  if (element.figure === 'triangle-up') {
    return <CaretUpOutlined style={{ color }} />;
  }
  if (element.figure === 'triangle-down') {
    return <CaretDownOutlined style={{ color }} />;
  }
  if (element.figure === 'dash') {
    return <MinusOutlined style={{ color }} />;
  }

  return undefined;
};

const getSign = (value: number, cf: ColumnConditionalFormattingConfig) => {
  const targetValue = cf.targetValue ?? 0;
  const targetValueLeft = cf.targetValueLeft ?? 0;
  const targetValueRight = cf.targetValueRight ?? 0;
  if (cf.operator === Comparator.None) {
    return undefined;
  }
  if (cf.operator === Comparator.GreaterThan) {
    return value > targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.LessThan) {
    return value < targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.GreaterOrEqual) {
    return value >= targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.LessOrEqual) {
    return value <= targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.Equal) {
    return value === targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.NotEqual) {
    return value !== targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.Between) {
    return value > targetValueLeft && value < targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.BetweenOrEqual) {
    return value >= targetValueLeft && value <= targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.BetweenOrLeftEqual) {
    return value >= targetValueLeft && value < targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === Comparator.BetweenOrRightEqual) {
    return value > targetValueLeft && value <= targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  return undefined;
};

function SortIcon<D extends object>({ column }: { column: ColumnInstance<D> }) {
  const { isSorted, isSortedDesc } = column;
  let sortIcon = <FaSort />;
  if (isSorted) {
    sortIcon = isSortedDesc ? <FaSortDesc /> : <FaSortAsc />;
  }
  return sortIcon;
}

function SearchInput({ count, value, onChange }: SearchInputProps) {
  return (
    <span className="dt-global-filter">
      {t('Search')}{' '}
      <input
        className="form-control input-sm"
        placeholder={tn('search.num_records', count)}
        value={value}
        aria-label={t('Search %s records', count)}
        onChange={onChange}
      />
    </span>
  );
}

function SelectPageSize({
  options,
  current,
  onChange,
}: SelectPageSizeRendererProps) {
  return (
    <span className="dt-select-page-size form-inline">
      {t('page_size.show')}{' '}
      <select
        className="form-control input-sm"
        value={current}
        onBlur={() => {}}
        onChange={e => {
          onChange(Number((e.target as HTMLSelectElement).value));
        }}
      >
        {options.map(option => {
          const [size, text] = Array.isArray(option)
            ? option
            : [option, option];
          return (
            <option key={size} value={size}>
              {text}
            </option>
          );
        })}
      </select>{' '}
      {t('page_size.entries')}
    </span>
  );
}

const getNoResultsMessage = (filter: string) =>
  filter ? t('No matching records found') : t('No records found');

export default function TableChart<D extends DataRecord = DataRecord>(
  props: TableChartTransformedProps<D> & {
    sticky?: DataTableProps<D>['sticky'];
    columnIndexConfig: any[];
    showProductAttributeColumns?: boolean;
    additionalProductLevels?: string[];
    additionalSoftChars?: string[];
    tableValueFormatter: (value: number) => string;
    tableTooltipFormatter?: (value: number) => string;
    sliceId?: number;
    vizType?: string;
    factRowLimit?: number | null;
  },
) {
  const {
    timeGrain,
    height,
    width,
    data,
    totals,
    isRawRecords,
    rowCount = 0,
    columns: columnsMeta,
    alignPositiveNegative: defaultAlignPN = false,
    colorPositiveNegative: defaultColorPN = false,
    includeSearch = false,
    pageSize = 0,
    serverPagination = false,
    serverPaginationData,
    setDataMask,
    showCellBars = true,
    sortDesc = false,
    filters,
    sticky = true, // whether to use sticky header
    columnColorFormatters,
    allowRearrangeColumns = false,
    pinFirstRow = false,
    excludePinnedRowFromHistogram = false,
    pinFirstCol = false,
    disableLineWrap = false,
    onContextMenu,
    emitCrossFilters,
    columnIndexConfig,
    showProductAttributeColumns = false,
    additionalProductLevels = [],
    additionalSoftChars = [],
    tableValueFormatter,
    tableTooltipFormatter,
    sliceId,
    vizType,
    factRowLimit,
  } = props;

  const logicalIndexByRaw = useMemo(() => {
    const additionalLevelSet = new Set(
      showProductAttributeColumns
        ? [...additionalProductLevels, ...additionalSoftChars]
        : [],
    );
    let logical = 0;
    return columnsMeta.map(col => {
      if (additionalLevelSet.has(col.key)) {
        return -1;
      }
      const current = logical;
      logical += 1;
      return current;
    });
  }, [
    columnsMeta,
    showProductAttributeColumns,
    additionalProductLevels,
    additionalSoftChars,
  ]);

  const theme = useTheme();
  const measureBody = useMemo(
    () =>
      createTextMeasurer(
        cssFont(
          theme.typography.weights.normal,
          theme.typography.sizes.s,
          theme.typography.families.sansSerif,
        ),
      ),
    [theme],
  );
  const measureHeader = useMemo(
    () =>
      createTextMeasurer(
        cssFont(
          700,
          theme.typography.sizes.s,
          theme.typography.families.sansSerif,
        ),
      ),
    [theme],
  );
  // Bootstrap condensed cells: 5px padding. Header padding-right is reset to 0.
  // The sort icon sits to the right of the header text, so its width is part
  // of the column: 4px gap plus the icon itself.
  const tableBodyChrome = 5 + 5 + 1;
  const tableHeaderChrome = 5 + 1;
  const tableHeaderExtra = 4 + 14;
  const tableMinColumnWidth = Math.ceil(4.3 * theme.typography.sizes.s);

  const autoColumnWidths = useMemo(() => {
    const hidden = new Set(
      (columnIndexConfig ?? [])
        .filter(config => config.hideColumn)
        .map(config => config.columnIndex),
    );
    const visible = columnsMeta
      .map((column, index) => ({ column, index }))
      .filter(({ index }) => !hidden.has(logicalIndexByRaw[index] ?? index));
    // Sticky header reserves a scrollbar gutter, and the chart width passed in
    // is reduced by another scrollbar before it reaches the table.
    const availableWidth =
      width > 0 ? Math.max(0, width - getScrollBarSize() * 2) : 0;
    const specs = visible.map(({ column, index }) => {
      const logicalIndex = logicalIndexByRaw[index] ?? index;
      const indexConfig = (columnIndexConfig ?? []).find(
        config => config.columnIndex === logicalIndex,
      );
      const legacyWidth = Number(column.config?.columnWidth);
      const hasLegacyWidth = Number.isFinite(legacyWidth) && legacyWidth > 0;
      const hasIndexManualWidth = manualColumnWidth(indexConfig) != null;
      const values = data.map(row => row[column.key]);
      if (totals) {
        values.push(totals[column.key]);
      }
      const kind = resolveColumnKind(
        {
          isNumericType: column.dataType === GenericDataType.Numeric,
          isPercentMetric: column.isPercentMetric,
          isTemporal: column.dataType === GenericDataType.Temporal,
          isBoolean: column.dataType === GenericDataType.Boolean,
        },
        values,
      );
      const columnValueFormatter = indexConfig?.cellValueD3Format
        ? getNumberFormatter(indexConfig.cellValueD3Format)
        : undefined;
      const cells: Array<{ text: string; extra?: number; bold?: boolean }> =
        data.map(row => {
          const value = row[column.key];
          const [isHtml, defaultText] = formatColumnValue(
            column,
            value,
            tableValueFormatter,
          );
          const formatted =
            typeof value === 'number' && columnValueFormatter
              ? columnValueFormatter(value)
              : defaultText;
          const text = isHtml
            ? String(defaultText).replace(/<[^>]*>/g, '')
            : String(formatted ?? '');
          const hasIcon =
            typeof value === 'number' &&
            indexConfig?.conditionalFormatting?.some(
              (cf: ColumnConditionalFormattingConfig) =>
                getSign(value, cf)?.figure,
            );
          return {
            text,
            extra: hasIcon ? CONDITIONAL_FORMAT_ICON_WIDTH : 0,
          };
        });
      if (totals) {
        const totalValue = totals[column.key];
        if (index === 0) {
          cells.push({
            text: String(t('Summary')),
            extra: 14,
            bold: true,
          });
        } else if (totalValue !== undefined) {
          const [isHtml, defaultText] = formatColumnValue(column, totalValue);
          const formatted =
            typeof totalValue === 'number' && columnValueFormatter
              ? columnValueFormatter(totalValue)
              : defaultText;
          cells.push({
            text: isHtml
              ? String(defaultText).replace(/<[^>]*>/g, '')
              : String(formatted ?? ''),
            bold: true,
          });
        }
      }
      // Текст с переносом занимает самое длинное слово, без переноса — всю
      // строку, иначе хвост обрезается многоточием. Числа меряются целиком
      // в любом режиме.
      const measureContent = (contentKind: typeof kind) =>
        columnBaseWidth({
          kind: disableLineWrap ? 'numeric' : contentKind,
          headerText: String(column.label ?? ''),
          cells,
          measure: measureBody,
          measureBold: measureHeader,
          headerExtra: tableHeaderExtra,
          headerChrome: tableHeaderChrome,
          bodyChrome: tableBodyChrome,
          minWidth: tableMinColumnWidth,
        });
      // Старая ширина столбца рисуется как есть (ручной диапазон её только
      // зажимает), автоподбор её лишь резервирует. Она задаёт ширину
      // содержимого заголовка: при переносе строк (обычная раскладка таблицы)
      // сверху добавляется отступ ячейки, без переноса включается
      // table-layout: fixed, и колонка ровно этой ширины.
      if (hasLegacyWidth) {
        const legacyChrome = disableLineWrap ? 0 : tableHeaderChrome;
        const manualWidth =
          clampToManualRange(legacyWidth, indexConfig) + legacyChrome;
        return { kind, manualWidth, baseWidth: manualWidth };
      }
      // Ручной диапазон: ширина по содержимому, зажатая в мин/макс. Она
      // применяется точно, как у авто-колонок, и остаток не забирает.
      if (hasIndexManualWidth) {
        return {
          kind,
          grow: false,
          baseWidth: clampToManualRange(measureContent(kind), indexConfig),
        };
      }
      return {
        kind,
        // Additional product attributes are not in column_index_config.
        // Size them by content and keep leftover space off them, otherwise
        // the only unconfigured column absorbs the whole chart width.
        grow: logicalIndex < 0 ? false : undefined,
        baseWidth: measureContent(kind),
      };
    });
    const applied = autoWidthsToApply(specs, availableWidth);
    const byIndex: Array<number | undefined> = [];
    visible.forEach(({ index }, visibleIndex) => {
      byIndex[index] = applied[visibleIndex];
    });
    return byIndex;
  }, [
    columnIndexConfig,
    columnsMeta,
    data,
    disableLineWrap,
    logicalIndexByRaw,
    measureBody,
    measureHeader,
    tableBodyChrome,
    tableHeaderChrome,
    tableHeaderExtra,
    tableMinColumnWidth,
    tableValueFormatter,
    totals,
    width,
  ]);

  const timestampFormatter = useCallback(
    value => getTimeFormatterForGranularity(timeGrain)(value),
    [timeGrain],
  );
  const [tableSize, setTableSize] = useState<TableSize>({
    width: 0,
    height: 0,
  });
  // keep track of whether column order changed, so that column widths can too
  const [columnOrderToggle, setColumnOrderToggle] = useState(false);

  // only take relevant page size options
  const pageSizeOptions = useMemo(() => {
    const getServerPagination = (n: number) => n <= rowCount;
    return PAGE_SIZE_OPTIONS.filter(([n]) =>
      serverPagination ? getServerPagination(n) : n <= 2 * data.length,
    ) as SizeOption[];
  }, [data.length, rowCount, serverPagination]);

  // закреплённая строка (100% продукт/рынок) не участвует в шкале гистограмм
  // и рисуется без бара - так же, как в Excel-выгрузке. DataTable закрепляет
  // первую запись запроса и только без серверной пагинации
  const histogramSkippedRow =
    pinFirstRow && excludePinnedRowFromHistogram && !serverPagination
      ? data[0]
      : undefined;

  const getValueRange = useCallback(
    function getValueRange(key: string, alignPositiveNegative: boolean) {
      const scaleRows = histogramSkippedRow ? data.slice(1) : data;
      if (typeof scaleRows?.[0]?.[key] === 'number') {
        const nums = scaleRows.map(row => row[key]) as number[];
        return (
          alignPositiveNegative
            ? [0, d3Max(nums.map(Math.abs))]
            : d3Extent(nums)
        ) as ValueRange;
      }
      return null;
    },
    [data, histogramSkippedRow],
  );

  const isActiveFilterValue = useCallback(
    function isActiveFilterValue(key: string, val: DataRecordValue) {
      return !!filters && filters[key]?.includes(val);
    },
    [filters],
  );

  const getCrossFilterDataMask = (key: string, value: DataRecordValue) => {
    let updatedFilters = { ...(filters || {}) };
    if (filters && isActiveFilterValue(key, value)) {
      updatedFilters = {};
    } else {
      updatedFilters = {
        [key]: [value],
      };
    }
    if (
      Array.isArray(updatedFilters[key]) &&
      updatedFilters[key].length === 0
    ) {
      delete updatedFilters[key];
    }

    const groupBy = Object.keys(updatedFilters);
    const groupByValues = Object.values(updatedFilters);
    const labelElements: string[] = [];
    groupBy.forEach(col => {
      const isTimestamp = col === DTTM_ALIAS;
      const filterValues = ensureIsArray(updatedFilters?.[col]);
      if (filterValues.length) {
        const valueLabels = filterValues.map(value =>
          isTimestamp ? timestampFormatter(value) : value,
        );
        labelElements.push(`${valueLabels.join(', ')}`);
      }
    });

    return {
      dataMask: {
        extraFormData: {
          filters:
            groupBy.length === 0
              ? []
              : groupBy.map(col => {
                  const val = ensureIsArray(updatedFilters?.[col]);
                  if (!val.length)
                    return {
                      col,
                      op: 'IS NULL' as const,
                    };
                  return {
                    col,
                    op: 'IN' as const,
                    val: val.map(el =>
                      el instanceof Date ? el.getTime() : el!,
                    ),
                    grain: col === DTTM_ALIAS ? timeGrain : undefined,
                  };
                }),
        },
        filterState: {
          label: labelElements.join(', '),
          value: groupByValues.length ? groupByValues : null,
          filters:
            updatedFilters && Object.keys(updatedFilters).length
              ? updatedFilters
              : null,
        },
      },
      isCurrentValueSelected: isActiveFilterValue(key, value),
    };
  };

  const toggleFilter = useCallback(
    function toggleFilter(key: string, val: DataRecordValue) {
      if (!emitCrossFilters) {
        return;
      }
      setDataMask(getCrossFilterDataMask(key, val).dataMask);
    },
    [emitCrossFilters, getCrossFilterDataMask, setDataMask],
  );

  const getSharedStyle = (column: DataColumnMeta): CSSProperties => {
    const { isNumeric, config = {} } = column;
    const textAlign = config.horizontalAlign
      ? config.horizontalAlign
      : isNumeric
        ? 'right'
        : 'left';
    return {
      textAlign,
    };
  };

  const handleContextMenu =
    onContextMenu && !isRawRecords
      ? (
          value: D,
          cellPoint: {
            key: string;
            value: DataRecordValue;
            isMetric?: boolean;
          },
          clientX: number,
          clientY: number,
        ) => {
          const drillToDetailFilters: BinaryQueryObjectFilterClause[] = [];
          columnsMeta.forEach(col => {
            if (!col.isMetric) {
              const dataRecordValue = value[col.key];
              drillToDetailFilters.push({
                col: col.key,
                op: '==',
                val: dataRecordValue as string | number | boolean,
                formattedVal: formatColumnValue(col, dataRecordValue)[1],
              });
            }
          });
          onContextMenu(clientX, clientY, {
            drillToDetail: drillToDetailFilters,
            crossFilter: cellPoint.isMetric
              ? undefined
              : getCrossFilterDataMask(cellPoint.key, cellPoint.value),
            drillBy: cellPoint.isMetric
              ? undefined
              : {
                  filters: [
                    {
                      col: cellPoint.key,
                      op: '==',
                      val: cellPoint.value as string | number | boolean,
                    },
                  ],
                  groupbyFieldName: 'groupby',
                },
          });
        }
      : undefined;

  const getColumnConfigs = useCallback(
    (column: DataColumnMeta, i: number): ColumnWithLooseAccessor<D> => {
      const {
        key,
        label,
        isNumeric,
        dataType,
        isMetric,
        isPercentMetric,
        config = {},
      } = column;

      const logicalIndex = logicalIndexByRaw[i] ?? i;
      const columnIndexConfigItem =
        logicalIndex < 0
          ? undefined
          : columnIndexConfig.find(
              config => config.columnIndex === logicalIndex,
            );
      const columnWidth = Number.isNaN(Number(config.columnWidth))
        ? config.columnWidth
        : Number(config.columnWidth);
      const shouldWrapByWidth = Boolean(columnIndexConfigItem?.customWidth);
      const customWidthClassName = shouldWrapByWidth ? 'dt-custom-width' : '';
      // 0 и пустое поле значат «не задано»: максимум 0 схлопнул бы колонку
      // при замере в useSticky.
      const customWidthRange = manualWidthRange(columnIndexConfigItem);
      const minCustomWidth = shouldWrapByWidth
        ? customWidthRange.min ?? 0
        : undefined;
      const maxCustomWidth = customWidthRange.max;
      const constrainedColumnWidth =
        typeof columnWidth === 'number'
          ? Math.min(
              Math.max(columnWidth, minCustomWidth ?? columnWidth),
              maxCustomWidth ?? columnWidth,
            )
          : undefined;
      const widthHint = constrainedColumnWidth ?? columnWidth;
      const autoWidth = autoColumnWidths[i];
      // Точную ширину из автоподбора получают все колонки, кроме колонок
      // со старой шириной. У ручного диапазона это содержимое в его границах.
      const appliedAutoWidth = !(
        Number.isFinite(Number(columnWidth)) && Number(columnWidth) > 0
      )
        ? autoWidth
        : undefined;
      const columnValueFormatter = columnIndexConfigItem?.cellValueD3Format
        ? getNumberFormatter(columnIndexConfigItem.cellValueD3Format)
        : undefined;
      const columnTitleFormatter = columnIndexConfigItem?.cellTitleD3Format
        ? getNumberFormatter(columnIndexConfigItem.cellTitleD3Format)
        : undefined;

      // inline style for both th and td cell
      const sharedStyle: CSSProperties = getSharedStyle(column);
      if (columnIndexConfigItem?.customWidth) {
        sharedStyle.minWidth = minCustomWidth;
        if (maxCustomWidth) {
          sharedStyle.maxWidth = maxCustomWidth;
        }
        // Width remains content-driven; min/max act as hard constraints.
        if (constrainedColumnWidth !== undefined) {
          sharedStyle.width = constrainedColumnWidth;
        }
        sharedStyle.whiteSpace = 'normal';
        // Слово длиннее максимума колонки переносится по буквам, иначе
        // налезает на соседнюю колонку.
        sharedStyle.overflowWrap = 'anywhere';
        sharedStyle.wordBreak = 'normal';
      }
      if (appliedAutoWidth != null) {
        sharedStyle.width = appliedAutoWidth;
        sharedStyle.minWidth = appliedAutoWidth;
        sharedStyle.maxWidth = appliedAutoWidth;
        sharedStyle.boxSizing = 'border-box';
        if (isNumeric || isPercentMetric) {
          sharedStyle.whiteSpace = 'nowrap';
        }
      }

      const alignPositiveNegative =
        config.alignPositiveNegative === undefined
          ? defaultAlignPN
          : config.alignPositiveNegative;
      const colorPositiveNegative =
        config.colorPositiveNegative === undefined
          ? defaultColorPN
          : config.colorPositiveNegative;

      const { truncateLongCells } = config;

      const hasColumnColorFormatters =
        isNumeric &&
        Array.isArray(columnColorFormatters) &&
        columnColorFormatters.length > 0;

      const valueRange =
        !hasColumnColorFormatters &&
        (config.showCellBars === undefined
          ? showCellBars
          : config.showCellBars) &&
        (isMetric || isRawRecords || isPercentMetric) &&
        getValueRange(key, alignPositiveNegative);

      let className = '';
      if (emitCrossFilters && !isMetric) {
        className += ' dt-is-filter';
      }

      return {
        id: String(i), // to allow duplicate column keys
        ...(columnIndexConfigItem?.customWidth
          ? {
              minWidth: minCustomWidth,
              ...(maxCustomWidth !== undefined
                ? { maxWidth: maxCustomWidth }
                : {}),
              ...(constrainedColumnWidth !== undefined
                ? { width: constrainedColumnWidth }
                : {}),
            }
          : appliedAutoWidth != null
            ? {
                width: appliedAutoWidth,
                minWidth: appliedAutoWidth,
                maxWidth: appliedAutoWidth,
              }
            : {}),
        // must use custom accessor to allow `.` in column names
        // typing is incorrect in current version of `@types/react-table`
        // so we ask TS not to check.
        accessor: ((datum: D) => datum[key]) as never,
        Cell: ({ value, row }: { value: DataRecordValue; row: Row<D> }) => {
          const [isHtml, defaultText] = formatColumnValue(
            column,
            value,
            tableValueFormatter,
          );
          const formattedCellText =
            typeof value === 'number' && columnValueFormatter
              ? columnValueFormatter(value)
              : defaultText;
          const html = isHtml ? { __html: defaultText } : undefined;

          let backgroundColor;
          if (hasColumnColorFormatters) {
            columnColorFormatters!
              .filter(formatter => formatter.column === column.key)
              .forEach(formatter => {
                const formatterResult =
                  value || value === 0
                    ? formatter.getColorFromValue(value as number)
                    : false;
                if (formatterResult) {
                  backgroundColor = formatterResult;
                }
              });
          }

          let signElement: React.ReactNode | undefined;
          if (columnIndexConfigItem?.conditionalFormatting?.length > 0) {
            columnIndexConfigItem?.conditionalFormatting.forEach(
              (cf: ColumnConditionalFormattingConfig) => {
                const signFound = getSign(value as number, cf);
                if (signFound) {
                  signElement = getSignElement(signFound);
                }
              },
            );
          }

          const StyledCell = styled.td`
            text-align: ${sharedStyle.textAlign};
            white-space: ${shouldWrapByWidth
              ? 'normal'
              : appliedAutoWidth != null && (isNumeric || isPercentMetric)
                ? 'nowrap'
                : value instanceof Date
                  ? 'nowrap'
                  : undefined};
            position: relative;
            background: ${backgroundColor || undefined};
            box-sizing: ${appliedAutoWidth != null ? 'border-box' : undefined};
            width: ${appliedAutoWidth != null
              ? `${appliedAutoWidth}px`
              : undefined};
            min-width: ${appliedAutoWidth != null
              ? `${appliedAutoWidth}px`
              : columnIndexConfigItem?.customWidth &&
                  columnIndexConfigItem?.minWidth !== undefined
                ? `${columnIndexConfigItem.minWidth}px`
                : columnIndexConfigItem?.customWidth
                  ? '0px'
                  : undefined};
            max-width: ${appliedAutoWidth != null
              ? `${appliedAutoWidth}px`
              : columnIndexConfigItem?.customWidth &&
                  columnIndexConfigItem?.maxWidth
                ? `${columnIndexConfigItem.maxWidth}px`
                : undefined};
            overflow-wrap: ${shouldWrapByWidth ? 'anywhere' : undefined};
            word-break: ${shouldWrapByWidth ? 'normal' : undefined};
            border-left: ${columnIndexConfigItem?.borderLeft
              ? `2px solid ${theme.colors.grayscale.base}`
              : undefined};
            border-right: ${columnIndexConfigItem?.borderRight
              ? `2px solid ${theme.colors.grayscale.base}`
              : undefined};
          `;
          const cellBarStyles = css`
            position: absolute;
            height: 100%;
            display: block;
            top: 0;
            ${valueRange &&
            columnIndexConfigItem?.showHistogram &&
            row.original !== histogramSkippedRow &&
            `
                width: ${`${cellWidth({
                  value: value as number,
                  valueRange,
                  alignPositiveNegative,
                })}%`};
                left: ${`${cellOffset({
                  value: value as number,
                  valueRange,
                  alignPositiveNegative,
                })}%`};
                background-color: ${cellBackground({
                  value: value as number,
                  colorPositiveNegative,
                })};
              `}
          `;

          const cellProps = {
            // show raw number in title in case of numeric values
            title:
              typeof value === 'number'
                ? columnTitleFormatter?.(value) ??
                  tableTooltipFormatter?.(value) ??
                  String(value)
                : undefined,
            onClick:
              emitCrossFilters && !valueRange && !isMetric
                ? () => {
                    // allow selecting text in a cell
                    if (!getSelectedText()) {
                      toggleFilter(key, value);
                    }
                  }
                : undefined,
            onContextMenu: (e: MouseEvent) => {
              if (handleContextMenu) {
                e.preventDefault();
                e.stopPropagation();
                handleContextMenu(
                  row.original,
                  { key, value, isMetric },
                  e.nativeEvent.clientX,
                  e.nativeEvent.clientY,
                );
              }
            },
            className: [
              className,
              customWidthClassName,
              value == null ? 'dt-is-null' : '',
              isActiveFilterValue(key, value) ? ' dt-is-active-filter' : '',
            ].join(' '),
          };
          const htmlPlainText = html
            ? String(defaultText).replace(/<[^>]*>/g, '')
            : '';
          if (html) {
            if (disableLineWrap) {
              return (
                <StyledCell {...cellProps}>
                  <div
                    className="dt-no-wrap-cell"
                    title={htmlPlainText}
                    // eslint-disable-next-line react/no-danger
                    dangerouslySetInnerHTML={html}
                  />
                </StyledCell>
              );
            }
            if (truncateLongCells) {
              // eslint-disable-next-line react/no-danger
              return (
                <StyledCell {...cellProps}>
                  <div
                    className={
                      shouldWrapByWidth ? undefined : 'dt-truncate-cell'
                    }
                    style={
                      widthHint
                        ? shouldWrapByWidth
                          ? {
                              width: widthHint,
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                              wordBreak: 'normal',
                            }
                          : { width: widthHint }
                        : shouldWrapByWidth
                          ? {
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                              wordBreak: 'normal',
                            }
                          : undefined
                    }
                    dangerouslySetInnerHTML={html}
                  />
                </StyledCell>
              );
            }
            // eslint-disable-next-line react/no-danger
            return <StyledCell {...cellProps} dangerouslySetInnerHTML={html} />;
          }
          // If cellProps renders textContent already, then we don't have to
          // render `Cell`. This saves some time for large tables.
          if (disableLineWrap) {
            return (
              <StyledCell {...cellProps}>
                {valueRange && (
                  <div
                    className={cx(
                      'cell-bar',
                      isNumber(value) && value < 0 ? 'negative' : 'positive',
                    )}
                    css={cellBarStyles}
                  />
                )}
                <div
                  className="dt-no-wrap-cell"
                  title={String(formattedCellText ?? '')}
                >
                  {formattedCellText}
                  {signElement}
                </div>
              </StyledCell>
            );
          }
          return (
            <StyledCell {...cellProps}>
              {valueRange && (
                <div
                  /* The following classes are added to support custom CSS styling */
                  className={cx(
                    'cell-bar',
                    isNumber(value) && value < 0 ? 'negative' : 'positive',
                  )}
                  css={cellBarStyles}
                />
              )}
              {truncateLongCells ? (
                <div
                  className={shouldWrapByWidth ? undefined : 'dt-truncate-cell'}
                  style={
                    widthHint
                      ? shouldWrapByWidth
                        ? {
                            width: widthHint,
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                            wordBreak: 'normal',
                          }
                        : { width: widthHint }
                      : shouldWrapByWidth
                        ? {
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                            wordBreak: 'normal',
                          }
                        : undefined
                  }
                >
                  {formattedCellText}
                  {signElement}
                </div>
              ) : (
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent:
                      sharedStyle.textAlign === 'center'
                        ? 'center'
                        : sharedStyle.textAlign === 'right'
                          ? 'flex-end'
                          : 'flex-start',
                    wordBreak: 'normal',
                  }}
                >
                  {formattedCellText}
                  {signElement}
                </span>
              )}
            </StyledCell>
          );
        },
        Header: ({ column: col, onClick, style, onDragStart, onDrop }) => (
          <th
            title={t('Shift + Click to sort by multiple columns')}
            className={[
              className,
              customWidthClassName,
              col.isSorted ? 'is-sorted' : '',
            ].join(' ')}
            style={{
              ...sharedStyle,
              ...style,
            }}
            tabIndex={0}
            onKeyDown={(e: React.KeyboardEvent<HTMLElement>) => {
              // programatically sort column on keypress
              if (Object.values(ACTION_KEYS).includes(e.key)) {
                col.toggleSortBy();
              }
            }}
            onClick={(e: React.MouseEvent<HTMLElement>) => {
              if (onClick) onClick(e);
            }}
            data-column-name={col.id}
            data-custom-min-width={minCustomWidth}
            data-custom-max-width={maxCustomWidth}
            {...(allowRearrangeColumns && {
              draggable: 'true',
              onDragStart,
              onDragOver: e => e.preventDefault(),
              onDragEnter: e => e.preventDefault(),
              onDrop,
            })}
          >
            {/* can't use `columnWidth &&` because it may also be zero */}
            {widthHint || appliedAutoWidth != null ? (
              // column width hint
              <div
                style={{
                  width: appliedAutoWidth ?? widthHint,
                  height: 0.01,
                }}
              />
            ) : null}
            <div
              data-column-name={col.id}
              css={{
                display: 'block',
                maxWidth: '100%',
                minWidth: 0,
                paddingRight: tableHeaderExtra,
              }}
            >
              <span
                data-column-name={col.id}
                css={{
                  display: 'block',
                  whiteSpace: 'normal',
                  // В ручной колонке слово заголовка длиннее максимума
                  // переносится по буквам.
                  overflowWrap: shouldWrapByWidth ? 'anywhere' : 'normal',
                  wordBreak: 'normal',
                  overflow: 'visible',
                }}
              >
                {label}
              </span>
            </div>
            <span
              css={css`
                position: absolute;
                top: 50%;
                right: 0;
                transform: translateY(-50%);
                line-height: 1;
                & svg {
                  margin: 0;
                }
              `}
            >
              <SortIcon column={col} />
            </span>
          </th>
        ),
        Footer: totals ? (
          i === 0 ? (
            <th>
              <div
                css={css`
                  display: flex;
                  align-items: center;
                  & svg {
                    margin-left: ${theme.gridUnit}px;
                    color: ${theme.colors.grayscale.dark1} !important;
                  }
                `}
              >
                {t('Summary')}
                <Tooltip
                  overlay={t(
                    'Show total aggregations of selected metrics. Note that row limit does not apply to the result.',
                  )}
                >
                  <InfoCircleOutlined />
                </Tooltip>
              </div>
            </th>
          ) : (
            <td className={customWidthClassName} style={sharedStyle}>
              <strong>{formatColumnValue(column, totals[key])[1]}</strong>
            </td>
          )
        ) : undefined,
        sortDescFirst: sortDesc,
        sortType: getSortTypeByDataType(dataType),
      };
    },
    [
      defaultAlignPN,
      defaultColorPN,
      emitCrossFilters,
      getValueRange,
      isActiveFilterValue,
      isRawRecords,
      showCellBars,
      sortDesc,
      toggleFilter,
      totals,
      columnColorFormatters,
      columnOrderToggle,
      disableLineWrap,
      logicalIndexByRaw,
      histogramSkippedRow,
      autoColumnWidths,
    ],
  );
  const columnsToDrop = columnIndexConfig
    .filter(config => config.hideColumn)
    .map(config => config.columnIndex);
  const columns = useMemo(
    () =>
      columnsMeta
        .map(getColumnConfigs)
        .filter(
          (_, index) =>
            !columnsToDrop.includes(logicalIndexByRaw[index] ?? index),
        ),
    [columnsMeta, getColumnConfigs, columnsToDrop, logicalIndexByRaw],
  );
  const defaultSortBy = useMemo(() => {
    const foundDefaultSort = columnIndexConfig.find(
      config => config.defaultSort === 'asc' || config.defaultSort === 'desc',
    );
    if (!foundDefaultSort || foundDefaultSort.hideColumn) {
      return [];
    }
    return [
      {
        id: String(foundDefaultSort.columnIndex),
        desc: foundDefaultSort.defaultSort === 'desc',
      },
    ];
  }, [columnIndexConfig]);

  const handleServerPaginationChange = useCallback(
    (pageNumber: number, pageSize: number) => {
      updateExternalFormData(setDataMask, pageNumber, pageSize);
    },
    [setDataMask],
  );

  const handleSizeChange = useCallback(
    ({ width, height }: { width: number; height: number }) => {
      setTableSize({ width, height });
    },
    [],
  );

  useLayoutEffect(() => {
    // After initial load the table should resize only when the new sizes
    // Are not only scrollbar updates, otherwise, the table would twicth
    const scrollBarSize = getScrollBarSize();
    const { width: tableWidth, height: tableHeight } = tableSize;
    // Table is increasing its original size
    if (
      width - tableWidth > scrollBarSize ||
      height - tableHeight > scrollBarSize
    ) {
      handleSizeChange({
        width: width - scrollBarSize,
        height: height - scrollBarSize,
      });
    } else if (
      tableWidth - width > scrollBarSize ||
      tableHeight - height > scrollBarSize
    ) {
      // Table is decreasing its original size
      handleSizeChange({
        width,
        height,
      });
    }
  }, [width, height, handleSizeChange, tableSize]);

  const handleSortChange = useCallback(
    (sortBy: Array<{ id: string; desc: boolean }>) => {
      if (!sliceId) return;
      store.dispatch(
        setChartSetting({
          sliceId,
          vizType: vizType || 'table',
          settings: {
            sortColumns: sortBy.map(s => ({
              column: s.id,
              order: s.desc ? ('desc' as const) : ('asc' as const),
            })),
          },
          immediate: true,
        }),
      );
    },
    [sliceId, vizType],
  );

  const { width: widthFromState, height: heightFromState } = tableSize;

  return (
    <Styles
      pinFirstCol={pinFirstCol}
      pinFirstRow={pinFirstRow}
      disableLineWrap={disableLineWrap}
    >
      <DataTable<D>
        columns={columns}
        data={data}
        initialState={{ sortBy: defaultSortBy }}
        rowCount={rowCount}
        tableClassName="table table-striped table-condensed"
        pageSize={pageSize}
        serverPaginationData={serverPaginationData}
        pageSizeOptions={pageSizeOptions}
        width={widthFromState}
        height={heightFromState}
        serverPagination={serverPagination}
        onServerPaginationChange={handleServerPaginationChange}
        onColumnOrderChange={() => setColumnOrderToggle(!columnOrderToggle)}
        // 9 page items in > 340px works well even for 100+ pages
        maxPageItemCount={width > 340 ? 9 : 7}
        noResults={getNoResultsMessage}
        searchInput={includeSearch && SearchInput}
        selectPageSize={pageSize !== null && SelectPageSize}
        // not in use in Superset, but needed for unit tests
        sticky={sticky}
        pinFirstRow={pinFirstRow}
        onSortChange={handleSortChange}
        rowDisplayLimit={factRowLimit ?? undefined}
      />
    </Styles>
  );
}
