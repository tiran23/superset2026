import { ScatterSeriesOption } from 'echarts';
import { ExternalCode } from './types';

const extractMetricCode = (metric: unknown): string | undefined => {
  if (metric && typeof metric === 'object') {
    const m = metric as { column?: { column_name?: string } };
    return m.column?.column_name;
  }
  if (typeof metric === 'string') {
    return metric;
  }
  return undefined;
};

export const resolveAxisTitleFromFactDict = (
  metric: unknown,
  externalCodes: ExternalCode[],
  fallback: string,
): string => {
  const code = extractMetricCode(metric);
  if (!code) {
    return fallback;
  }
  return externalCodes.find(e => e.ext_code === code)?.sdesc_ru ?? fallback;
};

export const sortBubbles = (
  nodes: ScatterSeriesOption[],
  sortOrder?: string,
): ScatterSeriesOption[] => {
  if (!sortOrder || sortOrder === 'standard') {
    return nodes;
  }

  return nodes.sort((a, b) => {
    const sizeA = a.data![0][2] as number; // [0][2] это измеряемая величина (деньги и т.д.)
    const sizeB = b.data![0][2] as number;
    if (sortOrder === 'size_desc') return sizeB - sizeA;
    if (sortOrder === 'size_asc') return sizeA - sizeB;
    return 0;
  });
};
