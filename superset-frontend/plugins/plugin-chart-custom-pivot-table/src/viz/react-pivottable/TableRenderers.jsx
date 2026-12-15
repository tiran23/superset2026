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

import React from 'react';
import { getNumberFormatter, styled, t } from '@superset-ui/core';
import PropTypes from 'prop-types';
import {
  CaretUpOutlined,
  CaretDownOutlined,
  LeftOutlined,
  RightOutlined,
  DoubleLeftOutlined,
  DoubleRightOutlined,
  MinusOutlined,
} from '@ant-design/icons';
import {
  PivotData,
  flatKey,
  formatHeader,
  localizeRowAttrSpans,
} from './utilities';
import { Styles } from './Styles';
import {
  autoWidthsToApply,
  clampToManualRange,
  columnBaseWidth,
  CONDITIONAL_FORMAT_ICON_WIDTH,
  createTextMeasurer,
  cssFont,
  manualColumnWidth,
  manualWidthRange,
  widestWordWidth,
} from '../../../../plugin-chart-table/src/utils/autoColumnWidth';

const METRIC_KEY = t('Metric');

const StyledButton = styled.button`
  background-color: ${({ theme }) => theme.colors.grayscale.light5};
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
  border-radius: ${({ theme }) => theme.borderRadius}px;
  padding: 4px 8px;
  font-size: ${({ theme }) => theme.typography.sizes.s}px;
  font-weight: ${({ theme }) => theme.typography.weights.normal};
  line-height: 1.4;
  outline: none;
  cursor: pointer;
  &:disabled {
    color: ${({ theme }) => theme.colors.grayscale.light3};
    border: none;
  }
`;

const parseLabel = value => {
  if (typeof value === 'string') {
    if (value === 'metric') return t('metric');
    return value;
  }
  if (typeof value === 'number') {
    return value;
  }
  return String(value);
};

const DEFAULT_TEXT_COLUMN_MIN_WIDTH = 200;
const DEFAULT_NUMERIC_COLUMN_MIN_WIDTH = 100;

const textColumnMinWidth = attrName =>
  attrName === METRIC_KEY ? undefined : DEFAULT_TEXT_COLUMN_MIN_WIDTH;

// Перенос и обрезка текста в колонке с ручной шириной.
const customWrapStyle = disableLineWrap => ({
  whiteSpace: disableLineWrap ? 'nowrap' : 'normal',
  overflowWrap: 'break-word',
  ...(disableLineWrap && {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  }),
});

const autoWidthStyle = (
  config,
  disableLineWrap,
  defaultMinWidth,
  autoWidth,
  nowrap,
) => {
  if (autoWidth == null) {
    return getCustomWidthStyle(config, disableLineWrap, defaultMinWidth);
  }
  // Подобранная ширина применяется точно. У ручной колонки она уже зажата
  // в её мин/макс, а текст переносится и обрезается по правилам ручной колонки.
  const exactWidth = {
    width: autoWidth,
    minWidth: autoWidth,
    maxWidth: autoWidth,
    boxSizing: 'border-box',
  };
  if (manualColumnWidth(config) != null) {
    return { ...exactWidth, ...customWrapStyle(disableLineWrap) };
  }
  return {
    ...exactWidth,
    ...((nowrap || disableLineWrap) && {
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    }),
  };
};

const getCustomWidthStyle = (config, disableLineWrap, defaultMinWidth) => {
  // 0 и пустое поле значат «не задано»: мин берётся по умолчанию,
  // макс не ограничивает.
  const { min, max } = manualWidthRange(config);
  const minWidth = min ?? defaultMinWidth;
  if (!config?.customWidth) {
    return minWidth == null ? undefined : { minWidth };
  }

  return { minWidth, maxWidth: max, ...customWrapStyle(disableLineWrap) };
};

