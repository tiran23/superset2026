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
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DTTM_ALIAS,
  BinaryQueryObjectFilterClause,
  AxisType,
  getTimeFormatter,
  getColumnLabel,
  getNumberFormatter,
  LegendState,
  ensureIsArray,
  t,
} from '@superset-ui/core';
import { ViewRootGroup } from 'echarts/types/src/util/types';
import GlobalModel from 'echarts/types/src/model/Global';
import ComponentModel from 'echarts/types/src/model/Component';
import { EchartsHandler, EventHandlers } from '../../../types';
import Echart from '../../../components/Echart';
import { OrientationType, TimeseriesChartTransformedProps } from '../../types';
import { formatSeriesName } from '../../../utils/series';
import { ExtraControls } from '../../../components/ExtraControls';
import Button from 'src/components/Button';

const TIMER_DURATION = 300;
const CHART_PADDING = 100;
const BUTTON_ZONE = 1;

export default function EchartsTimeseries({
  formData,
  height,
  width,
  echartOptions,
  groupby,
  labelMap,
  selectedValues,
  setDataMask,
  setControlValue,
  legendData = [],
  onContextMenu,
  onLegendStateChanged,
  onFocusedSeries,
  xValueFormatter,
  xAxis,
  refs,
  emitCrossFilters,
  coltypeMapping,
}: TimeseriesChartTransformedProps) {
  const { stack } = formData;
  const echartRef = useRef<EchartsHandler | null>(null);
  // eslint-disable-next-line no-param-reassign
  refs.echartRef = echartRef;
  const clickTimer = useRef<ReturnType<typeof setTimeout>>();
  const extraControlRef = useRef<HTMLDivElement>(null);
  const [extraControlHeight, setExtraControlHeight] = useState(0);
  useEffect(() => {
    const updatedHeight = extraControlRef.current?.offsetHeight || 0;
    setExtraControlHeight(updatedHeight);
  }, [formData.showExtraControls]);

  const isHorizontal = formData?.orientation === OrientationType.Horizontal;
  const catIdx = isHorizontal ? 1 : 0; // [value, category]

  // точка либо массив сама по себе либо объект у него достаем value {value: [...], ...}
  const getPoint = (d: any) => (Array.isArray(d) ? d : d?.value);

  // мемоизированный список всех категорий (как )
  const allCategories = useMemo(() => {
    const set = new Set<string | number>();
    ensureIsArray((echartOptions as any).series).forEach((s: any) => {
      if (s.__collectionIndex === undefined) return;
      ensureIsArray(s.data).forEach((d: any) => {
        const p = getPoint(d);
        if (p) set.add(p[catIdx]);
      });
    });
    return Array.from(set);
  }, [echartOptions, catIdx]);

  const totalCount = allCategories.length;
  const categoriesKey = allCategories.join('|');

  const pageSize = Math.max(0, Number(formData.pageSize) || 0);
  const rowHeight =
    Number(formData.rowHeight) > 0 ? Number(formData.rowHeight) : 32;
  const paginationEnabled = isHorizontal && pageSize > 0;

  const [visibleCount, setVisibleCount] = useState<number>(
    paginationEnabled ? pageSize : Infinity,
  );

  // сбрасываем при смене пагинации или если состав категорий поменялся
  useEffect(() => {
    setVisibleCount(paginationEnabled ? pageSize : Infinity);
  }, [paginationEnabled, pageSize, categoriesKey]);

  const hasMore = visibleCount < totalCount;

  const pagedOptions = useMemo(() => {
    if (!paginationEnabled) return echartOptions;
    const opts: any = echartOptions;
    const visible = allCategories.slice(-visibleCount);
    const visibleSet = new Set(visible);

    const series = ensureIsArray(opts.series).map((s: any) =>
      s.__collectionIndex === undefined
        ? s
        : {
            ...s,
            data: ensureIsArray(s.data).filter((d: any) =>
              visibleSet.has(getPoint(d)?.[catIdx]),
            ),
          },
    );

    const yAxis = ensureIsArray(opts.yAxis).map((a: any) => ({
      ...a,
      data: visible,
    }));

    return { ...opts, series, yAxis };
  }, [echartOptions, allCategories, visibleCount, paginationEnabled, catIdx]);

  const getModelInfo = (target: ViewRootGroup, globalModel: GlobalModel) => {
    let el = target;
    let model: ComponentModel | null = null;
    while (el) {
      // eslint-disable-next-line no-underscore-dangle
      const modelInfo = el.__ecComponentInfo;
      if (modelInfo != null) {
        model = globalModel.getComponent(modelInfo.mainType, modelInfo.index);
        break;
      }
      el = el.parent;
    }
    return model;
  };

  const getCrossFilterDataMask = useCallback(
    (value: string) => {
      const selected: string[] = Object.values(selectedValues);
      let values: string[];
      if (selected.includes(value)) {
        values = selected.filter(v => v !== value);
      } else {
        values = [value];
      }
      const groupbyValues = values.map(value => labelMap[value]);
      return {
        dataMask: {
          extraFormData: {
            filters:
              values.length === 0
                ? []
                : groupby.map((col, idx) => {
                    const val = groupbyValues.map(v => v[idx]);
                    if (val === null || val === undefined)
                      return {
                        col,
                        op: 'IS NULL' as const,
                      };
                    return {
                      col,
                      op: 'IN' as const,
                      val: val as (string | number | boolean)[],
                    };
                  }),
          },
          filterState: {
            label: groupbyValues.length ? groupbyValues : undefined,
            value: groupbyValues.length ? groupbyValues : null,
            selectedValues: values.length ? values : null,
          },
        },
        isCurrentValueSelected: selected.includes(value),
      };
    },
    [groupby, labelMap, selectedValues],
  );

  const handleChange = useCallback(
    (value: string) => {
      if (!emitCrossFilters) {
        return;
      }
      setDataMask(getCrossFilterDataMask(value).dataMask);
    },
    [emitCrossFilters, setDataMask, getCrossFilterDataMask],
  );

  const eventHandlers: EventHandlers = {
    click: props => {
      if (clickTimer.current) {
        clearTimeout(clickTimer.current);
      }
      // Ensure that double-click events do not trigger single click event. So we put it in the timer.
      clickTimer.current = setTimeout(() => {
        const { seriesName: name } = props;
        handleChange(name);
      }, TIMER_DURATION);
    },
    mouseout: () => {
      onFocusedSeries(null);
    },
    mouseover: params => {
      onFocusedSeries(params.seriesName);
    },
    legendselectchanged: payload => {
      onLegendStateChanged?.(payload.selected);
    },
    legendselectall: payload => {
      onLegendStateChanged?.(payload.selected);
    },
    legendinverseselect: payload => {
      onLegendStateChanged?.(payload.selected);
    },
    contextmenu: async eventParams => {
      if (onContextMenu) {
        eventParams.event.stop();
        const { data, seriesName } = eventParams;
        const drillToDetailFilters: BinaryQueryObjectFilterClause[] = [];
        const drillByFilters: BinaryQueryObjectFilterClause[] = [];
        const pointerEvent = eventParams.event.event;
        const values = [
          ...(eventParams.name ? [eventParams.name] : []),
          ...(labelMap[seriesName] ?? []),
        ];
        const groupBy = ensureIsArray(formData.groupby);
        if (data && xAxis.type === AxisType.Time) {
          drillToDetailFilters.push({
            col:
              // if the xAxis is '__timestamp', granularity_sqla will be the column of filter
              xAxis.label === DTTM_ALIAS
                ? formData.granularitySqla
                : xAxis.label,
            grain: formData.timeGrainSqla,
            op: '==',
            val: data[0],
            formattedVal: xValueFormatter(data[0]),
          });
        }
        [
          ...(xAxis.type === AxisType.Category && data ? [xAxis.label] : []),
          ...groupBy,
        ].forEach((dimension, i) =>
          drillToDetailFilters.push({
            col: dimension,
            op: '==',
            val: values[i],
            formattedVal: String(values[i]),
          }),
        );
        groupBy.forEach((dimension, i) => {
          const val = labelMap[seriesName][i];
          drillByFilters.push({
            col: dimension,
            op: '==',
            val,
            formattedVal: formatSeriesName(values[i], {
              timeFormatter: getTimeFormatter(formData.dateFormat),
              numberFormatter: getNumberFormatter(formData.numberFormat),
              coltype: coltypeMapping?.[getColumnLabel(dimension)],
            }),
          });
        });

        onContextMenu(pointerEvent.clientX, pointerEvent.clientY, {
          drillToDetail: drillToDetailFilters,
          crossFilter: getCrossFilterDataMask(seriesName),
          drillBy: { filters: drillByFilters, groupbyFieldName: 'groupby' },
        });
      }
    },
  };

  const zrEventHandlers: EventHandlers = {
    dblclick: params => {
      // clear single click timer
      if (clickTimer.current) {
        clearTimeout(clickTimer.current);
      }
      const pointInPixel = [params.offsetX, params.offsetY];
      const echartInstance = echartRef.current?.getEchartInstance();
      if (echartInstance?.containPixel('grid', pointInPixel)) {
        // do not trigger if click unstacked chart's blank area
        if (!stack && params.target?.type === 'ec-polygon') return;
        // @ts-ignore
        const globalModel = echartInstance.getModel();
        const model = getModelInfo(params.target, globalModel);
        if (model) {
          const { name } = model;
          const legendState: LegendState = legendData.reduce(
            (previous, datum) => ({
              ...previous,
              [datum]: datum === name,
            }),
            {},
          );
          onLegendStateChanged?.(legendState);
        }
      }
    },
  };

  return (
    <>
      <div ref={extraControlRef}>
        <ExtraControls formData={formData} setControlValue={setControlValue} />
      </div>
      {(() => {
        const availableHeight = Math.max(0, height - extraControlHeight);
        const reservedForButton = isHorizontal && hasMore ? BUTTON_ZONE : 0;
        const canvasWidth =
          typeof formData?.canvasWidth === 'number' &&
          Number.isFinite(formData.canvasWidth) &&
          formData.canvasWidth > 0
            ? formData.canvasWidth
            : width;
        const canvasHeight =
          typeof formData?.canvasHeight === 'number' &&
          Number.isFinite(formData.canvasHeight) &&
          formData.canvasHeight > 0
            ? formData.canvasHeight
            : availableHeight;

        const wrapperStyle: React.CSSProperties = isHorizontal
          ? {
              width: '100%',
              height: availableHeight,
              overflowX: 'hidden',
              overflowY: 'auto',
            }
          : {
              width: '100%',
              height: availableHeight,
              overflowX: 'auto',
              overflowY: 'hidden',
            };

        const wrapperHeight = Math.max(0, availableHeight - reservedForButton);

        const fixedWidth = isHorizontal ? width : canvasWidth;

        const contentHeight =
          Math.min(visibleCount, totalCount) * rowHeight + CHART_PADDING;
        const fixedHeight = paginationEnabled
          ? contentHeight
          : isHorizontal
            ? canvasHeight
            : availableHeight;

        return (
          <div style={{ ...wrapperStyle, height: wrapperHeight }}>
            <Echart
              ref={echartRef}
              refs={refs}
              height={fixedHeight}
              width={fixedWidth}
              echartOptions={pagedOptions}
              eventHandlers={eventHandlers}
              zrEventHandlers={zrEventHandlers}
              selectedValues={selectedValues}
              onLegendStateChanged={onLegendStateChanged}
            />
            {isHorizontal && hasMore && (
              <div
                style={{
                  height: BUTTON_ZONE,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <Button
                  buttonSize="small"
                  onClick={() =>
                    setVisibleCount(c => Math.min(c + pageSize, totalCount))
                  }
                >
                  {t('Show more')} ({totalCount - visibleCount})
                </Button>
              </div>
            )}
          </div>
        );
      })()}
    </>
  );
}