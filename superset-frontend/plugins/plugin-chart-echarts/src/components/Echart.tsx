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
  useRef,
  useEffect,
  useState,
  useMemo,
  useCallback,
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
} from 'react';
import { LegendState, styled } from '@superset-ui/core';
import { ECharts, init } from 'echarts';
// eslint-disable-next-line import/no-extraneous-dependencies
import { screenDevicePixelRatio, snapCssPx } from 'src/utils/chartPixelRatio';
import { EchartsHandler, EchartsProps, EchartsStylesProps } from '../types';
import { alignEchartsLayout, AxisAlignLayout } from '../utils/axisAlignLayout';
import CustomLegend, { CustomLegendItem } from './CustomLegend';
import {
  applyLabelAutoFit,
  LABEL_AUTO_FIT_KEY,
  LabelAutoFitSpec,
} from '../utils/labelAutoFit';

// После этих событий раскладка баров меняется без нового setOption
const LABEL_AUTO_FIT_EVENTS = [
  'datazoom',
  'legendselectchanged',
  'legendselected',
  'legendunselected',
  'legendselectall',
  'legendinverseselect',
];

// Mirrors CustomLegendInfo from customSettingsHelpers — kept local to avoid
// a cross-package deep import.
type CustomLegendInfo = {
  allData: string[];
  maxHeight?: number;
  maxWidth?: number;
  fontSize: number;
  minFontSize: number;
  orientation: 'top' | 'bottom' | 'left' | 'right';
  formatter?: (name: string) => string;
  reserved?: boolean;
  fillFromEnd?: boolean;
};

const Styles = styled.div<EchartsStylesProps>`
  height: ${({ height }) => height}px;
  width: ${({ width }) => width}px;
  flex-shrink: 0;
`;