const getSignElement = element => {
  const { figure, figureColor } = element;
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

const getSign = (value, cf) => {
  const targetValue = cf.targetValue ?? 0;
  const targetValueLeft = cf.targetValueLeft ?? 0;
  const targetValueRight = cf.targetValueRight ?? 0;
  if (cf.operator === 'None') {
    return undefined;
  }
  if (cf.operator === '>') {
    return value > targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '<') {
    return value < targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '≥') {
    return value >= targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '≤') {
    return value <= targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '=') {
    return value === targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '≠') {
    return value !== targetValue
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '< x <') {
    return value > targetValueLeft && value < targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '≤ x ≤') {
    return value >= targetValueLeft && value <= targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '≤ x <') {
    return value >= targetValueLeft && value < targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  if (cf.operator === '< x ≤') {
    return value > targetValueLeft && value <= targetValueRight
      ? { figure: cf.figure, figureColor: cf.figureColor }
      : undefined;
  }
  return undefined;
};

const HeaderCell = ({
  value,
  namesMapping = {},
  onArrowClick,
  // arrowIcon,
  extraContent,
  isVertical,
  title,
}) => {
  const name = namesMapping[value] || value;

  const label = parseLabel(name);

  const labelNode = isVertical ? (
    <div className="header-cell" title={title || name}>
      <div className="pivot-rotated-header">{formatHeader(label)}</div>
    </div>
  ) : (
    <span className="toggle-val">{label}</span>
  );

  return (
    <span
      className="toggle-wrapper"
      style={{
        cursor: onArrowClick ? 'pointer' : 'default',
        paddingBottom: extraContent ? 14 : undefined,
      }}
    >
      {labelNode}
      {extraContent && (
        <span
          className="pvtSortIconAnchor"
          style={{
            position: 'absolute',
            right: 2,
            bottom: 2,
            cursor: 'default',
            lineHeight: 1,
          }}
        >
          {extraContent}
        </span>
      )}
    </span>
  );
};

function renderHeader(props) {
  const {
    value,
    namesMapping,
    onArrowClick,
    // arrowIcon,
    extraContent,
    isLeaf = true,
    columnIndex,
    columnIndexConfig = [],
    rotateHeadersStartIndex,
    totalVisibleColumns,
  } = props;

  const cfg = Array.isArray(columnIndexConfig)
    ? columnIndexConfig.find(item => item.columnIndex === columnIndex)
    : undefined;

  const rotationThreshold =
    typeof rotateHeadersStartIndex === 'number' && rotateHeadersStartIndex > 0
      ? rotateHeadersStartIndex
      : null;

  const shouldRotateAuto =
    isLeaf &&
    rotationThreshold !== null &&
    totalVisibleColumns >= rotationThreshold;

  const isVerticalByConfig =
    cfg?.isVerticalOrHorizontal === true ||
    (cfg?.columnLength && String(value).length > cfg.columnLength);

  const finalIsVertical = shouldRotateAuto || isVerticalByConfig;

  return (
    <HeaderCell
      value={value}
      namesMapping={namesMapping}
      onArrowClick={onArrowClick}
      // arrowIcon={arrowIcon}
      extraContent={extraContent}
      isVertical={finalIsVertical}
    />
  );
}

export class TableRenderer extends React.Component {
  constructor(props) {
    super(props);

    // We need state to record which entries are collapsed and which aren't.
    // This is an object with flat-keys indicating if the corresponding rows
    // should be collapsed.

    this.state = {
      collapsedRows: {},
      collapsedCols: {},
      page: 1,
      theadHeight: 0,
      pinnedRowFlatKey: null,
    };

    this.clickHeaderHandler = this.clickHeaderHandler.bind(this);
    this.clickHandler = this.clickHandler.bind(this);
    this.setPage = this.setPage.bind(this);
    this.updateTheadHeight = this.updateTheadHeight.bind(this);
    this.theadRef = React.createRef();
  }

  componentDidMount() {
    this.updateTheadHeight();
    window.addEventListener('resize', this.updateTheadHeight);

    const { tableOptions } = this.props;
    if (tableOptions?.pinFirstRow && this.lastVisibleRowKeys?.length) {
      const firstKey = this.lastVisibleRowKeys[0];
      const firstFlatKey = firstKey ? flatKey(firstKey) : null;
      if (firstFlatKey && this.state.pinnedRowFlatKey !== firstFlatKey) {
        this.setState({ pinnedRowFlatKey: firstFlatKey });
      }
    }
  }

  componentDidUpdate(prevProps) {
    this.updateTheadHeight();

    const prevPinFirstRow = prevProps.tableOptions
      ? prevProps.tableOptions.pinFirstRow
      : false;
    const currentPinFirstRow = this.props.tableOptions
      ? this.props.tableOptions.pinFirstRow
      : false;

    if (!prevPinFirstRow && currentPinFirstRow && this.lastVisibleRowKeys) {
      const firstKey = this.lastVisibleRowKeys[0];
      const firstFlatKey = firstKey ? flatKey(firstKey) : null;
      if (firstFlatKey && this.state.pinnedRowFlatKey !== firstFlatKey) {
        this.setState({ pinnedRowFlatKey: firstFlatKey });
      }
    }

    if (prevPinFirstRow && !currentPinFirstRow && this.state.pinnedRowFlatKey) {
      this.setState({ pinnedRowFlatKey: null });
    }
  }

  componentWillUnmount() {
    window.removeEventListener('resize', this.updateTheadHeight);
  }

  updateTheadHeight() {
    const thead = this.theadRef.current;
    if (!thead) {
      return;
    }
    const { height } = thead.getBoundingClientRect();
    if (height && height !== this.state.theadHeight) {
      this.setState({ theadHeight: height });
    }
    // Each header row sticks below the rows above it, so the whole header
    // stays visible instead of later rows covering earlier ones at top: 0.
    let top = 0;
    Array.from(thead.children).forEach(row => {
      if (row.tagName !== 'TR') {
        return;
      }
      row.style.setProperty('--header-row-top', `${top}px`);
      top += row.getBoundingClientRect().height;
    });
  }

  setPage(page) {
    this.setState({ page });
  }

  getBasePivotSettings() {
    // One-time extraction of pivot settings that we'll use throughout the render.

    const { props } = this;
    const colAttrs = props.cols;
    const rowAttrs = props.rows;

    const tableOptions = {
      rowTotals: true,
      colTotals: true,
      ...props.tableOptions,
    };
    const rowTotals = tableOptions.rowTotals || colAttrs.length === 0;
    const colTotals = tableOptions.colTotals || rowAttrs.length === 0;

    const namesMapping = props.namesMapping || {};
    const subtotalOptions = {
      // arrowCollapsed: '\u25B2',
      // arrowExpanded: '\u25BC',
      ...props.subtotalOptions,
    };

    const colSubtotalDisplay = {
      displayOnTop: false,
      enabled: tableOptions.colSubTotals,
      // Hide partial (subtotal) keys while children are expanded. When false,
      // every parent key is rendered as its own column — empty market headers
      // with no product row — and duplicate React keys make them multiply on
      // each re-render (e.g. opening the context menu).
      hideOnExpand: true,
      ...subtotalOptions.colSubtotalDisplay,
    };

    const rowSubtotalDisplay = {
      displayOnTop: false,
      enabled: tableOptions.rowSubTotals,
      hideOnExpand: true,
      ...subtotalOptions.rowSubtotalDisplay,
    };

    const pivotData = new PivotData(props, {
      rowEnabled: rowSubtotalDisplay.enabled,
      colEnabled: colSubtotalDisplay.enabled,
      rowPartialOnTop: rowSubtotalDisplay.displayOnTop,
      colPartialOnTop: colSubtotalDisplay.displayOnTop,
    });
    const rowKeys = pivotData.getRowKeys();
    const colKeys = pivotData.getColKeys();

    // Also pre-calculate all the callbacks for cells, etc... This is nice to have to
    // avoid re-calculations of the call-backs on cell expansions, etc...
    const cellCallbacks = {};
    const rowTotalCallbacks = {};
    const colTotalCallbacks = {};
    let grandTotalCallback = null;
    if (tableOptions.clickCallback) {
      rowKeys.forEach(rowKey => {
        const flatRowKey = flatKey(rowKey);
        if (!(flatRowKey in cellCallbacks)) {
          cellCallbacks[flatRowKey] = {};
        }
        colKeys.forEach(colKey => {
          cellCallbacks[flatRowKey][flatKey(colKey)] = this.clickHandler(
            pivotData,
            rowKey,
            colKey,
          );
        });
      });

      // Add in totals as well.
      if (rowTotals) {
        rowKeys.forEach(rowKey => {
          rowTotalCallbacks[flatKey(rowKey)] = this.clickHandler(
            pivotData,
            rowKey,
            [],
          );
        });
      }
      if (colTotals) {
        colKeys.forEach(colKey => {
          colTotalCallbacks[flatKey(colKey)] = this.clickHandler(
            pivotData,
            [],
            colKey,
          );
        });
      }
      if (rowTotals && colTotals) {
        grandTotalCallback = this.clickHandler(pivotData, [], []);
      }
    }

    return {
      pivotData,
      colAttrs,
      rowAttrs,
      colKeys,
      rowKeys,
      rowTotals,
      colTotals,
      // arrowCollapsed: subtotalOptions.arrowCollapsed,
      // arrowExpanded: subtotalOptions.arrowExpanded,
      colSubtotalDisplay,
      rowSubtotalDisplay,
      cellCallbacks,
      rowTotalCallbacks,
      colTotalCallbacks,
      grandTotalCallback,
      namesMapping,
    };
  }

  clickHandler(pivotData, rowValues, colValues) {
    const colAttrs = this.props.cols;
    const rowAttrs = this.props.rows;
    const value = pivotData.getAggregator(rowValues, colValues).value();
    const filters = {};
    const colLimit = Math.min(colAttrs.length, colValues.length);
    for (let i = 0; i < colLimit; i += 1) {
      const attr = colAttrs[i];
      if (colValues[i] !== null) {
        filters[attr] = colValues[i];
      }
    }
    const rowLimit = Math.min(rowAttrs.length, rowValues.length);
    for (let i = 0; i < rowLimit; i += 1) {
      const attr = rowAttrs[i];
      if (rowValues[i] !== null) {
        filters[attr] = rowValues[i];
      }
    }
    return e =>
      this.props.tableOptions.clickCallback(e, value, filters, pivotData);
  }

  clickHeaderHandler(
    pivotData,
    values,
    attrs,
    attrIdx,
    callback,
    isSubtotal = false,
    isGrandTotal = false,
  ) {
    const filters = {};
    for (let i = 0; i <= attrIdx; i += 1) {
      const attr = attrs[i];
      filters[attr] = values[i];
    }
    return e => {
      if (!Object.keys(filters).includes(METRIC_KEY)) {
        const metrics = pivotData.colKeys
          .filter(colKey => colKey.includes(values[attrIdx]))
          .map(arr => arr[arr.length - 1]);
      }

      return callback(
        e,
        values[attrIdx],
        filters,
        pivotData,
        isSubtotal,
        isGrandTotal,
      );
    };
  }

  collapseAttr(rowOrCol, attrIdx, allKeys) {
    return e => {
      // Collapse an entire attribute.
      e.stopPropagation();
      const keyLen = attrIdx + 1;
      const collapsed = allKeys.filter(k => k.length === keyLen).map(flatKey);

      const updates = {};
      collapsed.forEach(k => {
        updates[k] = true;
      });

      if (rowOrCol) {
        this.setState(state => ({
          collapsedRows: { ...state.collapsedRows, ...updates },
        }));
      } else {
        this.setState(state => ({
          collapsedCols: { ...state.collapsedCols, ...updates },
        }));
      }
    };
  }

  expandAttr(rowOrCol, attrIdx, allKeys) {
    return e => {
      // Expand an entire attribute. This implicitly implies expanding all of the
      // parents as well. It's a bit inefficient but ah well...
      e.stopPropagation();
      const updates = {};
      allKeys.forEach(k => {
        for (let i = 0; i <= attrIdx; i += 1) {
          updates[flatKey(k.slice(0, i + 1))] = false;
        }
      });

      if (rowOrCol) {
        this.setState(state => ({
          collapsedRows: { ...state.collapsedRows, ...updates },
        }));
      } else {
        this.setState(state => ({
          collapsedCols: { ...state.collapsedCols, ...updates },
        }));
      }
    };
  }

  toggleRowKey(flatRowKey) {
    return e => {
      e.stopPropagation();
      this.setState(state => ({
        collapsedRows: {
          ...state.collapsedRows,
          [flatRowKey]: !state.collapsedRows[flatRowKey],
        },
      }));
    };
  }

  toggleColKey(flatColKey) {
    return e => {
      e.stopPropagation();
      this.setState(state => ({
        collapsedCols: {
          ...state.collapsedCols,
          [flatColKey]: !state.collapsedCols[flatColKey],
        },
      }));
    };
  }

  calcAttrSpans(attrArr, numAttrs) {
    // Given an array of attribute values (i.e. each element is another array with
    // the value at every level), compute the spans for every attribute value at
    // every level. The return value is a nested array of the same shape. It has
    // -1's for repeated values and the span number otherwise.

    const spans = [];
    // Index of the last new value.
    // Array(n).map(...) skips holes — use fill so li/lv are dense.
    const li = Array(numAttrs).fill(0);
    let lv = Array(numAttrs).fill(null);
    for (let i = 0; i < attrArr.length; i += 1) {
      // Keep increasing span values as long as the last keys are the same. For
      // the rest, record spans of 1. Update the indices too.
      const cv = attrArr[i];
      const ent = [];
      let depth = 0;
      const limit = Math.min(lv.length, cv.length);
      while (depth < limit && lv[depth] === cv[depth]) {
        ent.push(-1);
        spans[li[depth]][depth] += 1;
        depth += 1;
      }
      while (depth < cv.length) {
        li[depth] = i;
        ent.push(1);
        depth += 1;
      }
      spans.push(ent);
      lv = cv;
    }
    return spans;
  }

  renderColHeaderRow(
    attrName,
    attrIdx,
    pivotSettings,
    visibleRowAttrCount,
    columnIndexConfig,
  ) {
    // Render a single row in the column header at the top of the pivot table.

    const {
      rowAttrs,
      colAttrs,
      colKeys,
      visibleColKeys,
      colAttrSpans,
      rowTotals,
      // arrowExpanded,
      // arrowCollapsed,
      colSubtotalDisplay,
      maxColVisible,
      pivotData,
      namesMapping,
      totalVisibleColumns,
    } = pivotSettings;
    const {
      highlightHeaderCellsOnHover,
      omittedHighlightHeaderGroups = [],
      highlightedHeaderCells,
      dateFormatters,
      pinFirstCol,
    } = this.props.tableOptions;

    const spaceCell =
      attrIdx === 0 && visibleRowAttrCount > 0 ? (
        <th
          key="padding"
          colSpan={visibleRowAttrCount}
          rowSpan={colAttrs.length}
          aria-hidden="true"
          style={
            pinFirstCol ? { position: 'sticky', left: 0, zIndex: 6 } : undefined
          }
          ref={el => {
            if (el) {
              const width = el.offsetWidth;
              const table = el.closest('table');
              if (table) {
                table.style.setProperty('--space-cell-width', `${width}px`);
              }
            }
          }}
        />
      ) : null;

    const needToggle =
      colSubtotalDisplay.enabled && attrIdx !== colAttrs.length - 1;
    let arrowClickHandle = null;
    // let subArrow = null;
    if (needToggle) {
      arrowClickHandle =
        attrIdx + 1 < maxColVisible
          ? this.collapseAttr(false, attrIdx, colKeys)
          : this.expandAttr(false, attrIdx, colKeys);
      // subArrow = attrIdx + 1 < maxColVisible ? arrowExpanded : arrowCollapsed;
    }
    const attrNameCell = (
      <th
        key="label"
        className="pvtAxisLabel pvtColAxisLabel"
        style={
          pinFirstCol
            ? {
                position: 'sticky',
                left: 'var(--space-cell-width, 0px)',
                zIndex: 6,
              }
            : undefined
        }
      >
        <div className="pvtColAxisLabelInner">
          {renderHeader({
            value: attrName,
            namesMapping,
            onArrowClick: arrowClickHandle,
            // arrowIcon: subArrow,
            isLeaf: false,
          })}
        </div>
      </th>
    );

    const attrValueCells = [];
    const rowIncrSpan = rowAttrs.length !== 0 ? 1 : 0;
    // Iterate through columns. Jump over duplicate values.
    let i = 0;
    while (i < visibleColKeys.length) {
      let handleContextMenu;

      const colKey = visibleColKeys[i];
      const rawColSpan =
        attrIdx < colKey.length ? colAttrSpans[i]?.[attrIdx] : 1;
      // -1 marks a cell covered by a previous colspan — never start a header
      // here or i += -1 will rewind and duplicate headers on every render.
      if (rawColSpan < 0) {
        i += 1;
        continue;
      }
      const colSpan = Math.max(rawColSpan || 1, 1);
      let colLabelClass = 'pvtColLabel';
      if (attrIdx < colKey.length) {
        if (!omittedHighlightHeaderGroups.includes(colAttrs[attrIdx])) {
          if (highlightHeaderCellsOnHover) {
            colLabelClass += ' hoverable';
          }
          handleContextMenu = e =>
            this.props.onContextMenu(e, colKey, undefined, {
              [attrName]: colKey[attrIdx],
            });
        }
        if (
          highlightedHeaderCells &&
          Array.isArray(highlightedHeaderCells[colAttrs[attrIdx]]) &&
          highlightedHeaderCells[colAttrs[attrIdx]].includes(colKey[attrIdx])
        ) {
          colLabelClass += ' active';
        }

        const rowSpan = 1 + (attrIdx === colAttrs.length - 1 ? rowIncrSpan : 0);
        const flatColKey = flatKey(colKey.slice(0, attrIdx + 1));
        const onArrowClick = needToggle ? this.toggleColKey(flatColKey) : null;
        const columnConfig =
          colSpan === 1
            ? columnIndexConfig?.find(c => c.columnIndex === i)
            : undefined;
        const customWidthStyle = autoWidthStyle(
          columnConfig,
          undefined,
          DEFAULT_NUMERIC_COLUMN_MIN_WIDTH,
          colSpan === 1 ? this._autoWidths?.numeric?.[i] : undefined,
          true,
        );

        const headerFilters = {};
        for (let idx = 0; idx <= attrIdx; idx += 1) {
          headerFilters[this.props.cols[idx]] = colKey[idx];
        }
        const sortColumnName = Object.keys(headerFilters).find(
          key => key !== METRIC_KEY,
        );
        const sortColumnValue = sortColumnName
          ? headerFilters[sortColumnName]
          : undefined;
        const metricName = headerFilters[METRIC_KEY];
        const isSortableMetricHeader =
          METRIC_KEY === attrName &&
          metricName !== undefined &&
          metricName !== null;
        const isCurrentSort =
          isSortableMetricHeader &&
          this.props.selectedSort?.metricName === metricName &&
          (!sortColumnName ||
            (this.props.selectedSort?.columnName === sortColumnName &&
              this.props.selectedSort?.columnValue === sortColumnValue));
        const sortOrder = isCurrentSort
          ? this.props.selectedSort?.sortOrder
          : undefined;
        const sortIcon = isSortableMetricHeader ? (
          <span className="pvtSortIcon">
            <CaretUpOutlined className={sortOrder === 'asc' ? 'active' : ''} />
            <CaretDownOutlined
              className={sortOrder === 'desc' ? 'active' : ''}
            />
          </span>
        ) : null;

        const headerCellFormattedValue =
          dateFormatters &&
          dateFormatters[attrName] &&
          typeof dateFormatters[attrName] === 'function'
            ? dateFormatters[attrName](colKey[attrIdx])
            : colKey[attrIdx];

        attrValueCells.push(
          <th
            className={colLabelClass}
            key={`colKey-${attrIdx}-${i}-${flatColKey}`}
            colSpan={colSpan}
            rowSpan={rowSpan}
            style={customWidthStyle}
            onClick={this.clickHeaderHandler(
              pivotData,
              colKey,
              this.props.cols,
              attrIdx,
              this.props.tableOptions.clickColumnHeaderCallback,
            )}
            onContextMenu={handleContextMenu}
          >
            {renderHeader({
              value: headerCellFormattedValue,
              namesMapping,
              onArrowClick: needToggle ? this.toggleColKey(flatColKey) : null,
              // arrowIcon: this.state.collapsedCols[flatColKey]
              //   ? arrowCollapsed
              //   : arrowExpanded,
              extraContent: sortIcon,
              isLeaf: colSpan === 1,
              columnIndex: i,
              columnIndexConfig,
              rotateHeadersStartIndex: this.props.rotateHeadersStartIndex,
              totalVisibleColumns,
            })}
          </th>,
        );
      } else if (attrIdx === colKey.length) {
        const rowSpan = colAttrs.length - colKey.length + rowIncrSpan;
        attrValueCells.push(
          <th
            className={`${colLabelClass} pvtSubtotalLabel`}
            key={`colKeyBuffer-${attrIdx}-${i}-${flatKey(colKey)}`}
            colSpan={colSpan}
            rowSpan={rowSpan}
            onClick={this.clickHeaderHandler(
              pivotData,
              colKey,
              this.props.cols,
              attrIdx,
              this.props.tableOptions.clickColumnHeaderCallback,
              true,
            )}
          >
            {t('Subtotal')}
          </th>,
        );
      }
      // The next colSpan columns will have the same value anyway...
      i += colSpan;
    }
    const colHeaderTotalLabel = t('Total (%(aggregatorName)s)', {
      aggregatorName: t(this.props.aggregatorName),
    });
    const totalCell =
      attrIdx === 0 && rowTotals ? (
        <th
          key="total"
          className="pvtTotalLabel"
          rowSpan={colAttrs.length + Math.min(rowAttrs.length, 1)}
          style={
            this._autoWidths?.rowTotal != null
              ? {
                  width: this._autoWidths.rowTotal,
                  minWidth: this._autoWidths.rowTotal,
                  maxWidth: this._autoWidths.rowTotal,
                  boxSizing: 'border-box',
                }
              : undefined
          }
          onClick={this.clickHeaderHandler(
            pivotData,
            [],
            this.props.cols,
            attrIdx,
            this.props.tableOptions.clickColumnHeaderCallback,
            false,
            true,
          )}
        >
          {colHeaderTotalLabel}
        </th>
      ) : null;

    const cells = [spaceCell, attrNameCell, ...attrValueCells, totalCell];
    return <tr key={`colAttr-${attrIdx}`}>{cells}</tr>;
  }

  renderRowHeaderRow(
    pivotSettings,
    textColumnConfigByIndex,
    visibleRowAttrIndexes,
  ) {
    // Render just the attribute names of the rows (the actual attribute values
    // will show up in the individual rows).

    const {
      rowAttrs,
      colAttrs,
      rowKeys,
      // arrowCollapsed,
      // arrowExpanded,
      rowSubtotalDisplay,
      maxRowVisible,
      pivotData,
      namesMapping,
    } = pivotSettings;
    const { pinFirstCol } = this.props.tableOptions;
    const rowHdrTotalLabel = t('Total (%(aggregatorName)s)', {
      aggregatorName: t(this.props.aggregatorName),
    });
    return (
      <tr key="rowHdr">
        {visibleRowAttrIndexes.map((i, visibleIndex) => {
          const r = rowAttrs[i];
          const textConfig = textColumnConfigByIndex.get(i);
          const needLabelToggle =
            rowSubtotalDisplay.enabled && i !== rowAttrs.length - 1;
          let arrowClickHandle = null;
          // let subArrow = null;
          if (needLabelToggle) {
            arrowClickHandle =
              i + 1 < maxRowVisible
                ? this.collapseAttr(true, i, rowKeys)
                : this.expandAttr(true, i, rowKeys);
            // subArrow = i + 1 < maxRowVisible ? arrowExpanded : arrowCollapsed;
          }
          return (
            <th
              className="pvtAxisLabel"
              key={`rowAttr-${i}`}
              style={
                pinFirstCol
                  ? {
                      position: 'sticky',
                      zIndex: 6,
                      left:
                        visibleIndex === 0
                          ? '0px'
                          : `var(--row-attr-cumulative-${
                              visibleIndex - 1
                            }, 0px)`,
                      textAlign: textConfig?.horizontalAlign,
                      borderLeft: textConfig?.borderLeft
                        ? '2px solid rgb(120, 120, 120)'
                        : undefined,
                      borderRight: textConfig?.borderRight
                        ? '2px solid rgb(120, 120, 120)'
                        : undefined,
                      ...autoWidthStyle(
                        textConfig,
                        undefined,
                        textColumnMinWidth(r),
                        this._autoWidths?.text?.get(i),
                      ),
                    }
                  : {
                      textAlign: textConfig?.horizontalAlign,
                      borderLeft: textConfig?.borderLeft
                        ? '2px solid rgb(120, 120, 120)'
                        : undefined,
                      borderRight: textConfig?.borderRight
                        ? '2px solid rgb(120, 120, 120)'
                        : undefined,
                      ...autoWidthStyle(
                        textConfig,
                        undefined,
                        textColumnMinWidth(r),
                        this._autoWidths?.text?.get(i),
                      ),
                    }
              }
              ref={el => {
                if (el) {
                  const width = el.offsetWidth;
                  const table = el.closest('table');
                  if (table) {
                    table.style.setProperty(
                      `--row-attr-width-${visibleIndex}`,
                      `${width}px`,
                    );
                    let cumulative = 0;
                    for (let j = 0; j <= visibleIndex; j += 1) {
                      const prevWidth =
                        parseFloat(
                          table.style.getPropertyValue(
                            `--row-attr-width-${j}`,
                          ) || '0px',
                        ) || 0;
                      cumulative += prevWidth;
                    }
                    table.style.setProperty(
                      `--row-attr-cumulative-${visibleIndex}`,
                      `${cumulative}px`,
                    );
                  }
                }
              }}
            >
              {renderHeader({
                value: r,
                namesMapping,
                onArrowClick: arrowClickHandle,
                // arrowIcon: subArrow,
                isLeaf: false,
              })}
            </th>
          );
        })}
        <th
          className="pvtTotalLabel"
          key="padding"
          style={{
            ...(pinFirstCol
              ? {
                  position: 'sticky',
                  zIndex: 6,
                  left:
                    visibleRowAttrIndexes.length > 0
                      ? `var(--row-attr-cumulative-${
                          visibleRowAttrIndexes.length - 1
                        }, 0px)`
                      : '0px',
                }
              : {}),
            ...(colAttrs.length === 0 && this._autoWidths?.rowTotal != null
              ? {
                  width: this._autoWidths.rowTotal,
                  minWidth: this._autoWidths.rowTotal,
                  maxWidth: this._autoWidths.rowTotal,
                  boxSizing: 'border-box',
                }
              : {}),
          }}
          onClick={this.clickHeaderHandler(
            pivotData,
            [],
            this.props.rows,
            0,
            this.props.tableOptions.clickRowHeaderCallback,
            false,
            true,
          )}
        >
          {colAttrs.length === 0 ? rowHdrTotalLabel : null}
        </th>
      </tr>
    );
  }

  renderTableRow(
    rowKey,
    rowIdx,
    pivotSettings,
    columnIndexConfig,
    textColumnConfigByIndex,
    visibleRowAttrIndexes,
    visibleRowAttrIndexMap,
  ) {
    // Render a single row in the pivot table.

    const {
      rowAttrs,
      colAttrs,
      rowAttrSpans,
      visibleColKeys,
      pivotData,
      rowTotals,
      colTotals,
      rowSubtotalDisplay,
      // arrowExpanded,
      // arrowCollapsed,
      cellCallbacks,
      rowTotalCallbacks,
      namesMapping,
      histogramMaxValues,
      histogramSkippedRowFlatKey,
      totalVisibleColumns,
    } = pivotSettings;

    const {
      highlightHeaderCellsOnHover,
      omittedHighlightHeaderGroups = [],
      highlightedHeaderCells,
      cellColorFormatters,
      dateFormatters,
      defaultTooltipFormatter,
      pinFirstCol,
      pinFirstRow,
      disableLineWrap,
    } = this.props.tableOptions;

    const flatRowKey = flatKey(rowKey);

    const colIncrSpan = colAttrs.length !== 0 ? 1 : 0;
    const attrValueCells = rowKey.map((r, i) => {
      if (!visibleRowAttrIndexMap.has(i)) {
        return null;
      }
      let handleContextMenu;
      let valueCellClassName = 'pvtRowLabel';

      const textConfig = textColumnConfigByIndex.get(i);

      if (!omittedHighlightHeaderGroups.includes(rowAttrs[i])) {
        if (highlightHeaderCellsOnHover) {
          valueCellClassName += ' hoverable';
        }
        handleContextMenu = e =>
          this.props.onContextMenu(e, undefined, rowKey, {
            [rowAttrs[i]]: r,
          });
      }
      if (
        highlightedHeaderCells &&
        Array.isArray(highlightedHeaderCells[rowAttrs[i]]) &&
        highlightedHeaderCells[rowAttrs[i]].includes(r)
      ) {
        valueCellClassName += ' active';
      }
      const rowSpan = rowAttrSpans[rowIdx][i];
      if (rowSpan > 0) {
        const flatRowKey = flatKey(rowKey.slice(0, i + 1));
        const isLastVisibleAttr =
          visibleRowAttrIndexes[visibleRowAttrIndexes.length - 1] === i;
        // Ячейка с rowspan живёт не в последнем tr, поэтому правило
        // tr:last-of-type её нижнюю границу не рисует.
        const spanReachesPageEnd =
          !colTotals && this._rowSpanPageEndKeys?.has(`${rowIdx}:${i}`);
        if (spanReachesPageEnd) {
          valueCellClassName += ' pvtRowSpanEnd';
        }
        const colSpan = 1 + (isLastVisibleAttr ? colIncrSpan : 0);
        const needRowToggle =
          rowSubtotalDisplay.enabled && i !== rowAttrs.length - 1;
        const onArrowClick = needRowToggle
          ? this.toggleRowKey(flatRowKey)
          : null;
        const visibleIndex = visibleRowAttrIndexMap.get(i) ?? 0;

        const headerCellFormattedValue =
          dateFormatters && dateFormatters[rowAttrs[i]]
            ? dateFormatters[rowAttrs[i]](r)
            : r;
        return (
          <th
            key={`rowKeyLabel-${i}`}
            className={valueCellClassName}
            rowSpan={rowSpan}
            colSpan={colSpan}
            title={
              disableLineWrap
                ? String(headerCellFormattedValue ?? '')
                : undefined
            }
            style={
              pinFirstCol
                ? {
                    position: 'sticky',
                    zIndex: 3,
                    left:
                      visibleIndex === 0
                        ? '0px'
                        : `var(--row-attr-cumulative-${visibleIndex - 1}, 0px)`,
                    textAlign: textConfig?.horizontalAlign,
                    fontWeight: textConfig?.fontWeight,
                    borderLeft: textConfig?.borderLeft
                      ? '2px solid rgb(120, 120, 120)'
                      : undefined,
                    borderRight: textConfig?.borderRight
                      ? '2px solid rgb(120, 120, 120)'
                      : undefined,
                    ...autoWidthStyle(
                      textConfig,
                      disableLineWrap,
                      textColumnMinWidth(rowAttrs[i]),
                      this._autoWidths?.text?.get(i),
                    ),
                  }
                : {
                    textAlign: textConfig?.horizontalAlign,
                    fontWeight: textConfig?.fontWeight,
                    borderLeft: textConfig?.borderLeft
                      ? '2px solid rgb(120, 120, 120)'
                      : undefined,
                    borderRight: textConfig?.borderRight
                      ? '2px solid rgb(120, 120, 120)'
                      : undefined,
                    ...autoWidthStyle(
                      textConfig,
                      disableLineWrap,
                      textColumnMinWidth(rowAttrs[i]),
                      this._autoWidths?.text?.get(i),
                    ),
                  }
            }
            onClick={this.clickHeaderHandler(
              pivotData,
              rowKey,
              this.props.rows,
              i,
              this.props.tableOptions.clickRowHeaderCallback,
            )}
            onContextMenu={handleContextMenu}
          >
            {renderHeader({
              value: headerCellFormattedValue,
              namesMapping,
              onArrowClick: onArrowClick,
              // arrowIcon: this.state.collapsedRows[flatRowKey]
              //   ? arrowCollapsed
              //   : arrowExpanded,
              isLeaf: false,
            })}
          </th>
        );
      }
      return null;
    });

    const remainingVisibleAttrCount = visibleRowAttrIndexes.filter(
      index => index >= rowKey.length,
    ).length;
    const attrValuePaddingCell =
      rowKey.length < rowAttrs.length &&
      remainingVisibleAttrCount + colIncrSpan > 0 ? (
        <th
          className="pvtRowLabel pvtSubtotalLabel"
          key="rowKeyBuffer"
          colSpan={remainingVisibleAttrCount + colIncrSpan}
          rowSpan={1}
          title={disableLineWrap ? t('Subtotal') : undefined}
          onClick={this.clickHeaderHandler(
            pivotData,
            rowKey,
            this.props.rows,
            rowKey.length,
            this.props.tableOptions.clickRowHeaderCallback,
            true,
          )}
        >
          {t('Subtotal')}
        </th>
      ) : null;

    const rowClickHandlers = cellCallbacks[flatRowKey] || {};
    const valueCells = visibleColKeys.map((colKey, index) => {
      const flatColKey = flatKey(colKey);
      const agg = pivotData.getAggregator(rowKey, colKey);
      const aggValue = agg.value();

      const foundConfig = columnIndexConfig?.find(c => c.columnIndex === index);
      const columnValueFormatter = foundConfig?.cellValueD3Format
        ? getNumberFormatter(foundConfig.cellValueD3Format)
        : undefined;
      const columnTitleFormatter = foundConfig?.cellTitleD3Format
        ? getNumberFormatter(foundConfig.cellTitleD3Format)
        : undefined;
      const isNumericValue = typeof aggValue === 'number';
      const formattedAggValue =
        isNumericValue && columnValueFormatter
          ? columnValueFormatter(aggValue)
          : agg.format(aggValue);
      const formattedCellTitle = isNumericValue
        ? columnTitleFormatter?.(aggValue) ??
          defaultTooltipFormatter?.(aggValue) ??
          String(aggValue)
        : undefined;

      const keys = [...rowKey, ...colKey];
      let backgroundColor;
      if (cellColorFormatters) {
        Object.values(cellColorFormatters).forEach(cellColorFormatter => {
          if (Array.isArray(cellColorFormatter)) {
            keys.forEach(key => {
              if (backgroundColor) {
                return;
              }
              cellColorFormatter
                .filter(formatter => formatter.column === key)
                .forEach(formatter => {
                  const formatterResult = formatter.getColorFromValue(aggValue);
                  if (formatterResult) {
                    backgroundColor = formatterResult;
                  }
                });
            });
          }
        });
      }

      const style = agg.isSubtotal
        ? { fontWeight: 'bold' }
        : { backgroundColor };

      let histogramBlock = <div />;
      if (
        foundConfig?.showHistogram &&
        flatRowKey !== histogramSkippedRowFlatKey
      ) {
        const value = histogramMaxValues?.get(JSON.stringify(colKey));
        let innerWidth = 0;

        if (value) {
          innerWidth = (aggValue / value.max) * 100;
        }

        histogramBlock = (
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: `${innerWidth}%`,
              height: '100%',
              opacity: 0.5,
              backgroundColor: '#5AC189',
              zIndex: -1,
            }}
          />
        );
      }

      let signElement = null;
      if (foundConfig?.conditionalFormatting?.length > 0) {
        foundConfig?.conditionalFormatting.forEach(cf => {
          const signFound = getSign(aggValue, cf);
          if (signFound) {
            signElement = getSignElement(signFound);
          }
        });
      }

      return (
        <td
          role="gridcell"
          className="pvtVal"
          key={`pvtVal-${index}-${flatColKey}`}
          title={formattedCellTitle}
          onClick={rowClickHandlers[flatColKey]}
          onContextMenu={e => this.props.onContextMenu(e, colKey, rowKey)}
          style={{
            ...style,
            ...autoWidthStyle(
              foundConfig,
              disableLineWrap,
              DEFAULT_NUMERIC_COLUMN_MIN_WIDTH,
              this._autoWidths?.numeric?.[index],
              true,
            ),
            position: 'relative',
            zIndex: 2,
            borderRight: foundConfig?.borderRight
              ? '2px solid rgb(120, 120, 120)'
              : '1px solid #E0E0E0',
            borderLeft: foundConfig?.borderLeft
              ? '2px solid rgb(120, 120, 120)'
              : '1px solid #E0E0E0',
          }}
        >
          {histogramBlock}

          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'end',
            }}
          >
            {formattedAggValue} {signElement}
          </span>
        </td>
      );
    });

    let totalCell = null;
    if (rowTotals) {
      const agg = pivotData.getAggregator(rowKey, []);
      const aggValue = agg.value();
      const formattedTotal = agg.format(aggValue);
      totalCell = (
        <td
          role="gridcell"
          key="total"
          className="pvtTotal"
          title={disableLineWrap ? String(formattedTotal ?? '') : undefined}
          onClick={rowTotalCallbacks[flatRowKey]}
          onContextMenu={e => this.props.onContextMenu(e, undefined, rowKey)}
          style={
            this._autoWidths?.rowTotal != null
              ? {
                  width: this._autoWidths.rowTotal,
                  minWidth: this._autoWidths.rowTotal,
                  maxWidth: this._autoWidths.rowTotal,
                  boxSizing: 'border-box',
                  whiteSpace: 'nowrap',
                }
              : undefined
          }
        >
          {formattedTotal}
        </td>
      );
    }

    const rowCells = [
      ...attrValueCells,
      attrValuePaddingCell,
      ...valueCells,
      totalCell,
    ];

    const { pinnedRowFlatKey } = this.state;
    const isPinnedRow =
      pinFirstRow && pinnedRowFlatKey && flatKey(rowKey) === pinnedRowFlatKey;

    const rowStyle = isPinnedRow
      ? {
          position: 'sticky',
          top: this.state.theadHeight,
          zIndex: 4,
        }
      : undefined;

    const rowStripeClass = rowIdx % 2 === 0 ? 'pvtRowOdd' : 'pvtRowEven';

    return (
      <tr
        key={`keyRow-${flatRowKey}`}
        className={rowStripeClass}
        style={rowStyle}
      >
        {rowCells}
      </tr>
    );
  }

  renderTotalsRow(pivotSettings, columnIndexConfig, visibleRowAttrCount) {
    // Render the final totals rows that has the totals for all the columns.

    const {
      rowAttrs,
      colAttrs,
      visibleColKeys,
      rowTotals,
      pivotData,
      colTotalCallbacks,
      grandTotalCallback,
    } = pivotSettings;

    const { pinFirstCol, disableLineWrap } = this.props.tableOptions;
    const totalsRowLabel = t('Total (%(aggregatorName)s)', {
      aggregatorName: t(this.props.aggregatorName),
    });

    const totalLabelCell = (
      <th
        key="label"
        className="pvtTotalLabel pvtRowTotalLabel"
        colSpan={visibleRowAttrCount + Math.min(colAttrs.length, 1)}
        title={disableLineWrap ? totalsRowLabel : undefined}
        style={
          pinFirstCol ? { position: 'sticky', left: 0, zIndex: 6 } : undefined
        }
        onClick={this.clickHeaderHandler(
          pivotData,
          [],
          this.props.rows,
          0,
          this.props.tableOptions.clickRowHeaderCallback,
          false,
          true,
        )}
      >
        {totalsRowLabel}
      </th>
    );

    const totalValueCells = visibleColKeys.map((colKey, index) => {
      const flatColKey = flatKey(colKey);
      const agg = pivotData.getAggregator([], colKey);
      const aggValue = agg.value();
      const foundConfig = columnIndexConfig?.find(c => c.columnIndex === index);
      const columnValueFormatter = foundConfig?.cellValueD3Format
        ? getNumberFormatter(foundConfig.cellValueD3Format)
        : undefined;
      const columnTitleFormatter = foundConfig?.cellTitleD3Format
        ? getNumberFormatter(foundConfig.cellTitleD3Format)
        : undefined;
      const isNumericValue = typeof aggValue === 'number';
      const formattedAggValue =
        isNumericValue && columnValueFormatter
          ? columnValueFormatter(aggValue)
          : agg.format(aggValue);
      const formattedCellTitle = isNumericValue
        ? columnTitleFormatter?.(aggValue) ??
          this.props.tableOptions.defaultTooltipFormatter?.(aggValue) ??
          String(aggValue)
        : undefined;

      return (
        <td
          role="gridcell"
          className="pvtTotal pvtRowTotal"
          key={`total-${flatColKey}`}
          title={
            disableLineWrap
              ? formattedCellTitle ?? String(formattedAggValue ?? '')
              : formattedCellTitle
          }
          onClick={colTotalCallbacks[flatColKey]}
          onContextMenu={e => this.props.onContextMenu(e, colKey, undefined)}
          style={{
            padding: '5px',
            ...autoWidthStyle(
              foundConfig,
              disableLineWrap,
              DEFAULT_NUMERIC_COLUMN_MIN_WIDTH,
              this._autoWidths?.numeric?.[index],
              true,
            ),
          }}
        >
          {formattedAggValue}
        </td>
      );
    });

    let grandTotalCell = null;
    if (rowTotals) {
      const agg = pivotData.getAggregator([], []);
      const aggValue = agg.value();
      const formattedGrandTotal = agg.format(aggValue);
      grandTotalCell = (
        <td
          role="gridcell"
          key="total"
          className="pvtGrandTotal pvtRowTotal"
          title={
            disableLineWrap ? String(formattedGrandTotal ?? '') : undefined
          }
          onClick={grandTotalCallback}
          onContextMenu={e => this.props.onContextMenu(e, undefined, undefined)}
          style={
            this._autoWidths?.rowTotal != null
              ? {
                  width: this._autoWidths.rowTotal,
                  minWidth: this._autoWidths.rowTotal,
                  maxWidth: this._autoWidths.rowTotal,
                  boxSizing: 'border-box',
                  whiteSpace: 'nowrap',
                }
              : undefined
          }
        >
          {formattedGrandTotal}
        </td>
      );
    }

    const totalCells = [totalLabelCell, ...totalValueCells, grandTotalCell];

    return (
      <tr key="total" className="pvtRowTotals">
        {totalCells}
      </tr>
    );
  }

  visibleKeys(keys, collapsed, numAttrs, subtotalDisplay) {
    return keys.filter(
      key =>
        // Is the key hidden by one of its parents?
        !key.some((k, j) => collapsed[flatKey(key.slice(0, j))]) &&
        // Leaf key.
        (key.length === numAttrs ||
          // Children hidden. Must show total.
          flatKey(key) in collapsed ||
          // Don't hide totals.
          !subtotalDisplay.hideOnExpand),
    );
  }

  isDashboardEditMode() {
    return document.contains(document.querySelector('.dashboard--editing'));
  }

  ensureWidthMeasurers(options) {
    const key = [
      options.fontWeight,
      options.boldFontWeight,
      options.fontSize,
      options.fontFamily,
    ].join('|');
    if (this._widthFontKey === key && this._measure && this._measureBold) {
      return;
    }
    this._widthFontKey = key;
    this._measure = createTextMeasurer(
      cssFont(options.fontWeight, options.fontSize, options.fontFamily),
    );
    this._measureBold = createTextMeasurer(
      cssFont(options.boldFontWeight, options.fontSize, options.fontFamily),
    );
  }

  computeAutoColumnWidths(
    pivotSettings,
    columnIndexConfig,
    textColumnConfigByIndex,
    visibleRowAttrIndexes,
  ) {
    const options = this.props.columnWidthOptions;
    if (!options || !(options.availableWidth > 0)) {
      return null;
    }
    this.ensureWidthMeasurers(options);
    const {
      rowAttrs,
      colAttrs,
      visibleColKeys,
      visibleRowKeys,
      colAttrSpans,
      pivotData,
      rowTotals,
      colTotals,
      namesMapping = {},
    } = pivotSettings;
    const dateFormatters = this.props.tableOptions?.dateFormatters;
    const disableLineWrap = Boolean(this.props.tableOptions?.disableLineWrap);
    const padding = options.cellPadding ?? 4;
    const headerChrome = padding * 2 + 1;
    const numericChrome = 5 * 2 + 1;

    let axisWidth = 0;
    if (colAttrs.length > 0) {
      colAttrs.forEach(attr => {
        const label = namesMapping[attr] || attr;
        axisWidth = Math.max(
          axisWidth,
          Math.ceil(this._measureBold(String(label ?? '')) + headerChrome),
        );
      });
    }

    const leafHeaders = visibleColKeys.map(() => []);
    colAttrs.forEach((attrName, attrIdx) => {
      let cursor = 0;
      while (cursor < visibleColKeys.length) {
        const colKey = visibleColKeys[cursor];
        const rawSpan =
          attrIdx < colKey.length ? colAttrSpans[cursor]?.[attrIdx] : 1;
        if (rawSpan < 0) {
          cursor += 1;
          continue;
        }
        const colSpan = Math.max(rawSpan || 1, 1);
        if (colSpan === 1) {
          if (attrIdx < colKey.length) {
            const rawValue =
              dateFormatters && typeof dateFormatters[attrName] === 'function'
                ? dateFormatters[attrName](colKey[attrIdx])
                : colKey[attrIdx];
            const label = namesMapping[rawValue] || rawValue;
            leafHeaders[cursor].push({
              text: String(label ?? ''),
              extra: 0,
            });
          } else {
            leafHeaders[cursor].push({ text: String(t('Subtotal')), extra: 0 });
          }
        }
        cursor += colSpan;
      }
    });

    const formatAgg = (agg, config, withIcon) => {
      const aggValue = agg.value();
      const columnValueFormatter = config?.cellValueD3Format
        ? getNumberFormatter(config.cellValueD3Format)
        : undefined;
      const formatted =
        typeof aggValue === 'number' && columnValueFormatter
          ? columnValueFormatter(aggValue)
          : agg.format(aggValue);
      let extra = 0;
      if (
        withIcon &&
        typeof aggValue === 'number' &&
        config?.conditionalFormatting?.length
      ) {
        const shown = config.conditionalFormatting.some(
          cf => getSign(aggValue, cf)?.figure,
        );
        if (shown) {
          extra = CONDITIONAL_FORMAT_ICON_WIDTH + this._measure(' ');
        }
      }
      return {
        text: formatted == null ? '' : String(formatted),
        extra,
      };
    };

    // Текст с переносом занимает самое длинное слово, без переноса — всю
    // строку, иначе хвост обрезается. Числа меряются целиком в обоих режимах.
    const wrapMeasureKind = disableLineWrap ? 'numeric' : 'text';
    // Ручной диапазон: ширина по содержимому, зажатая в мин/макс. Она
    // применяется точно, как у авто-колонок, и остаток ширины не забирает.
    const manualRangeSpec = (kind, config, contentWidth) => ({
      kind,
      grow: false,
      baseWidth: clampToManualRange(contentWidth, config),
    });

    const lastVisibleRowAttrIndex =
      visibleRowAttrIndexes[visibleRowAttrIndexes.length - 1];
    const textSpecs = visibleRowAttrIndexes.map(attrIndex => {
      const attr = rowAttrs[attrIndex];
      const config = textColumnConfigByIndex.get(attrIndex);
      const cells = [];
      visibleRowKeys.forEach(rowKey => {
        if (attrIndex >= rowKey.length) {
          return;
        }
        const raw = rowKey[attrIndex];
        const formatted =
          dateFormatters && typeof dateFormatters[attr] === 'function'
            ? dateFormatters[attr](raw)
            : raw;
        const label = namesMapping[formatted] || formatted;
        cells.push({
          text: String(label ?? ''),
          bold: config?.fontWeight === 'bold',
        });
      });
      const isManual = manualColumnWidth(config) != null;
      const measureWidth = (headerText, measuredCells) =>
        columnBaseWidth({
          kind: wrapMeasureKind,
          headerText,
          cells: measuredCells,
          measure: this._measure,
          measureBold: this._measureBold,
          headerChrome,
          bodyChrome: headerChrome,
        });
      // Ячейки данных последней видимой колонки растянуты и на колонку
      // подписей столбцов (colSpan), её ширина уже зарезервирована отдельно.
      // Без вычета эти пиксели учитываются дважды и уходят в пустоту
      // в текстовых колонках. Поэтому и ручные мин/макс относятся к самой
      // колонке, без «Рынок/Мера».
      const spannedAxisWidth =
        attrIndex === lastVisibleRowAttrIndex ? axisWidth : 0;
      const contentWidth = Math.max(
        measureWidth(String(namesMapping[attr] || attr || ''), []),
        measureWidth('', cells) - spannedAxisWidth,
      );
      return isManual
        ? manualRangeSpec('text', config, contentWidth)
        : { kind: 'text', baseWidth: contentWidth };
    });

    const numericSpecs = visibleColKeys.map((colKey, index) => {
      const config = columnIndexConfig?.find(
        item => item.columnIndex === index,
      );
      let headerText = '';
      let headerExtra = 0;
      let headerScore = -1;
      leafHeaders[index].forEach(item => {
        const score =
          widestWordWidth(item.text, this._measureBold) + (item.extra || 0);
        if (score > headerScore) {
          headerScore = score;
          headerText = item.text;
          headerExtra = item.extra || 0;
        }
      });
      const cells = visibleRowKeys.map(rowKey => {
        const agg = pivotData.getAggregator(rowKey, colKey);
        return {
          ...formatAgg(agg, config, true),
          bold: Boolean(agg.isSubtotal),
        };
      });
      if (colTotals) {
        const totalAgg = pivotData.getAggregator([], colKey);
        cells.push({
          ...formatAgg(totalAgg, config, false),
          bold: true,
        });
      }
      const isManual = manualColumnWidth(config) != null;
      const contentWidth = columnBaseWidth({
        kind: 'numeric',
        headerText,
        cells,
        measure: this._measure,
        measureBold: this._measureBold,
        headerExtra,
        headerChrome,
        bodyChrome: numericChrome,
      });
      return isManual
        ? manualRangeSpec('numeric', config, contentWidth)
        : { kind: 'numeric', baseWidth: contentWidth };
    });

    const specs = [...textSpecs, ...numericSpecs];
    if (rowTotals) {
      const totalHeader = t('Total (%(aggregatorName)s)', {
        aggregatorName: t(this.props.aggregatorName),
      });
      const cells = visibleRowKeys.map(rowKey => {
        const agg = pivotData.getAggregator(rowKey, []);
        const formatted = agg.format(agg.value());
        return {
          text: formatted == null ? '' : String(formatted),
          bold: true,
        };
      });
      if (colTotals) {
        const grand = pivotData.getAggregator([], []);
        const formatted = grand.format(grand.value());
        cells.push({
          text: formatted == null ? '' : String(formatted),
          bold: true,
        });
      }
      specs.push({
        kind: 'numeric',
        baseWidth: columnBaseWidth({
          kind: 'numeric',
          headerText: String(totalHeader),
          cells,
          measure: this._measure,
          measureBold: this._measureBold,
          headerChrome,
          bodyChrome: numericChrome,
        }),
      });
    }

    const applied = autoWidthsToApply(
      specs,
      Math.max(0, options.availableWidth - axisWidth),
    );
    const text = new Map();
    visibleRowAttrIndexes.forEach((attrIndex, index) => {
      if (applied[index] != null) {
        text.set(attrIndex, applied[index]);
      }
    });
    const numeric = visibleColKeys.map(
      (_, index) => applied[textSpecs.length + index],
    );
    const rowTotal = rowTotals ? applied[specs.length - 1] : undefined;
    return { text, numeric, rowTotal };
  }

  render() {
    if (this.cachedProps !== this.props) {
      this.cachedProps = this.props;
      this.cachedBasePivotSettings = this.getBasePivotSettings();
    }
    const {
      colAttrs,
      rowAttrs,
      rowKeys,
      colKeys,
      colTotals,
      rowSubtotalDisplay,
      colSubtotalDisplay,
    } = this.cachedBasePivotSettings;

    // Need to account for exclusions to compute the effective row
    // and column keys.
    const visibleRowKeys = this.visibleKeys(
      rowKeys,
      this.state.collapsedRows,
      rowAttrs.length,
      rowSubtotalDisplay,
    );
    const oldVisibleColKeys = this.visibleKeys(
      colKeys,
      this.state.collapsedCols,
      colAttrs.length,
      colSubtotalDisplay,
    );

    const numericColumnIndexConfig = this.props.columnIndexConfig ?? [];
    const configurableRowAttrs = rowAttrs
      .map((attr, actualIndex) => ({ attr, actualIndex }))
      .filter(({ attr }) => attr !== METRIC_KEY);
    const textColumnIndexConfig = (this.props.textColumnIndexConfig ?? [])
      .filter(c => c.columnIndex < configurableRowAttrs.length)
      .map(c => ({
        ...c,
        actualRowAttrIndex: configurableRowAttrs[c.columnIndex].actualIndex,
      }));
    const textColumnConfigByIndex = new Map(
      textColumnIndexConfig.map(c => [c.actualRowAttrIndex, c]),
    );
    const hiddenTextIndexes = new Set(
      textColumnIndexConfig
        .filter(c => c.hideColumn)
        .map(c => c.actualRowAttrIndex),
    );
    const visibleRowAttrIndexes = rowAttrs
      .map((_, index) => index)
      .filter(index => !hiddenTextIndexes.has(index));
    const visibleRowAttrIndexMap = new Map(
      visibleRowAttrIndexes.map((index, visibleIndex) => [index, visibleIndex]),
    );

    const hiddenIndexes = new Set(
      numericColumnIndexConfig
        .filter(c => c.hideColumn)
        .map(c => c.columnIndex),
    );
    const foundIndexes = Array.from(hiddenIndexes).sort((a, b) => a - b);
    // this.props.colsToDrop?.length > 0
    //   ? this.props.colsToDrop.map(index => +index - 1)
    //   : oldVisibleColKeys
    //       .map((key, index) => ({ key, index }))
    //       .filter(item => item.key[0] === activeKey)
    //       .reverse()
    //       .filter((item, index) => index < this.props.dropMetricsCount)
    //       .map(item => item.index);

    const remapConfigIndexes = configs =>
      configs
        .filter(c => !c.hideColumn)
        .map(c => {
          const lessIndexes = foundIndexes.filter(
            index => index < c.columnIndex,
          );
          return {
            ...c,
            columnIndex: c.columnIndex - lessIndexes.length,
          };
        });

    const newColumnIndexConfig = remapConfigIndexes(numericColumnIndexConfig);

    const visibleColKeys = oldVisibleColKeys.filter(
      (key, index) => !foundIndexes.includes(index),
    );
    if (!this._resolvedDefaultSort) {
      const defaultSortConfig = newColumnIndexConfig.find(
        config => config.defaultSort === 'asc' || config.defaultSort === 'desc',
      );
      if (defaultSortConfig && this.props.onResolveDefaultSort) {
        const defaultSortColKey = visibleColKeys[defaultSortConfig.columnIndex];
        if (
          defaultSortColKey &&
          Array.isArray(defaultSortColKey) &&
          Array.isArray(this.props.cols)
        ) {
          const defaultFilters = {};
          defaultSortColKey.forEach((value, idx) => {
            if (this.props.cols[idx]) {
              defaultFilters[this.props.cols[idx]] = value;
            }
          });
          const metricName = defaultFilters[METRIC_KEY];
          const columnName = Object.keys(defaultFilters).find(
            key => key !== METRIC_KEY,
          );
          const columnValue = columnName
            ? defaultFilters[columnName]
            : undefined;
          if (
            metricName !== undefined &&
            columnName !== undefined &&
            columnValue !== undefined
          ) {
            this._resolvedDefaultSort = true;
            this.props.onResolveDefaultSort({
              metricName: String(metricName),
              columnName,
              columnValue: String(columnValue),
              sortOrder: defaultSortConfig.defaultSort,
            });
          }
        }
      }
    }

    const pivotSettings = {
      visibleRowKeys,
      maxRowVisible: Math.max(...visibleRowKeys.map(k => k.length)),
      visibleColKeys,
      totalVisibleColumns: visibleColKeys.length,
      maxColVisible: Math.max(...visibleColKeys.map(k => k.length)),
      rowAttrSpans: this.calcAttrSpans(visibleRowKeys, rowAttrs.length),
      colAttrSpans: this.calcAttrSpans(visibleColKeys, colAttrs.length),
      ...this.cachedBasePivotSettings,
    };

    const pageSize = this.props.pageSize || 10;

    const { pinFirstRow } = this.props.tableOptions;

    this.lastVisibleRowKeys = visibleRowKeys;

    const totalPages = Math.max(1, Math.ceil(visibleRowKeys.length / pageSize));
    const { pinnedRowFlatKey } = this.state;

    const pinnedRowIndex =
      pinnedRowFlatKey && visibleRowKeys.length
        ? visibleRowKeys.findIndex(key => flatKey(key) === pinnedRowFlatKey)
        : -1;

    const shouldPinFirstRow = pinFirstRow && pinnedRowIndex !== -1;

    // закреплённая строка (100% продукт/рынок) не участвует в шкале гистограмм
    // и рисуется без бара - так же, как в Excel-выгрузке
    const excludePinnedRowFromHistogram =
      shouldPinFirstRow &&
      this.props.tableOptions.excludePinnedRowFromHistogram &&
      typeof this.props.getMaxValuesMapWithoutRow === 'function';
    pivotSettings.histogramMaxValues = excludePinnedRowFromHistogram
      ? this.props.getMaxValuesMapWithoutRow(visibleRowKeys[pinnedRowIndex])
      : this.props.maxValuesMap;
    pivotSettings.histogramSkippedRowFlatKey = excludePinnedRowFromHistogram
      ? pinnedRowFlatKey
      : null;

    let rowsToRender = [];
    if (shouldPinFirstRow) {
      const pinnedRow = {
        rowKey: visibleRowKeys[pinnedRowIndex],
        actualIdx: pinnedRowIndex,
      };
      const startIdx = (this.state.page - 1) * pageSize;
      const endIdx = this.state.page * pageSize;
      const pageRows = visibleRowKeys.slice(startIdx, endIdx);

      // Remove pinned row from page rows if it's already included on this page
      const pageRowsWithoutPinned = pageRows
        .map((r, idx) => ({ rowKey: r, actualIdx: startIdx + idx }))
        .filter(item => item.actualIdx !== pinnedRowIndex);

      rowsToRender = [pinnedRow, ...pageRowsWithoutPinned];
    } else {
      // Normal pagination without pinned first row
      const startIdx = (this.state.page - 1) * pageSize;
      rowsToRender = visibleRowKeys
        .slice(startIdx, this.state.page * pageSize)
        .map((r, idx) => ({ rowKey: r, actualIdx: startIdx + idx }));
    }

    // Группа, начавшаяся на предыдущей странице, хранит span -1.
    // Без пересчёта колонка группировки на новой странице пустая.
    const localizedRowSpans = localizeRowAttrSpans(
      pivotSettings.rowAttrSpans,
      rowsToRender,
      !colTotals,
    );
    pivotSettings.rowAttrSpans = localizedRowSpans.spans;
    this._rowSpanPageEndKeys = localizedRowSpans.pageEndKeys;

    this._autoWidths = this.computeAutoColumnWidths(
      pivotSettings,
      newColumnIndexConfig,
      textColumnConfigByIndex,
      visibleRowAttrIndexes,
    );

    const { disableLineWrap } = this.props.tableOptions || {};
    return (
      <>
        <Styles
          isDashboardEditMode={this.isDashboardEditMode()}
          disableLineWrap={disableLineWrap}
        >
          <table className="pvtTable" role="grid">
            <thead ref={this.theadRef}>
              {colAttrs.map((c, j) =>
                this.renderColHeaderRow(
                  c,
                  j,
                  pivotSettings,
                  visibleRowAttrIndexes.length,
                  newColumnIndexConfig,
                ),
              )}
              {rowAttrs.length !== 0 &&
                this.renderRowHeaderRow(
                  pivotSettings,
                  textColumnConfigByIndex,
                  visibleRowAttrIndexes,
                )}
            </thead>
            <tbody>
              {rowsToRender.map(item => {
                const { rowKey, actualIdx } = item;
                // For pinned first row, use actualIdx 0 for styling but actualIdx for rowAttrSpans
                const rowIdx = actualIdx;
                return this.renderTableRow(
                  rowKey,
                  rowIdx,
                  pivotSettings,
                  newColumnIndexConfig,
                  textColumnConfigByIndex,
                  visibleRowAttrIndexes,
                  visibleRowAttrIndexMap,
                );
              })}
              {colTotals &&
                this.renderTotalsRow(
                  pivotSettings,
                  newColumnIndexConfig,
                  visibleRowAttrIndexes.length,
                )}
            </tbody>
          </table>
        </Styles>
        <div
          style={{
            padding: 8,
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'center',
            height: 50,
            position: 'absolute',
            bottom: 0,
            right: 10,
          }}
        >
          <StyledButton
            disabled={this.state.page <= 1}
            onClick={() => this.setPage(1)}
          >
            <DoubleLeftOutlined />
          </StyledButton>
          <StyledButton
            disabled={this.state.page <= 1}
            onClick={() => this.setPage(this.state.page - 1)}
          >
            <LeftOutlined />
          </StyledButton>
          <span>
            {t('Page')} {this.state.page} {t('of')} {totalPages}
          </span>
          <StyledButton
            disabled={this.state.page >= totalPages}
            onClick={() => this.setPage(this.state.page + 1)}
          >
            <RightOutlined />
          </StyledButton>
          <StyledButton
            disabled={this.state.page >= totalPages}
            onClick={() => this.setPage(totalPages)}
          >
            <DoubleRightOutlined />
          </StyledButton>
        </div>
      </>
    );
  }
}

TableRenderer.propTypes = {
  ...PivotData.propTypes,
  tableOptions: PropTypes.object,
  onContextMenu: PropTypes.func,
  onResolveDefaultSort: PropTypes.func,
};
TableRenderer.defaultProps = { ...PivotData.defaultProps, tableOptions: {} };
