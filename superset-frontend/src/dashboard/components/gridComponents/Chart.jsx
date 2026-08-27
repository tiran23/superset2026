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
import cx from 'classnames';
import React, { useRef, useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { styled, t, logging } from '@superset-ui/core';
import { debounce, isEqual } from 'lodash';
import { withRouter } from 'react-router-dom';

import { exportChart, mountExploreUrl } from 'src/explore/exploreUtils';
import ChartContainer from 'src/components/Chart/ChartContainer';
import {
  LOG_ACTIONS_CHANGE_DASHBOARD_FILTER,
  LOG_ACTIONS_EXPLORE_DASHBOARD_CHART,
  LOG_ACTIONS_EXPORT_CSV_DASHBOARD_CHART,
  LOG_ACTIONS_EXPORT_XLSX_DASHBOARD_CHART,
  LOG_ACTIONS_FORCE_REFRESH_CHART,
} from 'src/logger/LogUtils';
import { areObjectsEqual } from 'src/reduxUtils';
import { postFormData } from 'src/explore/exploreUtils/formData';
import { URL_PARAMS } from 'src/constants';

import { Tooltip } from 'src/components/Tooltip';
import Icons from 'src/components/Icons';
import SliceHeader from '../SliceHeader';
import MissingChart from '../MissingChart';
import { slicePropShape, chartPropShape } from '../../util/propShapes';

const propTypes = {
  id: PropTypes.number.isRequired,
  componentId: PropTypes.string.isRequired,
  dashboardId: PropTypes.number.isRequired,
  width: PropTypes.number.isRequired,
  height: PropTypes.number.isRequired,
  updateSliceName: PropTypes.func.isRequired,
  isComponentVisible: PropTypes.bool,
  handleToggleFullSize: PropTypes.func.isRequired,
  setControlValue: PropTypes.func,

  // from redux
  chart: chartPropShape.isRequired,
  formData: PropTypes.object.isRequired,
  labelColors: PropTypes.object,
  sharedLabelColors: PropTypes.object,
  datasource: PropTypes.object,
  slice: slicePropShape.isRequired,
  sliceName: PropTypes.string.isRequired,
  timeout: PropTypes.number.isRequired,
  maxRows: PropTypes.number.isRequired,
  // all active filter fields in dashboard
  filters: PropTypes.object.isRequired,
  refreshChart: PropTypes.func.isRequired,
  logEvent: PropTypes.func.isRequired,
  toggleExpandSlice: PropTypes.func.isRequired,
  changeFilter: PropTypes.func.isRequired,
  setFocusedFilterField: PropTypes.func.isRequired,
  unsetFocusedFilterField: PropTypes.func.isRequired,
  editMode: PropTypes.bool.isRequired,
  isExpanded: PropTypes.bool.isRequired,
  isCached: PropTypes.bool,
  supersetCanExplore: PropTypes.bool.isRequired,
  supersetCanShare: PropTypes.bool.isRequired,
  supersetCanCSV: PropTypes.bool.isRequired,
  addSuccessToast: PropTypes.func.isRequired,
  addDangerToast: PropTypes.func.isRequired,
  ownState: PropTypes.object,
  filterState: PropTypes.object,
  postTransformProps: PropTypes.func,
  datasetsStatus: PropTypes.oneOf(['loading', 'error', 'complete']),
  isInView: PropTypes.bool,
  emitCrossFilters: PropTypes.bool,

  // custom
  selectedSelectors: PropTypes.object,
};

const defaultProps = {
  isCached: false,
  isComponentVisible: true,
};

// we use state + shouldComponentUpdate() logic to prevent perf-wrecking
// resizing across all slices on a dashboard on every update
const RESIZE_TIMEOUT = 500;
const SHOULD_UPDATE_ON_PROP_CHANGES = Object.keys(propTypes).filter(
  prop =>
    prop !== 'width' && prop !== 'height' && prop !== 'isComponentVisible',
);
const DEFAULT_HEADER_HEIGHT = 22;
const SHOW_IN_HEADER = 'showInHeader';
const SHOW_IN_SUBHEADER = 'showInSubheader';

function formatLabeledList(prefixKey, labels) {
  const filtered = (labels || [])
    .filter(Boolean)
    // "|-|" — технический разделитель уровней иерархии, показываем как пробел
    .map(label =>
      typeof label === 'string' ? label.split('|-|').join(' ') : label,
    );
  return filtered.length ? `${t(prefixKey)}: ${filtered.join(', ')}` : null;
}
const PERIOD_LABELS = {
  last_month: 'Last month',
  last_2_month: 'Last 2 months',
  last_3_month: 'Last 3 months',
  last_6_month: 'Last 6 months',
  last_12_month: 'Last 12 months',
  last_week: 'Last week',
  last_4_week: 'Last 4 weeks',
  last_5_week: 'Last 5 weeks',
  last_8_week: 'Last 8 weeks',
  last_9_week: 'Last 9 weeks',
  last_12_week: 'Last 12 weeks',
  last_13_week: 'Last 13 weeks',
  last_26_week: 'Last 26 weeks',
  last_52_week: 'Last 52 weeks',
  YTD_month: 'YTD',
  YTD_week: 'YTD',
  analogous_period_last_year: 'Analogous period of last year',
  previous_period: 'Previous period',
};

const ChartWrapper = styled.div`
  overflow: hidden;
  position: relative;

  &.dashboard-chart--overflowable {
    overflow: visible;
  }
`;

const ChartOverlay = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  z-index: 5;
`;

const SliceContainer = styled.div`
  display: flex;
  flex-direction: column;
  max-height: 100%;
`;

const SubheaderStyles = styled.div`
  line-height: 1.4em;
  min-height: ${({ rowLimit }) => `calc(${rowLimit} * 1.4em)`};
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: ${({ rowLimit }) => rowLimit};
  -webkit-box-orient: vertical;
`;

// ИИ-объяснение: ненавязчивый бейдж-«искра» в углу графика; объяснение
// показывается красивой подсказкой при наведении (как AI-tooltip), а не текстом
// поверх графика — чтобы не занимать место на карточке.
const AiBadge = styled.div`
  ${({ theme }) => `
    position: absolute;
    bottom: ${theme.gridUnit * 2}px;
    right: ${theme.gridUnit * 2}px;
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: center;
    width: ${theme.gridUnit * 6}px;
    height: ${theme.gridUnit * 6}px;
    border-radius: 50%;
    background-color: ${theme.colors.primary.light4};
    color: ${theme.colors.primary.dark1};
    cursor: pointer;
    box-shadow: 0 1px 4px 0 ${theme.colors.grayscale.light1};
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      transform 0.15s ease;

    &:hover {
      background-color: ${theme.colors.primary.base};
      color: ${theme.colors.grayscale.light5};
      transform: scale(1.08);
    }
  `}
`;

// Содержимое AI-подсказки внутри Tooltip: заголовок + текст объяснения.
const AiTooltipBody = styled.div`
  ${({ theme }) => `
    white-space: pre-wrap;
    word-break: break-word;
    font-size: ${theme.typography.sizes.s}px;
    line-height: 1.5;

    .ai-tooltip__head {
      display: flex;
      align-items: center;
      gap: ${theme.gridUnit}px;
      margin-bottom: ${theme.gridUnit}px;
      font-weight: ${theme.typography.weights.bold};
    }
  `}
`;

const ChartSubheader = ({ text, width, rowLimit }) => {
  const ref = useRef(null);
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    const el = ref.current;
    if (
      el &&
      (el.scrollWidth > el.offsetWidth || el.scrollHeight > el.offsetHeight)
    ) {
      setTooltip(text);
    } else {
      setTooltip(null);
    }
  }, [text, width]);

  return (
    <Tooltip title={tooltip}>
      <SubheaderStyles ref={ref} rowLimit={rowLimit}>
        {text}
      </SubheaderStyles>
    </Tooltip>
  );
};

class Chart extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      width: props.width,
      height: props.height,
      descriptionHeight: 0,
      subheaderHeight: 0,
      aiExplanationHeight: 0,
    };

    this.changeFilter = this.changeFilter.bind(this);
    this.handleFilterMenuOpen = this.handleFilterMenuOpen.bind(this);
    this.handleFilterMenuClose = this.handleFilterMenuClose.bind(this);
    this.exportCSV = this.exportCSV.bind(this);
    this.exportFullCSV = this.exportFullCSV.bind(this);
    this.exportXLSX = this.exportXLSX.bind(this);
    this.exportFullXLSX = this.exportFullXLSX.bind(this);
    this.forceRefresh = this.forceRefresh.bind(this);
    this.resize = debounce(this.resize.bind(this), RESIZE_TIMEOUT);
    this.setDescriptionRef = this.setDescriptionRef.bind(this);
    this.setHeaderRef = this.setHeaderRef.bind(this);
    this.setSubheaderRef = this.setSubheaderRef.bind(this);
    this.setAiExplanationRef = this.setAiExplanationRef.bind(this);
    this.getChartHeight = this.getChartHeight.bind(this);
    this.getDescriptionHeight = this.getDescriptionHeight.bind(this);
  }

  shouldComponentUpdate(nextProps, nextState) {
    // this logic mostly pertains to chart resizing. we keep a copy of the dimensions in
    // state so that we can buffer component size updates and only update on the final call
    // which improves performance significantly
    if (
      nextState.width !== this.state.width ||
      nextState.height !== this.state.height ||
      nextState.descriptionHeight !== this.state.descriptionHeight ||
      nextState.aiExplanationHeight !== this.state.aiExplanationHeight ||
      nextProps.aiExplanation !== this.props.aiExplanation ||
      !isEqual(nextProps.datasource, this.props.datasource)
    ) {
      return true;
    }

    // allow chart to update if the status changed and the previous status was loading.
    if (
      this.props?.chart?.chartStatus !== nextProps?.chart?.chartStatus &&
      this.props?.chart?.chartStatus === 'loading'
    ) {
      return true;
    }

    // allow chart update/re-render only if visible:
    // under selected tab or no tab layout
    if (nextProps.isComponentVisible) {
      if (nextProps.chart.triggerQuery) {
        return true;
      }

      if (nextProps.isFullSize !== this.props.isFullSize) {
        this.resize();
        return false;
      }

      if (
        nextProps.width !== this.props.width ||
        nextProps.height !== this.props.height ||
        nextProps.width !== this.state.width ||
        nextProps.height !== this.state.height
      ) {
        this.resize();
      }

      for (let i = 0; i < SHOULD_UPDATE_ON_PROP_CHANGES.length; i += 1) {
        const prop = SHOULD_UPDATE_ON_PROP_CHANGES[i];
        // use deep objects equality comparison to prevent
        // unnecessary updates when objects references change
        if (!areObjectsEqual(nextProps[prop], this.props[prop])) {
          return true;
        }
      }
    } else if (
      // chart should re-render if color scheme or label color was changed
      nextProps.formData?.color_scheme !== this.props.formData?.color_scheme ||
      !areObjectsEqual(
        nextProps.formData?.label_colors,
        this.props.formData?.label_colors,
      )
    ) {
      return true;
    }

    // `cacheBusterProp` is jected by react-hot-loader
    return this.props.cacheBusterProp !== nextProps.cacheBusterProp;
  }

  componentDidMount() {
    if (this.props.isExpanded) {
      const descriptionHeight = this.getDescriptionHeight();
      this.setState({ descriptionHeight });
    }
    const subheaderHeight = this.getActualSubheaderHeight();
    if (subheaderHeight !== this.state.subheaderHeight) {
      this.setState({ subheaderHeight });
    }
    const aiExplanationHeight = this.getAiExplanationHeight();
    if (aiExplanationHeight !== this.state.aiExplanationHeight) {
      this.setState({ aiExplanationHeight });
    }
  }

  componentWillUnmount() {
    this.resize.cancel();
  }

  componentDidUpdate(prevProps, prevState) {
    if (this.props.isExpanded !== prevProps.isExpanded) {
      const descriptionHeight = this.getDescriptionHeight();
      this.setState({ descriptionHeight });
    }
    if (
      prevProps.formData !== this.props.formData ||
      prevState.width !== this.state.width
    ) {
      const subheaderHeight = this.getActualSubheaderHeight();
      if (subheaderHeight !== this.state.subheaderHeight) {
        this.setState({ subheaderHeight });
      }
    }
    if (
      prevProps.aiExplanation !== this.props.aiExplanation ||
      prevState.width !== this.state.width
    ) {
      const aiExplanationHeight = this.getAiExplanationHeight();
      if (aiExplanationHeight !== this.state.aiExplanationHeight) {
        this.setState({ aiExplanationHeight });
      }
    }
  }

  getDescriptionHeight() {
    return this.props.isExpanded && this.descriptionRef
      ? this.descriptionRef.offsetHeight
      : 0;
  }

  getLastAvailablePeriod() {
    const periods =
      this.props.formData?.selectors?.selectors?.period?.availablePeriods;
    if (!periods?.length) return null;
    const last = periods[periods.length - 1];
    if (last.includes('W')) {
      const [year, week] = last.split('W');
      return `W ${year} ${week}`;
    }
    if (last.includes('-')) {
      const [year, month] = last.split('-');
      return `M ${year} ${month}`;
    }
    return last;
  }

  getPeriodDisplay(periodValue, periodType, byAnchor) {
    if (!periodValue || periodValue === 'No selector') return null;
    const displayText = PERIOD_LABELS[periodValue]
      ? t(PERIOD_LABELS[periodValue])
      : periodValue;
    if (periodType === 'Custom' || periodValue.includes(':')) {
      return displayText;
    }
    return byAnchor ? `${displayText} ${t('by')} ${byAnchor}` : displayText;
  }

  getSubheaderCount() {
    const { showHeaderMetrics, showHeaderPeriod, showHeaderComparisonPeriod } =
      this.props.formData ?? {};
    const hasMetricsRow = showHeaderMetrics === SHOW_IN_SUBHEADER;
    const hasPeriodRow =
      showHeaderPeriod === SHOW_IN_SUBHEADER ||
      showHeaderComparisonPeriod === SHOW_IN_SUBHEADER;
    return (hasMetricsRow ? 1 : 0) + (hasPeriodRow ? 1 : 0);
  }

  getSubheaderRows(metrics) {
    const {
      showHeaderMetrics,
      showHeaderMarket,
      showHeader100Market,
      showHeaderProduct,
      showHeader100Product,
      showHeaderPeriod,
      showHeaderComparisonPeriod,
      selectedPeriod,
      selectedComparisonPeriod,
      selectedMarketLabels,
      selected100MarketLabels,
      selectedProductLabels,
      selected100ProductLabels,
    } = this.props.formData ?? {};

    const rows = [];
    if (showHeaderMetrics === SHOW_IN_SUBHEADER && metrics.length) {
      rows.push(metrics.join('; '));
    }

    const factsSegments = [
      showHeaderMarket === SHOW_IN_SUBHEADER
        ? formatLabeledList('Market', selectedMarketLabels)
        : null,
      showHeader100Market === SHOW_IN_SUBHEADER
        ? formatLabeledList('100% Market', selected100MarketLabels)
        : null,
      showHeaderProduct === SHOW_IN_SUBHEADER
        ? formatLabeledList('Product', selectedProductLabels)
        : null,
      showHeader100Product === SHOW_IN_SUBHEADER
        ? formatLabeledList('100% Product', selected100ProductLabels)
        : null,
    ].filter(Boolean);
    if (factsSegments.length) rows.push(factsSegments.join('; '));

    const periodD =
      showHeaderPeriod === SHOW_IN_SUBHEADER
        ? this.getPeriodDisplay(
            selectedPeriod?.value,
            selectedPeriod?.type,
            this.getLastAvailablePeriod(),
          )
        : null;
    const compD =
      showHeaderComparisonPeriod === SHOW_IN_SUBHEADER
        ? this.getPeriodDisplay(
            selectedComparisonPeriod?.value,
            selectedComparisonPeriod?.type,
            null,
          )
        : null;

    if (periodD && compD) {
      rows.push(`${periodD} vs ${compD}`);
    } else if (periodD) {
      rows.push(periodD);
    } else if (compD) {
      rows.push(compD);
    }

    return rows;
  }

  getChartHeight() {
    const headerHeight = this.getHeaderHeight();
    return Math.max(
      this.state.height -
        headerHeight -
        this.state.subheaderHeight -
        this.state.descriptionHeight -
        this.state.aiExplanationHeight,
      20,
    );
  }

  getHeaderHeight() {
    if (this.props.formData?.headerRowLimit === 0) {
      return 0;
    }
    if (this.headerRef) {
      const computedStyle = getComputedStyle(this.headerRef).getPropertyValue(
        'margin-bottom',
      );
      const marginBottom = parseInt(computedStyle, 10) || 0;
      return this.headerRef.offsetHeight + marginBottom;
    }
    return DEFAULT_HEADER_HEIGHT;
  }

  setDescriptionRef(ref) {
    this.descriptionRef = ref;
  }

  setHeaderRef(ref) {
    this.headerRef = ref;
  }

  setSubheaderRef(ref) {
    this.subheaderRef = ref;
  }

  setAiExplanationRef(ref) {
    this.aiExplanationRef = ref;
  }

  getActualSubheaderHeight() {
    return this.subheaderRef ? this.subheaderRef.offsetHeight : 0;
  }

  getAiExplanationHeight() {
    return this.props.aiExplanation && this.aiExplanationRef
      ? this.aiExplanationRef.offsetHeight
      : 0;
  }

  resize() {
    const { width, height } = this.props;
    this.setState(() => ({ width, height }));
  }

  changeFilter(newSelectedValues = {}) {
    this.props.logEvent(LOG_ACTIONS_CHANGE_DASHBOARD_FILTER, {
      id: this.props.chart.id,
      columns: Object.keys(newSelectedValues).filter(
        key => newSelectedValues[key] !== null,
      ),
    });
    this.props.changeFilter(this.props.chart.id, newSelectedValues);
  }

  handleFilterMenuOpen(chartId, column) {
    this.props.setFocusedFilterField(chartId, column);
  }

  handleFilterMenuClose(chartId, column) {
    this.props.unsetFocusedFilterField(chartId, column);
  }

  logExploreChart = () => {
    this.props.logEvent(LOG_ACTIONS_EXPLORE_DASHBOARD_CHART, {
      slice_id: this.props.slice.slice_id,
      is_cached: this.props.isCached,
    });
  };

  onExploreChart = async clickEvent => {
    const isOpenInNewTab =
      clickEvent.shiftKey || clickEvent.ctrlKey || clickEvent.metaKey;
    try {
      const lastTabId = window.localStorage.getItem('last_tab_id');
      const nextTabId = lastTabId
        ? String(Number.parseInt(lastTabId, 10) + 1)
        : undefined;
      const key = await postFormData(
        this.props.datasource.id,
        this.props.datasource.type,
        this.props.formData,
        this.props.slice.slice_id,
        nextTabId,
      );
      const url = mountExploreUrl(null, {
        [URL_PARAMS.formDataKey.name]: key,
        [URL_PARAMS.sliceId.name]: this.props.slice.slice_id,
      });
      if (isOpenInNewTab) {
        window.open(url, '_blank', 'noreferrer');
      } else {
        this.props.history.push(url);
      }
    } catch (error) {
      logging.error(error);
      this.props.addDangerToast(t('An error occurred while opening Explore'));
    }
  };

  exportFullCSV() {
    this.exportCSV(true);
  }

  exportCSV(isFullCSV = false) {
    this.exportTable('csv', isFullCSV);
  }

  exportXLSX() {
    this.exportTable('xlsx', false);
  }

  exportFullXLSX() {
    this.exportTable('xlsx', true);
  }

  exportTable(format, isFullCSV) {
    const logAction =
      format === 'csv'
        ? LOG_ACTIONS_EXPORT_CSV_DASHBOARD_CHART
        : LOG_ACTIONS_EXPORT_XLSX_DASHBOARD_CHART;
    this.props.logEvent(logAction, {
      slice_id: this.props.slice.slice_id,
      is_cached: this.props.isCached,
    });
    exportChart({
      formData: isFullCSV
        ? { ...this.props.formData, row_limit: this.props.maxRows }
        : this.props.formData,
      resultType: 'full',
      resultFormat: format,
      force: false,
      ownState: this.props.ownState,
      stateForExcel: this.props.stateForExcel,
    });
  }

  forceRefresh() {
    this.props.logEvent(LOG_ACTIONS_FORCE_REFRESH_CHART, {
      slice_id: this.props.slice.slice_id,
      is_cached: this.props.isCached,
    });
    return this.props.refreshChart(
      this.props.chart.id,
      true,
      this.props.dashboardId,
    );
  }

  getMetricNames() {
    let metrics = [];
    if (this.props.formData?.metric) {
      metrics.push(this.props.formData.metric.column?.column_name);
    }
    if (this.props.formData?.metrics) {
      metrics = [
        ...metrics,
        ...this.props.formData.metrics.map(
          metric => metric?.column?.column_name,
        ),
      ];
    }
    if (this.props.formData?.metrics_b) {
      metrics = [
        ...metrics,
        ...this.props.formData.metrics_b.map(
          metric => metric?.column?.column_name,
        ),
      ];
    }
    if (this.props.formData?.size) {
      metrics.push(this.props.formData.size.column?.column_name);
    }

    if (metrics.length > 0) {
      const customizeOptionsCodes =
        this.props?.formData.customizeOptions.externalCodes;
      const matchedMetrics = metrics.map(name => {
        const matchedCode = customizeOptionsCodes.find(
          code => code.ext_code === name,
        );
        return matchedCode?.sdesc_ru;
      });
      return matchedMetrics.filter(el => !!el);
    }
    return metrics;
  }

  getSliceName(metrics) {
    const {
      hideHeader,
      showHeaderMetrics,
      showHeaderMarket,
      showHeader100Market,
      showHeaderProduct,
      showHeader100Product,
      showHeaderPeriod,
      showHeaderComparisonPeriod,
      selectedPeriod,
      selectedComparisonPeriod,
      selectedMarketLabels,
      selected100MarketLabels,
      selectedProductLabels,
      selected100ProductLabels,
    } = this.props.formData ?? {};

    const periodDisplay = this.getPeriodDisplay(
      selectedPeriod?.value,
      selectedPeriod?.type,
      this.getLastAvailablePeriod(),
    );
    const compDisplay = this.getPeriodDisplay(
      selectedComparisonPeriod?.value,
      selectedComparisonPeriod?.type,
      null,
    );

    const headerParts = hideHeader ? [] : [this.props.sliceName];
    if (showHeaderMetrics === SHOW_IN_HEADER && metrics.length) {
      headerParts.push(metrics.join('; '));
    }

    const headerFactsSegments = [
      showHeaderMarket === SHOW_IN_HEADER
        ? formatLabeledList('Market', selectedMarketLabels)
        : null,
      showHeader100Market === SHOW_IN_HEADER
        ? formatLabeledList('100% Market', selected100MarketLabels)
        : null,
      showHeaderProduct === SHOW_IN_HEADER
        ? formatLabeledList('Product', selectedProductLabels)
        : null,
      showHeader100Product === SHOW_IN_HEADER
        ? formatLabeledList('100% Product', selected100ProductLabels)
        : null,
    ].filter(Boolean);
    if (headerFactsSegments.length) headerParts.push(headerFactsSegments.join('; '));

    const headerPeriodD =
      showHeaderPeriod === SHOW_IN_HEADER ? periodDisplay : null;
    const headerCompD =
      showHeaderComparisonPeriod === SHOW_IN_HEADER ? compDisplay : null;

    if (headerPeriodD && headerCompD) {
      headerParts.push(`${headerPeriodD} vs ${headerCompD}`);
    } else if (headerPeriodD) {
      headerParts.push(headerPeriodD);
    } else if (headerCompD) {
      headerParts.push(headerCompD);
    }

    return headerParts.filter(Boolean).join('; ');
  }

  render() {
    const {
      id,
      componentId,
      dashboardId,
      chart,
      slice,
      datasource,
      isExpanded,
      editMode,
      filters,
      formData,
      labelColors,
      sharedLabelColors,
      updateSliceName,
      toggleExpandSlice,
      timeout,
      supersetCanExplore,
      supersetCanShare,
      supersetCanCSV,
      addSuccessToast,
      addDangerToast,
      ownState,
      filterState,
      handleToggleFullSize,
      isFullSize,
      setControlValue,
      postTransformProps,
      datasetsStatus,
      isInView,
      emitCrossFilters,
      logEvent,

      selectedSelectors,
      selectorsDataLoaded,
    } = this.props;

    const { width } = this.state;
    // this prevents throwing in the case that a gridComponent
    // references a chart that is not associated with the dashboard
    if (!chart || !slice) {
      return <MissingChart height={this.getChartHeight()} />;
    }

    const { queriesResponse, chartUpdateEndTime, chartStatus } = chart;
    const isLoading = chartStatus === 'loading';
    // eslint-disable-next-line camelcase
    const isCached = queriesResponse?.map(({ is_cached }) => is_cached) || [];
    const cachedDttm =
      // eslint-disable-next-line camelcase
      queriesResponse?.map(({ cached_dttm }) => cached_dttm) || [];
    const initialValues = {};

    const metrics = this.getMetricNames();

    return (
      <SliceContainer
        className="chart-slice"
        data-test="chart-grid-component"
        data-test-chart-id={id}
        data-test-viz-type={slice.viz_type}
        data-test-chart-name={slice.slice_name}
      >
        {formData?.headerRowLimit !== 0 && (
          <SliceHeader
            innerRef={this.setHeaderRef}
            slice={slice}
            isExpanded={isExpanded}
            isCached={isCached}
            cachedDttm={cachedDttm}
            updatedDttm={chartUpdateEndTime}
            toggleExpandSlice={toggleExpandSlice}
            forceRefresh={this.forceRefresh}
            editMode={editMode}
            annotationQuery={chart.annotationQuery}
            logExploreChart={this.logExploreChart}
            logEvent={logEvent}
            onExploreChart={this.onExploreChart}
            exportCSV={this.exportCSV}
            exportXLSX={this.exportXLSX}
            exportFullCSV={this.exportFullCSV}
            exportFullXLSX={this.exportFullXLSX}
            updateSliceName={updateSliceName}
            sliceName={this.getSliceName(metrics)}
            supersetCanExplore={supersetCanExplore}
            supersetCanShare={supersetCanShare}
            supersetCanCSV={supersetCanCSV}
            componentId={componentId}
            dashboardId={dashboardId}
            filters={filters}
            addSuccessToast={addSuccessToast}
            addDangerToast={addDangerToast}
            handleToggleFullSize={handleToggleFullSize}
            isFullSize={isFullSize}
            chartStatus={chart.chartStatus}
            formData={formData}
            width={width}
            height={this.getHeaderHeight()}
          />
        )}
        {(() => {
          const sub = this.getSubheaderRows(metrics).join('; ');
          const subheaderRowLimit = formData?.subheaderRowLimit;
          return sub || subheaderRowLimit != null ? (
            <div ref={this.setSubheaderRef}>
              <ChartSubheader
                text={sub}
                width={width}
                rowLimit={subheaderRowLimit ?? 0}
              />
            </div>
          ) : null;
        })()}

        {/*
          This usage of dangerouslySetInnerHTML is safe since it is being used to render
          markdown that is sanitized with nh3. See:
             https://github.com/apache/superset/pull/4390
          and
             https://github.com/apache/superset/pull/23862
        */}
        {isExpanded && slice.description_markeddown && (
          <div
            className="slice_description bs-callout bs-callout-default"
            ref={this.setDescriptionRef}
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: slice.description_markeddown }}
          />
        )}

        {this.props.aiExplanation && (
          <Tooltip
            placement="topRight"
            overlayStyle={{ maxWidth: 360 }}
            title={
              <AiTooltipBody>
                <div className="ai-tooltip__head">
                  <Icons.Bolt iconSize="s" aria-hidden />
                  {t('AI explanation')}
                </div>
                {this.props.aiExplanation}
              </AiTooltipBody>
            }
          >
            <AiBadge
              className="ai-explanation"
              data-test="ai-explanation"
              role="note"
              tabIndex={0}
              aria-label={t('AI explanation')}
            >
              <Icons.Bolt iconSize="m" aria-hidden />
            </AiBadge>
          </Tooltip>
        )}

        <ChartWrapper className={cx('dashboard-chart')}>
          {isLoading && (
            <ChartOverlay
              style={{
                width,
                height: this.getChartHeight(),
              }}
            />
          )}

          <ChartContainer
            width={width}
            height={this.getChartHeight()}
            addFilter={this.changeFilter}
            onFilterMenuOpen={this.handleFilterMenuOpen}
            onFilterMenuClose={this.handleFilterMenuClose}
            annotationData={chart.annotationData}
            chartAlert={chart.chartAlert}
            chartId={id}
            chartStatus={chartStatus}
            datasource={datasource}
            dashboardId={dashboardId}
            initialValues={initialValues}
            formData={formData}
            labelColors={labelColors}
            sharedLabelColors={sharedLabelColors}
            ownState={ownState}
            filterState={filterState}
            queriesResponse={chart.queriesResponse}
            timeout={timeout}
            triggerQuery={chart.triggerQuery}
            vizType={slice.viz_type}
            setControlValue={setControlValue}
            postTransformProps={postTransformProps}
            datasetsStatus={datasetsStatus}
            isInView={isInView}
            emitCrossFilters={emitCrossFilters}
            selectedSelectors={selectedSelectors}
            selectorsDataLoaded={selectorsDataLoaded}
          />
        </ChartWrapper>
      </SliceContainer>
    );
  }
}

Chart.propTypes = propTypes;
Chart.defaultProps = defaultProps;

export default withRouter(Chart);
