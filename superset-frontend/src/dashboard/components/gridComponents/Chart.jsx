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
  buildHeaderText,
  buildSubheaderRows,
  getMetricNames,
  SHOW_IN_SUBHEADER,
} from 'src/dashboard/util/chartHeader';
import { buildFactFilterText } from 'src/dashboard/util/factFilterText';
import { exportCsvRaw } from 'src/dashboard/util/csvExport';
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
import Loading from 'src/components/Loading';
import { AxisAlignBridge } from 'src/dashboard/features/axisAlign';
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
  /** Bumps when axis-align group siblings or runtime change (forces re-render). */
  axisAlignGroupEpoch: PropTypes.string,
};

const defaultProps = {
  isCached: false,
  isComponentVisible: true,
  axisAlignGroupEpoch: '',
};

// we use state + shouldComponentUpdate() logic to prevent perf-wrecking
// resizing across all slices on a dashboard on every update
const RESIZE_TIMEOUT = 500;
const SHOULD_UPDATE_ON_PROP_CHANGES = Object.keys(propTypes).filter(
  prop =>
    prop !== 'width' && prop !== 'height' && prop !== 'isComponentVisible',
);
const DEFAULT_HEADER_HEIGHT = 22;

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

const AxisAlignOverlay = styled(ChartOverlay)`
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
`;

