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
import { ScatterSeriesOption } from 'echarts';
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
import { MINIMUM_BUBBLE_SIZE, XY_AXIS_SERIES_NAME } from './constants';
import { sortBubbles } from './utils';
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

  function normalizeSymbolSize(
    nodes: ScatterSeriesOption[],
    maxBubbleValue: number,
  ) {
    const [bubbleMinValue, bubbleMaxValue] = extent(nodes, x => x.data![0][2]);
    const nodeSpread = bubbleMaxValue - bubbleMinValue;
    const sortedNodes = sortBubbles([...nodes], formData.bubbleSortOrder);
    const slicedNodes = sortedNodes.slice(0, rowLimit);
    return slicedNodes.map(node => ({
      ...node,
      symbolSize:
        (((node.data![0][2] - bubbleMinValue) / nodeSpread) *
          (maxBubbleValue * 2) || 0) + MINIMUM_BUBBLE_SIZE,
    }));
  }

  const updatedChartOptions = useMemo(() => {
    const allSeries = echartOptions.series as ScatterSeriesOption[];
    const bubbleSeries = allSeries.filter(s => s.name !== XY_AXIS_SERIES_NAME);
    const xySeries = allSeries.filter(s => s.name === XY_AXIS_SERIES_NAME);

    const normalizedBubbles = normalizeSymbolSize(bubbleSeries, maxBubbleSize);
    const xValues = normalizedBubbles.map(el => el?.data[0][0]);
    const yValues = normalizedBubbles.map(el => el?.data[0][1]);

    const minX = Math.min(...xValues);
    const maxX = Math.max(...xValues);
    const minY = Math.min(...yValues);
    const maxY = Math.max(...yValues);

    const { axisPadding } = formData;

    const absYDiff = Math.abs(maxY - minY);
    const absXDiff = Math.abs(maxX - minX);

    const paddingY = absYDiff * (Number(axisPadding) / 100);
    const paddingX = absXDiff * ((Number(axisPadding) * 2) / 100);

    return {
      ...echartOptions,
      // @ts-ignore
      series: [...normalizedBubbles, ...xySeries],
      xAxis: {
        ...echartOptions.xAxis,
        min: minX - paddingX,
        max: maxX + paddingX,
      },
      yAxis: {
        ...echartOptions.yAxis,
        min: minY - paddingY,
        max: maxY + paddingY,
      },
    };
  }, [maxBubbleSize, rowLimit, echartOptions]);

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

  const showSelect = window.location.pathname.includes('dashboard');
  const SELECTS_HEIGHT = 42;

  const chartHeight = showSelect
    ? height - legendHeight - SELECTS_HEIGHT
    : height - legendHeight;

  const chartWidth = showDataZoomY ? width - 30 : width;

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
