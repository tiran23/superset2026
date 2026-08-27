import type { CustomSeriesOption, CustomSeriesRenderItem } from 'echarts';
import type {
  IBuildAxisLabelSeriesOptions,
  IBuildCompactSeriesOptions,
  ICompactLayoutOptions,
  ICompactLayoutResult,
  ICompactPosition,
  ValueLookup,
} from './types';

const CUSTOM_STACKED_SERIES_OPTION_ID = 'compact-total-labels';
const CUSTOM_STACKED_SERIES_OPTION_NAME = '__compact_total_labels__';

const CUSTOM_AXIS_LABEL_SERIES_ID = 'compact-axis-labels';
const CUSTOM_AXIS_LABEL_SERIES_NAME = '__compact_axis_labels__';

const DEFAULT_BAR_WIDTH = 1;
const DEFAULT_WITHIN_GAP = 0.3;
const DEFAULT_GROUP_GAP = 1;

export const buildCompactLayout = (
  mkt: string[],
  prod: string[],
  options: ICompactLayoutOptions = {},
): ICompactLayoutResult => {
  const barWidth = options.barWidth ?? DEFAULT_BAR_WIDTH;
  const withinGap = (options.withinGap ?? DEFAULT_WITHIN_GAP) * barWidth;
  const groupGap = (options.groupGap ?? DEFAULT_GROUP_GAP) * barWidth;

  const positions: ICompactPosition[] = [];
  let x = 0;

  mkt.forEach((mkt, mktIdx) => {
    const groupStartIdx = positions.length;

    prod.forEach((prod, prodIdx) => {
      if (prodIdx > 0) x += barWidth + withinGap;
      positions.push({ mkt, prod, x, isGroupCenter: false });
    });

    const groupCenterOffset = Math.floor((prod.length - 1) / 2);
    positions[groupStartIdx + groupCenterOffset].isGroupCenter = true;

    if (mktIdx < mkt.length - 1) x += barWidth + groupGap;
  });

  const minX = (positions[0]?.x ?? 0) - barWidth;
  const maxX = (positions[positions.length - 1]?.x ?? 0) + barWidth;

  return { positions, minX, maxX };
};

interface IValueLookupProps {
  data: Record<string, any>[];
  substituteColumn?: string;
  xAxisOrig: string;
  rightSideRemoveSeparator: string;
  useFacts?: boolean;
}

// вынес логику с transformProps (кто то уже писал)
export const createValueLookup =
  ({
    data,
    substituteColumn,
    xAxisOrig,
    rightSideRemoveSeparator,
    useFacts,
  }: IValueLookupProps): ValueLookup =>
  (mkt, prod, series) => {
    let dataRecord: Record<string, any> = {};

    if (substituteColumn) {
      dataRecord = data.find(r => r[substituteColumn] === prod) || {};
    } else {
      dataRecord = data.find(r => r[xAxisOrig] === prod) || {};
    }

    const isSeriesArr = Array.isArray(series);
    const key =
      Object.keys(dataRecord).filter(k => {
        const subs = mkt?.split?.(rightSideRemoveSeparator);
        const seriesS = isSeriesArr ? series : [series];
        const newKey = [...seriesS, ...(subs || [])]
          .map(e => e.split(', '))
          .flat()
          .sort()
          .join();
        const oldKey = k
          .split(useFacts ? ' | ' : ', ')
          .sort()
          .join();
        return newKey === oldKey;
      }) || '';

    if (!key.length) return undefined;
    if (typeof key === 'string' || key.length === 1) {
      return dataRecord[key as unknown as string];
    }
    return (key as unknown as string[]).reduce(
      (pv, cv) => pv + (dataRecord[cv] || 0),
      0,
    );
  };