const HiddenChartLayer = styled.div`
  visibility: hidden;
  pointer-events: none;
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
    };

    this.changeFilter = this.changeFilter.bind(this);
    this.handleFilterMenuOpen = this.handleFilterMenuOpen.bind(this);
    this.handleFilterMenuClose = this.handleFilterMenuClose.bind(this);
    this.exportCSV = this.exportCSV.bind(this);
    this.exportFullCSV = this.exportFullCSV.bind(this);
    this.exportXLSX = this.exportXLSX.bind(this);
    this.exportFullXLSX = this.exportFullXLSX.bind(this);
    this.exportCsvRaw = this.exportCsvRaw.bind(this);
    this.forceRefresh = this.forceRefresh.bind(this);
    this.resize = debounce(this.resize.bind(this), RESIZE_TIMEOUT);
    this.setDescriptionRef = this.setDescriptionRef.bind(this);
    this.setHeaderRef = this.setHeaderRef.bind(this);
    this.setSubheaderRef = this.setSubheaderRef.bind(this);
    this.syncSubheaderHeight = this.syncSubheaderHeight.bind(this);
    this.teardownSubheaderObserver = this.teardownSubheaderObserver.bind(this);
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
      nextState.subheaderHeight !== this.state.subheaderHeight ||
      nextProps.axisAlignGroupEpoch !== this.props.axisAlignGroupEpoch ||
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
    this.syncSubheaderHeight();
  }

  componentWillUnmount() {
    this._isUnmounted = true;
    this.resize.cancel();
    this.teardownSubheaderObserver();
  }

  componentDidUpdate(prevProps) {
    if (this.props.isExpanded !== prevProps.isExpanded) {
      const descriptionHeight = this.getDescriptionHeight();
      this.setState({ descriptionHeight });
    }
    this.syncSubheaderHeight();
  }

  teardownSubheaderObserver() {
    if (this.subheaderObserver) {
      this.subheaderObserver.disconnect();
      this.subheaderObserver = null;
    }
  }

  syncSubheaderHeight() {
    if (this._isUnmounted) return;
    const subheaderHeight = this.getActualSubheaderHeight();
    if (subheaderHeight !== this.state.subheaderHeight) {
      this.setState({ subheaderHeight });
    }
  }

  getDescriptionHeight() {
    return this.props.isExpanded && this.descriptionRef
      ? this.descriptionRef.offsetHeight
      : 0;
  }

  getHeaderInput() {
    return {
      formData: this.props.formData,
      sliceName: this.props.sliceName,
      queriesResponse: this.props.chart?.queriesResponse,
    };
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
    return buildSubheaderRows(metrics, this.getHeaderInput());
  }

  getChartHeight() {
    const headerHeight = this.getHeaderHeight();
    return Math.max(
      this.state.height -
        headerHeight -
        this.state.subheaderHeight -
        this.state.descriptionHeight,
      20,
    );
  }

  getHeaderHeight() {
    // Prefer measured height once header is mounted (axis-align may force a
    // shared headerRowLimit that differs from props.formData).
    if (this.headerRef) {
      const computedStyle = getComputedStyle(this.headerRef).getPropertyValue(
        'margin-bottom',
      );
      const marginBottom = parseInt(computedStyle, 10) || 0;
      return this.headerRef.offsetHeight + marginBottom;
    }
    if (this.props.formData?.headerRowLimit === 0) {
      return 0;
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
    // Callback refs receive `null` then the node again on every parent
    // re-render. Clearing height on that transient null caused an infinite
    // 0 ↔ measured loop and broke axis-align. Only update when the node
    // identity actually changes to a real element, or when it stays gone.
    if (ref === this.subheaderRef) {
      return;
    }
    if (ref == null) {
      this.subheaderRefDetached = true;
      // Confirm unmount after this commit; ignore null→node flicker.
      queueMicrotask(() => {
        if (this._isUnmounted || !this.subheaderRefDetached) return;
        this.teardownSubheaderObserver();
        this.subheaderRef = null;
        this.subheaderRefDetached = false;
        this.syncSubheaderHeight();
      });
      return;
    }
    this.subheaderRefDetached = false;
    this.teardownSubheaderObserver();
    this.subheaderRef = ref;
    if (typeof ResizeObserver !== 'undefined') {
      this.subheaderObserver = new ResizeObserver(() => {
        this.syncSubheaderHeight();
      });
      this.subheaderObserver.observe(ref);
    }
    this.syncSubheaderHeight();
  }

  getActualSubheaderHeight() {
    return this.subheaderRef ? this.subheaderRef.offsetHeight : 0;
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

  exportCsvRaw() {
    const { formData, slice } = this.props;
    exportCsvRaw({
      formData,
      ownState: this.props.ownState,
      stateForExcel: this.props.stateForExcel,
      dashboardId: this.props.dashboardId,
      fileName: formData.korusExportInfo?.chart?.title || slice.slice_name,
    }).catch(error => {
      logging.error(error);
      this.props.addDangerToast(
        t('Sorry, something went wrong. Try again later.'),
      );
    });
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
    const exportInput = { ...this.getHeaderInput(), placeholder: false };
    const metrics = this.getMetricNames();
    const formDataWithHeaders = {
      ...(isFullCSV
        ? { ...this.props.formData, row_limit: this.props.maxRows }
        : this.props.formData),
      excelAdditionalHeader: buildHeaderText(metrics, exportInput),
      excelAdditionalSubheader: buildSubheaderRows(metrics, exportInput).join(
        '; ',
      ),
      excelFactFilterText: buildFactFilterText({
        ...this.props.stateForExcel?.customizeOptions,
        selectors: this.props.stateForExcel?.selectors?.selectors,
      }),
    };

    exportChart({
      formData: formDataWithHeaders,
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
    return getMetricNames(
      this.props.formData,
      this.props.chart?.queriesResponse,
    );
  }

  getSliceName(metrics) {
    return buildHeaderText(metrics, this.getHeaderInput());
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
        <AxisAlignBridge
          chartId={id}
          formData={formData}
          chartStatus={chartStatus}
          chartWidth={width}
          chartHeight={this.getChartHeight()}
          queriesResponse={chart.queriesResponse}
          postTransformProps={postTransformProps}
        >
          {({
            formData: alignedFormData,
            isAxisAlignBlocking,
            postTransformProps: alignedPostTransform,
          }) => {
            // Chrome (header/subheader) must use alignedFormData so shared
            // row limits actually reserve the same outside-canvas height.
            const sub = this.getSubheaderRows(metrics).join('; ');
            const subheaderRowLimit = alignedFormData?.subheaderRowLimit;
            // Axis-align: block until the whole group is ready.
            // Non-aligned charts keep the pre-existing loading cover only.
            const isLoading = chartStatus === 'loading';
            const showAxisAlignOverlay = isAxisAlignBlocking;
            const showLoadingOverlay = !isAxisAlignBlocking && isLoading;
            const chartNode = (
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
                formData={alignedFormData}
                labelColors={labelColors}
                sharedLabelColors={sharedLabelColors}
                ownState={ownState}
                filterState={filterState}
                queriesResponse={chart.queriesResponse}
                timeout={timeout}
                triggerQuery={chart.triggerQuery}
                vizType={slice.viz_type}
                setControlValue={setControlValue}
                postTransformProps={alignedPostTransform}
                datasetsStatus={datasetsStatus}
                isInView={isInView}
                emitCrossFilters={emitCrossFilters}
                selectedSelectors={selectedSelectors}
                selectorsDataLoaded={selectorsDataLoaded}
              />
            );
            return (
              <>
                {alignedFormData?.headerRowLimit !== 0 && (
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
                    exportCsvRaw={this.exportCsvRaw}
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
                    formData={alignedFormData}
                    width={width}
                    height={this.getHeaderHeight()}
                  />
                )}
                {sub || subheaderRowLimit != null ? (
                  <div ref={this.setSubheaderRef}>
                    <ChartSubheader
                      text={sub}
                      width={width}
                      rowLimit={subheaderRowLimit ?? 0}
                    />
                  </div>
                ) : null}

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
                    dangerouslySetInnerHTML={{
                      __html: slice.description_markeddown,
                    }}
                  />
                )}

                <ChartWrapper className={cx('dashboard-chart')}>
                  {showAxisAlignOverlay && (
                    <AxisAlignOverlay
                      style={{
                        width,
                        height: this.getChartHeight(),
                      }}
                    >
                      <Loading position="floating" />
                    </AxisAlignOverlay>
                  )}
                  {showLoadingOverlay && (
                    <ChartOverlay
                      style={{
                        width,
                        height: this.getChartHeight(),
                      }}
                    />
                  )}

                  {showAxisAlignOverlay ? (
                    <HiddenChartLayer>{chartNode}</HiddenChartLayer>
                  ) : (
                    chartNode
                  )}
                </ChartWrapper>
              </>
            );
          }}
        </AxisAlignBridge>
      </SliceContainer>
    );
  }
}

Chart.propTypes = propTypes;
Chart.defaultProps = defaultProps;

export default withRouter(Chart);