function Echart(
  {
    width,
    height,
    echartOptions,
    eventHandlers,
    zrEventHandlers,
    selectedValues = {},
    refs,
    onLegendStateChanged,
  }: EchartsProps,
  ref: React.Ref<EchartsHandler>,
) {
  const divRef = useRef<HTMLDivElement>(null);
  if (refs) {
    // eslint-disable-next-line no-param-reassign
    refs.divRef = divRef;
  }
  const chartRef = useRef<ECharts>();
  const currentSelection = useMemo(
    () => Object.keys(selectedValues) || [],
    [selectedValues],
  );
  const previousSelection = useRef<string[]>([]);

  const [selectedState, setSelectedState] = useState<Record<string, boolean>>(
    {},
  );

  useImperativeHandle(ref, () => ({
    getEchartInstance: () => chartRef.current,
  }));

  // Служебные настройки легенды, осей и подписей не передаём в ECharts.
  const {
    __customLegend: customLegendInfo,
    __axisAlignLayout: axisAlignLayout,
    [LABEL_AUTO_FIT_KEY]: labelAutoFit,
    legendSwatches,
    ...setOptionReady
  } = (echartOptions || {}) as Record<string, any>;

  // Стабильные обработчики resize и событий читают актуальные настройки.
  const labelAutoFitRef = useRef<LabelAutoFitSpec | undefined>();
  labelAutoFitRef.current = labelAutoFit;
  const labelAutoFitOptionsRef = useRef<Record<string, any>>(setOptionReady);
  labelAutoFitOptionsRef.current = setOptionReady;
  const labelAutoFitSizeRef = useRef<number | null>(null);
  const labelAutoFitFrameRef = useRef<number | null>(null);

  const runLabelAutoFit = useCallback(() => {
    const spec = labelAutoFitRef.current;
    if (!chartRef.current || !spec) return;
    labelAutoFitSizeRef.current = applyLabelAutoFit(
      chartRef.current,
      labelAutoFitOptionsRef.current,
      spec,
      labelAutoFitSizeRef.current,
    );
  }, []);

  // В обработчике события ECharts setOption откладываем до следующего кадра.
  const scheduleLabelAutoFit = useCallback(() => {
    if (labelAutoFitFrameRef.current !== null) return;
    labelAutoFitFrameRef.current = requestAnimationFrame(() => {
      labelAutoFitFrameRef.current = null;
      runLabelAutoFit();
    });
  }, [runLabelAutoFit]);

  const hasCustomLegend = !!customLegendInfo;

  // Stable key that changes only when the series list changes — triggers
  // CustomLegend to reset pagination and re-measure page boundaries.
  const legendKey = useMemo(
    () =>
      (customLegendInfo as CustomLegendInfo | undefined)?.allData?.join(
        '\x00',
      ) ?? '',
    [customLegendInfo],
  );

  // Initialize selectedState from legend.selected whenever the series list
  // changes.  Between series changes, local state is the source of truth.
  useEffect(() => {
    if (!hasCustomLegend) return;
    const legSelected: Record<string, boolean> =
      (setOptionReady as any)?.legend?.selected ?? {};
    const allData: string[] =
      (customLegendInfo as CustomLegendInfo)?.allData ?? [];
    const initial: Record<string, boolean> = {};
    allData.forEach(name => {
      initial[name] = legSelected[name] !== false;
    });
    setSelectedState(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legendKey, hasCustomLegend]);

  // Build CustomLegendItem[] from echartOptions series colors + selectedState.
  const customLegendItems: CustomLegendItem[] = useMemo(() => {
    if (!hasCustomLegend) return [];
    const info = customLegendInfo as CustomLegendInfo;
    const allData: string[] = info?.allData ?? [];

    // Try to resolve series color from itemStyle or lineStyle.
    const colorMap: Record<string, string> = {};
    const outlineMap: Record<string, boolean> = {};
    const seriesArr: any[] = (setOptionReady as any)?.series ?? [];
    seriesArr.forEach((s: any) => {
      if (s?.name) {
        const fill = s.itemStyle?.color;
        const border = s.itemStyle?.borderColor;
        const outline = fill === 'transparent' && Boolean(border);
        outlineMap[s.name] = outline;
        colorMap[s.name] = outline
          ? border
          : fill ?? s.lineStyle?.color ?? s.color ?? '';
      }
      // Pie (and similar) charts store per-slice colors on data items, not on
      // the series itself.  Scan data items so pie legend icons get their real
      // color instead of falling back to grey.
      if (Array.isArray(s?.data)) {
        s.data.forEach((d: any) => {
          if (!d || typeof d !== 'object') return;
          const dName: string | undefined = d.name;
          if (dName && !colorMap[dName]) {
            colorMap[dName] = d.itemStyle?.color ?? d.color ?? '';
          }
        });
      }
    });

    return allData.map(name => {
      const bound = legendSwatches?.[name];
      if (bound) {
        return {
          name,
          label: info.formatter ? info.formatter(name) : undefined,
          color: bound.color,
          outline: Boolean(bound.outline),
          border: bound.border,
          hatch: bound.hatch,
          selected: selectedState[name] !== false,
        };
      }
      return {
        name,
        label: info.formatter ? info.formatter(name) : undefined,
        color: colorMap[name] || '#666',
        outline: Boolean(outlineMap[name]),
        selected: selectedState[name] !== false,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hasCustomLegend,
    legendKey,
    legendSwatches,
    selectedState,
    setOptionReady?.series,
  ]);

  // Toggle a legend series and keep selectedState + ECharts model in sync.
  const handleLegendToggle = useCallback(
    (name: string) => {
      setSelectedState(prev => {
        const next = { ...prev, [name]: !prev[name] };
        onLegendStateChanged?.(next as LegendState);
        return next;
      });
    },
    [onLegendStateChanged],
  );

  // Updated on every render so the stable callbacks always read the current value.
  const isPieRef = useRef(false);
  isPieRef.current = ((setOptionReady as any)?.series ?? []).some(
    (s: any) => s.type === 'pie',
  );

  const handleLegendHighlight = useCallback((name: string) => {
    if (isPieRef.current) {
      chartRef.current?.dispatchAction({ type: 'highlight', name });
    }
  }, []);

  const handleLegendDownplay = useCallback((name: string) => {
    if (isPieRef.current) {
      chartRef.current?.dispatchAction({ type: 'downplay', name });
    }
  }, []);

  // Top/bottom legends occupy exactly maxHeight pixels of chart height;
  // left/right legends occupy exactly maxWidth pixels of chart width.
  // The canvas gets the rest along the corresponding axis.
  const info = hasCustomLegend ? (customLegendInfo as CustomLegendInfo) : null;
  const isVerticalLegend =
    info?.orientation === 'left' || info?.orientation === 'right';
  const canvasHeight = snapCssPx(
    info && !isVerticalLegend ? height - (info.maxHeight ?? 0) : height,
  );
  const canvasWidth = snapCssPx(
    isVerticalLegend ? width - (info?.maxWidth ?? 0) : width,
  );

  const alignmentWidth = axisAlignLayout ? canvasWidth : undefined;
  const alignmentHeight = axisAlignLayout ? canvasHeight : undefined;

  useEffect(() => {
    if (!divRef.current) return;
    if (!chartRef.current) {
      chartRef.current = init(divRef.current, undefined, {
        devicePixelRatio: screenDevicePixelRatio(),
      });
    }

    // Wrap click handler to swallow clicks on graphic elements.
    const wrappedHandlers = {
      ...(eventHandlers || {}),
      ...(eventHandlers?.click
        ? {
            click: (params: any) => {
              if (params?.componentType === 'graphic') return;
              eventHandlers.click(params);
            },
          }
        : {}),
    };

    Object.entries(wrappedHandlers).forEach(([name, handler]) => {
      chartRef.current?.off(name);
      chartRef.current?.on(name, handler as any);
    });

    Object.entries(zrEventHandlers || {}).forEach(([name, handler]) => {
      chartRef.current?.getZr().off(name);
      chartRef.current?.getZr().on(name, handler);
    });

    // Регистрируем после внешних обработчиков: off(name) снимает и наш.
    LABEL_AUTO_FIT_EVENTS.forEach(name => {
      chartRef.current?.off(name, scheduleLabelAutoFit);
      if (labelAutoFit) {
        chartRef.current?.on(name, scheduleLabelAutoFit);
      }
    });

    // The custom legend hides ECharts' built-in legend (show: false), but
    // the legend model still controls series/slice visibility via
    // legend.selected.  notMerge=true resets selected to all-true on every
    // call, so re-inject the current React selection state each time.
    const optionsToApply = hasCustomLegend
      ? {
          ...setOptionReady,
          legend: Array.isArray(setOptionReady.legend)
            ? (setOptionReady.legend as any[]).map((l: any) => ({
                ...l,
                selected: selectedState,
              }))
            : { ...setOptionReady.legend, selected: selectedState },
        }
      : setOptionReady;

    // Для выравнивания измеряем canvas после вычета места под легенду.
    if (alignmentWidth !== undefined && alignmentHeight !== undefined) {
      chartRef.current.resize({
        width: alignmentWidth,
        height: alignmentHeight,
      });
    }
    chartRef.current.setOption(optionsToApply, true);
    alignEchartsLayout(chartRef.current, axisAlignLayout as AxisAlignLayout);
    // После сброса настроек подбираем подписи по выровненной геометрии.
    labelAutoFitSizeRef.current = null;
    runLabelAutoFit();
  }, [
    echartOptions,
    eventHandlers,
    zrEventHandlers,
    hasCustomLegend,
    selectedState,
    alignmentWidth,
    alignmentHeight,
    axisAlignLayout,
    labelAutoFit,
    runLabelAutoFit,
    scheduleLabelAutoFit,
  ]);

  // Resize the ECharts canvas whenever the available canvas dimensions change.
  useEffect(() => {
    chartRef.current?.resize({ width: canvasWidth, height: canvasHeight });
  }, [canvasWidth, canvasHeight]);

  // highlighting
  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.dispatchAction({
      type: 'downplay',
      dataIndex: previousSelection.current.filter(
        value => !currentSelection.includes(value),
      ),
    });
    if (currentSelection.length) {
      chartRef.current.dispatchAction({
        type: 'highlight',
        dataIndex: currentSelection,
      });
    }
    previousSelection.current = currentSelection;
  }, [currentSelection]);

  // did mount / unmount
  useEffect(() => {
    chartRef.current?.resize({ width: canvasWidth, height: canvasHeight });
    return () => {
      if (labelAutoFitFrameRef.current !== null) {
        cancelAnimationFrame(labelAutoFitFrameRef.current);
      }
      chartRef.current?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    chartRef.current?.resize({ width: canvasWidth, height: canvasHeight });
    runLabelAutoFit();
  }, [canvasWidth, canvasHeight, runLabelAutoFit]);

  const canvas = (
    <Styles ref={divRef} height={canvasHeight} width={canvasWidth} />
  );

  // 'column-reverse': canvas (first in DOM) renders at bottom, legend at top → orientation=top ✓
  // 'column':         canvas (first in DOM) renders at top, legend at bottom → orientation=bottom ✓
  // 'row':            canvas (first in DOM) renders at left, legend at right → orientation=right ✓
  // 'row-reverse':    canvas (first in DOM) renders at right, legend at left → orientation=left ✓
  const flexDirection =
    info?.orientation === 'bottom'
      ? 'column'
      : info?.orientation === 'right'
        ? 'row'
        : info?.orientation === 'left'
          ? 'row-reverse'
          : 'column-reverse';
  const legendNode = info ? (
    <CustomLegend
      key={`${legendKey}:${info.fontSize}:${info.minFontSize}`}
      items={customLegendItems}
      maxHeight={info.maxHeight}
      maxWidth={info.maxWidth}
      height={height}
      fontSize={info.fontSize}
      minFontSize={info.minFontSize}
      orientation={info.orientation}
      width={width}
      reserved={info.reserved}
      fillFromEnd={info.fillFromEnd}
      onToggle={handleLegendToggle}
      onHighlight={handleLegendHighlight}
      onDownplay={handleLegendDownplay}
    />
  ) : null;

  // canvas is always the first child so React never unmounts/remounts the
  // underlying DOM node when hasCustomLegend or orientation changes.
  // flexDirection controls visual order without touching the DOM structure.
  return (
    <div
      style={{
        display: 'flex',
        flexDirection,
        width,
        height,
        overflow: 'hidden',
      }}
    >
      {canvas}
      {legendNode}
    </div>
  );
}

export default forwardRef(Echart);