export const buildCompactStackedSeries = (
  { positions }: ICompactLayoutResult,
  {
    seriesNames,
    getValue,
    seriesLabel,
    seriesId,
    seriesColor,
    showPercent,
    showValue,
    hideLabels,
    percentageThreshold,
    resolvedStackedValueLabelsMode,
    formatStackValue,
    segmentLabelColor,
    totalLabelColor,
  }: IBuildCompactSeriesOptions,
) => {
  const raw: (number | undefined)[][] = positions.map(position =>
    seriesNames.map(seriesName =>
      getValue(position.mkt, position.prod, seriesName),
    ),
  );

  const factors = positions.map((_, positionIdx) => {
    if (!showPercent) return 1;
    const sum = raw[positionIdx].reduce<number>(
      (acc, val) => acc + Math.abs(val || 0),
      0,
    );
    return sum > 0 ? 100 / sum : 0;
  });

  const stackedByPosition = positions.map((_, positionIdx) => {
    let positiveCursor = 0;
    let negativeCursor = 0;
    return seriesNames.map((_, seriesNameIdx) => {
      const val = raw[positionIdx][seriesNameIdx];
      if (typeof val !== 'number') return null;
      const scaled = val * factors[positionIdx];
      let base: number;
      if (scaled >= 0) {
        base = positiveCursor;
        positiveCursor += scaled;
      } else {
        negativeCursor += scaled;
        base = negativeCursor - scaled;
      }
      return { base, delta: scaled };
    });
  });

  const totalsByPosition = positions.map((_, positionIdx) =>
    stackedByPosition[positionIdx].reduce(
      (acc, stackPosition) => acc + (stackPosition?.delta ?? 0),
      0,
    ),
  );
  const absTotalsByPosition = positions.map((_, positionIdx) =>
    stackedByPosition[positionIdx].reduce(
      (acc, stackPosition) => acc + Math.abs(stackPosition?.delta ?? 0),
      0,
    ),
  );

  const series: CustomSeriesOption[] = seriesNames.map(
    (seriesName, seriesNameIdx) => {
      const name = seriesLabel(seriesName);
      const color = seriesColor(name);

      const data = positions.map((position, positionIdx) => {
        const cell = stackedByPosition[positionIdx][seriesNameIdx];
        return {
          value: [position.x, cell?.delta ?? null, cell?.base ?? 0],
          mkt: position.mkt,
          prod: position.prod,
          seriesName: name,
          positionIdx,
        };
      });

      const renderItem: CustomSeriesRenderItem = (params, api) => {
        const delta = api.value(1) as number;
        if (delta === null || Number.isNaN(delta)) return undefined as any;

        const positionIdx = params.dataIndex as number;
        const x = api.value(0) as number;
        const base = api.value(2) as number;
        const p0 = api.coord([x, base]);
        const p1 = api.coord([x, base + delta]);
        const width = api.size!([1, 0] as any)[0] as number;

        const top = Math.min(p0[1], p1[1]);
        const height = Math.abs(p0[1] - p1[1]);

        const children: any[] = [
          {
            type: 'rect',
            shape: { x: p0[0] - width / 2, y: top, width, height },
            style: api.style(),
          },
        ];

        if (
          showValue &&
          !hideLabels &&
          resolvedStackedValueLabelsMode !== 'segments' &&
          delta !== 0
        ) {
          const absTotal = absTotalsByPosition[positionIdx];
          const threshold = ((percentageThreshold || 0) / 100) * absTotal;
          if (!(threshold > 0 && Math.abs(delta) < threshold)) {
            children.push({
              type: 'text',
              style: {
                text: formatStackValue(delta),
                x: p0[0],
                y: top + height / 2,
                textAlign: 'center',
                textVerticalAlign: 'middle',
                fill: '#fff',
                fontSize: 11,
              },
            });
          }
        }

        return { type: 'group', children };
      };

      return {
        id: seriesId(seriesName, seriesNameIdx),
        name,
        type: 'custom',
        coordinateSystem: 'cartesian2d',
        renderItem,
        data,
        itemStyle: { color },
        encode: { x: 0, y: [1, 2] },
        z: 2,
      } as CustomSeriesOption;
    },
  );

  if (resolvedStackedValueLabelsMode !== 'total') {
    const totalLabelData = positions.map((position, positionIdx) => ({
      value: [position.x, totalsByPosition[positionIdx]],
      positionIdx,
    }));

    const totalLabelSeries: CustomSeriesOption = {
      id: CUSTOM_STACKED_SERIES_OPTION_ID,
      name: CUSTOM_STACKED_SERIES_OPTION_NAME,
      type: 'custom',
      coordinateSystem: 'cartesian2d',
      silent: true,
      z: 3,
      data: totalLabelData,
      renderItem: (_params, api) => {
        if (hideLabels || !showValue) return undefined as any;
        const x = api.value(0) as number;
        const total = api.value(1) as number;
        const p = api.coord([x, total]);
        const isNegative = total < 0;
        return {
          type: 'text',
          style: {
            text: formatStackValue(total),
            x: p[0],
            y: p[1] + (isNegative ? 14 : -8),
            textAlign: 'center',
            fill: '#000',
            fontSize: 11,
          },
        };
      },
    };
    series.push(totalLabelSeries);
  }

  return series;
};

export const buildCompactAxisLabelSeries = (
  { positions }: ICompactLayoutResult,
  {
    theme,
    xAxisLabelRotation,
    formatMkt,
    formatProd,
    yBaseLine,
  }: IBuildAxisLabelSeriesOptions,
): CustomSeriesOption => ({
  id: CUSTOM_AXIS_LABEL_SERIES_ID,
  name: CUSTOM_AXIS_LABEL_SERIES_NAME,
  type: 'custom',
  coordinateSystem: 'cartesian2d',
  silent: true,
  z: 3,
  data: positions.map((position, positionIdx) => ({
    value: [position.x, yBaseLine],
    posIndex: positionIdx,
  })),
  renderItem: (params, api) => {
    const position = positions[params.dataIndex as number];
    const x = api.value(0) as number;
    const p = api.coord([x, yBaseLine]);

    const children: any[] = [
      {
        type: 'text',
        style: {
          text: formatProd ? formatProd(position.prod) : String(position.prod),
          x: p[0],
          y: p[1] + 8,
          textAlign: 'center',
          fill: theme.colors.grayscale.base,
          fontSize: 12,
        },
        rotation:
          (xAxisLabelRotation ? -xAxisLabelRotation : 0 * Math.PI) / 180,
        originX: p[0],
        originY: p[1] + 8,
      },
    ];

    if (position.isGroupCenter) {
      children.push({
        type: 'text',
        style: {
          text: formatMkt ? formatMkt(position.mkt) : String(position.mkt),
          x: p[0],
          y: p[1] + 28,
          textAlign: 'center',
          fill: theme.colors.grayscale.dark1,
          fontSize: 12,
          fontWeight: 'bold',
        },
      });
    }

    return { type: 'group', children };
  },
});

export const findPositionByCompactX = (
  { positions }: ICompactLayoutResult,
  x: number,
): ICompactPosition | undefined =>
  positions.find(position => Math.abs(position.x - x) < 1e-6);
