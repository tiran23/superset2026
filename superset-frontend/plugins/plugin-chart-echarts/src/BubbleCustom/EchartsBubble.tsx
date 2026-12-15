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
import React, { useEffect, useMemo, useRef, useState } from 'react';
// eslint-disable-next-line import/no-extraneous-dependencies
import { useDispatch } from 'react-redux';
import {
  GridComponentOption,
  LineSeriesOption,
  ScatterSeriesOption,
  XAXisComponentOption,
  YAXisComponentOption,
} from 'echarts';
import { extent } from 'd3-array';
// eslint-disable-next-line import/no-extraneous-dependencies
import {
  setChartSetting,
  CustomChartSetting,
} from 'src/dashboard/reducers/customizeSlice';
import { BubbleChartTransformedProps } from './types';
import Echart from '../components/Echart';
import { isLegendShown } from '../utils/series';
import { BubbleLegend } from './components/BubbleLegend/BubbleLegend';
import {
  AXIS_LABELS_RESERVE_PX,
  DOTTED_X_AXIS_GAP_PX,
  DOTTED_Y_AXIS_GAP_PX,
  MINIMUM_BUBBLE_SIZE,
  XY_AXIS_SERIES_NAME,
} from './constants';
import { getDashboardBubbleRanges, sortBubbles } from './utils';
// import { styled, t } from '@superset-ui/core';
// import { SelectItem } from './components/SelectItem/SelectItem';
// import { Quadrant } from './components/Quadrant/Quadrant';

// const SelectsWrapper = styled('div')`
//   display: flex;
//   justify-content: center;
// `;

export default function EchartsBubble(props: BubbleChartTransformedProps) {
  const {
    height,
    width,
    echartOptions,
    refs,
    legendData,
    headersData,
    formData,
  } = props;

  const dispatch = useDispatch();

  const {
    // showSwotHeaders,
    // textTooltipForHeader1,
    // textTooltipForHeader3,
    // textTooltipForHeader2,
    // textTooltipForHeader4,
    // showDataZoomX,
    showDataZoomY,
  } = headersData;

  const chartSettings: CustomChartSetting | undefined =
    formData.customizeOptions?.customChartSettings?.find(
      (s: CustomChartSetting) => s.sliceId === formData.sliceId,
    );

  const ref = useRef<any>(null);
  const [legendHeight, setLegendHeight] = useState(0);

  const [maxBubbleSize, setMaxBubbleSize] = useState<number>(
    Number(chartSettings?.maxBubbleSize ?? formData.maxBubbleSize),
  );
  const [rowLimit, setRowLimit] = useState<number>(
    Number(chartSettings?.rowLimit ?? formData.rowLimit),
  );

  // регистрируем чарт в customChartSettings при маунте
  useEffect(() => {
    if (formData.sliceId) {
      dispatch(
        setChartSetting({
          sliceId: formData.sliceId,
          vizType: formData.vizType || 'bubble_custom',
          settings: {
            maxBubbleSize:
              chartSettings?.maxBubbleSize ?? +formData.maxBubbleSize,
            rowLimit: chartSettings?.rowLimit ?? +formData.rowLimit,
          },
        }),
      );
    }
  }, []);

  useEffect(() => {
    if (chartSettings?.maxBubbleSize !== undefined) {
      setMaxBubbleSize(Number(chartSettings.maxBubbleSize));
    }
    if (chartSettings?.rowLimit !== undefined) {
      setRowLimit(Number(chartSettings.rowLimit));
    }
  }, [chartSettings?.maxBubbleSize, chartSettings?.rowLimit]);

  useEffect(() => {
    if (ref.current) {
      setLegendHeight(ref.current.clientHeight * 2);
    }
  }, [ref.current]);


  // const handleMaxSizeChange = (newSize: number) => {
  //   setMaxBubbleSize(newSize);
  // };
  //
  // const handleRowLimitChange = (newRowLimit: number) => {
  //   setRowLimit(newRowLimit);
  // };

  const showSelect = window.location.pathname.includes('dashboard');
  const SELECTS_HEIGHT = 42;

  const chartHeight = showSelect
    ? height - legendHeight - SELECTS_HEIGHT
    : height - legendHeight;

  const chartWidth = showDataZoomY ? width - 30 : width;

  const updatedChartOptions = useMemo(() => {
    if (!showSelect) return echartOptions;

    // Примерный размер области с пузырьками — для зазоров пунктиров в пикселях.
    const grid = (echartOptions.grid ?? {}) as GridComponentOption;
    const gridOffset = (value: unknown) =>
      typeof value === 'number' ? value : 0;
    const plotWidth =
      chartWidth -
      gridOffset(grid.left) -
      gridOffset(grid.right) -
      AXIS_LABELS_RESERVE_PX;
    const plotHeight =
      chartHeight -
      gridOffset(grid.top) -
      gridOffset(grid.bottom) -
      AXIS_LABELS_RESERVE_PX;

    const allSeries = echartOptions.series as (
      | ScatterSeriesOption
      | LineSeriesOption
    )[];
    const bubbleSeries = allSeries.filter(
      (series): series is ScatterSeriesOption =>
        series.name !== XY_AXIS_SERIES_NAME,
    );
    const [bubbleMinValue, bubbleMaxValue] = extent(
      bubbleSeries,
      bubble => bubble.data![0][2],
    );
    const nodeSpread = bubbleMaxValue - bubbleMinValue;
    const normalizedBubbles = sortBubbles(
      bubbleSeries,
      formData.bubbleSortOrder,
    )
      .slice(0, rowLimit)
      .map(bubble => ({
        ...bubble,
        symbolSize:
          (((bubble.data![0][2] - bubbleMinValue) / nodeSpread) *
            (maxBubbleSize * 2) || 0) + MINIMUM_BUBBLE_SIZE,
      }));
    const points = normalizedBubbles
      .map(bubble => bubble.data?.[0])
      .filter(Array.isArray);
    const markLine = normalizedBubbles[0]?.markLine;
    const markers = (markLine?.data ?? []).flatMap(line =>
      Array.isArray(line) ? [] : [line],
    );
    const { xAxis, yAxis, diagonal } = getDashboardBubbleRanges(
      {
        values: points.map(point => point[0]),
        dottedValue: markers.find(line => line.xAxis !== undefined)?.xAxis,
        logarithmic: formData.logXAxis,
        dottedGapPx: DOTTED_X_AXIS_GAP_PX,
        plotSizePx: plotWidth,
      },
      {
        values: points.map(point => point[1]),
        dottedValue: markers.find(line => line.yAxis !== undefined)?.yAxis,
        logarithmic: formData.logYAxis,
        dottedGapPx: DOTTED_Y_AXIS_GAP_PX,
        plotSizePx: plotHeight,
      },
      Number(formData.axisPadding),
      legendData.xyAxis,
      formData.fitAxesToXy,
    );

    const series: (ScatterSeriesOption | LineSeriesOption)[] =
      normalizedBubbles;
    if (diagonal) {
      const originalDiagonal = allSeries.find(
        (item): item is LineSeriesOption =>
          item.name === XY_AXIS_SERIES_NAME && item.type === 'line',
      );
      series.push({
        ...(originalDiagonal ?? {
          name: XY_AXIS_SERIES_NAME,
          type: 'line',
          silent: true,
          showSymbol: false,
          animation: false,
          z: 0,
          lineStyle: {
            type: 'dashed',
            color: markLine?.lineStyle?.color,
            width: 1,
          },
        }),
        data: [
          [diagonal.min, diagonal.min],
          [diagonal.max, diagonal.max],
        ],
      });
    }

    return {
      ...echartOptions,
      series,
      xAxis: {
        ...(echartOptions.xAxis as XAXisComponentOption),
        min: xAxis?.min,
        max: xAxis?.max,
      },
      yAxis: {
        ...(echartOptions.yAxis as YAXisComponentOption),
        min: yAxis?.min,
        max: yAxis?.max,
      },
    };
  }, [
    chartHeight,
    chartWidth,
    echartOptions,
    formData,
    legendData.xyAxis,
    maxBubbleSize,
    rowLimit,
    showSelect,
  ]);

  const slicedChartOptions = (() => {
    const allSeries = echartOptions.series as ScatterSeriesOption[];
    const bubbleSeries = allSeries.filter(s => s.name !== XY_AXIS_SERIES_NAME);
    const xySeries = allSeries.filter(s => s.name === XY_AXIS_SERIES_NAME);
    return {
      ...echartOptions,
      series: [
        ...sortBubbles([...bubbleSeries], formData.bubbleSortOrder).slice(
          0,
          formData.rowLimit,
        ),
        ...xySeries,
      ],
    };
  })();

  return (
    <div>
      {/* оставлено на всякий случай */}
      {/* {showSelect && (
        <SelectsWrapper>
          <SelectItem
            title={t('Max bubble size')}
            options={[
              { value: 5, label: '5' },
              { value: 10, label: '10' },
              { value: 15, label: '15' },
              { value: 25, label: '25' },
              { value: 50, label: '50' },
              { value: 75, label: '75' },
              { value: 100, label: '100' },
            ]}
            onSelect={handleMaxSizeChange}
            value={maxBubbleSize}
          />

          <SelectItem
            title={t('Total bubble limit')}
            options={[
              { value: 5, label: '5' },
              { value: 10, label: '10' },
              { value: 25, label: '25' },
              { value: 50, label: '50' },
              { value: 100, label: '100' },
              { value: 250, label: '250' },
              { value: 500, label: '500' },
            ]}
            onSelect={handleRowLimitChange}
            value={rowLimit}
          />
        </SelectsWrapper>
      )} */}

      <div style={{ position: 'relative' }}>
        {/* {showSwotHeaders && (
          <Quadrant
            showDataZoomX={showDataZoomX}
            showDataZoomY={showDataZoomY}
            title="Возможности"
            position="topLeft"
            tooltip={textTooltipForHeader1}
          />
        )}
        {showSwotHeaders && (
          <Quadrant
            showDataZoomX={showDataZoomX}
            showDataZoomY={showDataZoomY}
            title="Сильные стороны"
            position="topRight"
            tooltip={textTooltipForHeader2}
          />
        )}
        {showSwotHeaders && (
          <Quadrant
            showDataZoomX={showDataZoomX}
            showDataZoomY={showDataZoomY}
            title="Слабые стороны"
            position="bottomLeft"
            tooltip={textTooltipForHeader4}
          />
        )}
        {showSwotHeaders && (
          <Quadrant
            showDataZoomX={showDataZoomX}
            showDataZoomY={showDataZoomY}
            title="Угрозы"
            position="bottomRight"
            tooltip={textTooltipForHeader3}
          />
        )} */}
        <Echart
          height={chartHeight}
          width={chartWidth}
          echartOptions={showSelect ? updatedChartOptions : slicedChartOptions}
          refs={refs}
        />
      </div>

      {isLegendShown(legendData.showLegend) && (
        <BubbleLegend ref={ref} data={legendData} />
      )}
    </div>
  );
}
